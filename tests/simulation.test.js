import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { allOrbits } from "./orbits.mjs";
import {
  byId,
  bodies,
  solve,
  dot,
  len,
  cross,
  minus,
  RAD,
  DAY,
  start,
  stop,
} from "../public/astronomy.js";
import { SimulationClock } from "../public/clock.js";
import { interpolatePose } from "../public/camera.js";
import { earthBasis, north, radius, sunDirection } from "../public/earth/orientation.js";
import { approach, distanceInRadii, entryPose, OrbitMotion, maxScale } from "../public/earth/camera.js";
import { config, basis, visualRadius } from "../public/system/profiles.js";
import { blockers, totalEclipse } from "../public/system/eclipses.js";
import sharp from "sharp";

await allOrbits();
const earth = byId[399];
const near = (x, y, eps = 1e-9) => assert.ok(Math.abs(x - y) < eps, x + " vs " + y);
function checkPose({ right, up, fwd }) {
  for (const axis of [right, up, fwd]) near(len(axis), 1);
  near(dot(right, up), 0);
  near(len(minus(cross(right, up), fwd)), 0);
}

test("80 profils • axes, orbites rétrogrades et rotation synchrone", () => {
  for (const ms of [start, Date.UTC(2026, 2, 20, 13), stop]) {
    solve(ms);
    for (const b of bodies) {
      const p = config(b);
      assert.equal(p.id, b.id);
      assert.ok(visualRadius(b) > 0);
      checkPose(entryPose(b));
      const [x, y, z] = basis(b, ms);
      checkPose({ right: x, up: y, fwd: z });
      if (b.moon && !p.tumble) near(dot(x, b.rel) / len(b.rel), -1);
      const limit = maxScale(800, p);
      near(distanceInRadii(800, limit * p.radius), 1 + p.clearance);
    }
  }
  assert.ok(byId[801].orbit.N[2] < 0);
  assert.ok(config(byId[799]).spin[3] < 0 && config(byId[299]).spin[3] < 0);
  near((config(byId[199]).spin[3] * byId[199].period) / 360, 1.5, 0.001);
});

test("Éclipses • Terre, Lune et Encelade, avec rayons physiques", () => {
  solve(Date.parse("2026-03-03T11:33Z"));
  assert.ok(totalEclipse(byId[301]));
  solve(Date.parse("2026-08-12T17:46Z"));
  const [moon] = blockers(earth);
  near(moon.r, 1737.4 / 6378.137);
  assert.ok(!totalEclipse(earth));
  solve(Date.parse("2026-12-14T09:36Z"));
  assert.ok(totalEclipse(byId[602]));
  solve(Date.parse("2026-03-20T13:00Z"));
  assert.equal(blockers(byId[602]).length, 0);
});

test("Relief décodé • sommet d’Olympus Mons et Valles Marineris", async () => {
  const { data, info } = await sharp("public/assets/system/499-dem-4096.webp")
    .raw()
    .toBuffer({ resolveWithObject: true });
  const at = (lon, lat) => {
    const x = Math.floor(((180 + lon) * info.width) / 360);
    const y = Math.floor(((90 - lat) * info.height) / 180);
    const i = (x + y * info.width) * info.channels;
    return -9 + (31 * (16 * data[i] + data[i + 1] / 17)) / 4095;
  };
  assert.ok(at(-133.8, 18.65) > 19);
  assert.ok(at(-70, -11.5) < -4);
  assert.ok(at(-70, -14) - at(-70, -11.5) > 7);
});

test("JPL • 80 corps, bornes temporelles et positions de référence en kilomètres", () => {
  assert.equal(bodies.length, 80);
  for (const t of [start, stop]) {
    solve(t);
    for (const b of bodies) {
      assert.ok(b.xyz.every(Number.isFinite));
      if (b.parent) near(len(minus(b.xyz, byId[b.parent].xyz)), len(b.rel), 0.00001);
    }
  }
  solve(start);
  near(len(minus(earth.xyz, [-26732720.56017945, 144658185.97269315, -7640.800003763216])), 0, 0.001);
  near(len(minus(byId[301].rel, [152118.43184064, -348772.02419237, -30663.2376788])), 0, 0.001);
});

test("Ceinture • échantillons Horizons, identifiants et sous-ensemble de la carte", async () => {
  const belt = await readFile("public/assets/asteroids/belt.bin");
  assert.equal(belt.length, 100000 * 12);
  assert.deepEqual(await readFile("public/assets/asteroids/overview.bin"), belt.subarray(0, 2048 * 12));
  assert.equal(new Set(bodies.map(b=>b.id)).size, bodies.length);
  assert.equal(byId[10].name, "Soleil");
  solve(Date.UTC(2025,0,2)-69184);
  near(len(minus(byId[2000001].xyz, [326635441.1653781, -294604422.3199804, -69497748.2530297])), 0, .001);
  solve(Date.UTC(2029,8,18)-69184);
  near(len(minus(byId[2000010].xyz, [477778322.0835251, -83575151.73971702, 29840841.88977887])), 0, .001);
});

test("Horizons • Pluton et Éris hors grille à JD 2461390.75 TDB", () => {
  solve(Date.UTC(2026,11,16,6)-69184, new Set(["kuiper"]));
  const pluto = [3017119803.621917, -4381519400.688227, -403782415.4997692];
  const eris = [12722626021.51456, 5948251227.112876, -2568886409.933210];
  assert.ok(len(minus(byId[999].xyz, pluto)) < .01);
  assert.ok(len(minus(byId[2136199].xyz, eris)) < .001);
});

test("Équinoxe, solstices, méridien de Greenwich et jour sidéral", () => {
  for (const [month, declination] of [
    [2, 0],
    [5, 23.44],
    [11, -23.44],
  ]) {
    const ms = Date.UTC(2026, month, month === 2 ? 20 : 21, 12);
    solve(ms);
    const light = sunDirection(earth);
    const [greenwich] = earthBasis(ms);
    near(Math.asin(dot(light, north)) / RAD, declination, 0.3);
    assert.ok(dot(greenwich, light) > 0.91);
    assert.ok(dot(earthBasis(ms + DAY / 2)[0], light) < -0.91);
    near(dot(greenwich, earthBasis(ms + DAY * earth.rot)[0]), 1);
  }
});

test("Horloge • pause, reprise, accélération, butée 2031 et direct", () => {
  const clock = new SimulationClock();
  clock.ms = start;
  clock.setSpeed(3600);
  clock.tick(0);
  clock.tick(100);
  assert.equal(clock.ms, start + 360000);
  clock.setSpeed(0);
  clock.tick(1000);
  assert.equal(clock.ms, start + 360000);
  clock.ms = stop - 5;
  clock.setSpeed(86400);
  clock.tick(1300);
  assert.equal(clock.tick(1320), false);
  assert.equal(clock.speed, 0);
  assert.equal(clock.ms, stop);
  clock.setSpeed(1);
  assert.ok(clock.ms >= start && clock.ms <= stop);
});

test("Caméra • passages aux pôles, vues opposées, inertie et altitude minimale", () => {
  const view = { ...entryPose(earth), z: 0.05 };
  const reverse = { right: view.right.map((x) => -x), up: view.up, fwd: view.fwd.map((x) => -x) };
  for (const t of [0, 0.25, 0.5, 0.75, 1]) checkPose(interpolatePose(view, reverse, t));
  const motion = new OrbitMotion();
  for (let i = 0; i < 500; i++) {
    motion.drag(view, i % 4, 17, 700, false);
    checkPose(view);
  }
  motion.zoomLog = 20;
  const startTime = motion.last;
  for (let i = 1; i < 150; i++) motion.update(view, startTime + i * 17, 700, false, false);
  near(view.z, maxScale(700));
  near((distanceInRadii(700, view.z * radius) - 1) * radius, 60);
  for (const d of [1.01, 1.04, 1.2, 1.6, 2.3, 5, 120]) {
    const { angle, pitch, range } = approach(d);
    assert.ok(range > 0 && pitch < Math.asin(1 / d));
    near(d * Math.cos(angle - pitch) - range * Math.cos(angle), 1);
    near(d * Math.sin(angle - pitch) - range * Math.sin(angle), 0);
  }
  checkPose(view);
  assert.equal(motion.update(view, startTime + 3000, 700, false, false), false);
});
