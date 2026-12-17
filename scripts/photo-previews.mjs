// Generate only the overview, using local CTX or WAC archives.
// The same atomic cache as the HTTP server makes interrupted runs resumable.
import {columns,grid} from "../public/terrain/photo-grid.js";
import {loadPhoto} from "./photos.mjs";

const body=Number(process.argv[2]??499);
if(![301,499].includes(body)) throw Error("Expected 301 or 499");
const {height}=grid(body,0);
const keys=[];
for(let y=0;y<height;y++)
  for(let x=0;x<columns(height,y);x++) keys.push(body+"/0/"+x+"-"+y);
const start=performance.now();
let next=0,done=0,bytes=0;
async function worker(){
  while(next<keys.length){
    const key=keys[next++];
    for(const eco of [false,true]){
      const page=await loadPhoto(key,eco,false);
      if(!page?.persistent) throw Error(key+" · index incomplets, lancer npm run cache:frames");
      bytes+=page.bytes.length;
    }
    if(++done%50===0 || done===keys.length)
      console.log(done+"/"+keys.length,Math.round(bytes/1e6)+" MB",Math.round((performance.now()-start)/1000)+" s");
  }
}
await Promise.all([worker(),worker(),worker()]);
