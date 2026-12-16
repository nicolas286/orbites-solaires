import { chromium } from "playwright";
import { serve } from "./server.mjs";
import { mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
const dir = "test-results/zoom";
await mkdir(dir, { recursive: true });
const browser = await chromium.launch({ channel: "chromium" });
const server = await serve();
try {
  const page = await browser.newPage({
    viewport: { width: 1100, height: 800 },
    reducedMotion: "reduce",
  });
  page.setDefaultTimeout(7500);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (["warning", "error"].includes(m.type())) errors.push(m.text());
  });
  const field = (name) => page.locator('[data-f="' + name + '"]');
  await page.addInitScript(() => (Date.now = () => Date.parse("2026-03-20T13:00:00Z")));
  await page.goto("http://127.0.0.1:" + server.address().port);
  await field("boot").waitFor({ state: "hidden" });
  await field("speed").selectOption("0");
  const check = async (name) => {
    await page.waitForTimeout(420);
    await page.screenshot({ path: dir + "/" + name + ".png" });
    assert.equal(await field("notice").textContent(), "", name);
    assert.deepEqual(errors, []);
  };
  const choose = async (id, system = false) => {
    await field("body").selectOption(String(id));
    if (system) {
      await check(id + "-atlas");
      await page.mouse.click(550, 393);
    }
    await page.waitForSelector('[data-f=space][data-body="' + id + '"]');
  };
  await check("overview");
  for (const id of [10, 699, 604, 399, 301, 599, 499, 705, 801]) {
    await choose(id, [699, 399, 599, 499].includes(id));
    await check(id + "-close");
    await field("less").click();
    await check(id + "-wide");
    if (id === 10) {
      await field("less").click();
      await check("10-small");
    }
    await field("more").click();
    console.log("Zoom", id, "OK");
  }
  // Controlled failures only after the clean run. Keep buffers and maps
  // intact and simulate a driver exception on the next indexed draw.
  await choose(604);
  await check("604-before");
  await page.evaluate(() => {
    const gl = document.querySelector("[data-f=space]").getContext("webgl2");
    const draw = gl.drawElements;
    gl.drawElements = function (...args) {
      gl.drawElements = draw;
      throw new Error("test de reprise");
    };
  });
  await field("more").click();
  await page.waitForFunction(() =>
    document.querySelector("[data-f=notice]").textContent.includes("simplifié"),
  );
  await field("space").waitFor();
  assert.equal(errors.length, 1);
  assert.match(errors.pop(), /test de reprise/);
  await choose(699, true);
  await check("699-recovered");
  await choose(604);
  await check("604-recovered");
  console.log("Reprise Dioné → Saturne → Dioné OK");
} finally {
  await browser.close();
  server.close();
}
