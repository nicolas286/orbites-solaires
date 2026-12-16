import { fadeIn, generator } from "./scatter.js";

// The apparent radius stays geometric. Only the response of the virtual
// lens changes as the Sun fills the frame, including across renderer changes.
export function solarExposure(radius, shortSide) {
  return 1 - fadeIn(radius / shortSide, .025, .215);
}

function glow(ctx, x, y, radius, stops) {
  const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
  for (const [t, color] of stops) gradient.addColorStop(t, color);
  ctx.fillStyle = gradient;
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

// Bake the diffraction pattern once. The aperture stays fixed relative to
// the sensor as the user orbits. No per-frame noise or full-screen blur.
let aperture;
function diffraction() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 768;
  const ctx = canvas.getContext("2d");
  ctx.translate(384, 384);
  glow(ctx, 0, 0, 384, [
    [0, "#fffff9"], [.04, "#fffadfe8"], [.09, "#ffe6b4ae"],
    [.16, "#ffbd7472"], [.3, "#ff974038"], [.56, "#ff9f5514"], [1, "#ffb46e00"],
  ]);
  ctx.globalCompositeOperation = "lighter";
  const random = generator(10, 7);
  const ray = ctx.createLinearGradient(-1, 0, 1, 0);
  ray.addColorStop(0, "#ffd59400");
  ray.addColorStop(.5, "#fffff5");
  ray.addColorStop(1, "#ffd59400");
  ctx.fillStyle = ray;
  for (let i = 0; i < 180; i++) {
    ctx.save();
    const spike = i < 6;
    ctx.rotate(spike ? .12 + i * Math.PI / 6 : random() * Math.PI);
    ctx.scale(spike ? 240 + 120 * random() : 50 + 155 * random(), spike ? 2 : 1 + 6 * random());
    ctx.globalAlpha = spike ? .25 : .016 + random() * .033;
    ctx.beginPath();
    ctx.ellipse(0, 0, 1, 1, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  return canvas;
}

const reflections = [
  [.38, .042, "#ffbe75"], [.73, .013, "#81d8ff"], [1.16, .025, "#7affde"],
  [1.45, .083, "#80cfff"], [1.53, .012, "#9feaff"], [1.86, .145, "#ef9f68"],
];

export function drawSolarOptics(ctx, disc, width, height, visible = 1, contact = null) {
  const { r } = disc;
  const x = disc.x + (contact ? contact.nx * contact.shift : 0);
  const y = disc.y + (contact ? contact.ny * contact.shift : 0);
  const side = Math.min(width, height);
  const exposure = solarExposure(r, side);
  if (!exposure || !visible) return;
  const edge = Math.min(x, y, width - x, height - y);
  const light = exposure * Math.sqrt(visible) * fadeIn(edge, -r, Math.max(r, 5));
  if (!light) return;
  const intensity = light * Math.min(1, Math.pow(r / 3, .36));
  const reach = Math.min(side * .68, 23 + 43 * Math.sqrt(r) + 2.2 * r);
  ctx.save();
  ctx.globalAlpha = intensity;
  aperture ??= diffraction();
  ctx.drawImage(aperture, x - reach, y - reach, 2 * reach, 2 * reach);
  if (contact) {
    const { nx, ny, distance, extent, shift, item } = contact;
    const grazing = 1 - fadeIn(Math.abs(distance), 0, 3 * extent + 4);
    const air = item.model?.halo?.visible;
    const warm = air && item.b.id !== 499;
    ctx.save();
    ctx.translate(x, y);
    ctx.transform(nx, ny, -ny, nx, 0, 0);
    // The tight glint follows the exposed crescent. Diffraction falls on
    // both sides of the limb, but the photosphere must not shine through it.
    ctx.save();
    ctx.globalAlpha = grazing * intensity;
    if (air) {
      ctx.save();
      ctx.scale(1, 2.4);
      glow(ctx, 0, 0, 20 + 4*r, warm ? [
        [0, "#ffe187fa"], [.26, "#ffad4c90"], [.6, "#ff762528"], [1, "#ff6d1800"],
      ] : [
        [0, "#deeffffa"], [.26, "#89c8ff90"], [.6, "#5a9afb28"], [1, "#487be700"],
      ]);
      ctx.restore();
    }
    ctx.scale(1, 4.5);
    glow(ctx, 0, 0, Math.max(5, 2.8 * r), [
      [0, "#ffffff"], [.17, warm ? "#ffdc9ef0" : "#f7faffdb"],
      [.52, warm ? "#ff8c3938" : "#e4ecff28"], [1, "#fff0da00"],
    ]);
    ctx.restore();
    const size = Math.max(4, 3 * extent);
    ctx.beginPath();
    ctx.rect(-distance-shift, -size, 2*size + Math.max(0,distance), 2*size);
    ctx.clip();
  }
  // Spread unresolved sources over the sensor without changing the model,
  // its pick radius or the eclipse geometry.
  ctx.globalAlpha = light * Math.min(1, .52 + Math.sqrt(r));
  glow(ctx, contact ? -contact.shift : x, contact ? 0 : y, Math.max(2.6, r * 2.15), [
    [0, "#ffffff"], [.4, "#fffef8"], [.46, "#fff9eafb"],
    [.55, "#ffedbad0"], [.72, "#ffca7559"], [1, "#ffb44c00"],
  ]);
  if (contact) ctx.restore();
  const dx = width / 2 - x, dy = height / 2 - y;
  const ghosts = .74 * intensity * fadeIn(Math.hypot(dx, dy) / side, .04, .36);
  if (ghosts > .005) {
    ctx.globalAlpha = ghosts;
    for (const [offset, scale, color] of reflections) {
      glow(ctx, x + dx * offset, y + dy * offset, scale * side, [
        [0, color + "09"], [.76, color + "11"], [.92, color + "23"], [1, color + "00"],
      ]);
    }
  }
  ctx.restore();
}
