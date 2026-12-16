import sharp from "sharp";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
const root = ".work/raw/",
  dir = "public/assets/system/";
await mkdir(dir, { recursive: true });
const inputs = {
  301: "lroc_color_poles_8k.tif",
  699: "8k_saturn.jpg",
  rings: "8k_saturn_ring_alpha.png",
  599: "8k_jupiter.jpg",
  499: "8k_mars.jpg",
  10: "8k_sun.jpg",
  799: "2k_uranus.jpg",
  899: "2k_neptune.jpg",
  venus: "4k_venus_atmosphere.jpg",
  801: "801-wms.png",
  titan: "titan.png",
};
for (const name of await readdir(root)) {
  if (/^\d{3}\.(png|tif)$/.test(name) && name !== "801.png") inputs[name.slice(0, 3)] = name;
  if (!name.endsWith(".rgb")) continue;
  const [id, width] = name.slice(0, -4).split("-").map(Number);
  await sharp(await readFile(root + name), { raw: { width, height: width / 2, channels: 3 } })
    .webp({ lossless: true, effort: 3 })
    .toFile(dir + id + "-dem-" + width + ".webp");
}
for (const [id, name] of Object.entries(inputs)) {
  const img = sharp(root + name);
  const { width } = await img.metadata();
  if (id === "rings") {
    await img
      .resize(4096, 4, { fit: "fill" })
      .webp({ lossless: true })
      .toFile(dir + "rings-4096.webp");
    continue;
  }
  const sizes = width < 2048 ? [width] : [2048, 4096, 8192].filter((w) => w <= width);
  const masked =
    ["199", "299", "502", "503", "504", "606", "801"].includes(id) || (id >= 701 && id <= 705);
  for (const w of sizes) {
    const raw = { width: w, height: w / 2, channels: 4 };
    const rgba = await img.clone().resize(w).toColourspace("srgb").ensureAlpha().raw().toBuffer();
    if (masked) {
      // Some source mosaics encode no-data as pure black instead of alpha.
      const mask = Buffer.alloc((w * w) / 2);
      for (let i = 0; i < mask.length; i++) {
        const j = i * 4;
        mask[i] =
          rgba[j] + rgba[j + 1] + rgba[j + 2] < 10 && !["299", "606", "801"].includes(id)
            ? 0
            : rgba[j + 3];
      }
      const soft = await sharp(mask, { raw: { width: w, height: w / 2, channels: 1 } })
        .blur(id >= 701 ? w / 46 : w / 210)
        .greyscale()
        .raw()
        .toBuffer();
      for (let i = 0; i < mask.length; i++) {
        // Preserve the boundary at 0.5. Fade through the observed side only.
        rgba[i * 4 + 3] = mask[i] < 128 ? 0 : 128 + Math.round(Math.max(0, soft[i] - 128));
      }
    }
    await sharp(rgba, { raw })
      .webp({ quality: 90, alphaQuality: 100 })
      .toFile(dir + id + "-" + w + ".webp");
    // Opaque colour only. Keep scientific masks and DEM lossless.
    if (!masked && w === 2048 && [10, 301, 499, 599, 699].includes(+id)) {
      let mip = rgba;
      for (let size = w; size >= 1; size /= 2) {
        if (size < w)
          mip = await sharp(mip, { raw: { width: size * 2, height: size, channels: 4 } })
            .resize(size, Math.max(1, size / 2), { fit: "fill" })
            .raw()
            .toBuffer();
        await writeFile(root + id + "-" + size + ".rgba", mip);
      }
    }
  }
  console.log(id, sizes);
}
