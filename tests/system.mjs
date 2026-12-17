import { chromium } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
import { allOrbits } from "./orbits.mjs";
import assert from "node:assert/strict";
import { serve } from "./server.mjs";
import { byId, solve, dot } from "../public/astronomy.js";
import { config, pole } from "../public/system/profiles.js";
import { entryPose, distanceInRadii, focal } from "../public/earth/camera.js";

const ids = [
  301, 699, 599, 499, 10, 199, 299, 399, 799, 899, 401, 402, 501, 502, 503, 504, 601, 602, 603, 604, 605,
  606, 607, 608, 705, 701, 702, 703, 704, 801, 802,
];
const dir = "test-results/system";
await mkdir(dir, { recursive: true });
const date = Date.parse("2026-03-20T13:00:00Z");
await allOrbits();
solve(date);
const browser = await chromium.launch({ channel: "chromium" });
const server = await serve();
const address = "http://127.0.0.1:" + server.address().port;
const p = await browser.newPage({ viewport: { width: 1060, height: 800 }, reducedMotion: "reduce" });
p.setDefaultTimeout(9000);
const errors = [],
  samples = [],
  urls = [];
p.on("console", (m) => {
  if (["error", "warning"].includes(m.type())) errors.push(m.text());
});
p.on("pageerror", (e) => errors.push(e.message));
p.on("response", (r) => {
  if (r.url().startsWith("data:")) return;
  if (!r.url().startsWith(address + "/") || !r.ok()) errors.push(r.url());
  urls.push(r.url());
});
await p.addInitScript((date) => {
  window.testDate = date;
  Date.now = () => window.testDate;
  const proto = WebGL2RenderingContext.prototype;
  const counters = (window.counters = { draws: 0, instances: 0 });
  for (const name of ["Texture", "Buffer", "Program", "Framebuffer"]) {
    counters[name] = 0;
    for (const action of ["create", "delete"]) {
      const key = action + name,
        fn = proto[key];
      proto[key] = function (...args) {
        const result = fn.apply(this, args);
        if (action === "create" ? result : args[0]) counters[name] += action === "create" ? 1 : -1;
        return result;
      };
    }
  }
  for (const key of ["drawElements", "drawElementsInstanced", "drawArraysInstanced"]) {
    const original = proto[key];
    proto[key] = function (...args) {
      counters.draws++;
      if (key.endsWith("Instanced")) counters.instances += args.at(-1);
      return original.apply(this, args);
    };
  }
}, date);

const control = (key) => p.locator('[data-f="' + key + '"]');
const frame = () =>
  p.evaluate(
    () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true)))),
  );
async function choose(id) {
  const before = await p.evaluate(() => window.counters.draws);
  await control("body").selectOption(String(id));
  await frame();
  if (byId[id].sats.length && id !== 10) await p.mouse.click(530, 393);
  await p.waitForSelector('[data-f="space"][data-body="' + id + '"]');
  await p.waitForFunction((n) => window.counters.draws > n, before);
  await p.waitForTimeout(360);
}
async function drag(x, y) {
  await p.mouse.move(530 - x / 2, 393 - y / 2);
  await p.mouse.down();
  await p.mouse.move(530 + x / 2, 393 + y / 2, { steps: 5 });
  await p.mouse.up();
  await frame();
}
async function shot(name) {
  await frame();
  await p.screenshot({ path: dir + "/" + name + ".png" });
  const glError = await control("space").evaluate((el) => el.getContext("webgl2").getError());
  assert.equal(glError, 0, name);
  assert.ok(await control("space").isVisible(), name);
}
async function settings(key, value) {
  await control("settings").click();
  const field = p.locator('[name="' + key + '"]');
  if (typeof value === "string") await field.selectOption(value);
  else await field.setChecked(value);
  await p.keyboard.press("Escape");
  await frame();
}
function pose(id) {
  const b = byId[id];
  const r = Math.min(
    0.41 * 602,
    (0.44 * 1036) / (config(b).rings?.[1] || 1.073),
    602 * (config(b).rings ? 0.28 : 0.41),
  );
  const scale = Math.max(0.28 * 656, focal(656) / (distanceInRadii(656, r) - 1));
  return { scale, angle: Math.asin(dot(pole(b), entryPose(b).fwd)) };
}
try {
  await p.goto(address);
  await p.waitForSelector("[data-f=boot]", { state: "hidden" });
  await control("speed").selectOption("0");
  assert.ok(!urls.some((url) => /\/assets\/(?!sky\/milkyway-1024\.webp$).*\.(webp|etc)$/.test(url)));
  for (const id of process.argv.includes("--features") ? [] : ids) {
    await choose(id);
    const { scale, angle } = pose(id);
    await shot(id);
    const dy = (Math.PI * 0.5 - angle) * scale;
    await drag(0, dy);
    await shot(id + "-pole");
    await drag(0, -dy);
    await drag(-scale * 2.18, 0);
    await shot(id + "-night");
    await drag(scale * 2.18, 0);
    await control("more").click();
    await control("more").click();
    await p.waitForTimeout(340);
    await shot(id + "-near");
    await control("less").click();
    await control("less").click();
    await control("speed").selectOption("3600");
    await p.waitForTimeout(160);
    await control("speed").selectOption("1");
    await frame();
    await control("speed").selectOption("0");
    const counts = await p.evaluate(() => window.counters);
    console.log(id, byId[id].name, counts.Texture, counts.Buffer, counts.Program);
    samples.push({ id, ...counts });
    if (errors.length) throw Error(errors[0]);
  }
  for (const id of [299, 606, 705, 801, 802]) {
    await choose(id);
    if (config(byId[id]).radar) await settings("atmosphere", false);
    await shot(id + "-surface");
    await settings("mode", "science");
    await shot(id + "-science");
    await settings("mode", "immersive");
    if (config(byId[id]).radar) await settings("atmosphere", true);
  }
  await choose(699);
  const { scale, angle } = pose(699);
  await drag(0, -scale * angle);
  await shot("rings-edge");
  await drag(0, scale * 0.46);
  await shot("rings-above");
  await drag(0, -scale * 0.92);
  await shot("rings-below");
  for (const id of [799, 899, 699, 301, 599, 499, 601, 606]) {
    await choose(id);
    if (config(byId[id]).rings) await shot(id + "-rings-wide");
    await settings("fillLight", true);
    for (const [index, site] of config(byId[id]).sites.entries()) {
      const before = await p.evaluate(() => window.counters.instances);
      await control("settings").click();
      await p.locator("#landmarks").getByRole("button", { name: site[0], exact:true }).click();
      await p.waitForTimeout(340);
      await shot(id + "-site-" + index);
      if (config(byId[id]).rings && index === 0) {
        assert.ok(await p.evaluate(n => window.counters.instances > n, before), "Fragments " + id);
        assert.match(await control("source").textContent(), /Fragments/);
        await settings("mode", "science");
        const frozen = await p.evaluate(() => window.counters.instances);
        await shot(id + "-rings-science");
        assert.equal(await p.evaluate(() => window.counters.instances), frozen);
        assert.doesNotMatch(await control("source").textContent(), /Fragments/);
        await settings("mode", "immersive");
        await settings("fillLight", false);
        await shot(id + "-rings-natural");
        await settings("fillLight", true);
      }
    }
    await settings("fillLight", false);
    if (id === 606) await settings("atmosphere", true);
  }
  assert.ok(await p.evaluate(() => window.counters.instances > 0), "Instancing des anneaux");
  await choose(301);
  await settings("quality", "low");
  await p.waitForTimeout(450);
  await shot("lune-eco");
  await settings("quality", "high");
  for (const id of [301, 499]) {
    if (id !== 301) await choose(id);
    // The full-resolution map should only be requested on close approach.
    assert.ok(!urls.some((url) => url.endsWith("/" + id + "-8192.webp")));
    const loaded = p.waitForResponse((response) =>
      response.ok() && response.url().endsWith("/" + id + "-8192.webp"),
    );
    await control("more").click();
    await control("more").click();
    await loaded;
    await p.waitForTimeout(950);
    await shot(id + "-8k");
  }
  await settings("quality", "auto");
  for (const [id, ms] of [
    [399, "2026-08-12T17:46Z"],
    [301, "2026-03-03T11:33Z"],
    [602, "2026-12-14T09:36Z"],
  ]) {
    await p.evaluate((ms) => (window.testDate = Date.parse(ms)), ms);
    await control("speed").selectOption("1");
    await frame();
    await control("speed").selectOption("0");
    await choose(id);
    await shot(id + "-eclipse");
    if (id === 602) assert.match(await control("source").textContent(), /Éclipse/);
  }
  await control("body").selectOption("all");
  await p.waitForTimeout(5500);
  const final = await p.evaluate(() => window.counters);
  console.log("Released", final);
  samples.push({ id: "released", ...final });
  assert.ok(final.Texture < 12 && final.Buffer === 0 && final.Program === 0);
  assert.deepEqual(errors, []);
} finally {
  await writeFile(
    dir + (process.argv.includes("--features") ? "/features.json" : "/result.json"),
    JSON.stringify({ samples, errors }, null, 2),
  );
  await browser.close();
  server.close();
}
