import {
  ACESFilmicToneMapping,
  OrthographicCamera,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from "../vendor/three.module.js";
import { basisMatrix } from "../earth/body.js";
import { qualityLimits } from "../earth/resources.js";
import { CelestialSky } from "../earth/sky.js";
import { approach, distanceInRadii, focal, fullSky } from "../earth/camera.js";
import { RenderResources } from "./resources.js";
import { detailLevel } from "./geometry.js";
import { byId } from "../astronomy.js";
import { config, projectedExtent, discPadding } from "./profiles.js";
import { SolarBloom } from "./star.js";
import { Neighbours } from "./neighbours.js";
import { SkyTargets } from "./targets.js";
import { BeltScene } from "../asteroids/belt.js";
import { OrbitalSurface, TerrainRenderer } from "../terrain/renderer.js";
import { PhotoMosaic } from "../terrain/ctx.js";
import { SurfaceAtlas } from "../terrain/atlas.js";

// Floating origin at the tracked body. No AU-sized translation reaches WebGL.
export class SystemEngine {
  atlases = new Map();
  drawAtlas(ctx,width,height,family){
    const {key}=this.current.profile.atlas;
    if(!this.atlases.has(key)) this.atlases.set(key,new SurfaceAtlas(key));
    this.atlases.get(key).draw(ctx,this,width,height,family);
  }
  scene = new Scene();
  targets = new SkyTargets();
  sky = new CelestialSky();
  perspective = new PerspectiveCamera(40);
  skyCamera = new PerspectiveCamera();
  top = new OrthographicCamera();
  miniature = new OrthographicCamera(-1, 1, 1, -1, 0.1, 30);
  origin = new Vector3();
  budget = 1;
  last = 0;
  samples = 0;
  elapsed = 0;

  constructor(canvas, invalidate, report) {
    this.canvas = canvas;
    const context = canvas.getContext("webgl2", { alpha: true, antialias: true });
    if (!context) throw Error("WebGL 2 indisponible");
    this.renderer = new WebGLRenderer({ canvas, context, alpha: true, antialias: true });

    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.debug.onShaderError = (gl, program, vert, frag) => {
      const log = [gl.getShaderInfoLog(vert), gl.getShaderInfoLog(frag), gl.getProgramInfoLog(program)]
        .filter(Boolean).join(" ");
      console.error("Orbites · WebGL", log);
      report({ message: "WebGL · " + (log || "Échec de compilation") });
    };
    this.resources = new RenderResources(this.renderer, invalidate, this.perspective);
    this.neighbours = new Neighbours(this.resources);
    this.scene.add(this.sky, this.neighbours.group);
    canvas.addEventListener("webglcontextlost", () => {
      this.lost = true;
      // Detach Three's resource disposal listeners before it rebuilds its
      // caches, otherwise they will try deleting handles from the old context.
      this.release();
      invalidate();
    });
    canvas.addEventListener("webglcontextrestored", () => {
      this.lost = false;
      invalidate();
    });
  }

  // An intentional wait between draws is not evidence of GPU overload.
  idle() {
    this.last = 0;
  }

  adapt(t) {
    const dt = t - this.last;
    const idle = !this.last;
    this.last = t;
    if (idle || dt <= 0 || dt > 250) return;
    this.elapsed += dt;
    if (++this.samples < 24) return;
    const mean = this.elapsed / this.samples;
    if (mean > 32) this.budget = Math.max(0.55, this.budget - 0.15);
    else if (mean < 18) this.budget = Math.min(1, this.budget + 0.05);
    this.samples = this.elapsed = 0;
  }

  primary(body, tier) {
    const hdr = body.id === 10 && tier > 2 && this.renderer.extensions.has("EXT_color_buffer_float");
    if (hdr) this.bloom ??= new SolarBloom();
    this.resources.warm(this.sky);
    return this.resources.primary(body, tier, hdr ? this.bloom : null);
  }

  plan(body, detail, pixels, settings) {
    if (this.lost) return;
    const { tier, dpr } = qualityLimits(this.renderer, settings.quality);
    const scale = Math.min(devicePixelRatio, dpr);
    const diameter = pixels * scale;
    const previous = this.resources.plan;
    if (previous?.body === body && previous.detail === detail && previous.tier === tier) {
      previous.diameter = diameter;
      return;
    }
    const model = detail ? this.primary(body, tier) : this.neighbours.model(body);
    this.resources.plan = { body, detail, diameter, model, tier };
    this.resources.begin(tier);
    // A moon's parent and the atlas variant can both enter the view in flight.
    if (detail) this.neighbours.model(body);
    if (body.moon) this.neighbours.model(byId[body.parent]);
  }

  resetFailures() {
    this.resources.maps.failed.clear();
    this.degraded = false;
  }

  cancelPlan() {
    this.resources.plan = null;
  }

  // The atlas uses the same materials in an orthographic pass, then blits
  // each disc immediately, preserving the Canvas orbital drawing order.
  beginAtlas(settings, preview, viewport) {
    this.atlasCount = 0;
    this.atlasTier = qualityLimits(this.renderer, settings.quality).tier;
    if (!preview) this.resources.begin(this.atlasTier);
    this.neighbours.begin();
    const side = this.atlasTier === 2 ? 384 : 768;
    if (viewport && settings.quality === "auto") this.adapt(viewport.t);
    this.atlasScale = Math.min(devicePixelRatio, this.atlasTier === 2 ? 1 : 1.5) *
      (viewport && settings.quality === "auto" ? this.budget : 1);
    const w = viewport ? Math.floor(viewport.width * this.atlasScale) : side;
    const h = viewport ? Math.floor(viewport.height * this.atlasScale) : side;
    if (this.canvas.width !== w || this.canvas.height !== h) this.renderer.setSize(w, h, false);
    this.renderer.setClearColor(0, 0);
    this.renderer.toneMappingExposure = 1.05;
  }

  // During flights reuse the WebGL sky instead of rebuilding the CPU atlas
  // on every change of orientation. The static atlas needs no WebGL context.
  drawSky(ctx, {width, height, f, right, up, fwd}) {
    this.resources.warm(this.sky);
    if (!this.resources.ready(this.sky)) return false;
    const camera = this.skyCamera;
    camera.aspect = width / height;
    camera.fov = 360 / Math.PI * Math.atan(height / (2 * f));
    camera.updateProjectionMatrix();
    camera.quaternion.setFromRotationMatrix(basisMatrix([right, up, fwd]));
    this.sky.update(1, this.atlasScale, true, false, this.resources.maps);
    this.renderer.setClearColor(0x040913, 1);
    this.renderer.render(this.sky, camera);
    ctx.drawImage(this.canvas, 0, 0, width, height);
    this.renderer.setClearColor(0, 0);
    return true;
  }

  drawBelt(ctx, frame) {
    this.belt ??= new BeltScene(this.resources);
    return this.belt.draw(this.renderer, ctx, {
      ...frame, scale: this.atlasScale, economy: this.atlasTier === 2 || frame.width < 600,
    });
  }

  disc(ctx, object, view, clock, settings, dpr) {
    const { b, x, y, r } = object;
    const pad = discPadding(b);
    const side = Math.min(this.canvas.width, this.canvas.height, Math.ceil(2 * r * pad * dpr * 1.5));
    const camera = this.miniature;
    camera.left = camera.bottom = -pad;
    camera.right = camera.top = pad;
    camera.updateProjectionMatrix();
    camera.position.fromArray(view.fwd).multiplyScalar(10);
    camera.quaternion.setFromRotationMatrix(basisMatrix([view.right, view.up, view.fwd]));
    camera.updateMatrixWorld();
    const item = this.neighbours.prepare(
      b,
      this.origin,
      1,
      2 * r * dpr,
      camera,
      clock,
      settings,
      this.atlasTier,
    );
    this.atlasCount++;
    if (item.dot.visible) return false;
    this.renderer.setViewport(0, 0, side, side);
    this.renderer.render(item.root, camera);
    ctx.drawImage(
      this.canvas,
      0,
      this.canvas.height - side,
      side,
      side,
      x - pad * r,
      y - pad * r,
      2 * pad * r,
      2 * pad * r,
    );
    return true;
  }

  endAtlas() {
    this.neighbours.end(this.atlasCount);
    this.resources.end(this.atlasTier, this.current);
    this.renderer.setViewport(0, 0, this.canvas.width, this.canvas.height);
  }

  clearTerrain() {
    this.terrain?.dispose();
    this.terrain = null;
  }

  clearPhotos() {
    this.photos?.clear();
    this.photos=null;
  }

  pausePhotos() {
    const mosaic=this.photos;
    if(!mosaic || mosaic.expiry) return;
    mosaic.pause();
    mosaic.expiry=setTimeout(()=>{
      if(this.photos===mosaic) this.clearPhotos();
    },mosaic.model.economy?3500:8000);
  }

  draw({ width, height, view, object, flat, clock, settings, t, flight, zoomLog = 0, reduced = false, slow = false }) {
    if (this.lost) return false;
    if (reduced) settings = { ...settings, quality: "low" };
    const { r, x, y, b } = object;
    const { tier, dpr } = qualityLimits(this.renderer, settings.quality);
    if (settings.quality === "auto") this.adapt(t);
    const scale = Math.min(devicePixelRatio, dpr) * (settings.quality === "auto" ? this.budget : 1);
    const diameter = r * 2 * scale;
    const p = config(b);
    const economy = tier === 2;
    const resources = this.resources;
    resources.begin(tier);
    const model = this.primary(b, tier);
    if (this.photos && (this.photos.model!==model || flat || !settings.ctx)) this.clearPhotos();
    if (this.terrain && (this.terrain.model !== model || flat)) this.clearTerrain();
    else if (this.terrain?.flight && !flight) this.terrain.leaveFlight();
    if (this.current !== model) {
      this.current?.group.removeFromParent();
      this.current = model;
      this.scene.add(model.group);
    }
    const maps = resources.maps;
    const ready = maps.bind(p, model.uniforms, tier, diameter, reduced && b.id === 399, true);
    this.degraded = [...maps.pinned].some(url => url.endsWith(".webp") && maps.failed.has(url));
    if (p.model && !resources.spheres.shapes.has(b.number)) return false;
    if (!ready) return false;
    // Async compilation is an optimization. If the driver never reports
    // completion, let Three perform the normal first draw and shader checks.
    if (!slow && (!resources.ready(model.group) || !resources.ready(this.sky))) return false;
    const end=fullSky(width,height,b), start=Math.min(22,end*.5);
    const fade = flat ? 0 : Math.min(1, Math.max(0, (projectedExtent(b,r)-start)/(end-start)));
    this.sky.update(fade, scale, economy, !!(b.id === 10 && !economy && fade === 1 && this.bloom), maps);
    this.renderer.setClearColor(0x040913, fade);
    if (
      this.canvas.width !== Math.floor(width * scale) ||
      this.canvas.height !== Math.floor(height * scale)
    )
      this.renderer.setSize(Math.floor(width * scale), Math.floor(height * scale), false);
    const camera = flat ? this.top : this.perspective;
    const distance = flat ? 4 : distanceInRadii(height, r);
    // Inside the annulus the nearest ice grains can be much closer than
    // the planet. A planet-only near plane would clip the entire local patch.
    const nearRings = p.rings && distance < p.rings[1] + 0.25;
    camera.near = nearRings ? 0.0005 : Math.max(.00001, (distance - (p.extent || 1)) * 0.1);
    if (flight) camera.near = Math.max(.000003, (distance-1)*.025);
    // A moon inside an annulus shares its parent's uncompressed depth.
    // From Pan the far side of the rings is nearly 20,000 moon radii away.
    camera.far = p.smallMoon ? 30000 : 500;
    if (flat) {
      camera.right = width / (2 * r);
      camera.left = -camera.right;
      camera.top = height / (2 * r);
      camera.bottom = -camera.top;
    }
    camera.setViewOffset(width, height, width / 2 - x, height / 2 - y, width, height);
    camera.position.fromArray(view.fwd).multiplyScalar(distance);
    camera.quaternion.setFromRotationMatrix(basisMatrix([view.right, view.up, view.fwd]));
    if (!flat && !flight && !p.atlas) {
      const { pitch, angle } = approach(distance);
      camera.position.applyAxisAngle(new Vector3(...view.right), angle - pitch);
      camera.rotateX(angle);
    }
    camera.updateMatrixWorld();
    const segments = detailLevel(diameter, economy, p.dem && this.budget > 0.75);
    model.update(b, clock, camera, settings, segments);
    // Let the driver link both terrain programs during orbital approach.
    // Regional elevation is fetched only below the survey's LOD threshold.
    if (p.atlas && !flat && (distance<5 || flight) && !this.terrain)
      this.terrain = b.id===499 ? new TerrainRenderer(model,this.renderer,resources) : new OrbitalSurface(model);
    this.terrain?.planet?.stereo.update(model,camera,(distance-1)*p.radius);
    if (flight) {
      this.terrain.flight = flight;
      this.terrain.update(camera, distance);
      if (flight.ready && settings.atmosphere && !flight.night && distance < 1.004)
        this.sky.visible = false;
      camera.updateMatrixWorld();
      model.uniforms.sunlight.value.copy(model.uniforms.toSun.value).transformDirection(camera.matrixWorldInverse);
    }
    const altitude=(distance-1)*p.radius;
    const approaching=zoomLog>.02 && (distanceInRadii(height,r*Math.exp(zoomLog))-1)*p.radius<2000;
    if (model.uniforms.ctxBlend && settings.ctx && !flat && (altitude<2000 || (approaching && altitude<3200))) {
      this.photos ??= new PhotoMosaic(model,resources.invalidate);
      this.photos.update(camera,altitude,approaching,Math.abs(zoomLog)>.02);
    } else this.pausePhotos();
    this.neighbours.group.visible = !reduced && !flat;
    if (this.neighbours.group.visible)
      this.neighbours.update(b, camera, focal(height), clock, settings, tier, scale);
    resources.end(tier, model);
    this.renderer.toneMappingExposure = b.id === 10 ? Math.min(0.95, 0.49 + 0.047 * distance) : 1.05;
    // Recover highlights in the lunar highlands independently of tile arrival.
    if (b.id===301) this.renderer.toneMappingExposure*=.72+.28*Math.min(1,altitude/2000);
    if (b.id === 10 && !economy && fade === 1 && this.bloom) {
      this.bloom.render(this.renderer, this.scene, camera, r);
    } else this.renderer.render(this.scene, camera);
    this.sky.visible = true;
    if (!flat) this.targets.update(camera, width, height, b, model, this.neighbours);
    return true;
  }

  release() {
    this.clearPhotos();
    this.clearTerrain();
    this.belt?.dispose();
    this.belt = null;
    this.targets = new SkyTargets();
    this.current = null;
    this.bloom?.dispose();
    this.bloom = null;
    this.neighbours.release();
    this.resources.dispose();
    this.sky.dispose();
    if (!this.lost) this.renderer.setSize(1, 1, false);
    this.last = 0;
  }
}
