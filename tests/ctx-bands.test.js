import test from "node:test";
import assert from "node:assert/strict";
import {ctxDetail} from "../scripts/ctx-bands.mjs";
import {processFrames} from "../scripts/ctx-worker.mjs";

const n=300;
function scene(offset,texture){
  const image=Buffer.alloc(n*n),ids=new Int32Array(n*n);
  for(let i=0;i<image.length;i++){
    const x=i%n+offset,y=Math.floor(i/n);
    const side=x<155+Math.round(y*.25);
    ids[i]=side?1:2;
    const signal=texture?Math.round(15*Math.sin(.63*x)*Math.cos(.17*y)):0;
    image[i]=(side?50:180)+signal;
    if(x>=110 && x<120 && y>=150 && y<170) image[i]=0;
  }
  return {image,ids};
}

test("CTX · une rupture d’exposition seule ne crée aucun relief, même près des lacunes",()=>{
  const {image,ids}=scene(0,false);
  for(const level of [0,1]){
    const detail=ctxDetail(image,ids,n,level);
    for(let y=72;y<n-72;y++)
      assert.ok(detail.subarray(y*n+72,(y+1)*n-72).every(v=>v===128));
  }
});

test("CTX · conservation des détails, lacunes neutres et accord des tuiles dans leur recouvrement",async()=>{
  const shift=132,a=scene(0,true),b=scene(shift,true);
  const first=ctxDetail(a.image,a.ids,n,1);
  const second=await processFrames(b.image,b.ids,n,1);
  for(let y=72;y<n-72;y++){
    const start=y*n+72;
    assert.deepEqual(first.subarray(start+shift,start+shift+24),second.subarray(start,start+24));
  }
  assert.equal(first[n*155+115],128);
  const row=first.subarray(n*100+80,n*100+130);
  assert.ok(Math.max(...row)-Math.min(...row)>20);
});
