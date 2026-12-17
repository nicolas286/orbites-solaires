import {ctxURL,wacURL,Raster} from "./cog.mjs";
import sharp from "sharp";
import { inflateSync } from "node:zlib";

// Pinned BigTIFF overviews. [width,height,TileOffsets,TileByteCounts] in
// bytes from the start of the corresponding versioned object, blocks 512².
// Only the 8-bit imagery is read, never the MESA predicted heights.
const sources={
  499:{
    url:ctxURL,
    origin:0,
    levels:[
      [222280,111140,384671280,385429920],
      [111140,55570,385809556,385999652],
      [55570,27785,386095016,386142976],
      [27785,13892,386167276,386179596],
      [13892,6946,386186072,386189208],
      [6946,3473,386191092,386191876],
    ],
  },
  301:{
    url:wacURL,
    origin:.5, // central meridian 180° E, source begins at 0° E
    levels:[
      [122049,61025,1370758,1600198],
      [61025,30513,1714918,1772518],
      [30513,15257,1801318,1815718],
      [15257,7629,1822918,1826518],
      [7629,3815,1828318,1829278],
    ],
  },
};

// Let libtiff (sharp) decode a single WAC LZW strip. Only the compressed
// bytes of that strip travel over the network, never the entire GeoTIFF.
export async function decodeBlock(body,bytes) {
  if(body===499){
    const data=inflateSync(bytes,{maxOutputLength:512**2});
    if(data.length!==512**2) throw Error("Short CTX block");
    for(let i=1;i<data.length;i++) if(i%512) data[i]+=data[i-1];
    return data;
  }
  const header=Buffer.alloc(128);
  header.write("II");
  header.writeUInt16LE(42,2);
  header.writeUInt32LE(8,4);
  const fields=[[256,512],[257,512],[258,8],[259,5],[262,1],[273,128],[277,1],[278,512],[279,bytes.length]];
  header.writeUInt16LE(fields.length,8);
  fields.forEach(([tag,value],i)=>{
    const p=10+12*i;
    header.writeUInt16LE(tag,p);
    header.writeUInt16LE(tag===273 || tag===279 ? 4 : 3,p+2);
    header.writeUInt32LE(1,p+4);
    header.writeUInt32LE(value,p+8);
  });
  return sharp(Buffer.concat([header,bytes])).greyscale().raw().toBuffer();
}

const rasters=new Map();

export async function windowPixels(tile,size,pad,online=true) {
  const {body,x,y,width,height,level}=tile;
  const {url,origin,levels}=sources[body];
  // Bound polar reads even when a row encompasses the full longitude range.
  // Both local mirrors contain all rows at overview level 2, including poles.
  const lod=!online && !level ? 2 :
    Math.min(levels.length-1,(level?0:2)+Math.max(0,Math.floor(Math.log2(2*height/width)/2)));
  const prefix=body+"/"+lod;
  if(!rasters.has(prefix)) rasters.set(prefix,new Raster(url,levels[lod],
    bytes=>bytes.length ? decodeBlock(body,bytes) : Buffer.alloc(512**2),lod===0 ? 48 : 12));
  const raster=rasters.get(prefix);
  const {width:w,height:h,cols}=raster;
  const sample=(p,i,n,length,shift=0)=>((p+(i-pad+.5)/size)/n+shift)*length-.5;
  const n=size+2*pad;
  const xs=Array.from({length:n},(_,i)=>(sample(x,i,width,w,origin)+w)%w);
  const ys=Array.from({length:n},(_,i)=>Math.min(h-1,Math.max(0,sample(y,i,height,h))));

  const bx=new Set(xs.flatMap(t=>[Math.floor(t)>>9,(Math.ceil(t)%w)>>9]));
  const by=new Set(ys.flatMap(t=>[Math.floor(t)>>9,Math.ceil(t)>>9]));
  const ids=new Set();
  for(const row of by) for(const col of bx) ids.add(row*cols+col);
  const needed=await raster.read(ids,online);
  // Resolve the block rows once per scanline instead of four Map lookups
  // per output sample. Retain the exact previous bilinear interpolation.
  const scanlines=new Map();
  for(const row of by){
    const line=[];
    for(const col of bx) line[col]=needed.get(row*cols+col);
    scanlines.set(row,line);
  }
  const left=Int32Array.from(xs,Math.floor);
  const right=Int32Array.from(left,x=>(x+1)%w);
  const data=Buffer.alloc(n*n);
  for(let j=0;j<n;j++){
    const v=Math.floor(ys[j]),v1=Math.min(v+1,h-1),b=ys[j]-v;
    const top=scanlines.get(v>>9),bottom=scanlines.get(v1>>9);
    const t=(v&511)*512,s=(v1&511)*512;
    for(let i=0;i<n;i++){
      const u=left[i],u1=right[i],a=xs[i]-u;
      const ul=top[u>>9][t+(u&511)],ur=top[u1>>9][t+(u1&511)];
      const ll=bottom[u>>9][s+(u&511)],lr=bottom[u1>>9][s+(u1&511)];
      if(ul && ur && ll && lr) data[j*n+i]=Math.round((1-b)*(ul*(1-a)+ur*a)+b*(ll*(1-a)+lr*a));
    }
  }
  return data;
}
