# FCAudience AI

**Pause a football match, pick the next receiver, then move a defender and see how the prediction changes.**

[Run locally](#run-in-one-command) · [Model results](#what-the-model-learned) · [Reproduce](#reproduce-the-experiment) · [Video lab](#analyze-your-own-clip) · [Original extension](extension/)

![FCAudience AI replay, showing three passing options for player 8](docs/replay.webp)

## Run in one command

```sh
python -m http.server 4173 --bind 127.0.0.1 --directory web
```

Open [localhost:4173](http://localhost:4173/). No account, database, GPU or API key required. Modern Chromium is the tested browser. To make a single portable file with the model, fonts, replays and video detector embedded, run `python ml/export.py replay.html` and open the resulting HTML in your browser. The [verification workflow](https://github.com/SiddhantDCT/FCAudience/actions/workflows/test.yml) also produces this file as a downloadable artifact.

### A minute on the pitch

1. **Start at pass #165.** Home #8 has two close contenders. Compare Graph AI, conditional logit and nearest teammate. Play the actual sequence with **Reveal receiver**.
2. **Open What if?** Drag an opponent into the passing lane. The app recomputes the graph and executes the trained weights in JavaScript. Deltas compare scores with the starting setup. Reset the positions to check the effect. The recorded match never changes.
3. **Inspect Runs.** Hollow circles mark predicted locations one second after release. Scrub to +1.0 s and compare. Try Control, Shape, Trails and the tilted pitch view. Click a player to see their heatmap.
4. **Explore a miss.** In Models, use “See a miss” to jump to an incorrect first choice. Every test pass is available in the archive. The timeline shows pass volume and clickable goal markers.
5. **Watch the Goal reel** or open Match analysis for individual shots, pass networks, player profiles and occupancy. The lightning button reduces motion. Space toggles playback, arrows change passes, R resets and F focuses the pitch when keyboard focus is outside a control.

![Animated tactical replay and receiver rankings](docs/play.gif)

## What the model learned

The task is **conditional receiver ranking** given the passer and release time of a recorded pass. Ten teammates compete for one label. Game 1 supplies 795 of 799 events for training. Game 2 supplies all 964 pass events for evaluation. No random frame split.

| Method | Correct first choice | Top 1 | Top 3 | Mean reciprocal rank |
|---|---:|---:|---:|---:|
| Nearest teammate | 335 | 34.8% | 73.7% | 0.563 |
| Conditional logit | 448 | 46.5% | 83.4% | 0.660 |
| **Spatial graph network** | **556** | **57.7%** | **88.0%** | **0.739** |

Top 3 counts the actual receiver among the first three picks. Mean reciprocal rank averages one divided by the recorded receiver's rank. The graph picked the right player first on 108 more passes than logit. Its second output forecasts each player's position one second ahead. Mean endpoint error was **0.673 m**, versus 0.720 m for constant velocity and 1.956 m for staying still.

One test match is a narrow benchmark. Adjacent plays are correlated and anonymized teams may recur. Scores are uncalibrated and the task excludes unsuccessful possessions with no receiver. These results do not establish performance on other leagues or on camera detections.

### Architecture

- **Geometry.** Convert 25 Hz Metrica coordinates to a 105 × 68 m pitch. Use positions at release and 0.4 s earlier. Only the loss and subsequent evaluation use future positions. Missing past coordinates imply zero velocity on the affected axis. Exclude events lacking valid duration, same-period history, a receiver, a tracked starting keeper or a full set of candidates and opponents.
- **Baselines.** The [conditional model](ml/train.py) learns a shared linear score using range, squared range, forward and lateral displacement, defender clearance, lane clearance, alignment, velocity and field position. Standardization uses Game 1. Optimize regularized softmax cross-entropy with L-BFGS.
- **Graph.** [PyTorch](ml/graph.py) rotates coordinates to a consistent attack direction and constructs 110 directed edges. Each player aggregates learned pairwise messages from five nearest neighbors. Two heads predict the receiver and a residual correction to constant velocity. Train for 30 epochs with seed 42, AdamW, ranking cross-entropy and 0.3 × smooth L1 motion loss. Player IDs are used for alignment only.
- **Browser.** The recorded replay uses precomputed predictions with 5 Hz snapshots, interpolated between samples. The [sandbox](web/sandbox.js) runs the graph forward pass directly with [exported parameters](web/weights.json). It holds velocity fixed during a drag. This tests sensitivity to a hypothetical snapshot, without forecasting how opponents would respond. Browser tests check all 964 predictions against Python.
- **Read the results.** [Logit parameters and baselines](web/report.json) · [Graph results, forecasts, events and player grids](web/match.json)

## Match analysis

![Match analysis and team occupancy](docs/analysis.webp)

- The 42 × 27 occupancy grids sample the full match at 5 Hz. Each heatmap is normalized independently. Player travel sums observed steps, excluding half changes and speeds above 13 m/s. Tracking jitter may inflate estimates.
- The passing network plots mean release locations rotated to attack right. Edge weights count recorded passes. Edge locations summarize both halves and substitutions.
- Proximity assigns a frame only when the closest player is within two metres of an in-bounds ball. About 60% remain unassigned. Control colors areas by nearest player. Shape partitions ten outfielders by depth after excluding the deepest player. Both are geometric approximations.
- The 24 test shots, including five goals, have synchronized replays. The experimental xG illustration fits a regularized logistic curve on just 24 shots from Game 1 using shooting angle and distance. **Do not treat it as calibrated shot quality.**

## Analyze your own clip

Video lab runs [YOLOX Nano](https://github.com/Megvii-BaseDetection/YOLOX/releases/tag/0.1.1rc0) via ONNX Runtime Web on your device. Select a video, seek to a clear shot and choose **Analyze clip**. The browser samples up to ten seconds at 4 Hz, with overlapping tiles for wide footage. No video upload or inference service is involved.

[The detector pipeline](web/video.js) decodes COCO people and sports balls, suppresses duplicate boxes, assigns temporary IDs using velocity and shirt color, and groups shirt samples with two-cluster K-means. For a **fixed camera**, pair four widely separated visible landmarks on the frame and pitch, avoiding collinear points. This estimates a homography and projects detected feet. Export timestamps, normalized boxes, track IDs and projected positions as JSON.

This is an independent experiment. It does **not** supply the match data or automatically recognize teams, detect passes, recover persistent jersey identities or recalibrate after camera movement. Distant players, referees, tiny balls, occlusions and cuts can all cause false detections or fragmented tracks. The single-match ranking results do not measure video detection quality.

## Reproduce the experiment

Use Python 3.12. The first run downloads six public CSV files into ignored `raw/`. Run both training commands in order. The checked-in web assets work without installing the training stack.

```sh
python -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python -m pip install torch==2.16.0 --index-url https://download.pytorch.org/whl/cpu
python ml/train.py
python ml/graph.py
python -m unittest discover -s ml
python ml/export.py replay.html
npm install --no-save --package-lock=false playwright@1.62.1
npx playwright install chromium
node tests/browser.cjs replay.html
```

The browser test also accepts a server running at localhost:4173 when called without an argument. Set CHROMIUM to a local Chromium executable to use an existing installation. Different hardware and library builds can cause small floating-point differences.

## Sources and credits

- Match tracking and events are derived from [Metrica Sports sample data](https://github.com/metrica-sports/sample-data/tree/e706dd506b360d69d9d123d5b8026e7294b13996), anonymized Games 1 and 2. Match IDs and team names follow the provider. The replay is reconstructed from coordinates.
- [YOLOX Nano 0.1.1rc0](https://github.com/Megvii-BaseDetection/YOLOX/releases/download/0.1.1rc0/yolox_nano.onnx) · [Apache 2.0](web/vision/YOLOX-LICENSE.txt) · [ONNX Runtime Web 1.22.0](https://github.com/microsoft/onnxruntime) · [MIT](web/vision/ORT-LICENSE.txt) · [Notices](web/vision/ORT-NOTICES.txt).
- [Lucide icons](web/icons-license.txt) · [Manrope](web/font-license.txt) · [Barlow Condensed](web/display-license.txt) · [IBM Plex Mono](web/mono-license.txt).
- The [original scoreboard extension](extension/) is independent. Load the extension folder in Chrome and configure a personal API-Football key in Options on a trusted device. Chrome local storage is unencrypted. Without a key the popup uses sample data and background polling skips requests.
