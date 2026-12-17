import {Worker,isMainThread,parentPort} from "node:worker_threads";
import {ctxDetail} from "./ctx-bands.mjs";

// Keep the local HTTP server responsive while computing a new exposure
// pyramid. Two jobs bound the memory used by full-size floating point bands.
const waiting=[],idle=[];
let running=0;

if(!isMainThread) parentPort.on("message",({image,labels,n,level})=>{
  const result=ctxDetail(image,labels,n,level);
  parentPort.postMessage(result,[result.buffer]);
});

function pump(){
  while(waiting.length && running<2){
    const job=waiting.shift();
    const worker=idle.pop()??new Worker(new URL(import.meta.url),{execArgv:[]});
    running++;
    worker.ref();
    const fail=err=>{
      running--;
      job.reject(err);
      pump();
    };
    worker.once("error",fail);
    worker.once("message",result=>{
      worker.off("error",fail);
      running--;
      idle.push(worker);
      worker.unref();
      job.resolve(Buffer.from(result.buffer,result.byteOffset,result.byteLength));
      pump();
    });
    const {image,labels}=job.data;
    worker.postMessage(job.data,[image.buffer,labels.buffer]);
  }
}

export function processFrames(image,labels,n,level){
  return new Promise((resolve,reject)=>{
    waiting.push({data:{image,labels,n,level},resolve,reject});
    pump();
  });
}
