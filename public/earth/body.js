import {
  BackSide,
  Group,
  Matrix4,
  Mesh,
  ShaderMaterial,
  Vector3,
} from "../vendor/three.module.js";
import { DAY, TAU } from "../astronomy.js";
import { earthBasis, flattening, j2000, radius, sunDirection } from "./orientation.js";
import { vertex, surface, weather, halo } from "./shaders.js";
import { updateLight } from "../system/eclipses.js";
import { airRadius } from "../system/atmosphere.js";
import { updateSphere } from "../system/geometry.js";
import { Vector4 } from "../vendor/three.module.js";

export function basisMatrix([x, y, z]) {
  return new Matrix4().makeBasis(new Vector3(...x), new Vector3(...y), new Vector3(...z));
}

export class Earth {
  group = new Group();
  uniforms = {
    bodyFrame: { value: new Vector4(0, 0, 0, 1) },
    sunRadius: { value: 0 },
    toSun: { value: new Vector3() },
    blockerCount: { value: 0 },
    blocker: { value: Array.from({ length: 8 }, () => new Vector4()) },
    sunlight: { value: new Vector3() },
    drift: { value: 0 },
    dayMap: { value: null },
    clouds: { value: null },
    terrain: { value: null },
    night: { value: null },
    atmosphere: { value: true },
    showClouds: { value: true },
    cities: { value: true },
    fillLight: { value: false },
  };

  constructor(spheres, economy = false) {
    this.group.scale.y = 1 - flattening;
    this.spheres = spheres;
    this.layers = this.group.children;
    this.geometry = spheres.get(96);
    const layer = (fragmentShader, scale, options, defines = {}) => {
      const material = new ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader: vertex,
        fragmentShader,
        defines: { BODY: 399, ...defines },
        ...options,
      });
      const mesh = new Mesh(this.geometry, material);
      mesh.scale.setScalar(scale);
      this.group.add(mesh);
      return mesh;
    };
    layer(surface, 1, {}, { LAND: 1 });
    const clear = { transparent: true, depthWrite: false };
    this.clouds = layer(weather, 1 + 10 / radius, clear, economy ? { ECONOMY: 1 } : {});
    const outer = airRadius(399);
    this.halo = layer(halo, outer, { ...clear, side: BackSide }, { OUTER: outer });
  }

  update(earth, { ms }, camera, settings, segments) {
    updateLight(this.uniforms, earth);
    updateSphere(this, segments);
    this.group.quaternion.setFromRotationMatrix(basisMatrix(earthBasis(ms)));
    this.uniforms.sunlight.value
      .fromArray(sunDirection(earth))
      .transformDirection(camera.matrixWorldInverse);
    this.uniforms.drift.value = TAU * (((ms - j2000) / DAY / 19) % 1);
    this.clouds.visible = this.uniforms.showClouds.value = settings.clouds;
    this.halo.visible = this.uniforms.atmosphere.value = settings.atmosphere;
    this.uniforms.cities.value = settings.cities;
    this.uniforms.fillLight.value = settings.fillLight;
  }

  dispose() {
    for (const mesh of this.group.children) mesh.material.dispose();
    this.group.removeFromParent();
  }
}
