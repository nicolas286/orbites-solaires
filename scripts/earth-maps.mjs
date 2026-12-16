// Source files and attribution in README. Run with node scripts/earth-maps.mjs.
import { mkdir } from "node:fs/promises";
import sharp from "sharp";

const dir = "public/assets/earth";
await mkdir(dir, { recursive: true });
for (const k of [2, 4, 8]) {
  const width = k * 1024;
  const source = (name) => sharp(".work/" + name).resize(width);
  const output = (name) => dir + "/" + name + "-" + k + "k.webp";
  await source("daymap.jpg").webp({ quality: 90 }).toFile(output("day"));
  if (k === 8) break;
  await source("nightmap.jpg").webp({ quality: 94 }).toFile(output("night"));
  await source("clouds.jpg").greyscale().webp({ quality: 87 }).toFile(output("clouds"));
  // Normal Z is constant. Pack normal X/Y, water and inverse elevation.
  // Keep alpha >= 128 to limit quantization during browser premultiplication.
  const normal = await source("normal_map.tif").raw().toBuffer();
  const water = await source("specular_map.tif").greyscale().raw().toBuffer();
  const height = await source("topography.tif").greyscale().raw().toBuffer();
  const terrain = Buffer.alloc(water.length * 4);
  for (let i = 0; i < water.length; i++) {
    terrain[4 * i] = normal[3 * i];
    terrain[4 * i + 1] = normal[3 * i + 1];
    terrain[4 * i + 2] = water[i];
    terrain[4 * i + 3] = 255 - Math.round(height[i] * 127 / 255);
  }
  await sharp(terrain, { raw: { width, height: width / 2, channels: 4 } })
    .webp({ lossless: true }).toFile(output("terrain"));
}
