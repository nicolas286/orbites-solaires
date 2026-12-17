import {chromium} from "playwright";
import {serve} from "./server.mjs";
import {mkdir} from "node:fs/promises";
import assert from "node:assert/strict";

const live=process.argv.includes("--live");
const server=await serve(0,live);
const browser=await chromium.launch({channel:"chromium"});
const folder="test-results/global";
await mkdir(folder,{recursive:true});
try{
  const page=await browser.newPage({viewport:{width:1180,height:840},reducedMotion:"reduce"});
  const errors=[],loads=[];
  page.on("pageerror",e=>errors.push(e.message));
  page.on("console",m=>{if(["error","warning"].includes(m.type())) errors.push(m.text());});
  page.on("response",r=>{
    const path=new URL(r.url()).pathname;
    if(path.startsWith("/terrain/")) loads.push([path,r.status()]);
  });
  const field=key=>page.locator("[data-f="+key+"]");
  await page.addInitScript(()=>{Date.now=()=>Date.parse("2026-12-16T04:00Z");});
  await page.goto("http://127.0.0.1:"+server.address().port);
  await field("boot").waitFor({state:"hidden"});
  await field("speed").selectOption("0");
  const box=await field("map").boundingBox(),x=box.x+box.width/2,y=box.y+box.height/2;
  for(const [id,site,name] of [["499","Olympus Mons","olympus"],["301","Face visible","moon"],["301","Face cachée","far"]]){
    if(await field("body").inputValue()!==id){
      await field("body").selectOption(id);
      await page.waitForTimeout(700);
      await page.mouse.click(x,y);
    }
    await field("settings").click();
    await page.locator("[name=fillLight]").check();
    loads.length=0;
    await page.getByRole("button",{name:site,exact:true}).click();
    await page.waitForTimeout(500);
    await page.mouse.move(x,y);
    for(let i=0;i<5;i++){
      await page.mouse.wheel(0,-295);
      await page.waitForTimeout(95);
    }
    if(live && !loads.some(([p,status])=>status===200 && p.includes("/"+id+"/1/"))){
      await page.waitForResponse(r=>r.status()===200 && r.url().includes("/"+id+"/1/"),{timeout:100000});
      await page.waitForTimeout(14000);
    }
    await page.waitForLoadState("networkidle",{timeout:90000});
    await page.waitForTimeout(800);
    await page.screenshot({path:folder+"/"+name+".png"});
    const source=await field("source").textContent();
    const firstRequest=await page.evaluate(id=>performance.getEntriesByType("resource")
      .find(entry=>entry.name.includes("/terrain/photos/") && entry.name.includes("/"+id+"/"))?.name,id);
    if(firstRequest) assert.ok(firstRequest.includes("/"+id+"/0/"),"Aperçu demandé en premier");
    const images=loads.filter(([path,status])=>path.includes("/photos/") && status===200);
    console.log(name,source,images.map(([path])=>path.split("/photos/")[1]),"missing",loads.filter(([,status])=>status===204).length);
    assert.deepEqual(errors,[]);
    assert.equal(await field("space").getAttribute("data-body"),id);
    assert.equal(await field("space").evaluate(el=>el.getContext("webgl2").getError()),0);
    if(live || process.argv.includes("--warm")){
      assert.ok(images.some(([path])=>path.includes("/"+id+"/0/")),"Couverture par les aperçus");
      assert.ok(images.some(([path])=>path.includes("/"+id+"/1/")));
      assert.match(source,id==="301"?/WAC HD/:/MOLA \+ CTX/);
    }
    if(id==="499"){
      assert.ok(loads.some(([path])=>path.endsWith("hrsc/olympus.bin")));
      assert.ok(!loads.some(([path])=>path.includes("melas-orbit")));
      await field("orbit").click();
    }
  }
}finally{
  await browser.close();
  server.close();
}
