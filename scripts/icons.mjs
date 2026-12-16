// Tiny atlas markers only. Bake with the same materials as the live views
// so the initial overview doesn't require a WebGL context or texture fetches.
import { chromium } from "playwright";
import { serve } from "../tests/server.mjs";
import sharp from "sharp";
const server = await serve();
const browser = await chromium.launch({ channel: "chromium" });
try {
  const page = await browser.newPage();
  page.on("requestfailed", (r) => console.error(r.url(), r.failure()));
  page.on("console", (m) => {
    if (m.type() === "error") console.error(m.text());
  });
  await page.goto("http://127.0.0.1:" + server.address().port);
  await page.waitForSelector("[data-f=boot]", { state: "hidden" });
  await page.selectOption("[data-f=speed]", "0");
  const url = await page.evaluate(async () => {
    const { SystemEngine } = await import("/system/engine.js");
    const { bodies: allBodies, solve, readOrbits, planets } = await import("/astronomy.js");
    await Promise.all(planets.filter(b=>b.sats.length).map(b=>readOrbits(b.id)));
    const bodies = allBodies.filter(b => !b.asteroid && !b.approximateShape);
    const { entryPose } = await import("/earth/camera.js");
    const { discPadding } = await import("/system/profiles.js");
    const engine = new SystemEngine(
      document.createElement("canvas"),
      () => {},
      () => {
        throw Error("Shader");
      },
    );
    const atlas = document.createElement("canvas");
    atlas.width = 8 * 192;
    atlas.height = 4 * 192;
    const ctx = atlas.getContext("2d");
    const ms = Date.parse("2026-03-20T13:00Z");
    solve(ms);
    const settings = {
      quality: "auto",
      mode: "immersive",
      atmosphere: true,
      clouds: true,
      cities: true,
      fillLight: true,
    };
    for (const [i, b] of bodies.entries()) {
      const pad = discPadding(b);
      const object = { b, r: 95 / pad, x: 96 + 192 * (i % 8), y: 96 + 192 * Math.floor(i / 8) };
      engine.beginAtlas(settings);
      const pose = entryPose(b);
      if (!engine.disc(ctx, object, pose, ms, settings, 1)) {
        while (engine.resources.maps.pending.size)
          await new Promise((resolve) => setTimeout(resolve, 10));
        if (!engine.disc(ctx, object, pose, ms, settings, 1)) throw Error(b.name);
      }
      engine.endAtlas();
    }
    engine.release();
    return atlas.toDataURL();
  });
  await sharp(Buffer.from(url.split(",")[1], "base64"))
    .resize(768)
    .webp({ quality: 94, alphaQuality: 99 })
    .toFile("public/reperes.webp");
} finally {
  await browser.close();
  server.close();
}
