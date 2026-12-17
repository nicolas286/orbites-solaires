import { clamp, cross, unit, plus, mul, minus, len, dot, RAD, DAY } from "../astronomy.js";
import { radius, sunDirection } from "./orientation.js";
import { basis, config, pole, skyExtent, projectedExtent } from "../system/profiles.js";

const halfFov = 20 * RAD;
export const focal = (height) => height / (2 * Math.tan(halfFov));

// The apparent radius is f R / sqrt(D² - R²) for a sphere in perspective.
// The same radius in CSS pixels links the atlas and the close-up continuously.
export function distanceInRadii(height, pixels) {
  return Math.hypot(1, focal(height) / pixels);
}

// Bound equatorial motion at the viewing centre to about a quarter CSS
// pixel between direct-mode updates. Distant views need only the UTC tick.
export function surfaceDelay(body, height, scale, atmosphere) {
  const p = config(body);
  const rotation = p.spin?.[3] ?? 360 / (p.tumble || body.rot || body.period || Infinity);
  const rate = body.id === 299 && atmosphere ? 90 : Math.abs(rotation);
  const distance=distanceInRadii(height,scale*p.radius);
  const range=p.atlas ? distance-1 : approach(distance).range;
  const pixelsPerMs = focal(height) * rate * RAD / (DAY * range);
  return Math.max(1000 / 30, .25 / pixelsPerMs);
}

export function maxScale(height, profile = config({id:399})) {
  const minDistance = 1 + profile.clearance;
  return focal(height) / Math.sqrt(minDistance ** 2 - 1) / profile.radius;
}

// Some small nuclei never reach the usual atlas/3D thresholds at 200 km.
export function maxRadius(height, body) {
  const p=config(body);
  return maxScale(height,p)*p.radius;
}

export function fullSky(width,height,body) {
  return Math.min(skyExtent(width,height),projectedExtent(body,maxRadius(height,body))*.85);
}

// Pitch towards the horizon and slide the observer along the same meridian
// so the surface point at the centre of the frame stays fixed.
export function approach(distance) {
  const angularRadius = Math.asin(1 / distance);
  const x = clamp((angularRadius / RAD - 19) / 27, 0, 1);
  const pitch = (angularRadius - 5 * RAD) * x * x * (3 - 2 * x);
  const angle = Math.asin(distance * Math.sin(pitch));
  const range = distance * Math.cos(pitch) - Math.cos(angle);
  return { pitch, angle, range };
}

export function entryPose(body) {
  const axis = pole(body);
  const light = body.id === 10 ? [1, 0, 0] : sunDirection(body);
  const east = unit(cross(axis, light));
  const rings = config(body).rings;
  const side = axis.reduce((s, n, i) => s + n * light[i], 0);
  const tilt = rings ? (side < 0 ? -0.24 : 0.24) : 0.25;
  const fwd = body.comet ? unit(plus(plus(mul(light,.32),mul(east,.84)),mul(axis,.67))) : unit(
    plus(plus(mul(light, rings ? 0.78 : 0.53), mul(east, rings ? 0.62 : 0.85)), mul(axis, tilt)),
  );
  const right = unit(cross(axis, fwd));
  return { right, up: cross(fwd, right), fwd };
}

// Frame the pair along the longer screen axis. Shift the optical centre to
// make space for the planet, without changing either angular diameter.
export function companionPose(body, companion, width, height) {
  const delta = minus(body.xyz, companion.xyz);
  const away = unit(delta);
  const axis = pole(body.moon ? companion : body);
  let side = unit(cross(axis, away));
  if (body.approximateShape && config(companion).rings) {
    // Keep the frame centred on the pair, but get above the local ring plane.
    side = unit(plus(side,mul(unit(cross(away,side)),.48)));
  }
  const portrait = height > width;
  // Keep the companion on the same side of the off-axis projection when
  // choosing the better lit of the two possible Pluto–Charon views.
  if ((body.id===999 || companion.id===999) &&
      dot(portrait ? cross(away,side) : side, sunDirection(body))<0) side = mul(side,-1);
  const north = cross(away, side);
  const f = focal(height);
  const half = Math.atan((Math.max(width, height) * 0.5 - 24) / f);
  const radius = Math.asin(Math.min(1, config(companion).radius / len(delta)));
  const size = Math.min(
    0.23 * Math.min(width, height),
    f * Math.tan(Math.max(0.09, half - 2 * radius - 0.11)),
  );
  const angle =
    Math.atan(size / f) + radius + Math.max(0.045, (half - Math.atan(size / f) - 2 * radius) * 0.45);
  const fwd = plus(mul(away, Math.cos(angle)), mul(portrait ? north : side, Math.sin(angle)));
  const right = portrait ? side : unit(cross(north, fwd));
  const edge = f * Math.tan(angle + radius);
  const shift = clamp((edge - size) * 0.5, 0, Math.max(0, Math.max(width, height) * 0.5 - size - 48));
  return {
    right,
    up: cross(fwd, right),
    fwd,
    distance: distanceInRadii(height, size),
    shiftX: portrait ? 0 : -shift / width,
    shiftY: portrait ? shift / height : 0,
  };
}

export function sitePose(body, ms, site) {
  const [x, y, z] = basis(body, ms);
  const [, lon, lat] = site;
  let fwd, distance;
  if (lon === undefined) {
    const ring = config(body).ringSystem;
    distance = ring.distance;
    const { angle, pitch } = approach(distance);
    const h = angle - pitch + ring.height / distance;
    const side = unit(cross(y, sunDirection(body)));
    const ahead = unit(cross(side, y));
    fwd = plus(mul(ahead, Math.cos(h)), mul(y, Math.sin(h)));
  } else {
    const meridian = plus(mul(x, Math.cos(lon * RAD)), mul(z, -Math.sin(lon * RAD)));
    fwd = plus(mul(meridian, Math.cos(lat * RAD)), mul(y, Math.sin(lat * RAD)));
    if (body.id === 499) distance = 1.72;
  }
  const right = unit(cross(y, fwd));
  return { right, up: cross(fwd, right), fwd, distance };
}

// Rotate in the camera frame, independently of the terrestrial spin. No
// longitude singularity or latitude clamp when crossing either pole.
export function turn(view, yaw, pitch) {
  const rotate = (a, b, t) => plus(mul(a, Math.cos(t)), mul(b, Math.sin(t)));
  const side = rotate(view.fwd, view.right, yaw);
  const right = rotate(view.right, view.fwd, -yaw);
  view.fwd = unit(rotate(side, view.up, pitch));
  view.up = unit(cross(view.fwd, right));
  view.right = cross(view.up, view.fwd);
}

export class OrbitMotion {
  reset() {
    this.vx = this.vy = this.zoomLog = 0;
    this.last = this.zoomTime = performance.now();
  }

  constructor() {
    this.reset();
  }

  // Integrate scale in log space. An idle camera has no accumulated zoom time.
  zoom(z, factor, min, max, now = performance.now()) {
    if (!this.zoomLog) this.zoomTime = now;
    const target = clamp(z * Math.exp(this.zoomLog) * factor, min, max);
    this.zoomLog = Math.log(target / z);
    return target;
  }

  stepZoom(t, reduced) {
    if (!this.zoomLog) return 1;
    const dt = clamp(t - this.zoomTime, 0, 32);
    this.zoomTime = Math.max(t, this.zoomTime);
    const amount = this.zoomLog *
      (reduced || Math.abs(this.zoomLog) < 0.001 ? 1 : 1 - Math.exp(-dt / 75));
    this.zoomLog -= amount;
    return Math.exp(amount);
  }

  drag(view, dx, dy, height, reduced) {
    const distance = distanceInRadii(height, view.z * (this.profile?.radius || radius));
    const { angle, range } = this.profile?.atlas ? {angle:0,range:distance-1} : approach(distance);
    const sensitivity = Math.min(1 / (height * 0.28), range / focal(height));
    const yaw = -dx * sensitivity,
      pitch = (dy * sensitivity) / Math.cos(angle);
    turn(view, yaw, pitch);
    const now = performance.now();
    const dt = clamp(now - this.last, 12, 100);
    this.vx = reduced ? 0 : clamp(yaw / dt, -0.003, 0.003);
    this.vy = reduced ? 0 : clamp(pitch / dt, -0.003, 0.003);
    this.last = now;
  }

  update(view, t, height, dragging, reduced) {
    const dt = clamp(t - this.last, 0, 100);
    const decay = Math.exp(-dt / 135);
    if (dragging || this.zoomLog) {
      view.shiftX = (view.shiftX || 0) * decay;
      view.shiftY = (view.shiftY || 0) * decay;
    }
    if (!dragging && (this.vx || this.vy)) {
      const dtInertia = 135 * (1 - decay);
      turn(view, this.vx * dtInertia, this.vy * dtInertia);
      this.vx *= decay;
      this.vy *= decay;
      if (Math.hypot(this.vx, this.vy) < 0.00001) this.vx = this.vy = 0;
    }
    if (this.zoomLog) {
      view.z = Math.min(maxScale(height, this.profile), view.z * this.stepZoom(t, reduced));
    }
    if (!dragging || this.zoomLog) this.last = t;
    return !!(this.zoomLog || (!dragging && (this.vx || this.vy)));
  }
}
