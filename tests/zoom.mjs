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
  await page.addInitScript(() => {
    Date.now = () => Date.parse("2026-03-20T13:00:00Z");
    const write=CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText=function(text,...args){
      if(this.canvas.dataset.f==="hud" && /Altitude|km du sol/.test(text)) window.altitude=text;
      return write.call(this,text,...args);
    };
  });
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
  for (const id of [10,399,301,499,699,402,2136108,90000030]) {
    await page.evaluate(()=>window.altitude="");
    await choose(id,[399,499,699].includes(id));
    await page.mouse.move(550,393);
    for(let i=0;i<8;i++) await page.mouse.wheel(0,-295);
    await check(id+"-limit");
    assert.equal(await field("space").getAttribute("data-body"),String(id));
    const altitude=await page.evaluate(()=>window.altitude);
    console.log("Limite",id,altitude);
    assert.match(altitude,/\b200\s+km/);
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
