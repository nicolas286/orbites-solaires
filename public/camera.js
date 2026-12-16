import { clamp, cross, dot, len, unit, plus, mul } from "./astronomy.js";

function rotate(v, axis, angle) {
  const c = Math.cos(angle);
  return plus(plus(mul(v, c), mul(cross(axis, v), Math.sin(angle))),
    mul(axis, dot(axis, v) * (1 - c)));
}

// Great-circle rotation followed by roll. Opposite views need an explicit
// axis: linear interpolation of their direction vectors passes through zero.
export function interpolatePose(a, b, t) {
  const normal = cross(a.fwd, b.fwd);
  const axis = len(normal) < 1e-10 ? a.up : unit(normal);
  const angle = Math.acos(clamp(dot(a.fwd, b.fwd), -1, 1));
  const end = rotate(a.right, axis, angle);
  const roll = Math.atan2(dot(cross(end, b.right), b.fwd), dot(end, b.right));
  const fwd = rotate(a.fwd, axis, angle * t);
  const right = rotate(rotate(a.right, axis, angle * t), fwd, roll * t);
  return { right, up: cross(fwd, right), fwd };
}
