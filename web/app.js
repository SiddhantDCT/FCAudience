"use strict";
const svg = (name) =>
  '<svg class="icon" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  icons[name] +
  "</svg>";
document
  .querySelectorAll("[data-icon]")
  .forEach((el) => (el.outerHTML = svg(el.dataset.icon)));
function badge(color, away = false) {
  return (
    '<svg width="24" height="27" viewBox="0 0 24 27" aria-hidden="true"><path d="M1 4L12 1L23 4V14Q22 21 12 26Q2 21 1 14Z" fill="' +
    color +
    '"/><path d="M4 6L12 4L20 6V14Q19 19 12 23Q5 19 4 14Z" fill="#172023"/><path d="' +
    (away
      ? "M5 7L12 12L19 7V12L12 17L5 12Z"
      : "M7 6V16L10 19V6ZM14 6V19L17 16V6Z") +
    '" fill="' +
    color +
    '"/></svg>'
  );
}
$("home").innerHTML = badge(lime);
$("away").innerHTML = badge(violet, true);
const clock = (t) =>
  [Math.floor(t / 60), Math.floor(t % 60)]
    .map((x) => String(x).padStart(2, "0"))
    .join(":");
const pct = (n) => (100 * n).toFixed(1) + "%";
let weights,
  index,
  match,
  report,
  validation,
  xg,
  page,
  clip,
  current = 164,
  rank,
  algo = "graph",
  mode = "lanes",
  hover = null,
  trails = false,
  tilt = false,
  playing = false,
  revealed = false,
  time = 0,
  last = 0,
  tokenId = 0,
  animation = 0;
let limited = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const modal = $("modal");
function motion() {
  if (limited) document.getAnimations().forEach((a) => a.finish());
  document.body.classList.toggle("reduce", limited);
  $("motion").setAttribute("aria-pressed", !limited);
  $("motion").innerHTML = svg(limited ? "zap-off" : "zap");
  $("motion").title = limited ? "Enable motion" : "Reduce motion";
  $("motion").setAttribute("aria-label", $("motion").title);
}
motion();
$("motion").onclick = () => {
  limited = !limited;
  motion();
  if (limited && tilt) $("tilt").click();
  draw();
};
$("full").onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    explain(
      "Fullscreen",
      "Fullscreen is unavailable in this browser. Try the focus button on the pitch.",
    );
  }
};
document.onfullscreenchange = () => {
  $("full").innerHTML = svg(document.fullscreenElement ? "shrink" : "maximize");
};
function explain(title, content) {
  pause();
  $("body").innerHTML = "<h2>" + title + "</h2><p>" + content + "</p>";
  if (!modal.open) modal.showModal();
}
$("help").onclick = () =>
  explain(
    "Read the play",
    "Each clip opens at release. The ring highlights the passer. Solid and dashed lanes mark the first three picks. Hover or tap a candidate to inspect it. Reveal the receiver to watch the actual outcome.</p><p>Control colors space by nearest player. Shape estimates outfield lines. Runs show one-second forecasts. Trails show past motion.</p><p><b>Space</b> · Play or pause<br><b>← / →</b> · Previous or next pass<br><b>R</b> · Reset to release<br><b>F</b> · Focus pitch<br><b>Esc</b> · Close or leave focus</p><p>Use the lightning bolt to reduce motion. The timeline jumps to the nearest recorded pass. Goal markers open the shot replay.",
  );
modal.addEventListener("click", (e) => {
  if (e.target === modal && e.target.getBoundingClientRect().top > e.clientY)
    modal.close();
});
function go() {
  pause();
  $("movie").pause();
  document.body.classList.remove("cinema");
  const [route, pass] = location.hash.slice(1).split("/");
  page = route;
  if (
    route === "replay" &&
    Number.isInteger(+pass) &&
    +pass >= 1 &&
    +pass <= index.length &&
    current !== +pass - 1
  ) {
    if (!tokenId) current = +pass - 1;
    else select(+pass - 1);
  }
  if (!["match", "models", "video", "replay"].includes(page)) page = "replay";
  document
    .querySelectorAll("article")
    .forEach((el) => (el.hidden = el.id !== page));
  document
    .querySelectorAll("#tabs a")
    .forEach((a) => a.classList.toggle("active", a.hash === "#" + page));
  if (page === "match") analysisView();
  if (page === "models") diagram();
  if (page === "replay") {
    draw();
    timeline();
  }
  if (page === "video") videoPitch();
  window.scrollTo(0, 0);
}
async function load(path) {
  if (window.offlineData) return window.offlineData[path];
  const res = await fetch(path + ".json");
  if (!res.ok) throw Error(path);
  return res.json();
}
function standings(t) {
  const goals = match.shots.filter(
    (x) => x.result.endsWith("GOAL") && x.time < t,
  );
  const h = goals.filter((x) => x.team === "Home").length;
  return h + " – " + (goals.length - h);
}
function update() {
  if (!clip) return;
  $("seek").value = time;
  $("seek").style.setProperty(
    "--progress",
    pct((time - $("seek").min) / ($("seek").max - $("seek").min)),
  );
  $("offset").value = (time >= 0 ? "+" : "") + time.toFixed(1) + "s";
  $("clock").textContent = clip.half + "H  " + clock(clip.time + time);
  $("tally").textContent = standings(clip.time + time);
  draw();
}
function pause() {
  $("field")
    .getAnimations()
    .forEach((a) => a.cancel());
  playing = false;
  cancelAnimationFrame(animation);
  $("play").innerHTML = svg("play");
  $("play").setAttribute("aria-label", "Play");
}
function step(now) {
  if (!playing) return;
  time = Math.min(
    +$("seek").max,
    time + Math.max(0, now - last) * 0.001 * Number($("speed").value),
  );
  last = now;
  if (time >= clip.duration && !revealed) outcome();
  update();
  if (time >= +$("seek").max) pause();
  else animation = requestAnimationFrame(step);
}
function play() {
  if (!clip) return;
  if (playing) return pause();
  if (time >= +$("seek").max) time = +$("seek").min;
  hover = null;
  playing = true;
  $("play").innerHTML = svg("pause");
  $("play").setAttribute("aria-label", "Pause");
  last = performance.now();
  animation = requestAnimationFrame(step);
}
function nRank() {
  return rank.findIndex((i) => clip.ids[i] === clip.target) + 1;
}
function outcome() {
  if (playing) pulse();
  $("stage").dataset.result =
    "Received by #" + clip.target + " · Ranked " + nRank() + " of 10";
  revealed = true;
  const n = nRank();
  $("outcome").innerHTML =
    "<b>Received by #" +
    clip.target +
    "</b> · Ranked " +
    n +
    " of 10<br>Travel time " +
    clip.duration.toFixed(2) +
    " s · " +
    (n === 1 ? "First choice" : n <= 3 ? "Top three" : "Outside top three");
  $("reveal").innerHTML = "Next pass " + svg("arrow-right");
  if (!limited)
    $("outcome").animate(
      [
        { opacity: 0, transform: "translateY(8px)" },
        { opacity: 1, transform: "none" },
      ],
      { duration: 350 },
    );
}
function reset() {
  if (!clip) return;
  pause();
  time = 0;
  revealed = false;
  delete $("stage").dataset.result;
  hover = null;
  feedback();
  $("reveal").innerHTML = svg("play") + " Reveal receiver";
  update();
}
function feedback() {
  if (revealed) return;
  const pos = startFrame(clip),
    i = hover || rank[0];
  const gap = Math.min(...pos.slice(11, 22).map((p) => dist(p, pos[i])));
  $("outcome").innerHTML =
    "<b>#" +
    clip.ids[i] +
    "</b> &nbsp; " +
    dist(pos[0], pos[i]).toFixed(1) +
    " m pass lane · " +
    gap.toFixed(1) +
    " m to nearest rival";
}
function candidates() {
  if (!clip) return;
  const pos = startFrame(clip);
  const values =
    algo === "graph"
      ? match.options[current]
      : algo === "logit"
        ? clip.scores
        : pos.slice(1, 11).map((p) => dist(p, pos[0]));
  rank = values
    .map((_, i) => i + 1)
    .sort(
      (a, b) => (values[a - 1] - values[b - 1]) * (algo === "near" ? 1 : -1),
    );
  $("column").textContent = algo === "near" ? "Distance" : "Model score";
  $("choices").replaceChildren();
  rank.slice(0, 5).forEach((i, j) => {
    const el = document.createElement("button"),
      v = values[i - 1];
    el.className = "option";
    el.innerHTML =
      '<span class="num">' +
      clip.ids[i] +
      "</span><span>Player " +
      clip.ids[i] +
      '<span class="bar"><b style="--delay:' +
      j * 0.05 +
      "s;width:" +
      pct(algo === "near" ? values[rank[0] - 1] / v : v) +
      '"></b></span></span><strong>' +
      (algo === "near" ? v.toFixed(1) + "m" : pct(v)) +
      "</strong>";
    el.onmouseenter =
      el.onfocus =
      el.onclick =
        () => {
          hover = i;
          feedback();
          draw();
        };
    el.onmouseleave = el.onblur = () => {
      hover = null;
      feedback();
      draw();
    };
    $("choices").append(el);
  });
  reset();
}
function setMode(m) {
  mode = m;
  document
    .querySelectorAll("[data-mode]")
    .forEach((b) => b.setAttribute("aria-pressed", b.dataset.mode === mode));
  $("note").textContent = {
    none: "Clean pitch · Select a player to see their stats.",
    lanes:
      "Lanes show the top three picks at release. Select any player on the pitch for match stats.",
    control:
      "Space is shaded by the closest player at each location. This geometric estimate ignores reaction time.",
    shape:
      "Estimated shape groups outfield players by depth, excluding the deepest player. Lines change with movement and may differ from the starting formation.",
    runs: "Hollow markers are one-second forecasts from release. Scrub to +1s to compare them with the recorded positions.",
  }[mode];
  draw();
}
async function select(k, animate = true) {
  pause();
  const id = ++tokenId;
  current = (k + index.length) % index.length;
  clip = null;
  hover = null;
  $("passid").textContent = String(current + 1).padStart(3, "0");
  $("cursor").style.left = pct(index[current][1] / span);
  $("outcome").textContent = "Loading…";
  $("choices").replaceChildren();
  if (animate && !limited)
    $("wipe").animate(
      [
        { transform: "translateX(-125%) skew(-13deg)" },
        { transform: "translateX(130%) skew(-13deg)" },
      ],
      { duration: 520, easing: "cubic-bezier(.7,0,.2,1)" },
    );
  try {
    const group = await load("plays/" + index[current][0]);
    if (id !== tokenId) return;
    clip = group[current];
    if (page === "models") diagram();
    if (page === "replay" && /^https?:$/.test(location.protocol)) {
      try {
        history.replaceState(null, "", "#replay/" + (current + 1));
      } catch {}
    }
    $("ranking").style.setProperty("--side", sideColor(clip.team));
    $("passer").innerHTML =
      "<i></i>" +
      clip.team +
      " &nbsp; / &nbsp; Passer <strong>#" +
      clip.ids[0] +
      "</strong> " +
      (clip.direction > 0 ? "→" : "←");
    $("seek").min = clip.frames[0][0];
    $("seek").max = clip.frames.at(-1)[0];
    $("mark").style.left = pct(
      -$("seek").min / ($("seek").max - $("seek").min),
    );
    candidates();
    if (!limited)
      $("field").animate(
        [
          { opacity: 0.45, scale: "1.045" },
          { opacity: 1, scale: "1" },
        ],
        { duration: 600, easing: "ease-out" },
      );
  } catch (e) {
    if (id === tokenId) {
      clip = null;
      pitch($("field"));
      $("outcome").textContent = "Could not load this clip. Try another pass.";
    }
    console.error(e);
  }
}
function openPass(i) {
  modal.close();
  if (page !== "replay") location.hash = "replay";
  select(i);
}
function library() {
  explain("Pass archive", "Search by time, team, passer or pass number.");
  $("body").insertAdjacentHTML(
    "beforeend",
    '<input id="query" type="search" placeholder="Try Home, 36:18 or Player 9" aria-label="Search passes"><div id="list"></div>',
  );
  function filter() {
    const q = $("query").value.trim().toLowerCase();
    $("list").innerHTML =
      index
        .map(([, t, team, p, h], i) => {
          const text =
            "#" + (i + 1) + " " + clock(t) + " " + team + " Player " + p;
          return text.toLowerCase().includes(q)
            ? '<button data-id="' +
                i +
                '" class="' +
                (i === current ? "active" : "") +
                '"><span>#' +
                String(i + 1).padStart(3, "0") +
                "</span><span>" +
                h +
                "H " +
                clock(t) +
                '</span><span style="color:' +
                sideColor(team) +
                '">' +
                team +
                " #" +
                p +
                "</span></button>"
            : "";
        })
        .join("") || "<p>No matching passes</p>";
  }
  $("query").oninput = filter;
  $("query").focus();
  filter();
  $("list").onclick = (e) => {
    const b = e.target.closest("button");
    if (b) openPass(+b.dataset.id);
  };
}
let span;
function nearest(t) {
  return index.reduce(
    (best, a, i) =>
      Math.abs(a[1] - t) < Math.abs(index[best][1] - t) ? i : best,
    0,
  );
}
function timeline() {
  const strip = $("strip"),
    width = strip.clientWidth * 2;
  strip.width = width;
  strip.height = 100;
  const c = strip.getContext("2d");
  const bins = Math.ceil(span / 30),
    count = Array.from({ length: bins }, () => [0, 0]);
  index.forEach(
    ([, t, team]) =>
      count[Math.min(bins - 1, Math.floor((t / span) * bins))][
        team === "Home" ? 0 : 1
      ]++,
  );
  const max = Math.max(...count.flat());
  count.forEach((d, k) =>
    d.forEach((v, i) => {
      c.fillStyle = i ? "#a799ed" : "#b1e857";
      c.fillRect(
        (k * width) / bins,
        i ? 52 : 48,
        Math.max(1, width / bins - 3),
        (i ? 1 : -1) * ((v * 42) / max + 2),
      );
    }),
  );
  $("ticks").innerHTML = [0, 15, 30, 45, 60, 75, 90]
    .map(
      (t) =>
        '<span style="width:' + 1500 / (span / 60) + '%">' + t + "′</span>",
    )
    .join("");
  $("pins").replaceChildren();
  for (const s of match.shots.filter((s) => s.result.endsWith("GOAL"))) {
    const b = document.createElement("button");
    b.innerHTML = svg("circle-dot");
    b.style.left = pct(s.time / span);
    b.style.color = sideColor(s.team);
    b.title = s.team + " goal at " + clock(s.time) + " · Watch replay";
    b.setAttribute("aria-label", b.title);
    b.onclick = () => {
      pause();
      showShot(match.shots.indexOf(s));
    };
    $("pins").append(b);
  }
}
function focus() {
  document.body.classList.toggle("cinema");
  $("focus").innerHTML = svg(
    document.body.classList.contains("cinema") ? "shrink" : "expand",
  );
  window.scrollTo(0, 0);
  draw();
}
function controls() {
  $("simulate").onclick = sandbox;
  $("prev").onclick = () => select(current - 1);
  $("next").onclick = () => select(current + 1);
  $("random").onclick = () =>
    select(current + 1 + Math.floor(Math.random() * (index.length - 1)));
  $("choose").onclick = $("all").onclick = library;
  $("play").onclick = play;
  $("reset").onclick = reset;
  $("seek").oninput = (e) => {
    if (!clip) return;
    pause();
    time = +e.target.value;
    if (time >= clip.duration && !revealed) outcome();
    update();
  };
  $("reveal").onclick = revealPlay;
  $("strip").onclick = (e) =>
    select(nearest((span * e.offsetX) / $("strip").clientWidth));
  $("strip").onmousemove = (e) => {
    $("strip").title =
      "Jump to " + clock((span * e.offsetX) / $("strip").clientWidth);
  };
  $("focus").onclick = focus;
  $("trails").onclick = () => {
    trails = !trails;
    $("trails").setAttribute("aria-pressed", trails);
    draw();
  };
  $("tilt").onclick = () => {
    tilt = !tilt;
    $("tilt").setAttribute("aria-pressed", tilt);
    $("field").style.transition = "transform .7s cubic-bezier(.22,.82,.28,1)";
    $("field").style.transform = tilt
      ? "perspective(1000px) rotateX(31deg) scale(.9)"
      : "none";
  };
  document
    .querySelectorAll("[data-mode]")
    .forEach(
      (b) =>
        (b.onclick = () =>
          setMode(mode === b.dataset.mode ? "none" : b.dataset.mode)),
    );
  document.querySelectorAll("[data-algo]").forEach(
    (b) =>
      (b.onclick = () => {
        algo = b.dataset.algo;
        document
          .querySelectorAll("[data-algo]")
          .forEach((el) => el.setAttribute("aria-pressed", el === b));
        candidates();
      }),
  );
  $("field").onclick = (e) => {
    if (!clip) return;
    const p = [
      (e.offsetX / $("field").clientWidth) * 115 - 5,
      (e.offsetY / $("field").clientHeight) * 75 - 3.5,
    ];
    const k = frameAt(clip, time)
      .slice(0, 22)
      .findIndex((a) => a && dist(a, p) < 2.7);
    if (k >= 0) profile(clip.ids[k]);
  };
  window.onhashchange = go;
  window.onresize = () => {
    if (page === "replay") {
      draw();
      timeline();
    }
  };
  document.onkeydown = (e) => {
    if (
      page !== "replay" ||
      modal.open ||
      e.target.matches("input,select") ||
      e.altKey ||
      e.ctrlKey ||
      e.metaKey
    )
      return;
    if (e.code === "Space" && e.target.tagName !== "BUTTON") {
      e.preventDefault();
      play();
    }
    if (e.key === "ArrowRight") select(current + 1);
    if (e.key === "ArrowLeft") select(current - 1);
    if (e.code === "KeyR") reset();
    if (
      e.code === "KeyF" ||
      (e.key === "Escape" && document.body.classList.contains("cinema"))
    )
      focus();
  };
}
async function init() {
  [weights, index, report, match, validation, xg] = await Promise.all(
    ["weights", "index", "report", "match", "validation", "xg"].map(load),
  );
  span = Math.ceil(index.at(-1)[1] / 60) * 60;
  $("loading").hidden = true;
  controls();
  analysisControls();
  videoControls();
  models();
  go();
  setMode("lanes");
  await select(current, false);
  setInterval(() => {
    if (
      !document.hidden &&
      !modal.open &&
      !playing &&
      !limited &&
      time === 0 &&
      page === "replay" &&
      $("field").getBoundingClientRect().bottom > 0
    )
      draw();
  }, 65);
}
init().catch((e) => {
  $("loading").hidden = false;
  $("loading").textContent =
    "Could not load match data. Serve the web folder over HTTP or use the standalone download.";
  console.error(e);
});

// Directed slow motion only runs from Reveal. Playback and the timeline stay user-controlled.
function revealPlay() {
  if (!clip) return;
  if (window.innerWidth <= 920)
    $("stage").scrollIntoView({
      block: "center",
      behavior: limited ? "instant" : "smooth",
    });
  if (revealed) return select(current + 1);
  reset();
  if (!limited) {
    const field = $("field"),
      start = startFrame(clip)[0],
      end =
        frameAt(clip, clip.duration)[clip.ids.indexOf(clip.target)] || start;
    const center = (a) => [((a[0] + 5) / 115) * 100, ((a[1] + 3.5) / 75) * 100];
    const [x, y] = center(start),
      [rx, ry] = center(end);
    const zoom = Math.min(1.46, 1.13 + 25 / (35 + dist(start, end)));
    const frame = (h, v, s) => ({
      translate: (50 - h) * (s - 1) + "% " + (50 - v) * (s - 1) + "%",
      scale: String(s),
    });
    field.animate(
      [
        frame(x, y, 1),
        { ...frame(x, y, zoom), offset: 0.24 },
        { ...frame(rx, ry, zoom), offset: 0.75 },
        frame(rx, ry, 1),
      ],
      {
        duration: ((clip.duration + 0.8) * 1000) / +$("speed").value,
        easing: "cubic-bezier(.3,.05,.4,1)",
      },
    );
  }
  play();
}
function pulse() {
  if (limited) return;
  const stage = $("stage"),
    point = frameAt(clip, clip.duration)[clip.ids.indexOf(clip.target)];
  if (!point) return;
  const rect = $("field").getBoundingClientRect(),
    base = stage.getBoundingClientRect();
  const x = rect.left - base.left + ((point[0] + 5) / 115) * rect.width;
  const y = rect.top - base.top + ((point[1] + 3.5) / 75) * rect.height;
  for (let i = 0; i < 16; i++) {
    const el = document.createElement("div");
    el.style.cssText =
      "position:absolute;pointer-events:none;left:" +
      x +
      "px;top:" +
      y +
      "px;width:2px;height:14px;background:" +
      (i % 2 ? "#fff" : sideColor(clip.team));
    stage.append(el);
    const rotate = "rotate(" + i * 22.5 + "deg) ";
    const hit = el.animate(
      [
        { transform: rotate + "translateY(20px) scaleY(.1)", opacity: 0 },
        { transform: rotate + "translateY(40px)", opacity: 0.95, offset: 0.32 },
        {
          transform:
            rotate + "translateY(" + (65 + 13 * (i % 3)) + "px) scaleY(.1)",
          opacity: 0,
        },
      ],
      { duration: 520, easing: "ease-out" },
    );
    hit.onfinish = () => el.remove();
  }
}
