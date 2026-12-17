import sharp from "sharp";
import {mkdir,readFile,writeFile,rename,rm} from "node:fs/promises";
import {dirname,resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {region,side} from "../public/terrain/ctx-grid.js";
import {frameMap} from "./ctx-frames.mjs";
import {processFrames} from "./ctx-worker.mjs";
import {parseTile,photoVersion} from "../public/terrain/photo-grid.js";
import {windowPixels} from "./photo-cog.mjs";

const {pixels,gutter}=region;
const pad=gutter+72, size=pixels+2*pad;
const grey=data=>sharp(data,{raw:{width:size,height:size,channels:1}}).greyscale();

// Preserve the orbital colours and illumination. Extract only local contrast,
// with a weighted mean that ignores gaps and a neutral signal near their edges.
// CTX frames have independent stretches. Remove persistent offsets along
// the nearly north-south tracks, preserving the short-scale signal. The
// kernel is confined to the source padding, so neighbours agree at edges.
function balanceTracks(image,mean,coverage,tile) {
  const scale=Math.sin(Math.PI*(tile.y+.5)/tile.height);
  const drift=(.06/scale**2+.064)*tile.width/(2*tile.height);
  const slope=Math.min(.65,drift);
  const result=Buffer.from(mean);
  const shifts=new Int32Array(37),weights=new Float64Array(37);
  for(let j=-54;j<=54;j+=3) {
    const d=j*size+Math.round(j*slope);
    const k=(j+54)/3;
    shifts[k]=d;
    weights[k]=Math.exp(-j*j/840);
  }
  for(let j=pad-gutter;j<size-pad+gutter;j++) for(let i=pad-gutter;i<size-pad+gutter;i++){
    const pos=j*size+i;
    if(coverage[pos]<245) continue;
    let sum=0,w=0;
    for(let k=0;k<shifts.length;k++){
      const v=image[pos+shifts[k]];
      if(v) {sum+=v*weights[k];w+=weights[k];}
    }
    if(w>1) result[pos]=Math.round(.88*sum/w+.12*mean[pos]);
  }
  return result;
}

export async function makePhoto(tile,online=true){
  const [image,frames]=await Promise.all([
    windowPixels(tile,pixels,pad,online),
    tile.body===499 ? frameMap(tile,pixels,pad,online) : null,
  ]);
  if(!image.some(Boolean)) return {image:null,persistent:true};
  const crop={left:pad-gutter,top:pad-gutter,width:side,height:side};
  if(frames?.labels){
    const detail=await processFrames(image,frames.labels,size,tile.level);
    return {image:grey(detail).extract(crop),persistent:frames.complete};
  }
  // Lunar images and Mars installations without the optional frame map.
  const mask=Buffer.allocUnsafe(image.length);
  for(let i=0;i<image.length;i++) mask[i]=image[i]?255:0;
  const blur=data=>grey(data).blur(24).raw().toBuffer();
  const [local,coverage]=await Promise.all([blur(image),blur(mask)]);
  const mean=tile.body===499 ? balanceTracks(image,local,coverage,tile) : local;
  const gain=tile.body===499 ? 2.3 : 1.8;
  for(let i=0;i<image.length;i++){
    const weight=Math.max(0,(coverage[i]-140)/115);
    const ratio=(image[i]+18)/(mean[i]*255/Math.max(1,coverage[i])+18);
    image[i]=image[i] ? Math.round(128+126*weight*weight*(3-2*weight)*Math.tanh(gain*Math.log(ratio))) : 128;
  }
  return {image:grey(image).extract(crop),persistent:tile.body!==499};
}

export function encodePhoto(image,small){
  const n=small?side/2:side;
  return image ? image.clone().resize(n,n).webp({quality:small?88:92,effort:3}).toBuffer() : Buffer.alloc(0);
}

const pending=new Map();
const base=resolve(process.env.ORBITES_PHOTOS || ".work/photos");
export async function loadPhoto(key,eco,online,cancelled=()=>false){
  const tile=parseTile(key);
  if(!tile) throw Error("Invalid photo key");
  const store=resolve(base,photoVersion(tile.body,tile.level));
  const file=resolve(store,(eco?"eco/":"")+key+".webp");
  try {return {bytes:await readFile(file),persistent:true};}
  catch(err){if(err.code!=="ENOENT") throw err;}
  if(!online && tile.level!==0) return null;
  if(!pending.has(key)){
    // An earlier pan can still be finishing on the server. Wait for a slot
    // instead of treating congestion as a gap in the image.
    while(pending.size>=4 && !cancelled()){
      await Promise.race(pending.values()).catch(()=>{});
      if(pending.has(key)) break;
    }
  }
  if(cancelled()) return null;
  if(!pending.has(key)){
    const job=makePhoto(tile,online).then(async ({image,persistent})=>{
      const pages=await Promise.all([false,true].map(async small=>{
        const bytes=await encodePhoto(image,small);
        // A temporary gap in metadata should not poison either cache.
        if(!persistent) return {bytes,persistent};
        const target=resolve(store,(small?"eco/":"")+key+".webp");
        const temp=target+"."+process.pid+".part";
        await mkdir(dirname(target),{recursive:true});
        try {
          await writeFile(temp,bytes);
          await rename(temp,target);
          return {bytes,persistent};
        } finally {await rm(temp,{force:true});}
      }));
      return pages;
    }).finally(()=>pending.delete(key));
    pending.set(key,job);
  }
  return (await pending.get(key))[eco?1:0];
}

if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url){
  for(const key of process.argv.slice(2)){
    const start=performance.now();
    const {bytes}=await loadPhoto(key,false,true);
    console.log(key,bytes.length,"bytes",Math.round(performance.now()-start),"ms");
  }
}
