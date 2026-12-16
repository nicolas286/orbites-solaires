import test from "node:test";
import assert from "node:assert/strict";
import { Group, Mesh, PerspectiveCamera, SphereGeometry } from "../public/vendor/three.module.js";
import { SkyTargets, solarSegment } from "../public/system/targets.js";
import { depthScale, Neighbours } from "../public/system/neighbours.js";
import { byId, bodies, len, sun, solve, RAD } from "../public/astronomy.js";
import { focal } from "../public/earth/camera.js";
import { visualRadius } from "../public/system/profiles.js";
import { solarExposure } from "../public/system/solar-optics.js";
import { allOrbits } from "./orbits.mjs";

test("Soleil • le centre lumineux reste dans le croissant visible", () => {
  assert.equal(solarSegment(-1).fraction, 0);
  assert.equal(solarSegment(0).fraction, .5);
  assert.equal(solarSegment(1).fraction, 1);
  let previous = 0;
  for (let i = -999; i < 1000; i++) {
    const height = i/1000;
    const { fraction, offset } = solarSegment(height);
    assert.ok(fraction > previous && fraction < 1);
    assert.ok(offset > Math.max(0, -height) && offset < 1);
    assert.ok(Math.abs(fraction + solarSegment(-height).fraction - 1) < 1e-12);
    previous = fraction;
  }
});

test("Soleil • le zoom supprime progressivement les reflets avant le gros plan", () => {
  for (const side of [390,800,1440]) {
    let previous = 1;
    for (let r = 0; r <= side * .32; r++) {
      const current = solarExposure(r,side);
      assert.ok(current <= previous && previous - current < .025);
      if (r <= side * .02) assert.equal(current, 1);
      if (r >= side * .22) assert.equal(current, 0);
      previous = current;
    }
  }
});

test("Soleil • le diamètre angulaire survit à la compression de profondeur depuis chaque astre", async () => {
  await allOrbits();
  solve(Date.UTC(2026,11,16,6));
  const camera = new PerspectiveCamera(40, 1, .1, 500);
  // Exercise the real frustum, LOD and depth compression with fallback meshes.
  const neighbours = new Neighbours({
    create: () => ({group:new Group()}), maps:{bind:()=>false}, retire() {},
  });
  for (const body of bodies) {
    if (body === sun) continue;
    const distance = len(body.xyz);
    camera.position.fromArray(body.xyz).normalize().multiplyScalar(5);
    camera.lookAt(0,0,0);
    camera.updateMatrixWorld();
    neighbours.update(body, camera, focal(800), {}, {}, 2, .65);
    const source = neighbours.entries.get(sun);
    assert.ok(source?.root.visible,body.name);
    const angle = 2 * Math.asin(source.root.scale.x / source.root.position.distanceTo(camera.position));
    const expected = 2 * Math.asin(695700 / (distance + 5 * visualRadius(body)));
    assert.ok(Math.abs(angle - expected) < 1e-10, body.name);
    if (body.id === 399) assert.ok(Math.abs(angle / RAD - .5414) < .001);
  }
  neighbours.release();
});

test("Saturne • la partie la plus proche des anneaux reste derrière Mimas", () => {
  const edge = (185539 - 60268 * 2.32) / 198.2;
  for (const distance of [2, 13, 35]) {
    const factor = depthScale(edge, distance);
    assert.ok(edge * factor > distance + 1);
    assert.ok(factor > 0 && factor < 1);
  }
});

test("Clic 3D • une occultation complète masque la planète et son nom", () => {
  const camera = new PerspectiveCamera(40, 1, 0.1, 500);
  camera.position.z = 4;
  camera.updateMatrixWorld();
  const group = new Group();
  const mesh = new Mesh(new SphereGeometry(1, 16, 8));
  group.add(mesh);
  group.updateMatrixWorld();
  const dot = mesh.clone();
  dot.position.z = -4;
  dot.scale.setScalar(0.2);
  dot.updateMatrixWorld();
  const neighbours = { entries: new Map([[byId[399], { root: { visible: true }, dot }]]) };
  const targets = new SkyTargets();
  const refresh = () => targets.update(camera, 600, 600, byId[301], { group }, neighbours);
  refresh();
  assert.equal(targets.visible.length, 0);
  assert.equal(targets.pick(300, 300, true).id, 301);
  dot.position.x = 2.6;
  dot.updateMatrixWorld();
  refresh();
  assert.equal(targets.visible.length, 1);
  const { x, y } = targets.visible[0];
  assert.equal(targets.pick(x, y, false).id, 399);
  assert.equal(targets.pick(10, 10, true), null);
  dot.position.set(0, 0, 2);
  dot.updateMatrixWorld();
  refresh();
  assert.equal(targets.pick(300, 300, false).id, 399);
  mesh.geometry.dispose();
  mesh.material.dispose();
});
