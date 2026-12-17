// Same pose, clock and source coverage on both sides. The previous WebP
// cache is intentionally kept outside Git. Run --live to populate v3.
import {chromium} from "playwright";
import {mkdir,readFile} from "node:fs/promises";
import assert from "node:assert/strict";
import {serve} from "./server.mjs";
import sharp from "sharp";

const live=process.argv.includes("--live");
const server=await serve(0,live);
const browser=await chromium.launch({channel:"chromium"});
const folder="test-results/seams";
const sites=[["Cratères",-12.21,28.48],["Calotte",-62,79.7],["Caldeira",-133.8,18.65]];
const coverage=new Map();
await mkdir(folder,{recursive:true});
try{
  for(const mode of ["avant","apres"]){
    const page=await browser.newPage({viewport:{width:1120,height:840},reducedMotion:"reduce"});
    const errors=[];
    page.on("pageerror",e=>errors.push(e.message));
    page.on("console",m=>{if(["error","warning"].includes(m.type())) errors.push(m.text());});
    let requests=0,active=0;
    const received=new Set();
    await page.route("**/terrain/photos/*/499/**",async route=>{
      const path=new URL(route.request().url()).pathname.split("/499/")[1];
      requests++;
      active++;
      try{
        const previous=await readFile(".work/photos/v2/499/"+path).catch(()=>null);
        if(!previous) return await route.fulfill({status:204});
        if(mode==="avant"){
          received.add(path);
          return await route.fulfill({body:previous,contentType:"image/webp"});
        }
        const response=await route.fetch({timeout:90000});
        if(response.status()===200) received.add(path);
        await route.fulfill({response});
      }finally{active--;}
    });
    const field=key=>page.locator("[data-f="+key+"]");
    await page.addInitScript(()=>{Date.now=()=>Date.parse("2026-12-16T19:00Z");});
    await page.goto("http://127.0.0.1:"+server.address().port);
    await field("boot").waitFor({state:"hidden"});
    await field("speed").selectOption("0");
    await page.evaluate(async sites=>{
      const {config}=await import("/system/profiles.js");
      config({id:499}).sites.push(...sites.map(s=>[...s,{path:"ctx"}]));
    },sites);
    await field("body").selectOption("499");
    await page.waitForTimeout(700);
    await page.mouse.click(560,440);
    for(const [name] of sites){
      const start=performance.now();
      requests=0;
      received.clear();
      await field("settings").click();
      await page.locator("[name=fillLight]").check();
      await page.getByRole("button",{name,exact:true}).click();
      await field("orbit").waitFor();
      let count;
      do{
        count=requests;
        await page.waitForTimeout(800);
        assert.ok(performance.now()-start<100000);
      }while(active || count!==requests);
      console.log(mode,name,received.size,requests,Math.round(performance.now()-start));
      assert.ok([...received].some(path=>path.startsWith("1/")),"Photo fine requise");
      if(mode==="avant") coverage.set(name,new Set(received));
      else assert.deepEqual(received,coverage.get(name));
      assert.equal(await field("space").evaluate(el=>el.getContext("webgl2").getError()),0);
      assert.deepEqual(errors,[]);
      const file=folder+"/"+name+"-"+mode+".png";
      await page.screenshot({path:file});
      if(mode==="apres"){
        const parts=await Promise.all(["avant","apres"].map(async(label,i)=>({
          input:await sharp(folder+"/"+name+"-"+label+".png").extract({top:160,left:80,width:960,height:540}).png().toBuffer(),
          left:i*965,top:0,
        })));
        await sharp({create:{width:1925,height:540,channels:3,background:"#0b131f"}})
          .composite(parts).png().toFile(folder+"/"+name+".png");
      }
    }
    await page.close();
  }
}finally{
  await browser.close();
  server.close();
}
