import json
import unittest
import numpy as np
from train import ROOT, features, fit, score


class RankingTests(unittest.TestCase):
    def test_lane_clearance(self):
        players = np.array([[10.0, 0], [0, 10]])
        x = features(np.zeros(2), players, players, np.array([[4.0, 0]]), 1)
        np.testing.assert_allclose(x[:, 5], [0, 4])
        np.testing.assert_allclose(x[:, 0], [10, 10])

    def test_fit(self):
        x = np.arange(10).reshape(1, 10, 1)
        w = fit(x, np.array([9]))
        self.assertGreater(w[0], 0)
        self.assertEqual(score(x @ w, np.array([8]))["mrr"], 0.5)

    def test_replay_and_report_agree(self):
        web = ROOT / "web"
        report = json.loads((web / "report.json").read_text())
        index = json.loads((web / "index.json").read_text())
        self.assertEqual(len(index), report["test"])
        scores, labels = [], []
        for i, (minute, time, team, sender, period) in enumerate(index):
            clip = json.loads((web / f"plays/{minute}.json").read_text())[str(i)]
            self.assertEqual(
                [time, team, sender, period],
                [clip["time"], clip["team"], clip["ids"][0], clip["half"]],
            )
            self.assertEqual(len(set(clip["ids"])), 22)
            self.assertEqual(len(clip["scores"]), 10)
            self.assertAlmostEqual(sum(clip["scores"]), 1.0, places=5)
            self.assertTrue(all(len(f) == 24 for f in clip["frames"]))
            self.assertIn(0, [f[0] for f in clip["frames"]])
            self.assertGreaterEqual(clip["frames"][-1][0], clip["duration"])
            scores.append(clip["scores"])
            labels.append(clip["ids"][1:11].index(clip["target"]))
        for name, value in score(np.array(scores), np.array(labels)).items():
            self.assertAlmostEqual(value, report["model"][name])


class GraphTests(unittest.TestCase):
    def test_prediction_integrity(self):
        web = ROOT / "web"
        data = json.loads((web / "match.json").read_text())
        scores = np.array(data["options"])
        self.assertEqual(scores.shape, (964, 10))
        self.assertTrue((scores >= 0).all())
        np.testing.assert_allclose(scores.sum(axis=1), 1, atol=0.000006)
        labels = np.array([row[4] for row in data["links"]])
        self.assertEqual(len(data["runs"]), 964)
        self.assertTrue(np.isfinite(data["runs"]).all())
        for key, v in score(scores, labels).items():
            self.assertAlmostEqual(v, data["graph"][key])
        self.assertEqual(len(data["shots"]), 24)
        self.assertEqual(sum(s["result"].endswith("GOAL") for s in data["shots"]), 5)
        for s in data["shots"]:
            self.assertTrue(0 <= s["xg"] <= 1)
            self.assertTrue(0 < s["duration"] <= 3)
            self.assertEqual(len(s["frames"]), 41)
            self.assertIn(s["player"], s["ids"])
