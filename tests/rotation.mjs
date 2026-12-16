import assert from "node:assert/strict";
import { chromium } from "playwright";
import { serve } from "./server.mjs";

const server = await serve();
const browser = await chromium.launch({ channel: "chromium" });
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 840 }, reducedMotion: "reduce" });
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => {
    if (["warning", "error"].includes(m.type())) errors.push(m.text());
  });
  const control = key => page.locator('[data-f="' + key + '"]');
  await page.addInitScript(() => { Date.now = () => Date.parse("2026-03-20T13:00Z"); });
  await page.goto("http://127.0.0.1:" + server.address().port);
  await control("boot").waitFor({ state: "hidden" });
  await control("speed").selectOption("0");

  // Isolate the vent pointing along local +X. Sum the actual light added by
  // its particles without including surface texture or background stars.
  const flux = await page.evaluate(async () => {
    const { WebGLRenderer, OrthographicCamera, Vector3 } = await import("/vendor/three.module.js");
    const { jets } = await import("/system/jets.js");
    const { lightUniforms } = await import("/system/body.js");
    const u = { ...lightUniforms(), localSun: { value: new Vector3() }, jetPhase: { value: .4 } };
    const plume = jets({ id: 501 }, u);
    const seeds = plume.geometry.attributes.position;
    const vent = [];
    for (let i = 0; i < seeds.count; i++) if (seeds.getY(i) < 1 / 6) vent.push(i);
    plume.geometry.setIndex(vent);
    const renderer = new WebGLRenderer();
    renderer.setSize(256, 256);
    const camera = new OrthographicCamera(.9, 1.25, .175, -.175, .1, 10);
    camera.position.z = 3;
    const gl = renderer.getContext();
    const pixels = new Uint8Array(256 * 256 * 4);
    u.sunRadius.value = 1;
    function light(x) {
      u.localSun.value.set(x, Math.sqrt(1 - x*x), 0);
      u.toSun.value.copy(u.localSun.value).multiplyScalar(1000);
      renderer.render(plume, camera);
      gl.readPixels(0, 0, 256, 256, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      let red = 0;
      for (let i = 0; i < pixels.length; i += 4) red += pixels[i];
      return red;
    }
    const day = light(1), dusk = light(.10), night = light(-1);
    u.blockerCount.value = 1;
    u.blocker.value[0].set(10, 0, 0, 2);
    const eclipse = light(1);
    plume.material.dispose();
    plume.geometry.dispose();
    renderer.dispose();
    return { day, dusk, night, eclipse, error: gl.getError() };
  });
  console.log("Io", flux);
  assert.ok(flux.day > flux.dusk && flux.dusk > 0);
  assert.equal(flux.night, 0);
  assert.equal(flux.eclipse, 0);
  assert.equal(flux.error, 0);

  await control("body").selectOption("501");
  await page.waitForSelector('[data-f=space][data-body="501"]');
  await page.waitForTimeout(500);
  assert.match(await control("source").textContent(), /Éclipse totale/);
  await page.screenshot({path:"test-results/rotation/io-eclipse.png"});
  await page.evaluate(() => { Date.now = () => Date.parse("2026-03-20T17:00Z"); });
  await control("speed").selectOption("1");
  await page.waitForFunction(() => !document.querySelector("[data-f=source]").textContent.includes("Éclipse"));
  await control("speed").selectOption("0");
  await page.screenshot({path:"test-results/rotation/io-day.png"});
  await control("body").selectOption("599");
  await page.waitForTimeout(300);
  const box = await control("map").boundingBox();
  await control("map").click({position:{x:box.width/2, y:box.height/2}});
  await page.waitForSelector('[data-f=space][data-body="599"]');
  await page.waitForTimeout(500);
  // Sample the actual uniform supplied to both of Jupiter's cloud layers.
  await page.evaluate(async () => {
    const { Body } = await import("/system/body.js");
    const update = Body.prototype.update;
    window.samples = [];
    Body.prototype.update = function (body, clock, ...rest) {
      update.call(this, body, clock, ...rest);
      if (body.id === 599 && this.group.visible)
        window.samples.push([clock.ms, this.uniforms.time.value]);
    };
  });
  for (const speed of [3600, 86400]) {
    await page.evaluate(() => { window.samples = []; });
    await control("speed").selectOption(String(speed));
    await page.waitForFunction(() => window.samples.length >= 30);
    await control("speed").selectOption("0");
    const samples = await page.evaluate(() => window.samples);
    const [ms, time] = samples[0];
    const [end, phase] = samples.at(-1);
    assert.ok(end > ms);
    assert.ok(Math.abs((phase - time) - (end - ms) / speed * .00012) < 1e-6);
    await page.screenshot({path:"test-results/rotation/jupiter-" + speed + ".png"});
  }
  assert.deepEqual(errors, []);
  console.log("Jupiter • animation stable à 1 h/s et 1 j/s");
} finally {
  await browser.close();
  server.close();
}
