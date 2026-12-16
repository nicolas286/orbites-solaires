import test from "node:test";
import assert from "node:assert/strict";
import { OrbitMotion } from "../public/earth/camera.js";
import { SpherePool, detailLevel } from "../public/system/geometry.js";
import { MapCache } from "../public/system/maps.js";
import { RenderResources } from "../public/system/resources.js";
import { FragmentField } from "../public/system/fragments.js";
import { Vector3 } from "../public/vendor/three.module.js";
import { pointsAtBelt } from "../public/asteroids/navigation.js";
import { AU } from "../public/vectors.js";
import { ringProfile, gapToRing } from "../public/system/ring-profiles.js";

test("Ceinture • cible du zoom sur un plan incliné et décentré", () => {
  const view = { right: [1,0,0], up: [0,.6,.8], fwd: [0,-.8,.6], z: 100/AU };
  const sun = [352,403];
  assert.equal(pointsAtBelt(view,sun,352,403),false);
  assert.equal(pointsAtBelt(view,sun,352,313),false);
  assert.equal(pointsAtBelt(view,sun,352,241),true);
  assert.equal(pointsAtBelt(view,sun,630,403),true);
  assert.equal(pointsAtBelt({...view,fwd:[0,-1,0]},sun,630,403),false);
});

test("Anneaux • limites, intervalles vides et cible de survol", () => {
  for (const [id,radius,km] of [[799,25559,51149],[899,24764,62933]]) {
    const system = ringProfile(id,radius);
    assert.equal(gapToRing(system,km/radius),0);
    assert.ok(gapToRing(system,(km-500)/radius) > 0);
    assert.ok(system.distance > km/radius && system.distance < system.limits[1]);
    assert.ok(gapToRing(system,system.distance) < system.size*3);
  }
  assert.ok(gapToRing(ringProfile(699,60268),1.986)>0);
});

test("Fragments • grille déterministe, deux niveaux de détail et mise en veille", () => {
  for (const ice of [false, true]) {
    let patches = 0;
    const sample = (field, x, z, size, count, random) => {
      patches++;
      for (let j = 0; j < count; j++)
        field.add(x * size, random(), z * size, .2, 0xaaaabb, random);
    };
    const grid = { size: 2, spanX: ice ? 2 : 0, spanZ: 2, count: 4, seed: 33, sample };
    const field = new FragmentField({ grid, ice, near: .9, far: 4, economy: true });
    const snapshot = () => field.layers.map(m => m.instanceMatrix.array.slice(0,16*m.count));
    const sun = new Vector3(1,0,0);
    const move = (z, opacity=1) => field.update(new Vector3(0,0,z),sun,opacity);
    move(0);
    const original = snapshot(), initial = patches;
    assert.ok(original.every(a => a.length > 0));
    move(.2);
    move(13,0);
    assert.equal(field.group.visible,false);
    assert.equal(patches,initial);
    move(-8);
    assert.notDeepEqual(snapshot(),original);
    move(0);
    assert.deepEqual(snapshot(),original);
    field.dispose();
  }
});

const renderer = {
  capabilities: { getMaxAnisotropy: () => 4 },
  extensions: { has: () => false },
};

test("Un changement de cible attend la fin de compilation avant de libérer le programme", async () => {
  let resolve;
  const compiling = new Promise((done) => { resolve = done; });
  const resources = new RenderResources({
    ...renderer,
    getRenderTarget: () => null,
    compileAsync: () => compiling,
  }, () => {});
  const actions = [];
  const model = {
    group: { removeFromParent: () => actions.push("detach") },
    dispose: () => actions.push("dispose"),
  };
  resources.warm(model.group);
  resources.retire(model);
  assert.deepEqual(actions, ["detach"]);
  resolve();
  await new Promise((done) => setImmediate(done));
  assert.deepEqual(actions, ["detach", "dispose"]);
});

test("Réutilisation des mipmaps 4K à distance et pendant la montée en 8K", () => {
  const cache = new MapCache(renderer, () => {});
  const requests = [];
  cache.load = ({ url }) => requests.push(url);
  const texture = { image: { width: 4096 }, dispose() {} };
  const profile = { id: 301, maxMap: 8192 };
  const uniforms = { albedo: {} };
  cache.items.set(cache.url(301, 4096), { texture, cost: 1 });
  cache.bytes = 1;
  for (const diameter of [240, 1600, 1700]) {
    assert.ok(cache.bind(profile, uniforms, 8, diameter));
    assert.equal(uniforms.albedo.value, texture);
  }
  assert.deepEqual(requests, ["./assets/system/301-8192.webp"]);
  cache.dispose();
});

test("Zoom après repos, molette en rafale, inversion et mouvement réduit", () => {
  const motion = new OrbitMotion();
  const t = motion.last + 5000;
  let z = 1;
  motion.zoom(z, 2.75, 0.1, 5, t);
  assert.equal(motion.stepZoom(t - 1, false), 1);
  z *= motion.stepZoom(t + 7, false);
  assert.ok(z > 1 && z < 1.12);
  assert.equal(motion.zoom(z, 3, 0.1, 5, t + 10), 5);
  motion.zoom(z, 0.5, 0.1, 5, t + 13);
  for (let i = 1; i < 80; i++) z *= motion.stepZoom(t + i * 17, false);
  assert.ok(Math.abs(z - 2.5) < 1e-10);
  assert.equal(motion.zoomLog, 0);
  motion.zoom(z, 0.01, 0.1, 5, t + 2000);
  assert.ok(Math.abs(z * motion.stepZoom(t + 2000, true) - 0.1) < 1e-10);
});

test("Maillages partagés, repli sans worker et libération unique", () => {
  const pool = new SpherePool(() => {});
  assert.equal(detailLevel(3000, false, true), 768);
  assert.equal(detailLevel(3000, false, false), 512);
  assert.equal(detailLevel(3000, true, true), 160);
  const a = pool.get(256);
  let count = 0;
  a.addEventListener("dispose", () => count++);
  pool.get(96);
  assert.equal(pool.get(256), a);
  assert.equal(count, 0);
  pool.dispose();
  pool.dispose();
  assert.equal(count, 1);
});

test("Cache commun, priorité aux textures visibles et annulation des demandes périmées", () => {
  const cache = new MapCache(renderer, () => {});
  const disposed = [];
  for (const key of ["earth/day", 301, 604]) {
    const texture = { dispose: () => disposed.push(key) };
    cache.items.set(cache.url(key, 2048), { texture, cost: 1 });
    cache.bytes++;
  }
  assert.equal(cache.url("earth/day", 2048), "./assets/earth/day-2k.webp");
  const ticket = new AbortController();
  cache.pending.set("stale", ticket);
  cache.get(301, 2048);
  cache.pinned.clear();
  cache.get("earth/day", 2048);
  cache.trim(2);
  assert.ok(ticket.signal.aborted);
  assert.deepEqual(disposed, [604]);
  cache.trim(0);
  assert.equal(cache.bytes, 1);
  cache.dispose();
  assert.deepEqual(disposed, [604, 301, "earth/day"]);
});
