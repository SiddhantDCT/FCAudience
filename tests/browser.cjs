// Run after starting the static server, or pass the path to the standalone HTML.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
async function test() {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM });
  const errors = [];
  try {
    const p = await b.newPage({ viewport: { width: 1366, height: 880 } });
    p.setDefaultTimeout(30000);
    p.on("pageerror", (e) => {
      errors.push(e.message);
      console.error(e);
    });
    if (process.argv[2]) {
      await p.context().setOffline(true);
      await p.setContent(fs.readFileSync(process.argv[2], "utf8"));
    } else await p.goto(process.env.TEST_URL || "http://127.0.0.1:4173/");
    const click = (s) => p.locator(s).first().click();
    const capture = async (name) => {
      if (process.env.SHOTS) {
        await p.waitForTimeout(750);
        await p.screenshot({
          path: process.env.SHOTS + "/" + name + ".png",
          fullPage: true,
        });
      }
    };
    await p.waitForSelector(".option");
    assert.equal(await p.locator(".option").count(), 5);
    await capture("replay");
    await click("#challenge");
    for (let i = 0; i < 5; i++) {
      await p.waitForSelector("#answers button");
      assert.equal(await p.locator("#answers button").count(), 10);
      await click("#answers button");
      assert.match(await p.innerText("#roundResult"), /Graph AI picked/);
      if (i < 4) await click("#morePlays");
    }
    assert.equal(await p.innerText("#morePlays"), "Play again");
    await p.keyboard.press("Escape");
    await click("#highlights");
    await click("#reelNext");
    await click("#reelPrev");
    await click("#reelPlay");
    await p.keyboard.press("Escape");
    await click("#simulate");
    const before = await p.innerText("#differences");
    const rect = await p.locator("#sim").boundingBox();
    const [x, y] = await p.evaluate(() => startFrame(clip)[1]);
    const mouse = p.mouse;
    await mouse.move(
      rect.x + ((x + 5) / 115) * rect.width,
      rect.y + ((y + 3.5) / 75) * rect.height,
    );
    await mouse.down();
    await mouse.move(rect.x + 0.49 * rect.width, rect.y + 0.3 * rect.height, {
      steps: 5,
    });
    await mouse.up();
    assert.notEqual(before, await p.innerText("#differences"));
    await capture("sandbox");
    await click("#undo");
    assert.equal(before, await p.innerText("#differences"));
    await p.keyboard.press("Escape");
    for (const alg of ["near", "logit", "graph"])
      await click("[data-algo=" + alg + "]");
    await p.selectOption("#speed", "2");
    await click("#reveal");
    await p.waitForFunction(() => revealed);
    assert.match(await p.innerText("#outcome"), /Received by/);
    await click("#reveal");
    await p.waitForFunction(() => !!clip && current === 165);
    await click("#reset");
    for (const mode of ["shape", "runs", "lanes", "control"])
      await click("[data-mode=" + mode + "]");
    await capture("control");
    await click("#tilt");
    await click("#focus");
    await p.keyboard.press("Escape");
    await click("#tilt");
    await click("#pins button");
    await p.waitForSelector("#shotPitch");
    await click("#shotToggle");
    await p.keyboard.press("Escape");
    await click("#choose");
    await p.fill("#query", "#964");
    await click("#list button");
    await p.waitForFunction(() => !!clip && current === 963);
    await click("#next");
    await p.waitForFunction(() => !!clip && current === 0);
    await click("#random");
    await p.waitForFunction(() => !!clip && current !== 0);
    await click('a[href="#match"]');
    await capture("match");
    await click("#views button:nth-child(2)");
    await capture("network");
    await click("#side button:nth-child(2)");
    await click("#views button:nth-child(3)");
    await click("#playerButtons button");
    await click("#pickPlayer");
    await click('a[href="#models"]');
    await capture("models");
    assert.match(await p.innerText("#metrics"), /1,121 PASSES/);
    const startXG = await p.innerText("#liveXG");
    await click("#bodyPart button:last-child");
    assert.notEqual(await p.innerText("#liveXG"), startXG);
    await p.focus("#shotLab");
    const headerXG = await p.innerText("#liveXG");
    await p.keyboard.press("ArrowRight");
    assert.notEqual(await p.innerText("#liveXG"), headerXG);
    assert(
      await p.evaluate(() =>
        match.shots.every(
          (s) =>
            Math.abs(
              s.xg -
                shotEstimate(
                  Math.min(s.x, 1 - s.x) * 105,
                  (s.y - 0.5) * 68,
                  s.result.includes("HEAD"),
                ).probability,
            ) < 0.000051,
        ),
      ),
    );
    await click("#miss");
    await p.waitForFunction(() => !!clip && page === "replay");
    assert(await p.evaluate(() => clip.ids[rank[0]] !== clip.target));
    await click("#motion");
    for (const width of [320, 360, 390, 768, 970, 1280]) {
      await p.setViewportSize({ width, height: 850 });
      for (const id of ["replay", "match", "video", "models"]) {
        await click('#tabs a[href="#' + id + '"]');
        await p.waitForFunction((id) => page === id, id);
        assert(
          await p.evaluate(() => document.body.scrollWidth <= innerWidth),
          id + " overflow at " + width,
        );
        if (width === 390) await capture("phone" + id);
      }
    }
    await p.evaluate(() => {
      location.hash = "replay/746";
    });
    await p.waitForFunction(
      () => page === "replay" && !!clip && current === 745,
    );
    const result = await p.evaluate(() => {
      const input = [
        [
          [0, 0],
          [0, 0],
        ],
        [
          [1, 0],
          [105, 0],
        ],
        [
          [0, 1],
          [0, 68],
        ],
        [
          [1, 1],
          [105, 68],
        ],
      ];
      return [
        project([0.5, 0.5], homography(input)),
        homography(Array(4).fill(input[0])),
      ];
    });
    assert.deepEqual(result, [[52.5, 34], null]);
    if (process.argv[2]) {
      const stats = await p.evaluate(() => {
        let max = 0,
          same = 0;
        for (let i = 0; i < index.length; i++) {
          const c = window.offlineData["plays/" + index[i][0]][i];
          const a = infer(c, startFrame(c).slice(0, 22), weights);
          const b = match.options[i];
          max = Math.max(max, ...a.map((v, j) => Math.abs(v - b[j])));
          if (a.indexOf(Math.max(...a)) === b.indexOf(Math.max(...b))) same++;
        }
        return { max, same };
      });
      console.log("Browser inference vs original:", stats);
      assert.equal(stats.same, 964);
      assert(stats.max < 0.0001);
    }
    assert.deepEqual(errors, []);
    console.log(
      "Replay, sandbox, shot clips, analytics, responsive pages and calibration checks passed",
    );
  } finally {
    await b.close();
  }
}
test().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
