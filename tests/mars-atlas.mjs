import {chromium} from "playwright";
import {mkdir} from "node:fs/promises";
import assert from "node:assert/strict";
import {serve} from "./server.mjs";

const server=await serve();
const browser=await chromium.launch({channel:"chromium"});
const folder="test-results/mars-atlas";
await mkdir(folder,{recursive:true});
try {
  for(const mobile of [false,true]){
    const viewport=mobile?{width:390,height:844}:{width:1280,height:940};
    const page=await browser.newPage({viewport,isMobile:mobile,hasTouch:mobile,reducedMotion:"reduce"});
    page.setDefaultTimeout(9000);
    const errors=[];
    let loads=0;
    page.on("pageerror",err=>{errors.push(err.message);console.log(err.stack.slice(0,350));});
    page.on("response",r=>{if(r.url().includes("/mars-names.json"))loads++});
    await page.addInitScript(()=>{
      Date.now=()=>Date.parse("2026-12-16T04:00:00Z");
      const proto=CanvasRenderingContext2D.prototype;
      const stroke=proto.strokeText,clear=proto.clearRect;
      window.labels=[];
      proto.clearRect=function(...args){
        if(this.canvas.dataset.f==="hud" && args[3]>50) window.labels=[];
        return clear.apply(this,args);
      };
      proto.strokeText=function(...args){
        if(this.canvas.dataset.f==="hud") window.labels.push(args.slice(0,3));
        return stroke.apply(this,args);
      };
    });
    const field=k=>page.locator("[data-f="+k+"]");
    const button=field("surface-atlas");
    const shot=async label=>{
      await page.waitForTimeout(650);
      const positions=await page.evaluate(()=>window.labels);
      console.log(mobile,label,positions.map(p=>p[0]).join(", "));
      await page.screenshot({path:folder+"/"+(mobile?"mobile-":"")+label+".png"});
      assert.deepEqual(errors,[]);
      assert.equal(await field("space").evaluate(el=>el.getContext("webgl2").getError()),0);
      return positions;
    };
    const open=async()=>{
      await field("boot").waitFor({state:"hidden"});
      await field("speed").selectOption("0");
      await field("body").selectOption("499");
      await page.waitForTimeout(700);
      const b=await field("map").boundingBox();
      await page.mouse.click(b.x+b.width/2,b.y+b.height/2);
      await button.waitFor();
    };
    await page.goto("http://127.0.0.1:"+server.address().port);
    assert.equal(loads,0);
    await open();
    await shot("globe");
    assert.equal(loads,1);
    assert.equal(await field("descend").count(),0);
    const site=async name=>{
      await field("settings").click();
      assert.equal(await page.locator("#landmarks").getByText("Melas Chasma").count(),0);
      await page.getByRole("button",{name,exact:true}).click();
    };
    await site("Olympus Mons");
    const summit=(await shot("olympus")).find(p=>p[0]==="Olympus Mons");
    assert.ok(summit);
    assert.ok(Math.abs(summit[1]-viewport.width/2)<12);
    await field("names").click();
    assert.ok(await button.isDisabled());
    assert.equal((await shot("hidden")).length,0);
    await field("names").click();
    await site("Valles Marineris");
    assert.ok((await shot("valles")).some(([name])=>name==="Melas Chasma"));
    await site("Cratère · CTX");
    await field("orbit").waitFor();
    await shot("ctx");
    await field("orient").click();
    const x=viewport.width/2,y=viewport.height/2;
    await page.mouse.move(x,y);
    await page.mouse.down();
    await page.mouse.move(x+80,y+150,{steps:6});
    await page.mouse.up();
    assert.ok((await shot("tilt")).some(([name])=>name==="Arima"));
    await button.click();
    assert.equal(await button.getAttribute("aria-pressed"),"false");
    assert.equal((await shot("off")).length,0);
    await page.reload();
    await open();
    assert.equal(await button.getAttribute("aria-pressed"),"false");
    assert.equal(loads,1);
    await button.click();
    await page.waitForFunction(()=>window.labels.length>0);
    assert.equal(loads,2);
    assert.deepEqual(errors,[]);
    await page.close();
  }
}finally{await browser.close();server.close()}
