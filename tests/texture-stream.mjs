import assert from "node:assert/strict";
import {chromium} from "playwright";
import {serve} from "./server.mjs";

// Compare the progressive uploader with Three's single upload on the same GPU.
// Small samples straddle every stripe boundary, including the last mip.
const server=await serve();
const browser=await chromium.launch({channel:"chromium"});
try {
  const page=await browser.newPage();
  const errors=[];
  page.on("pageerror",error=>errors.push(error.message));
  page.on("console",m=>{if(m.type()==="error") errors.push(m.text());});
  await page.route("**/texture-test",route=>route.fulfill({contentType:"text/html",body:"<!doctype html>"}));
  await page.goto("http://127.0.0.1:"+server.address().port+"/texture-test");
  const results=await page.evaluate(async()=>{
    const {WebGLRenderer,Texture}=await import("/vendor/three.module.js");
    const {MapCache}=await import("/system/maps.js");
    const renderer=new WebGLRenderer();
    const cache=new MapCache(renderer,()=>{});
    const gl=renderer.getContext();
    const fb=gl.createFramebuffer();
    const results=[];
    function sample(tex){
      gl.bindFramebuffer(gl.FRAMEBUFFER,fb);
      const handle=renderer.properties.get(tex).__webglTexture;
      const out=[];
      const {width,height}=tex.image;
      for(let level=0;level<=Math.log2(width);level++){
        gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,handle,level);
        if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE) throw Error("Incomplete mip "+level);
        const w=Math.min(16,width>>level),h=Math.max(1,height>>level);
        const pixels=new Uint8Array(w*h*4);
        gl.readPixels((width>>level)-w,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
        out.push(pixels);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER,null);
      return out;
    }
    for(const [name,width,color] of [["499-dem",4096,false],[699,4096,true],[499,8192,true]]){
      if(width>renderer.capabilities.maxTextureSize) continue;
      const url=cache.url(name,width);
      let uploaded;
      for(let frame=0;frame<600;frame++){
        uploaded=cache.get(name,width,color);
        if(uploaded || cache.failed.has(url)) break;
        await new Promise(requestAnimationFrame);
      }
      if(!uploaded?.isDataTexture) throw Error("Missing sliced texture "+url);
      const image=await createImageBitmap(await (await fetch(url)).blob(),{
        imageOrientation:"flipY",premultiplyAlpha:"none",colorSpaceConversion:"none",
      });
      const ref=new Texture(image);
      ref.flipY=false;
      ref.colorSpace=uploaded.colorSpace;
      ref.needsUpdate=true;
      renderer.initTexture(ref);
      const a=sample(uploaded),b=sample(ref);
      const mismatch=a.findIndex((bytes,i)=>bytes.some((v,j)=>v!==b[i][j]));
      const dem=uploaded.heightImage;
      if(!color && dem?.width!==width) throw Error("Missing CPU height data");
      results.push({name,width,levels:a.length,mismatch,error:gl.getError()});
      ref.dispose();
      image.close();
      cache.dispose();
      if(dem?.width) throw Error("DEM bitmap retained after disposal");
    }
    gl.deleteFramebuffer(fb);
    renderer.dispose();
    return results;
  });
  console.table(results);
  assert.ok(results.length>=2);
  assert.ok(results.every(r=>r.error===0 && r.mismatch===-1));
  assert.deepEqual(errors,[]);
} finally {
  await browser.close();
  server.close();
}
