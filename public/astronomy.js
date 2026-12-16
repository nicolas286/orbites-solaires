// Catalogue, décodage des éphémérides et calcul des positions dans le repère écliptique J2000.
import { PI, TAU, RAD, AU, DAY, clamp, mix, dot, len, plus, minus, mul, unit, cross, zero } from "./vectors.js";
import { asteroids } from "./asteroids/catalogue.js";
import { transNeptunians } from "./kuiper/catalogue.js";
import { comets } from "./comets.js";
import { readVectors, solveVectors } from "./asteroids/ephemeris.js";

import { additions } from "./moons/catalogue.js";
import { decodeStates, solveMoon } from "./moons/vectors.js";

const origin = Date.UTC(2024, 11, 20),
  start = Date.UTC(2025, 0, 1),
  stop = Date.UTC(2032, 0, 1) - 1;
const catalogue = [
  [10, "Soleil", 695700, "#ffc075", 25.4],
  [199, "Mercure", 2439.4, "#c7beb2", 58.6462],
  [299, "Vénus", 6051.8, "#ffcb8b", -243.018],
  [399, "Terre", 6371.0084, "#6ec0ff", 0.99726968],
  [499, "Mars", 3389.5, "#ff916f", 1.02595676],
  [599, "Jupiter", 69911, "#ebc4a4", 0.41354],
  [699, "Saturne", 58232, "#f4d6a2", 0.44401],
  [799, "Uranus", 25362, "#87edea", -0.71833],
  [899, "Neptune", 24622, "#7ba1ff", 0.67125],
  [301, "Lune", 1737.4, "#dcd7d0"],
  [401, "Phobos", 11.08, "#d9b393"],
  [402, "Déimos", 6.2, "#d5cdc4"],
  [501, "Io", 1821.49, "#ffda79"],
  [502, "Europe", 1560.8, "#ede3ce"],
  [503, "Ganymède", 2631.2, "#d6b497"],
  [504, "Callisto", 2410.3, "#b3b0a7"],
  [601, "Mimas", 198.2, "#c0c5d6"],
  [602, "Encelade", 252.1, "#c4efff"],
  [603, "Téthys", 531.1, "#dfd9cf"],
  [604, "Dioné", 561.4, "#eadfd3"],
  [605, "Rhéa", 763.5, "#dcd1c8"],
  [606, "Titan", 2574.76, "#ffc377"],
  [607, "Hypérion", 135, "#c2af9c"],
  [608, "Japet", 734.3, "#ceb9ac"],
  [705, "Miranda", 235.8, "#c9cbdb"],
  [701, "Ariel", 578.9, "#b7d9de"],
  [702, "Umbriel", 584.7, "#c1c1c6"],
  [703, "Titania", 788.9, "#d3c3b9"],
  [704, "Obéron", 761.4, "#c6c7d7"],
  [801, "Triton", 1352.6, "#eed0c1"],
  [802, "Néréide", 170, "#b5c3d8"],
  [901, "Charon", 606, "#aaa7ab"],
];
const major = catalogue.map(([id, name, r, color, rot]) => ({
  id,
  name,
  r,
  color,
  rot,
  kind: id === 10 ? "star" : id % 100 === 99 ? "planet" : "moon",
  moon: id !== 10 && id % 100 !== 99,
  parent:
    id === 10 ? 0 : id % 100 === 99 ? 10 : Math.floor(id / 100) * 100 + 99,
  xyz: zero,
  rel: zero,
}));
const bodies = [...major, ...additions, ...asteroids, ...transNeptunians, ...comets];
const byId = Object.fromEntries(bodies.map((b) => [b.id, b])),
  sun = byId[10];
for (let b of bodies) b.sats = bodies.filter((k) => k.parent === b.id);
const planets = bodies.filter((b) => b.kind === "planet"),
  moons = bodies.filter((k) => k.moon);

// Only fully decoded groups participate in the simulation. An atlas label,
// an eclipse test and a 3D neighbour must all see the same set of positions.
const available = new Set();
const pending = new Map();
const activeBodies = [sun];
const groupOf = b => b.comet ? "comets" : b.asteroid ? "belt" : b.tno ? "kuiper" : b.parent;
const vectorGroups = new Map([
  ["belt", { path: "asteroids/vectors.bin", bodies: asteroids }],
  ["kuiper", { path: "kuiper/vectors.bin", bodies: transNeptunians }],
  ["comets", { path: "comets/vectors.bin", bodies: comets }],
]);

// The catalogue can contain an absent vector (new moons) or a zero
// placeholder (older entries). Only the Sun really sits at the origin.
export function hasPosition(body) {
  const p = body.xyz;
  return body === sun || (!!body.orbit && !!p &&
    Number.isFinite(p[0]) && Number.isFinite(p[1]) && Number.isFinite(p[2]));
}

function activate(body) {
  if (hasPosition(body)) activeBodies.push(body);
}

async function download(path) {
  const response = await fetch(new URL("./assets/"+path,import.meta.url));
  if (!response.ok) throw Error("Éphémérides indisponibles");
  return new Uint8Array(await response.arrayBuffer());
}

function readOrbits(key=10, read=download) {
  if (available.has(key)) return Promise.resolve();
  if (!pending.has(key)) {
    const group = vectorGroups.get(key);
    const data = (group
      ? read(group.path).then(bytes=>readVectors(bytes,group.bodies))
      : read("orbits/"+key+".bin").then(bytes=>readMajor(key,bytes)));
    // Charon can be selected before the user ever visits the Kuiper belt.
    const ready = key===999 ? Promise.all([data,readOrbits("kuiper",read)]) : data;
    const request = ready.then(()=>available.add(key)).finally(()=>pending.delete(key));
    pending.set(key,request);
  }
  return pending.get(key);
}

async function readMajor(key, bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  const buf = new Uint8Array(await new Response(stream).arrayBuffer());
  const end = buf.indexOf(10);
  const {parent,elements,vectors} = JSON.parse(new TextDecoder().decode(buf.subarray(0,end)));
  const expected = new Set(byId[key].sats.filter(b=>groupOf(b)===key).map(b=>b.id));
  const decoded = [];
  if (key!==parent) throw Error("Système incorrect");
  let ptr = end+1;
  function unpack() {
    let n = 0,
      f = 1,
      c;
    do {
      c = buf[ptr++];
      n += (c & 127) * f;
      f *= 128;
    } while (c >= 128);
    return n % 2 ? -(n + 1) * 0.5 : n * 0.5;
  }
  for (const [id, ref, freq, phase, res, step, count] of elements) {
    if (!expected.delete(id)) throw Error("Astre inattendu");
    let tab = [];
    for (let j = 0; j < 6; j++) {
      let sum = unpack(),
        dif = 0,
        row = new Float64Array(count);
      row[0] = sum * res;
      for (let i = 1; i < count; i++) {
        dif += unpack();
        sum += dif;
        row[i] = sum * res;
      }
      tab.push(row);
    }
    decoded.push({
      id, ref,
      freq,
      phase,
      step,
      count,
      tab,
      period: TAU / freq,
    });
  }
  for (const entry of vectors) {
    if (!expected.delete(entry.id)) throw Error("Satellite inattendu");
    const length = 24*entry.count;
    const values = decodeStates(buf.subarray(ptr,ptr+length), entry);
    decoded.push({id:entry.id, states:{...entry,values},period:TAU*entry.step/entry.rate});
    ptr += length;
  }
  if (ptr !== buf.length || expected.size) throw Error("Données incorrectes");
  for (const entry of decoded) Object.assign(byId[entry.id],entry);
}
function position(b, t) {
  const s = t / b.step,
    k = clamp(Math.floor(s) - 3, 0, b.count - 8),
    x = s - k;
  let vals = [0, 0, 0, 0, 0, 0];
  for (let i = 0; i < 8; i++) {
    let f = 1;
    for (let j = 0; j < 8; j++) if (i !== j) f *= (x - j) / (i - j);
    for (let j = 0; j < 6; j++) vals[j] += f * b.tab[j][k + i];
  }
  const [da, dl, c, d, p, q] = vals,
    [A, B, C, a0] = b.ref;
  const tilt = Math.sqrt(Math.max(0, 1 - p * p - q * q));
  const w = plus(C, mul(plus(mul(A, p), mul(B, q)), 1 / (1 + tilt)));
  const P = minus(A, mul(w, p)),
    Q = minus(B, mul(w, q));
  const e = Math.hypot(c, d),
    a = a0 * (1 + da),
    peri = Math.atan2(d, c);
  const M = (dl + b.freq * t + b.phase - peri) % TAU;
  let E = M;
  for (let j = 0; j < 9; j++) {
    let v = (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
    E -= v;
    if (Math.abs(v) < 1e-13) break;
  }
  const X = mul(plus(mul(P, Math.cos(peri)), mul(Q, Math.sin(peri))), a);
  const Y = mul(
    plus(mul(P, -Math.sin(peri)), mul(Q, Math.cos(peri))),
    a * Math.sqrt(1 - e * e),
  );
  b.rel = plus(mul(X, Math.cos(E) - e), mul(Y, Math.sin(E)));
  b.xyz = plus(byId[b.parent].xyz, b.rel);
  b.orbit = { X, Y, e, a, E, N: unit(cross(P, Q)) };
  return b.rel;
}
function solve(ms, groups=available) {
  const t = (ms - origin) / DAY;
  activeBodies.length = 1;
  for (const b of planets) {
    position(b,t);
    activate(b);
  }
  // Solve the parent first, even when a direct Charon request arrived first.
  if (!(groups instanceof Set)) groups = new Set(groups);
  for (const [key,group] of vectorGroups) {
    if (!groups.has(key) && !(key==="kuiper" && groups.has(999))) continue;
    if (!available.has(key)) continue;
    solveVectors(ms, group.bodies);
    for (const body of group.bodies) activate(body);
  }
  for (const key of groups) {
    if (key===10 || vectorGroups.has(key) || !available.has(key)) continue;
    for (const b of byId[key].sats) {
      // The new Horizons vectors use TDB. The original elements use UTC.
      if (b.states) solveMoon(b,t+69184/DAY,byId[key]);
      else position(b,t);
      activate(b);
    }
  }
}

export { PI, TAU, RAD, AU, DAY, start, stop, clamp, mix, dot, len, plus, minus, mul, unit, cross, zero, bodies, activeBodies, groupOf, available, byId, sun, planets, moons, asteroids, readOrbits, solve };
