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
