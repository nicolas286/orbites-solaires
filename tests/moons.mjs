import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { additions } from "../public/moons/catalogue.js";
import { serve } from "./server.mjs";

const server=await serve();
const browser=await chromium.launch({channel:"chromium"});
const page=await browser.newPage({viewport:{width:1280,height:840},reducedMotion:"reduce"});
page.setDefaultTimeout(7500);
const requests=[], errors=[];
page.on("pageerror",e=>{errors.push(e.message);console.error(e.message)});
page.on("console",m=>{if(m.type()==="error") errors.push(m.text())});
page.on("response",r=>{if(!r.ok()) errors.push(r.url())});
page.on("request",r=>{
  const path=new URL(r.url()).pathname;
  if(/^\/assets\/(orbits|atlas)\/|vectors.bin|ephemerides.js|textures.js|reperes.webp/.test(path))
    requests.push(path);
});
const el=k=>page.locator('[data-f="'+k+'"]');
const choose=id=>el("body").selectOption(String(id));
const visible=id=>page.waitForSelector('[data-f="space"][data-body="'+id+'"]');
const shot=async n=>{
  await page.waitForTimeout(230);
  await page.screenshot({path:"test-results/moons/"+n+".png"});
};
await mkdir("test-results/moons",{recursive:true});
await page.addInitScript(()=>{ Date.now=()=>Date.parse("2026-03-20T13:00Z"); });
try {
  await page.goto("http://127.0.0.1:"+server.address().port);
  await el("boot").waitFor({state:"hidden"});
  await el("speed").selectOption("0");
  for (const id of ["inner","belt","all"]) {
    await choose(id);
    await page.waitForTimeout(180);
  }
  assert.deepEqual(requests.sort(),["/assets/atlas/10.json","/assets/orbits/10.bin"]);
  await choose(618);
  await visible(618);
  assert.deepEqual(requests.slice(2).sort(),["/assets/atlas/699.json","/assets/orbits/699.bin"]);
  for(const id of [599,699,799,899]){
    await choose(id);
    await page.waitForFunction(async id=>(await import("/astronomy.js")).byId[id].sats.every(b=>b.orbit),id);
    await shot("system-"+id);
    for(const b of additions.filter(b=>b.parent===id)){
      await choose(b.id);
      await visible(b.id);
      await shot(b.id);
      assert.match(await el("source").textContent(),/Surface simulée/);
      if ([515,618,706,803,808].includes(b.id)) {
        await el("settings").click();
        await page.getByRole("button",{name:"Voir "+({599:"Jupiter",699:"Saturne",799:"Uranus",899:"Neptune"})[id]}).click();
        await shot(b.id+"-parent");
      }
      assert.equal(await el("space").evaluate(el=>el.getContext("webgl2").getError()),0);
      assert.deepEqual(errors,[]);
    }
  }
  assert.equal(new Set(requests).size,requests.length);
  assert.equal(requests.length,10);
  await page.setViewportSize({width:390,height:844});
  await choose(699);
  await shot("mobile-system");
  await choose(610);
  await visible(610);
  await shot("mobile-janus");
  await el("home").click();
  assert.equal(await el("body").inputValue(),"699");
  await choose("all");
  await page.waitForFunction(async ()=>(await import("/astronomy.js")).activeBodies.length===9);
  // A late response must never redirect the camera after another selection.
  await page.route("**/orbits/499.bin",async route=>{
    await new Promise(resolve=>setTimeout(resolve,300));
    await route.continue();
  });
  const delayed=page.waitForRequest("**/orbits/499.bin");
  await choose(401);
  await delayed;
  await choose(808);
  await visible(808);
  await page.waitForTimeout(500);
  assert.equal(await el("body").inputValue(),"808");
  assert.deepEqual(errors,[]);
  console.log("22 lunes, 4 systèmes, 5 cadrages avec planète, mobile, chargement différé et interruption OK");
} finally {
  await browser.close();
  server.close();
}
