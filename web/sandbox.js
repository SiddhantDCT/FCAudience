// Evaluate the trained PyTorch weights in plain JS for draggable release snapshots.
function infer(c, pts, w) {
  const original = startFrame(c),
    d = c.direction;
  const past = c.frames.find((f) => f[0] === -0.4);
  const velocity = pts.map((p, i) =>
    p.map((_, j) =>
      past?.[i + 1] ? (original[i][j] - past[i + 1][j]) / 0.4 : 0,
    ),
  );
  const nodes = pts.map(([x, y], i) => [
    ((x - 52.5) * d) / 40,
    ((y - 34) * d) / 40,
    ...velocity[i].map((v) => (v * d) / 6),
    i < 11 ? 1 : -1,
    i === 0 ? 1 : 0,
  ]);
  function layer(key, x, activate = false) {
    return w[key + ".weight"].map((weights, i) => {
      const n = weights.reduce(
        (sum, v, j) => sum + v * x[j],
        w[key + ".bias"][i],
      );
      return activate ? n / (1 + Math.exp(-n)) : n;
    });
  }
  const logits = pts.slice(1, 11).map((p, k) => {
    const i = k + 1;
    const neighbors = pts
      .map((q, j) => [dist(p, q), j])
      .filter((a) => a[1] !== i)
      .sort((a, b) => a[0] - b[0])
      .slice(0, 5);
    const pooled = Array(12).fill(0);
    for (const [r, j] of neighbors) {
      const pair = [
        ...nodes[i],
        ...nodes[j],
        ((pts[j][0] - p[0]) * d) / 12,
        ((pts[j][1] - p[1]) * d) / 12,
        r / 12,
      ];
      layer("messages.2", layer("messages.0", pair, true), true).forEach(
        (v, a) => (pooled[a] += v / 5),
      );
    }
    const o = pts[0],
      dx = p[0] - o[0],
      dy = p[1] - o[1],
      r = Math.hypot(dx, dy),
      safe = Math.max(0.01, r);
    const defenders = pts.slice(11);
    const space = Math.min(...defenders.map((q) => dist(q, p)));
    const lane = Math.min(
      ...defenders.map((q) => {
        const t = Math.max(
          0,
          Math.min(r, ((q[0] - o[0]) * dx + (q[1] - o[1]) * dy) / safe),
        );
        return dist(q, [o[0] + (t * dx) / safe, o[1] + (t * dy) / safe]);
      }),
    );
    const [vx, vy] = velocity[i];
    const data = [
      r,
      r * r,
      dx * d,
      Math.abs(dy),
      space,
      lane,
      (dx * d) / safe,
      Math.hypot(vx, vy),
      p[0] * d,
      (vx * dx + vy * dy) / safe,
    ];
    const features = data.map((n, k) => (n - w.mean[k]) / w.std[k]);
    return layer(
      "rank.3",
      layer("rank.0", [...nodes[i], ...pooled, ...features], true),
    )[0];
  });
  const exp = logits.map((n) => Math.exp(n - Math.max(...logits)));
  return exp.map((n) => n / exp.reduce((a, b) => a + b));
}
function sandbox() {
  if (!clip) return;
  explain(
    "What if?",
    "Drag any player to change the passing picture. Graph AI recomputes the rankings as you move. Velocities stay fixed.",
  );
  modal.classList.add("simulation");
  modal.addEventListener("close", () => modal.classList.remove("simulation"), {
    once: true,
  });
  $("body").insertAdjacentHTML(
    "beforeend",
    '<div id="simGrid"><canvas width="1380" height="900" id="sim"></canvas><div><div class="caption row">Top picks <span>Change</span></div><div id="differences"></div><button id="undo">Reset positions</button></div></div><p>Changes are in percentage points relative to the original setup. This is a sensitivity test, not a simulated match outcome.</p>',
  );
  const board = $("sim"),
    initial = startFrame(clip).slice(0, 22),
    base = infer(clip, initial, weights);
  let points = initial.slice(),
    grab = -1;
  function refresh() {
    const c = pitch(board),
      scores = infer(clip, points, weights),
      color = sideColor(clip.team);
    const best = scores
      .map((_, k) => k)
      .sort((a, b) => scores[b] - scores[a])
      .slice(0, 5);
    best
      .slice(0, 3)
      .forEach((k, i) => route(c, points[0], points[k + 1], color, !i, 0.6));
    for (let i = 21; i >= 0; i--) {
      if (dist(points[i], initial[i]) > 0.1)
        line(c, initial[i], points[i], "#fff8", 0.25, [0.5, 0.5]);
      if (i === grab || !i)
        dot(c, points[i], 2.7, "transparent", "white", 0.25);
      token(
        c,
        points[i],
        clip.ids[i],
        i < 11 ? color : color === lime ? violet : lime,
        1.95,
      );
    }
    $("differences").innerHTML = best
      .map((i) => {
        const change = (scores[i] - base[i]) * 100;
        return (
          '<div class="row"><b>#' +
          clip.ids[i + 1] +
          "</b> " +
          pct(scores[i]) +
          ' <span style="color:' +
          (change < 0 ? "#ff9186" : lime) +
          '">' +
          (change > 0 ? "+" : "") +
          change.toFixed(1) +
          "</span></div>"
        );
      })
      .join("");
  }
  const coords = (e) => [
    Math.max(0, Math.min(105, (e.offsetX / board.clientWidth) * 115 - 5)),
    Math.max(0, Math.min(68, (e.offsetY / board.clientHeight) * 75 - 3.5)),
  ];
  board.onpointerdown = (e) => {
    const p = coords(e);
    grab = points.reduce(
      (best, q, i) =>
        dist(q, p) < (best < 0 ? 3.5 : dist(points[best], p)) ? i : best,
      -1,
    );
    if (grab >= 0) {
      board.setPointerCapture(e.pointerId);
      refresh();
    }
  };
  board.onpointermove = (e) => {
    if (grab >= 0) {
      points[grab] = coords(e);
      refresh();
    }
  };
  board.onlostpointercapture = () => {
    grab = -1;
    refresh();
  };
  $("undo").onclick = () => {
    points = initial.slice();
    refresh();
  };
  refresh();
}
