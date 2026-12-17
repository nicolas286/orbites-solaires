import { clamp, RAD } from "../vectors.js";

export function unpack(bytes, size) {
  const count = bytes.length/2;
  if (count !== size*size && !(size===1440 && count===720*size)) throw Error("Grille MOLA tronquée");
  const values = new Int16Array(count);
  for (let i=0; i<count; i++) {
    values[i] = bytes[i] | bytes[count+i]<<8;
    if (i>=size) values[i] += values[i-size];
  }
  for (let row=0; row<count; row+=size)
    for (let i=row+1; i<row+size; i++) values[i] += values[i-1];
  return values;
}

function read(data, width, x, y, wrap=false) {
  const i = Math.floor(x), j = Math.floor(y);
  const a = x-i, b = y-j;
  const left = j*width+i, right = left+(wrap && i===width-1 ? 1-width : 1);
  return (data[left]*(1-a)+data[right]*a)*(1-b) +
    (data[left+width]*(1-a)+data[right+width]*a)*b;
}

export function sector(lon,lat) {
  const row = Math.min(17,Math.floor((90-lat)/10));
  if (row===0) return "north";
  if (row===17) return "south";
  return Math.floor((lon+180)/10)%36 + "-" + row;
}

// Keep requests in the neighbourhood of the observer. The mesh can extend
// to the horizon, where its lower resolution overview is sufficient.
export class Mola {
  maps = new Map();
  pending = new Map();
  failed = new Set();
  version = 0;

  constructor(invalidate) {
    this.invalidate = invalidate;
  }

  update(flight, science) {
    const lon = flight.lon/RAD, lat = flight.lat/RAD;
    this.primary = sector(lon,lat);
    const wanted = new Set([this.primary,"overview"]);
    if (!science && flight.altitude<35000) wanted.add("detail");
    const dx = Math.min(10,2/Math.max(.1,Math.cos(flight.lat)));
    for (const i of [-dx,0,dx]) for (const j of [-2,0,2])
      wanted.add(sector((lon+i+540)%360-180,clamp(lat+j,-90,90)));
    for (const [id,ticket] of this.pending)
      if (!wanted.has(id)) { ticket.abort(); this.pending.delete(id); }
    for (const id of wanted) {
      if (this.maps.has(id)) {
        const data = this.maps.get(id);
        this.maps.delete(id);
        this.maps.set(id,data);
      } else if (!this.pending.has(id) && !this.failed.has(id)) this.request(id);
    }
    for (const id of this.maps.keys()) {
      if (this.maps.size<=12) break;
      if (!wanted.has(id)) { this.maps.delete(id); this.version++; }
    }
  }

  async request(id) {
    const controller = new AbortController();
    this.pending.set(id,controller);
    const path = id==="detail" ? "./detail.bin" : "./mola/"+id+".bin";
    try {
      const response = await fetch(new URL(path,import.meta.url),{signal:controller.signal});
      if (!response.ok) throw Error(path);
      const stream = response.body.pipeThrough(new DecompressionStream("gzip"));
      const data = new Uint8Array(await new Response(stream).arrayBuffer());
      if (controller.signal.aborted) return;
      if (id==="detail" && data.length!==1024**2) throw Error(path);
      const n = id==="overview" ? 1440 : id==="north" || id==="south" ? 1345 : 642;
      this.maps.set(id,id==="detail" ? data : unpack(data,n));
    } catch {
      if (!controller.signal.aborted) this.failed.add(id);
    } finally {
      if (!controller.signal.aborted) {
        this.pending.delete(id);
        this.version++;
        this.invalidate();
      }
    }
  }

  height(lon,lat) {
    const u = (lon/RAD + 180)%360, v = 90-lat/RAD;
    const i = Math.floor(u/10), j = Math.floor(v/10);
    if (j===0 || j>=17) {
      const cap = this.maps.get(j===0 ? "north" : "south");
      const d = Math.min(v,180-v)*64;
      if (cap) return read(cap,1345,672+Math.cos(lon)*d,672+Math.sin(lon)*d);
    } else {
      const tile = this.maps.get(i+"-"+j);
      if (tile) return read(tile,642,(u-10*i)*64+.5,(v-10*j)*64+.5);
    }
    const overview = this.maps.get("overview");
    return overview ? read(overview,1440,(u*4+1439.5)%1440,clamp(v*4-.5,0,718.999),true) : 0;
  }

  dispose() {
    for (const ticket of this.pending.values()) ticket.abort();
    this.maps.clear();
  }
}
