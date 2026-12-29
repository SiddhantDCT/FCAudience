"""Match-wide occupancy, per-player movement and a conservative possession proxy."""

import numpy as np
from train import load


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


def finish(learning, shots):
    """An intentionally small, regularized shot baseline, fit on Game 1 only."""
    from scipy.special import expit
    from scipy.optimize import minimize

    def design(rows):
        x = np.array([min(p["x"], 1 - p["x"]) * 105 for p in rows])
        y = np.array([(p["y"] - 0.5) * 68 for p in rows])
        angle = np.arctan2(7.32 * x, x * x + y * y - 3.66**2)
        return np.stack([np.ones_like(x), np.hypot(x, y) / 15, angle], axis=1)

    a = design(learning)
    y = np.array([int(p["result"].endswith("GOAL")) for p in learning])

    def loss(w):
        return (np.logaddexp(0, a @ w) - y * (a @ w)).sum() + 0.5 * w[1:] @ w[1:]

    opt = minimize(loss, np.zeros(3))
    if not opt.success:
        raise RuntimeError(opt.message)
    _, ball, tracks = load(2)
    for shot, xg in zip(shots, expit(design(shots) @ opt.x)):
        shot["xg"] = round(float(xg), 4)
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
