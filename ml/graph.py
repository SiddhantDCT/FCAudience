"""Joint pass recipient classification and 1 s position forecasting."""

import csv
import json

import numpy as np
import torch
from torch import nn

from train import ROOT, source, examples, score


def batch(game):
    frames = []
    x, y, _, _ = examples(game, frames)
    return tensors(x, y, frames)


def tensors(x, y, frames):
    current, past, future, attack = map(np.array, zip(*frames))
    # Rotate so that the team in possession always attacks right.
    sign = attack[:, None, None]
    velocity = (current - np.where(np.isfinite(past), past, current)) * sign / 0.4
    location = (current - [52.5, 34]) * sign
    side = np.ones((*location.shape[:2], 1))
    side[:, 11:] = -1
    carrier = np.zeros_like(side)
    carrier[:, 0] = 1
    nodes = np.concatenate((location / 40, velocity / 6, side, carrier), axis=-1)
    delta = location[:, None, :, :] - location[:, :, None, :]
    dist = np.linalg.norm(delta, axis=-1)
    # Each player receives learned messages from its five closest neighbours.
    nbr = np.argsort(dist + 1e5 * np.eye(22), axis=2, kind="stable")[:, :, :5]
    ids = np.arange(len(x))[:, None, None], np.arange(22)[None, :, None], nbr
    edges = np.concatenate((delta[ids] / 12, dist[ids][..., None] / 12), axis=-1)

    def f(a):
        return torch.tensor(a, dtype=torch.float32)

    return dict(
        x=f(x),
        y=torch.tensor(y),
        nodes=f(nodes),
        neighbors=torch.tensor(nbr),
        edges=f(edges),
        future=f((future - current) * sign),
        sign=f(sign),
    )


class Network(nn.Module):
    def __init__(self):
        super().__init__()
        self.messages = nn.Sequential(
            nn.Linear(15, 24), nn.SiLU(), nn.Linear(24, 12), nn.SiLU()
        )
        self.rank = nn.Sequential(
            nn.Linear(28, 24), nn.SiLU(), nn.Dropout(0.15), nn.Linear(24, 1)
        )
        self.motion = nn.Sequential(nn.Linear(18, 24), nn.SiLU(), nn.Linear(24, 2))

    def forward(self, d):
        n = d["nodes"]
        nbr = n[torch.arange(len(n))[:, None, None], d["neighbors"]]
        edges = torch.cat((n.unsqueeze(2).expand_as(nbr), nbr, d["edges"]), -1)
        ctx = torch.cat((n, self.messages(edges).mean(2)), -1)
        logits = self.rank(torch.cat((ctx[:, 1:11], d["x"]), -1)).squeeze(-1)
        return logits, self.motion(ctx) + n[:, :, 2:4] * 6


def experiment():
    torch.set_num_threads(2)
    torch.manual_seed(42)
    train = batch(1)
    avg = train["x"].mean((0, 1))
    scale = train["x"].std((0, 1))
    train["x"] = (train["x"] - avg) / scale
    net = Network()
    opt = torch.optim.AdamW(net.parameters(), lr=0.005)
    for _ in range(30):
        for ids in torch.randperm(len(train["y"])).split(64):
            d = {k: v[ids] for k, v in train.items()}
            z, move = net(d)
            valid = torch.isfinite(d["future"]).all(-1)
            loss = nn.functional.cross_entropy(
                z, d["y"]
            ) + 0.3 * nn.functional.smooth_l1_loss(move[valid], d["future"][valid])
            opt.zero_grad()
            loss.backward()
            opt.step()
    net.eval()
    test = batch(2)
    test["x"] = (test["x"] - avg) / scale
    with torch.no_grad():
        logits, pred = net(test)
        probs = logits.softmax(-1).numpy()
        shifts = (pred * test["sign"]).numpy().round(2)

        def fde(v):
            return float(torch.linalg.vector_norm(test["future"] - v, dim=-1).nanmean())

        result = score(probs, test["y"].numpy())
        result.update(
            fde=fde(pred), inertia=fde(test["nodes"][:, :, 2:4] * 6), stationary=fde(0)
        )
        print(result)
    # Save learned parameters for browser-side tactical experiments.
    weights = {k: v.detach().tolist() for k, v in net.state_dict().items()}
    weights.update(mean=avg.tolist(), std=scale.tolist())
    (ROOT / "web/weights.json").write_text(json.dumps(weights, allow_nan=False))
    return result, probs, shifts


def events(game):
    with source(game, "EventsData").open() as f:
        return list(csv.DictReader(f))


def shots(game):
    return [
        dict(
            time=float(e["Start Time [s]"]),
            duration=float(e["End Time [s]"]) - float(e["Start Time [s]"]),
            team=e["Team"],
            half=int(e["Period"]),
            x=float(e["Start X"]),
            y=float(e["Start Y"]),
            result=e["Subtype"],
            player=int(e["From"].replace("Player", "").strip()),
        )
        for e in events(game)
        if e["Type"] == "SHOT"
    ]


def main():
    result, probs, shifts = experiment()
    from tactics import aggregate, finish

    summary = aggregate()
    links = []
    clips = {}
    for file in (ROOT / "web/plays").glob("*.json"):
        clips.update(json.loads(file.read_text()))
    for i in range(len(probs)):
        p = clips[str(i)]
        x, y = next(frame[1] for frame in p["frames"] if frame[0] == 0)
        links.append(
            [p["target"], x, y, p["direction"], p["ids"].index(p["target"]) - 1]
        )
    summary["links"] = links
    summary.update(
        graph=result,
        shots=finish(shots(2)),
        options=probs.round(6).astype(float).round(6).tolist(),
        runs=shifts.astype(float).round(2).tolist(),
    )
    (ROOT / "web/match.json").write_text(
        json.dumps(summary, separators=(",", ":"), allow_nan=False)
    )


if __name__ == "__main__":
    main()
