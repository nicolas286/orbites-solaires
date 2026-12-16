// New Horizons PIA11707 and PIA19866. The unmapped south is black. Preserve
// isolated dark terrain by masking only the margin connected to the bottom.
import sharp from "sharp";
const id = process.argv[2] === "charon" ? 901 : 999;
const {data, info:{width, height}} = await sharp(id === 901 ? ".work/charon.jpg" : ".work/pluto.jpg")
  .ensureAlpha().raw().toBuffer({resolveWithObject:true});
for (let x=0; x<width; ++x) {
  for (let y=height-1; y>height/2; --y) {
    const k=4*(y*width+x);
    if (Math.max(data[k], data[k+1], data[k+2])>30) break;
    data[k+3]=0;
  }
}
for (const size of [512,2048,4096]) {
  const path="public/assets/system/"+(size===512?"small/":"");
  await sharp(data,{raw:{width,height,channels:4}}).resize(size)
    .webp({quality:91}).toFile(path+id+"-"+size+".webp");
}
