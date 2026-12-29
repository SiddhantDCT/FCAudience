const $ = (id) => document.getElementById(id),
  canvas = document.querySelector("canvas"),
  ctx = canvas.getContext("2d");
const pct = (n) => (100 * n).toFixed(1) + "%";
const clock = (t) =>
  [Math.floor(t / 60), Math.floor(t % 60)]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
let index,
  clip,
  rank,
  current,
  time,
  revealed,
  playing = false,
  hover,
  last,
  requestId = 0;
async function load(path) {
  if (window.offlineData) return window.offlineData[path];
  const r = await fetch(path + ".json");
  if (!r.ok) throw Error(path);
  return r.json();
}
function pitch() {
  const c = ctx;
  c.setTransform(16, 0, 0, 16, 64, 64);
  c.fillStyle = "#112b24";
  c.fillRect(-4, -4, 113, 76);
  const tint = c.createLinearGradient(0, 0, 105, 68);
  tint.addColorStop(0, "#307656");
  tint.addColorStop(1, "#19503d");
  c.fillStyle = tint;
  c.fillRect(-1.8, -1.8, 108.6, 71.6);
  for (let x = 0; x < 105; x += 15) {
    c.fillStyle = "#ffffff09";
    c.fillRect(x, 0, 7.5, 68);
  }
  c.lineWidth = 0.21;
  c.strokeStyle = "#daefd3a8";
  c.strokeRect(0, 0, 105, 68);
  c.beginPath();
  c.moveTo(52.5, 0);
  c.lineTo(52.5, 68);
  c.stroke();
  function circle(x, y, r, a = 0, b = 2 * Math.PI) {
    c.beginPath();
    c.arc(x, y, r, a, b);
    c.stroke();
  }
  circle(52.5, 34, 9.15);
  circle(52.5, 34, 0.22);
  for (let side of [0, 1]) {
    c.save();
    if (side) {
      c.translate(105, 0);
      c.scale(-1, 1);
    }
    c.strokeRect(0, 13.84, 16.5, 40.32);
    c.strokeRect(0, 24.84, 5.5, 18.32);
    c.strokeRect(-1.5, 30.34, 1.5, 7.32);
    circle(11, 34, 0.23);
    circle(11, 34, 9.15, -0.925, 0.925);
    circle(0, 0, 1, 0, Math.PI / 2);
    circle(0, 68, 1, -Math.PI / 2, 0);
    c.restore();
  }
}
function line(a, b, color, width, dash = []) {
  if (!a || !b) return;
  ctx.beginPath();
  ctx.moveTo(...a);
  ctx.lineTo(...b);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.setLineDash(dash);
  ctx.stroke();
  ctx.setLineDash([]);
}
function dot([x, y], r, fill, stroke = "#132b23", w = 0.23) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, 2 * Math.PI);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = w;
  ctx.strokeStyle = stroke;
  ctx.stroke();
}
function draw() {
  if (!clip) return;
  pitch();
  const frames = clip.frames,
    j = frames.findLastIndex((f) => f[0] <= time + 0.000001);
  const a = frames[Math.max(0, j)],
    b = frames[j + 1] || a,
    t = (time - a[0]) / (b[0] - a[0] || 1);
  const points = a
    .slice(1)
    .map((p, i) =>
      p && b[i + 1] ? p.map((v, k) => v + (b[i + 1][k] - v) * t) : p,
    );
  const release = frames.find((f) => f[0] === 0);
  if ($("routes").checked && Math.abs(time) < 0.001) {
    rank
      .slice(0, 3)
      .reverse()
      .forEach((i) => {
        const top = i === rank[0],
          pos = points[i];
        line(
          points[0],
          pos,
          top ? "#d2ff68" : "#eefcdaa6",
          top ? 0.45 : 0.25,
          [1.1, 0.73],
        );
        dot(
          pos,
          top ? 2.8 : 2.35,
          "#d4ff6014",
          top ? "#d2ff68" : "#ffffff80",
          0.22,
        );
      });
  }
  if (revealed && time >= 0) {
    for (let k = 1; k <= j; k++)
      if (frames[k][0] > 0)
        line(frames[k - 1][23], frames[k][23], "#d3fb72", 0.36);
  }
  const radius = canvas.clientWidth < 550 ? 2.04 : 1.68;
  points.slice(0, 22).forEach((pos, i) => {
    if (!pos) return;
    const isHome = i < 11 === (clip.team === "Home");
    if (i === hover || (revealed && clip.ids[i] === clip.target))
      dot(pos, radius + 1, "#d3fb7244", "#d3fb72", 0.42);
    if (!i) dot(pos, radius + 0.67, "#142d22", "#d3fb72", 0.4);
    dot(pos, radius, isHome ? "#f9fcf5" : "#ffac4f");
    ctx.fillStyle = "#102319";
    ctx.font = "bold " + radius * 0.93 + "px Arial";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(clip.ids[i], pos[0], pos[1] + 0.08);
  });
  const ball = points[22];
  if (ball)
    dot(
      Math.hypot(ball[0] - points[0]?.[0], ball[1] - points[0]?.[1]) < 1 &&
        time === 0
        ? [release[1][0] + 1.65, release[1][1] - 1.45]
        : ball,
      0.76,
      "#152820",
      "#fff",
      0.24,
    );
  $("seek").value = time;
  $("offset").textContent = (time >= 0 ? "+" : "") + time.toFixed(1) + "s";
  $("clock").textContent = clip.half + "H · " + clock(clip.time + time);
}
function outcome() {
  revealed = true;
  const n = rank.findIndex((i) => clip.ids[i] === clip.target) + 1;
  $("outcome").textContent =
    "Received by #" + clip.target + " · Ranked " + n + " of 10";
  $("reveal").textContent = "Next pass →";
}
function pause() {
  playing = false;
  $("play").textContent = "▶︎";
  $("play").setAttribute("aria-label", "Play replay");
  cancelAnimationFrame(requestId);
}
function tick(now) {
  if (!playing) return;
  time = Math.min(
    +$("seek").max,
    time + ((now - last) / 1000) * +$("speed").value,
  );
  last = now;
  if (time >= clip.duration && !revealed) outcome();
  draw();
  if (time >= +$("seek").max) pause();
  else requestId = requestAnimationFrame(tick);
}
function play() {
  if (!clip) return;
  if (playing) return pause();
  if (time >= +$("seek").max) time = +$("seek").min;
  playing = true;
  $("play").textContent = "Ⅱ";
  $("play").setAttribute("aria-label", "Pause replay");
  last = performance.now();
  requestId = requestAnimationFrame(tick);
}
function reset() {
  if (!clip) return;
  pause();
  time = 0;
  revealed = false;
  $("outcome").textContent = "";
  $("reveal").textContent = "Reveal receiver ↗";
  draw();
}
async function select(k) {
  pause();
  current = (k + index.length) % index.length;
  clip = null;
  $("choices").replaceChildren();
  $("outcome").textContent = "Loading pass…";
  pitch();
  const id = current;
  $("passes").value = id;
  try {
    const group = await load("plays/" + index[id][0]);
    if (id !== current) return;
    clip = group[id];
    hover = null;
    rank = clip.scores
      .map((_, i) => i + 1)
      .sort((a, b) => clip.scores[b - 1] - clip.scores[a - 1]);
    $("passer").textContent =
      clip.team.toUpperCase() +
      "  ·  PASSER #" +
      clip.ids[0] +
      "  " +
      (clip.direction > 0 ? "→" : "←");
    $("choices").replaceChildren();
    for (const i of rank.slice(0, 5)) {
      const p = clip.scores[i - 1],
        el = document.createElement("button");
      el.className = "option";
      el.innerHTML =
        '<span class="number">' +
        clip.ids[i] +
        "</span><span>Player " +
        clip.ids[i] +
        '<span class="bar"><b style="width:' +
        pct(p) +
        '"></b></span></span><strong>' +
        pct(p) +
        "</strong>";
      el.onmouseenter = el.onfocus = () => {
        hover = i;
        draw();
      };
      el.onmouseleave = el.onblur = () => {
        hover = null;
        draw();
      };
      el.onclick = () => {
        hover = i;
        draw();
      };
      $("choices").append(el);
    }
    $("seek").min = clip.frames[0][0];
    $("seek").max = clip.frames.at(-1)[0];
    reset();
  } catch (e) {
    if (id !== current) return;
    $("outcome").textContent = "Clip unavailable. Choose another pass.";
    console.error(e);
  }
}
async function start() {
  let report;
  [index, report] = await Promise.all([load("index"), load("report")]);
  index.forEach(([, t, team, , half], i) =>
    $("passes").add(
      new Option(
        "#" + String(i + 1).padStart(3, "0") + " · " + clock(t) + " · " + team,
        i,
      ),
    ),
  );
  $("count").textContent = report.test;
  $("scores").innerHTML =
    "<span><strong>" +
    pct(report.model.top1) +
    "</strong>Top 1</span><span><strong>" +
    pct(report.model.top3) +
    "</strong>Top 3</span><span><strong>" +
    pct(report.nearest.top1) +
    "</strong>Nearest</span>";
  $("details").innerHTML =
    "<p>A conditional logit model ranks ten teammates for each recorded pass. Inputs include distance, movement over the previous 0.4 seconds, forward progress and defenders near the passing lane.</p><table><tr><th>Method</th><th>Top 1</th><th>Top 3</th><th>MRR</th></tr>" +
    [
      ["Nearest", report.nearest],
      ["Model", report.model],
    ]
      .map(
        ([name, r]) =>
          "<tr><td>" +
          name +
          "</td><td>" +
          pct(r.top1) +
          "</td><td>" +
          pct(r.top3) +
          "</td><td>" +
          r.mrr.toFixed(3) +
          "</td></tr>",
      )
      .join("") +
    "</table><p>Top 3 means the actual receiver was one of the first three picks. MRR averages the reciprocal of their rank. Percentages beside players are relative model scores, not calibrated odds.</p><p>Trained on " +
    report.train +
    " passes from Game 1. Evaluated on " +
    report.test +
    " passes from Game 2. The passer and release time are supplied. This replay uses Metrica Sports tracking data sampled at 5 Hz. It does not infer positions from video. One test match cannot establish performance in other leagues.</p>";
  $("report").onclick = () => document.querySelector("dialog").showModal();
  $("passes").onchange = (e) => select(+e.target.value);
  $("prev").onclick = () => select(current - 1);
  $("next").onclick = () => select(current + 1);
  $("random").onclick = () =>
    select(current + 1 + Math.floor(Math.random() * (index.length - 1)));
  $("play").onclick = play;
  $("reset").onclick = reset;
  $("routes").onchange = draw;
  $("seek").oninput = (e) => {
    if (!clip) return;
    pause();
    time = +e.target.value;
    if (time >= clip.duration) outcome();
    draw();
  };
  $("reveal").onclick = () => {
    if (!clip) return;
    if (revealed) return select(current + 1);
    reset();
    play();
  };
  document.onkeydown = (e) => {
    if (
      document.querySelector("dialog").open ||
      e.target.matches("input,select,button")
    )
      return;
    if (e.code === "Space") {
      e.preventDefault();
      play();
    }
    if (e.key === "ArrowRight") select(current + 1);
    if (e.key === "ArrowLeft") select(current - 1);
  };
  window.onresize = draw;
  await select(428);
}
start().catch((e) => {
  $("description").textContent =
    "Data unavailable. Serve the web directory over HTTP and reload.";
  console.error(e);
});
