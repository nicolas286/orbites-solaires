import { osculatingOrbit, DAY, unit, cross } from "../vectors.js";

const epoch = Date.UTC(2024, 11, 1);
const spanDays = (Date.UTC(2032, 1, 1) - epoch) / DAY;
const mu = 132712440041.94; // heliocentric GM, km³/s²

export function readVectors(bytes, bodies) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 0;
  for (const body of bodies) {
    const number = view.getUint32(offset, true), count = view.getUint32(offset + 4, true);
    const expected = 1 + Math.floor(spanDays / (body.stepDays ?? 8));
    if (number !== body.number || count !== expected) throw Error("Catalogue orbital incohérent");
    offset += 8;
    body.vectors = new Float64Array(bytes.buffer, bytes.byteOffset + offset, count * 6);
    offset += count * 48;
  }
  if (offset !== bytes.length) throw Error("Taille des éphémérides incorrecte");
}

// The same interpolation stencil applies to all targets. Horizons timestamps
// use TDB. UTC + 69.184 s approximates TDB for this visualization interval.
function weightsAt(ms, step) {
  const t = ((ms - epoch + 69184) / DAY) / step;
  const k = Math.floor(t) - 3;
  const weights = [];
  for (let i = 0; i < 8; i++) {
    let v = 1;
    for (let j = 0; j < 8; j++) if (i !== j) v *= (t - k - j) / (i - j);
    weights.push(v);
  }
  return { k, weights };
}

export function solveVectors(ms, bodies) {
  const standard = weightsAt(ms, 8);
  for (const b of bodies) {
    const { k, weights } = b.stepDays && b.stepDays !== 8 ? weightsAt(ms, b.stepDays) : standard;
    const state = [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < 8; i++)
      for (let j = 0; j < 6; j++) state[j] += weights[i] * b.vectors[(k + i) * 6 + j];
    // The last three columns only orient the displayed ellipse (barycentric
    // velocity for Pluto). Never extrapolate positions from these columns.
    const r = state.slice(0, 3), velocity = state.slice(3);
    b.xyz = b.rel = r;
    b.orbit = b.traceOnly ? { N: unit(cross(r, velocity)) } : osculatingOrbit(r,velocity,mu);
  }
}
