import {zstdDecompressSync,gzip} from "node:zlib";
import {promisify} from "node:util";
import {Raster,reliefURL} from "./cog.mjs";
import {width,height,block,extent,reliefWindow} from "../public/terrain/hrsc/grid.js";

const compress=promisify(gzip);
const source=new Raster(reliefURL,[width,height,3562,179122],bytes=>{
  // The actual TIFF tags specify signed Int16 with horizontal prediction.
  const data=zstdDecompressSync(bytes,{maxOutputLength:2*block*block});
  if(data.length!==2*block*block) throw Error("Truncated HRSC block");
  const samples=new Int16Array(data.buffer,data.byteOffset,block*block);
  for(let i=0;i<samples.length;i++){
    if(i%block) samples[i]+=samples[i-1];
    if(samples[i]<-9000 || samples[i]>23000) samples[i]=-32768;
  }
  return samples;
},36);

// Assemble a moving geographic window, without storing overlapping copies.
// Rows crossing a pole are reflected through the opposite meridian.
export async function elevations(site,online){
  const n=extent,values=new Int16Array(n*n);
  const rows=new Map();
  for(let j=0;j<n;j++){
    const y=site.top+j;
    const reflected=y<0 || y>=height;
    const row=y<0 ? -1-y : y>=height ? 2*height-y-1 : y;
    const id=Math.floor(row/block);
    if(!rows.has(id)) rows.set(id,[]);
    rows.get(id).push({j,row,reflected});
  }
  // Limit peak memory even for a polar window spanning all longitudes.
  for(const [id,lines] of rows){
    const step=site.stride;
    const groups=new Map();
    for(const reflected of new Set(lines.map(l=>l.reflected))){
      for(let x=0;x<n;x++){
        const col=Math.floor((site.left+(x+.5)*step+(reflected?width/2:0)+width)%width);
        const key=id*source.cols+Math.floor(col/block);
        if(!groups.has(key)) groups.set(key,[]);
        groups.get(key).push({x,col:col%block,reflected});
      }
    }
    const keys=[...groups.keys()].sort((a,b)=>a-b);
    for(let i=0;i<keys.length;i+=36){
      const blocks=await source.read(keys.slice(i,i+36),online);
      for(const [key,data] of blocks) for(const {x,col,reflected} of groups.get(key)){
        for(const line of lines) if(line.reflected===reflected)
          values[line.j*n+x]=data[(line.row%block)*block+col];
      }
    }
  }
  return values;
}

const cache=new Map();
export async function elevationTile(x,y,online){
  const site=reliefWindow(x,y);
  if(!site) throw Error("Invalid HRSC window");
  if(!cache.has(site.name)){
    const job=elevations(site,online).then(values=>{
      for(let i=values.length-1;i>=0;i--) if(i%extent) values[i]-=values[i-1];
      return compress(values,{level:2});
    }).catch(err=>{cache.delete(site.name);throw err;});
    cache.set(site.name,job);
    if(cache.size>6) cache.delete(cache.keys().next().value);
  }
  return cache.get(site.name);
}
