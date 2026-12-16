import { AU, DAY, TAU, dot } from "../vectors.js";
export const beltEpoch = Date.UTC(2025, 0, 1);
export const beltScale = (width, height) => Math.max(12, Math.min(width - 32, (height - 110) * 1.18)) / (7.4 * AU);
export const resonances = [[2.50, "3:1"], [2.82, "5:2"], [2.96, "7:3"], [3.27, "2:1"]];

export async function population(name) {
  const outer = name === "kuiper";
  const response = await fetch(outer ? "./assets/kuiper/overview.bin" : "./assets/asteroids/" + name + ".bin");
  if (!response.ok) throw Error("Catalogue orbital indisponible");
  const bytes = await response.arrayBuffer();
  if (!bytes.byteLength || bytes.byteLength % 12 || (!outer && bytes.byteLength !== (name === "belt" ? 100000 : 2048) * 12))
    throw Error("Catalogue orbital incomplet");
  return new Uint16Array(bytes);
}

// CPU subset for the distant atlas and WebGL fallback. The full view evaluates
// these same Kepler orbits in parallel in the vertex shader.
export class BeltOverview {
  constructor(name = "overview") {
    this.name = name;
  }

  async load(redraw) {
    this.orbits = await population(this.name);
    this.points = new Float32Array(this.orbits.length / 2);
    this.sample = null;
    redraw();
  }

  // Only for the diffuse sample. Resolve it once per simulated minute,
  // then reuse the same 3D points while the observer pans or rotates.
  propagate(ms, outer) {
    const minute = Math.floor((ms - beltEpoch) / 60000);
    if (minute === this.sample) return;
    this.sample = minute;
    const days = minute / 1440;
    const data = this.orbits;
    for (let j = 0; j < data.length; j += 6) {
      const a = outer ? 30 + 20 * data[j] / 65535 : 1.5 + 2 * data[j] / 65535;
      const e = data[j+1] / 65535;
      const i = data[j+2] * TAU / 262140, node = data[j+3] * TAU / 65535;
      const w = data[j+4] * TAU / 65535;
      const m = data[j+5] * TAU / 65535 + .01720209895 * days / (a * Math.sqrt(a));
      let E = m;
      for (let k = 0; k < 4; k++) E -= (E - e*Math.sin(E) - m)/(1 - e*Math.cos(E));
      const x = a*(Math.cos(E)-e), y = a*Math.sqrt(1-e*e)*Math.sin(E);
      const u = x*Math.cos(w)-y*Math.sin(w), v = x*Math.sin(w)+y*Math.cos(w);
      const k = j/2;
      this.points[k] = u*Math.cos(node)-v*Math.cos(i)*Math.sin(node);
      this.points[k+1] = u*Math.sin(node)+v*Math.cos(i)*Math.cos(node);
      this.points[k+2] = v*Math.sin(i);
    }
  }

  draw(ctx, view, center, ms, opacity) {
    if (!this.orbits) return;
    const outer = this.name === "kuiper";
    this.propagate(ms,outer);
    const scale = AU * view.z;
    ctx.save();
    ctx.fillStyle = outer ? "#9dcfe7" : "#ddc7ae";
    ctx.globalAlpha = opacity * (outer ? Math.min(.60, .12 + scale/24) : Math.min(.57, .115 + scale / 280));
    const data = this.orbits, p = [0,0,0];
    for (let j = 0; j < data.length; j += 6) {
      p[0]=this.points[j/2];
      p[1]=this.points[j/2+1];
      p[2]=this.points[j/2+2];
      const size = (outer ? .85 : .66) + (data[j+4] % 61) / 78;
      ctx.fillRect(center[0]+scale*dot(view.right,p), center[1]-scale*dot(view.up,p),size,size);
    }
    ctx.restore();
  }
}

export function drawResonances(ctx, view, center) {
  ctx.save();
  ctx.strokeStyle = "#83e3ddbd";
  ctx.fillStyle = "#bdfff7";
  ctx.font = "500 12px system-ui";
  ctx.setLineDash([3,5]);
  for (const [j,[radius,name]] of resonances.entries()) {
    const r = AU*view.z*radius;
    const xy = angle => {
      const p = [Math.cos(angle)*r, Math.sin(angle)*r, 0];
      return [center[0]+dot(view.right,p), center[1]-dot(view.up,p)];
    };
    ctx.beginPath();
    for (let k = 0; k <= 180; k++) ctx.lineTo(...xy(k*TAU/180));
    ctx.stroke();
    const [x,y] = xy(.13+j*.34);
    ctx.save();
    ctx.fillStyle = "#071421f2";
    ctx.fillRect(x-4,y-12,27,17);
    ctx.restore();
    ctx.fillText(name,x,y);
  }
  ctx.restore();
}
