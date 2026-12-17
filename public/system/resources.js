import { Earth } from "../earth/body.js";
import { Body } from "./body.js";
import { SpherePool, detailLevel } from "./geometry.js";
import { MapCache } from "./maps.js";
import { config } from "./profiles.js";

// Shared between the atlas, the main scene and the background bodies.
// The prepared destination stays pinned while the camera crosses empty space.
export class RenderResources {
  models = new Map();
  programs = new WeakMap();

  constructor(renderer, invalidate, camera) {
    this.renderer = renderer;
    this.invalidate = invalidate;
    this.camera = camera;
    this.spheres = new SpherePool(invalidate);
    this.maps = new MapCache(renderer, invalidate);
  }

  compile(root, target = null) {
    const previous = this.renderer.getRenderTarget();
    try {
      if (target) this.renderer.setRenderTarget(target);
      return this.renderer.compileAsync(root, this.camera);
    } finally {
      if (target) this.renderer.setRenderTarget(previous);
    }
  }

  // Never poll a linking program synchronously in the drawing pass.
  warm(root, bloom) {
    if (this.programs.has(root)) return;
    const jobs = [this.compile(root)];
    if (bloom) jobs.push(this.compile(root, bloom.target), this.compile(bloom.scene));
    const programs = this.programs;
    const finish = () => {
      if (programs !== this.programs) return;
      programs.set(root, true);
      this.invalidate();
    };
    // If speculative compilation fails, let the normal draw path diagnose it.
    programs.set(root, Promise.allSettled(jobs).then(finish));
  }

  ready(root) {
    return this.programs.get(root) === true;
  }

  retire(model) {
    // Drivers can still query link status after a rapid change of target.
    // Detach immediately, but keep the handles alive until linking completes.
    model.group.removeFromParent();
    const pending = this.programs.get(model.group);
    if (pending instanceof Promise) pending.then(() => model.dispose());
    else model.dispose();
  }

  create(body, economy, secondary, bloom) {
    if (config(body).model) this.spheres.prepareShape(body.number);
    const model = body.id === 399
      ? new Earth(this.spheres, economy)
      : new Body(this.spheres, config(body), economy, secondary);
    this.warm(model.group, bloom);
    return model;
  }

  primary(body, tier, bloom) {
    const key = body.id + (tier === 2 ? "-eco" : "");
    const model = this.models.get(key) || this.create(body, tier === 2, false, bloom);
    this.models.delete(key);
    this.models.set(key, model);
    return model;
  }

  anticipate(body, diameter, tier) {
    const profile = config(body);
    if (!profile.model) this.spheres.prepare(detailLevel(diameter, tier === 2, profile.dem));
    this.maps.bind(profile, null, tier, diameter, false, true);
  }

  begin(tier) {
    this.maps.pinned.clear();
    if (this.plan) {
      const { body, diameter, detail } = this.plan;
      if (detail) this.anticipate(body, diameter, tier);
      else this.maps.bind(config(body), null, tier, diameter, true);
    }
  }

  end(tier, active) {
    const limit = tier === 2 ? 2 : 3;
    for (const [key, model] of this.models) {
      if (this.models.size <= limit) break;
      if (model === active || this.plan?.model === model) continue;
      this.retire(model);
      this.models.delete(key);
    }
    // Estimated RGBA + mipmaps, including Earth and secondary maps. Never
    // evict a visible texture just to fit the budget of a smaller device.
    this.maps.trim(tier === 2 ? 72e6 : tier === 4 ? 340e6 : 480e6);
  }

  dispose() {
    this.plan = null;
    this.programs = new WeakMap();
    for (const model of this.models.values()) model.dispose();
    this.models.clear();
    this.spheres.dispose();
    this.maps.dispose();
  }
}
