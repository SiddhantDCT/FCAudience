"""Match-held-out conditional receiver model and replay export."""

import csv
import json
import urllib.request
from pathlib import Path

import numpy as np
from scipy.optimize import minimize
from scipy.special import softmax, logsumexp

ROOT = Path(__file__).resolve().parents[1]
SOURCE = "https://raw.githubusercontent.com/metrica-sports/sample-data/e706dd506b360d69d9d123d5b8026e7294b13996/data"
NAMES = [
    "range",
    "range_squared",
    "forward",
    "lateral",
    "space",
    "lane",
    "progress",
    "speed",
    "ahead",
    "along_run",
]


def source(game, kind):
    name = f"Sample_Game_{game}"
    dest = ROOT / "raw" / f"{name}_Raw{kind}.csv"
    dest.parent.mkdir(exist_ok=True)
    if not dest.exists():
        tmp = dest.with_suffix(".part")
        urllib.request.urlretrieve(f"{SOURCE}/{name}/{dest.name}", tmp)
        tmp.replace(dest)
    return dest


def load(game):
    tracks = {}
    for team in ["Home", "Away"]:
        path = source(game, f"TrackingData_{team}_Team")
        with path.open() as f:
            next(f)
            ids = list(map(int, next(csv.reader(f))[3:-2:2]))
        a = np.loadtxt(path, delimiter=",", skiprows=3)
        assert np.array_equal(a[:, 1], np.arange(1, len(a) + 1))
        if team == "Home":
            meta, ball = a[:, :3], a[:, -2:]
        else:
            np.testing.assert_allclose(meta, a[:, :3])
        for i, player in enumerate(ids):
            tracks[player] = (team, a[:, 3 + i * 2 : 5 + i * 2])
    return meta, ball, tracks


def features(origin, candidates, previous, opponents, direction):
    """Metric features using release frame and 0.4 seconds of past motion only."""
    delta = candidates - origin
    distance = np.linalg.norm(delta, axis=1)
    unit = delta / np.maximum(distance[:, None], 0.01)
    along = np.clip(unit @ (opponents - origin).T, 0, distance[:, None])
    closest = origin + along[:, :, None] * unit[:, None, :]
    lane = np.linalg.norm(closest - opponents, axis=2).min(axis=1)
    space = np.linalg.norm(candidates[:, None, :] - opponents, axis=2).min(axis=1)
    v = (candidates - previous) / 0.4
    forward = delta[:, 0] * direction
    return np.column_stack(
        [
            distance,
            distance**2,
            forward,
            abs(delta[:, 1]),
            space,
            lane,
            forward / np.maximum(distance, 0.01),
            np.linalg.norm(v, axis=1),
            candidates[:, 0] * direction,
            (unit * v).sum(axis=1),
        ]
    )


def examples(game, graphs=None):
    meta, ball, tracks = load(game)
    scale = np.array([105, 68])
    with source(game, "EventsData").open() as f:
        events = [e for e in csv.DictReader(f) if e["Type"] == "PASS"]
    samples = []
    for e in events:
        i, end = int(e["Start Frame"]) - 1, int(e["End Frame"]) - 1
        if i < 10 or not e["To"] or end <= i or meta[i - 10, 0] != int(e["Period"]):
            continue
        sender, target = [int(e[key].replace("Player", "")) for key in ("From", "To")]
        active = {p: t for p, (t, xy) in tracks.items() if np.isfinite(xy[i]).all()}
        team = e["Team"]
        mates = [p for p in active if active[p] == team and p != sender]
        rivals = [p for p in active if active[p] != team]
        if (
            active.get(sender) != team
            or target not in mates
            or len(mates) != 10
            or len(rivals) != 11
        ):
            continue

        def xy(ids, frame):
            return np.array([tracks[p][1][frame] for p in ids]) * scale

        pos = xy(mates, i)
        prev = xy(mates, i - 10)
        # Starting keepers 11 (Home) and 25 (Away) defend opposite goals.
        keeper = 11 if team == "Home" else 25
        if keeper not in active:
            continue
        direction = 1 if tracks[keeper][1][i, 0] < 0.5 else -1
        x = features(
            xy([sender], i)[0],
            pos,
            np.where(np.isfinite(prev), prev, pos),
            xy(rivals, i),
            direction,
        )
        if graphs is not None:
            players = [sender] + mates + rivals
            graphs.append(
                (xy(players, i), xy(players, i - 10), xy(players, i + 25), direction)
            )
        clip = None
        if game == 2:
            ids = [sender] + mates + rivals
            frames = []
            for k in range(max(i - 75, 0), min(end + 26, len(meta)), 5):
                if meta[k, 0] != meta[i, 0]:
                    continue
                points = np.vstack([xy(ids, k), ball[k] * scale])
                # Preserve the original precision for both graph inputs. Centimetre
                # rounding can change nearest-neighbour membership in tight clusters.
                digits = 6 if k in (i - 10, i) else 2
                frames.append(
                    [
                        round((k - i) / 25, 2),
                        *[
                            (
                                [round(float(a), digits), round(float(b), digits)]
                                if np.isfinite([a, b]).all()
                                else None
                            )
                            for a, b in points
                        ],
                    ]
                )
            clip = dict(
                time=meta[i, 2],
                half=int(meta[i, 0]),
                team=team,
                ids=ids,
                target=target,
                duration=(end - i) / 25,
                direction=direction,
                frames=frames,
            )
        samples.append((x, mates.index(target), clip))
    print(f"Game {game}: {len(samples)} / {len(events)} passes")
    x, y, clips = zip(*samples)
    return np.stack(x), np.array(y), clips, len(events)


def fit(x, y):
    truth = np.eye(10)[y]

    def loss(w):
        z = x @ w
        cost = (logsumexp(z, axis=1) - (z * truth).sum(axis=1)).sum()
        gradient = np.einsum("ijk,ij->k", x, softmax(z, axis=1) - truth)
        return cost + 0.5 * w @ w, gradient + w

    result = minimize(loss, np.zeros(x.shape[2]), jac=True, method="L-BFGS-B")
    if not result.success:
        raise RuntimeError(result.message)
    return result.x


def score(values, y):
    ranks = (np.argsort(-values, axis=1) == y[:, None]).argmax(axis=1) + 1
    return dict(
        top1=np.mean(ranks == 1), top3=np.mean(ranks <= 3), mrr=np.mean(1 / ranks)
    )


def main():
    train, labels, _, n1 = examples(1)
    mean, std = train.mean((0, 1)), train.std((0, 1))
    weights = fit((train - mean) / std, labels)
    test, y, clips, n2 = examples(2)
    probabilities = softmax(((test - mean) / std) @ weights, axis=1)
    report = dict(
        train=len(train),
        test=len(test),
        total=[n1, n2],
        nearest=score(-test[:, :, 0], y),
        model=score(probabilities, y),
        features=NAMES,
        weights=weights.tolist(),
        mean=mean.tolist(),
        std=std.tolist(),
    )
    print(report["model"], report["nearest"])
    out = ROOT / "web"
    (out / "report.json").write_text(
        json.dumps(report, indent=2, allow_nan=False) + "\n"
    )
    # Partition by match minute for cheap initial load and random access.
    groups = {}
    index = []
    for k, clip in enumerate(clips):
        minute = int(clip["time"] // 60)
        clip["scores"] = probabilities[k].round(6).tolist()
        groups.setdefault(minute, {})[k] = clip
        index.append([minute, clip["time"], clip["team"], clip["ids"][0], clip["half"]])
    (out / "plays").mkdir(exist_ok=True)
    for minute, data in groups.items():
        (out / f"plays/{minute}.json").write_text(
            json.dumps(data, separators=(",", ":"), allow_nan=False)
        )
    (out / "index.json").write_text(json.dumps(index))


if __name__ == "__main__":
    main()
