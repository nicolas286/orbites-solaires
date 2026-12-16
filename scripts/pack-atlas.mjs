// Split the classic 2D assets without changing the order of the source sheet.
import { readFile, mkdir, writeFile } from "node:fs/promises";
import vm from "node:vm";
import sharp from "sharp";
import { bodies } from "../public/astronomy.js";
const maps = vm.runInNewContext(await readFile("public/textures.js","utf8")+"\ntextureData");
const sheet = sharp("public/reperes.webp");
const groups = {};
for (const [i,b] of bodies.entries()) {
  if (b.asteroid || b.approximateShape) continue;
  const key = b.moon ? b.parent : 10;
  const group = groups[key] ??= {textures:{},icons:{}};
  if (maps[b.id]) group.textures[b.id]=maps[b.id];
  const icon = await sheet.clone().extract({
    left:(i%8)*96,top:Math.floor(i/8)*96,width:96,height:96,
  }).webp({lossless:true}).toBuffer();
  group.icons[b.id]=icon.toString("base64");
}
groups[10].textures[-1]=maps[-1];
await mkdir("public/assets/atlas",{recursive:true});
for (const [key,group] of Object.entries(groups))
  await writeFile("public/assets/atlas/"+key+".json",JSON.stringify(group));
