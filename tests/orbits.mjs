import { readFile } from "node:fs/promises";
import { readOrbits, planets } from "../public/astronomy.js";
export const readAsset = path=>readFile("public/assets/"+path);
export async function allOrbits() {
  const keys=[10,...planets.filter(b=>b.sats.length).map(b=>b.id),"belt","kuiper","comets",999];
  await Promise.all(keys.map(id=>readOrbits(id,readAsset)));
}
