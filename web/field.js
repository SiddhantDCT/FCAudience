// Coordinates in metres. Every layer shares the same 115 x 75 viewport.
const $ = (id) => document.getElementById(id);
const lime = "#c0fb54",
  violet = "#b0a1ff",
  sideColor = (s) => (s === "Home" ? lime : violet);
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const startFrame = (c) => c.frames.find((f) => f[0] === 0).slice(1);
function line(c, a, b, color, width = 0.22, dash = []) {
  if (!a || !b) return;
  c.beginPath();
  c.moveTo(...a);
  c.lineTo(...b);
  c.strokeStyle = color;
  c.lineWidth = width;
  c.setLineDash(dash);
  c.stroke();
  c.setLineDash([]);
}
function dot(c, pos, r, fill, stroke, w = 0.18) {
  c.beginPath();
  c.arc(...pos, r, 0, 2 * Math.PI);
  c.fillStyle = fill;
  c.fill();
  if (stroke) {
    c.lineWidth = w;
    c.strokeStyle = stroke;
    c.stroke();
  }
}
function label(c, [x, y], str, size, color, font = "Mono") {
  c.font = size + "px " + font;
  c.fillStyle = color;
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.fillText(str, x, y);
}
function arrow(c, a, b, color, width = 0.28) {
  line(c, a, b, color, width);
  const theta = Math.atan2(b[1] - a[1], b[0] - a[0]);
  for (let s of [-0.58, 0.58])
    line(
      c,
      b,
      [b[0] - Math.cos(theta + s) * 1.15, b[1] - Math.sin(theta + s) * 1.15],
      color,
      width,
    );
}
function markings(c) {
  const white = "#d9fbe39c";
  c.strokeStyle = white;
  c.lineWidth = 0.17;
  c.strokeRect(0, 0, 105, 68);
  line(c, [52.5, 0], [52.5, 68], white, 0.17);
  function arc(x, y, r, a = 0, b = 2 * Math.PI) {
    c.beginPath();
    c.arc(x, y, r, a, b);
    c.stroke();
  }
  arc(52.5, 34, 9.15);
  dot(c, [52.5, 34], 0.34, white);
  for (const flip of [false, true]) {
    c.save();
    if (flip) {
      c.translate(105, 0);
      c.scale(-1, 1);
    }
    c.strokeRect(0, 13.84, 16.5, 40.32);
    c.strokeRect(0, 24.84, 5.5, 18.32);
    dot(c, [11, 34], 0.28, white);
    arc(11, 34, 9.15, -0.925, 0.925);
    arc(0, 0, 1, 0, Math.PI / 2);
    arc(0, 68, 1, -Math.PI / 2, 0);
    c.fillStyle = "#aff9de14";
    c.fillRect(-2, 30.34, 2, 7.32);
    c.strokeRect(-2, 30.34, 2, 7.32);
    for (let i = 0; i < 7.32; i += 0.38)
      line(c, [-2, 30.34 + i], [0, 30.34 + i], "#e8fff956", 0.09);
    for (let x = -2; x < 0; x += 0.4)
      line(c, [x, 30.34], [x, 37.66], "#e8fff956", 0.09);
    c.restore();
  }
}
function makeTurf() {
  const cv = document.createElement("canvas");
  cv.width = 1840;
  cv.height = 1200;
  const c = cv.getContext("2d");
  c.setTransform(16, 0, 0, 16, 80, 56);
  const g = c.createRadialGradient(52, 32, 3, 52, 32, 70);
  g.addColorStop(0, "#23614c");
  g.addColorStop(0.68, "#174636");
  g.addColorStop(1, "#0b2826");
  c.fillStyle = g;
  c.fillRect(-5, -3.5, 115, 75);
  for (let i = 0; i < 14; i += 2) {
    c.fillStyle = "#a0eda60e";
    c.fillRect(i * 7.5, 0, 7.5, 68);
  }
  const d = c.getImageData(0, 0, cv.width, cv.height);
  let seed = 752;
  for (let i = 0; i < d.data.length; i += 4) {
    seed = (1664525 * seed + 1013904223) >>> 0;
    const v = (seed / 4294967296 - 0.5) * 18;
    for (let j = 0; j < 3; j++) d.data[i + j] += v;
  }
  c.putImageData(d, 0, 0);
  markings(c);
  for (let i = 0; i < 4; i++) {
    c.save();
    c.translate(i % 2 ? 105 : 0, i > 1 ? 68 : 0);
    c.scale(i % 2 ? -1 : 1, i > 1 ? -1 : 1);
    line(c, [-1.15, -1.15], [1, -1.15], "#d7ffea88", 0.16);
    line(c, [-1.15, -1.15], [-1.15, 1], "#d7ffea88", 0.16);
    c.restore();
  }
  return cv;
}
const turf = makeTurf();
function pitch(el) {
  const c = el.getContext("2d"),
    s = el.width / 115;
  c.setTransform(s, 0, 0, s, 5 * s, 3.5 * s);
  c.drawImage(turf, -5, -3.5, 115, 75);
  return c;
}
function frameAt(c, t) {
  const i = Math.max(
    0,
    c.frames.findLastIndex((f) => f[0] <= t + 0.00001),
  );
  const a = c.frames[i],
    b = c.frames[i + 1] || a,
    v = (t - a[0]) / (b[0] - a[0] || 1);
  return a
    .slice(1)
    .map((p, k) =>
      p && b[k + 1] ? p.map((n, j) => n + v * (b[k + 1][j] - n)) : p,
    );
}
function token(c, p, n, color, r) {
  if (!p) return;
  c.save();
  c.shadowColor = "#020905c0";
  c.shadowOffsetY = 5;
  c.shadowBlur = 8;
  dot(c, p, r, color, "#111c1d", 0.19);
  c.restore();
  dot(c, p, r - 0.18, "transparent", "#ffffff90", 0.09);
  label(c, [p[0], p[1] + 0.07], n, r * 1.02, "#0c1517");
}
// Dynamic programming minimizes within-line longitudinal spread, with at least two outfielders per line.
function shape(points, dir) {
  const sorted = points
    .filter(Boolean)
    .sort((a, b) => (a[0] - b[0]) * dir)
    .slice(1);
  if (sorted.length !== 10) return [];
  let best = Infinity,
    lines = [];
  function split(tail, parts, cost) {
    if (!tail.length) {
      if (parts.length >= 3 && cost < best) {
        best = cost;
        lines = parts;
      }
      return;
    }
    if (parts.length >= 4) return;
    for (let n = 2; n <= 5 && n <= tail.length; n++) {
      const group = tail.slice(0, n),
        mean = group.reduce((s, p) => s + p[0], 0) / n;
      const sum = group.reduce((s, p) => s + (p[0] - mean) ** 2, 0);
      split(
        tail.slice(n),
        [...parts, group.sort((a, b) => a[1] - b[1])],
        cost + sum + 48,
      );
    }
  }
  split(sorted, [], 0);
  return lines;
}
function drawShape(c, pts, dir, color) {
  const groups = shape(pts, dir);
  for (const group of groups)
    group.slice(1).forEach((p, i) => line(c, group[i], p, color + "bc", 0.46));
  return groups.map((a) => a.length).join("–") || "—";
}
function territory(c, points) {
  // Nearest-player distance difference, deliberately not a possession probability.
  const temp = document.createElement("canvas");
  temp.width = 105;
  temp.height = 68;
  const tc = temp.getContext("2d"),
    img = tc.createImageData(105, 68);
  for (let j = 0; j < 68; j++)
    for (let i = 0; i < 105; i++) {
      let a = Infinity,
        b = Infinity;
      for (let k = 0; k < 22; k++) {
        const p = points[k];
        if (!p) continue;
        const d = (p[0] - i - 0.5) ** 2 + (p[1] - j - 0.5) ** 2;
        if (k < 11) a = Math.min(a, d);
        else b = Math.min(b, d);
      }
      const diff = Math.sqrt(a) - Math.sqrt(b);
      img.data.set(
        [
          ...(diff < 0 ? [193, 255, 60] : [148, 105, 255]),
          Math.min(150, Math.abs(diff) * 22),
        ],
        4 * (105 * j + i),
      );
    }
  tc.putImageData(img, 0, 0);
  c.drawImage(temp, 0, 0, 105, 68);
}
function route(c, from, to, color, primary, phase) {
  const d = dist(from, to);
  if (d < 3) return;
  const mid = [
    (from[0] + to[0]) / 2 + (to[1] - from[1]) * 0.14,
    (from[1] + to[1]) / 2 - (to[0] - from[0]) * 0.14,
  ];
  c.save();
  c.beginPath();
  c.moveTo(...from);
  c.quadraticCurveTo(...mid, ...to);
  c.strokeStyle = primary ? color : "#ffffffbf";
  c.shadowBlur = primary ? 18 : 0;
  c.shadowColor = color;
  c.lineWidth = primary ? 0.5 : 0.26;
  if (!primary) c.setLineDash([1.1, 0.82]);
  c.lineDashOffset = -phase * 6;
  c.stroke();
  if (primary) {
    const t = phase % 1;
    const spark = mid.map(
      (v, j) => (1 - t) ** 2 * from[j] + 2 * t * (1 - t) * v + t * t * to[j],
    );
    dot(c, spark, 0.48, "#fff");
  }
  c.restore();
}
function draw(now = performance.now()) {
  if (!clip || page !== "replay") return;
  const c = pitch($("field")),
    points = frameAt(clip, time),
    origin = startFrame(clip);
  const r = $("field").clientWidth < 560 ? 2.06 : 1.69,
    phase = limited ? 0.35 : now / 1450;
  const ours = sideColor(clip.team),
    theirs = ours === lime ? violet : lime;
  let tag = "";
  if (mode === "control") territory(c, points);
  if (mode === "shape") {
    const a = drawShape(c, points.slice(0, 11), clip.direction, ours),
      b = drawShape(c, points.slice(11, 22), -clip.direction, theirs);
    tag =
      "Est. lines · " +
      clip.team +
      " " +
      a +
      " / " +
      (clip.team === "Home" ? "Away" : "Home") +
      " " +
      b;
  }
  if (mode === "runs") {
    match.runs[current].forEach((v, i) => {
      if (!origin[i]) return;
      const end = v.map((n, j) => origin[i][j] + n);
      dot(c, end, 0.66, "transparent", i < 11 ? ours : theirs);
      arrow(c, origin[i], end, i < 11 ? ours : theirs);
    });
    tag = "Projected positions · release +1s";
  }
  if (trails || revealed) {
    const past = clip.frames.filter((f) => f[0] <= time);
    past.slice(1).forEach((f, i) => {
      if (trails && f[0] > time - 1.8)
        for (let k = 1; k <= 22; k++)
          line(c, past[i][k], f[k], k < 12 ? ours + "90" : theirs + "90", 0.31);
      if (f[0] > 0) line(c, past[i][23], f[23], "white", 0.29);
    });
  }
  if (mode === "lanes" && Math.abs(time) < 0.001) {
    rank
      .slice(0, 3)
      .reverse()
      .forEach((i) => {
        const main = rank[0] === i;
        route(c, points[0], points[i], ours, main, phase);
        dot(
          c,
          points[i],
          r + 0.68,
          main ? ours + "39" : "#fff1",
          main ? ours : "#ffffffab",
          0.22,
        );
      });
  }
  const selected = hover ?? (revealed ? clip.ids.indexOf(clip.target) : 0);
  if (points[selected]) {
    const halo = c.createRadialGradient(
      ...points[selected],
      0,
      ...points[selected],
      7,
    );
    halo.addColorStop(0, "#f1ffbc83");
    halo.addColorStop(1, "#f1ffbc00");
    dot(c, points[selected], 7, halo);
    dot(c, points[selected], r + 0.83, "transparent", "#ffffff", 0.24);
    dot(
      c,
      points[selected],
      r + 1 + (phase % 1) * 2,
      "transparent",
      "rgba(255,255,255," + 0.72 * (1 - (phase % 1)) + ")",
      0.14,
    );
  }
  for (let i = 21; i >= 0; i--)
    token(c, points[i], clip.ids[i], i < 11 ? ours : theirs, r);
  const ball = points[22];
  if (ball) {
    const near = points.slice(0, 22).find((p) => p && dist(p, ball) < r);
    const pos = near ? [near[0] + r * 0.86, near[1] - r * 0.85] : ball;
    dot(c, pos, 0.82, "#fff", "#121111", 0.15);
    dot(c, pos, 0.33, "#101819");
  }
  const info = $("stamp");
  if (info.textContent !== tag) info.textContent = tag;
}
