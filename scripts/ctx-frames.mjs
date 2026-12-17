// MESA v1 CTX provenance, MIT, CC BY 4.0. Labels are local to each
// 10° cell. Only categorical overviews are needed to guide the filter.
import {mkdir,readFile,rename,writeFile,stat} from "node:fs/promises";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {inflateSync} from "node:zlib";
import {ctxURL,range} from "./cog.mjs";

const folder=resolve(process.env.ORBITES_COG || ".work/cog","mesa-v1-frames");
const file=id=>resolve(folder,id+".idx");
const source=id=>{
  const signed=(n,width)=>(n<0?"-":"p")+String(Math.abs(n)).padStart(width,"0");
  const cell="E"+signed(id%36*10-180,3)+"_N"+signed(80-Math.floor(id/36)*10,2);
  return new URL("../footprints/tiles/"+cell+"/"+cell+"_image_index.tif",ctxURL).href;
};

// Validate the BigTIFF layout rather than assuming byte offsets across files.
function overview(bytes,level){
  const u64=i=>Number(bytes.readBigUInt64LE(i));
  if(bytes.readUInt32LE(0)!==0x002b4949) throw Error("Invalid MESA index");
  let offset=u64(8);
  for(let k=0;k<=level;k++){
    const count=u64(offset);
    if(!count || count>50) throw Error("Unexpected MESA directory");
    const fields={};
    for(let i=offset+8;i<offset+8+20*count;i+=20)
      fields[bytes.readUInt16LE(i)]=u64(i+12);
    if(k===level){
      const {256:w,257:h,324:offsets,325:lengths}=fields;
      if(fields[258]!==16 || fields[259]!==8 || fields[317]!==1 || fields[322]!==512 ||
          fields[323]!==512 || w!==(32928>>level) || h!==w) throw Error("Unexpected MESA overview");
      const cols=Math.ceil(w/512);
      const block=i=>[u64(offsets+i*8),bytes.readUInt32LE(lengths+i*4)];
      const [last,size]=block(cols*cols-1);
      return {w,cols,block,end:last+size};
    }
    offset=u64(offset+8+count*20);
  }
}

async function download(id){
  if((await stat(file(id)).catch(()=>null))?.size) return;
  const url=source(id);
  let bytes=await range(url,0,550000);
  const {end}=overview(bytes,3);
  if(end<72000 || end>8000000) throw Error("Invalid overview size");
  if(end>bytes.length) bytes=Buffer.concat([bytes,await range(url,bytes.length,end-bytes.length)]);
  const temp=file(id)+"."+process.pid+".tmp";
  await writeFile(temp,bytes.subarray(0,end));
  await rename(temp,file(id));
}

export async function preloadFrames(ids){
  await mkdir(folder,{recursive:true});
  const queue=ids.length ? ids : Array.from({length:648},(_,i)=>i);
  let done=0;
  async function worker(){
    while(queue.length){
      const id=queue.shift();
      if(!Number.isInteger(id) || id<0 || id>=648) throw Error("Invalid frame cell");
      for(let attempt=0;;attempt++){
        try{await download(id);break;}
        catch(err){
          if(attempt===3){console.error(id,err.message);process.exitCode=1;break;}
          await new Promise(resolve=>setTimeout(resolve,500*(attempt+1)));
        }
      }
      if(++done%50===0) console.log(done,"MESA cells");
    }
  }
  await Promise.all(Array.from({length:6},worker));
}

if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url)
  await preloadFrames(process.argv.slice(2).map(Number));

// Read categorical labels at ~144 m for detail, ~288 m for previews.
// Keep a small number of compressed cells and decode one block at a time.
const cells=new Map();
async function cell(id,online){
  const cached=cells.get(id);
  if(cached) return cached;
  const job=readFile(file(id)).catch(async err=>{
    if(!online || err.code!=="ENOENT") throw err;
    await mkdir(folder,{recursive:true});
    await download(id);
    return readFile(file(id));
  }).catch(()=>{cells.delete(id);return null;});
  cells.set(id,job);
  if(cells.size>24) cells.delete(cells.keys().next().value);
  return job;
}

function segments(start,divisions,cells,dimension,n,pixels,pad){
  const groups=new Map();
  for(let i=0;i<n;i++){
    const coord=(start+(i-pad+.5)/pixels)/divisions;
    const u=cells===36 ? coord-Math.floor(coord) : Math.max(0,Math.min(.999999999,coord));
    const k=Math.floor(u*cells);
    if(!groups.has(k)) groups.set(k,[]);
    const lo=Math.round(k*dimension/cells),hi=Math.round((k+1)*dimension/cells);
    groups.get(k).push([i,Math.max(0,Math.min(.999999999,(u*dimension-lo)/(hi-lo)))]);
  }
  return groups;
}

function groupBlocks(coords,w){
  const groups=new Map();
  for(const [i,t] of coords){
    const p=Math.floor(t*w),id=p>>9;
    if(!groups.has(id)) groups.set(id,[]);
    groups.get(id).push([i,p&511]);
  }
  return groups;
}

export async function frameMap(tile,pixels,pad,online=false){
  const n=pixels+2*pad;
  const xs=segments(tile.x,tile.width,36,1185494,n,pixels,pad);
  const ys=segments(tile.y,tile.height,18,592747,n,pixels,pad);
  const labels=new Int32Array(n*n);
  let available=false,complete=true;
  for(const [y,rows] of ys) for(const [x,cols] of xs){
    const id=y*36+x;
    // Wide polar windows must never fan out into dozens of HTTP calls.
    const bytes=await cell(id,online && xs.size*ys.size<=4);
    if(!bytes){complete=false;continue;}
    try{
      const meta=overview(bytes,tile.level?3:4);
      const xx=groupBlocks(cols,meta.w), yy=groupBlocks(rows,meta.w);
      for(const [j,Y] of yy) for(const [i,X] of xx){
        const [start,size]=meta.block(j*meta.cols+i);
        const data=inflateSync(bytes.subarray(start,start+size),{maxOutputLength:524288});
        if(data.length!==524288) throw Error("Truncated MESA index");
        const values=new Int16Array(data.buffer,data.byteOffset,512*512);
        for(const [row,v] of Y){
          const offset=row*n;
          for(let k=0;k<X.length;k++){
            const item=X[k],frame=values[v*512+item[1]];
            // Negative values identify missing, external or corrected cells.
            if(frame>=0) labels[offset+item[0]]=(id+1)*65536+frame;
          }
        }
        available=true;
      }
    }catch{
      // An absent or damaged index must not block the base image.
      complete=false;
      cells.delete(id);
    }
  }
  return {labels:available ? labels : null,complete};
}
