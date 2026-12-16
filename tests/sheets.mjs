import sharp from "sharp";
import { existsSync } from "node:fs";
const groups = [
  [301, 699, 599, 499, 10, 199, 299, 399, 799, 899],
  [401, 402, 501, 502, 503, 504, 601, 602, 603, 604, 605],
  [606, 607, 608, 705, 701, 702, 703, 704, 801, 802],
];
const dir = "test-results/system/";
for (const [i, ids] of groups.entries()) {
  const layers = [];
  for (const [row, id] of ids.entries()) {
    for (const [col, suffix] of ["", "-pole", "-night", "-near"].entries()) {
      const path = dir + id + suffix + ".png";
      if (!existsSync(path)) continue;
      const input = await sharp(path)
        .extract({ left: 0, top: 65, width: 1060, height: 656 })
        .resize(304)
        .png()
        .toBuffer();
      layers.push({ input, top: row * 190, left: col * 306 });
    }
  }
  if (layers.length)
    await sharp({
      create: { width: 1224, height: ids.length * 190, channels: 3, background: "#102334" },
    })
      .composite(layers)
      .jpeg({ quality: 90 })
      .toFile(dir + "sheet-" + i + ".jpg");
}
