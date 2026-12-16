// Repack public scientific data for the browser. Inputs and credits in docs/ciel.md.
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { EXRLoader } from "three/addons/loaders/EXRLoader.js";
import { FloatType } from "three";
import sharp from "sharp";
import { namedStars } from "../public/sky/names.js";

const out = "public/assets/sky/";
await mkdir(out, { recursive: true });
const table = await readFile(".work/sky/hip.tsv", "utf8");
const rows = [];
for (const line of table.split("\n")) {
  const [hip,ra,dec,v,bv,pmRA,pmDE] = line.split("\t").map(parseFloat);
  if (!hip || !Number.isFinite(ra+dec+v) || v > 9.5) continue;
  // Propagate tangential proper motion from J1991.25 to the middle of 2025–31.
  const degrees = (2028.5 - 1991.25) / 3600000;
  const a = ra + (pmRA || 0) * degrees / Math.cos(dec * Math.PI / 180);
  const d = dec + (pmDE || 0) * degrees;
  rows.push({a,d,v,bv: Number.isFinite(bv) ? bv : .55,hip});
}
rows.sort((a,b) => a.v-b.v);
if (rows.length<70000 || rows[0].hip!==32349) throw Error("Catalogue Hipparcos incomplet");
for (let i=0; i<namedStars.length; i++) {
  const index = rows.findIndex(row => row.hip === namedStars[i][0]);
  if (index<i || rows[index].v > 3.2) throw Error("Étoile manquante " + namedStars[i][1]);
  rows.splice(i,0,...rows.splice(index,1));
}
const bytes = Buffer.alloc(rows.length * 6);
for (const [i,{a,d,v,bv}] of rows.entries()) {
  bytes.writeUInt16LE(Math.round(a/360*65536)&65535,i*6);
  bytes.writeInt16LE(Math.round(d/90*32767),i*6+2);
  bytes[i*6+4] = Math.round((v+2)*20);
  bytes[i*6+5] = Math.max(0, Math.min(255,Math.round((bv+.5)*100)));
}
await writeFile(out+"hipparcos.bin",bytes);
console.log("Hipparcos",rows.length,bytes.length);

const exr = await readFile(".work/sky/milkyway_2020_4k.exr");
const {width,height,data} = new EXRLoader().setDataType(FloatType).parse(
  exr.buffer.slice(exr.byteOffset,exr.byteOffset+exr.byteLength));
if (data.length !== width*height*4) throw Error("EXR inattendu");
// Convert the HDR radiance to a low-contrast display layer. Three's EXR
// buffer starts at the south pole, the output raster starts at the north.
const rgb = Buffer.alloc(width*height*3);
for (let y=0;y<height;y++) {
  for (let x=0;x<width;x++) {
    const source = ((height-y-1)*width+x)*4;
    for (let k=0;k<3;k++) {
      const radiance = Math.max(0,data[source+k]);
      rgb[(y*width+x)*3+k] = Math.round(Math.min(255,58*Math.log1p(52*radiance)));
    }
  }
}
for (const w of [1024,4096]) {
  const info = await sharp(rgb,{raw:{width,height,channels:3}}).resize(w)
    .webp({quality:w===4096?82:90}).toFile(out+"milkyway-"+w+".webp");
  console.log(w,info.size);
}
