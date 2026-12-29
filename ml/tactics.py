"""Match-wide occupancy, per-player movement and a conservative possession proxy."""

import numpy as np
import json
from train import ROOT, load
from shots import predict


def aggregate():
    meta, ball, tracks = load(2)
    scale = np.array([105, 68])
    # 5 Hz snapshots, independent of the selected pass clips.
    times = meta[::5]
    b = ball[::5] * scale
    players = {}
    distances = []
    for p, (side, xy) in tracks.items():
        a = xy[::5] * scale
        valid = np.isfinite(a).all(1)
        delta = np.linalg.norm(np.diff(a, axis=0), axis=1)
        steps = delta[(delta < 2.6) & (np.diff(times[:, 0]) == 0)]
        heat = np.histogram2d(*a[valid].T, bins=(42, 27), range=((0, 105), (0, 68)))[0]
        distances.append(np.linalg.norm(a - b, axis=1))
        players[p] = dict(
            team=side,
            meters=round(float(steps.sum())),
            seconds=round(float(valid.sum() * 0.2)),
            heat=heat.T.astype(int).ravel().tolist(),
        )
    dist = np.nan_to_num(np.array(distances), nan=np.inf)
    nearest = np.argmin(dist, axis=0)
    known = (dist.min(axis=0) <= 2) & (b >= 0).all(1) & (b <= scale).all(1)
    home = np.array([team == "Home" for team, _ in tracks.values()])[nearest]
    return dict(
        players=players,
        control=[
            int((home & known).sum()),
            int((~home & known).sum()),
            int((~known).sum()),
        ],
    )


def finish(shots):
    """Score Metrica attempts from the separate Wyscout model and attach replays."""
    coefficients = json.loads((ROOT / "web/xg.json").read_text())["weights"]
    _, ball, tracks = load(2)
    for shot in shots:
        shot["xg"] = round(predict(shot, coefficients), 4)
        i = round(shot["time"] * 25) - 1
        ids = [n for n, (_, xy) in tracks.items() if np.isfinite(xy[i]).all()]
        shot["ids"] = ids
        shot["frames"] = []
        for k in range(i - 125, i + 76, 5):
            points = [tracks[n][1][k] for n in ids] + [ball[k]]
            shot["frames"].append(
                [
                    (
                        (p * [105, 68]).round(2).tolist()
                        if np.isfinite(p).all()
                        else None
                    )
                    for p in points
                ]
            )
    return shots
