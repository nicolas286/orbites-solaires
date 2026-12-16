import { chromium } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { serve } from "./server.mjs";

// Measure main thread pacing during navigation, including the first frame.
// Keep the motion preference and clock at their defaults, unlike the stills suite.
const dir = "test-results/fluidite";
await mkdir(dir, { recursive: true });
const browser = await chromium.launch({ channel: "chromium" });
const server = await serve();
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (["warning", "error"].includes(m.type())) errors.push(m.text());
  });
  const control = (key) => page.locator('[data-f="' + key + '"]');
  await page.goto("http://127.0.0.1:" + server.address().port);
  await control("boot").waitFor({ state: "hidden" });
  await page.waitForTimeout(500);
  await page.evaluate(() => {
    window.times = [];
    requestAnimationFrame(function tick() {
      window.times.push(performance.now());
      requestAnimationFrame(tick);
    });
  });
  const samples = [];
  const step = async (label, action, id, duration = 1850) => {
    const start = await page.evaluate(() => performance.now());
    await action();
    await page.waitForTimeout(duration);
    const sample = await page.evaluate((start) => {
      const canvas = document.querySelector("[data-f=space]");
      const gl = canvas.getContext("webgl2");
      const intervals = window.times.slice(1).map((t, i) => t > start ? t - window.times[i] : 0)
        .filter(Boolean).sort((a, b) => a - b);
      return {
        body: canvas.dataset.body,
        error: gl.getError(),
        p95: intervals[Math.ceil(intervals.length * 0.95) - 1],
        max: intervals.at(-1),
        over50: intervals.filter((dt) => dt > 50).length,
      };
    }, start);
    samples.push({ label, ...sample });
    console.log(label, "p95", sample.p95.toFixed(1), "max", sample.max.toFixed(1), "ms");
    assert.equal(sample.body, String(id), label);
    assert.equal(sample.error, 0, label);
    assert.deepEqual(errors, []);
  };
  const earth = () => control("earth").click();
  const body = (id) => () => control("body").selectOption(String(id));
  await step("Terre", earth, 399);
  await step("Lune", body(301), 301);
  await page.mouse.move(800, 490);
  for (let i = 0; i < 2; i++)
    for (const delta of [-290, -290, 290, 290])
      await step("Molette " + delta, () => page.mouse.wheel(0, delta), 301, 740);
  await step("Retour Terre", earth, 399);
  await step("Retour Lune", body(301), 301);
  await step("Dioné", body(604), 604);
  await step("Système de Saturne", body(699), "");
  await step("Ceinture", body("belt"), "");
  await step("Traversée", () => control("travel").click(), "");
  await step("Cérès", body(2000001), 2000001);
  await step("Cléopâtre", body(2000216), 2000216);
  await step("Retour ceinture", () => control("home").click(), "");
  await step("Soleil", body(10), 10);
  await step("Molette en vol", async () => {
    await body(301)();
    await page.waitForTimeout(340);
    await page.mouse.wheel(0, -120);
    await page.waitForTimeout(70);
    assert.notEqual(await control("space").getAttribute("data-body"), "301");
  }, 301);
  await step("Sélections successives", async () => {
    for (const id of [604, 10, 399, 601, 604]) {
      await body(id)();
      await page.waitForTimeout(80);
    }
  }, 604);
  await writeFile(dir + "/navigation.json", JSON.stringify({ browser: browser.version(), samples }, null, 2));
} finally {
  await browser.close();
  server.close();
}
