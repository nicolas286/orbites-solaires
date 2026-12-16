import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
import { namedStars } from "../public/sky/names.js";
import { serve } from "./server.mjs";

const server = await serve();
const browser = await chromium.launch({ channel: "chromium" });
const page = await browser.newPage({viewport:{width:1366,height:850},reducedMotion:"reduce"});
page.setDefaultTimeout(7500);
const errors = [];
page.on("pageerror", e=>{console.log(e.message);errors.push(e.message)});
page.on("console", m=>{if(m.type()==="error"){console.log(m.text().slice(0,600));errors.push(m.text())}});
page.on("response", r=>{if(r.status()>=400)errors.push(r.url())});
const dir="test-results/sky";
await mkdir(dir,{recursive:true});
const el=k=>page.locator('[data-f="'+k+'"]');
const shot=async n=>{
  await page.waitForTimeout(380);
  await page.screenshot({path:dir+"/"+n+".png"});
  const names=await page.evaluate(()=>window.labels);
  console.log(n,Object.keys(names).join(" "));
  return names;
};
await page.addInitScript(names=>{
  Date.now=()=>Date.parse("2026-03-20T13:00Z");
  window.labels={};
  const ctx=CanvasRenderingContext2D.prototype, fill=ctx.fillText, clear=ctx.clearRect;
  ctx.clearRect=function(...args){
    if(this.canvas.dataset.f==="hud") window.labels={};
    return clear.apply(this,args);
  };
  ctx.fillText=function(name,x,y,...args){
    if(this.canvas.dataset.f==="hud" && names.includes(name)) window.labels[name]=[x,y];
    return fill.call(this,name,x,y,...args);
  };
},namedStars.map(s=>s[1]));
try{
  await page.goto("http://127.0.0.1:"+server.address().port);
  await el("boot").waitFor({state:"hidden"});
  await el("speed").selectOption("0");
  assert.deepEqual(await shot("initial"),{});
  await el("stars").click();
  const labels=await shot("atlas");
  assert.ok(Object.keys(labels).length>0);
  await el("names").click();
  assert.equal(await el("stars").isDisabled(), true);
  assert.deepEqual(await shot("no-names"),{});
  await page.reload();
  await el("boot").waitFor({state:"hidden"});
  await el("speed").selectOption("0");
  assert.equal(await el("names").getAttribute("aria-pressed"),"false");
  await el("names").click();
  assert.equal(await el("stars").getAttribute("aria-pressed"),"true");
  assert.deepEqual(await shot("restored"),labels);
  await el("more").click();
  assert.deepEqual(await shot("zoom"),labels);
  await el("earth").click();
  await page.waitForSelector('[data-f=space][data-body="399"]');
  const earth=await shot("earth");
  await page.mouse.move(650,370);
  await page.mouse.down();
  await page.mouse.move(740,370,{steps:10});
  await page.mouse.up();
  const rotated=await shot("rotated");
  assert.ok(!earth.Spica && rotated.Spica, "Spica doit sortir de derrière la Terre");
  await page.mouse.down();
  await page.mouse.move(777,370,{steps:4});
  await page.mouse.up();
  const moved=await shot("moved");
  assert.ok(moved["Antarès"][0]<rotated["Antarès"][0]-50);
  assert.equal(await el("space").evaluate(el=>el.getContext("webgl2").getError()),0);
  await el("body").selectOption("belt");
  await shot("belt");
  await el("travel").click();
  await shot("flight");
  await el("body").selectOption("all");
  await page.reload();
  await el("boot").waitFor({state:"hidden"});
  assert.equal(await el("stars").getAttribute("aria-pressed"),"true");
  for (const width of [931,851,681,441,391,390,380,360,320]) {
    await page.setViewportSize({width,height:844});
    await el("earth").click();
    await page.waitForSelector('[data-f=space][data-body="399"]');
    await shot("mobile-"+width);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth &&
      document.querySelector("header .tools").getBoundingClientRect().right<=innerWidth), String(width));
  }
  await el("stars").click();
  assert.deepEqual(await shot("off"),{});
  assert.deepEqual(errors,[]);
} finally {
  await browser.close();
  server.close();
}
