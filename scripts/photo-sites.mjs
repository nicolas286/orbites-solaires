// Seed the HD neighbourhood of local landmarks for the offline cache.
import {config} from "../public/system/profiles.js";
import {photoTile,parseTile} from "../public/terrain/photo-grid.js";
import {loadPhoto} from "./photos.mjs";

const id=Number(process.argv[2]??301);
if(![301,499].includes(id)) throw Error("Expected 301 or 499");
const keys=new Set();
for(const [,lon,lat] of config({id}).sites){
  const u=(lon+180)/360,v=(90-lat)/180;
  const {width,height}=parseTile(photoTile(id,1,u,v));
  for(let dy=-2;dy<=2;dy++) for(let dx=-2;dx<=2;dx++)
    keys.add(photoTile(id,1,u+dx/width,v+dy/height));
}
let count=0;
const queue=keys.values();
async function worker(){
  for(const key of queue){
    for(let i=0;;i++){
      try {
        const page=await loadPhoto(key,false,true);
        if(!page.persistent || !page.bytes.length) throw Error(key);
        break;
      } catch(error) {
        if(i>=2) throw error;
        await new Promise(resolve=>setTimeout(resolve,1500));
      }
    }
    if(++count%10===0 || count===keys.size) console.log(count+"/"+keys.size);
  }
}
await Promise.all([worker(),worker(),worker()]);
