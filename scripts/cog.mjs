import {mkdir,readFile,writeFile,rename,open,stat} from "node:fs/promises";
import {resolve,dirname} from "node:path";
import {pathToFileURL} from "node:url";

// Fixed, versioned data sources. The MESA provenance indices are in ctx-frames.mjs.
export const ctxURL="https://planetarydems.s3.us-west-2.amazonaws.com/mars/mesa/v1/ctx_image/mesa_ctx_image_6m_v1.tif";
export const wacURL="https://astrogeo-ard.s3.us-west-2.amazonaws.com/moon/basemaps/lroc_wac_mosaic/lroc_wac_mosaic_global_303ppd_v3/lroc_wac_mosaic_global_303ppd_v3.tif";
export const reliefURL="https://huggingface.co/datasets/Biscut4Biscuit/mola-hrsc-baseline-cog/resolve/8ca463eca749c4e07deff19e17b2d1a181cf5de7/Mars_HRSC_MOLA_BlendDEM_Global_200mp_v2_cog.tif";
const root=resolve(process.env.ORBITES_COG || ".work/cog");
const archives={
  wac:{url:wacURL,first:128945506,last:510473712,id:"wac-v3-overview"},
  ctx:{url:ctxURL,first:727216206,last:1683574523,id:"mesa-v1-384m"},
  hrsc:{url:reliefURL,first:1206265218,last:3545753504,id:"hrsc-8ca463ec"},
};
const chunk=8*1024*1024;
const file=(a,i)=>resolve(root,a.id,String(i)+".part");
const length=(a,i)=>Math.min(chunk,a.last-a.first+1-i*chunk);

async function remote(url,start,n){
  const end=start+n-1;
  const r=await fetch(url,{headers:{Range:"bytes="+start+"-"+end},signal:AbortSignal.timeout(n>=chunk?90000:30000)});
  if(r.status!==206 || !r.headers.get("content-range")?.startsWith("bytes "+start+"-"+end+"/") ||
      Number(r.headers.get("content-length"))!==n) {
    await r.body?.cancel();
    throw Error("Invalid COG range "+r.status);
  }
  const bytes=Buffer.from(await r.arrayBuffer());
  if(bytes.length!==n) throw Error("Short COG range");
  return bytes;
}

// Optional local mirror of one overview, not the multi-terabyte source.
// Each chunk is installed atomically. An interrupted preload is resumable.
async function preload(a){
  const total=Math.ceil((a.last-a.first+1)/chunk);
  let next=0,done=0;
  await mkdir(dirname(file(a,0)),{recursive:true});
  async function worker(){
    while(next<total){
      const i=next++,n=length(a,i),dest=file(a,i);
      if((await stat(dest).catch(()=>null))?.size!==n){
        for(let retry=0;;retry++){
          try{
            const bytes=await remote(a.url,a.first+i*chunk,n);
            const tmp=dest+"."+process.pid+".tmp";
            await writeFile(tmp,bytes);
            await rename(tmp,dest);
            break;
          }catch(err){
            if(retry>=3) throw err;
            await new Promise(resolve=>setTimeout(resolve,1000*(retry+1)));
          }
        }
      }
      done++;
      if(done%10===0 || done===total) console.log(a.id,done,"/",total);
    }
  }
  await Promise.all(Array.from({length:6},worker));
}

export async function range(url,start,n,online=true){
  const a=Object.values(archives).find(a=>a.url===url && start>=a.first && start+n-1<=a.last);
  if(a){
    const data=Buffer.allocUnsafe(n);
    let offset=0;
    while(offset<n){
      const position=start+offset-a.first,i=Math.floor(position/chunk);
      const fd=await open(file(a,i),"r").catch(()=>null);
      if(!fd) break;
      try{
        const size=Math.min(n-offset,chunk-position%chunk);
        const {bytesRead}=await fd.read(data,offset,size,position%chunk);
        if(bytesRead!==size) break;
        offset+=size;
      }finally{await fd.close();}
    }
    if(offset===n) return data;
  }
  if(!online) throw Error("COG block not in local cache");
  return remote(url,start,n);
}

export async function directory(url,start,n,online=true){
  const id=url===ctxURL?"mesa-v1":url===reliefURL?"hrsc-8ca463ec":"wac-v3";
  const dest=resolve(root,id+"-"+start+".idx");
  const cached=await readFile(dest).catch(()=>null);
  if(cached?.length===n) return cached;
  const table=await range(url,start,n,online);
  await mkdir(root,{recursive:true});
  await writeFile(dest,table);
  return table;
}

if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url){
  for(const name of process.argv.slice(2)){
    if(!Object.hasOwn(archives,name)) throw Error("Expected ctx, wac or hrsc");
    if(name==="ctx") await directory(ctxURL,386095016,71940);
    else if(name==="wac") await directory(wacURL,1801318,21600);
    else await directory(reliefURL,3562,263340);
    await preload(archives[name]);
  }
}

const queue=[];
let active=0;
function pump(){
  while(queue.length && active<8){
    active++;
    const {job,resolve,reject}=queue.shift();
    job().then(resolve,reject).finally(()=>{active--;pump();});
  }
}
function schedule(job){
  return new Promise((resolve,reject)=>{queue.push({job,resolve,reject});pump();});
}

// Both sources are row-major BigTIFFs with 512² blocks, uint64 offsets
// and uint32 lengths. Coalesce neighbouring compressed blocks before I/O.
// Overlapping viewports reuse promises, including in-flight decompression.
export class Raster {
  cache=new Map();
  constructor(url,[width,height,offsets,counts],decode,limit=32){
    Object.assign(this,{url,width,height,offsets,counts,decode,limit});
    this.cols=Math.ceil(width/512);
    this.count=this.cols*Math.ceil(height/512);
  }

  async read(ids,online=true){
    this.index??=directory(this.url,this.offsets,this.count*12,online)
      .catch(error=>{this.index=null;throw error;});
    const table=await this.index;
    const groups=[],result=new Map(),jobs=[];
    const retain=(id,promise)=>{
      this.cache.delete(id);
      this.cache.set(id,promise);
      jobs.push(promise.then(block=>result.set(id,block)));
    };
    for(const id of [...ids].sort((a,b)=>a-b)){
      if(id<0 || id>=this.count) throw Error("Outside raster");
      if(this.cache.has(id)){retain(id,this.cache.get(id));continue;}
      const start=Number(table.readBigUInt64LE(8*id));
      const size=table.readUInt32LE(this.counts-this.offsets+4*id);
      if(!Number.isSafeInteger(start) || size>1048576) throw Error("Invalid COG block");
      let group=groups.at(-1);
      if(!group || start!==group.end+8 || start+size-group.first>2**21){
        group={first:start,parts:[]};
        groups.push(group);
      }
      group.end=start+size;
      group.parts.push({id,start,size});
    }
    for(const {first,end,parts} of groups){
      const raw=schedule(()=>end===first ? Promise.resolve(Buffer.alloc(0)) : range(this.url,first,end-first,online));
      for(const {id,start,size} of parts){
        const decoded=raw.then(bytes=>this.decode(bytes.subarray(start-first,start-first+size)))
          .catch(error=>{if(this.cache.get(id)===decoded) this.cache.delete(id);throw error;});
        retain(id,decoded);
      }
    }
    while(this.cache.size>this.limit) this.cache.delete(this.cache.keys().next().value);
    await Promise.all(jobs);
    return result;
  }
}
