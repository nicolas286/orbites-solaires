import {stereoUniforms} from "../terrain/stereo.js";
import {
  AdditiveBlending,
  BackSide,
  Color,
  Group,
  Mesh,
  ShaderMaterial,
  Vector2,
  Vector3,
  Vector4,
} from "../vendor/three.module.js";
import { basisMatrix } from "../earth/body.js";
import { j2000 } from "../earth/orientation.js";
import { basis } from "./profiles.js";
import { vertex } from "./terrain.js";
import { surface, shell, halo } from "./surface.js";
import { airRadius } from "./atmosphere.js";
import { photosphere, corona, prominences } from "./star.js";
import { Rings } from "./rings.js";
import { jets } from "./jets.js";
import { cometActivity } from "./comet.js";
import { totalEclipse, updateLight } from "./eclipses.js";
import { updateSphere } from "./geometry.js";
import { photoBodies } from "../terrain/photo-grid.js";
import { photoUniforms } from "../terrain/ctx.js";

export function lightUniforms() {
  return {
    bodyFrame: { value: new Vector4(0, 0, 0, 1) },
    sunRadius: { value: 0 },
    toSun: { value: new Vector3() },
    blockerCount: { value: 0 },
    blocker: { value: Array.from({ length: 8 }, () => new Vector4()) },
  };
}

export class Body {
  group = new Group();
  layers = [];

  constructor(spheres, p, economy, secondary = false) {
    this.profile = p;
    this.economy = economy;
    const giant = ["gas", "iceGiant"].includes(p.family);
    const star = p.family === "star";
    const defines = { BODY: p.model ? 2000000 : p.smallMoon ? 0 : p.id, [p.style.toUpperCase()]: 1 };
    if (p.smallMoon) defines.SMALL_MOON = 1;
    if (photoBodies[p.id] && !secondary) defines.CTX = 1;
    if (p.model) defines.MEASURED_SHAPE = 1;
    if (p.dem) defines.DEM = 1;
    if (p.rings) defines.RINGS = 1;
    if (p.ringSystem?.uniforms) defines.RING_COUNT = p.ringSystem.layers.length;
    if (giant) defines.GIANT = 1;
    if (p.atmosphere) defines.AIR = 1;
    if (economy) defines.ECONOMY = 1;
    if (p.coverage === "unknown") defines.UNKNOWN = 1;
    if (p.coverage === "masked") defines.MASKED = 1;

    const polar = p.polar / p.radius;
    const values = {
      albedo: null,
      veil: null,
      heightMap: null,
      ringTex: null,
      compressedMap: false,
      time: 0,
      seed: p.seed,
      rough: p.relief,
      gain: p.gain,
      polar,
      patchCenter: new Vector3(),
      tint: new Color(p.color),
      haze: new Color(p.atmosphere || 0),
      limits: new Vector2(...(p.rings || [0, 0])),
      ringLayers: p.ringSystem?.uniforms ?? null,
      detail: 0,
      elevation: new Vector2(...(p.dem || [0, 0]).slice(0, 2).map((h) => h / p.radius)),
      texel: new Vector2(),
      localSun: new Vector3(),
      sunlight: new Vector3(),
      observer: new Vector3(),
      scientific: false,
      fillLight: false,
      storms: false,
      atmosphere: false,
      enhanced: false,
    };
    this.uniforms = { ...lightUniforms() };
    if (p.id===499 && !secondary) Object.assign(this.uniforms,stereoUniforms());
    if (defines.CTX) Object.assign(this.uniforms,photoUniforms());
    for (const [key, value] of Object.entries(values)) this.uniforms[key] = { value };
    this.spheres = spheres;
    this.geometry = spheres.get(96);
    const layer = (fragmentShader, scale, options = {}, extra = {}) => {
      const mat = new ShaderMaterial({
        vertexShader: vertex,
        fragmentShader,
        uniforms: this.uniforms,
        defines: { ...defines, ...extra },
        ...options,
      });
      const mesh = new Mesh(this.geometry, mat);
      mesh.scale.set(p.shape[0] * scale, p.shape[1] * polar * scale, p.shape[2] * scale);
      this.layers.push(mesh);
      this.group.add(mesh);
      return mesh;
    };
    layer(star ? photosphere : surface, 1);
    if (p.family === "comet" && !secondary) {
      this.activity = cometActivity(p.id, economy);
      this.group.add(this.activity);
    }
    const clear = { transparent: true, depthWrite: false };
    if (giant || p.radar) this.weather = layer(shell, p.id === 606 ? 1.009 : 1.003, clear);
    if (p.atmosphere) {
      const outer = airRadius(p.id);
      this.halo = layer(halo, outer, { ...clear, side: BackSide }, { OUTER: outer });
    }
    if (star) {
      this.halo = layer(corona, 1.35, { ...clear, side: BackSide, blending: AdditiveBlending });
      if (!secondary) {
        this.flares = prominences();
        this.group.add(this.flares);
      }
    }
    if (p.rings) {
      this.rings = new Rings(p, this.uniforms);
      this.group.add(this.rings.disk);
      if (!secondary) this.rings.prepare(this.group, economy);
    }
    if (p.jets) {
      this.uniforms.jetPhase = { value: 0 };
      this.plumes = jets(p, this.uniforms);
      this.group.add(this.plumes);
    }
  }

  update(b, { ms, effectSeconds }, camera, settings, segments) {
    const p = this.profile,
      u = this.uniforms;
    updateSphere(this, segments);
    this.group.quaternion.setFromRotationMatrix(basisMatrix(basis(b, ms)));
    const inverse = this.group.quaternion.clone().invert();
    const frame = u.bodyFrame.value;
    u.observer.value.copy(camera.position).sub(frame).multiplyScalar(frame.w).applyQuaternion(inverse);
    const occluders = updateLight(u, b);
    this.eclipsed = b.moon && totalEclipse(b, occluders);
    u.sunlight.value.copy(u.toSun.value).transformDirection(camera.matrixWorldInverse);
    u.localSun.value.copy(u.toSun.value).normalize().applyQuaternion(inverse);
    u.compressedMap.value = !!u.albedo.value?.isCompressedTexture;
    const scientific = p.id !== 10 && settings.mode === "science";
    u.scientific.value = scientific;
    if (this.activity) {
      this.activity.visible = !scientific && !settings.literal;
      if (this.activity.visible)
        this.activity.update(u.localSun.value, inverse, b.orbit.N, effectSeconds);
    }
    u.atmosphere.value = !!p.atmosphere && settings.atmosphere;
    u.fillLight.value = settings.fillLight;
    u.storms.value = settings.storms;
    u.enhanced.value = settings.enhanced;
    // Venus has a physical four-day cloud period. Other shader frequencies
    // are in hundredths of a radian, so 100 turns wrap without a jump.
    u.time.value = p.id === 299 ? ((ms - j2000) / (4 * 86400000)) % 1
      : (effectSeconds * .12) % (Math.PI * 200);
    if (this.halo) this.halo.visible = p.id === 10 || settings.atmosphere;
    if (this.weather) this.weather.visible = settings.atmosphere && !scientific;
    if (this.plumes) {
      u.jetPhase.value = (effectSeconds * .12 * .28) % 1;
      this.plumes.visible = !scientific && settings.jets;
    }
    if (this.flares) {
      this.flares.visible = !scientific;
      this.flares.children.forEach((f, i) => f.scale.setScalar(1 + 0.008 * Math.sin(u.time.value + i)));
    }
    if (this.rings) this.rings.update(!scientific && !settings.literal);
  }

  dispose() {
    const resources = new Set();
    this.group.traverse((o) => {
      if (o.isInstancedMesh) o.dispose();
      if (o.material) resources.add(o.material);
      if (o.geometry && o.geometry !== this.geometry) resources.add(o.geometry);
    });
    resources.forEach((r) => r.dispose());
    this.group.removeFromParent();
  }
}
