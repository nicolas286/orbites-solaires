// Requires the optional local COG mirror. Never makes a network request.
import {readFileSync} from "node:fs";
import {gunzipSync,zstdDecompressSync} from "node:zlib";
import assert from "node:assert/strict";
import {hrsc} from "../public/terrain/hrsc/sites.js";
import {windowAt,extent,pixel,width,height} from "../public/terrain/hrsc/grid.js";
import {elevations,elevationTile} from "../scripts/elevation.mjs";
import {reliefURL,Raster} from "../scripts/cog.mjs";

for(const s of hrsc){
  const area=windowAt(s.west+s.span/2,s.north-s.span/2);
  const samples=await elevations(area,false);
  const old=gunzipSync(readFileSync("public/terrain/hrsc/"+s.name+".bin"));
  const v=new Int16Array(old.buffer,old.byteOffset,1024*1024);
  const left=Math.round((s.west+180)/pixel)-area.left;
  const top=Math.round((90-s.north)/pixel)-area.top;
  for(let i=0;i<v.length;i++){
    if(i%1024) v[i]+=v[i-1];
    const x=left+i%1024,y=top+Math.floor(i/1024);
    assert.equal(v[i],samples[y*extent+x]);
  }
  console.log(s.name,v.length,"identical heights");
}
for(const [lon,lat] of [[0,0],[179.999,0],[-179.999,0],[89,89.999],[-30,-89.999],[134,74]]){
  const area=windowAt(lon,lat);
  const start=performance.now();
  const encoded=await elevationTile(...area.name.split("-").map(Number),false);
  const raw=gunzipSync(encoded);
  assert.equal(raw.length,extent**2*2);
  console.log(lon,lat,area.name,encoded.length,Math.round(performance.now()-start),"ms");
}
if(process.argv.includes("--full")){
  const dem=new Raster(reliefURL,[width,height,3562,179122],b=>{
    const data=zstdDecompressSync(b,{maxOutputLength:524288});
    assert.equal(data.length,524288);
    return true;
  });
  for(let i=0;i<dem.count;i+=48)
    await dem.read(Array.from({length:Math.min(dem.count-i,48)},(_,j)=>i+j),false);
  console.log(dem.count,"HRSC blocks decoded locally");
}
