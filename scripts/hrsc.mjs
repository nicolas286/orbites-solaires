// Fergason, Hare & Laura (2018), USGS HRSC/MOLA v2.
// Elevation extracts distributed independently under CC BY-SA 3.0 IGO.
import {mkdir,writeFile} from "node:fs/promises";
import {gzipSync} from "node:zlib";
import {createHash} from "node:crypto";

const url="https://asc-pds-services.s3.us-west-2.amazonaws.com/mosaic/Mars/HRSC_MOLA_Blend/Mars_HRSC_MOLA_BlendDEM_Global_200mp_v2.tif";
const pixel=.003374120830641, width=106694, origin=854272;
const n=1024, dir="public/terrain/hrsc";
const sites=[["melas",-76.18,-10.7],["valles",-70,-10.7],["crater",-63.6,-17.63],["olympus",-133.8,18.65]];
const hashes={
  melas:"9f05aea8cf0683f993f8ab738779a006a2b40dda22961d0271bdc27876e953cd",
  valles:"c97be83ddc519acb4eb3a2be4b949ebdcadc7376413d80f32be8d733164dd17a",
  crater:"cb87dd575ac198ddb086fa0c4bcd22b07dfa927f0f7c272f3d321995a0f3f964",
  olympus:"93d839fd579ad6c780e4c42077be7fbea5703ee428f2807b8fe4529e01d84127",
};
const manifest=[];
await mkdir(dir,{recursive:true});
for(const latitude of new Set(sites.map(s=>s[2]))){
  const row=Math.round((90-latitude)/pixel)-n/2;
  const tiles=sites.filter(s=>s[2]===latitude).map(([name,lon])=>({
    name,col:Math.round((180+lon)/pixel)-n/2,data:Buffer.alloc(n*n*2),
  }));
  // The TIFF has one uncompressed strip per row. Read bounded continuous
  // bands once per latitude, retaining only the requested longitude windows.
  for(let i=0;i<n;i+=256) {
    const start=origin+(row+i)*width*2,count=256*width*2;
    const r=await fetch(url,{headers:{Range:"bytes="+start+"-"+(start+count-1)},signal:AbortSignal.timeout(90000)});
    if(r.status!==206 || r.headers.get("content-range")!=="bytes "+start+"-"+(start+count-1)+"/11384463908")
      throw Error("Unexpected USGS dataset");
    const b=Buffer.from(await r.arrayBuffer());
    for(const {col,data} of tiles) for(let j=0;j<256;j++)
      b.copy(data,(j+i)*n*2,(j*width+col)*2,(j*width+col+n)*2);
  }
  for(const {name,col,data} of tiles){
    if(createHash("sha256").update(data).digest("hex")!==hashes[name]) throw Error("Unexpected HRSC data "+name);
    for(let i=n*n-1;i>=0;i--){
      const v=data.readInt16LE(2*i);
      if(v< -8500 || v>22500) throw Error("Invalid HRSC elevation");
      if(i%n) data.writeUInt16LE((v-data.readInt16LE(2*i-2))&65535,2*i);
    }
    await writeFile(dir+"/"+name+".bin",gzipSync(data,{mtime:0}));
    manifest.push({name,west:col*pixel-180,north:90-row*pixel,span:n*pixel});
    await writeFile(dir+"/sites.js","export const hrsc = "+JSON.stringify(manifest,null,2)+";\n");
  }
}
