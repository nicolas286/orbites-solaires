import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
import sharp from "sharp";
import { serve } from "./server.mjs";

const server = await serve();
const browser = await chromium.launch({channel:"chromium"});
const folder="test-results/ctx/";
await mkdir(folder,{recursive:true});
try {
  for(const mobile of [false,true]){
    const viewport=mobile?{width:390,height:844}:{width:1180,height:840};
    const page=await browser.newPage({viewport,hasTouch:mobile,isMobile:mobile,reducedMotion:"reduce"});
    const errors=[],requests=[];
    page.setDefaultTimeout(9000);
    page.on("pageerror",err=>errors.push(err.message));
    page.on("console",m=>{if(["error","warning"].includes(m.type())) errors.push(m.text());});
    page.on("response",r=>{
      if(r.url().includes("/terrain/ctx/")) requests.push(r.url().split("/terrain/ctx/")[1]);
    });
    await page.addInitScript(()=>{Date.now=()=>Date.parse("2026-12-16T04:00Z");});
    const field=key=>page.locator("[data-f="+key+"]");
    const snap=async name=>{
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(380);
      assert.equal(await field("space").getAttribute("data-body"),"499");
      assert.equal(await field("space").evaluate(el=>el.getContext("webgl2").getError()),0);
      assert.deepEqual(errors,[]);
      const file=folder+(mobile?"mobile-":"")+name+".png";
      await page.screenshot({path:file});
      const {width,height}=viewport;
      const n=mobile?310:500;
      return sharp(file).extract({left:(width-n)/2,top:(height-n)/2,width:n,height:n}).png().toBuffer();
    };
    const settings=()=>field("settings").click();
    const site=async name=>{
      await settings();
      await page.getByRole("button",{name,exact:true}).click();
    };
    const toggle=async checked=>{
      await settings();
      await page.locator("[name=ctx]").setChecked(checked);
      await page.keyboard.press("Escape");
    };
    await page.goto("http://127.0.0.1:"+server.address().port);
    await field("boot").waitFor({state:"hidden"});
    await field("speed").selectOption("0");
    await field("body").selectOption("499");
    await page.waitForTimeout(650);
    const box=await field("map").boundingBox();
    const x=box.x+box.width/2, y=box.y+box.height/2;
    await page.mouse.click(x,y);
    await field("surface-atlas").waitFor();
    assert.equal(requests.length,0);
    await toggle(false);
    await site("Cratère · CTX");
    await field("orbit").waitFor();
    const before=await snap("avant");
    assert.equal(requests.length,0);
    await toggle(true);
    await page.getByText(/MOLA \+ CTX/).waitFor();
    const after=await snap("apres");
    const bytes=await page.evaluate(()=>performance.getEntriesByType("resource")
      .filter(r=>r.name.includes("/terrain/ctx/")).reduce((s,r)=>s+r.encodedBodySize,0));
    console.log(mobile?"mobile":"desktop",bytes,"bytes",requests);
    assert.ok(requests.includes((mobile?"eco/":"")+"overview.webp"));
    assert.ok(requests.every(path=>path.startsWith("eco/")===mobile));
    assert.ok(requests.length>1 && requests.length<=(mobile?9:13));
    const n=mobile?310:500;
    await sharp({create:{width:2*n+4,height:n,channels:3,background:"#0b131f"}})
      .composite([{input:before,top:0,left:0},{input:after,top:0,left:n+4}])
      .png().toFile(folder+(mobile?"mobile-":"")+"comparaison.png");
    const metrics=async input=>{
      const data=await sharp(input).greyscale().raw().toBuffer();
      let mean=0,gradient=0;
      for(let j=0;j<data.length;j++) {
        mean+=data[j];
        if(j%n) gradient+=Math.abs(data[j]-data[j-1]);
      }
      return {mean:mean/data.length,gradient:gradient/data.length};
    };
    const a=await metrics(before),b=await metrics(after);
    console.log(a,b);
    assert.ok(b.gradient>a.gradient*1.3);
    assert.ok(Math.abs(a.mean-b.mean)<10);
    await field("less").click();
    await snap("orbite");
    const fetched=requests.length;
    await field("more").click();
    await snap("retour");
    assert.equal(requests.length,fetched,"les tuiles proches restent en cache");
    await site("Valles Marineris");
    await page.mouse.move(x,y);
    for(let i=0;i<3;i++) await page.mouse.wheel(0,-295);
    await snap("canyon");
    // Simulate an empty global store even when the local server is warm.
    await page.route("**/terrain/photos/v*/**",route=>route.fulfill({status:204}));
    await site("Olympus Mons");
    await page.mouse.move(x,y);
    for(let i=0;i<3;i++) await page.mouse.wheel(0,-295);
    await snap("hors-zone");
    assert.doesNotMatch(await field("source").textContent(),/CTX/);
    // Drop a high-resolution tile. The regional overview must remain usable.
    await toggle(false);
    await toggle(true);
    let broken=false;
    const corrupt=route=>{broken=true;return route.fulfill({body:"bad"});};
    await page.route("**/terrain/ctx/**/4-4.webp",corrupt);
    await page.route("**/terrain/ctx/4-4.webp",corrupt);
    await site("Cratère · CTX");
    const fallback=await snap("repli");
    assert.ok(broken,"Tuile de test corrompue");
    assert.match(await field("source").textContent(),/MOLA \+ CTX/);
    assert.ok((await metrics(fallback)).gradient>a.gradient);
    await page.close();
  }
} finally {
  await browser.close();
  server.close();
}
