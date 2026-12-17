import { chromium } from "playwright";
import sharp from "sharp";
import { mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
import { serve } from "./server.mjs";

const server = await serve();
const browser = await chromium.launch({channel:"chromium"});
const realtime = process.argv.includes("--motion");
const folder = "test-results/descent"+(realtime?"-motion":"");
await mkdir(folder,{recursive:true});
try {
  const page = await browser.newPage({viewport:{width:1180,height:840},reducedMotion:realtime?"no-preference":"reduce"});
  const errors = [], requests=[];
  page.on("pageerror",e=>{errors.push(e.message); console.log(e.message)});
  page.on("console",m=>{if(["warning","error"].includes(m.type())) {errors.push(m.text()); console.log(m.text().slice(0,320))}});
  page.on("response",r=>{if(r.url().includes("/terrain/mola/"))requests.push(r.url().split("/").pop())});
  await page.addInitScript(()=>{
    Date.now=()=>Date.parse("2026-12-16T04:00Z");
    const proto=CanvasRenderingContext2D.prototype;
    const write=proto.fillText;
    window.labels={};
    proto.fillText=function(text,x,y,...args){
      if(this.canvas.dataset.f==="map") window.labels[text]={x,y};
      if(this.canvas.dataset.f==="hud" && /km du sol|Altitude|Chargement du relief/.test(text)) window.alt=text;
      return write.call(this,text,x,y,...args);
    };
  });
  const field = key=>page.locator("[data-f="+key+"]");
  const snap = async name=>{
    await page.waitForTimeout(realtime ? 820 : 410);
    await page.screenshot({path:folder+"/"+name+".png"});
    console.log(name,await field("body").inputValue(),await page.evaluate(()=>[window.alt,window.labels.Mars]),requests.length);
    assert.deepEqual(errors,[]);
  };
  page.setDefaultTimeout(7500);
  await page.goto("http://127.0.0.1:"+server.address().port);
  await field("boot").waitFor({state:"hidden"});
  await field("speed").selectOption("0");
  await field("body").selectOption("oort");
  if(realtime) await page.waitForTimeout(1600);
  const box=await field("map").boundingBox();
  const x=box.width/2,y=box.height/2+box.y;
  await page.mouse.move(x,y);
  const wheel = async (delta,n)=>{
    for(let i=0;i<n;i++) {
      await page.mouse.wheel(0,delta);
      await page.waitForTimeout(48);
    }
  };
  await snap("oort");
  await wheel(-295,8);
  await snap("kuiper");
  await wheel(-295,3);
  await snap("inner");
  const pos=await page.evaluate(()=>window.labels.Mars);
  assert.ok(pos);
  await page.mouse.move(pos.x,pos.y+box.y);
  await wheel(-295,10);
  await snap("mars");
  assert.equal(await field("body").inputValue(),"499");
  await page.mouse.move(x,y);
  await wheel(-245,4);
  await snap("orbital");
  await wheel(-160,4);
  await snap("valley");
  await wheel(-255,4);
  await snap("surface");
  assert.match(await page.evaluate(()=>window.alt),/^200 km du sol/);
  assert.ok(requests.length>0);
  await field("orient").click();
  await page.mouse.move(x,y-290);
  await page.mouse.down();
  await page.mouse.move(x+55,y+310,{steps:10});
  await page.mouse.up();
  await snap("horizon");
  await page.mouse.move(x,y);
  await wheel(295,30);
  await snap("back");
  assert.equal(await field("body").inputValue(),"oort");
  console.log("Oort → Mars → Oort", requests);
  if (!realtime) {
    await field("body").selectOption("499");
    await page.waitForTimeout(500);
    await page.mouse.click(x,y);
    await field("settings").click();
    await page.locator("[name=fillLight]").check();
    for (const [site,name] of [["Olympus Mons","olympus"],["Valles Marineris","valles"]]) {
      await page.getByRole("button",{name:site,exact:true}).click();
      await page.waitForTimeout(300);
      await page.mouse.move(x,y);
      await wheel(-295,5);
      await snap(name);
      assert.match(await page.evaluate(()=>window.alt),/^200 km du sol/);
      await field("orient").click();
      await page.mouse.move(x,y-300);
      await page.mouse.down();
      await page.mouse.move(x+10,y+300,{steps:10});
      await page.mouse.up();
      await snap(name+"-horizon");
      await page.mouse.move(x,y);
      await field("settings").click();
    }
    // At this epoch the southern crater of the pair below Valles Marineris
    // has a dark central peak. Keep the pointer there through the LOD change.
    await page.locator("[name=fillLight]").uncheck();
    await page.getByRole("button",{name:"Valles Marineris",exact:true}).click();
    await page.mouse.move(729,552);
    await snap("crater");
    const sample=async name=>{
      const pixels=await sharp(folder+"/"+name+".png")
        .extract({left:724,top:547,width:11,height:11}).removeAlpha().raw().toBuffer();
      return [0,1,2].map(j=>Math.round(pixels.filter((_,i)=>i%3===j).reduce((a,b)=>a+b)/121));
    };
    let ref;
    for (const [name,delta,count] of [["rim",295,1],["peak",100,1],["limit",100,1],["repeat",245,2]]) {
      await wheel(-delta,count);
      await snap(name);
      if(name==="rim"){
        assert.match(await field("source").textContent(),/HRSC/);
        const hd=await page.evaluate(()=>performance.getEntriesByType("resource")
          .filter(r=>r.name.endsWith("/melas-orbit.bin")));
        assert.equal(hd.length,0);
      }
      const rgb=await sample(name);
      console.log("couleur au pointeur",name,rgb);
      ref??=rgb;
      assert.ok(rgb[0]>25 && rgb[0]>2*rgb[1]);
      assert.ok(rgb.every((c,j)=>Math.abs(c-ref[j])<28));
    }
    assert.match(await page.evaluate(()=>window.alt),/^200 km du sol/);
  }
} finally {
  await browser.close();
  server.close();
}
