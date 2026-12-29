let side = "Home",
  view = 0,
  player = 0,
  shotPlay;
const sides = ["Home", "Away"];
function roster(team) {
  return Object.keys(match.players)
    .map(Number)
    .filter((i) => match.players[i].team === team);
}
function heat(canvas, ids, color) {
  const c = pitch(canvas);
  const grid = document.createElement("canvas");
  grid.width = 420;
  grid.height = 270;
  const g = grid.getContext("2d");

  const values = match.players[ids[0]].heat.map((_, i) =>
    ids.reduce((a, n) => a + match.players[n].heat[i], 0),
  );
  const density = new Float32Array(420 * 270);
  // Smooth occupancy before applying the palette. Do not stack alpha until saturated.
  values.forEach((v, i) => {
    if (!v) return;
    const cx = (i % 42) * 10 + 5,
      cy = Math.floor(i / 42) * 10 + 5;
    for (let y = Math.max(0, cy - 22); y < Math.min(270, cy + 23); y++)
      for (let x = Math.max(0, cx - 22); x < Math.min(420, cx + 23); x++) {
        density[y * 420 + x] +=
          v * Math.exp(-((cx - x) ** 2 + (cy - y) ** 2) / 140);
      }
  });
  const max = density.reduce((a, b) => Math.max(a, b), 0);
  if (!max) return;
  const img = g.createImageData(420, 270);
  for (let k = 0; k < img.data.length; k += 4) {
    const a = Math.pow(density[k / 4] / max, 0.68);
    const ramp =
      color === lime
        ? [
            [0, 80, 99],
            [0, 180, 136],
            [178, 248, 72],
            [255, 197, 57],
            [255, 87, 49],
          ]
        : [
            [6, 80, 122],
            [41, 126, 201],
            [143, 104, 255],
            [243, 107, 203],
            [255, 222, 145],
          ];
    const i = Math.min(3, Math.floor(a * 4)),
      f = a * 4 - i;
    for (let j = 0; j < 3; j++)
      img.data[k + j] = ramp[i][j] * (1 - f) + ramp[i + 1][j] * f;
    img.data[k + 3] = Math.min(239, a * 480);
  }
  g.putImageData(img, 0, 0);
  c.drawImage(grid, 0, 0, 105, 68);
  markings(c);
}
function network(c, ids, color) {
  const nodes = {},
    counts = new Map();
  index.forEach(([, t, team, p], i) => {
    if (team !== side) return;
    const [recipient, x, y, dir] = match.links[i];
    if (!nodes[p]) nodes[p] = [0, 0, 0];
    nodes[p][0] += dir === 1 ? x : 105 - x;
    nodes[p][1] += dir === 1 ? y : 68 - y;
    nodes[p][2]++;
    const key = p + "-" + recipient;
    counts.set(key, 1 + (counts.get(key) || 0));
  });
  const pos = (n) => nodes[n].slice(0, 2).map((x) => x / nodes[n][2]);
  const pairs = [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .filter(([key]) => !player || key.split("-").includes(String(player)));
  pairs
    .slice(0, player ? 20 : 25)
    .reverse()
    .forEach(([key, v]) => {
      const [a, b] = key.split("-");
      if (nodes[a] && nodes[b])
        line(c, pos(a), pos(b), color + "b3", Math.min(1.2, 0.12 + 0.055 * v));
    });
  for (const id of ids)
    if (nodes[id])
      token(
        c,
        pos(id),
        id,
        id === player ? "white" : color,
        1.6 + nodes[id][2] / 95,
      );
  return (
    pairs
      .slice(0, 3)
      .map(([k, v]) => "#" + k.replace("-", " → #") + " (" + v + ")")
      .join(" · ") || "No passes"
  );
}
function showShot(k) {
  const s = match.shots[k];
  clearInterval(shotPlay);
  explain(
    "Shot at " + clock(s.time),
    s.team +
      " #" +
      s.player +
      " · " +
      s.result.toLowerCase().replaceAll("-", " · ") +
      " · " +
      s.xg.toFixed(2) +
      " xG",
  );
  $("body").insertAdjacentHTML(
    "beforeend",
    '<canvas id="shotPitch" width="920" height="600"></canvas><div class="row"><button id="shotToggle">Pause</button><input aria-label="Shot position" type="range" min="0" max="40" id="shotSeek"><output id="shotTime"></output></div>',
  );
  let kf = 0;
  function paint() {
    const c = pitch($("shotPitch")),
      pts = s.frames[kf];
    for (let j = 1; j <= kf; j++)
      line(c, s.frames[j - 1].at(-1), s.frames[j].at(-1), "#fff", 0.35);
    s.ids.forEach((id, i) => {
      if (pts[i] && id === s.player)
        dot(c, pts[i], 3, "transparent", "white", 0.32);
      token(c, pts[i], id, sideColor(match.players[id].team), 2);
    });
    if (pts.at(-1)) dot(c, pts.at(-1), 0.95, "#fff", "#0a0a0a");
    $("shotSeek").value = kf;
    $("shotTime").textContent = ((kf - 25) / 5).toFixed(1) + " s";
  }
  function stop() {
    clearInterval(shotPlay);
    shotPlay = null;
    $("shotToggle").textContent = "Play";
  }
  function run() {
    if (kf === s.frames.length - 1) kf = 0;
    paint();
    $("shotToggle").textContent = "Pause";
    shotPlay = setInterval(() => {
      if (!modal.open || !$("shotPitch")) return clearInterval(shotPlay);
      kf++;
      paint();
      if (kf >= s.frames.length - 1) stop();
    }, 200);
  }
  $("shotSeek").oninput = (e) => {
    stop();
    kf = +e.target.value;
    paint();
  };
  $("shotToggle").onclick = () => (shotPlay ? stop() : run());
  run();
}
function analysisView() {
  const ids = roster(side),
    color = sideColor(side);
  const c = pitch($("map")),
    focusIds = player ? [player] : ids;
  const attempts = match.shots.filter((s) => focusIds.includes(s.player));
  if (!view) heat($("map"), focusIds, color);
  const links = view === 1 ? network(c, ids, color) : "";
  if (view === 2)
    attempts.forEach((s) => {
      const goal = s.result.endsWith("GOAL");
      const p = [s.x * 105, s.y * 68];
      dot(c, p, 1.1 + s.xg * 4, goal ? color : "#101216ac", color, 0.28);
      if (goal) label(c, p, "G", 1.7, "#14171b");
    });
  $("insight").textContent = [
    "Warmer colors show where players spent more time. Each map is normalized independently across both halves in the original pitch coordinates.",
    "Average pass origins, attacking right. Heavier lines indicate more passes. Most frequent links: " +
      links,
    "Both halves in stadium coordinates. G marks goals. Radius increases with estimated shot quality. Choose a shot below to replay it.",
  ][view];
  $("summary").innerHTML =
    '<div class="eyebrow">FULL TIME &nbsp; / &nbsp; GAME 02</div><h2>Home &nbsp; ' +
    standings(Infinity) +
    " &nbsp; Away</h2>";
  const ctrl = match.control,
    total = ctrl.reduce((a, b) => a + b);
  const rows = [
    ["Passes", (t) => index.filter((a) => a[2] === t).length],
    ["Shots", (t) => match.shots.filter((s) => s.team === t).length],
    [
      "On target",
      (t) =>
        match.shots.filter(
          (s) => s.team === t && s.result.includes("ON TARGET"),
        ).length,
    ],
    [
      "Expected goals",
      (t) =>
        match.shots
          .filter((s) => s.team === t)
          .reduce((a, b) => a + b.xg, 0)
          .toFixed(2),
    ],
    ["Ball proximity", (t) => pct(ctrl[sides.indexOf(t)] / total)],
  ];
  rows.forEach(
    ([title, f]) =>
      ($("summary").innerHTML +=
        '<div class="row statrow"><b>' +
        f("Home") +
        "</b>" +
        title +
        "<b>" +
        f("Away") +
        "</b></div>"),
  );
  $("summary").innerHTML +=
    "<p>" +
    pct(ctrl[2] / total) +
    ' unassigned. Proximity counts frames where a team has the nearest player within 2 m of an in-bounds ball.</p><p>Expected goals estimates use distance, angle and shot type. <a class=credit href="#models">Try the shot model ↗</a></p>';
  $("leaders").innerHTML =
    '<div class="eyebrow">' +
    side.toUpperCase() +
    " &nbsp; / &nbsp; " +
    (player ? "PLAYER " + player : "ALL PLAYERS") +
    '</div><h3>Shot replays</h3><div class="row" id="shotButtons"></div><h3>Player profiles</h3><div class="row" id="playerButtons"></div>';
  if (!attempts.length) $("shotButtons").textContent = "No recorded shots.";
  for (const s of attempts) {
    const button = document.createElement("button");
    button.textContent = clock(s.time) + " · #" + s.player;
    if (s.result.endsWith("GOAL")) {
      button.innerHTML += svg("goal");
      button.style.color = color;
    }
    button.onclick = () => showShot(match.shots.indexOf(s));
    $("shotButtons").append(button);
  }
  for (const id of ids) {
    const b = document.createElement("button");
    b.textContent = "#" + id;
    b.onclick = () => profile(id);
    $("playerButtons").append(b);
  }
}
function profile(id) {
  const p = match.players[id];
  const passes = index
    .map((e, i) => (e[3] === id ? i : -1))
    .filter((i) => i >= 0);
  explain(
    p.team + " #" + id,
    (p.meters / 1000).toFixed(2) +
      " km estimated travel · " +
      passes.length +
      " passes · " +
      match.links.filter((l) => l[0] === id).length +
      " receptions",
  );
  $("body").insertAdjacentHTML(
    "beforeend",
    '<canvas width="920" height="600" id="playerHeat"></canvas><p>Tracked occupancy across both halves. Distance excludes steps faster than 13 m/s and may include tracking jitter.</p><div class="row"><button id="pickPlayer">Show analysis</button><button id="sample">Random pass ↗</button></div>',
  );
  heat($("playerHeat"), [id], sideColor(p.team));
  $("sample").disabled = !passes.length;
  $("sample").onclick = () =>
    openPass(passes[Math.floor(Math.random() * passes.length)]);
  $("pickPlayer").onclick = () => {
    modal.close();
    location.hash = "match";
    changeSide(p.team);
    $("roster").value = id;
    player = id;
    setView(0);
    window.scrollTo(0, 0);
  };
}
function changeSide(s) {
  side = s;
  player = 0;
  [...$("side").children].forEach((b) =>
    b.setAttribute("aria-pressed", b.textContent === side),
  );
  $("roster").replaceChildren(new Option("All players", 0));
  roster(s).forEach((id) => $("roster").add(new Option("Player " + id, id)));
  analysisView();
}
function setView(i) {
  view = i;
  [...$("views").children].forEach((b, j) =>
    b.setAttribute("aria-pressed", i === j),
  );
  analysisView();
  if (!limited)
    $("map").animate([{ opacity: 0.2 }, { opacity: 1 }], { duration: 420 });
}
function analysisControls() {
  changeSide("Home");
  [...$("side").children].forEach(
    (b) => (b.onclick = () => changeSide(b.textContent)),
  );
  [...$("views").children].forEach((b, i) => (b.onclick = () => setView(i)));
  $("roster").onchange = (e) => {
    player = +e.target.value;
    analysisView();
  };
}
function shotEstimate(x, y, header) {
  const distance = Math.hypot(x, y);
  const angle = Math.atan2(7.32 * x, distance * distance - 3.66 ** 2);
  const [bias, range, opening, body] = xg.weights;
  const z =
    bias + (range * distance) / 15 + opening * angle + body * Number(header);
  return { distance, angle, probability: 1 / (1 + Math.exp(-z)) };
}

function shotLab() {
  const canvas = $("shotLab"),
    c = canvas.getContext("2d");
  const parts = [...$("bodyPart").children];
  let x = 91,
    y = 30,
    header = false;
  function drawShot() {
    x = Math.max(49, Math.min(104.5, x));
    y = Math.max(15, Math.min(53, y));
    const s = shotEstimate(105 - x, y - 34, header);
    $("liveXG").textContent = s.probability.toFixed(3) + " xG";
    $("geometry").textContent =
      s.distance.toFixed(1) +
      " m from goal · " +
      ((180 * s.angle) / Math.PI).toFixed(1) +
      "° opening · " +
      pct(s.probability) +
      " estimated scoring chance";
    c.setTransform(15, 0, 0, 15, -48 * 15, -14 * 15);
    c.drawImage(turf, -5, -3.5, 115, 75);
    const point = [x, y],
      left = [105, 30.34],
      right = [105, 37.66];
    const light = c.createLinearGradient(x, y, 105, 34);
    light.addColorStop(0, lime + "18");
    light.addColorStop(1, lime + "99");
    c.fillStyle = light;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(...left);
    c.lineTo(...right);
    c.fill();
    for (const post of [left, right]) {
      line(c, point, post, lime, 0.15);
      dot(c, post, 0.3, "white");
    }
    dot(c, point, 1.75, "#ffffff33", lime, 0.12);
    dot(c, point, 0.88, "white", "#152119", 0.14);
  }
  function move(e) {
    const rect = canvas.getBoundingClientRect();
    x = 48 + (60 * (e.clientX - rect.left)) / rect.width;
    y = 14 + (40 * (e.clientY - rect.top)) / rect.height;
    drawShot();
  }
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId);
    move(e);
  };
  canvas.onpointermove = (e) => {
    if (canvas.hasPointerCapture(e.pointerId)) move(e);
  };
  canvas.onkeydown = (e) => {
    const delta = {
      ArrowRight: [1, 0],
      ArrowLeft: [-1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    }[e.key];
    if (!delta) return;
    e.preventDefault();
    x += delta[0];
    y += delta[1];
    drawShot();
  };
  parts.forEach(
    (b, i) =>
      (b.onclick = () => {
        header = !!i;
        parts.forEach((el) => el.setAttribute("aria-pressed", el === b));
        drawShot();
      }),
  );
  drawShot();
}
function metricsTable(data, g, id, n) {
  const rows = [
    ["Nearest", data.nearest],
    ["Logit", data.model],
    ["Graph AI", g],
  ];
  return `<section class="card padded">
    <div class="eyebrow">GAME 0${id} &nbsp; / &nbsp; ${n.toLocaleString("en-US")} PASSES</div>
    <h2>${id === 2 ? "Replay match" : "Independent match"}</h2>
    <table aria-label="Game ${id} receiver predictions">
    <tr><th>Model</th><th>Top 1</th><th>Top 3</th><th>MRR</th></tr>
    ${rows.map(([name, m]) => `<tr><td>${name}</td><td>${pct(m.top1)}</td><td>${pct(m.top3)}</td><td>${m.mrr.toFixed(3)}</td></tr>`).join("")}
    </table>
    <p><b>${Math.round(g.top1 * n)} correct first choices.</b> The graph picked the right receiver ${Math.round((g.top1 - data.model.top1) * n)} more times than logit.</p>
    ${id === 2 ? '<button id="hit">See a hit ↗</button> <button id="miss">See a miss ↗</button>' : "<p>The same weights were applied to Game 3 without retraining. Only summary results are available for this match.</p>"}
  </section>`;
}

function models() {
  const g = match.graph;
  $("metrics").innerHTML = `
    ${metricsTable(report, g, 2, report.test)}
    ${metricsTable(validation, validation.graph, 3, validation.used)}
    <section class="card padded wide"><div class="eyebrow">RECEIVER RANKING</div>
    <h2>What changed across matches?</h2>
    <p>Given the passer and the moment of release, rank ten teammates. The graph trained on ${report.train} passes from Game 1. First-choice accuracy fell ${((g.top1 - validation.graph.top1) * 100).toFixed(1)} percentage points between tests. Two matches are too few to infer performance in a new league.</p>
    <p>Top 3 counts the actual receiver among the first three picks. Mean reciprocal rank (MRR) averages one divided by the receiver’s rank. The scores measure relative preference and are uncalibrated.</p></section>
    <section class="card padded">
    <div class="eyebrow">GRAPH ARCHITECTURE</div><h2>22 players, 110 edges</h2>
    <canvas id="edges" width="920" height="600" aria-label="Five nearest neighbors for each player in the selected pass"></canvas>
    <p>Each player receives messages from their five closest neighbors. The network combines distances, team membership, position and velocity. One output ranks receivers using passing lanes. Another corrects constant-velocity forecasts.</p>
    </section>
    <section class="card padded"><div class="eyebrow">ONE-SECOND FORECAST</div><h2>How far off were the runs?</h2>
    <table><tr><th>Mean error</th><th>Game 2</th><th>Game 3</th></tr>
    <tr><td>Maintain speed¹</td><td>${g.inertia.toFixed(3)} m</td><td>${validation.inertia.toFixed(3)} m</td></tr>
    <tr><td>Graph AI</td><td>${g.fde.toFixed(3)} m</td><td>${validation.fde.toFixed(3)} m</td></tr></table>
    <p>¹ Continue in the same direction at the same speed. We measure the distance between the predicted and recorded position after one second, averaged over tracked players.</p>
    <p>Only Metrica coordinates at release and 0.4 seconds earlier enter the model. Later positions supply training targets and replay frames. Video lab runs a separate detection experiment.</p>
    <button id="runsDemo">Inspect forecasts ↗</button></section>
    <section class="card padded"><div class="eyebrow">EXPECTED GOALS &nbsp; / &nbsp; INTERACTIVE</div>
    <h2>Where would you shoot?</h2>
    <p>Drag the ball or use arrow keys. Try the same shot as a header.</p>
    <canvas id="shotLab" width="900" height="600" tabindex="0" aria-label="Shot position. Arrow keys move the ball one metre."></canvas>
    <div class="switch" id="bodyPart"><button aria-pressed="true">Foot</button><button aria-pressed="false">Head / body</button></div>
    </section>
    <section class="card padded"><div class="eyebrow">SHOT QUALITY &nbsp; / &nbsp; LIVE ESTIMATE</div>
    <em id="liveXG"></em><p id="geometry" role="status"></p>
    <p>Logistic regression learned from ${xg.train.toLocaleString("en-US")} shots in ${xg.train_matches} English league matches. We tested it on another ${xg.test.toLocaleString("en-US")} shots across ${xg.test_matches} matches.</p>
    <table><tr><th>Prediction</th><th>Brier score ↓</th></tr><tr><td>Training goal rate</td><td>${xg.base.toFixed(4)}</td></tr><tr><td>Shot model</td><td>${xg.brier.toFixed(4)}</td></tr></table>
    <p>Lower scores mean less squared error. Defender pressure and keeper position are unknown. Estimates for Metrica are illustrative, since the data source and shot labels differ.</p>
    <a class="credit" href="https://doi.org/10.6084/m9.figshare.7770599.v1">Wyscout events · Pappalardo &amp; Massucco ↗</a></section>`;
  shotLab();
  function example(hit) {
    const ids = match.options
      .map((a, i) =>
        (a.indexOf(Math.max(...a)) === match.links[i][4]) === hit ? i : -1,
      )
      .filter((i) => i >= 0);
    $("algorithm").firstElementChild.click();
    setMode("lanes");
    openPass(ids[Math.floor(Math.random() * ids.length)]);
  }
  $("hit").onclick = () => example(true);
  $("miss").onclick = () => example(false);
  $("runsDemo").onclick = () => {
    setMode("runs");
    openPass(current);
  };
}

// Broadcast-style cut of the five scoring sequences, driven by match coordinates.
function highlights() {
  pause();
  const goals = match.shots.filter((s) => s.result.endsWith("GOAL"));
  $("body").innerHTML =
    '<div class="eyebrow">GAME 02 &nbsp; / &nbsp; GOAL REEL</div><div id="cinematic"><canvas id="reel" width="1610" height="1050"></canvas><div id="bug"></div><div id="scorecard"></div><div id="shutter"></div></div><div class="row reelControls"><button id="reelPrev" aria-label="Previous goal">' +
    svg("chevron-left") +
    '</button><button id="reelPlay">Pause</button><div id="segments">' +
    goals.map(() => "<span><b></b></span>").join("") +
    '</div><button id="reelNext" aria-label="Next goal">' +
    svg("chevron-right") +
    "</button></div>";
  modal.classList.add("reelBox");
  modal.showModal();
  let n = 0,
    t = 0,
    paused = false,
    last = performance.now(),
    id,
    lastScored = false;
  const canvas = $("reel");
  function cut(j) {
    n = (j + goals.length) % goals.length;
    t = 0;
    lastScored = false;
    last = performance.now();
    $("scorecard").className = "";
    if (!limited)
      $("shutter").animate(
        [
          { transform: "translateX(-130%) skew(-15deg)" },
          { transform: "translateX(130%) skew(-15deg)" },
        ],
        { duration: 550, easing: "cubic-bezier(.7,0,.2,1)" },
      );
    render();
  }
  function render() {
    const goal = goals[n],
      at = Math.min(35, t * 5),
      k = Math.floor(at),
      frames = goal.frames;
    const a = frames[k],
      b = frames[k + 1] || a;
    const frame = a.map((v, i) =>
      v && b[i] ? v.map((x, j) => x + (at - k) * (b[i][j] - x)) : v,
    );
    const focus = frame[goal.ids.indexOf(goal.player)] || [52, 34];
    const c = pitch(canvas),
      color = sideColor(goal.team);
    if (!limited) {
      const z = 1.18 + 0.39 * Math.min(1, t / 5.7);
      const dx = Math.max(0, Math.min(115 - 115 / z, focus[0] + 5 - 57.5 / z)),
        dy = Math.max(0, Math.min(75 - 75 / z, focus[1] + 3.5 - 37.5 / z));
      c.setTransform(
        z * 14,
        0,
        0,
        z * 14,
        (5 - dx) * z * 14,
        (3.5 - dy) * z * 14,
      );
      c.drawImage(turf, -5, -3.5, 115, 75);
    }
    for (let l = Math.max(1, k - 5); l <= k; l++)
      line(c, frames[l - 1].at(-1), frames[l].at(-1), "#ffffffc0", 0.28);
    dot(c, focus, 2.6, color + "44", color, 0.26);
    goal.ids.forEach((p, j) =>
      token(c, frame[j], p, sideColor(match.players[p].team), 1.65),
    );
    if (frame.at(-1)) dot(c, frame.at(-1), 0.83, "white", "#17191e");
    const scored = t >= 5 + goal.duration;
    $("bug").textContent =
      "HOM  " +
      standings(scored ? goal.time + 0.01 : goal.time) +
      "  AWY   /   " +
      clock(goal.time + Math.min(7, t) - 5);
    if (scored && !lastScored) {
      $("scorecard").innerHTML =
        "<span>GOAL!</span><strong>" +
        goal.team +
        " &nbsp; #" +
        goal.player +
        " &nbsp; / &nbsp; " +
        clock(goal.time) +
        "</strong>";
      $("scorecard").style.setProperty("--accent", color);
      $("scorecard").className = "burst";
      lastScored = true;
    }
    [...$("segments").children].forEach(
      (a, i) =>
        (a.firstChild.style.width =
          (i < n ? 100 : i === n ? (t / 8.5) * 100 : 0) + "%"),
    );
  }
  function loop(now) {
    if (!modal.open || !$("reel")) return;
    if (!paused) {
      t += Math.min(0.1, Math.max(0, now - last) * 0.001);
      if (t >= 8.5) {
        if (n < goals.length - 1) cut(n + 1);
        else {
          paused = true;
          $("reelPlay").textContent = "Replay";
        }
      } else render();
    }
    last = now;
    id = requestAnimationFrame(loop);
  }
  $("reelPrev").onclick = () => cut(n - 1);
  $("reelNext").onclick = () => cut(n + 1);
  $("reelPlay").onclick = () => {
    if (t >= 8.5) cut(0);
    paused = !paused;
    $("reelPlay").textContent = paused ? "Play" : "Pause";
  };
  modal.addEventListener(
    "close",
    () => {
      cancelAnimationFrame(id);
      modal.classList.remove("reelBox");
    },
    { once: true },
  );
  cut(0);
  id = requestAnimationFrame(loop);
}
$("highlights").onclick = highlights;

function diagram() {
  if (!clip || !$("edges")) return;
  const s = startFrame(clip).slice(0, 22),
    canvas = $("edges"),
    c = pitch(canvas);
  s.forEach((a, i) => {
    const order = s
      .map((p, j) => [dist(a, p), j])
      .filter((pair) => pair[1] !== i)
      .sort((a, b) => a[0] - b[0]);
    for (const [, j] of order.slice(0, 5))
      line(c, a, s[j], i === 0 ? lime : "#d1fdd843", i === 0 ? 0.42 : 0.14);
  });
  s.forEach((p, i) =>
    dot(
      c,
      p,
      i === 0 ? 2.1 : 1.48,
      sideColor(i < 11 === (clip.team === "Home") ? "Home" : "Away"),
      "#13161b",
      0.2,
    ),
  );
}

// A separate blind review leaves the user's current replay and model untouched.
async function challenge() {
  explain("Beat the model", "Loading five random plays…");
  const panel = document.createElement("div");
  panel.id = "duel";
  $("body").append(panel);
  const ids = new Set();
  while (ids.size < 5) {
    const k = Math.floor(Math.random() * index.length);
    if (k !== current) ids.add(k);
  }
  let rounds;
  try {
    rounds = await Promise.all(
      [...ids].map(async (k) => ({
        k,
        play: (await load("plays/" + index[k][0]))[k],
      })),
    );
  } catch {
    if (panel.isConnected)
      panel.textContent = "Could not load these plays. Close and try again.";
    return;
  }
  if (!panel.isConnected || !modal.open) return;
  $("body").querySelector("p").remove();
  let i = 0,
    human = 0,
    ai = 0;
  function show() {
    const { play: c, k } = rounds[i];
    const pos = startFrame(c),
      color = sideColor(c.team),
      rivals = sideColor(c.team === "Home" ? "Away" : "Home");
    panel.innerHTML = `
      <div class="row tally"><span>PASS ${i + 1} / 5</span><strong id="duelScore"></strong></div>
      <p>${c.team} #${c.ids[0]} is passing, attacking ${c.direction > 0 ? "right" : "left"}. Pick a teammate on the pitch or below.</p>
      <canvas id="quizField" width="1150" height="750"></canvas>
      <div id="answers"></div><div id="roundResult" role="status"></div>`;
    const canvas = $("quizField");
    const score = () =>
      ($("duelScore").textContent = "YOU  " + human + "   /   GRAPH  " + ai);
    score();
    function paint(pick) {
      const ctx = pitch(canvas);
      if (pick) {
        const end = c.ids.indexOf(c.target);
        if (pick !== end)
          line(ctx, pos[0], pos[pick], "#ff9186", 0.54, [1.3, 0.7]);
        arrow(ctx, pos[0], pos[end], "white", 0.56);
        dot(ctx, pos[end], 3.7, "#fff2", "white", 0.4);
      }
      dot(ctx, pos[0], 3.2, "#fff2", "white", 0.35);
      for (let n = 21; n >= 0; n--)
        token(
          ctx,
          pos[n],
          c.ids[n],
          n < 11 ? color : rivals,
          n < 11 ? 2.15 : 1.8,
        );
    }
    paint();
    if (!limited)
      canvas.animate(
        [
          { opacity: 0.2, translate: "0 8px" },
          { opacity: 1, translate: "none" },
        ],
        { duration: 330 },
      );
    let chosen = false;
    function guess(n) {
      if (chosen) return;
      chosen = true;
      const v = match.options[k],
        best = c.ids[1 + v.indexOf(Math.max(...v))];
      const hit = c.ids[n] === c.target;
      human += Number(hit);
      ai += Number(best === c.target);
      score();
      paint(n);
      $("answers").hidden = true;
      const result = $("roundResult");
      result.innerHTML = `<p><b>${hit ? "Correct!" : "Received by #" + c.target + "."}</b> You picked #${c.ids[n]}. Graph AI picked #${best}.</p>
      ${i === 4 ? "<h3>" + (human === ai ? "A draw" : human > ai ? "You win!" : "Graph AI wins") + "</h3>" : ""}
      <div class="row"><button id="reviewRound">Review #${k + 1} ↗</button><button id="morePlays">${i === 4 ? "Play again" : "Next pass →"}</button></div>`;
      $("reviewRound").onclick = () => openPass(k);
      $("morePlays").onclick = () => (++i === 5 ? challenge() : show());
      $("morePlays").focus({ preventScroll: true });
    }
    canvas.onclick = (e) => {
      const p = [
        (115 * e.offsetX) / canvas.clientWidth - 5,
        (75 * e.offsetY) / canvas.clientHeight - 3.5,
      ];
      const n = pos.slice(1, 11).map((q) => dist(p, q));
      if (Math.min(...n) < 4.2) guess(n.indexOf(Math.min(...n)) + 1);
    };
    c.ids
      .slice(1, 11)
      .map((id, j) => [id, j + 1])
      .sort((a, b) => a[0] - b[0])
      .forEach(([id, j]) => {
        const b = document.createElement("button");
        b.textContent = "#" + id;
        b.style.color = color;
        b.onclick = () => guess(j);
        $("answers").append(b);
      });
  }
  show();
}
$("challenge").onclick = challenge;
