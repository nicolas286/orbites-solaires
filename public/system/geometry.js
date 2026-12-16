import { BufferAttribute, BufferGeometry, Sphere, SphereGeometry } from "../vendor/three.module.js";

export function detailLevel(diameter, economy, terrain) {
  if (diameter < 320) return 96;
  if (economy) return 160;
  if (diameter < 1400) return 256;
  return terrain && diameter > 2400 ? 768 : 512;
}

// One immutable unit sphere per level, shared by every layer and every body.
// Only the renderer owns the buffers. Models may borrow them but never dispose them.
export class SpherePool {
  items = new Map();
  shapes = new Map();
  requests = new Map();
  pending = new Set();

  constructor(invalidate) {
    this.invalidate = invalidate;
  }

  // The atlas and close-up share the measured triangular surface.
  async prepareShape(number) {
    if (this.shapes.has(number) || this.requests.has(number)) return;
    const request = new AbortController();
    this.requests.set(number, request);
    try {
      const response = await fetch("./assets/asteroids/" + number + ".mesh", {signal: request.signal});
      if (!response.ok) throw Error(response.statusText);
      const bytes = await response.arrayBuffer();
      if (request.signal.aborted) return;
      const [count, faces] = new Uint32Array(bytes, 0, 2);
      if (bytes.byteLength !== 8 + count * 12 + faces * 6) throw Error("Maillage incomplet");
      const mesh = new BufferGeometry();
      mesh.setAttribute("position", new BufferAttribute(new Float32Array(bytes, 8, count * 3), 3));
      mesh.setIndex(new BufferAttribute(new Uint16Array(bytes, 8 + count * 12), 1));
      mesh.computeVertexNormals();
      this.shapes.set(number, mesh);
    } catch {
      if (!request.signal.aborted) this.shapes.set(number, null);
    } finally {
      if (!request.signal.aborted) {
        this.requests.delete(number);
        this.invalidate();
      }
    }
  }

  prepare(segments) {
    if (segments < 256 || this.items.has(segments) || this.pending.has(segments) || this.disabled) return;
    try {
      if (!this.worker) {
        this.worker = new Worker(new URL("./sphere-worker.js", import.meta.url), { type: "module" });
        this.worker.onmessage = ({ data }) => this.receive(data);
        this.worker.onerror = () => this.fallback();
      }
      this.pending.add(segments);
      this.worker.postMessage(segments);
    } catch {
      this.fallback();
    }
  }

  receive({ segments, arrays: [index, position, normal, uv] }) {
    if (!this.pending.delete(segments)) return;
    const mesh = new BufferGeometry();
    mesh.setIndex(new BufferAttribute(index, 1));
    mesh.setAttribute("position", new BufferAttribute(position, 3));
    mesh.setAttribute("normal", new BufferAttribute(normal, 3));
    mesh.setAttribute("uv", new BufferAttribute(uv, 2));
    mesh.boundingSphere = new Sphere(undefined, 1);
    this.items.set(segments, mesh);
    this.invalidate();
  }

  get(segments) {
    this.prepare(segments);
    if (this.pending.has(segments)) {
      for (const n of [512, 256, 160]) {
        if (n < segments && this.items.has(n)) return this.items.get(n);
      }
      segments = 160;
    }
    if (!this.items.has(segments))
      this.items.set(segments, new SphereGeometry(1, segments, segments / 2));
    return this.items.get(segments);
  }

  stop() {
    this.worker?.terminate();
    this.worker = null;
    this.pending.clear();
  }

  fallback() {
    this.stop();
    this.disabled = true;
    this.invalidate();
  }

  dispose() {
    this.stop();
    for (const ticket of this.requests.values()) ticket.abort();
    this.requests.clear();
    for (const shape of this.shapes.values()) shape?.dispose();
    this.shapes.clear();
    for (const mesh of this.items.values()) mesh.dispose();
    this.items.clear();
  }
}

export function updateSphere(model, segments) {
  const geometry = model.spheres.shapes.get(model.profile?.number) || model.spheres.get(segments);
  if (model.geometry === geometry) return;
  model.geometry = geometry;
  for (const layer of model.layers) layer.geometry = geometry;
}
