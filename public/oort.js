import { AU, TAU, clamp } from "./vectors.js";
import { fadeIn, generator } from "./system/scatter.js";

// Illustrative envelope, not a catalogue or measured density profile.
// https://science.nasa.gov/solar-system/oort-cloud/facts/
export const innerAU = 2000, outerAU = 100000;
export const oortScale = (width, height) =>
  Math.max(12, Math.min(width - 36, height - 108)) / (2 * outerAU * AU);

// Uniform directions in 3D. A mixture of broad and logarithmic sampling
// keeps the core populated when zooming in. The scale itself stays linear.
export function sampleCloud(count) {
  const random = generator(1950, 76);
  const points = new Float32Array(count * 4);
  for (let i = 0; i < points.length; i += 4) {
    const z = 2 * random() - 1, azimuth = TAU * random();
    const r = random() < .24 ? innerAU * (outerAU / innerAU) ** random()
      : innerAU + (outerAU - innerAU) * Math.sqrt(random());
    const planar = r * Math.sqrt(1 - z * z);
    points[i] = planar * Math.cos(azimuth);
    points[i+1] = planar * Math.sin(azimuth);
    points[i+2] = r * z;
    points[i+3] = r;
  }
  return points;
}

export class OortCloud {
  // Over the 2025–2031 simulation interval these statistical tracers can
  // stay fixed. Only reproject on a change of camera or viewport.
  draw(ctx, view, [cx, cy], width, height, dpr) {
    const { right, up } = view;
    const scale = view.z * AU;
    const radius = scale * outerAU;
    const span = Math.min(width, height);
    const opacity = 1 - fadeIn(scale * innerAU / span, .55, 1.6);
    if (!opacity) return;
    const ratio = Math.min(dpr, 2);
    const key = [width, height, ratio, scale, ...right, ...up].join();
    if (this.key !== key) {
      this.key = key;
      this.points ??= sampleCloud(32000);
      this.layer ??= document.createElement("canvas").getContext("2d");
      const g = this.layer;
      const w = Math.round(width * ratio), h = Math.round(height * ratio);
      if (g.canvas.width !== w || g.canvas.height !== h) {
        g.canvas.width = w;
        g.canvas.height = h;
      }
      g.setTransform(ratio, 0, 0, ratio, 0, 0);
      g.clearRect(0, 0, width, height);
      const x0 = width / 2, y0 = height / 2;
      const glow = g.createRadialGradient(x0, y0, 0, x0, y0, radius);
      glow.addColorStop(0, "#75bce244");
      glow.addColorStop(.26, "#4b8ac036");
      glow.addColorStop(.74, "#3671ac22");
      glow.addColorStop(1, "#26649800");
      g.globalAlpha = Math.min(1, span / radius);
      g.fillStyle = glow;
      g.fillRect(0, 0, width, height);

      const data = this.points;
      const density = clamp(span / 750, .42, 1);
      const zoom = radius / span;
      const limit = Math.round(data.length / 4 * Math.min(1, density + .16 * zoom)) * 4;
      for (let i = 0; i < limit; i += 4) {
        const a = data[i], b = data[i+1], c = data[i+2];
        const x = x0 + (right[0]*a + right[1]*b + right[2]*c) * scale;
        const y = y0 - (up[0]*a + up[1]*b + up[2]*c) * scale;
        if (x < -2 || y < -2 || x > width || y > height) continue;
        const r = data[i+3];
        const depth = (view.fwd[0]*a + view.fwd[1]*b + view.fwd[2]*c) / r;
        const light = (.74 + .26 * depth) * (.22 + .78 * fadeIn(r*scale, 0, 62));
        const size = (.65 + (i % 43) / 53) * Math.min(1.7, .83 + zoom * .18);
        g.fillStyle = i % 20 ? "#9fd4ff" : "#c2fff5";
        g.globalAlpha = light * (.24 + (i % 31) / 84) * (1 - fadeIn(r / outerAU, .76, 1));
        g.fillRect(x - size/2, y - size/2, size, size);
      }
    }
    ctx.save();
    ctx.globalAlpha = opacity;
    ctx.globalCompositeOperation = "lighter";
    ctx.drawImage(this.layer.canvas, cx - width/2, cy - height/2, width, height);
    ctx.restore();
  }

  release() {
    this.layer = this.key = null;
  }
}
