import { RAD, DAY, bodies, asteroids, cross, unit, dot, mul, plus } from "../astronomy.js";
import { additions } from "../moons/catalogue.js";
import { transNeptunians } from "../kuiper/catalogue.js";
import { comets } from "../comets.js";
import { models } from "../asteroids/models.js";
import { ringProfile } from "./ring-profiles.js";
import { earthBasis, j2000, north, radius, flattening } from "../earth/orientation.js";

// Radii in km. A spin is [right ascension, declination, W0, degrees per day].
// A DEM is [minimum km, maximum km, finest width]. No artificial exaggeration.
export const minAltitudeKm = 200;
const profiles = {};
function profile(id, family, options = {}) {
  const b = bodies.find((body) => body.id === id);
  const p = {
    id,
    family,
    radius: b.r,
    polar: b.r,
    color: b.color,
    gain: 1,
    seed: id * 0.0713,
    maxMap: 2048,
    shape: [1, 1, 1],
    relief: 0.001,
    style: "rock",
    atmosphere: null,
    coverage: "mosaic",
    ...options,
  };
  // Use the outer envelope on elongated bodies. Haumea's long axis alone
  // extends more than 200 km beyond its mean radius.
  p.altitudeRadius = p.radius*Math.max(1,p.extent || 1,...p.shape);
  p.clearance = (p.altitudeRadius-p.radius+minAltitudeKm)/p.radius;
  p.ringSystem = ringProfile(id, p.radius);
  p.rings = p.ringSystem?.limits ?? null;
  if (p.ringSystem) p.sites = [["Survol des anneaux"], ...(p.sites ?? [])];
  profiles[id] = p;
}
profile(301, "rockyMoon", {
  atlas: {key:"moon", limit:.24, relief:"LOLA"},
  dem: [-11, 12, 4096],
  maxMap: 8192,
  gain: 1.55,
  coverage: "lroc",
  sites: [
    ["Face visible", 0, 0],
    ["Face cachée", 180, 0],
    ["Copernicus", -20.0786, 9.6209, {path:"wac"}],
    ["Tycho", -11.2153, -43.2958, {path:"wac"}],
    ["Tsiolkovskiy", 128.9715, -20.3789, {path:"wac"}],
  ],
});
profile(699, "gas", {
  spin: [40.589, 83.537, 38.9, 810.7939024],
  radius: 60268,
  polar: 54364,
  atmosphere: "#ffd79b",
  maxMap: 4096,
  coverage: "atlas",
  sites: [["Pôle nord", 0, 89.9]],
});
profile(599, "gas", {
  spin: [268.0566, 64.4953, 284.95, 870.536],
  radius: 71492,
  polar: 66854,
  atmosphere: "#fbd4b0",
  maxMap: 4096,
  coverage: "atlas",
  sites: [["Grande Tache rouge", -48.24, -20.16]],
});
// Equirectangular metres, east and north. Tile offsets grow south.
profile(499, "terrestrial", {
  atlas: {key:"mars", limit:.12, relief:"MOLA"},
  spin: [317.68, 52.89, 176.63, 350.891982],
  radius: 3396.19,
  polar: 3376.2,
  atmosphere: "#ff9664",
  dem: [-9, 22, 4096],
  maxMap: 8192,
  coverage: "atlas",
  sites: [
    ["Olympus Mons", -133.8, 18.65],
    ["Valles Marineris", -70, -11.5],
    ["Cratère · CTX", -63.60, -17.63, {path:"ctx"}],
  ],
});
profile(10, "star", {
  spin: [286.13, 63.87, 84.176, 14.1844],
  maxMap: 4096,
  coverage: "art",
});
profile(199, "terrestrial", {
  spin: [281.0103, 61.4155, 329.5988, 6.1385108],
  dem: [-6, 6, 4096],
  gain: 2.1,
  maxMap: 4096,
  coverage: "masked",
});
profile(299, "terrestrial", {
  spin: [272.76, 67.16, 160.2, -1.4813688],
  atmosphere: "#ffcf75",
  radar: true,
  coverage: "masked",
  maxMap: 4096,
  gain: 1.45,
});
profile(399, "earth", {
  radius,
  polar: radius * (1 - flattening),
  coverage: "atlas",
});
profile(799, "iceGiant", {
  spin: [257.311, -15.175, 203.81, -501.1600928],
  radius: 25559,
  polar: 24973,
  atmosphere: "#a1f2f2",
  coverage: "atlas",
});
profile(899, "iceGiant", {
  spin: [299.36, 43.46, 249.978, 541.1397757],
  radius: 24764,
  polar: 24341,
  atmosphere: "#79caff",
  coverage: "atlas",
});
for (const [id, r] of [
  [401, 11.08],
  [402, 6.2],
]) {
  profile(id, "irregular", { dem: [-r * 0.45, r * 0.45, id === 401 ? 512 : 256] });
}
profile(501, "rockyMoon", { style: "sulfur", jets: true, maxMap: 4096 });
profile(502, "icyMoon", { style: "fissures", color: "#cdc2a8", maxMap: 4096, coverage: "masked" });
profile(503, "icyMoon", { style: "grooves", gain: 1.45, maxMap: 4096, coverage: "masked" });
profile(504, "icyMoon", { style: "basins", gain: 1.38, maxMap: 4096, coverage: "masked" });
profile(601, "icyMoon", {
  style: "herschel",
  shape: [1.048, 0.962, 0.992],
  sites: [["Herschel", -111.8, 1.4]],
});
profile(602, "icyMoon", {
  style: "stripes",
  gain: 1.65,
  jets: true,
  shape: [1.018, 0.985, 1],
});
profile(603, "icyMoon", { style: "rift", gain: 1.28 });
profile(604, "icyMoon", { style: "wisps", gain: 1.23 });
profile(605, "icyMoon", { style: "basins", gain: 1.1 });
profile(606, "icyMoon", {
  style: "lakes",
  radar: true,
  atmosphere: "#ffa440",
  coverage: "masked",
  sites: [["Mers du Nord", -52, 76]],
});
profile(607, "irregular", {
  style: "sponge",
  shape: [1.335, 0.76, 0.98],
  relief: 0.05,
  tumble: 13,
});
profile(608, "icyMoon", { style: "ridge", relief: 0.012 });
for (const [i, style] of ["fissures", "basins", "rift", "basins", "cliffs"].entries())
  profile(701 + i, "icyMoon", {
    style,
    maxMap: 1440,
    coverage: "masked",
    gain: [1.16, 0.85, 0.98, 0.85, 1.3][i],
    color: ["#797a78", "#90918c", "#a2a3a9", "#848793", "#777981"][i],
  });
profile(801, "icyMoon", {
  style: "nitrogen",
  coverage: "masked",
  jets: true,
  atmosphere: "#92b8ec",
  color: "#96977f",
});
profile(802, "irregular", {
  coverage: "unknown",
  style: "basins",
  maxMap: 0,
  shape: [1.09, 0.93, 0.99],
  relief: 0.024,
  tumble: 0.483,
});

profile(901, "icyMoon", {maxMap:4096, coverage:"masked", color:"#999497", gain:1.16});

for (const b of additions) {
  const shape = b.approximateShape;
  const extent = Math.max(...shape)*1.06;
  profile(b.id, "irregular", {
    shape, extent, tumble:b.rot, relief:.032,
    gain:1.28, style:"basins", maxMap:0, coverage:"unknown", smallMoon:true,
  });
}

for (const b of comets) {
  const extent = Math.max(...b.shape) * 1.07;
  profile(b.id, "comet", {
    shape:b.shape, extent, tumble:b.rot,
    maxMap:0, coverage:"unknown", style:"comet", relief:.058, color:"#706a64",
    gain:1.21, seed:(b.id % 10000) * .0713,
  });
}

for (const b of transNeptunians) {
  const shape = b.number === 136108 ? [1161/b.r, 513/b.r, 852/b.r] : [1,1,1];
  const extent = Math.max(...shape);
  profile(b.id, "transneptunian", {
    shape, extent, tumble:b.rot, maxMap:0,
    coverage:"unknown", style:b.number === 136199 ? "nitrogen" :
      b.number === 136108 ? "fissures" : b.number === 136472 ? "frost" : "basins",
  });
}
profile(999, "transneptunian", {
  spin:[132.993,-6.163,302.695,56.3625225], atmosphere:"#8dbdf2",
  maxMap:4096, coverage:"masked", style:"nitrogen", gain:1.13,
  sites:[["Sputnik Planitia", 180, 20]],
});

for (const b of asteroids) {
  const shape = models[b.number];
  const extent = shape?.extent ?? 1.07;
  profile(b.id, "asteroid", {
    model: shape?.model, number: b.number, spin: shape?.spin, tumble: b.rot,
    extent, maxMap: 0, coverage: "unknown",
    style: "basins", seed: b.number * .0713, gain: 1.48,
    ...(b.number === 324 ? { shape: [1.02, .98, 1] } : {}),
  });
}
profile(2000001, "asteroid", {
  spin: [291.418, 66.764, 170.65, 952.1532],
  dem: [-29, 18, 4096], maxMap: 4096, coverage: "masked",
  sites: [["Occator", -120.7, 19.8], ["Ahuna Mons", -44.2, -10.5]],
});
profile(2000004, "asteroid", {
  spin: [309.031, 42.235, 285.39, 1617.3329428], extent: 1.13,
  dem: [-51, 32, 4096], maxMap: 8192, coverage: "masked",
  sites: [["Bassin Rheasilvia", 90, -76], ["Claudia", 146, -1.6]],
});

export const config = (b) => profiles[b.id];
export const visualRadius = (b) => config(b).radius;
export const projectedExtent = (body, r) => r * (config(body).rings?.[1] ?? (body.comet ? 4 : 1));
// The full sky and its picking/label layer must switch together. In portrait
// the tracked body in a two-body composition can be less than 80 pixels.
export const skyExtent = (width,height) => Math.min(80, Math.max(40, .20*Math.min(width,height)));
export function discPadding(body) {
  const p = config(body);
  return (
    p.rings?.[1] ??
    Math.max(
      ...p.shape.map((n) => n * 1.12), (p.extent || 1) * 1.12,
      p.jets || body.id === 10 ? 1.5 : 1.12,
      p.dem && p.family === "irregular" ? 1.46 : 0,
    )
  );
}
export function pole(b) {
  if (b.id === 399) return north;
  if (b.id === 901) return b.orbit.N;
  const spin = config(b).spin;
  if (!spin) return b.orbit.N[2] < 0 ? mul(b.orbit.N, -1) : b.orbit.N;
  const a = spin[0] * RAD,
    d = spin[1] * RAD;
  const x = Math.cos(a) * Math.cos(d),
    y = Math.sin(a) * Math.cos(d),
    z = Math.sin(d);
  return [x, y * north[2] + z * north[1], -y * north[1] + z * north[2]];
}

export function basis(b, ms) {
  if (b.id === 399) return earthBasis(ms);
  const { spin, tumble } = config(b);
  let y = pole(b);
  const days = (ms - j2000) / DAY;
  let x;
  if (spin || tumble) {
    const node = unit(cross(north, y));
    const rate = spin ? spin[3] : 360 / tumble;
    const a = (((spin?.[2] || 0) + rate * days) % 360) * RAD;
    x = plus(mul(node, Math.cos(a)), mul(cross(y, node), Math.sin(a)));
    if (b.id === 607) y = unit(plus(y, mul(cross(x, y), Math.sin(days * 0.31) * 0.72)));
  } else {
    // Positive X faces the primary. Using the actual vector also handles retrograde orbits.
    x = unit(plus(mul(b.rel, -1), mul(y, dot(b.rel, y))));
  }
  return [x, y, unit(cross(x, y))];
}
