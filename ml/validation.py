"""Evaluate the frozen Game 1 model on the distinct FIFA EPTS sample."""

import json
import urllib.request
from xml.etree import ElementTree
import numpy as np
import torch
from graph import Network, tensors
from train import ROOT, SOURCE, features, score


def fetch(name):
    dest = ROOT / "raw" / ("Game3_" + name)
    dest.parent.mkdir(exist_ok=True)
    if not dest.exists():
        tmp = dest.with_suffix(".part")
        urllib.request.urlretrieve(SOURCE + "/Sample_Game_3/Sample_Game_3_" + name, tmp)
        tmp.replace(dest)
    return dest


def parse():
    root = ElementTree.parse(fetch("metadata.xml"))
    team = {p.get("id"): p.get("teamId") for p in root.findall(".//Player")}
    keepers = {
        p.get("id")
        for p in root.findall(".//Player")
        if any(v.text == "Goalkeeper" for v in p.findall(".//Value"))
    }
    channels = {
        p.get("id"): p.get("playerId") for p in root.findall(".//PlayerChannel")
    }
    # Substitutions change the meaning of tracking columns during a match.
    specs = [
        (
            int(s.get("startFrame")),
            int(s.get("endFrame")),
            [
                channels[p.get("playerChannelId")]
                for p in s.findall(".//PlayerChannelRef")[::2]
            ],
        )
        for s in root.findall(".//DataFormatSpecification")
    ]
    events = [
        e
        for e in json.loads(fetch("events.json").read_text())["data"]
        if e["type"]["name"] == "PASS"
    ]
    wanted = {e["start"]["frame"] + d for e in events for d in (0, -10, 25)}
    snapshots = {}
    with fetch("tracking.txt").open() as f:
        for row in f:
            frame, values, _ = row.strip().split(":")
            n = int(frame)
            if n not in wanted:
                continue
            ids = next(ids for start, end, ids in specs if start <= n <= end)
            pts = np.fromstring(values.replace(";", ","), sep=",").reshape(-1, 2) * [
                105,
                68,
            ]
            snapshots[n] = {
                p: v for p, v in zip(ids, pts, strict=True) if np.isfinite(v).all()
            }
    batch = []
    graphs = []
    labels = []
    gaps = []
    for event in events:
        if not event["to"]:
            continue
        t = event["start"]["frame"]
        if (
            any(i not in snapshots for i in [t, t - 10, t + 25])
            or event["end"]["frame"] <= t
        ):
            continue
        now = snapshots[t]
        a, b = event["from"]["id"], event["to"]["id"]
        mates = [n for n in now if team[n] == team[a] and n != a]
        others = [n for n in now if team[n] != team[a]]
        keeper = next((n for n in now if team[n] == team[a] and n in keepers), None)
        if (
            len(mates) != 10
            or len(others) != 11
            or a not in now
            or b not in mates
            or not keeper
        ):
            continue
        ids = [a] + mates + others
        pts = np.stack([now[n] for n in ids])
        prev = np.stack([snapshots[t - 10].get(n, now[n]) for n in ids])
        future = np.stack([snapshots[t + 25].get(n, [np.nan, np.nan]) for n in ids])
        d = 1 if now[keeper][0] < 52.5 else -1
        batch.append(features(pts[0], pts[1:11], prev[1:11], pts[11:], d))
        labels.append(mates.index(b))
        graphs.append((pts, prev, future, d))
        start = event["start"]
        if start["x"] is not None:
            gaps.append(
                np.linalg.norm(pts[0] - np.array([start["x"] * 105, start["y"] * 68]))
            )
    return (
        np.stack(batch),
        np.array(labels),
        graphs,
        len(events),
        float(np.median(gaps)),
    )


def validate():
    torch.set_num_threads(2)
    x, y, frames, total, gap = parse()
    base = json.loads((ROOT / "web/report.json").read_text())
    logit = (x - base["mean"]) / base["std"] @ base["weights"]
    d = tensors(x, y, frames)
    state = json.loads((ROOT / "web/weights.json").read_text())
    d["x"] = (d["x"] - torch.tensor(state.pop("mean"))) / torch.tensor(state.pop("std"))
    model = Network()
    model.load_state_dict({k: torch.tensor(v) for k, v in state.items()})
    model.eval()
    with torch.no_grad():
        logits, future = model(d)

    def fde(v):
        return torch.linalg.vector_norm(d["future"] - v, dim=-1).nanmean().item()

    res = dict(
        total=total,
        used=len(y),
        median_release_gap=gap,
        nearest=score(-x[:, :, 0], y),
        model=score(logit, y),
        graph=score(logits.numpy(), y),
        fde=fde(future),
        inertia=fde(d["nodes"][:, :, 2:4] * 6),
    )
    print(res)
    (ROOT / "web/validation.json").write_text(
        json.dumps(res, indent=2, allow_nan=False) + "\n"
    )


if __name__ == "__main__":
    validate()
