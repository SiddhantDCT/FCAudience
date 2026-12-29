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
      " experimental xG",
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
      "Experimental xG",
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
    " unassigned. Proximity counts frames where a team has the nearest player within 2 m of an in-bounds ball.</p><p>Experimental xG uses distance and angle. Only 24 training shots were available. Treat this as a demonstration.</p>";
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
function models() {
  const g = match.graph;
  $("metrics").innerHTML =
    '<div class="card padded"><div class="eyebrow">RECEIVER RANKING</div><h2>Three ways to read a pass</h2><p>Game 1 supplied ' +
    report.train +
    " training passes. All " +
    report.test +
    " passes from Game 2 were held out for testing. The model knows the passer and release time.</p><table><tr><th>Model</th><th>Top 1</th><th>Top 3</th><th>MRR</th></tr>" +
    [
      ["Nearest", report.nearest],
      ["Logit", report.model],
      ["Graph AI", g],
    ]
      .map(
        ([n, m]) =>
          "<tr><td>" +
          n +
          "</td><td>" +
          pct(m.top1) +
          "</td><td>" +
          pct(m.top3) +
          "</td><td>" +
          m.mrr.toFixed(3) +
          "</td></tr>",
      )
      .join("") +
    '</table><p>Top 3 counts passes for which the receiver ranked first, second or third. Mean reciprocal rank averages one divided by rank. Player scores are relative weights, not calibrated odds.</p></div><div class="card padded"><div class="eyebrow">FIRST CHOICE CORRECT</div><em>' +
    pct(g.top1) +
    "</em><p>" +
    Math.round(g.top1 * report.test) +
    " of " +
    report.test +
    ' passes. A single held-out match cannot establish generalization to other competitions.</p><button id="hit">See a hit ↗</button> <button id="miss">See a miss ↗</button></div><div class="card padded"><div class="eyebrow">GRAPH ARCHITECTURE</div><h2>22 players, 110 edges</h2><canvas id="edges" width="920" height="600" aria-label="Nearest-neighbor edges from selected pass"></canvas><p>Each player receives learned messages from their five closest neighbors. A shared network combines relative distances, team membership, position and recent velocity. One head ranks the ten potential receivers using additional lane features. A second head corrects constant-velocity forecasts.</p><p>All inputs come from release and 0.4 seconds earlier. Later positions provide training targets and replay frames. Metrica supplies the tracking coordinates. Video lab is a separate detector experiment.</p></div><div class="card padded"><div class="eyebrow">1 SECOND FORECAST</div><em>' +
    g.fde.toFixed(2) +
    " m</em><p>Mean position error over tracked players at one second. Constant velocity scored " +
    g.inertia.toFixed(2) +
    " m and holding position scored " +
    g.stationary.toFixed(2) +
    ' m. Lower is better.</p><button id="runsDemo">Inspect forecasts ↗</button></div>';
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
