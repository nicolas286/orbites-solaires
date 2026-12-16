import { chromium } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { serve } from "./server.mjs";
import { bodies } from "../public/astronomy.js";

const dir = "test-results";
await mkdir(dir, { recursive: true });
const browser = await chromium.launch({ channel: "chromium" });
const server = await serve();
const address = "http://127.0.0.1:" + server.address().port;
const errors = [],
  metrics = [];
const field = (key) => '[data-f="' + key + '"]';

async function open(mobile, fallback = false) {
  const page = await browser.newPage({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1366, height: 850 },
    isMobile: mobile,
    hasTouch: mobile,
    deviceScaleFactor: mobile ? 2 : 1,
    reducedMotion: fallback ? "reduce" : "no-preference",
  });
  page.setDefaultTimeout(7500);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error" || (m.type() === "warning" && !fallback)) errors.push(m.text());
  });
  const requests = [];
  page.on("request", (r) => {
    if (r.url().startsWith("data:")) return;
    if (!r.url().startsWith(address + "/")) errors.push(r.url());
    requests.push(r.url());
  });
  await page.addInitScript((fallback) => {
    Date.now = () => Date.parse("2026-03-20T13:00:00Z");
    if (fallback) {
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
        return type === "webgl2" ? null : get.call(this, type, ...rest);
      };
      return;
    }
    // Multiple indexed draws share one RAF timestamp.
    window.draws = [];
    const proto = WebGL2RenderingContext.prototype;
    const draw = proto.drawElements;
    proto.drawElements = function (...args) {
      const t = document.timeline.currentTime;
      if (window.draws.at(-1) !== t) window.draws.push(t);
      return draw.apply(this, args);
    };
  }, fallback);
  await page.goto(address);
  await page.waitForSelector(field("boot"), { state: "hidden" });
  const options = await page.locator(field("body") + " option").evaluateAll(items => items.map(o => o.value));
  assert.deepEqual(options.sort(), ["all", "inner", "belt", "kuiper", "oort", "comets", ...bodies.map(b => String(b.id))].sort());
  assert.ok(!requests.some((r) => /assets\/earth|vendor\/three/.test(r)));
  return { page, requests };
}

const snap = (page, name) => page.screenshot({ path: dir + "/" + name + ".png" });
async function enter(page) {
  await page.click(field("earth"));
  await page.waitForSelector(field("space"));
  await page.waitForTimeout(1700);
  assert.equal(await page.inputValue(field("body")), "399");
}

async function drag(page, dx, dy) {
  const x = 683 - dx / 2,
    y = 418 - dy / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 20 });
  await page.waitForTimeout(130);
  await page.mouse.up();
  await page.waitForTimeout(150);
}

async function benchmark(page, label) {
  await page.selectOption(field("speed"), "3600");
  await page.waitForTimeout(700);
  await page.evaluate(() => {
    window.draws = [];
  });
  await page.waitForTimeout(3500);
  const stats = await page.evaluate(() => {
    const gl = document.querySelector('[data-f="space"]').getContext("webgl2");
    const gpu = gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL);
    const times = window.draws.slice();
    const diff = times
      .slice(1)
      .map((t, i) => t - times[i])
      .sort((a, b) => a - b);
    return {
      gpu,
      resolution: [gl.drawingBufferWidth, gl.drawingBufferHeight],
      frames: times.length,
      fps: (1000 * (times.length - 1)) / (times.at(-1) - times[0]),
      p95ms: diff[Math.floor(diff.length * 0.95)],
      error: gl.getError(),
    };
  });
  console.log(label, stats);
  metrics.push({ label, ...stats });
  assert.equal(stats.error, 0);
  assert.ok(stats.frames > 20);
  await page.selectOption(field("speed"), "0");
  await page.waitForTimeout(200);
  const paused = await page.evaluate(() => window.draws.length);
  await page.waitForTimeout(450);
  assert.equal(await page.evaluate(() => window.draws.length), paused);
  await page.selectOption(field("speed"), "1");
}

async function tour(page, mobile, requests) {
  for (const [id, name] of [
    [301, "Lune"],
    [699, "Saturne"],
    [599, "Jupiter"],
    [499, "Mars"],
    [10, "Soleil"],
  ]) {
    await page.selectOption(field("body"), String(id));
    if (![301, 10].includes(id)) {
      await page.waitForTimeout(1700);
      const box = await page
        .locator(field("space"))
        .evaluate((el) => el.parentElement.getBoundingClientRect().toJSON());
      const input = mobile ? page.touchscreen : page.mouse;
      const x = box.x + box.width / 2,
        y = box.y + box.height / 2;
      if (mobile) await input.tap(x, y);
      else await input.click(x, y);
    }
    await page.waitForSelector(field("space") + '[data-body="' + id + '"]');
    await page.waitForTimeout(1100);
    await snap(page, (mobile ? "tactile-" : "bureau-") + id);
    await benchmark(page, name + (mobile ? " tactile" : " bureau"));
  }
  if (mobile) {
    const native = await page
      .locator(field("space"))
      .evaluate((el) => !!el.getContext("webgl2").getExtension("WEBGL_compressed_texture_etc"));
    console.log("ETC", native, requests.filter((url) => url.endsWith(".etc")).length);
    if (native) assert.ok(requests.some((url) => url.endsWith("301-2048.etc")));
  }
}

try {
  const { page: p, requests } = await open(false);
  await snap(p, "atlas");
  await enter(p);
  assert.ok(requests.some((r) => r.includes("day-4k")));
  await snap(p, "terre");
  await benchmark(p, "Ordinateur");
  await drag(p, -210, 0);
  await snap(p, "crepuscule");
  await drag(p, -400, 0);
  await snap(p, "nuit");
  await p.click(field("settings"));
  await p.check("[name=fillLight]");
  await p.keyboard.press("Escape");
  await snap(p, "pedagogique");
  await p.click(field("settings"));
  await p.uncheck("[name=fillLight]");
  await p.selectOption("[name=quality]", "high");
  await p.keyboard.press("Escape");
  await enter(p);
  await drag(p, 0, 500);
  await snap(p, "pole");
  await enter(p);
  await drag(p, 520, -70);
  await snap(p, "ocean");
  await p.mouse.wheel(0, -315);
  await p.waitForTimeout(950);
  await snap(p, "horizon");
  await p.click(field("more"));
  await p.waitForTimeout(1050);
  assert.ok(requests.some((r) => r.includes("day-8k")));
  await snap(p, "proximite");
  for (let i = 0; i < 4; i++) await p.click(field("more"));
  await p.waitForTimeout(850);
  await snap(p, "limite");
  await p.evaluate(() => { window.draws = []; });
  await p.waitForTimeout(1000);
  const nearFrames = await p.evaluate(() => window.draws.length);
  console.log("Terre en direct à proximité de la surface", nearFrames, "images/s");
  assert.ok(nearFrames >= 4, "Rotation en direct au zoom maximal");
  await p.click(field("flat"));
  await p.waitForTimeout(1300);
  await snap(p, "dessus");
  await p.click(field("flat"));
  await p.waitForTimeout(750);
  await p.click(field("home"));
  await p.waitForTimeout(1100);
  assert.equal(await p.isVisible(field("space")), false);
  await snap(p, "terre-lune");
  await p.click(field("actual"));
  await p.selectOption(field("body"), "599");
  await p.waitForTimeout(1600);
  await snap(p, "jupiter");
  await p.selectOption(field("body"), "301");
  await p.waitForTimeout(1700);
  assert.equal(await p.inputValue(field("body")), "301");
  await p.click(field("home"));
  await p.waitForTimeout(1100);
  await p.mouse.click(683, 418);
  await p.waitForSelector(field("space"));
  await p.waitForTimeout(1100);
  await p.click(field("full"));
  await p.waitForFunction(() => !!document.fullscreenElement);
  await p.click(field("full"));
  await p.waitForFunction(() => !document.fullscreenElement);
  await p.evaluate(() => {
    const gl = document.querySelector('[data-f="space"]').getContext("webgl2");
    window.loss = gl.getExtension("WEBGL_lose_context");
    window.loss.loseContext();
  });
  await p.waitForSelector(field("space"), { state: "hidden" });
  await p.evaluate(() => window.loss.restoreContext());
  await p.waitForSelector(field("space"));
  await p.waitForTimeout(500);
  await snap(p, "restauration");
  await tour(p, false, requests);
  await p.close();

  const { page: m, requests: touchRequests } = await open(true);
  await enter(m);
  await snap(m, "mobile");
  assert.ok(!touchRequests.some((url) => /[48]k.webp/.test(url)));
  await benchmark(m, "Émulation tactile");
  const client = await m.context().newCDPSession(m);
  const touch = (type, points) =>
    client.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: points.map(([x, y], id) => ({ x, y, id })),
    });
  await touch("touchStart", [[235, 380]]);
  await touch("touchMove", [[148, 370]]);
  await touch("touchEnd", []);
  await m.waitForTimeout(850);
  await touch("touchStart", [
    [150, 380],
    [240, 380],
  ]);
  await touch("touchMove", [
    [80, 380],
    [310, 380],
  ]);
  await touch("touchEnd", []);
  await m.waitForTimeout(900);
  await snap(m, "pincement");
  await m.click(field("settings"));
  await m.uncheck("[name=clouds]");
  await m.uncheck("[name=atmosphere]");
  await m.uncheck("[name=cities]");
  await snap(m, "reglages");
  await m.keyboard.press("Escape");
  await m.setViewportSize({ width: 844, height: 390 });
  await m.waitForTimeout(400);
  await snap(m, "paysage");
  await m.setViewportSize({ width: 390, height: 844 });
  await m.click(field("settings"));
  await m.check("[name=atmosphere]");
  await m.keyboard.press("Escape");
  await tour(m, true, touchRequests);
  await m.close();

  const { page: f } = await open(false, true);
  await f.click(field("earth"));
  await f.waitForFunction(() =>
    document.querySelector('[data-f="notice"]').textContent.includes("classique"),
  );
  await f.selectOption(field("body"), "699");
  await f.waitForSelector(field("notice"), { state: "hidden" });
  await f.close();
  assert.deepEqual(errors, []);
  console.log("Contrôles réussis, aucune erreur console.");
} finally {
  if (errors.length) console.error(errors.slice(0, 4));
  await writeFile(
    dir + "/mesures.json",
    JSON.stringify({ browser: browser.version(), metrics, errors }, null, 2),
  );
  await browser.close();
  server.close();
}
