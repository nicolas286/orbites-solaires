import assert from "node:assert/strict";
import { chromium } from "playwright";
import { serve } from "./server.mjs";
import { comets } from "../public/comets.js";

const server = await serve();
const browser = await chromium.launch({channel:"chromium"});
const url = "http://127.0.0.1:" + server.address().port;
try {
  for (const mobile of [false,true]) {
    const page = await browser.newPage({
      viewport:mobile ? {width:390,height:844} : {width:1280,height:850},
      isMobile:mobile, hasTouch:mobile, reducedMotion:mobile ? "reduce" : "no-preference",
    });
    page.setDefaultTimeout(7500);
    const errors = [], vectors = [];
    page.on("pageerror", e => { errors.push(e.message); console.log(e.message); });
    page.on("console", m => {
      if (["error","warning"].includes(m.type())) { errors.push(m.text()); console.log(m.text().slice(0,200)); }
    });
    page.on("response", r => {
      if (!r.ok()) errors.push(r.url());
      if (r.url().includes("/comets/vectors.bin")) vectors.push(r.url());
    });
    const field = k => page.locator('[data-f="'+k+'"]');
    const choose = id => field("body").selectOption(String(id));
    const tap = el => mobile ? el.tap() : el.click();
    const shot = async name => {
      await page.waitForTimeout(300);
      await page.screenshot({path:"test-results/oort/"+(mobile?"mobile-":"")+name+".png"});
      assert.deepEqual(errors,[]);
    };
    await page.addInitScript(() => {
      Date.now = () => Date.parse("2026-12-16T06:00Z");
      const proto = CanvasRenderingContext2D.prototype, fill = proto.fillText;
      window.labels = {};
      proto.fillText = function (text,x,y,...args) {
        if(this.canvas.dataset.f === "map") window.labels[text] = {x:x+8,y};
        return fill.call(this,text,x,y,...args);
      };
    });
    await page.goto(url);
    await field("boot").waitFor({state:"hidden"});
    await field("speed").selectOption("0");
    await choose("kuiper");
    await field("outer-route").waitFor();
    await shot("kuiper");
    await tap(field("outer-route"));
    await page.waitForFunction(()=>window.labels["Nuage d’Oort"]);
    await shot("cloud");
    assert.equal(vectors.length,0);
    const box=await field("map").boundingBox();
    await page.mouse.move(box.width/2,box.y+box.height/2);
    await page.mouse.down();
    await page.mouse.move(box.width*.78,box.y+box.height*.65,{steps:8});
    await page.mouse.up();
    await tap(field("more"));
    await page.waitForTimeout(600);
    await shot("rotated");
    await tap(field("comet-route"));
    await page.waitForFunction(()=>window.labels.Halley && window.labels["Hale-Bopp"] && window.labels["Bernardinelli–Bernstein"]);
    await field("outer-route").waitFor();
    await shot("comets");
    for (const comet of comets) {
      if (comet.designation === "1P") {
        const position = await page.evaluate(()=>window.labels.Halley);
        if(mobile) await field("map").tap({position});
        else await field("map").click({position});
      } else await choose(comet.id);
      await page.waitForSelector('[data-f=space][data-body="'+comet.id+'"]');
      await page.waitForTimeout(mobile?120:550);
      await shot(comet.id);
      assert.match(await field("source").textContent(),/Noyau approximatif/);
      assert.match(await field("source").textContent(),/Queues amplifiées/);
      if (comet.designation === "1P") {
        await tap(field("settings"));
        await page.locator("[name=mode]").selectOption("science");
        await page.keyboard.press("Escape");
        await shot("science");
        assert.doesNotMatch(await field("source").textContent(),/Queues amplifiées/);
        await tap(field("settings"));
        await page.locator("[name=mode]").selectOption("immersive");
        await page.keyboard.press("Escape");
        await tap(field("actual"));
        await shot("literal");
        assert.doesNotMatch(await field("source").textContent(),/Queues amplifiées/);
        await tap(field("actual"));
        await field("speed").selectOption("3600");
        await page.waitForTimeout(600);
        await field("speed").selectOption("0");
        await tap(field("more"));
        await page.waitForTimeout(580);
        await shot("near");
        assert.match(await field("source").textContent(),/Queues amplifiées/);
      }
      assert.equal(await field("space").evaluate(el=>el.getContext("webgl2").getError()),0);
    }
    assert.equal(vectors.length,1);
    await tap(field("home"));
    await field("outer-route").waitFor();
    assert.equal(await field("body").inputValue(),"comets");
    await tap(field("home"));
    await field("comet-route").waitFor();
    assert.equal(await field("body").inputValue(),"oort");
    await tap(field("home"));
    await field("outer-route").waitFor();
    assert.equal(await field("body").inputValue(),"kuiper");
    // The full logarithmic gesture crosses the empty interval without
    // releasing the wheel at Kuiper or snapping to a preset cloud view.
    for (let i=0;i<4;i++) await tap(field("less"));
    await page.waitForFunction(()=>document.querySelector('[data-f=body]').value==="oort");
    await page.waitForFunction(()=>document.querySelector('[data-f=outer-route]').textContent.includes("Kuiper"));
    await field("comet-route").waitFor();
    await field("map").click({position:{x:box.width/2,y:box.height/2}});
    assert.equal(await field("body").inputValue(),"all");
    assert.deepEqual(errors,[]);
    console.log(mobile?"Tactile":"Bureau", "Oort, trois comètes, retour et dézoom OK");
    await page.close();
  }
} finally {
  await browser.close();
  server.close();
}
