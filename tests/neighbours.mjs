import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
import sharp from "sharp";
import { serve } from "./server.mjs";
import { bodies, byId } from "../public/astronomy.js";

const dir = "test-results/neighbours";
await mkdir(dir, { recursive: true });
const browser = await chromium.launch({ channel: "chromium" });
const server = await serve();
const address = "http://127.0.0.1:" + server.address().port;
const errors = [];

async function run(mobile, ids) {
  const page = await browser.newPage({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 940 },
    isMobile: mobile,
    hasTouch: mobile,
    reducedMotion: "reduce",
  });
  const control = (key) => page.locator('[data-f="' + key + '"]');
  const urls = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (["warning", "error"].includes(m.type())) errors.push(m.text());
  });
  page.on("response", (r) => {
    if (r.url().startsWith("data:")) return;
    if (!r.ok() || !r.url().startsWith(address + "/")) errors.push(r.url());
    urls.push(r.url());
  });
  await page.addInitScript(() => {
    Date.now = () => Date.parse("2026-03-20T13:00:00Z");
    const proto = WebGL2RenderingContext.prototype;
    const draw = proto.drawElements;
    window.rings = 0;
    window.names = {};
    const clear = CanvasRenderingContext2D.prototype.clearRect;
    CanvasRenderingContext2D.prototype.clearRect = function (...args) {
      if (this.canvas.dataset.f === "hud") window.names = {};
      return clear.apply(this, args);
    };
    const text = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (name, x, y, ...rest) {
      if (this.canvas.dataset.f === "hud") window.names[name] = [x, y];
      return text.call(this, name, x, y, ...rest);
    };
    proto.drawElements = function (mode, count, ...args) {
      if (count === 512 * 6) window.rings++;
      return draw.call(this, mode, count, ...args);
    };
  });
  page.setDefaultTimeout(7500);
  await page.goto(address);
  await control("boot").waitFor({ state: "hidden" });
  await control("speed").selectOption("0");
  const shot = async (name) => {
    await page.waitForTimeout(380);
    const image = await page.screenshot({ path: dir + "/" + (mobile ? "mobile-" : "") + name + ".png" });
    assert.equal(await control("space").evaluate((el) => el.getContext("webgl2").getError()), 0);
    assert.deepEqual(errors, []);
    return image;
  };
  async function toggle(name) {
    await control("settings").click();
    await page.locator('[name="' + name + '"]').click();
    await page.keyboard.press("Escape");
  }
  for (const id of ids) {
    if (id === 399) await control("earth").click();
    else await control("body").selectOption(String(id));
    await page.waitForSelector('[data-f=space][data-body="' + id + '"]');
    await control("settings").click();
    await page.evaluate(() => {
      window.rings = 0;
      window.names = {};
    });
    await page.getByRole("button", { name: /^Voir / }).click();
    const image = await shot(id);
    const count = await page.evaluate(() => window.rings);
    const companion = id === 399 ? 301 : byId[id].parent;
    const label = await page.evaluate((name) => window.names[name], byId[companion].name);
    console.log(mobile ? "mobile" : "desktop", id, "rings", count, label);
    assert.ok(label, "Nom du voisin depuis " + id);
    if ([699,799,899].includes(companion)) assert.ok(count > 0, "Anneaux depuis " + id);
    if (id === 301) {
      assert.ok(urls.some((url) => url.includes("small/clouds-512.webp")));
      assert.ok(!urls.some((url) => url.includes("/assets/earth/")));
      await toggle("clouds");
      const clear = await shot("301-clear");
      const pixels = (bytes) => sharp(bytes).removeAlpha().raw().toBuffer();
      const a = await pixels(image),
        b = await pixels(clear);
      const changed = a.reduce((n, value, i) => n + (Math.abs(value - b[i]) > 10), 0);
      console.log("Cloud channel changes", changed);
      assert.ok(changed > 30, "Nuages visibles sur la Terre");
      await toggle("clouds");
    }
    if (id === 608) {
      assert.ok(urls.some((url) => url.includes("rings-4096.webp")));
      await toggle("fillLight");
      await shot("608-light");
      await toggle("fillLight");
    }
    const box = await control("map").boundingBox();
    const click = async (x, y) =>
      mobile ? page.touchscreen.tap(box.x + x, box.y + y) : page.mouse.click(box.x + x, box.y + y);
    if (id === 301 || id === 608) {
      // These small discs have a label immediately below their centre.
      // A click on the disc itself must work even outside the text bounds.
      await click(label[0], label[1] - (mobile ? 33 : 39));
    } else {
      await click(...label);
    }
    await page.waitForSelector('[data-f=space][data-body="' + companion + '"]');
    assert.equal(await control("body").inputValue(), String(companion));
  }
  await page.close();
}
try {
  const ids = [301, 608, 605, 606, 602, 601, 705, 801, 501, 401, 399];
  const ringsOnly = process.argv.includes("--rings");
  await run(false, ringsOnly ? [604,705,701,801,802] :
    ids.concat(bodies.filter((b) => b.moon && !ids.includes(b.id)).map((b) => b.id)));
  await run(true, ringsOnly ? [601,705,801] : [301, 608, 605, 601, 705, 801, 501, 401]);
  assert.deepEqual(errors, []);
} finally {
  if (errors.length) console.error(errors.slice(0, 3));
  await browser.close();
  server.close();
}
