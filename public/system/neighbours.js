import {
  Color,
  Frustum,
  Group,
  Matrix4,
  Mesh,
  ShaderMaterial,
  Sphere,
  SphereGeometry,
  Vector3,
} from "../vendor/three.module.js";
import { activeBodies, hasPosition, sun, minus } from "../astronomy.js";
import { config, visualRadius } from "./profiles.js";
import { airRadius } from "./atmosphere.js";

// Keep the local system linear. Compress the remaining depth monotonically,
// scaling the centre-to-eye vector AND the radius by exactly the same ratio.
export function depthScale(distance, cameraRadius) {
  const local = cameraRadius + 3;
  if (distance <= local) return 1;
  return (local + 3 * Math.log1p((distance - local) / 3)) / distance;
}

// Only unresolved discs and the first frame of an asynchronous load use this.
function marker(geometry, body) {
  return new Mesh(
    geometry,
    new ShaderMaterial({
      uniforms: {
        color: { value: new Color(body.color) },
        light: { value: new Vector3() },
        star: { value: body === sun },
        ambient: { value: 0 },
      },
      vertexShader: `varying vec3 n;
      void main(){n=normal; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec3 n; uniform vec3 light,color; uniform bool star; uniform float ambient;
      void main(){
        gl_FragColor=vec4(star?vec3(6.,4.,2.):color*(ambient+max(dot(normalize(n),light),0.)),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    }),
  );
}

export class Neighbours {
  group = new Group();
  frustum = new Frustum();
  matrix = new Matrix4();
  sphere = new Sphere();
  geometry = new SphereGeometry(1, 24, 12);
  entries = new Map();

  constructor(resources) {
    this.resources = resources;
  }

  entry(body) {
    let entry = this.entries.get(body);
    if (entry) this.entries.delete(body);
    else {
      const root = new Group();
      const dot = marker(this.geometry, body);
      root.add(dot);
      this.group.add(root);
      entry = { root, dot };
    }
    this.entries.set(body, entry);
    return entry;
  }

  begin() {
    for (const { root } of this.entries.values()) root.visible = false;
  }

  model(body, item = this.entry(body)) {
    if (!item.model) {
      item.model = this.resources.create(body, true, true);
      item.root.add(item.model.group);
    }
    return item.model;
  }

  prepare(body, centre, radius, diameter, camera, clock, settings, tier) {
    const item = this.entry(body);
    const p = config(body);
    item.root.visible = true;
    item.root.position.copy(centre);
    item.root.scale.setScalar(radius);
    const detailed = diameter * (p.rings?.[1] ?? 1) >= 4;
    const model = detailed ? this.model(body, item) : item.model;
    const ready = detailed && this.resources.maps.bind(p, model.uniforms, tier, diameter, true)
      && this.resources.ready(model.group);
    item.dot.visible = !ready;
    if (model) model.group.visible = ready;
    if (!ready) {
      const u = item.dot.material.uniforms;
      u.light.value.fromArray(body.xyz).normalize().negate();
      u.ambient.value = settings.fillLight ? 0.3 : 0.003;
    } else {
      model.uniforms.bodyFrame.value.set(centre.x, centre.y, centre.z, 1 / radius);
      const segments = diameter < 30 ? 32 : diameter < 96 ? 64 : diameter < 300 ? 96 : 160;
      model.update(body, clock, camera, settings, segments);
    }
    return item;
  }

  update(target, camera, focal, clock, settings, tier, scale) {
    this.begin();
    const distanceToTarget = camera.position.length();
    const inverseRadius = 1 / visualRadius(target);
    this.frustum.setFromProjectionMatrix(
      this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    );
    const offset = this.sphere.center;
    let visible = 0;
    for (const b of activeBodies) {
      if (camera.isOrthographicCamera || b === target || !hasPosition(b)) continue;
      const p = config(b);
      const r = p.radius * inverseRadius;
      offset.fromArray(minus(b.xyz, target.xyz)).multiplyScalar(inverseRadius).sub(camera.position);
      const distance = offset.length();
      const extent = p.rings?.[1] ?? Math.max(...p.shape, p.extent || 1, p.jets || b === sun ? 1.5 : 1.04, airRadius(b.id));
      const diameter = (2 * focal * scale * r) / distance;
      // Keep the solar direction even when the disc is smaller than a pixel.
      if (distance <= r || (b !== sun && diameter * extent < 0.75)) continue;
      // The near ansa of a ring can be much closer than the planet centre.
      // Keep that edge behind the tracked moon when compressing the depth.
      const factor = depthScale(distance - r * extent, distanceToTarget);
      const radius = r * factor;
      offset.multiplyScalar(factor).add(camera.position);
      this.sphere.radius = radius * extent;
      if (!this.frustum.intersectsSphere(this.sphere)) continue;

      this.prepare(b, offset, radius, diameter, camera, clock, settings, tier);
      visible++;
    }
    this.end(visible);
  }

  end(visible) {
    // Keep a few recent meshes for reversals of the camera. Texture memory
    // is budgeted independently and the current frame is always pinned.
    for (const [body, item] of this.entries) {
      if (this.entries.size <= visible + 3) break;
      if (!item.root.visible && body !== this.resources.plan?.body) this.remove(body, item);
    }
  }

  remove(body, item) {
    if (item.model) this.resources.retire(item.model);
    item.dot.material.dispose();
    item.root.removeFromParent();
    this.entries.delete(body);
  }

  release() {
    for (const [body, item] of this.entries) this.remove(body, item);
    this.geometry.dispose();
  }
}
