import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
import { serve } from "./server.mjs";

const server = await serve();
const browser = await chromium.launch({channel:"chromium"});
const folder = "test-results/melas";
await mkdir(folder,{recursive:true});
try {
  for (const mobile of [false,true]) {
    const viewport = mobile ? {width:390,height:844} : {width:1200,height:940};
    const page = await browser.newPage({viewport, hasTouch:mobile, isMobile:mobile,
      reducedMotion:mobile ? "reduce" : "no-preference"});
    const errors = [], tiles = [];
    const hud = () => page.evaluate(()=>window.terrainText);
    page.on("pageerror",err=>{errors.push(err.message);console.log(err)});
    page.on("console",msg=>{
      if(["error","warning"].includes(msg.type())) errors.push(msg.text());
      if(["error","warning"].includes(msg.type())) console.log(msg.text().slice(0,600));
    });
    page.on("response",response=>{
      if (response.url().includes("/terrain/melas/")) tiles.push(response.url().split("/").pop());
    });
    await page.addInitScript(mobile=>{
      Date.now=()=>Date.parse(mobile ? "2026-12-16T16:00Z" : "2026-12-16T04:00Z");
      const fillText = CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText = function(text,...args) {
        if (this.canvas.dataset.f==="hud" && /km du sol|Altitude|Terrain indisponible/.test(text))
          window.terrainText = text;
        return fillText.call(this,text,...args);
      };
      window.framesMs = [];
      requestAnimationFrame(function tick(t) {
        window.framesMs.push(t);
        requestAnimationFrame(tick);
      });
    },mobile);
    const field = key=>page.locator("[data-f="+key+"]");
    const snap = async name => {
      await page.waitForTimeout(mobile ? 480 : 900);
      await page.waitForLoadState("networkidle");
      assert.equal(await field("space").getAttribute("data-body"),"499");
      assert.equal(await field("space").evaluate(el=>el.getContext("webgl2").getError()),0);
      assert.equal(await field("notice").textContent(),"");
      await page.screenshot({path:folder+"/"+(mobile?"mobile-":"")+name+".png"});
      console.log(name,tiles.length,tiles.at(-1),await field("notice").textContent());
    };
    page.setDefaultTimeout(15000);
    await page.goto("http://127.0.0.1:"+server.address().port);
    await field("boot").waitFor({state:"hidden"});
    await field("speed").selectOption("0");
    // Test the stereo grid via a fixture, without a dedicated public shortcut.
    await page.evaluate(async()=>{
      const {config}=await import("/system/profiles.js");
      const {mars}=await import("/terrain/flight.js");
      const degrees=180/Math.PI/mars.radius;
      config({id:499}).sites.push(["Test stéréo",mars.east*degrees,mars.north*degrees,{path:"ctx"}]);
    });
    await field("body").selectOption("499");
    await page.waitForTimeout(mobile ? 700 : 1700);
    const box = await field("map").boundingBox();
    const x = box.x+box.width/2, y = box.y+box.height/2;
    await page.mouse.click(x,y);
    await field("surface-atlas").waitFor();
    assert.equal(tiles.length,0);
    await page.evaluate(()=>window.framesMs.length=0);
    await field("settings").click();
    await page.getByText("Test stéréo",{exact:true}).click();
    await field("orbit").waitFor();
    console.log("Descente",await page.evaluate(()=>{
      const a=window.framesMs;
      const dt=a.slice(1).map((t,i)=>t-a[i]).sort((a,b)=>a-b);
      return {images:a.length,p95:dt[Math.floor(dt.length*.95)],max:dt.at(-1)};
    }));
    if (mobile) {
      await field("light").waitFor();
      await snap("night");
      await field("light").tap();
    }
    await snap("approach");
    await field("more").click();
    await snap("valley");
    await field("more").click();
    await snap("close");
    assert.match(await field("source").textContent(),/HiRISE/);
    const files=await page.evaluate(()=>performance.getEntriesByType("resource").map(r=>r.name));
    assert.ok(files.some(path=>path.endsWith("/hrsc/melas.bin")));
    assert.ok(files.some(path=>path.endsWith("/melas-orbit.bin")));
    assert.match(await hud(),/^200 km du sol/);
    if (mobile) {
      const session = await page.context().newCDPSession(page);
      const touch = (type,touchPoints) => session.send("Input.dispatchTouchEvent",{type,touchPoints});
      await touch("touchStart",[{x,y}]);
      await touch("touchMove",[{x:x-110,y:y+100}]);
      await touch("touchEnd",[]);
      await snap("drag");
      const pair = r => [{x:x-r,y,id:1},{x:x+r,y,id:2}];
      await touch("touchStart",pair(90));
      await touch("touchMove",pair(44));
      await touch("touchEnd",[]);
      await page.waitForFunction(()=>!window.terrainText.startsWith("200 km du sol"));
      await field("more").click();
      await page.waitForFunction(()=>window.terrainText.startsWith("200 km du sol"));
      await session.detach();
    } else {
      await field("settings").click();
      await page.locator("[name=mode]").selectOption("science");
      await page.keyboard.press("Escape");
      await snap("science");
      assert.match(await field("source").textContent(),/MOLA/);
    }
    await field("orient").click();
    await page.mouse.move(x,y);
    await page.mouse.down();
    await page.mouse.move(x+box.width*.24,y+box.height*.095,{steps:5});
    await page.mouse.up();
    await snap("horizon");
    if (mobile) {
      await field("orbit").click();
    } else {
      await field("speed").selectOption("3600");
      await page.waitForTimeout(500);
      await field("speed").selectOption("0");
      assert.match(await hud(),/^200 km du sol/);
      await page.mouse.move(x,y);
      for (let i=0;i<4;i++) await page.mouse.wheel(0,280);
    }
    await field("orbit").waitFor({state:"hidden"});
    await snap("orbit");
    assert.deepEqual(tiles,[], "Aucune tuile basse altitude à 200 km");
    assert.deepEqual(errors,[]);
    await page.close();
  }
} finally {
  await browser.close();
  server.close();
}
