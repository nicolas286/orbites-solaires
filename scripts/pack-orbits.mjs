// Preserve the original Horizons elements and their quantization. Only split
// their variable-length streams at body boundaries, without re-fitting them.
import { readFile, mkdir, writeFile } from "node:fs/promises";
import vm from "node:vm";
import { gunzipSync, gzipSync } from "node:zlib";
const original = await readFile("public/ephemerides.js","utf8");
const {meta,packed,dataOrder} = vm.runInNewContext(original+"\n({meta,packed,dataOrder})");
const source = gunzipSync(Buffer.from(packed,"base64"));
const extra = JSON.parse(await readFile(".work/moons/index.json","utf8"));
const systems = new Map();
let offset = 0;
for (const id of dataOrder) {
  const parent = id%100 === 99 ? 10 : Math.floor(id/100)*100+99;
  if (!systems.has(parent)) systems.set(parent,[]);
  const start = offset;
  for (let i=0; i<6*meta[id][5]; i++) {
    while (source[offset++] >= 128) {}
  }
  systems.get(parent).push({id, data:source.subarray(start,offset)});
}
if (offset!==source.length) throw Error("Découpage des éléments incorrect");
for (const {id} of extra) {
  const parent = Math.floor(id/100)*100+99;
  if (!systems.has(parent)) systems.set(parent,[]);
}
await mkdir("public/assets/orbits",{recursive:true});
for (const [parent,entries] of systems) {
  const vectors = extra.filter(m=>Math.floor(m.id/100)*100+99===parent);
  const elements = entries.map(({id})=>[id,...meta[id]]);
  const header = Buffer.from(JSON.stringify({parent,elements,vectors})+"\n");
  const chunks = [header,...entries.map(e=>e.data)];
  for (const {id} of vectors) chunks.push(await readFile(".work/moons/"+id+".dat"));
  const file = gzipSync(Buffer.concat(chunks),{level:9});
  await writeFile("public/assets/orbits/"+parent+".bin",file);
  console.log(parent,entries.length+vectors.length,file.length);
}
