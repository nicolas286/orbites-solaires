import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PerspectiveCamera, Vector3 } from "three";
import { namedStars } from "../public/sky/names.js";
import { cameraFrame, decode, direction, panoramaIndex, projectStars, skyFrame } from "../public/sky/catalogue.js";
import { RAD } from "../public/vectors.js";

test("Hipparcos | les 50 repères précèdent les autres étoiles", () => {
  const bytes = readFileSync("public/assets/sky/hipparcos.bin");
  const stars = decode(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
  assert.equal(stars.power.length,98887);
  for (const column of [0,1]) assert.equal(new Set(namedStars.map(row=>row[column])).size,50);
  // Approximate J2000 positions. Allow proper motion and catalogue quantization.
  for (const [hip,ra,dec] of [[32349,101.287,-16.716],[91262,279.235,38.784],[11767,37.95,89.264]]) {
    const index=namedStars.findIndex(row=>row[0]===hip);
    const star=new Vector3().fromArray(stars.position,3*index);
    const ref=new Vector3(...direction(ra*RAD,dec*RAD));
    assert.ok(star.angleTo(ref)<.02*RAD);
  }
  assert.throws(()=>decode(new ArrayBuffer(7)));
});

test("Voie lactée | ascension droite croissante vers la gauche, pôle nord en haut", () => {
  const pixel=(ra,dec)=>panoramaIndex(...direction(ra*RAD,dec*RAD),360,180)/4;
  assert.equal(pixel(0,0),90*360+180);
  assert.equal(pixel(90.5,35.5),54*360+89);
  assert.equal(pixel(179.9,-35.5),125*360);
  assert.equal(pixel(180.1,-35.5),125*360+359);
});

test("Projection des noms | même visée que Three.js, indépendante de la translation", () => {
  const w=1120,h=680;
  const camera=new PerspectiveCamera(40,w/h,.1,500);
  camera.setViewOffset(w,h,41,-53,w,h);
  camera.rotateY(.65);
  camera.rotateX(.27);
  camera.updateMatrixWorld();
  const ray=new Vector3(.1,-.2,-1).normalize().applyQuaternion(camera.quaternion);
  const position=[...ray.toArray(),...ray.clone().negate().toArray()];
  const expected=ray.clone().project(camera);
  camera.position.set(6e9,-5e9,1e9);
  camera.updateMatrixWorld();
  const hits=[];
  const frame=cameraFrame(camera,w,h);
  projectStars({position,power:[1,1]},frame,(...args)=>hits.push(args));
  assert.equal(hits.length,1);
  assert.equal(hits[0][0],0);
  assert.ok(Math.abs(hits[0][1]-(expected.x+1)*w/2)<1e-8);
  assert.ok(Math.abs(hits[0][2]-(1-expected.y)*h/2)<1e-8);
  assert.ok(Math.abs(skyFrame({},w,h).f-frame.f)<1e-8);
});
