import {pathToFileURL} from "node:url";
import {resolve} from "node:path";
process.env.ORBITES_COG="/tmp/orbites-cog";
const load=name=>import(pathToFileURL(resolve("runtime",name)).href);
const result=(data,status,type,cache=false)=>new Response(data,{
  status,headers:{"Content-Type":type,"X-Content-Type-Options":"nosniff",
  "Cache-Control":cache?"public,max-age=604800":"no-store",
  "Netlify-CDN-Cache-Control":cache?"public,s-maxage=2592000,durable":"no-store"}
});
export default async function terrain(req){
  const path=new URL(req.url).pathname;
  const photo=/^\/terrain\/photos\/(v[234])\/(eco\/)?(\d{3}\/[01]\/\d{1,3}-\d{1,3})\.webp$/.exec(path);
  const relief=/^\/terrain\/elevation\/v1\/(0|[1-9]\d{0,2})-(0|[1-9]\d{0,2})\.bin$/.exec(path);
  try{
    if(photo){
      const {parseTile,photoVersion}=await load("public/terrain/photo-grid.js");
      const tile=parseTile(photo[3]);
      if(tile && photoVersion(tile.body,tile.level)===photo[1]){
        // The CDN caches each URL. Only encode the variant being requested.
        const {makePhoto,encodePhoto}=await load("scripts/photos.mjs");
        const {image,persistent}=await makePhoto(tile);
        const bytes=await encodePhoto(image,!!photo[2]);
        return result(bytes.length?bytes:null,bytes.length?200:204,"image/webp",persistent);
      }
    }else if(relief){
      const {reliefWindow}=await load("public/terrain/hrsc/grid.js");
      const x=+relief[1],y=+relief[2];
      if(reliefWindow(x,y)){
        const {elevationTile}=await load("scripts/elevation.mjs");
        return result(await elevationTile(x,y,true),200,"application/octet-stream",true);
      }
    }
    return result(null,404,"text/plain");
  }catch(error){
    console.error("Terrain",path,error);
    return result(null,204,"application/octet-stream");
  }
}
export const config={path:["/terrain/photos/*","/terrain/elevation/v1/*"],method:"GET",preferStatic:true};
