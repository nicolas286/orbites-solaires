import { Matrix4, Ray, Raycaster, Sphere, Vector2, Vector3 } from "../vendor/three.module.js";
import { config } from "./profiles.js";
import { gapToRing } from "./ring-profiles.js";

// Work in the same scaled local frames as the renderer. Testing an ellipsoid
// avoids intersecting the hundreds of thousands of triangles of a close-up.
const unitSphere = new Sphere(new Vector3(), 1);
const local = new Ray();
const point = new Vector3();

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

  front(x, y, rings = true) {
    this.cursor.set((2 * x) / this.width - 1, 1 - (2 * y) / this.height);
    this.caster.setFromCamera(this.cursor, this.camera);
    let first = null,
      nearest = Infinity;
    for (const item of this.items) {
      const depth = intersection(this.caster.ray, item, rings);
      if (depth < nearest) {
        nearest = depth;
        first = item.b;
      }
    }
    return first;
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
