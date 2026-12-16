import assert from "node:assert/strict";
import { chromium } from "playwright";
import { serve } from "./server.mjs";

const server = await serve();
const browser = await chromium.launch({channel:"chromium"});
const url = "http://127.0.0.1:" + server.address().port;
const errors = [];
try {
  for (const fault of ["position","miniature","compile","texture","retry","switch"]) {
    const page = await browser.newPage({reducedMotion:"reduce"});
    page.setDefaultTimeout(6000);
    page.on("pageerror",error=>errors.push(error.message));
    page.on("console",msg=>{
      if (["warning","error"].includes(msg.type()) && !msg.text().includes("test miniature"))
        errors.push(msg.text());
    });
    const field = name=>page.locator('[data-f="'+name+'"]');
    const choose = id=>field("body").selectOption(String(id));
    const rendered = id=>page.waitForSelector('[data-f=space][data-body="'+id+'"]');
    await page.goto(url);
    await field("boot").waitFor({state:"hidden"});
    await field("speed").selectOption("0");

    let resume;
    const gate=new Promise(resolve=>{resume=resolve});
    if (fault==="texture" || fault==="miniature") {
      await page.route("**/608-2048.webp",async route=>{
        await gate;
        await route.continue();
      });
    }
    await page.evaluate(async fault=>{
      const {SystemEngine}=await import("/system/engine.js");
      const {RenderResources}=await import("/system/resources.js");
      const {activeBodies,byId}=await import("/astronomy.js");
      const engine=SystemEngine.prototype;
      const draw=engine.draw;
      engine.draw=function(...args){
        window.engine=this;
        // Simulate a secondary leaking in from the catalogue before Jupiter's
        // ephemerides arrive. Both shadow and neighbour passes must skip it.
        if (fault!=="position" || byId[516].xyz) return draw.apply(this,args);
        activeBodies.push(byId[516]);
        try {
          const rendered=draw.apply(this,args);
          if (rendered) window.skippedMoon=!this.neighbours.entries.has(byId[516]);
          return rendered;
        } finally {
          activeBodies.pop();
        }
      };
      if (fault==="miniature") {
        const original=engine.disc;
        engine.disc=function(...args){
          if (args[1].b.id===608) {
            engine.disc=original;
            window.discFailed=true;
            throw new Error("test miniature");
          }
          return original.apply(this,args);
        };
      }
      if (fault==="compile") {
        const compile=RenderResources.prototype.compile;
        RenderResources.prototype.compile=function(...args){
          compile.apply(this,args);
          return new Promise(()=>{});
        };
      }
      if (fault==="retry" || fault==="switch") {
        const draw=engine.draw;
        engine.draw=function(frame){
          if (!window.resume && frame.object.b.id===609) return false;
          return draw.call(this,frame);
        };
      }
    },fault);
    let id=fault==="compile"?506:fault==="retry"||fault==="switch"?609:608;
    await choose(id);
    if (fault!=="position") await field("notice").waitFor();
    if (fault==="position") {
      await rendered(id);
      assert.equal(await page.evaluate(()=>window.skippedMoon),true);
      await choose(id=516);
    } else if (fault==="miniature") {
      await page.waitForFunction(()=>window.discFailed);
      resume();
    } else if (fault==="retry") {
      await field("retry-render").waitFor({timeout:14500});
      assert.match(await field("notice").textContent(),/interrompu/);
      await page.evaluate(()=>window.resume=true);
      await field("retry-render").click();
    } else if (fault==="switch") {
      await choose(id=506);
    }
    await rendered(id);
    if (fault==="texture") {
      const size=()=>window.engine.current.uniforms.albedo.value.image.width;
      assert.equal(await page.evaluate(size),512);
      resume();
      await page.waitForFunction(()=>window.engine.current.uniforms.albedo.value.image.width===2048);
    }
    assert.equal(await field("notice").textContent(),"");
    assert.ok(await field("retry-render").isHidden());
    assert.equal(await field("space").evaluate(el=>el.getContext("webgl2").getError()),0);
    assert.deepEqual(errors,[]);
    console.log("OK",fault,id);
    await page.close();
  }
} finally {
  await browser.close();
  server.close();
}
