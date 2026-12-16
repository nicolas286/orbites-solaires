const PI = Math.PI,
  TAU = 2 * PI,
  RAD = PI / 180,
  AU = 149597870.7,
  DAY = 86400000;
const clamp = (t, a, b) => Math.max(a, Math.min(b, t)),
  mix = (a, b, f) => a + (b - a) * f;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  len = (a) => Math.hypot(...a);
const plus = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k],
  unit = (a) => mul(a, 1 / (len(a) || 1));
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const zero = [0, 0, 0];

// Draw a two-body osculating ellipse through the Horizons state. Positions
// themselves are interpolated from the original vectors, not this ellipse.
export function osculatingOrbit(r, velocity, mu) {
  const h = cross(r, velocity), N = unit(h);
  const eccentricity = minus(mul(cross(velocity, h), 1 / mu), unit(r));
  const e = len(eccentricity), a = dot(h, h) / mu / (1 - e * e);
  const X = mul(e > 1e-10 ? unit(eccentricity) : unit(r), a);
  return { a, e, X, Y: mul(cross(N, X), Math.sqrt(1 - e * e)), N };
}

export { PI, TAU, RAD, AU, DAY, clamp, mix, dot, len, plus, minus, mul, unit, cross, zero };
