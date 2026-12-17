import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { transNeptunians } from "../public/kuiper/catalogue.js";
import { serve } from "./server.mjs";

const server = await serve();
const browser = await chromium.launch({ channel: "chromium" });
try {
  const dir = "test-results/kuiper";
  await mkdir(dir, { recursive:true });
  const page = await browser.newPage({ viewport:{width:1280, height:850}, reducedMotion:"reduce" });
  page.setDefaultTimeout(7500);
  const errors = [], requests = [];
  page.on("pageerror", e=>errors.push(e.message));
  page.on("console", m=>{ if (["warning","error"].includes(m.type())) errors.push(m.text()); });
  page.on("response", r=>{
    if (!r.ok()) errors.push(r.url());
    if (r.url().includes("/assets/kuiper/")) requests.push(r.url());
  });
  const field = key=>page.locator('[data-f="'+key+'"]');
  const choose = id=>field("body").selectOption(String(id));
  const shot = async name=>{
    await page.waitForTimeout(250);
    await page.screenshot({path:dir+"/"+name+".png"});
  };
  await page.addInitScript(()=>{
    Date.now=()=>Date.parse("2026-12-15T19:00Z");
    const fill=CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText=function(text,x,y,...rest){
      if(this.canvas.dataset.f==="hud" && text==="Charon") window.charon={x,y};
      if(this.canvas.dataset.f==="map") {
        if(text==="Pluton") window.pluto={x:x+10,y};
        if(text==="Ceinture de Kuiper") window.kuiper={x:x+10,y};
        if(text==="Ceinture d’astéroïdes") window.mainBelt={x:x+10,y};
      }
      return fill.call(this,text,x,y,...rest);
    };
  });
  await page.goto("http://127.0.0.1:"+server.address().port);
  await field("boot").waitFor({state:"hidden"});
  await field("speed").selectOption("0");
  await page.waitForFunction(()=>window.kuiper && window.mainBelt);
  assert.ok(!requests.some(r=>r.endsWith("vectors.bin")));
  await shot("general");
  const clickName = async key=>field("map").click({position:await page.evaluate(k=>window[k],key)});
  await clickName("mainBelt");
  assert.equal(await field("body").inputValue(),"belt");
  await choose("all");
  await page.waitForTimeout(100);
  await clickName("kuiper");
  assert.equal(await field("body").inputValue(),"kuiper");
  await page.waitForFunction(()=>!!window.pluto);
  await shot("atlas");
  await clickName("pluto");
  await page.waitForFunction(async()=> (await import("/astronomy.js")).activeBodies.some(b=>b.id===901));
  await page.waitForTimeout(1000);
  await shot("pair");
  const box=await field("map").boundingBox();
  await field("map").click({position:{x:box.width/2,y:box.height/2}});
  for (const b of transNeptunians) {
    if (b.id!==999) await choose(b.id);
    await page.waitForSelector('[data-f=space][data-body="'+b.id+'"]');
    await shot(b.id);
    assert.match(await field("source").textContent(), b.id===999 ? /New Horizons/ : /Surface simulée/);
    assert.equal(await field("notice").textContent(),"");
    assert.equal(await field("space").evaluate(el=>el.getContext("webgl2").getError()),0);
    if (b.id===999) {
      await field("settings").click();
      await page.getByRole("button",{name:"Sputnik Planitia"}).click();
      await shot("sputnik");
      await field("settings").click();
      await page.locator('[name=mode]').selectOption("science");
      await page.locator('[name=fillLight]').check();
      await page.keyboard.press("Escape");
      await shot("science");
      assert.match(await field("source").textContent(),/Hachures/);
      await field("settings").click();
      await page.locator('[name=mode]').selectOption("immersive");
      await page.locator('[name=fillLight]').uncheck();
      await page.getByRole("button",{name:"Voir Charon"}).click();
      await shot("pluto-charon");
      await clickName("charon");
      await page.waitForSelector('[data-f=space][data-body="901"]');
      await field("settings").click();
      await page.getByRole("button",{name:"Voir Pluton"}).click();
      await shot("charon-pluto");
    }
  }
  await field("home").click();
  assert.equal(await field("body").inputValue(),"kuiper");
  await page.setViewportSize({width:390,height:844});
  await shot("mobile");
  await field("flat").click();
  await shot("flat");
  await field("flat").click();
  await choose("all");
  await page.evaluate(()=>{window.kuiper=window.mainBelt=null});
  await field("speed").selectOption("1");
  await page.waitForFunction(()=>window.kuiper && window.mainBelt);
  await shot("mobile-general");
  await field("less").click();
  await page.waitForFunction(async()=> (await import("/astronomy.js")).activeBodies.some(b=>b.tno));
  await shot("wide");
  // Cross the belt off centre, then continue out to Oort in the same gesture.
  await page.evaluate(()=>{
    const rect=CanvasRenderingContext2D.prototype.fillRect;
    CanvasRenderingContext2D.prototype.fillRect=function(...args){
      if (this.fillStyle==="#9dcfe7") window.points++;
      return rect.apply(this,args);
    };
  });
  for (const id of ["inner","belt",399,901]) {
    await choose(id);
    if(id===901) await page.waitForSelector('[data-f=space][data-body="901"]');
    await page.mouse.move(308,350);
    await page.evaluate(()=>{window.kuiper=null;window.points=0});
    for (let i=0;i<24;i++) {
      await page.mouse.wheel(0,320);
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      if (await page.evaluate(()=>window.kuiper && window.points>1000)) break;
    }
    await field("speed").selectOption("3600");
    await page.waitForFunction(async()=>{
      const {activeBodies}=await import("/astronomy.js");
      return window.kuiper && window.points>1000 && activeBodies.filter(b=>b.tno).length===6;
    });
    await field("speed").selectOption("0");
    await shot("out-"+id);
    for (let i=0;i<6;i++) await page.mouse.wheel(0,320);
    await page.waitForFunction(()=>document.querySelector('[data-f=body]').value==="oort");
  }
  assert.equal(requests.length,2);
  assert.deepEqual(errors,[]);
  console.log("Deux ceintures cliquables, Pluton–Charon, cinq autres gros plans, mode scientifique, retour et dézoom OK");
} finally {
  await browser.close();
  server.close();
}
