import { copyFile, mkdir } from "node:fs/promises";

const dir = "public/vendor";
await mkdir(dir, { recursive: true });
for (const name of ["three.core.js", "three.module.js"]) {
  await copyFile("node_modules/three/build/" + name, dir + "/" + name);
}
await copyFile("node_modules/three/LICENSE", dir + "/three-LICENSE.txt");
