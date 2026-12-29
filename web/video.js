// Video stays inside the browser. YOLOX Nano raw output is decoded at strides 8, 16 and 32.
let session,
  sourceURL,
  videoRows = [],
  running = false,
  stopRequested = false,
  calibrating = false,
  pairs = [],
  matrix = null;
const movie = $("movie"),
  boxes = $("boxes"),
  mini = $("mini");
const bytes = (s) => Uint8Array.from(atob(s), (x) => x.charCodeAt(0));
async function detector() {
  if (session) return session;
  if (!window.ort) {
    await new Promise((ok, bad) => {
      const scr = document.createElement("script");
      scr.src = "vision/ort.wasm.min.js";
      scr.onload = ok;
      scr.onerror = bad;
      document.head.append(scr);
    });
  }
  ort.env.wasm.numThreads = 1;
  const packed = window.visionAssets;
  if (packed) {
    ort.env.wasm.wasmPaths = {
      wasm: URL.createObjectURL(
        new Blob([bytes(packed.binary)], { type: "application/wasm" }),
      ),
      mjs: URL.createObjectURL(
        new Blob([bytes(packed.module)], { type: "text/javascript" }),
      ),
    };
  } else ort.env.wasm.wasmPaths = new URL("vision/", location.href).href;
  session = await ort.InferenceSession.create(
    packed ? bytes(packed.model) : "vision/yolox_nano.onnx",
    { executionProviders: ["wasm"] },
  );
  return session;
}
function iou(a, b) {
  const area =
    Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
    Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  return area / (a.w * a.h + b.w * b.h - area);
}
function decode(out, img, width, height) {
  const objects = [];
  let i = 0;
  for (const stride of [8, 16, 32])
    for (let row = 0; row < 416 / stride; row++)
      for (let col = 0; col < 416 / stride; col++, i += 85) {
        const ball = out[i + 37] > out[i + 5];
        const confidence = out[i + 4] * out[i + (ball ? 37 : 5)];
        if (confidence < (ball ? 0.22 : 0.24)) continue;
        const cx = (out[i] + col) * stride,
          cy = (out[i + 1] + row) * stride;
        const w = Math.exp(out[i + 2]) * stride,
          h = Math.exp(out[i + 3]) * stride;
        const x = cx - w / 2,
          y = cy - h / 2;
        if (
          ball &&
          (w > width * 0.05 ||
            h > height * 0.08 ||
            Math.max(w / h, h / w) > 1.8)
        )
          continue;
        if (cy < 0 || cy > height || cx < 0 || cx > width || w < 1 || h < 1)
          continue;
        const rgb = [0, 0, 0];
        for (let dx = -1; dx <= 1; dx++)
          for (let dy = 0; dy < 3; dy++) {
            const a = Math.min(
                415,
                Math.max(0, Math.floor(cx + dx * w * 0.14)),
              ),
              b = Math.max(
                0,
                Math.min(415, Math.floor(y + h * (0.22 + 0.08 * dy))),
              );
            for (let c = 0; c < 3; c++)
              rgb[c] += img[(b * 416 + a) * 4 + c] / 9;
          }
        objects.push({
          x: x / width,
          y: y / height,
          w: w / width,
          h: h / height,
          confidence,
          ball,
          rgb,
        });
      }
  return objects;
}
async function detectFrame(model, canvas) {
  const c = canvas.getContext("2d", { willReadFrequently: true });
  const ratio = movie.videoWidth / movie.videoHeight;
  const fraction = ratio > 1.35 ? 0.58 : 1;
  const ratioTile = ratio * fraction;
  const w = Math.round(416 * Math.min(1, ratioTile)),
    h = Math.round(416 / Math.max(1, ratioTile));
  const detections = [];
  for (const left of fraction === 1 ? [0] : [0, 1 - fraction]) {
    c.fillStyle = "#727272";
    c.fillRect(0, 0, 416, 416);
    c.drawImage(
      movie,
      left * movie.videoWidth,
      0,
      movie.videoWidth * fraction,
      movie.videoHeight,
      0,
      0,
      w,
      h,
    );
    const pixels = c.getImageData(0, 0, 416, 416).data;
    const plane = 416 * 416,
      arr = new Float32Array(plane * 3);
    for (let i = 0; i < plane; i++) {
      arr[i] = pixels[i * 4 + 2];
      arr[i + plane] = pixels[i * 4 + 1];
      arr[i + 2 * plane] = pixels[i * 4];
    }
    const feeds = {
      [model.inputNames[0]]: new ort.Tensor("float32", arr, [1, 3, 416, 416]),
    };
    const result = await model.run(feeds);
    for (const p of decode(result[model.outputNames[0]].data, pixels, w, h)) {
      p.x = left + p.x * fraction;
      p.w *= fraction;
      detections.push(p);
    }
  }
  const keep = [];
  for (const p of detections.sort((a, b) => b.confidence - a.confidence)) {
    if (keep.some((q) => p.ball === q.ball && (iou(p, q) > 0.4 || p.ball)))
      continue;
    keep.push(p);
  }
  return keep;
}
function foot(p) {
  return [p.x + p.w * 0.5, p.y + p.h * (p.ball ? 0.5 : 1)];
}
function colorDist(a, b) {
  return Math.hypot(...a.map((v, i) => v - b[i]));
}
function shirts(rows) {
  const people = rows.flatMap((f) => f.objects).filter((p) => !p.ball);
  if (people.length < 2) return;
  let centers = [
    people[0].rgb,
    people.reduce(
      (a, p) =>
        colorDist(p.rgb, people[0].rgb) > colorDist(a, people[0].rgb)
          ? p.rgb
          : a,
      people[0].rgb,
    ),
  ];
  for (let n = 0; n < 8; n++) {
    const sums = [
        [0, 0, 0],
        [0, 0, 0],
      ],
      counts = [0, 0];
    for (const p of people) {
      p.cluster =
        colorDist(centers[0], p.rgb) < colorDist(centers[1], p.rgb) ? 0 : 1;
      counts[p.cluster]++;
      p.rgb.forEach((v, i) => (sums[p.cluster][i] += v));
    }
    centers = sums.map((s, i) =>
      counts[i] ? s.map((v) => v / counts[i]) : centers[i],
    );
  }
}
// Greedy one-to-one association over motion-gated, appearance-weighted pairs.
function associate(tracks, objects, t) {
  const costs = [];
  for (const p of objects)
    for (const q of tracks) {
      const dt = t - q.last;
      if (p.ball !== q.ball || dt > 0.8) continue;
      const predicted = q.pos.map((x, i) => x + q.v[i] * dt);
      const d = dist(predicted, foot(p));
      if (
        d >
        (p.ball ? 0.28 : Math.max(0.045, p.h * 0.9)) * Math.max(1, dt / 0.25)
      )
        continue;
      costs.push({ p, q, cost: d + 0.00016 * colorDist(q.rgb, p.rgb) });
    }
  for (const { p, q } of costs.sort((a, b) => a.cost - b.cost)) {
    if (p.id || q.last === t) continue;
    const pos = foot(p);
    q.v = q.v.map(
      (v, i) => v * 0.4 + (0.6 * (pos[i] - q.pos[i])) / (t - q.last),
    );
    Object.assign(q, { last: t, pos, rgb: p.rgb });
    p.id = q.id;
  }
  for (const p of objects)
    if (!p.id) {
      p.id = tracks.length + 1;
      tracks.push({
        id: p.id,
        pos: foot(p),
        v: [0, 0],
        ball: p.ball,
        last: t,
        rgb: p.rgb,
      });
    }
}
function homography(pairs) {
  const a = [];
  for (const [[x, y], [u, v]] of pairs) {
    a.push(
      [x, y, 1, 0, 0, 0, -x * u, -y * u, u],
      [0, 0, 0, x, y, 1, -x * v, -y * v, v],
    );
  }
  for (let i = 0; i < 8; i++) {
    let best = i;
    for (let j = i + 1; j < 8; j++)
      if (Math.abs(a[j][i]) > Math.abs(a[best][i])) best = j;
    if (Math.abs(a[best][i]) < 1e-8) return null;
    [a[i], a[best]] = [a[best], a[i]];
    a[i] = a[i].map((v) => v / a[i][i]);
    for (let j = 0; j < 8; j++)
      if (j !== i) a[j] = a[j].map((v, k) => v - a[j][i] * a[i][k]);
  }
  const h = a.map((row) => row[8]);
  return pairs.every(
    ([p, q]) => project(p, h) && dist(project(p, h), q) < 0.001,
  )
    ? h
    : null;
}
function project([x, y], h) {
  const scale = h[6] * x + h[7] * y + 1;
  return Math.abs(scale) < 1e-8
    ? null
    : [
        (x * h[0] + y * h[1] + h[2]) / scale,
        (x * h[3] + y * h[4] + h[5]) / scale,
      ];
}
// Corrections are scoped to one temporary track in the current analysis.
let reviewId = 0;
const corrections = new Map();
function reviewTracks() {
  reviewId = 0;
  corrections.clear();
  const counts = new Map();
  for (const row of videoRows)
    for (const p of row.objects) {
      if (p.ball) continue;
      counts.set(p.id, (counts.get(p.id) || 0) + 1);
    }
  $("trackTools").hidden = !counts.size;
  const track = $("trackId");
  track.replaceChildren(new Option("All tracks", "0"));
  [...counts]
    .sort((a, b) => b[1] - a[1])
    .forEach(([id, n]) =>
      track.add(new Option("#" + id + " · " + n + " frames", id)),
    );
  track.onchange = () => {
    reviewId = +track.value;
    $("override").disabled = !reviewId;
    $("override").value = corrections.get(reviewId) ?? "auto";
    if (reviewId) {
      movie.pause();
      const first = videoRows.find((r) =>
        r.objects.some((p) => p.id === reviewId),
      );
      movie.currentTime = first.t;
    }
    overlay();
  };
  $("override").value = "auto";
  $("override").disabled = true;
  $("override").onchange = (e) => {
    if (!reviewId) return;
    if (e.target.value === "auto") corrections.delete(reviewId);
    else corrections.set(reviewId, e.target.value);
    overlay();
  };
}
function trackColor(p) {
  const corrected = corrections.get(p.id);
  if (corrected === "exclude") return "#989ca5";
  return p.ball ? "#fff" : Number(corrected ?? p.cluster) ? violet : lime;
}
function reviewPath(c, scale) {
  if (!reviewId) return;
  let prev, t;
  for (const row of videoRows) {
    const p = row.objects.find((q) => q.id === reviewId);
    if (!p) continue;
    const pos = scale(foot(p));
    if (!pos) {
      prev = null;
      continue;
    }
    const past = row.t <= movie.currentTime + 0.001;
    if (prev && row.t - t < 0.3)
      line(
        c,
        prev,
        pos,
        past ? "white" : "#ffffff80",
        c.canvas === mini ? 0.45 : 3,
      );
    dot(c, pos, c.canvas === mini ? 0.56 : 3.8, past ? "white" : trackColor(p));
    prev = pos;
    t = row.t;
  }
}

function videoPitch() {
  const c = pitch(mini);
  pairs.forEach((pair, i) => {
    if (pair[1]) token(c, pair[1], i + 1, "white", 2.8);
  });
  if (!matrix) return;
  reviewPath(c, (point) => {
    const q = project(point, matrix);
    return q && q[0] >= 0 && q[1] >= 0 && q[0] <= 105 && q[1] <= 68 ? q : null;
  });
  for (const p of activeObjects()) {
    const pos = project(foot(p), matrix);
    if (pos && pos[0] >= 0 && pos[0] <= 105 && pos[1] >= 0 && pos[1] <= 68)
      dot(c, pos, p.ball ? 1 : 1.9, trackColor(p), "#101217");
  }
}
function activeObjects() {
  if (!videoRows.length) return [];
  const t = movie.currentTime;
  const row = videoRows.reduce((a, b) =>
    Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a,
  );
  return Math.abs(row.t - t) <= 0.21 ? row.objects : [];
}
function overlay() {
  $("scrub").value = movie.currentTime;
  $("stampTime").value = clock(movie.currentTime);
  const c = boxes.getContext("2d"),
    w = boxes.width,
    h = boxes.height;
  c.clearRect(0, 0, w, h);
  c.lineWidth = 2;
  c.font = "bold 15px Arial";
  const objs = activeObjects();
  reviewPath(c, ([x, y]) => [x * w, y * h]);
  for (const p of objs) {
    c.lineWidth = p.id === reviewId ? 4 : 2;
    c.globalAlpha = reviewId && p.id !== reviewId ? 0.36 : 1;
    c.fillStyle = c.strokeStyle = trackColor(p);
    c.strokeRect(p.x * w, p.y * h, p.w * w, p.h * h);
    c.fillRect(p.x * w, p.y * h - 18, 38, 18);
    c.fillStyle = "#111";
    c.fillText(p.ball ? "ball" : "#" + p.id, p.x * w + 2, p.y * h - 4);
  }
  c.globalAlpha = 1;
  pairs.forEach(([[x, y]], i) => token(c, [x * w, y * h], i + 1, "white", 14));
  videoPitch();
  $("vStats").textContent = videoRows.length
    ? objs.filter((p) => !p.ball).length +
      " people · " +
      (objs.some((p) => p.ball) ? "possible ball" : "no ball detected")
    : "";
}
function seekMovie(t) {
  if (Math.abs(movie.currentTime - t) < 0.00001 && movie.readyState >= 2)
    return Promise.resolve();
  return new Promise((ok, bad) => {
    const done = () => {
      clearTimeout(timer);
      ok();
    };
    const timer = setTimeout(() => {
      movie.removeEventListener("seeked", done);
      bad(Error("Decode timeout"));
    }, 6000);
    movie.addEventListener("seeked", done, { once: true });
    movie.currentTime = t;
  });
}
async function analyze() {
  if (running) {
    stopRequested = true;
    return;
  }
  running = true;
  stopRequested = false;
  movie.pause();
  const begin = movie.currentTime,
    end = Math.min(movie.duration, begin + 10);
  const work = document.createElement("canvas");
  work.width = work.height = 416;
  const tracks = [];
  videoRows = [];
  reviewTracks();
  for (const id of ["replace", "moviePlay", "scrub", "cal", "download"])
    $(id).disabled = true;
  $("detect").textContent = "Stop analysis";
  try {
    $("progress").textContent = "Loading YOLOX Nano on this device…";
    const model = await detector();
    for (let t = begin; t < end - 0.005 && !stopRequested; t += 0.25) {
      await seekMovie(t);
      const objects = await detectFrame(model, work);
      associate(tracks, objects, t);
      videoRows.push({ t, objects });
      $("progress").textContent =
        "Tracking at 4 Hz · " + videoRows.length + " frames analyzed";
      overlay();
    }
    shirts(videoRows);
    await seekMovie(begin);
    $("progress").textContent =
      (stopRequested ? "Stopped. " : "") +
      videoRows.length +
      " frames · " +
      tracks.length +
      " track IDs. " +
      (tracks.length
        ? "Play the clip to inspect detections."
        : "Try a clearer view or an earlier time.");
  } catch (e) {
    console.error(e);
    $("progress").textContent =
      "Could not analyze the clip. Check browser WebAssembly support, video codec and model assets.";
  } finally {
    running = false;
    reviewTracks();
    for (const id of ["replace", "moviePlay", "scrub", "cal"])
      $(id).disabled = false;
    $("download").disabled = !videoRows.length;
    $("detect").textContent = "Analyze clip";
    overlay();
  }
}
function calibration() {
  $("cal").textContent = calibrating
    ? "Cancel"
    : matrix
      ? "Recalibrate"
      : "Calibrate";
  boxes.style.pointerEvents = calibrating ? "auto" : "none";
  $("calmsg").textContent = calibrating
    ? pairs.length && !pairs.at(-1)[1]
      ? "Click the same landmark on the pitch below."
      : "Click landmark " +
        (pairs.length + 1) +
        " of 4 in the video. Spread points out, avoiding straight lines."
    : matrix
      ? "Projected feet · Fixed camera only. Check alignment against markings."
      : "Pair four video landmarks with this pitch to project a fixed view.";
  overlay();
}
function videoControls() {
  $("replace").onclick = () => $("file").click();
  $("file").onchange = (e) => {
    const file = e.target.files[0];
    if (!file || running) return;
    if (sourceURL) URL.revokeObjectURL(sourceURL);
    sourceURL = URL.createObjectURL(file);
    movie.src = sourceURL;
    videoRows = [];
    reviewTracks();
    pairs = [];
    matrix = null;
    calibrating = false;
    calibration();
    $("download").disabled = true;
    $("progress").textContent = "Opening clip…";
  };
  movie.onloadeddata = () => {
    if (!isFinite(movie.duration) || !movie.videoWidth) {
      movie.onerror();
      return;
    }
    movie.style.display = boxes.style.display = "block";
    $("drop").hidden = true;
    $("film").style.aspectRatio = movie.videoWidth + "/" + movie.videoHeight;
    boxes.width = 1280;
    boxes.height = Math.round((1280 * movie.videoHeight) / movie.videoWidth);
    $("scrub").max = movie.duration;
    for (const id of ["moviePlay", "scrub", "detect", "cal"])
      $(id).disabled = false;
    $("progress").textContent =
      "Choose a start time, then analyze up to 40 frames locally.";
    overlay();
  };
  movie.onerror = () => {
    $("progress").textContent =
      "Unsupported clip. Try an MP4 or WebM your browser can decode.";
    for (const id of ["moviePlay", "scrub", "detect", "cal"])
      $(id).disabled = true;
  };
  movie.onplay = () => {
    $("moviePlay").textContent = "Pause";
    function loop() {
      overlay();
      if (!movie.paused) requestAnimationFrame(loop);
    }
    loop();
  };
  movie.onpause = () => {
    $("moviePlay").textContent = "Play";
  };
  movie.onseeked = overlay;
  $("moviePlay").onclick = () => (movie.paused ? movie.play() : movie.pause());
  $("scrub").oninput = (e) => (movie.currentTime = +e.target.value);
  $("detect").onclick = analyze;
  $("cal").onclick = () => {
    movie.pause();
    calibrating = !calibrating;
    pairs = [];
    matrix = null;
    calibration();
  };
  boxes.onclick = (e) => {
    if (!calibrating || (pairs.length && !pairs.at(-1)[1])) return;
    pairs.push([
      [e.offsetX / boxes.clientWidth, e.offsetY / boxes.clientHeight],
    ]);
    calibration();
  };
  mini.onclick = (e) => {
    if (!calibrating || !pairs.length || pairs.at(-1)[1]) return;
    pairs
      .at(-1)
      .push([
        (e.offsetX / mini.clientWidth) * 115 - 5,
        (e.offsetY / mini.clientHeight) * 75 - 3.5,
      ]);
    if (pairs.length === 4) {
      matrix = homography(pairs);
      calibrating = false;
    }
    calibration();
    if (pairs.length === 4 && !matrix)
      $("calmsg").textContent =
        "Degenerate points. Recalibrate using four widely separated landmarks.";
  };
  $("download").onclick = () => {
    const blob = new Blob(
      [
        JSON.stringify({
          units: "normalized video xywh; optional pitch in metres",
          pairs,
          matrix,
          trackEdits: Object.fromEntries(corrections),
          frames: videoRows.map((f) => ({
            t: f.t,
            objects: f.objects
              .filter((p) => corrections.get(p.id) !== "exclude")
              .map((p) => ({
                ...p,
                cluster: corrections.has(p.id)
                  ? Number(corrections.get(p.id))
                  : p.cluster,
                pitch: matrix ? project(foot(p), matrix) : null,
              })),
          })),
        }),
      ],
      { type: "application/json" },
    );
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "fc-tracks.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };
}
