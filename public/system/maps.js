import {
  Box2,
  CompressedTexture,
  DataTexture,
  Vector2,
  Texture,
  TextureLoader,
  RGB_ETC2_Format,
  SRGBColorSpace,
  RepeatWrapping,
  LinearMipmapLinearFilter,
} from "../vendor/three.module.js";

const path = "./assets/system/";
const compressed = new Set([10, 301, 499, 599, 699]);

async function loadImage(url, signal) {
  if (typeof createImageBitmap === "function") {
    const response = await fetch(url, { signal });
    if (!response.ok) throw Error(url);
    try {
      const bitmap = await createImageBitmap(await response.blob(), {
        imageOrientation: "flipY", premultiplyAlpha: "none", colorSpaceConversion: "none",
      });
      const texture = new Texture(bitmap);
      texture.flipY = false;
      texture.needsUpdate = true;
      return texture;
    } catch (error) {
      if (signal.aborted) throw error;
    }
  }
  return new TextureLoader().loadAsync(url);
}

function release(texture) {
  texture.dispose();
  texture.image?.close?.();
  texture.heightImage?.close();
}

// Keep the previous LOD bound until every row and mip level is ready.
// The decoded bitmap has already been vertically oriented by loadImage.
// Allocate immutable storage once and submit at most 4 MiB per frame.
function uploadSlice(renderer,job) {
  const {texture}=job;
  const {width,height}=texture.image;
  if(width*height<=2048*1024 || texture.flipY || texture.isCompressedTexture){
    renderer.initTexture(texture);
    return texture;
  }
  if(!job.target){
    const dest=job.target=new DataTexture(null,width,height);
    for(const key of ["wrapS","wrapT","magFilter","minFilter","anisotropy","colorSpace"])
      dest[key]=texture[key];
    dest.generateMipmaps=true;
    dest.source.dataReady=false;
    dest.needsUpdate=true;
    renderer.initTexture(dest);
    job.row=0;
  }
  const start=job.row;
  const end=Math.min(height,start+Math.max(1,Math.floor(1048576/width)));
  job.target.generateMipmaps=end===height;
  renderer.copyTextureToTexture(texture,job.target,
    new Box2(new Vector2(0,start),new Vector2(width,end)),new Vector2(0,start));
  job.row=end;
  if(end<height) return null;
  // Picking samples the original DEM on the CPU, even after the GPU upgrade.
  if (job.url.includes("-dem-")) {
    job.target.heightImage = texture.image;
    texture.dispose();
  } else release(texture);
  return job.target;
}

function discard(job){
  job.target?.dispose();
  release(job.texture);
}

async function loadETC(url, signal) {
  const response = await fetch(url, { signal });
  if (!response.ok) throw Error(url);
  const bytes = await response.arrayBuffer();
  const levels = [];
  let pos = 0;
  for (let width = 2048; width >= 1; width /= 2) {
    const height = Math.max(1, width / 2);
    const size = Math.ceil(width / 4) * Math.ceil(height / 4) * 8;
    levels.push({ width, height, data: new Uint8Array(bytes, pos, size) });
    pos += size;
  }
  if (pos !== bytes.byteLength) throw Error(url);
  const texture = new CompressedTexture(levels, 2048, 1024, RGB_ETC2_Format);
  texture.needsUpdate = true;
  return texture;
}

// All views share an LRU. A request stays pinned while visible or anticipated.
// Decoding and GPU upload are separate stages. Publish only initialized textures.
export class MapCache {
  items = new Map();
  pending = new Map();
  failed = new Set();
  pinned = new Set();
  queue = [];
  uploadFrame = 0;
  bytes = 0;

  constructor(renderer, invalidate) {
    this.renderer = renderer;
    this.invalidate = invalidate;
    this.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);
    this.etc = renderer.extensions.has("WEBGL_compressed_texture_etc");
  }

  url(name, width, etc = false) {
    if (String(name).startsWith("sky/")) return "./assets/" + name + "-" + width + ".webp";
    const earth = String(name).startsWith("earth/");
    return earth
      ? "./assets/" + name + "-" + width / 1024 + "k.webp"
      : path + name + "-" + width + (etc ? ".etc" : ".webp");
  }

  get(name, width, color = true, etc = false) {
    const url = this.url(name, width, etc);
    this.pinned.add(url);
    const found = this.items.get(url);
    if (found) {
      this.items.delete(url);
      this.items.set(url, found);
      return found.texture;
    }
    if (this.failed.has(url)) {
      if (etc) return this.get(name, width, color);
      return null;
    }
    if (!this.pending.has(url)) {
      const ticket = new AbortController();
      this.pending.set(url, ticket);
      this.load({ url, ticket, color, etc, repeat: name !== "rings" });
    }
    return null;
  }

  async load(job) {
    const { ticket, url, etc } = job;
    const { signal } = ticket;
    for (let attempt = 0; attempt < 2; attempt++) {
      if (signal.aborted) return;
      try {
        const texture = await (etc ? loadETC : loadImage)(url, signal);
        if (signal.aborted) return release(texture);
        if (job.color) texture.colorSpace = SRGBColorSpace;
        if (job.repeat) texture.wrapS = RepeatWrapping;
        texture.minFilter = LinearMipmapLinearFilter;
        texture.anisotropy = this.anisotropy;
        this.queue.push({ ...job, texture });
        this.schedule();
        return;
      } catch {
        if (signal.aborted) return;
        if (!attempt) await new Promise((resolve) => setTimeout(resolve, 250));
      }
    }
    this.fail(url);
  }

  fail(url) {
    this.pending.delete(url);
    this.failed.add(url);
    this.invalidate();
  }

  schedule() {
    if (this.uploadFrame || !this.queue.length) return;
    this.uploadFrame = requestAnimationFrame(() => {
      this.uploadFrame = 0;
      // Prioritise previews and the first usable map over ongoing HD upgrades.
      const first=this.queue.findIndex(({texture:{image}})=>image.width*image.height<=2048*1024);
      const [job]=this.queue.splice(Math.max(0,first),1);
      const { ticket, url, etc }=job;
      if (ticket.signal.aborted) discard(job);
      else {
        try {
          const texture=uploadSlice(this.renderer,job);
          if(!texture){
            this.queue.push(job);
            this.schedule();
            return;
          }
          const { width, height } = texture.image;
          const cost = etc ? 1400000 : Math.ceil(5.34 * width * height);
          this.items.set(url, { texture, cost });
          this.bytes += cost;
          this.pending.delete(url);
          this.invalidate();
        } catch {
          discard(job);
          this.fail(url);
        }
      }
      this.schedule();
    });
  }

  // Calling with no uniforms prepares the destination without mutating a
  // model that might still be visible at the departure end of a flight.
  bind(p, uniforms, tier, diameter, secondary = false, preview = false) {
    let ready = true;
    const requested = Math.min(tier * 1024, diameter > 1550 ? 8192 : diameter > 470 ? 4096 : 2048);
    const bind = (key, name, max, color = true) => {
      const etc = tier === 2 && this.etc && compressed.has(name);
      const small = "small/" + String(name).replace("earth/", "");
      let map;
      if (secondary && max > 512) {
        const base = this.get(small, 512, color);
        const large = base && diameter >= 240 && max >= 2048 && p.id !== 399;
        map = (large && this.get(name, 2048, color, etc)) || base;
      } else {
        const size = Math.min(requested, max);
        const low = Math.min(2048, max);
        // A resident 4K map already contains the smaller mip levels. Keep it
        // across the 2K threshold and while an 8K replacement is being decoded.
        const medium = tier >= 4 && max >= 4096 && this.items.has(this.url(name, 4096));
        if (size > low && this.items.has(this.url(name, size)))
          map = this.get(name, size, color);
        else {
          const base = medium ? this.get(name, 4096, color) : this.get(name, low, color, etc);
          map = (base && size > base.image.width && this.get(name, size, color)) || base;
        }
        // Keep the full request pinned so the preview upgrades automatically.
        if (!map && max > 512 && (preview || this.failed.has(this.url(name, low))))
          map = this.get(small, 512, color);
      }
      if (!map) ready = false;
      if (uniforms) uniforms[key].value = map || null;
    };
    if (p.id === 399) {
      bind("dayMap", "earth/day", 8192);
      bind("terrain", "earth/terrain", 4096, false);
      bind("clouds", "earth/clouds", 4096, false);
      bind("night", "earth/night", 4096);
    } else {
      if (p.maxMap) bind("albedo", p.id, p.maxMap);
      if (p.dem) {
        bind("heightMap", p.id + "-dem", p.dem[2], false);
        const image = uniforms?.heightMap.value?.image;
        if (image) uniforms.texel.value.set(1 / image.width, 1 / image.height);
      }
      if (p.id === 299) bind("veil", "venus", 4096);
      if (p.id === 606) bind("veil", "titan", 2048);
      if (p.id === 699) {
        const rings = this.get("rings", 4096);
        if (uniforms) uniforms.ringTex.value = rings;
        if (!rings) ready = false;
      }
    }
    return ready;
  }

  trim(budget) {
    for (const [url, { texture, cost }] of this.items) {
      if (this.bytes <= budget) break;
      if (this.pinned.has(url)) continue;
      release(texture);
      this.items.delete(url);
      this.bytes -= cost;
    }
    for (const [url, ticket] of this.pending) {
      if (this.pinned.has(url)) continue;
      ticket.abort();
      this.pending.delete(url);
    }
    this.queue = this.queue.filter(job => {
      if (!job.ticket.signal.aborted) return true;
      discard(job);
      return false;
    });
    if (!this.queue.length && this.uploadFrame) {
      cancelAnimationFrame(this.uploadFrame);
      this.uploadFrame = 0;
    }
  }

  dispose() {
    this.pinned.clear();
    this.trim(0);
    this.failed.clear();
  }
}
