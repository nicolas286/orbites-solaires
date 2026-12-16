import { chromium } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { serve } from "./server.mjs";
import { asteroids } from "../public/asteroids/catalogue.js";
import { beltScale } from "../public/asteroids/distribution.js";
import { AU } from "../public/vectors.js";
import { byId, readOrbits, solve } from "../public/astronomy.js";
import { readAsset } from "./orbits.mjs";

const dir = "test-results/asteroids";
await mkdir(dir, { recursive: true });
const browser = await chromium.launch({ channel: "chromium" });
const server = await serve();
const url = "http://127.0.0.1:" + server.address().port;
const page = await browser.newPage({ viewport: { width: 1240, height: 850 }, reducedMotion: "reduce" });
page.setDefaultTimeout(7500);
const errors = [], urls = [];
const track = msg => { errors.push(msg); console.log(msg.slice(0,600)); };
page.on("pageerror", e => track(e.stack));
page.on("console", msg => { if (msg.type() === "error") track(msg.text()); });
page.on("response", r => {
  if (r.url().startsWith("data:")) return;
  if (!r.ok() || !r.url().startsWith(url+"/")) track(r.url());
  urls.push(r.url());
});
await page.addInitScript(() => {
  Date.now = () => Date.parse("2026-03-20T13:00:00Z");
  window.stats = { points: 0, instances: 0, frames: [] };
  const proto = WebGL2RenderingContext.prototype;
  for (const key of ["drawArrays", "drawElementsInstanced", "drawArraysInstanced"]) {
    const fn = proto[key];
    proto[key] = function(...args) {
      const time = document.timeline.currentTime;
      if (stats.frames.at(-1) !== time) stats.frames.push(time);
      if (key.endsWith("Instanced")) stats.instances += args.at(-1);
      else if (args[0] === this.POINTS && [26000,100000].includes(args[2])) stats.points = Math.max(stats.points,args[2]);
      return fn.apply(this,args);
    };
  }
  const fill = CanvasRenderingContext2D.prototype.fillText;
  const marker = CanvasRenderingContext2D.prototype.fill;
  CanvasRenderingContext2D.prototype.fill = function(...args) {
    if(this.fillStyle==="#f8ce94") window.yellow=true;
    return marker.apply(this,args);
  };
  CanvasRenderingContext2D.prototype.fillText = function(...args) {
    if (args[0] === "Cérès") window.ceres = [args[1]+10,args[2]];
    return fill.apply(this,args);
  };
});
const el = k => page.locator('[data-f="'+k+'"]');
const choose = id => el("body").selectOption(String(id));
async function shot(name) {
  await page.waitForTimeout(240);
  await page.screenshot({path:dir+"/"+name+".png"});
}
const body = id => page.waitForSelector('[data-f="space"][data-body="'+id+'"]');
const performanceSamples = [];
async function sample(scene) {
  await page.waitForTimeout(600);
  await page.evaluate(()=>stats.frames=[]);
  await page.waitForTimeout(2500);
  const times = await page.evaluate(()=>stats.frames);
  assert.ok(times.length>10);
  const gaps = times.slice(1).map((t,i)=>t-times[i]).sort((a,b)=>a-b);
  const measure = { scene, fps: Math.round(gaps.length*1000/(times.at(-1)-times[0])),
    p95: gaps[Math.floor(gaps.length*.95)], max: gaps.at(-1) };
  performanceSamples.push(measure);
  console.log(measure);
}
try {
  await page.goto(url);
  await el("boot").waitFor({state:"hidden"});
  await el("speed").selectOption("0");
  assert.ok(!urls.some(u=>u.endsWith("/belt.bin") || u.endsWith(".mesh")));
  await shot("all");
  await choose("belt");
  await page.waitForFunction(()=>stats.points >= 26000);
  await shot("belt");
  assert.ok(!urls.some(u=>u.endsWith("/vectors.bin")));
  assert.equal(await page.evaluate(()=>window.ceres),undefined);
  assert.equal(await page.evaluate(()=>window.yellow),undefined);
  // Centred zoom must stay on the inner planets, even past the fly-through threshold.
  for (let i=0; i<3; i++) await el("more").click();
  await shot("inner-zoom");
  assert.equal(await el("travel").textContent(),"Traverser");
  assert.equal(await page.evaluate(()=>stats.instances),0);
  const map = await el("map").boundingBox();
  const wheelAt = async (au, count) => {
    const scale = AU * beltScale(map.width, map.height);
    await page.mouse.move(map.x + map.width/2 + au*scale, map.y + map.height/2);
    for (let n=0; n<count; n++) {
      await page.mouse.wheel(0,-300);
      await page.waitForTimeout(100);
    }
  };
  await choose("inner");
  await choose("belt");
  await page.waitForTimeout(150);
  await wheelAt(1.05,3);
  assert.equal(await el("travel").textContent(),"Traverser");
  assert.equal(await page.evaluate(()=>stats.instances),0);
  await choose("inner");
  await choose("belt");
  await page.waitForTimeout(150);
  await wheelAt(-2.78,2);
  assert.equal(await el("travel").textContent(),"Traverser");
  await wheelAt(-2.78,1);
  await page.waitForFunction(()=>stats.instances > 0);
  assert.equal(await el("travel").textContent(),"Vue globale");
  await el("travel").click();
  await page.evaluate(()=>stats.instances=0);
  await choose("inner");
  await choose("belt");
  await page.waitForTimeout(150);
  await el("resonances").click();
  await shot("resonances");
  await el("resonances").click();
  // Find Ceres independently of the browser so that we can centre the zoom
  // without preloading the named bodies or relying on a stale label.
  await readOrbits(10,readAsset);
  await readOrbits("belt",readAsset);
  solve(Date.parse("2026-03-20T13:00:00Z"));
  const [a,b,c]=byId[2000001].xyz;
  const face=Math.max(.47,Math.min(.8,(map.height-88)/map.width*.92));
  const scale=beltScale(map.width,map.height);
  const dx=(a*Math.cos(.52)-b*Math.sin(.52))*scale;
  const dy=-(face*(a*Math.sin(.52)+b*Math.cos(.52))+c*Math.sqrt(1-face*face))*scale;
  await page.evaluate(()=>window.ceres=undefined);
  await page.mouse.move(map.x+map.width/2+dx,map.y+map.height/2+dy);
  // One wheel step over the band is enough. A full-system view stays clear.
  await page.mouse.wheel(0,-300);
  await page.waitForFunction(()=>!!window.ceres);
  await shot("named");
  assert.ok(await page.evaluate(()=>window.yellow));
  await page.evaluate(()=>{window.ceres=undefined;window.yellow=false});
  await page.mouse.wheel(0,300);
  await page.waitForTimeout(180);
  await page.evaluate(()=>{window.ceres=undefined;window.yellow=false});
  await el("speed").selectOption("3600");
  await page.waitForTimeout(150);
  assert.equal(await page.evaluate(()=>!!window.ceres || window.yellow),false);
  await el("speed").selectOption("0");
  await page.mouse.wheel(0,-300);
  await page.waitForFunction(()=>!!window.ceres);
  assert.equal(urls.filter(u=>u.endsWith("/vectors.bin")).length,1);
  const [x,y] = await page.evaluate(()=>window.ceres);
  await el("map").click({position:{x,y}});
  await body(2000001);
  await el("home").click();
  assert.equal(await el("body").inputValue(),"belt");
  await el("travel").click();
  await page.waitForFunction(()=>stats.instances > 0);
  await shot("travel");
  await page.mouse.move(670,400);
  await page.mouse.down();
  await page.mouse.move(880,380,{steps:5});
  await page.mouse.up();
  await shot("rotate");
  await el("science").click();
  await el("travel").waitFor({state:"hidden"});
  const count = await page.evaluate(()=>stats.instances);
  for(let n=0;n<3;n++) await el("more").click();
  await page.waitForTimeout(160);
  assert.equal(await page.evaluate(()=>stats.instances),count);
  await el("science").click();
  await choose("all");
  for (const b of asteroids) {
    await choose(b.id);
    await body(b.id);
    await shot(String(b.number));
    const text = await el("source").textContent();
    console.log(b.name, text);
    if (![1,4,324].includes(b.number)) assert.match(text,/DAMIT/);
    assert.equal(await el("space").evaluate(el=>el.getContext("webgl2").getError()),0);
  }
  await page.setViewportSize({width:390,height:844});
  await choose("belt");
  await shot("mobile");
  await el("travel").click();
  await shot("mobile-travel");
  await el("actual").click();
  await el("travel").waitFor({state:"hidden"});
  await shot("mobile-literal");
  assert.deepEqual(errors,[]);
  console.log(await page.evaluate(()=>[stats.points,stats.instances]));
  await el("actual").click();
  await page.setViewportSize({width:1366,height:850});
  await page.emulateMedia({reducedMotion:"no-preference"});
  await page.reload();
  await el("boot").waitFor({state:"hidden"});
  await choose("belt");
  await el("travel").waitFor();
  await el("speed").selectOption("86400");
  await sample("Ceinture 1 j/s");
  await el("speed").selectOption("0");
  await el("travel").click();
  await sample("Traversée");
  await el("travel").click();
  await page.waitForTimeout(950);
  await choose(2000001);
  await body(2000001);
  await page.waitForTimeout(1600);
  await el("home").click();
  await page.waitForTimeout(1800);
  await shot("return");
  await el("travel").waitFor();
  assert.deepEqual(errors,[]);
  await writeFile(dir+"/performance.json", JSON.stringify(performanceSamples,null,2));
  // Missing optional catalogues must not prevent the original atlas from starting.
  await page.route("**/assets/asteroids/*.bin", route =>
    route.request().url().endsWith("/overview.bin") ? route.continue() :
      route.fulfill({ status: 200, body: "bad!" }));
  await page.reload();
  await el("boot").waitFor({state:"hidden"});
  await choose("belt");
  await page.waitForTimeout(1000);
  await el("travel").waitFor({state:"hidden"});
  // The disabled state is inherited from the optgroup.
  await choose(2000001);
  await page.waitForSelector('option[value="2000001"]:disabled',{state:"attached"});
  assert.ok(await page.locator('option[value="2000001"]').evaluate(e => e.matches(":disabled")));
  await el("earth").click();
  await body(399);
  assert.deepEqual(errors,[]);
} finally {
  await browser.close();
  server.close();
}
