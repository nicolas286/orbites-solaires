// Compact versions of the same mosaics, coverage masks and elevation fields.
// Build from the checked-in assets only. No raw mission files are required.
import sharp from "sharp";
import { mkdir } from "node:fs/promises";
import { bodies } from "../public/astronomy.js";
import { config } from "../public/system/profiles.js";

const dir = "public/assets/system/";
await mkdir(dir + "small", { recursive: true });

async function reduce(name, source, lossless = false) {
  const img = sharp(source).resize(512);
  await img
    .webp({ quality: 90, alphaQuality: 100, lossless })
    .toFile(dir + "small/" + name + "-512.webp");
}

for (const b of bodies) {
  const p = config(b);
  if (b.id === 399 || !p.maxMap) continue;
  await reduce(p.id, dir + p.id + "-" + Math.min(p.maxMap, 2048) + ".webp");
  if (p.dem && p.dem[2] > 512) await reduce(p.id + "-dem", dir + p.id + "-dem-2048.webp", true);
}
for (const name of ["venus", "titan"]) await reduce(name, dir + name + "-2048.webp");
for (const name of ["day", "clouds", "terrain", "night"]) {
  await reduce(name, "public/assets/earth/" + name + "-2k.webp", name === "terrain");
}
