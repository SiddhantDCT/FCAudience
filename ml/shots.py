"""Shot-quality model fit on Wyscout England events, split by match."""

import json
import urllib.request
from pathlib import Path

import numpy as np
from scipy.optimize import minimize
from scipy.special import expit

ROOT = Path(__file__).resolve().parents[1]
URL = "https://raw.githubusercontent.com/soccermatics/Soccermatics/d2209472b718688373eaed14c7d287fbda9436fd/course/lessons/data/Wyscout/"


def rows():
    (ROOT / "raw").mkdir(exist_ok=True)
    for i in range(1, 14):
        path = ROOT / "raw" / f"eng-{i}.json"
        if not path.exists():
            temp = path.with_suffix(".part")
            urllib.request.urlretrieve(URL + f"events_England_{i}.json", temp)
            temp.replace(path)
        for e in json.loads(path.read_text()):
            if e["eventName"] != "Shot":
                continue
            point = e["positions"][0]
            tags = {t["id"] for t in e["tags"]}
            yield (
                e["matchId"],
                (100 - point["x"]) * 1.05,
                (point["y"] - 50) * 0.68,
                403 in tags,
                101 in tags,
            )


def design(x, y, head):
    angle = np.arctan2(7.32 * x, x * x + y * y - 3.66**2)
    return np.stack([np.ones_like(x), np.hypot(x, y) / 15, angle, head], axis=-1)


def predict(shot, coefficients):
    x = min(shot["x"], 1 - shot["x"]) * 105
    y = (shot["y"] - 0.5) * 68
    return float(expit(design(x, y, "HEAD" in shot["result"]) @ coefficients))


def fit():
    ids, x, y, headers, goals = np.array(list(rows())).T
    matches = np.random.default_rng(42).permutation(np.unique(ids))
    train_ids, test_ids = np.split(matches, [int(len(matches) * 0.8)])
    mask = np.isin(ids, train_ids)
    X = design(x, y, headers)

    def loss(w):
        z = X[mask] @ w
        return (np.logaddexp(0, z) - goals[mask] * z).sum() + 0.5 * w[1:] @ w[1:]

    opt = minimize(loss, np.zeros(4), method="L-BFGS-B")
    if not opt.success:
        raise RuntimeError(opt.message)
    pred = expit(X[~mask] @ opt.x)
    actual = goals[~mask]

    def brier(p):
        return float(((p - actual) ** 2).mean())

    return dict(
        train=int(mask.sum()),
        test=len(ids) - int(mask.sum()),
        train_matches=len(train_ids),
        test_matches=len(test_ids),
        test_goals=int(actual.sum()),
        brier=brier(pred),
        base=brier(goals[mask].mean()),
        weights=opt.x.tolist(),
    )


if __name__ == "__main__":
    result = fit()
    print(result)
    (ROOT / "web/xg.json").write_text(json.dumps(result, indent=2) + "\n")
