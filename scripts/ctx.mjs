// Reproject the Murray Lab CTX V01 Mars KML pyramid into Orbites' geographic grid.
// NASA/JPL/MSSS/The Murray Lab. See docs/terrain-mars.md for credit and licence.
import sharp from "sharp";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { region, span, side } from "../public/terrain/ctx-grid.js";

const rawDir=".work/raw/ctx-v01", out="public/terrain/ctx";
const root="https://murray-lab.caltech.edu/CTX/V01/kml/MurrayLab_GlobalCTXMosaic_V01/E-080_E-064_N-24_N-12/10/";
const sha=createHash("sha256");
const width=36*256;
const source=Buffer.alloc(width**2), valid=Buffer.alloc(width**2);
const {count,pixels,gutter,west,north}=region;
const size=count*pixels;
const grey=(data,n)=>sharp(data,{raw:{width:n,height:n,channels:1}}).greyscale();
await mkdir(rawDir,{recursive:true});
await mkdir(out,{recursive:true});

for(let y=489;y>=454;y--) for(let x=304;x<=339;x++) {
  const name=rawDir+"/"+x+"-"+y+".png";
  let png;
  try { png=await readFile(name); }
  catch(e) {
    if (e.code!=="ENOENT" || !process.argv.includes("--download")) throw e;
    const res=await fetch(root+x+"/"+y+".png");
    if(!res.ok) throw Error(res.status+" "+res.url);
    png=Buffer.from(await res.arrayBuffer());
    await writeFile(name,png);
  }
  sha.update(png);
  const {data,info}=await sharp(png).ensureAlpha().raw().toBuffer({resolveWithObject:true});
  if(info.width!==256 || info.height!==256 || info.channels!==4) throw Error(name);
  for(let j=0;j<256;j++){
    const start=((489-y)*256+j)*width+(x-304)*256;
    for(let i=0;i<256;i++){
      const k=(j*256+i)*4;
      const ok=data[k+3]===255 && data[k]>0;
      source[start+i]=ok ? data[k] : 0;
      valid[start+i]=ok ? 255 : 0;
    }
  }
}
const hash=sha.digest("hex");
if(hash!=="515f17a1a3664753afc495ae14fc2219bfe2ff3cf20cc18c4911d24516e40121")
  throw Error("Source CTX V01 modifiée, vérifier les tuiles et la licence");
console.log("SHA-256",hash);

// The source uses TMS (south to north) in spherical Mercator. Resample
// pixel centres, avoiding an extra affine approximation at tile boundaries.
const step=span/size;
const coordX=i=>((west+(i+.5)*step+180)*1024/360-304)*256-.5;
const coordY=j=>{
  const phi=(north-(j+.5)*step)*Math.PI/180;
  return (490-512*(1+Math.asinh(Math.tan(phi))/Math.PI))*256-.5;
};
function warp(data) {
  const grid=Buffer.alloc(size**2);
  const xs=Float64Array.from({length:size},(_,i)=>coordX(i));
  for(let j=0;j<size;j++){
    const y=coordY(j), row=Math.floor(y), f=y-row;
    for(let i=0;i<size;i++){
      const x=xs[i], col=Math.floor(x), a=x-col, k=row*width+col;
      grid[j*size+i]=Math.round((1-f)*((1-a)*data[k]+a*data[k+1])+
        f*((1-a)*data[k+width]+a*data[k+width+1]));
    }
  }
  return grid;
}

// Weighted local mean excludes nodata. A neutral residual means the orbital
// atlas shows through. Suppress low frequencies already lit by the DEM.
const image=warp(source), mask=warp(valid);
const blur=(data,sigma)=>grey(data,size).blur(sigma).raw().toBuffer();
// THEMIS IR supplies structure only near gaps. Do not treat thermal
// brightness as visible albedo or alter the MOLA heights.
const thermal=execFileSync("python",["scripts/ctx-themis.py",west,north,span,size].map(String),
  {maxBuffer:size**2+1024});
if(thermal.length!==size**2) throw Error("THEMIS raster size");
const validIR=thermal.map(v=>v>0?255:0);
const meanIR=await blur(thermal,24), weightIR=await blur(validIR,24);
const mean=await blur(image,24), weight=await blur(mask,24), coverage=await blur(mask,14);
function residual(image,mean,weight,i,scale) {
  if(!image[i] || weight[i]<90) return 0;
  const avg=mean[i]*255/weight[i];
  return Math.tanh(scale*Math.log((image[i]+18)/(avg+18)));
}
const detail=Buffer.alloc(size**2,128);
let missing=0,uncovered=0;
for(let i=0;i<detail.length;i++) {
  if(mask[i]<255) {
    missing++;
    if(!thermal[i]) uncovered++;
  }
  const ratio=mask[i]<255 ? 0 : Math.max(0,(coverage[i]-140)/115);
  const fade=ratio*ratio*(3-2*ratio);
  const optical=fade>0 ? residual(image,mean,weight,i,3.1) : 0;
  const infrared=fade<1 ? residual(thermal,meanIR,weightIR,i,3.8) : 0;
  detail[i]=Math.round(128+126*(fade*optical+(1-fade)*infrared));
}
console.log({missing,uncovered,total:detail.length});

await mkdir(out,{recursive:true});
await mkdir(out+"/eco",{recursive:true});
async function save(img,name){
  await img.clone().resize(side/2,side/2).webp({quality:88}).toFile(out+"/eco/"+name+".webp");
  await img.webp({quality:92,effort:5}).toFile(out+"/"+name+".webp");
}
await save(grey(detail,size).resize(side,side),"overview");
const padded=await grey(detail,size).extend({top:gutter,bottom:gutter,left:gutter,right:gutter,extendWith:"copy"}).raw().toBuffer();
for(let row=0;row<count;row++) for(let col=0;col<count;col++){
  const tile=grey(padded,size+2*gutter).extract({left:col*pixels,top:row*pixels,width:side,height:side});
  await save(tile,col+"-"+row);
}
console.log("CTX",count*count,"tiles + overview");
