import assert from "node:assert/strict";
import { chromium } from "playwright";
import { serve } from "./server.mjs";

const server = await serve();
const browser = await chromium.launch({ channel: "chromium" });
try {
  for (const mobile of [false, true]) {
    const page = await browser.newPage({
      viewport: mobile ? { width:390, height:844 } : { width:1360, height:940 },
      hasTouch:mobile, isMobile:mobile, reducedMotion:"reduce",
    });
    page.setDefaultTimeout(9000);
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    page.on("console", m => { if (["error","warning"].includes(m.type())) errors.push(m.text()); });
    await page.addInitScript(() => { Date.now = () => Date.parse("2026-12-16T06:00Z"); });
    await page.goto("http://127.0.0.1:" + server.address().port);
    const field = name => page.locator('[data-f="' + name + '"]');
    const shot = async name => {
      await page.waitForTimeout(380);
      await page.screenshot({path:"test-results/solar/"+(mobile?"mobile-":"")+name+".png"});
      assert.deepEqual(errors, []);
    };
    await field("boot").waitFor({state:"hidden"});
    await field("speed").selectOption("0");
    await shot("atlas");
    await field("body").selectOption("inner");
    await shot("inner");
    await field("body").selectOption("10");
    await page.waitForSelector('[data-f=space][data-body="10"]');
    await shot("close");
    await field("less").click();
    await shot("transition");
    await field("less").click();
    await shot("glare");
    await field("settings").click();
    await page.locator('[name=solarGlare]').uncheck();
    await page.keyboard.press("Escape");
    await shot("disabled");
    await field("settings").click();
    await page.locator('[name=solarGlare]').check();
    await page.keyboard.press("Escape");
    await field("more").click();
    await shot("return");
    // Turn the real camera from the day side, through total occultation,
    // then move the Sun to the right of the limb.
    await page.evaluate(async () => {
      const { SkyTargets } = await import("/system/targets.js");
      const update = SkyTargets.prototype.update;
      SkyTargets.prototype.update = function (...args) {
        update.apply(this, args);
        window.sky = this;
      };
    });
    const box = await field("map").boundingBox();
    const cx = box.x + box.width/2, cy = box.y + box.height/2;
    for (const id of mobile ? [399] : [199,399,599,899]) {
      if (id === 399) await field("earth").click();
      else {
        await field("body").selectOption(String(id));
        if (id !== 199) {
          await page.waitForTimeout(500);
          await page.mouse.click(cx, cy);
        }
      }
      await page.waitForSelector('[data-f=space][data-body="'+id+'"]');
      await field("less").click();
      await page.waitForTimeout(200);
      const { yaw, pitch, scale } = await page.evaluate(async id => {
        const { byId, dot, unit } = await import("/astronomy.js");
        const { entryPose, approach, focal } = await import("/earth/camera.js");
        const body = byId[id], away = unit(body.xyz);
        const {right, up, fwd} = entryPose(body);
        const h = window.sky.height;
        const {range} = approach(window.sky.camera.position.length());
        return { yaw:Math.atan2(dot(away,right), dot(away,fwd)), pitch:Math.asin(dot(away,up)),
          scale:Math.max(h*.28, focal(h)/range) };
      }, id);
      const rotate = async (x,y) => {
        await page.mouse.move(cx,cy);
        await page.mouse.down();
        await page.mouse.move(cx - x*scale,cy + y*scale);
        await page.mouse.up();
        await page.waitForTimeout(120);
      };
      await rotate(yaw,pitch);
      const visibility = () => page.evaluate(() => {
        const sun = window.sky.items.find(i=>i.b.id===10);
        if (!sun) return null;
        const hud = document.querySelector('[data-f=hud]');
        const probe = new OffscreenCanvas(1,1).getContext("2d",{willReadFrequently:true});
        probe.drawImage(hud, Math.floor(sun.x * hud.width / window.sky.width),
          Math.floor(sun.y * hud.height / window.sky.height), 1, 1, 0, 0, 1, 1);
        const alpha = probe.getImageData(0,0,1,1).data[3];
        return {diameter:sun.r*2, light:window.sky.solarVisibility(sun), alpha};
      });
      const hidden = await visibility();
      assert.equal(hidden.light, 0);
      assert.equal(hidden.alpha, 0);
      await shot("hidden-"+id);
      await rotate(mobile ? .162 : .34,0);
      await shot("from-"+id);
      const result = await visibility();
      console.log(id, result);
      assert.equal(result.light, 1);
      assert.ok(result.alpha > 180);
      if (id === 399) {
        await rotate(mobile ? -.162 : -.34,0);
        await field("more").click();
        await page.waitForTimeout(300);
        const { angle, scale: closeScale } = await page.evaluate(async () => {
          const { approach, focal } = await import("/earth/camera.js");
          const d = window.sky.camera.position.length(), h = window.sky.height;
          return { angle: Math.asin(1/d), scale: Math.max(h*.28, focal(h)/approach(d).range) };
        });
        await page.mouse.move(cx,cy);
        await page.mouse.down();
        let last = 0;
        const sweep = [];
        for (let i=-5; i<=5; i++) {
          await page.mouse.move(cx - (angle+i*.002)*closeScale,cy);
          await page.waitForTimeout(75);
          const state = await visibility();
          sweep.push(state.light.toFixed(3));
          assert.ok(state.light >= last);
          last = state.light;
          if ([-4,0,4].includes(i)) await shot("horizon-"+(i+4));
        }
        await page.mouse.up();
        console.log("Horizon",sweep.join(" "));
        assert.equal(sweep[0],"0.000");
        assert.equal(last,1);
        assert.ok(sweep.some(value => value > .12 && value < .88));
        // A tilted limb tests the projected normal and the clip orientation.
        await page.mouse.move(cx,cy);
        await page.mouse.down();
        await page.mouse.move(cx + (angle+.01)*closeScale,cy);
        await page.mouse.up();
        const pitch = angle * .35;
        const yaw = Math.acos(Math.cos(angle)/Math.cos(pitch));
        await page.mouse.move(cx,cy);
        await page.mouse.down();
        await page.mouse.move(cx - yaw*closeScale,cy + pitch*closeScale);
        await page.mouse.up();
        await shot("grazing");
        const partial = await visibility();
        assert.ok(partial.light > .2 && partial.light < .8);
        await field("names").click();
        await shot("grazing-clean");
        assert.equal((await visibility()).light,partial.light);
        await field("settings").click();
        await page.locator('[name=atmosphere]').uncheck();
        await page.keyboard.press("Escape");
        await shot("no-air");
        assert.equal((await visibility()).light,partial.light);
        await field("settings").click();
        await page.locator('[name=atmosphere]').check();
        await page.keyboard.press("Escape");
        const sun = await page.evaluate(() => {
          const {x,y} = window.sky.items.find(i=>i.b.id===10);
          return {x:x+2,y};
        });
        if (mobile) await field("map").tap({position:sun});
        else await field("map").click({position:sun});
        await page.waitForSelector('[data-f=space][data-body="10"]');
        await field("names").click();
      }
    }
    assert.equal(await field("space").evaluate(el=>el.getContext("webgl2").getError()), 0);
    await page.close();
    console.log(mobile ? "Mobile" : "Bureau", "Soleil, zoom et réglages OK");
  }
} finally {
  await browser.close();
  server.close();
}
