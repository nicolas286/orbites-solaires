// A tile spans 256 intervals. The extra samples on all four sides keep
// central differences continuous across equal-resolution neighbours.
export const intervals = 256;
export const width = intervals + 3;

export function decode(bytes) {
  if (bytes.length !== width * width * 4) throw Error("Taille de tuile incorrecte");
  for (let row = 0; row < bytes.length; row += width * 4)
    for (let i = row + 4; i < row + width * 4; i++) bytes[i] += bytes[i-4];
  return bytes;
}

async function load(path, id, signal) {
  const response = await fetch(new URL("./" + path + "/" + id + ".bin", import.meta.url), { signal });
  if (!response.ok) throw Error("Tuile " + id + " · HTTP " + response.status);
  const stream = response.body.pipeThrough(new DecompressionStream("gzip"));
  return decode(new Uint8Array(await new Response(stream).arrayBuffer()));
}

export function ground(tile, x, y, segments) {
  // Follow the very triangles displayed, including when a parent is standing
  // in for four higher-resolution tiles that are still in flight.
  const u = (x - tile.x) * segments / tile.size;
  const v = (y - tile.y) * segments / tile.size;
  const i = Math.min(segments-1, Math.floor(u)), j = Math.min(segments-1, Math.floor(v));
  const du = u-i, dv = v-j;
  const h = (a,b) => {
    const k = 4 * (width + 1 + (a + b*width) * intervals/segments);
    return (tile.data[k]*256 + tile.data[k+1]) / 4 - 8192;
  };
  return du+dv <= 1
    ? h(i,j)*(1-du-dv) + h(i+1,j)*du + h(i,j+1)*dv
    : h(i+1,j+1)*(du+dv-1) + h(i,j+1)*(1-du) + h(i+1,j)*(1-dv);
}

export class TilePyramid {
  cache = new Map();
  pending = new Map();
  failed = new Set();
  controller = new AbortController();

  constructor(region, invalidate) {
    this.region = region;
    this.invalidate = invalidate;
  }

  request(id) {
    const { signal } = this.controller;
    const timeout = setTimeout(() => this.pending.get(id)?.abort(), 12000);
    const ticket = new AbortController();
    this.pending.set(id, ticket);
    load(this.region.path, id, ticket.signal).then(data => {
      if (!signal.aborted) this.cache.set(id, { id, data });
    }).catch(() => {
      if (!signal.aborted) this.failed.add(id);
    }).finally(() => {
      clearTimeout(timeout);
      this.pending.delete(id);
      if (!signal.aborted) this.invalidate();
    });
  }

  select(flight, economy) {
    const keep = new Set(), queue = [], leaves = [];
    const { x, y, heading, altitude, angle } = flight;
    const ahead = Math.min(1250, altitude * Math.tan(Math.min(angle,1.48)) * .68);
    const tx = x + Math.sin(heading)*ahead, ty = y - Math.cos(heading)*ahead;
    const get = (level, i, j) => {
      const id = [level,i,j].join("-");
      keep.add(id);
      const tile = this.cache.get(id);
      const size = this.region.size / 2**level;
      const left = size*i - this.region.size/2, top = size*j - this.region.size/2;
      const distance = Math.hypot(Math.max(0, Math.abs(tx-left-size/2)-size/2),
        Math.max(0, Math.abs(ty-top-size/2)-size/2));
      if (tile) return Object.assign(tile, { level, x:left, y:top, size, distance });
      if (!this.pending.has(id) && !this.failed.has(id)) queue.push({id, distance});
    };
    const visit = (tile, i, j) => {
      const { level, size, distance, x, y } = tile;
      // The CTX pyramid has complete coverage through L3. Only central
      // quadrants have children thereafter. Never expose a half-ready quartet.
      const extent = level < 3 ? Infinity : level <= 4 ? 4096 : 2048;
      const forward = (x+size/2-flight.x)*Math.sin(heading) - (y+size/2-flight.y)*Math.cos(heading);
      const behind = angle > 1 && forward < -size*.72;
      if (!behind && level < (economy ? 6 : 7) && Math.max(Math.abs(x+size/2),Math.abs(y+size/2)) < extent &&
          size > Math.max(altitude*.72, distance*1.35)) {
        const children = [0,1,2,3].map(k => get(level+1, 2*i+k%2, 2*j+(k>>1)));
        if (children.every(Boolean)) {
          children.forEach((child,k) => visit(child, 2*i+k%2, 2*j+(k>>1)));
          return;
        }
      }
      leaves.push(tile);
    };
    const root = get(0,0,0);
    if (root) visit(root,0,0);
    queue.sort((a,b) => a.distance - b.distance);
    const free = Math.max(0, (economy ? 3 : 5) - this.pending.size);
    for (const {id} of queue.slice(0,free))
      this.request(id);
    for (const [id, tile] of this.cache) {
      if (this.cache.size <= (economy ? 76 : 112)) break;
      if (!keep.has(id)) {
        tile.dispose?.();
        this.cache.delete(id);
      }
    }
    this.degraded = [...this.failed].some(id => keep.has(id));
    return leaves;
  }

  dispose() {
    this.controller.abort();
    for (const ticket of this.pending.values()) ticket.abort();
    for (const tile of this.cache.values()) tile.dispose?.();
    this.cache.clear();
  }
}
