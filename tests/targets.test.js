import test from "node:test";
import assert from "node:assert/strict";
import { Group, Mesh, PerspectiveCamera, SphereGeometry } from "../public/vendor/three.module.js";
import { SkyTargets } from "../public/system/targets.js";
import { depthScale } from "../public/system/neighbours.js";
import { byId } from "../public/astronomy.js";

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
