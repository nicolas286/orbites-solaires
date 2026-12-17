import { clamp, cross, dot, len, minus, mul, plus, unit } from "../vectors.js";
import { focal } from "../earth/camera.js";

const flatten = ([x,y,z],frame) => [x,y*frame.polar,z];
const expand = ([x,y,z],frame) => [x,y/frame.polar,z];

// Body frame, in equatorial radii. Use the same camera translation for
// projection and picking as the ellipsoid gives way to terrain-relative height.
export function cameraOrigin(fwd, distance, height, frame) {
  const floor=frame.clearance/frame.radius;
  const t = clamp((distance-1-floor)/(frame.limit-floor),0,1);
  const delta = minus(flatten(mul(fwd,1+height),frame),fwd);
  return plus(mul(fwd,distance),mul(delta,1-t*t*(3-2*t)));
}

function screenRay(view, dx, dy, height) {
  const a = view.angle || 0;
  const x = dx/focal(height), y = -dy/focal(height);
  const z = Math.cos(a)-y*Math.sin(a);
  if (z<.05) return null;
  return plus(mul(view.right,x/z),mul(view.up,(Math.sin(a)+y*Math.cos(a))/z));
}

// Intersect the actual screen ray with successive shells at the sampled height.
// The stored point is independent of the current level of detail or body spin.
export function pickSurface(view, distance, dx, dy, height, elevation) {
  const offset = screenRay(view,dx,dy,height);
  if (!offset) return null;
  const frame=view.region;
  const h = distance>=1+frame.limit ? 0 : elevation(view.fwd);
  const origin = expand(cameraOrigin(view.fwd,distance,h,frame),frame);
  const ray = expand(minus(offset,view.fwd),frame);
  const a = dot(ray,ray), b = -dot(origin,ray);
  let radius = 1+h, point;
  for (let i=0;i<6;i++) {
    const disc = b*b-a*(dot(origin,origin)-radius*radius);
    if (disc<0) return null;
    const t = (b-Math.sqrt(disc))/a;
    if (t<=0) return null;
    point = unit(plus(origin,mul(ray,t)));
    const next = 1+elevation(point);
    if (Math.abs(radius-next)<1e-8) break;
    radius = next;
  }
  return point;
}

// The screen offset and the two radii fix the angular separation between
// the sub-camera point and the target. Rotate the whole frame without roll.
export function lockSurface(view, target, distance, dx, dy, height, elevation) {
  const offset = screenRay(view,dx,dy,height);
  if (!offset) return;
  const r = len(offset);
  const tangent = [dot(offset,view.right),dot(offset,view.up)];
  const frame=view.region;
  const point = flatten(mul(target,1+elevation(target)),frame);
  for (let i=0;i<6;i++) {
    const origin = cameraOrigin(view.fwd,distance,distance>=1+frame.limit ? 0 : elevation(view.fwd),frame);
    const goal = plus(minus(point,origin),mul(view.fwd,distance));
    const angle = Math.asin(clamp(distance*r/(len(goal)*Math.hypot(1,r)),0,1))-Math.atan(r);
    const side = plus(mul(view.right,tangent[0]),mul(view.up,tangent[1]));
    const from = plus(mul(view.fwd,Math.cos(angle)),mul(side,r ? Math.sin(angle)/r : 0));
    const to = unit(goal), axis = cross(from,to);
    if (dot(axis,axis)<1e-22) break;
    const cosine = dot(from,to);
    if (cosine<=0) return;
    const rotate = v => unit(plus(plus(mul(v,cosine),cross(axis,v)),mul(axis,dot(axis,v)/(1+cosine))));
    view.fwd = rotate(view.fwd);
    view.right = rotate(view.right);
    view.up = cross(view.fwd,view.right);
    if (distance>=1+frame.limit) break;
  }
}
