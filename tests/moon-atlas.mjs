import {chromium} from "playwright";
import {mkdir} from "node:fs/promises";
import assert from "node:assert/strict";
import {serve} from "./server.mjs";

const server=await serve();
const browser=await chromium.launch({channel:"chromium"});
const folder="test-results/moon-atlas";
await mkdir(folder,{recursive:true});
try{
  for(const mobile of [false,true]){
    const viewport=mobile?{width:390,height:844}:{width:1280,height:940};
    const page=await browser.newPage({viewport,isMobile:mobile,hasTouch:mobile,reducedMotion:mobile?"reduce":"no-preference"});
    page.setDefaultTimeout(10000);
    const errors=[],loads=[];
    page.on("pageerror",err=>{errors.push(err.message);console.log(err.stack.slice(0,350));});
    page.on("console",m=>{if(["error","warning"].includes(m.type())) errors.push(m.text());});
    page.on("response",r=>{
      const path=new URL(r.url()).pathname;
      if(path.startsWith("/terrain/")) loads.push([path,r.status()]);
    });
    await page.addInitScript(()=>{
      Date.now=()=>Date.parse("2026-12-16T04:00:00Z");
      const proto=CanvasRenderingContext2D.prototype;
      const stroke=proto.strokeText,clear=proto.clearRect,fill=proto.fillText;
      window.labels=[];
      proto.clearRect=function(...args){
        if(this.canvas.dataset.f==="hud" && args[3]>50) window.labels=[];
        return clear.apply(this,args);
      };
      proto.strokeText=function(...args){
        if(this.canvas.dataset.f==="hud") window.labels.push(args.slice(0,3));
        return stroke.apply(this,args);
      };
      proto.fillText=function(text,...args){
        if(this.canvas.dataset.f==="hud" && text.includes("km du sol")) window.alt=text;
        return fill.call(this,text,...args);
      };
    });
    const field=k=>page.locator("[data-f="+k+"]");
    const button=field("surface-atlas");
    const shot=async label=>{
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(650);
      const positions=await page.evaluate(()=>window.labels);
      console.log(mobile,label,positions.map(p=>p[0]).join(", "));
      await page.screenshot({path:folder+"/"+(mobile?"mobile-":"")+label+".png"});
      assert.deepEqual(errors,[]);
      assert.equal(await field("space").evaluate(el=>el.getContext("webgl2").getError()),0);
      assert.equal(await field("space").getAttribute("data-body"),"301");
      return positions;
    };
    await page.goto("http://127.0.0.1:"+server.address().port);
    await field("boot").waitFor({state:"hidden"});
    await field("speed").selectOption("0");
    assert.ok(!loads.some(([p])=>p.includes("names.json")));
    await field("body").selectOption("301");
    await page.waitForTimeout(mobile?700:1850);
    const b=await field("map").boundingBox(),x=b.x+b.width/2,y=b.y+b.height/2;
    await page.mouse.click(x,y);
    await button.waitFor();
    await shot("globe");
    assert.equal(loads.filter(([p])=>p.endsWith("moon-names.json")).length,1);
    assert.ok(!loads.some(([p])=>p.endsWith("moon-satellites.json")));
    const site=async name=>{
      await field("settings").click();
      await page.locator("[name=fillLight]").check();
      await page.getByRole("button",{name,exact:true}).click();
      await field("orient").waitFor();
      await page.waitForFunction(name=>window.labels.some(([label])=>label===name) && /^200 km du sol/.test(window.alt),name);
      await page.waitForTimeout(400);
    };
    for(const name of ["Copernicus","Tycho","Tsiolkovskiy"]){
      await site(name);
      const labels=await shot(name);
      if(process.argv.includes("--warm")) assert.match(await field("source").textContent(),/WAC HD/);
      const target=labels.find(p=>p[0]===name);
      assert.ok(target && Math.abs(target[1]-b.width/2)<10 && Math.abs(target[2]+15-b.height/2)<10);
      assert.match(await page.evaluate(()=>window.alt),/^200 km du sol/);
    }
    await button.click();
    assert.equal((await shot("no-labels")).length,0);
    await field("orient").click();
    await page.mouse.move(x,y);
    await page.mouse.down();
    await page.mouse.move(x+50,y+170,{steps:10});
    await page.mouse.up();
    await shot("oblique");
    await field("orbit").click();
    await field("orbit").waitFor({state:"hidden"});
    await button.waitFor();
    await shot("orbit");
    assert.equal(loads.filter(([p])=>p.endsWith("moon-satellites.json")).length,1);
    assert.deepEqual(loads.filter(([p])=>!p.endsWith(".js") && /mars-names|mola|hrsc|melas|\/499\//.test(p)),[]);
    const photos=loads.filter(([path,status])=>path.includes("/301/") && status===200);
    if(process.argv.includes("--warm")){
      assert.ok(photos[0][0].includes("/301/0/"));
      assert.ok(photos.some(([p])=>p.includes("/301/1/")));
      assert.ok(photos.every(([p])=>p.includes("/eco/")===mobile));
    }
    assert.equal(await page.evaluate(()=>localStorage.getItem("orbites.moonAtlas")),"no");
    assert.equal(await page.evaluate(()=>localStorage.getItem("orbites.marsAtlas")),null);
    await page.close();
  }
}finally{await browser.close();server.close()}
