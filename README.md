# FCAudience AI · Pass explorer

**Who gets the next pass?** Freeze a real match at ball release, inspect the model's five leading candidates and play the next few seconds to see who actually received it. All 964 passes from the test match are available, including every miss.

![The pass explorer at 36 minutes 18 seconds with player 9 on the ball and three possible passing lanes](docs/replay.webp)

## Run the replay

With Python installed, run `python -m http.server 4173 --bind 127.0.0.1 --directory web` and open [localhost:4173](http://localhost:4173). No API key, model download or database is needed. For a portable single file, run `python ml/export.py replay.html` and open the generated file in a browser.

Start with pass **#429**. The model favors #5. Choose **Reveal receiver** to see why its second choice matters. Scrub back before release to inspect movement, change speed, or use **At pass** to reset the prediction. Choose a player in the ranking to highlight them. Dashed lines show three candidate lanes at release. The solid trail follows recorded ball positions. The model report explains each metric.

## Match-held-out evaluation

[Tracking and events from Metrica Sports](https://github.com/metrica-sports/sample-data) · anonymized sample matches 1 and 2. Credit to Metrica Sports for the underlying data. Source revision [e706dd5](https://github.com/metrica-sports/sample-data/tree/e706dd506b360d69d9d123d5b8026e7294b13996).

| Method | Top 1 | Top 3 | Mean reciprocal rank |
|---|---:|---:|---:|
| Nearest teammate | 34.8% | 73.7% | 0.563 |
| Conditional logit | **46.5%** | **83.4%** | **0.660** |

The model picked the recorded receiver first on **448 of 964 passes** versus **335** for nearest teammate. Top 3 counts any hit among the first three. Mean reciprocal rank gives 1 for first, ½ for second and so on. [Full precision results and parameters](web/report.json).

- Train on Game 1 only (795 of 799 pass events). Evaluate on Game 2 (964 of 964). Require a labeled receiver, a positive duration, ten teammates, eleven opponents, a tracked starting keeper and 0.4 seconds of same-period history. Exclude missing player positions at release. Missing earlier coordinates imply zero motion on that axis.
- Convert player coordinates to meters on a 105 × 68 m pitch. For each candidate, calculate distance and its square, forward and lateral displacement, nearest defender distance, minimum defender distance to the passing segment, directional alignment, speed, signed longitudinal position and velocity along the pass. The starting keeper's side indicates attacking direction for these two games.
- Standardize using Game 1 only. Fit a shared linear scoring function across ten candidates by minimizing summed softmax cross-entropy plus half the squared weight norm with L-BFGS. Compare against sorting by increasing distance. Model inputs use the release frame and one frame 0.4 s earlier. The recipient supplies the training label. Later tracking frames are used only for replay.
- The release time and passer are supplied. This experiment addresses recipient choice on recorded passes. It does not detect pass attempts, infer intent, estimate completion probability or extract players from video. Scores are uncalibrated. One held-out match cannot establish generalization across competitions.
- The browser renders precomputed rankings and 5 Hz snapshots from 25 Hz tracking, interpolated for playback. Missing observations are omitted. The ball marker is nudged at release when it overlaps the passer. Match clocks follow the source timestamps.

## Reproduce the experiment

Use Python 3.12 in a fresh environment. The first run downloads the six CSV files from the pinned Metrica revision into ignored `raw/`. Re-running regenerates the web data.

```sh
python -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python ml/train.py
python -m unittest discover -s ml
```

[Training and feature extraction](ml/train.py) · [Replay checks](ml/test_model.py) · [Browser code](web/app.js)

The next experiment is to compare these supplied coordinates against tracks recovered from licensed video, measuring identity switches and pitch projection error before plugging estimated tracks into the ranker.

## Original Chrome extension

The [retro scoreboard](extension/) lives in its own folder. Load **extension/** via Chrome's Load unpacked action. Open extension options to set a personal API-Football key on a trusted device. Chrome local storage is unencrypted. With no key the popup uses sample data and background polling skips requests. The ML replay runs separately.

The web app bundles Manrope and IBM Plex Mono under the [Manrope](web/font-license.txt) and [Plex](web/mono-license.txt) font licenses.
