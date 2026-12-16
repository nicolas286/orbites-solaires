import { DAY, RAD, TAU, cross, unit, mul, plus } from "../astronomy.js";

export const radius = 6378.137;
export const flattening = 1 / 298.257223563;
const epsilon = 23.43928 * RAD;
export const north = [0, Math.sin(epsilon), Math.cos(epsilon)];
export const j2000 = Date.UTC(2000, 0, 1, 12);

// Greenwich mean sidereal angle, UTC approximates UT1. Mean pole fixed at J2000.
export function sidereal(ms) {
  const days = (ms - j2000) / DAY;
  return ((18.697375 + 24.065709824279 * days) % 24) * TAU / 24;
}

// SphereGeometry has longitude 0 at +X, east at -Z and the pole at +Y.
export function earthBasis(ms) {
  const a = sidereal(ms);
  const equinox = [1, 0, 0];
  const east = cross(north, equinox);
  const greenwich = plus(mul(equinox, Math.cos(a)), mul(east, Math.sin(a)));
  return [greenwich, north, cross(greenwich, north)];
}

export function sunDirection(earth) {
  return unit(mul(earth.xyz, -1));
}
