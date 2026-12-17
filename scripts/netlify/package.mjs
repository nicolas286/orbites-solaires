// Assemble a standalone CLI snapshot. No upload or changes to the local public/ tree.
import {cp,mkdtemp,mkdir,readFile,writeFile,stat} from "node:fs/promises";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {execFileSync} from "node:child_process";
import {elevationTile} from "../elevation.mjs";
import {windowAt} from "../../public/terrain/hrsc/grid.js";
import {photoVersion} from "../../public/terrain/photo-grid.js";
import "../vendor.mjs";

const stage=await mkdtemp(join(tmpdir(),"orbites-terrain-"));
const runtime=join(stage,"runtime");
const root=join(stage,"public","terrain");
const json='{"name":"orbites-terrain","private":true,"type":"module"}';
const sharp=JSON.parse(await readFile("package.json","utf8")).devDependencies.sharp;
await mkdir(runtime);
await writeFile(join(stage,"package.json"),json);
await writeFile(join(runtime,"package.json"),json);
execFileSync(process.execPath,[process.env.npm_execpath,"install","--prefix",runtime,
  "--os=linux","--cpu=x64","--libc=glibc","--ignore-scripts","--no-audit","--no-fund","sharp@"+sharp],
  {stdio:"inherit"});
await cp("public",join(stage,"public"),{recursive:true});
await cp("scripts/netlify/terrain.mjs",join(stage,"netlify/functions/terrain.mjs"));
const config=(await readFile("netlify.toml","utf8")).replace('  command = "npm run build"','');
const robots=process.argv.includes("--preview")?'    X-Robots-Tag = "noindex, nofollow"':'';
await writeFile(join(stage,"netlify.toml"),config+"\n"+robots+
  '\n[functions.terrain]\n  included_files = ["runtime/**","!public/**"]\n  node_bundler = "esbuild"\n');
for(const f of ["scripts/photos.mjs","scripts/ctx-worker.mjs","scripts/ctx-bands.mjs",
  "scripts/ctx-frames.mjs","scripts/cog.mjs","scripts/photo-cog.mjs","scripts/elevation.mjs",
  "public/terrain/ctx-grid.js","public/terrain/hrsc/grid.js","public/terrain/photo-grid.js"])
  await cp(f,join(runtime,f));

await writeFile(join(root,"photos.json"),'{"enabled":true,"relief":true}');
// Only pre-rendered public image keys. Never include a raw dataset or a working directory.
for(const body of [499,301]) for(const mode of ["","eco"]) for(const level of [0,1]){
  const key=join(photoVersion(body,level),mode,String(body),String(level));
  const from=join(process.env.ORBITES_PHOTOS||".work/photos",key);
  if(!(await stat(from).catch(()=>null))?.isDirectory()) continue;
  await cp(from,join(root,"photos",key),{recursive:true,filter:async path=>{
    const info=await stat(path);
    return info.isDirectory() || (info.isFile() && /[\\/]\d+-\d+\.webp$/.test(path) && info.size>0);
  }});
}
const grids=join(root,"elevation/v1");
await mkdir(grids,{recursive:true});
for(const [lon,lat] of [[-12.21,28.48],[-62,79.7],[-70,-11.5],[-133.8,18.65],[-76,-10]]){
  const site=windowAt(lon,lat);
  const [x,y]=site.name.split("-").map(Number);
  try{
    await writeFile(join(grids,site.name+".bin"),await elevationTile(x,y,false));
  }catch(error){
    if(error.message!=="COG block not in local cache") throw error;
    console.log("Relief à la demande",site.name);
  }
}
console.log(stage);
