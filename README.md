# FCAudience AI

**Pause a football match, pick the next receiver, then move a defender and see how the prediction changes.**

[**Open the live demo**](https://fcaudience-ai.silveryarbor9.chatgpt.site/#replay/165) · [29-second walkthrough](docs/demo.mp4) · [Offline release](https://github.com/SiddhantDCT/FCAudience/releases/latest) · [Run locally](#run-in-one-command) · [Model results](#what-the-model-learned) · [Reproduce](#reproduce-the-experiment) · [Video lab](#analyze-your-own-clip) · [Original extension](extension/)

![FCAudience AI replay, showing three passing options for player 8](docs/replay.webp)

Try **Beat the model** in the timeline. Pick a receiver on five randomly selected plays and compare your choices with the graph network. For a specific play, copy its URL from the address bar.

## Run in one command

```sh
python -m http.server 4173 --bind 127.0.0.1 --directory web
```

Open [localhost:4173](http://localhost:4173/). No account, database, GPU or API key required. Modern Chromium is the tested browser. To skip setup, download the [offline ZIP](https://github.com/SiddhantDCT/FCAudience/releases/latest/download/FCAudience-AI-offline.zip), extract it and open the HTML file. To make a single portable file with the model, fonts, replays and video detector embedded, run `python ml/export.py replay.html` and open the resulting HTML in your browser. The [verification workflow](https://github.com/SiddhantDCT/FCAudience/actions/workflows/test.yml) also produces this file as a downloadable artifact.

### A minute on the pitch

1. **Start at pass #165.** Home #8 has two close contenders. Compare Graph AI, conditional logit and nearest teammate. Play the actual sequence with **Reveal receiver**.
2. **Open What if?** Drag an opponent into the passing lane. The app recomputes the graph and executes the trained weights in JavaScript. Deltas compare scores with the starting setup. Reset the positions to check the effect. The recorded match never changes.
3. **Inspect Runs.** Hollow circles mark predicted locations one second after release. Scrub to +1.0 s and compare. Try Control, Shape, Trails and the tilted pitch view. Click a player to see their heatmap.
4. **Explore a miss.** In Models, use “See a miss” to jump to an incorrect first choice. Every test pass is available in the archive. The timeline shows pass volume and clickable goal markers.
5. **Watch the Goal reel** or open Match analysis for individual shots, pass networks, player profiles and occupancy. The lightning button reduces motion. Space toggles playback, arrows change passes, R resets and F focuses the pitch when keyboard focus is outside a control.

![Animated tactical replay and receiver rankings](docs/play.gif)

## What the model learned

The task is **conditional receiver ranking**. Given a recorded pass, the passer and the release time, which of ten teammates receives the ball? Training used 795 of 799 pass events from Metrica Game 1. Evaluation used all 2,085 passes from two separate matches. Game 2 is the interactive replay. Game 3 uses a separate FIFA EPTS tracking format and the frozen Game 1 weights.

| Test match | Method | First choice correct | Top 1 | Top 3 | Mean reciprocal rank |
|---|---|---:|---:|---:|---:|
| 2 | Nearest teammate | 335 / 964 | 34.8% | 73.7% | 0.563 |
| 2 | Conditional logit | 448 / 964 | 46.5% | 83.4% | 0.660 |
| 2 | **Graph network** | **556 / 964** | **57.7%** | **88.0%** | **0.739** |
| 3 | Nearest teammate | 325 / 1,121 | 29.0% | 65.7% | 0.508 |
| 3 | Conditional logit | 430 / 1,121 | 38.4% | 75.2% | 0.591 |
| 3 | **Graph network** | **555 / 1,121** | **49.5%** | **79.7%** | **0.670** |

Top 3 counts the actual receiver among the first three picks. Mean reciprocal rank averages one divided by the receiver's rank. The graph made **233 more correct first choices than conditional logit** across the two matches. Its second output forecasts each player's location one second ahead.

| One-second mean position error | Game 2 | Game 3 |
|---|---:|---:|
| Constant velocity | 0.720 m | 0.778 m |
| Graph network | **0.673 m** | **0.735 m** |

**Where it struggles.** First-choice accuracy fell 8.2 percentage points on Game 3. With two test matches, correlated plays and potentially recurring teams, the results cannot establish performance in other leagues. Receiver scores are uncalibrated. The task excludes possessions without a labeled receiver. Camera detections have a different error profile and the reported numbers do not measure video detection quality.

### Architecture

- **Geometry.** Convert 25 Hz Metrica coordinates to a 105 × 68 m pitch. Use positions at release and 0.4 s earlier. Only the loss and subsequent evaluation use future positions. Missing past coordinates imply zero velocity on the affected axis. Exclude events lacking valid duration, same-period history, a receiver, a tracked starting keeper or a full set of candidates and opponents.
- **Baselines.** The [conditional model](ml/train.py) learns a shared linear score using range, squared range, forward and lateral displacement, defender clearance, lane clearance, alignment, velocity and field position. Standardization uses Game 1. Optimize regularized softmax cross-entropy with L-BFGS.
- **Graph.** [PyTorch](ml/graph.py) rotates coordinates to a consistent attack direction and constructs 110 directed edges. Each player aggregates learned pairwise messages from five nearest neighbors. Two heads predict the receiver and a residual correction to constant velocity. Train for 30 epochs with seed 42, AdamW, ranking cross-entropy and 0.3 × smooth L1 motion loss. Player IDs are used for alignment only.
- **Browser.** The recorded replay uses precomputed predictions with 5 Hz snapshots, interpolated between samples. The [sandbox](web/sandbox.js) runs the graph forward pass directly with [exported parameters](web/weights.json). It holds velocity fixed during a drag. This tests sensitivity to a hypothetical snapshot, without forecasting how opponents would respond. Browser tests check all 964 predictions against Python.
- **Read the results.** [Logit parameters and baselines](web/report.json) · [Game 2 graph results and forecasts](web/match.json) · [Game 3 validation](web/validation.json) · [Game 3 parser and evaluation](ml/validation.py)

![What if analysis with changes to the graph prediction](docs/sandbox.webp)

## Match analysis

![Match analysis and team occupancy](docs/analysis.webp)

- The 42 × 27 occupancy grids sample the full match at 5 Hz. Each heatmap is normalized independently. Player travel sums observed steps, excluding half changes and speeds above 13 m/s. Tracking jitter may inflate estimates.
- The passing network plots mean release locations rotated to attack right. Edge weights count recorded passes. Edge locations summarize both halves and substitutions.
- Proximity assigns a frame only when the closest player is within two metres of an in-bounds ball. About 60% remain unassigned. Control colors areas by nearest player. Shape partitions ten outfielders by depth after excluding the deepest player. Both are geometric approximations.
- The 24 test shots, including five goals, have synchronized replays. In [Models](https://fcaudience-ai.silveryarbor9.chatgpt.site/#models), drag the ball or move it with arrow keys and change the shot type to compare estimates.

### Expected goals

[Regularized logistic regression](ml/shots.py) uses distance, the angle between the posts and a head/body indicator. Wyscout event data supplied 8,451 shot events from the 2017–18 English league season. A seeded match split held out 76 of 380 matches. Training used 6,747 shots. On **1,704 held-out shots** including 185 goals, mean squared probability error (Brier score) was **0.0836** versus **0.0968** for predicting the training-set goal rate on every shot. [Coefficients and metrics](web/xg.json)

This evaluation is within Wyscout. Metrica replays use the nearer goal and the HEAD label to approximate the same features. Missing defensive pressure, keeper location and provider differences limit interpretation of individual estimates.

## Analyze your own clip

Video lab runs [YOLOX Nano](https://github.com/Megvii-BaseDetection/YOLOX/releases/tag/0.1.1rc0) via ONNX Runtime Web on your device. Select a video, seek to a clear shot and choose **Analyze clip**. The browser samples up to ten seconds at 4 Hz, with overlapping tiles for wide footage. No video upload or inference service is involved.

[The detector pipeline](web/video.js) decodes COCO people and sports balls, suppresses duplicate boxes, assigns temporary IDs using velocity and shirt color, and groups shirt samples with two-cluster K-means. For a **fixed camera**, pair four widely separated visible landmarks on the frame and pitch, avoiding collinear points. This estimates a homography and projects detected feet. Review any track to inspect its path, correct its shirt group or exclude it. Export timestamps, normalized boxes, track IDs, edits and projected positions as JSON. Selections reset when you load a new clip or rerun the detector.

This is an independent experiment. It does **not** supply the match data or automatically recognize teams, detect passes, recover persistent jersey identities or recalibrate after camera movement. Distant players, referees, tiny balls, occlusions and cuts can all cause false detections or fragmented tracks. The receiver benchmark uses provider tracking throughout.

## Reproduce the experiment

Use Python 3.12. The scripts download public Metrica and Wyscout inputs into ignored `raw/`. Run the commands in order to regenerate the results and evaluate the exported weights. The checked-in web assets work without installing the training stack.

```sh
python -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python -m pip install torch==2.16.0 --index-url https://download.pytorch.org/whl/cpu
python ml/train.py
python ml/shots.py
python ml/graph.py
python ml/validation.py
python -m unittest discover -s ml
python ml/export.py replay.html
npm install --no-save --package-lock=false playwright@1.62.1
npx playwright install chromium
node tests/browser.cjs replay.html
```

The browser test also accepts a server running at localhost:4173 when called without an argument. Set TEST_URL to check a hosted build. Set CHROMIUM to a local Chromium executable to use an existing installation. Different hardware and library builds can cause small floating-point differences.

### Packaging a release

The [release workflow](.github/workflows/package.yml) runs on a version tag. Create a draft release for the same tag first. Pushing the tag builds and attaches the standalone HTML, ZIP, demo and SHA-256 checksums to that draft. The workflow leaves publication to the maintainer.

## Sources and credits

- Match tracking and events are derived from [Metrica Sports sample data](https://github.com/metrica-sports/sample-data/tree/e706dd506b360d69d9d123d5b8026e7294b13996), anonymized Games 1, 2 and 3. Match IDs and team names follow the provider. The replay is reconstructed from coordinates.
- [Wyscout events](https://doi.org/10.6084/m9.figshare.7770599.v1) by Luca Pappalardo and Emanuele Massucco, English league subset via [Soccermatics](https://github.com/soccermatics/Soccermatics/tree/d2209472b718688373eaed14c7d287fbda9436fd/course/lessons/data/Wyscout). The app ships the fitted coefficients and evaluation summary.
- [YOLOX Nano 0.1.1rc0](https://github.com/Megvii-BaseDetection/YOLOX/releases/download/0.1.1rc0/yolox_nano.onnx) · [Apache 2.0](web/vision/YOLOX-LICENSE.txt) · [ONNX Runtime Web 1.22.0](https://github.com/microsoft/onnxruntime) · [MIT](web/vision/ORT-LICENSE.txt) · [Notices](web/vision/ORT-NOTICES.txt).
- [Lucide icons](web/icons-license.txt) · [Manrope](web/font-license.txt) · [Barlow Condensed](web/display-license.txt) · [IBM Plex Mono](web/mono-license.txt).
- The [original scoreboard extension](extension/) is independent. Load the extension folder in Chrome and configure a personal API-Football key in Options on a trusted device. Chrome local storage is unencrypted. Without a key the popup uses sample data and background polling skips requests.
