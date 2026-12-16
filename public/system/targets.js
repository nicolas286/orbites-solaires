import { Matrix4, Ray, Raycaster, Sphere, Vector2, Vector3 } from "../vendor/three.module.js";
import { config } from "./profiles.js";
import { gapToRing } from "./ring-profiles.js";

// Work in the same scaled local frames as the renderer. Testing an ellipsoid
// avoids intersecting the hundreds of thousands of triangles of a close-up.
const unitSphere = new Sphere(new Vector3(), 1);
const local = new Ray();
const point = new Vector3();
const origin = new Vector3();

// Area and first moment of the solar segment above a locally straight limb.
// The signed height is in apparent solar radii, positive towards open sky.
export function solarSegment(height) {
  if (height >= 1) return { fraction: 1, offset: 0 };
  if (height <= -1) return { fraction: 0, offset: 1 };
  const halfChord = Math.sqrt(1 - height * height);
  const area = Math.acos(-height) + height * halfChord;
  if (area < 1e-10) return { fraction: 0, offset: 1 };
  return { fraction: area / Math.PI, offset: 2 * halfChord ** 3 / (3 * area) };
}

function intersection(ray, item, rings) {
  local.copy(ray).applyMatrix4(item.inverse);
  let depth = local.intersectSphere(unitSphere, point)
    ? point.applyMatrix4(item.mesh.matrixWorld).distanceTo(ray.origin)
    : Infinity;
  if (!rings || !item.ringFrame) return depth;
  // The ring shader puts the annulus in the equatorial XZ plane.
  local.copy(ray).applyMatrix4(item.ringFrame);
  if (Math.abs(local.direction.y) < 1e-8) return depth;
  const t = -local.origin.y / local.direction.y;
  if (t <= 0) return depth;
  local.at(t, point);
  const r = point.length();
  const { rings: [inner, outer], ringSystem } = config(item.b);
  if (ringSystem.uniforms && gapToRing(ringSystem, r, Math.min(.034, .9 / item.r)) > 0) return depth;
  if (r < inner || r > outer || (item.b.id === 699 &&
      (Math.abs(r - 1.986) < 0.032 || (r>2.027 && gapToRing(ringSystem,r)>0)))) return depth;
  return Math.min(depth, point.applyMatrix4(item.model.group.matrixWorld).distanceTo(ray.origin));
}

export class SkyTargets {
  caster = new Raycaster();
  cursor = new Vector2();
  items = [];
  visible = [];

  update(camera, width, height, target, primary, neighbours) {
    this.camera = camera;
    this.width = width;
    this.height = height;
    this.items = [];
    this.visible = [];
    const add = (b, model, mesh) => {
      const centre = new Vector3().setFromMatrixPosition(mesh.matrixWorld);
      const radius = mesh.matrixWorld.getMaxScaleOnAxis();
      const depth = -centre.clone().applyMatrix4(camera.matrixWorldInverse).z;
      centre.project(camera);
      const x = ((1 + centre.x) * width) / 2,
        y = ((1 - centre.y) * height) / 2;
      const r =
        (camera.projectionMatrix.elements[5] * height * 0.5 * radius) /
        Math.sqrt(Math.max(1e-9, depth * depth - radius * radius));
      this.items.push({
        b,
        mesh,
        model,
        x,
        y,
        r,
        depth,
        inverse: new Matrix4().copy(mesh.matrixWorld).invert(),
        ringFrame: model?.rings ? new Matrix4().copy(model.group.matrixWorld).invert() : null,
      });
    };
    add(target, primary, primary.group.children[0]);
    for (const [b, item] of neighbours.entries) {
      if (!item.root.visible) continue;
      if (item.dot.visible) add(b, null, item.dot);
      else add(b, item.model, item.model.group.children[0]);
    }
    // Probe the limb too, so a partially eclipsed disc keeps its name.
    for (const it of this.items) {
      if (it.b === target || it.depth <= 0) continue;
      const { x, y, r } = it;
      const offsets = [
        [0, 0],
        [0, 0.85],
        [0, -0.85],
        [0.85, 0],
        [-0.85, 0],
        [0.6, 0.6],
        [-0.6, 0.6],
        [0.6, -0.6],
        [-0.6, -0.6],
      ];
      for (const [dx, dy] of offsets) {
        const px = Math.max(1, Math.min(width - 1, x + r * dx));
        const py = Math.max(1, Math.min(height - 1, y + r * dy));
        if (this.front(px, py, false) === it.b) {
          this.visible.push(it);
          break;
        }
      }
    }
    this.visible.sort((a, b) => b.r - a.r);
  }

  rayAt(x, y) {
    this.cursor.set((2 * x) / this.width - 1, 1 - (2 * y) / this.height);
    this.caster.setFromCamera(this.cursor, this.camera);
    return this.caster.ray;
  }

  front(x, y, rings = true) {
    const ray = this.rayAt(x, y);
    let first = null,
      nearest = Infinity;
    for (const item of this.items) {
      const depth = intersection(ray, item, rings);
      if (depth < nearest) {
        nearest = depth;
        first = item.b;
      }
    }
    return first;
  }

  solarContact({ x, y, r, depth }) {
    for (const item of this.items) {
      if (item.depth >= depth || item.r < Math.max(16, 5*r)) continue;
      // Distance to the ray in unit-sphere space includes axial flattening,
      // camera tilt and off-axis projection. Its gradient points out of the limb.
      const gap = (px, py) => local.copy(this.rayAt(px, py)).applyMatrix4(item.inverse)
        .distanceToPoint(origin) - 1;
      const height = gap(x, y);
      if (Math.abs(height) > .65) continue;
      const dx = gap(x+.5,y) - gap(x-.5,y);
      const dy = gap(x,y+.5) - gap(x,y-.5);
      const slope = Math.hypot(dx,dy);
      if (slope < 1e-10) continue;
      const nx = dx/slope, ny = dy/slope;
      // Off axis the solar image stretches along the radial direction.
      const p = this.camera.projectionMatrix.elements;
      const u = (2*x/this.width - 1 + p[8])/p[0], v = (2*y/this.height - 1 - p[9])/p[5];
      const extent = r * Math.hypot(1, nx*u + ny*v);
      const distance = height / slope;
      if (Math.abs(distance) > 4*extent + 5) continue;
      const {fraction, offset} = solarSegment(distance/extent);
      return { item, nx, ny, distance, extent, fraction, shift: extent*offset };
    }
    return null;
  }

  // Keep the existing ray samples for rings and additional foreground bodies.
  solarVisibility(disc, contact = this.solarContact(disc)) {
    const { b, x, y, r } = disc;
    if (contact?.fraction === 0 || (!contact && !this.visible.includes(disc))) return 0;
    if (contact && this.items.length === 2 && !contact.item.ringFrame) return contact.fraction;
    let visible = 0, samples = 0;
    for (let i = 0; i < 21; i++) {
      const angle = 2.39996323 * i;
      const d = r * Math.sqrt(i / 21);
      const px = x + d * Math.cos(angle), py = y + d * Math.sin(angle);
      const front = this.front(px, py);
      if (contact && front === contact.item.b &&
          intersection(this.caster.ray, contact.item, false) < Infinity) continue;
      samples++;
      if (front === b) visible++;
    }
    return (contact?.fraction ?? 1) * (samples ? visible / samples : 1);
  }

  pick(x, y, touch) {
    const direct = this.front(x, y);
    if (direct) return direct;
    let limit = touch ? 20 : 9,
      best = null;
    for (const item of this.visible) {
      const d = Math.hypot(x - item.x, y - item.y);
      if (d < limit) {
        limit = d;
        best = item.b;
      }
    }
    return best;
  }
}
