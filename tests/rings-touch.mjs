import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
import { serve } from "./server.mjs";

const server = await serve();
const browser = await chromium.launch({ channel: "chromium" });
const page = await browser.newPage({
  viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true,
  deviceScaleFactor: 2, reducedMotion: "reduce",
});
const dir = "test-results/rings-touch";
const errors = [];
const control = key => page.locator('[data-f="' + key + '"]');
page.setDefaultTimeout(7500);
page.on("pageerror", e => errors.push(e.message));
page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
try {
  await mkdir(dir, { recursive: true });
  await page.goto("http://127.0.0.1:" + server.address().port);
  await control("boot").waitFor({ state: "hidden" });
  await control("speed").selectOption("0");
  await control("body").selectOption("belt");
  await control("travel").waitFor();
  const map = await control("map").boundingBox();
  const cx = map.x + map.width/2, cy = map.y + map.height/2;
  const client = await page.context().newCDPSession(page);
  const touch = (type, coords) => client.send("Input.dispatchTouchEvent", {
    type, touchPoints: coords.map((x, id) => ({x, y:cy, id})),
  });
  for (let i=0; i<2; i++) {
    await touch("touchStart", [cx-40,cx+40]);
    await touch("touchMove", [cx-149,cx+149]);
    await touch("touchEnd", []);
    await page.waitForTimeout(300);
  }
  await page.screenshot({path:dir+"/inner.png"});
  assert.equal(await control("travel").textContent(),"Traverser");
  const [red,green,blue] = await control("map").evaluate(canvas =>
    Array.from(canvas.getContext("2d").getImageData(canvas.width/2, canvas.height/2, 1, 1).data));
  assert.ok(red > 190 && green > 100 && red > blue, "Le Soleil doit rester au centre");
  await control("travel").tap();
  await page.getByRole("button",{name:"Vue globale"}).waitFor();
  for (const id of [799,899,699]) {
    await control("body").selectOption(String(id));
    await page.waitForTimeout(280);
    await page.touchscreen.tap(cx,cy);
    await page.waitForSelector('[data-f=space][data-body="'+id+'"]');
    await control("settings").tap();
    await page.getByRole("button",{name:"Survol des anneaux"}).tap();
    await control("source").filter({hasText:"Fragments"}).waitFor();
    await page.waitForTimeout(300);
    await page.screenshot({path:dir+"/"+id+".png"});
    await control("actual").tap();
    await control("source").filter({hasText:"Fragments"}).waitFor({state:"hidden"});
    await control("actual").tap();
  }
  assert.deepEqual(errors,[]);
  console.log("Pincement centré et survol tactile des trois systèmes vérifiés.");
} finally {
  await browser.close();
  server.close();
}
