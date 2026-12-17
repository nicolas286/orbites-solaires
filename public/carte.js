import { PI, TAU, RAD, AU, DAY, start, stop, clamp, mix, dot, len, plus, minus, mul, unit, cross, zero, activeBodies, available, groupOf, byId, sun, planets, readOrbits, solve } from "./astronomy.js";
import { DetailGroups, detailScale } from "./detail.js";
import { SimulationClock } from "./clock.js";
import { OrbitMotion, entryPose, sitePose, companionPose, maxScale, maxRadius, fullSky, distanceInRadii, approach, focal, turn, surfaceDelay } from "./earth/camera.js";
import { interpolatePose } from "./camera.js";
import { config, visualRadius, projectedExtent, discPadding } from "./system/profiles.js";
import { SurfaceFlight, Descent } from "./terrain/flight.js";
import { SystemView } from "./system/view.js";
import { drawSolarOptics, solarExposure } from "./system/solar-optics.js";
import { asteroids } from "./asteroids/catalogue.js";
import { BeltOverview, beltScale } from "./asteroids/distribution.js";
import { transNeptunians } from "./kuiper/catalogue.js";
import { OortCloud, oortScale } from "./oort.js";
import { comets, drawCometArc, drawCometSymbol } from "./comets.js";
import { BeltNavigation, pointsAtBelt } from "./asteroids/navigation.js";
import { AtlasSky } from "./sky/atlas.js";
import { cameraFrame, skyFrame, loadSky } from "./sky/catalogue.js";
import { drawStarNames } from "./sky/labels.js";

(() => {
  "use strict";

  // Champ d’étoiles, éclairage, textures et anneaux.
  const textures = {},
    icons = {},
    atlas = new Map(),
    tmp = document.createElement("canvas"),
    tmpctx = tmp.getContext("2d", { willReadFrequently: true });
  function paper(w, h = w) {
    let c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    return c;
  }
  async function loadTex([key, src], icon=false) {
    let pic = new Image();
    pic.src = "data:image/webp;base64," + src;
    await pic.decode();
    if (icon) {
      icons[key]=pic;
      return;
    }
    let w = pic.naturalWidth,
      h = pic.naturalHeight;
    tmp.width = w;
    tmp.height = h;
    tmpctx.drawImage(pic, 0, 0);
    textures[key] = { w, h, bytes: tmpctx.getImageData(0, 0, w, h).data };
    atlas.delete(Number(key));
  }
  async function loadAtlas(key) {
    if (key==="belt" || key==="kuiper" || key==="comets" || key===999) return;
    try {
      const response=await fetch("./assets/atlas/"+key+".json");
      if (!response.ok) return;
      const data=await response.json();
      await Promise.allSettled([
        ...Object.entries(data.icons).map(entry=>loadTex(entry,true)),
        ...Object.entries(data.textures).map(entry=>loadTex(entry)),
      ]);
      redraw();
    } catch { /* The untextured discs are still usable offline. */ }
  }
  function haze(g, x, y, r, tint, amp, edge = 0) {
    if (r < 0.1) return;
    let radial = g.createRadialGradient(
      x,
      y,
      Math.min(edge, r * 0.99),
      x,
      y,
      r,
    );
    for (let [f, a] of [
      [0, 1],
      [0.12, 0.62],
      [0.32, 0.27],
      [0.61, 0.079],
      [1, 0],
    ])
      radial.addColorStop(
        f,
        tint +
          Math.round(clamp(amp * a, 0, 1) * 255)
            .toString(16)
            .padStart(2, "0"),
      );
    g.fillStyle = radial;
    g.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  function asRGB(hex) {
    return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  }
  function spinAxis(b) {
    const axes = {
      10: [286.13, 63.87],
      199: [281.01, 61.42],
      299: [272.76, 67.16],
      399: [0, 90],
      499: [317.68, 52.89],
      599: [268.06, 64.5],
      699: [40.59, 83.54],
      799: [257.31, -15.18],
      899: [299.36, 43.46],
    };
    if (!axes[b.id]) return b.orbit.N;
    let [a, d] = axes[b.id].map((v) => v * RAD),
      ep = 23.43928 * RAD;
    let x = Math.cos(a) * Math.cos(d),
      y = Math.sin(a) * Math.cos(d),
      z = Math.sin(d);
    return [
      x,
      y * Math.cos(ep) + z * Math.sin(ep),
      -y * Math.sin(ep) + z * Math.cos(ep),
    ];
  }
  function texel(map, u, v) {
    return (
      4 *
      (Math.floor((u - Math.floor(u)) * map.w) +
        clamp(Math.floor(v * map.h), 0, map.h - 1) * map.w)
    );
  }
  function globe(b, r, view, ms, guide) {
    const id = b.id;
    let size = 2 * Math.ceil(Math.min(375, Math.max(18, r * dpr * 1.04)));
    let rot = b.rot || b.period;
    let axis = spinAxis(b);
    let ax = dot(axis, view.right),
      ay = -dot(axis, view.up),
      az = dot(axis, view.fwd);
    let spin = Math.atan2(ax, -ay),
      tilt = Math.asin(clamp(az, -1, 1));
    if (guide) {
      spin =
        id === 699 ? -0.35 : id === 799 ? 1.42 : id === 399 ? -0.39 : -0.17;
      tilt = id === 699 ? 0.412 : -0.06;
    }
    let sunward = id === 10 ? zero : unit(mul(b.xyz, -1));
    let lx = dot(sunward, view.right),
      ly = -dot(sunward, view.up),
      lz = dot(sunward, view.fwd);
    if (guide) {
      lx = -0.58;
      ly = -0.47;
      lz = 0.68;
    }
    let phase = ((ms / DAY - 10957.5) / rot) % 1;
    let v = atlas.get(id),
      rate = size > 180 ? 0.003 : 0.015;
    if (
      v &&
      v.guide === guide &&
      v.c.width >= size * 0.84 &&
      v.c.width <= size * 1.8 &&
      Math.abs(v.phase - phase) < rate &&
      Math.abs(v.spin - spin) +
        Math.abs(v.tilt - tilt) +
        Math.abs(v.lx - lx) +
        Math.abs(v.ly - ly) +
        Math.abs(v.lz - lz) <
        0.05
    )
      return v;
    let c = paper(size),
      g = c.getContext("2d"),
      img = g.createImageData(size, size),
      buf = img.data;
    let map = textures[id],
      cloud = textures[-1],
      rgb = asRGB(b.color);
    let co = Math.cos(spin),
      si = Math.sin(spin),
      ct = Math.cos(tilt),
      st = Math.sin(tilt);
    let limb = [299, 399, 499, 599, 699, 799, 899, 606].includes(id),
      earth = id === 399;
    const color = earth ? [64, 160, 255] : rgb;
    for (let j = 0; j < size; j++)
      for (let i = 0; i < size; i++) {
        const x = ((i + 0.5) * 2) / size - 1,
          y = ((j + 0.5) * 2) / size - 1,
          z2 = 1 - x * x - y * y;
        if (z2 < 0) continue;
        const z = Math.sqrt(z2),
          u0 = co * x + si * y,
          v0 = si * x - co * y;
        const u = 0.5 + Math.atan2(u0, ct * z - st * v0) / TAU - phase,
          lat = 0.5 - Math.asin(clamp(ct * v0 + st * z, -1, 1)) / PI;
        let m = map ? texel(map, u, lat) : 0,
          p = (j * size + i) * 4;
        let light = x * lx + y * ly + z * lz;
        let diffuse = guide
          ? 0.26 + 0.92 * Math.pow(Math.max(0, light), 0.52)
          : 0.125 + 0.99 * Math.pow(Math.max(0, light + 0.016), 0.48);
        diffuse *= 0.73 + 0.27 * Math.sqrt(z);
        const scatter = limb
          ? (1 - z) ** 3.5 *
            (guide ? 0.24 : 0.12 + 0.88 * clamp(light * 3 + 0.24, 0, 1))
          : 0;
        let opacity =
          earth && cloud
            ? 0.84 * (cloud.bytes[texel(cloud, u + 0.018, lat)] / 255) ** 0.76
            : 0;
        let subtle =
          0.84 +
          0.06 * Math.sin(53 * u + 12 * lat) * Math.cos(62 * lat + 19 * u) +
          0.1 * Math.sin(8 * u - 6 * lat) +
          0.06 * Math.sin(16 * lat - 2 * u);
        for (let k = 0; k < 3; k++) {
          let value = map ? map.bytes[m + k] : rgb[k] * subtle;
          if ((id >= 701 && id <= 705) || id === 801)
            if (value < 12) value = rgb[k] * subtle * 0.76;
          if (id === 606)
            value =
              rgb[k] *
              (0.8 +
                0.22 * Math.cos(lat * PI - 1.6) +
                0.14 * (value / 255 - 0.5));
          if (id === 801) value = mix(value, rgb[k] * subtle, 0.42);
          if (earth) value = mix(value * (k === 2 ? 1.26 : 1.04), 253, opacity);
          if (id === 10)
            value =
              (value * (k === 0 ? 1.14 : 1.01) +
                (k === 0 ? 35 : k === 1 ? 10 : 4)) *
              (0.62 + 0.48 * z);
          else
            value =
              value * diffuse + color[k] * scatter * 0.69 + (guide ? 5 : 3);
          buf[p + k] = value;
        }
        buf[p + 3] = clamp(z2 * size * 0.48, 0, 1) * 255;
      }
    g.putImageData(img, 0, 0);
    v = { c, phase, guide, spin, tilt, lx, ly, lz };
    atlas.set(id, v);
    return v;
  }
  function rings(g, x, y, r, v, near, system) {
    let h = Math.max(0.04, Math.abs(Math.sin(v.tilt)));
    g.save();
    g.translate(x, y);
    g.rotate(v.spin);
    g.scale(1, h);
    const map = system.uniforms ? system.layers.map(({r,half,contrast}) =>
      [r-half, r+half, contrast]) : [
      [1.28, 1.51, 0.3],
      [1.51, 1.75, 0.72],
      [1.75, 2.01, 0.92],
      [2.075, 2.29, 0.72],
      [2.3, 2.35, 0.44],
    ];
    let dir = near === v.tilt >= 0 ? 0 : PI;
    for (let [a, b, o] of map) {
      let count = Math.max(1, Math.min(70, Math.ceil((b - a) * r)));
      for (let i = 0; i < count; i++) {
        let q = a + ((i + 0.5) * (b - a)) / count;
        g.globalAlpha =
          o * (0.84 + 0.11 * Math.cos(q * 103) + 0.05 * Math.cos(q * 57));
        g.strokeStyle = system.uniforms ? "#a69f95" : i % 4 ? "#e4d4b8" : "#c6b499";
        g.lineWidth = Math.max(0.63, ((b - a) * r) / count + 0.18);
        g.beginPath();
        g.arc(0, 0, q * r, dir, dir + PI);
        g.stroke();
      }
    }
    g.restore();
  }
  function drawBody(g, v, view, ms) {
    let { b, x, y, r, guide } = v;
    if (r <= 0) return;
    if (b.comet && guide && !literal && sceneView.settings.mode !== "science")
      drawCometSymbol(g,b,x,y,r,view);
    if (b.asteroid || b.approximateShape || b.tno || b.comet) {
      g.beginPath();
      g.arc(x, y, r, 0, TAU);
      g.fillStyle = guide && b.tno ? "#9de1f5" : guide && b.asteroid ? "#f8ce94" : b.color;
      g.fill();
      if (guide) {
        g.strokeStyle = "#291e19";
        g.lineWidth = 1.3;
        g.stroke();
      }
      return;
    }
    if (b === sun) {
      haze(g, x, y, r * 3.2, "#ff8024", 0.26, r * 0.85);
      haze(g, x, y, r * 1.55, "#ff9d30", 0.45, r * 0.94);
    } else if (
      guide ||
      b.id === 399 ||
      b.id === 899 ||
      b.id === 799 ||
      b.id === 606
    ) {
      haze(
        g,
        x,
        y,
        r * (guide ? 2.45 : 1.095),
        b.color,
        guide ? 0.22 : 0.35,
        r * 0.95,
      );
    }
    if (r < 1.6) {
      g.fillStyle = b.color;
      g.beginPath();
      g.arc(x, y, r, 0, TAU);
      g.fill();
      return;
    }
    // Keep an inexpensive stand-in only while the perspective draw is
    // pending. A real WebGL failure still gets the full CPU renderer.
    const pending = closeUp && b === selected && orbital() && !sceneView.blocked;
    if (icons[b.id] && (guide || r < 4 || ((pending || moving || r < 90) && !sceneView.failed))) {
      const extent = r * discPadding(b) * 96/95;
      g.drawImage(icons[b.id],x-extent,y-extent,2*extent,2*extent);
      return;
    }
    let disk = globe(b, r, view, ms, guide);
    const system = config(b).ringSystem;
    if (system) rings(g, x, y, r, disk, false, system);
    g.drawImage(disk.c, x - r, y - r, 2 * r, 2 * r);
    if (system) rings(g, x, y, r, disk, true, system);
  }

  // Projection orthographique, orbites et placement des noms.
  const root = document.getElementById("ecliptique-live");
  const el = (k) => root.querySelector('[data-f="' + k + '"]');
  const canvas = el("map"),
    background = canvas.getContext("2d", { alpha: false }),
    overlay = el("hud").getContext("2d"),
    choice = el("body"),
    pace = el("speed");
  let g = background;
  const sceneView = new SystemView(el, redraw, (body,site)=>{
    flat=false;
    el("flat").setAttribute("aria-pressed","false");
    fly(body.id,true,site);
  });
  const motion = new OrbitMotion();
  const atlasSky = new AtlasSky();
  const namesButton = el("names"), starsButton = el("stars");
  const atlasButton = el("surface-atlas");
  let atlasKey;
  let showLabels = true, showStars = false, showAtlas = true;
  try {
    showLabels = localStorage.getItem("orbites.names") !== "no";
    showStars = localStorage.getItem("orbites.starNames") === "yes";
  } catch {}
  function syncNames() {
    namesButton.setAttribute("aria-pressed", String(showLabels));
    namesButton.title = showLabels ? "Masquer les noms" : "Afficher les noms";
    starsButton.disabled = !showLabels;
    atlasButton.disabled = !showLabels;
    atlasButton.setAttribute("aria-pressed", String(showLabels && showAtlas));
    atlasButton.title = !showLabels ? "Active Noms pour afficher l’atlas" :
      (showAtlas ? "Masquer" : "Afficher") + " les noms des lieux";
    starsButton.setAttribute("aria-pressed", String(showLabels && showStars));
    starsButton.title = showLabels ? "Noms des étoiles" : "Active Noms pour afficher les étoiles";
  }
  syncNames();
  for (const [button, key] of [[namesButton,"names"],[starsButton,"starNames"],[atlasButton,null]]) {
    button.addEventListener("click", () => {
      if (button === namesButton) showLabels = !showLabels;
      else if (button === atlasButton) showAtlas = !showAtlas;
      else showStars = !showStars;
      syncNames();
      try {
        localStorage.setItem("orbites."+(key??atlasKey), button.getAttribute("aria-pressed")==="true" ? "yes" : "no");
      } catch {}
      redraw();
    });
  }
  let anchorX = 0, anchorY = 0;
  const descent = new Descent();
  const orbital = () => closeUp && !flat && !sceneView.failed;
  let arrival;
  let flight = null;
  const terrainTools = el("terrain-tools");
  const orient = el("orient"), orbit = el("orbit"), light = el("light");
  orbit.onclick = () => fly(selected.id,true);
  orient.onclick = () => {
    if (!flight) return;
    flight.orient = !flight.orient;
    orient.setAttribute("aria-pressed", String(flight.orient));
    orient.textContent = flight.orient ? "Déplacer" : "Orienter";
    orient.title = flight.orient ? "Glisser pour se déplacer" : "Glisser pour orienter la caméra";
  };
  light.onclick = () => sceneView.dialog.querySelector("[name=fillLight]").click();
  let W = 0,
    H = 0,
    dpr = 1,
    base = 14;
  let pick = "all",
    selected = sun,
    flat = false,
    literal = false,
    closeUp = false,
    loaded = false;
  const clock = new SimulationClock();
  let moving = null,
    frameId = 0,
    timer = 0,
    ms = clock.ms,
    speed = clock.speed,
    hov = 0,
    hits = [],
    skyTargets = null,
    panX = 0,
    panY = 0;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const nf = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });
  const parts = new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
  const distance = (v) =>
    v < 1000
      ? Number(v.toPrecision(3)).toLocaleString("fr-FR") + " km"
      : nf.format(v) + " km";
  const daystamp = (v) =>
    parts.format(v) +
    "  ·  " +
    new Date(v).toISOString().slice(11, 19) +
    " UTC";
  const pretty = (v) =>
    v > AU * 0.12
      ? (v / AU).toLocaleString("fr-FR", { maximumFractionDigits: 3 }) + " ua"
      : distance(v);
  const systemR = {
    399: 413000,
    499: 24200,
    599: 1930000,
    699: 3640000,
    799: 600000,
    899: 9840000,
    999: 21100,
  };
  // Original reference normals, needed to frame a system before its data arrives.
  const systemNormals = {
    399: [-.0643907152,-.0277987174,.9975375016],
    499: [.4460408865,-.0552289308,.8933069421],
    599: [-.0149225011,-.0381218044,.9991616721],
    699: [.0842118145,.4666606183,.8804182174],
    799: [.2119709911,.9679029734,-.1350264163],
    899: [-.5325477307,.5647129109,-.6304698587],
    999: [-.678069549,.623664921,-.388926411],
  };
  let camera = {
    z: 1,
    center: zero,
    right: [1, 0, 0],
    up: [0, 1, 0],
    fwd: [0, 0, 1],
  };
  let manual = false;
  const kuiper = new BeltOverview("kuiper");
  const kuiperScale = () => Math.max(12, Math.min(W-40,(H-100)/(flat ? 1 : .72))) / (114*AU);
  const cloudThreshold = () => kuiperScale()*.11;
  const oort = new OortCloud();
  const outerRoute = el("outer-route");
  const outerTools = el("outer-tools");
  const cometRoute = el("comet-route");
  cometRoute.onclick = () => fly("comets");
  outerRoute.onclick = () => fly(pick === "oort" ? "kuiper" : "oort");
  function cameraFor(b = selected) {
    const pose=framing(b);
    if (orbital()) pose.z=Math.min(pose.z,maxScale(H,config(b)));
    return pose;
  }
  function framing(b) {
    if (orbital()) {
      if (b.comet && !literal && sceneView.settings.mode !== "science") {
        const size = Math.min(H*.16, W*.105) / config(b).extent;
        return { ...arrival, center:b.xyz, z:size / visualRadius(b), shiftX:-.22 };
      }
      if (arrival.companion) {
        const pose = companionPose(b, arrival.companion, W, H);
        return { ...pose, center: b.xyz, z: focal(H)/Math.sqrt(pose.distance**2-1)/visualRadius(b) };
      }
      return {
        ...arrival,
        center: b.xyz,
        z: arrival.distance ? focal(H)/Math.sqrt(arrival.distance**2-1)/visualRadius(b) :
          Math.min(.41 * (H-54),.44 * (W-24)/(config(b).rings?.[1] || 1.073),
          (H-54)*(config(b).rings ? .28 : .41)) / visualRadius(b) / (config(b).extent || 1),
      };
    }
    let normal = [0, 0, 1];
    if (b !== sun) {
      const owner = b.moon ? b.parent : b.id;
      if (systemNormals[owner]) {
        normal = unit(systemNormals[owner]);
        // Keep Charon's retrograde orbital north. During 2025–2031 the
        // opposite inclination frames both bodies almost entirely at night.
        if (normal[2] < 0 && owner!==999) normal = mul(normal, -1);
      }
    }
    let yaw = b === sun ? -0.52 : -0.39;
    if (pick === "inner") yaw = -0.94;
    let ahead = [Math.cos(yaw), Math.sin(yaw), 0];
    let right = unit(minus(ahead, mul(normal, dot(normal, ahead))));
    let north = cross(normal, right);
    let face = flat
      ? 1
      : clamp(((H - 88) / W) * 0.92, W > 2 * H ? 0.31 : 0.47, 0.8);
    if (!flat && b !== sun) {
      face = closeUp
        ? 0.396
        : clamp((H - 75) / W, W > 2 * H ? 0.39 : 0.54, 0.79);
    }
    let up = plus(
      mul(north, face),
      mul(normal, Math.sqrt(Math.max(0, 1 - face * face))),
    );
    let fwd = unit(cross(right, up));
    let extent =
      pick === "all"
        ? 30.5 * AU
        : pick === "inner"
          ? 1.72 * AU
          : b === sun
            ? sun.r * 1.65
            : closeUp
              ? b.r * (b.id === 699 ? 2.67 : 1.55)
              : systemR[b.id];
    if (!extent) extent = b.r * 1.55;
    let z =
      (Math.min(
        W - (W < 480 ? 36 : 78),
        (H - 88) / (closeUp || (b === sun && pick === "10") ? 1 : face),
      ) *
        0.47) /
      extent;
    if (pick === "all")
      z = Math.min(
        z,
        Math.min(H * 0.301, Math.max(58, H * 0.5 - 85)) / (face * extent),
      );
    if (!closeUp && (b.id === 899 || b.id === 699) && b.sats[0].orbit) {
      let lim = Infinity;
      for (let moon of b.sats) {
        if (moon.approximateShape) continue;
        const { X, Y, e } = moon.orbit;
        const span = (v) =>
          Math.hypot(dot(v, X), dot(v, Y)) + Math.abs(e * dot(v, X));
        lim = Math.min(
          lim,
          (W - 46) / 2 / span(right),
          (H - 108) / 2 / span(up),
        );
      }
      z = lim;
    }
    if (pick === "belt") z = beltScale(W,H) / (flat ? 1.16 : 1);
    if (pick === "kuiper") z = kuiperScale();
    if (pick === "oort") z = oortScale(W,H);
    if (pick === "comets") z = Math.max(12, Math.min(W-40,H-104)) / (122*AU);
    if (closeUp && b.asteroid) z /= config(b).extent || 1;
    return { right, up, fwd, z, center: b.xyz };
  }
  function toward(p, q, f) {
    return plus(mul(p, 1 - f), mul(q, f));
  }
  function newView() {
    const next = moving?.destination || cameraFor();
    if (moving) {
      const a = moving.from;
      // Start and destination both track moving bodies, even at 30 days/s.
      a.center = plus(moving.origin.xyz, moving.offset);
      let t = clamp((performance.now() - moving.ts) / moving.duration, 0, 1);
      let h = t * t * (3 - 2 * t);
      if (t >= 1) {
        moving = null;
        camera = next;
        return;
      }
      if (moving.surface) {
        // Change hemisphere in orbit, then descend with the camera locked
        // to the rotating site. Follow the same path in reverse on ascent.
        const surface = moving.surface;
        const far = flight ? a : next, near = flight ? next : a;
        const progress = flight ? h : 1-h;
        const bridge = maxScale(H,{...config(selected),clearance:surface.region.limit});
        const pose = surface.pose(selected,ms);
        const inOrbit = progress < .48;
        const ratio = inOrbit ? progress/.48 : (progress-.48)/.52;
        const z = inOrbit ? far.z*(bridge/far.z)**ratio : bridge*(near.z/bridge)**ratio;
        moving.local = inOrbit ? null : surface;
        camera = { ...interpolatePose(far,pose,Math.min(1,progress/.48)), z, center:selected.xyz };
        return;
      }
      const d = len(minus(a.center, next.center)),
        w0 = W / a.z,
        w1 = W / next.z;
      let z,
        u = h;
      if (d < 1e-8 * Math.max(w0, w1)) {
        z = Math.exp(mix(Math.log(a.z), Math.log(next.z), h));
      } else {
        const k0 = -Math.asinh((w1 * w1 - w0 * w0 + 4 * d * d) / (4 * w0 * d));
        const k1 = -Math.asinh((w1 * w1 - w0 * w0 - 4 * d * d) / (4 * w1 * d));
        const k = mix(k0, k1, h);
        z = (a.z * Math.cosh(k)) / Math.cosh(k0);
        u = clamp(((w0 / (2 * d)) * Math.sinh(k - k0)) / Math.cosh(k), 0, 1);
      }
      let point = toward(a.center, next.center, u);
      camera = { z, center: point, ...interpolatePose(a, next, h),
        shiftX:mix(a.shiftX || 0,next.shiftX || 0,h),
        shiftY:mix(a.shiftY || 0,next.shiftY || 0,h) };
    } else {
      if (!manual) camera = next;
      camera.center = selected.xyz;
    }
  }
  function project(v) {
    let q = minus(v, camera.center),
      s = camera.z;
    return [
      W * (0.5 + (camera.shiftX || 0)) + panX + dot(q, camera.right) * s,
      H * (0.5 + (camera.shiftY || 0)) + panY - dot(q, camera.up) * s,
      dot(q, camera.fwd),
    ];
  }
  function orbitCurve(b) {
    const { X, Y, e, a } = b.orbit,
      scale = camera.z;
    if (a * scale < 2.2) return;
    let origin = byId[b.parent].xyz;
    let center = project(minus(origin, mul(X, e)));
    let x = dot(X, camera.right) * scale,
      y = -dot(X, camera.up) * scale;
    let u = dot(Y, camera.right) * scale,
      v = -dot(Y, camera.up) * scale;
    const xx = x * x + u * u,
      xy = x * y + u * v,
      yy = y * y + v * v;
    let angle = Math.atan2(2 * xy, xx - yy) / 2;
    let r1 = Math.sqrt((xx + yy + Math.hypot(xx - yy, 2 * xy)) * 0.5);
    let r2 = Math.abs(x * v - y * u) / Math.max(0.0000001, r1);
    if (
      r1 > W * 90 ||
      r1 < 2 ||
      Math.abs(center[0] - W * 0.5) > W * 0.5 + r1 ||
      Math.abs(center[1] - H * 0.5) > H * 0.5 + r1
    )
      return;
    let [bx, by] = project(b.xyz);
    let factor = clamp((r1 - 2) / 11, 0, 1);
    const hot = b === selected || b.id === hov || b.comet;
    const accent = hot ? b.color : "#94bbd2";
    let fade = clamp(1.38 - Math.log2(Math.max(1, r1 / W)) * 0.3, 0, 1);
    if (!fade) return;
    let grad = g.createRadialGradient(
      bx,
      by,
      0,
      bx,
      by,
      Math.max(3, r1 * 1.83),
    );
    grad.addColorStop(0, accent + (hot ? "ed" : "a4"));
    grad.addColorStop(0.31, accent + (hot ? "aa" : "6f"));
    grad.addColorStop(1, accent + (hot ? "69" : "44"));
    g.save();
    g.globalAlpha = factor * fade;
    g.strokeStyle = grad;
    g.lineWidth = hot ? 1.38 : 0.96;
    g.beginPath();
    g.ellipse(center[0], center[1], r1, Math.max(0.025, r2), angle, 0, TAU);
    g.stroke();
    g.restore();
  }
  const glyphR = {
    10: 15,
    199: 5.7,
    299: 7.7,
    399: 8,
    499: 6.7,
    599: 14,
    699: 10.8,
    799: 9.6,
    899: 9.5,
  };
  function objects(candidates = activeBodies) {
    let set = [],
      s = camera.z;
    let mobile = W < 475;
    for (let b of candidates) {
      if ((b.moon && !details.visible) || (b.asteroid && !details.asteroidsVisible)) continue;
      if (b.tno && closeUp && b !== selected && b !== moving?.origin) continue;
      if (b.comet && pick !== "comets" && b !== selected && b !== moving?.origin) continue;
      if (b.asteroid && b !== selected && b !== moving?.origin &&
          (closeUp || !belt.enabled)) continue;
      let [x, y, z] = project(b.xyz),
        r = (b===selected && closeUp ? visualRadius(b) : b.r) * s,
        guide = false;
      let group =
        b.moon &&
        b.orbit.a * s < (b.parent === selected.id ? 3.5 : 13) &&
        b !== selected;
      if (group) continue;
      if (!literal && !(closeUp && b===selected && r>=maxRadius(H,b)*.4)) {
        let cap = (glyphR[b.id] || 4.65) * (mobile ? 0.86 : 1);
        if (b.asteroid) cap = (2.6 + 3.4 * Math.sqrt(b.r / 470)) * (mobile ? .82 : 1);
        if (b.tno) cap = (3 + 2.8 * b.r / 1188) * (mobile ? .84 : 1);
        if (b.comet) cap = mobile ? 4 : 5;
        if (b.moon) cap = Math.min(cap, Math.max(1.6, b.orbit.a * s * 0.18));
        if (b === sun) cap = Math.min(cap, Math.max(5.2, 0.155 * AU * s));
        if (b.parent === 10 && b.id <= 499) {
          cap = Math.min(cap, Math.max(1.36, b.orbit.a * s * 0.14));
        }
        if (b.id === 599)
          cap = Math.min(cap, Math.max(6, b.orbit.a * s * 0.31));
        if (b.id === 699) {
          cap = Math.min(cap, Math.max(4.5, b.orbit.a * s * 0.132));
          if (b === selected) cap = Math.min(cap, Math.max(4.7, 81500 * s));
        }
        if (b.id === 899 && b === selected)
          cap = Math.min(cap, Math.max(3.2, 165000 * s));
        if (r < cap) {
          r = cap;
          guide = true;
        }
      }
      if (
        x < -2.4 * r - 8 ||
        x > W + 2.4 * r + 8 ||
        y < -r * 2.4 - 8 ||
        y > H + r * 2.4 + 8 ||
        (r > 5 * Math.hypot(W, H) && !(closeUp && b === selected))
      )
        continue;
      set.push({ b, x, y, z, r, guide });
    }
    return set;
  }
  function line(x, y, u, v, col, width = 1) {
    g.strokeStyle = col;
    g.lineWidth = width;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(u, v);
    g.stroke();
  }
  function textAt(s, x, y, tint, align = "left", size = base, weight = 400) {
    g.textBaseline = "alphabetic";
    g.textAlign = align;
    g.font = weight + " " + size + "px " + family;
    g.fillStyle = tint;
    g.fillText(s, x, y + g.measureText("H").actualBoundingBoxAscent * 0.5);
  }
  function bar() {
    const radius=visualRadius(selected);
    let maxLen = Math.min(W * 0.25, 116);
    const depth = distanceInRadii(H, radius * camera.z);
    const scale = orbital() && !sceneView.canvas.hidden
      ? flight ? focal(H)*1000*Math.cos(flight.angle)/flight.altitude
        : config(selected).atlas ? focal(H)/(radius*(depth-1))
        : focal(H) / (radius * approach(depth).range) : camera.z;
    let dist = maxLen / scale;
    let unit = dist > 0.7 * AU ? AU : 1,
      val = dist / unit;
    let step = 10 ** Math.floor(Math.log10(val));
    let k = [5, 2, 1].find((i) => i * step <= val) || 1;
    let n = k * step,
      pixels = n * unit * scale,
      y = H - 17,
      x = W - 18;
    line(x - pixels, y, x, y, "#d7e4f0", 1.25);
    for (let a of [x - pixels, x]) line(a, y - 3, a, y + 3, "#d7e4f0");
    textAt(
      flight && n < 1 ? "≈ " + Math.round(n*1000) + " m" :
        unit === 1 ? distance(n) : n.toLocaleString("fr-FR") + " ua",
      x,
      y - 15,
      "#d6e5f4",
      "right",
      small,
    );
  }
  let family = "system-ui, sans-serif",
    small = 12;
  // With a fixed zoom and no moving labels, only the UTC strip changes.
  // Keep the footer and scale on the existing canvas until the view changes.
  let lastHud = null;
  function hud(solarDisc, visibility, contact, atlas) {
    const isolated = !atlas && !flight && !solarDisc && skyTargets && !skyTargets.visible.length && !(showLabels && showStars) && !selected.comet &&
      closeUp && !moving && !requested && !belt.blend && H > 120;
    const second = Math.floor(ms / 1000);
    const sameView = isolated && lastHud?.body === selected && lastHud.scale === camera.z;
    if (sameView && lastHud.second === second && lastHud.speed === speed) return;
    lastHud = isolated ? { body: selected, scale: camera.z, second, speed } : null;
    const height = sameView ? 48 : H;
    g.clearRect(0, 0, W, height);
    if (solarDisc) drawSolarOptics(g, solarDisc, W, H, visibility, contact);
    const fade = g.createLinearGradient(0, 0, 0, H);
    fade.addColorStop(0, "#030913db");
    fade.addColorStop(46 / H, "#03091300");
    fade.addColorStop(1 - 60 / H, "#03091300");
    fade.addColorStop(1 - 33 / H, "#030913b5");
    fade.addColorStop(1, "#030913db");
    g.fillStyle = fade;
    g.fillRect(0, 0, W, height);
    let stamp = daystamp(ms);
    let live = speed === 1;
    let sr = speed === 0 ? "Pause" : live ? "Direct" : "Simulation";
    g.save();
    g.shadowBlur = 6;
    g.shadowColor = "#030a13";
    g.beginPath();
    g.arc(19, 22, 3.3, 0, TAU);
    g.fillStyle = live ? "#73ead0" : "#ffce87";
    g.fill();
    textAt(sr, 30, 22, live ? "#9ae9d9" : "#ffdbab", "left", small, 500);
    let offset = g.measureText(sr).width + 44;
    if (offset + g.measureText(stamp).width > W - 7)
      stamp =
        new Date(ms).toISOString().slice(0, 10) +
        "  " +
        new Date(ms).toISOString().slice(11, 19) +
        " UTC";
    textAt(stamp, offset, 22, "#d8e4ed", "left", small);
    if (sameView) {
      g.restore();
      return;
    }
    let title =
      pick === "all"
        ? "Système solaire"
        : pick === "oort" ? "Nuage d’Oort"
        : pick === "comets" ? "Comètes"
        : pick === "inner"
          ? "Planètes internes"
          : pick === "kuiper" ? "Ceinture de Kuiper"
          : pick === "belt" ? "Ceinture principale" : selected.name;
    let sub = literal ? "Tailles réelles" : "Repères agrandis";
    if (selected !== sun || (pick==="10" && orbital() && !sceneView.canvas.hidden)) {
      if (orbital() && !sceneView.canvas.hidden) {
        const radius=visualRadius(selected);
        const height = radius * distanceInRadii(H, radius * camera.z) - config(selected).altitudeRadius;
        sub = "Altitude  ·  " + distance(height);
      } else if (closeUp) sub = "Diamètre  ·  " + distance(2 * selected.r);
      else {
        const v = len(selected.rel);
        sub = byId[selected.parent].name + "  ·  " + (W < 475 ? pretty(v) : distance(v));
      }
    } else if (pick === "10") sub = "Diamètre  ·  " + distance(2 * sun.r);
    if (pick === "belt") sub = belt.blend ? "Simulation · densité exagérée"
      : showLabels && !details.asteroidsVisible ? "Zoome sur la bande pour voir les noms"
      : literal ? "Tailles réelles · orbites JPL" : "Orbites JPL · repères agrandis";
    if (pick === "belt" && !belt.blend && (sceneView.failed || sceneView.engine?.belt?.failed))
      sub = "Carte simplifiée · orbites JPL";
    if (pick === "kuiper") sub = details.failed.has("kuiper") ? "Éphémérides indisponibles"
      : kuiper.orbits ? "Orbites JPL · " + (literal ? "tailles réelles" : "repères agrandis") : "Objets transneptuniens";
    if (pick === "oort") sub = "Modèle hypothétique";
    if (pick === "comets") sub = details.failed.has("comets") ? "Éphémérides indisponibles" :
      available.has("comets") ? "JPL Horizons · 2025–2031" : "Chargement…";
    if (selected.comet && closeUp) {
      const solarDistance="Soleil · " + pretty(len(selected.rel));
      if (!orbital() || sceneView.canvas.hidden) sub=solarDistance;
      else if (W>=520) sub+="   ·   "+solarDistance;
      else title+="   ·   "+solarDistance;
    }
    if (flight && !moving && !sceneView.canvas.hidden) {
      title = selected.name+" · " + Math.abs(flight.lat/RAD).toFixed(2) +
        (flight.lat>=0?"° N":"° S") + "  " + Math.abs(flight.lon/RAD).toFixed(2) + (flight.lon>=0?"° E":"° O");
      sub = flight.ready ? nf.format(flight.altitude/1000) + " km du sol · " + flight.status : flight.status;
    }
    if (requested) sub = requested.body.name + " · Chargement…";
    textAt(title, 16, H - 37, "#eff6ff", "left", base, 500);
    textAt(sub, 16, H - 17, "#b3c9df", "left", small);
    if (!belt.blend && (!flight || (!moving && flight.ready && flight.angle < 1.48))) bar();
    g.restore();
  }
  const regions = [
    {id:"belt", name:"Ceinture d’astéroïdes", color:"#f2cd96", radius:2.7},
    {id:"kuiper", name:"Ceinture de Kuiper", color:"#9cdbef", radius:43},
  ];
  function labels(set, showOuter) {
    let bounds = [],
      active = selected.id;
    const factor = W < 460 ? 0.91 : 1,
      low = small;
    function overlaps(rect, target) {
      let [x, y, w, h] = rect;
      if (x < 8 || x + w > W - 7 || y < 38 || y + h > H - 49) return true;
      for (let [a, b, c, d] of bounds)
        if (x < a + c + 5 && x + w > a - 5 && y < b + d + 5 && y + h > b - 5)
          return true;
      for (let obj of set) {
        let s = obj.b === target ? obj.r : Math.max(obj.r, 2);
        if (obj.b.id === 699) s *= 1.7;
        let dx = obj.x - clamp(obj.x, x, x + w),
          dy = obj.y - clamp(obj.y, y, y + h);
        if (dx * dx + dy * dy < (s + 3) ** 2) return true;
      }
      return false;
    }
    let plans = [];
    let folded =
      AU * camera.z < 22 &&
      set.filter((q) => q.b.parent === 10 && q.b.id <= 499).length === 4;
    let center = project(sun.xyz);
    const inner = set
      .filter((q) => q.b.parent === 10 && q.b.id <= 499)
      .sort((a, b) => a.b.id - b.b.id);
    let strip = null;
    if (
      folded &&
      Math.abs(center[0] - W / 2) < W * 0.24 &&
      Math.abs(center[1] - H / 2) < H * 0.26
    ) {
      g.font = "400 " + low + "px " + family;
      const gap = Math.min(28, W * 0.045);
      const widths = inner.map(
        (q) => g.measureText(q.b.name).width + (literal ? 0 : 18),
      );
      const width = widths.reduce((p, q) => p + q) + gap * 3;
      const x0 = clamp(center[0] - width * 0.5, 12, W - 12 - width);
      if (width < W - 22) {
        for (let d of [
          Math.min(H * 0.341, H * 0.5 - 63),
          H * 0.25,
          -H * 0.31,
          -H * 0.24,
          H * 0.18,
          -H * 0.17,
        ]) {
          const y0 = center[1] + d;
          const rect = [x0, y0 - low / 2 - 4, width, low + 8];
          if (overlaps(rect, sun)) continue;
          strip = { x0, y0, width, widths, gap };
          bounds.push(rect);
          break;
        }
      }
    }
    const dec = (b) =>
      b === selected && selected !== sun
        ? 19
        : b === sun
          ? 15
          : b.comet ? 17
          : b.tno ? (b.id === hov ? 18 : 11 + b.r / 500)
          : b.asteroid ? (b.id === hov ? 18 : 2 + b.r / 200)
          : b.moon
            ? 1 + b.r / 2000
            : b.id <= 499
              ? 4 + b.r / 7000
              : 10 + b.r / 90000;
    const order = set.slice().sort((a, b) => dec(b.b) - dec(a.b));
    for (let it of order) {
      const { b, x, y, r } = it;
      if (
        x < -1 ||
        x > W + 1 ||
        y < 1 ||
        y > H - 1 ||
        r > Math.min(W, H) * 0.27
      )
        continue;
      if (b === selected && closeUp) continue;
      let compact = b.parent === 10 && b.id <= 499 && AU * camera.z < 29;
      if (compact && strip) continue;
      let size =
        b.moon || b.asteroid || b.comet || compact ? low : Math.max(low, Math.round(base * factor));
      let name = b.name,
        cur = b.id === hov || (b === selected && selected !== sun);
      g.font = (cur ? 500 : 400) + " " + size + "px " + family;
      let w = g.measureText(name).width,
        h = size + 4;
      let answer;
      let [u, v] = project(b === sun ? zero : byId[b.parent].xyz);
      let bearing = Math.atan2(y - v, x - u),
        upright = b === sun ? -PI / 2 : b.comet ? bearing + PI/2 : bearing;
      let extra = b.id === 699 ? r * 1.02 : 0;
      let initial = 7;
      if (compact) initial = Math.max(45, Math.min(83, W * 0.127));
      else if (b === sun && sceneView.settings.solarGlare) initial = 18;
      else if (b === sun && AU * camera.z < 29) initial = 11;
      let angles = [0, 0.49, -0.49, 1, -1, 1.56, -1.56, 2, -2, 2.58, -2.58, PI];
      if (!compact && b !== sun)
        angles = [0, 0.63, -0.63, 1.22, -1.22, 1.78, -1.78, 2.32, -2.32, PI];
      let cheapest = Infinity;
      for (let di of [0, 14, 30, 49, 73, 100, 132]) {
        for (let da of angles) {
          const ang = upright + da,
            nx = Math.cos(ang),
            ny = Math.sin(ang);
          const off = initial + di + r + extra * Math.abs(nx);
          let mx = x + nx * (off + w * 0.5),
            my = y + ny * (off + h * 0.55);
          let rect = [mx - w / 2, my - h / 2, w, h];
          if (overlaps(rect, b)) continue;
          let x1 = clamp(x, rect[0], rect[0] + w),
            y1 = clamp(y, rect[1], rect[1] + h);
          let price =
            di + Math.abs(da) * (compact ? 21 : 8) + Math.abs(nx * ny) * 3;
          if (price < cheapest) {
            answer = { it, mx, my, rect, x1, y1, w, size, cur, compact };
            cheapest = price;
          }
        }
        if (cheapest < di + 10) break;
      }
      if (!answer) continue;
      plans.push(answer);
      bounds.push(answer.rect);
    }
    if (strip) {
      const { x0, y0, width, widths, gap } = strip;
      const sign = Math.sign(y0 - center[1]);
      const yh = y0 - sign * (low * 0.5 + 9);
      const color = "#9ebed583";
      line(
        center[0],
        center[1] + sign * Math.max(9, AU * camera.z * 1.7),
        center[0],
        yh,
        color,
        0.8,
      );
      line(x0 + 3, yh, x0 + width - 3, yh, color, 0.8);
      let x = x0;
      for (let i = 0; i < 4; i++) {
        const { b, x: cx, y: cy, r } = inner[i];
        if (!literal)
          drawBody(
            g,
            { b, x: x + 6, y: y0, r: [4.2, 6, 6, 5][i], guide: true },
            camera,
            ms,
          );
        else if (r < 1.6) {
          g.beginPath();
          g.arc(cx, cy, 2.5, 0, TAU);
          g.strokeStyle = b.color + "c0";
          g.lineWidth = 0.8;
          g.stroke();
        }
        textAt(
          b.name,
          x + (literal ? 0 : 18),
          y0,
          b.id === hov ? "#ffffff" : "#ebf3ff",
          "left",
          low,
          b.id === hov ? 500 : 400,
        );
        hits.push({ label: [x, y0 - low * 0.5 - 5, widths[i], low + 10], b });
        x += widths[i] + gap;
      }
    }
    for (let o of plans) {
      let { it, x1, y1 } = o,
        { x, y, r, b } = it,
        d = Math.hypot(x1 - x, y1 - y);
      if (d > r + 13 || o.compact || (literal && r < 1.6)) {
        let dx = (x1 - x) / d,
          dy = (y1 - y) / d;
        line(
          x + (r + 1) * dx,
          y + (r + 1) * dy,
          x1 - 3 * dx,
          y1 - 3 * dy,
          b.color + "83",
          0.82,
        );
      }
      if (literal && r < 1.6) {
        g.beginPath();
        g.arc(x, y, 2.5, 0, TAU);
        g.strokeStyle = b.color + "c0";
        g.lineWidth = 0.8;
        g.stroke();
      }
    }
    for (let o of plans) {
      let { it, mx, my, w, size, cur, rect } = o,
        { b } = it;
      g.save();

      g.shadowColor = "#01040a";
      g.shadowBlur = 5;
      let col = cur
        ? "#ffffff"
        : b === sun
          ? "#ffcd85"
          : b.comet ? "#a3f4df"
          : b.tno ? "#b6ebff"
          : b.asteroid ? "#ffdda9"
          : b.moon
            ? "#d9e3ed"
            : "#ebf3ff";
      textAt(b.name, mx - w * 0.5, my, col, "left", size, cur ? 500 : 400);
      g.restore();
      hits.push({ label: rect, b });
    }
    // Reserve planet and moon labels first. Anchor each leader on the
    // projected band so it follows the inclination and the camera.
    if (moving || closeUp || belt.blend || pick === "comets") return;
    for (const region of regions) {
      const outer = region.id==="kuiper";
      if (outer ? !showOuter : !belt.enabled || camera.z*AU>=900) continue;
      const radius = region.radius*AU;
      const color = hov===region.id ? "#fff" : region.color;
      g.font = "500 "+low+"px "+family;
      const width = g.measureText(region.name).width, height = low+8;
      const pad = outer ? 13 : clamp(88-radius*camera.z*.6, 12, Math.max(12,W/2-width-32));
      // In a wide, crowded view try both edges of the Kuiper population
      // before giving up on a leader near its central radius.
      const anchors = outer ? [radius,49*AU,36*AU] : [radius];
      search: for (const distance of anchors) for (let i=0; i<32; ++i) {
        const angle = (outer ? 2 : 3.46) + (i%2 ? 1 : -1)*Math.ceil(i/2)*TAU/32;
        const [x,y] = project([distance*Math.cos(angle),distance*Math.sin(angle),0]);
        if (x<6 || y<40 || x>W-6 || y>H-48) continue;
        const side = x<center[0] ? -1 : 1;
        const offsets = outer ? [-18,18,-39,39,-60,60,-84,84,-112,112,-144,144] : [-18,18,-39,39,-60,60];
        for (const dir of [side,-side]) for (const dy of offsets) {
          const cy = y+dy;
          const left = clamp(dir===1 ? x+pad+5 : x-pad-5-width,13,W-13-width);
          const edge = clamp(x,left-5,left+width+5);
          const endX = dir===1 ? left-5 : left+width+5;
          const rect = [left-4,cy-height/2,width+8,height];
          if (overlaps(rect,region) || (pick==="belt" && rect[1]<(W<=760?95:58))) continue;
          if (overlaps([x-2,y-2,4,4],region)) continue;
          if (edge>left && edge<left+width)
            line(x,y,edge,cy-Math.sign(dy)*height*.55,color,.8);
          else line(x,y,endX,cy,color,.8);
          g.beginPath();
          g.arc(x,y,2,0,TAU);
          g.fillStyle=color;
          g.fill();
          g.save();
          g.shadowColor="#01040a";
          g.shadowBlur=5;
          textAt(region.name,left,cy,color,"left",low,500);
          g.restore();
          bounds.push(rect);
          hits.push({label:rect,b:region});
          break search;
        }
      }
    }
  }
  // At this scale even Neptune cannot be resolved separately from the Sun.
  const solarSystem = { id: "all" };
  function drawSolarMarker([x,y]) {
    g.save();
    const r = literal ? 0 : 4;
    if (r) {
      haze(g,x,y,18,"#ffbe61",.46,0);
      g.beginPath();
      g.arc(x,y,r,0,TAU);
      g.fillStyle = "#ffda8b";
      g.fill();
    }
    if (!moving) hits.push({b:solarSystem, x,y,r:9});
    if (!moving && showLabels) {
      const size = small + 1;
      g.shadowColor = "#010916";
      g.shadowBlur = 5;
      textAt("Système solaire",x,y+21,hov==="all" ? "#91e9da" : "#ffda95","center",size,500);
      const w = g.measureText("Système solaire").width;
      hits.push({b:solarSystem,label:[x-w/2,y+9,w,24]});
      const extent = Math.min(W,H);
      const dx = Math.min(extent*.27, W/2 - 95);
      const dy = Math.min(extent*.35, H/2 - 110);
      if (dy > 43) {
        line(x+dx*.6,y-dy*.61,x+dx,y-dy+19,"#a4dcec99",1);
        textAt("Nuage d’Oort",x+dx,y-dy-12,"#c1eaff","center",size,500);
        textAt("≈ 2 000 à 100 000 ua",x+dx,y-dy+7,"#b6d2e6","center",small);
      }
    }
    g.restore();
  }
  function render(t) {
    g = background;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    hits = [];
    skyTargets = null;
    const beltView = pick === "belt";
    // Both belts remain in the physical atlas regardless of the starting
    // destination. Membership of the named group follows the field of view.
    belt.update(t, camera.z / beltScale(W,H), flat, literal, reduced, moving);
    const distant = camera.z < cloudThreshold();
    if (!distant && oort.layer) oort.release();
    const cometView = pick === "comets";
    const outer = !distant && !cometView && (pick === "kuiper" || (!moving && camera.z <= kuiperScale()*1.28));
    const showOuter = !distant && !cometView && camera.z <= kuiperScale()*12 && !belt.blend;
    const route = !moving && !requested && (pick === "oort" || cometView || outer);
    if (outerTools.hidden === route) outerTools.hidden = !route;
    if (cometRoute.hidden !== cometView) cometRoute.hidden = cometView;
    const next = pick === "oort" ? "← Ceinture de Kuiper" : "Nuage d’Oort ↗";
    if (route && outerRoute.textContent !== next) outerRoute.textContent = next;
    if (showOuter) kuiper.loading ??= kuiper.load(redraw).catch(()=>{});
    details.update({
      scale:camera.z,width:W,height:H,project,target:selected,origin:moving?.origin,
      request:requested?.body,closeUp,belt:belt.enabled && (pick!=="inner" || manual),
      blend:belt.blend,kuiper:outer,comets:cometView,
      normal:camera.fwd[2],moving:!!moving,
    });
    // Groups requested in an earlier frame are solved before camera tracking.
    // A cached group can also enter the field while panning a paused atlas.
    if (details.changed) solve(ms,details.active);
    // In a full perspective view WebGL already projects and picks neighbours.
    // Only build the atlas list if the 3D draw falls back or blends with it.
    const fullView = orbital() && !moving && !belt.blend &&
      projectedExtent(selected, visualRadius(selected) * camera.z) >= fullSky(W,H,selected);
    const atlasObjects = () => objects().sort((a, b) => a.z - b.z);
    let set = distant || belt.blend > .5 ? [] : fullView ? objects([selected]) : atlasObjects();
    const visibleBody = b => set.find(v=>v.b===b && v.r>=Math.min(18,maxRadius(H,b)*.4) && !v.guide);
    const focus = (closeUp && visibleBody(selected)) ||
      (moving?.leavingDetail && visibleBody(moving.origin));
    const rendered = sceneView.draw(focus
      ? { width: W, height: H, view: camera, object: focus, flat, clock, t, flight: moving ? moving.local : flight,
          zoomLog: moving ? 0 : motion.zoomLog }
      : null);
    const showTerrain = rendered && !moving && !flat && closeUp && !!config(selected).atlas;
    if (terrainTools.hidden === showTerrain) terrainTools.hidden = !showTerrain;
    if (showTerrain) {
      const key=config(selected).atlas.key+"Atlas";
      if(key!==atlasKey){
        atlasKey=key;
        showAtlas=true;
        try { showAtlas=localStorage.getItem("orbites."+key)!=="no"; } catch {}
        syncNames();
      }
      orbit.hidden = !flight;
      orient.hidden = !flight?.ready;
      light.hidden = !flight?.night || sceneView.settings.fillLight;
    }
    if (fullView && !rendered) set = atlasObjects();
    let starView;
    const useDisc = v => !v.guide && v.r >= 4;
    const gpuSky = beltView || !!moving;
    const renderAtlas = !rendered && (gpuSky || set.some(useDisc)) &&
      sceneView.beginAtlas(!!focus, gpuSky ? { width: W, height: H, t } : null);
    if (rendered && !flat && projectedExtent(focus.b,focus.r) >= fullSky(W,H,focus.b)) {
      set = [focus];
      skyTargets = sceneView.engine.targets;
    } else {
      starView = skyFrame(camera, W, H, belt.blend);
      if (!(renderAtlas && gpuSky && sceneView.engine.drawSky(g,starView)))
        atlasSky.draw(g, starView, dpr);
      if (distant) {
        const center = project(sun.xyz);
        oort.draw(g, camera, center, W, H, dpr);
        drawSolarMarker(center);
      } else if (belt.blend < .5) {
        if (showOuter)
          kuiper.draw(g, camera, project(sun.xyz), ms, outer ? 1 : .55);
        for (let b of planets) orbitCurve(b);
        if (cometView && available.has("comets")) {
          for (const b of comets) {
            if (b.traceOnly) drawCometArc(g, b, project);
            else orbitCurve(b);
          }
        }
        const hovered = byId[hov];
        if (((details.asteroidsVisible && hovered?.asteroid) || hovered?.tno) && activeBodies.includes(hovered))
          orbitCurve(hovered);
        else if (outer && activeBodies.includes(byId[999])) orbitCurve(byId[999]);
        for (let b of activeBodies)
          if (details.visible && b.moon && b.orbit.a * camera.z >= (b.parent === selected.id ? 3.5 : 10))
            orbitCurve(b);
      }
    }
    if (!distant && !cometView && !rendered && !focus && !closeUp && belt.enabled && (beltView || camera.z*AU < 900))
      belt.draw(g, renderAtlas, { view: camera, center: project(sun.xyz), width: W, height: H, ms });
    const glare = sceneView.settings.solarGlare;
    for (let v of set) {
      let { b, x, y, r } = v;
      if ((!rendered || v !== focus) &&
          !(renderAtlas && useDisc(v) && sceneView.disc(g,v,camera,clock,dpr))) drawBody(g, v, camera, ms);
      if (glare && b === sun && !(rendered && v === focus)) drawSolarOptics(g, v, W, H);
      hits.push({ x, y, r, b });
      if (b.id === hov || (selected === b && b !== sun && !closeUp)) {
        if (r > Math.min(W, H) * 0.24) continue;
        let cr = (b.id === 699 ? r * 2.28 : r) + 5;
        for (let i = 0; i < 4; i++) {
          g.beginPath();
          g.arc(
            x,
            y,
            Math.max(6, cr),
            (i * PI) / 2 - 0.38,
            (i * PI) / 2 + 0.38,
          );
          g.lineWidth = 1.2;
          g.strokeStyle = "#a5efe0";
          g.stroke();
        }
      }
    }
    if (renderAtlas) sceneView.engine.endAtlas();
    if (showLabels && !skyTargets && !distant) labels(set,showOuter && !!kuiper.orbits);
    g = overlay;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    // The perspective sky is already drawn during the atlas crossfade,
    // before picking and labels switch to skyTargets.
    const targets = rendered && !flat ? sceneView.engine.targets : null;
    // A final sliver can remain after the coarse label probes disappear.
    const solarDisc = glare && rendered && (focus.b === sun
      ? focus : targets?.items.find(item => item.b === sun && item.depth > 0));
    const contact = solarDisc && solarDisc !== focus ? targets.solarContact(solarDisc) : null;
    const atlas = showTerrain && showLabels && showAtlas;
    if (solarDisc && solarExposure(solarDisc.r, Math.min(W, H))) {
      const light = solarDisc === focus ? 1 : targets.solarVisibility(solarDisc, contact);
      hud(light ? solarDisc : null, light, contact, atlas);
    } else hud(null, null, null, atlas);
    if (atlas) sceneView.engine.drawAtlas(g,W,H,family);
    if (showLabels && skyTargets?.visible.length) sceneView.drawNames(g, skyTargets, hits, hov, family, small, contact);
    if (showLabels && showStars) {
      const pose = skyTargets ? cameraFrame(skyTargets.camera,W,H) : starView;
      drawStarNames(g,pose,hits,skyTargets,family,small,beltView || route);
    }
    canvas.classList.toggle("selectable", !!hov && hov !== selected.id);
    g = background;
  }

  // Guide et plein écran.
  const guide = document.getElementById("guide");
  const belt = new BeltNavigation(el, guide, sceneView, redraw,
    ratio => {
      motion.reset();
      zoom(ratio * beltScale(W,H) / camera.z);
    }, () => fly("belt"));
  el("about").addEventListener("click", () => guide.showModal());
  guide
    .querySelector('[data-f="close"]')
    .addEventListener("click", () => guide.close());
  guide.addEventListener("click", (e) => {
    if (e.target !== guide) return;
    const p = guide.getBoundingClientRect();
    if (
      e.clientX < p.left ||
      e.clientX > p.right ||
      e.clientY < p.top ||
      e.clientY > p.bottom
    )
      guide.close();
  });
  const full = el("full");
  full.hidden = !document.fullscreenEnabled;
  full.addEventListener("click", async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      full.hidden = true;
    }
  });
  document.addEventListener("fullscreenchange", () => {
    const text = document.fullscreenElement
      ? "Quitter le plein écran"
      : "Plein écran";
    full.title = text;
    full.setAttribute("aria-label", text);
  });

  // Horloge, navigation, pointeurs et gestes tactiles.
  function redraw() {
    clearTimeout(timer);
    if (!document.hidden && !frameId && loaded)
      frameId = requestAnimationFrame(loop);
  }
  function loop(t) {
    frameId = 0;
    if (document.hidden || W === 0 || H === 0) return;
    if (!clock.tick(t)) {
      pace.value = "0";
      el("alert").hidden = false;
    }
    ({ ms, speed } = clock);
    solve(ms,details.active);
    // While travelling, steer the end pose instead of snapping to it.
    const dragging = activeTouches.size > 0;
    if (moving?.destination) {
      moving.destination.center = selected.xyz;
      motion.update(moving.destination, t, H, dragging, reduced);
    }
    newView();
    if (orbital() && !moving) camera.z=Math.min(camera.z,maxScale(H,motion.profile));
    const previousScale = camera.z;
    const oldX=anchorX-W*(camera.shiftX||0), oldY=anchorY-H*(camera.shiftY||0);
    const inertia = !moving && (orbital()
      ? motion.update(camera, t, H, dragging, reduced)
      : stepAtlasZoom(t));
    if (!moving && orbital() && config(selected).atlas) {
      const {radius,atlas:{limit:approachLimit}}=config(selected);
      const before = distanceInRadii(H,previousScale*visualRadius(selected));
      const after = distanceInRadii(H,camera.z*visualRadius(selected));
      if (flight || before!==after || after<=1+approachLimit) {
        const view=flight || SurfaceFlight.capture(selected,ms,camera,(before-1)*radius*1000);
        descent.update(view,before,after,centering ? 0 : anchorX-W*(camera.shiftX||0),
          centering ? 0 : anchorY-H*(camera.shiftY||0),H,sceneView.engine?.terrain,
          centering ? 0 : oldX,centering ? 0 : oldY);
        Object.assign(camera,view.pose(selected,ms));
        if (after>1+approachLimit) flight=null;
        else if (!flight) {
          flight=view;
          motion.vx=motion.vy=0;
          orient.setAttribute("aria-pressed","false");
          orient.textContent="Orienter";
          orient.title="Glisser pour orienter la caméra";
        }
      }
    }
    if (requested) {
      const z = detailScale(W,H,requested.body);
      if (camera.z<z) {
        const progress = reduced ? 1 : clamp((t-requested.start)/190,0,1);
        camera.z = progress===1 ? z : requested.from * (z/requested.from)**progress;
      }
      if (camera.z>=z && available.has(groupOf(requested.body))) {
        const {body,detail,site}=requested;
        fly(body.id,detail,site);
        return;
      }
    } else if (orbital() && !moving && camera.z * visualRadius(selected) < Math.min(Math.min(W,H)*.045,maxRadius(H,selected)*.4)) {
      closeUp=false;
      zoomFocus=null;
      retarget(selected,selected===sun?"all":selected.id);
      sceneView.cancelPlan();
      outerZoom(previousScale);
    }
    render(t);
    if (!moving && !inertia) sceneView.cancelPlan();
    const animate = speed===1 && !reduced && !sceneView.canvas.hidden &&
      (selected===sun || (selected.comet && !literal && sceneView.settings.mode!=="science") ||
      (config(selected).jets && sceneView.settings.jets &&
      sceneView.settings.mode!=="science") ||
      (["gas","iceGiant"].includes(config(selected).family) && sceneView.settings.mode!=="science"));
    if (moving || (requested && camera.z<detailScale(W,H,requested.body)) || speed > 1 || inertia || animate || (belt.flying && belt.blend && !reduced)) redraw();
    else if (speed === 1) {
      const utcTick = Math.max(40, 1008 - (Date.now() % 1000));
      const delay = skyTargets && !reduced && !flight
        ? Math.min(utcTick, surfaceDelay(selected,H,camera.z,sceneView.settings.atmosphere))
        : utcTick;
      sceneView.engine?.idle();
      timer = setTimeout(redraw, delay);
    }
  }
  function frame() {
    if (!loaded) return;
    let rect = canvas.getBoundingClientRect();
    const oldHeight = H;
    const oldCloudScale = oortScale(W,H);
    W = Math.round(rect.width);
    H = Math.round(rect.height);
    if (!W || !H) return;
    dpr = Math.max(1, Math.min(2.5, devicePixelRatio || 1));
    let style = getComputedStyle(root);
    base = Math.max(13, Math.min(19, parseFloat(style.fontSize) || 14));
    small = Math.max(11, Math.round(base * 0.86));
    family = style.fontFamily || "system-ui, sans-serif";
    if (manual && orbital() && oldHeight) camera.z *= H / oldHeight;
    if (manual && pick === "oort" && oldHeight) camera.z *= oortScale(W,H) / oldCloudScale;
    lastHud = null;
    canvas.width = overlay.canvas.width = Math.round(W * dpr);
    canvas.height = overlay.canvas.height = Math.round(H * dpr);
    redraw();
  }
  let requested = null;
  function cancelRequest() {
    if (!requested) return;
    requested = null;
    choice.value = pick;
    el("read").textContent = choice.selectedOptions[0].textContent;
  }
  function fly(dest, detail = false, site = null) {
    if (!loaded) return;
    zoomFocus=null;
    centering=false;
    descent.reset();
    cancelRequest();
    const body = byId[dest];
    if (body?.moon || body?.asteroid || body?.tno || body?.comet) {
      const key = groupOf(body);
      if (!available.has(key) || camera.z<detailScale(W,H,body)) {
        stopMove();
        manual = true;
        motion.reset();
        requested = { body, detail, site, start:performance.now(), from:camera.z };
        choice.value = String(dest);
        el("read").textContent = body.name + " · Chargement…";
        redraw();
        return;
      }
      details.active.add(key);
      solve(ms,details.active);
    }
    const leavingDetail = closeUp;
    const origin = selected;
    motion.reset();
    const from = { ...camera };
    from.center = plus(
      from.center,
      plus(
        mul(camera.right, -panX / camera.z),
        mul(camera.up, panY / camera.z),
      ),
    );
    panX = 0;
    panY = 0;
    manual = false;
    hov = 0;
    pick = String(dest);
    outerTools.hidden = true;
    belt.select(pick === "belt");
    selected = byId[dest] || sun;
    const previousFlight = flight;
    flight = site?.[3]?.path && !flat ? new SurfaceFlight(site,selected.id) : null;
    const surface = origin === selected && detail && !flat ? flight || previousFlight : null;
    if (previousFlight && !surface) from.z = Math.min(from.z,maxScale(H,{...config(origin),clearance:previousFlight.region.limit}));
    sceneView.select(selected.id);
    closeUp =
      detail || pick === "10" || (selected !== sun && !selected.sats.length);
    if (closeUp) {
      motion.profile=config(selected);
      arrival = site?.companion ? site : site ? sitePose(selected,ms,site) : entryPose(selected);
      if (flight) {
        arrival = { ...flight.pose(selected,ms), distance:1+flight.altitude/flight.region.radius };
        orient.setAttribute("aria-pressed","false");
        orient.textContent = "Orienter";
        orient.title = "Glisser pour orienter la caméra";
      }
    }
    choice.value = pick;
    el("read").textContent =
      choice.selectedOptions[0].textContent + (detail ? " · Gros plan" : "");
    const to = cameraFor();
    if (closeUp || selected !== sun)
      sceneView.plan(selected, closeUp || !flat, to.z * visualRadius(selected) * 2);
    else sceneView.cancelPlan();
    const dist = len(minus(to.center, from.center));
    let span = Math.max(
      Math.abs(Math.log(to.z / from.z)),
      Math.log(1 + (dist * from.z) / W),
    );
    moving = reduced
      ? null
      : {
          from,
          origin,
          offset: minus(from.center, origin.xyz),
          leavingDetail,
          surface,
          ts: performance.now(),
          duration: surface ? 1650 : clamp(450 + span * 67, 460, 1480),
        };
    redraw();
  }
  function target(b) {
    if (!b) return;
    if (b === sun) {
      if (pick === "all") fly("inner");
      else if (pick === "10") fly("inner");
      else fly(10, true);
    } else if (b === selected && b.sats.length) fly(b.id, !closeUp);
    else fly(b.id, b.moon);
  }
  function back() {
    if (flight) return fly(selected.id,true);
    if (pick === "oort" || (selected.tno && (!closeUp || !selected.sats.length))) fly("kuiper");
    else if (selected.comet) fly("comets");
    else if (pick === "comets") fly("oort");
    else if (selected.asteroid) fly("belt");
    else if (selected.moon) fly(selected.parent);
    else if (closeUp && selected.sats.length && selected !== sun)
      fly(selected.id);
    else if (pick === "10" || (selected !== sun && selected.id <= 499))
      fly("inner");
    else fly("all");
  }
  function steer() {
    manual = true;
    return moving ? (moving.destination ??= cameraFor()) : camera;
  }
  // Scale changes never call fly(). Keep the same physical centre on the
  // screen, including any unfinished logarithmic wheel or pinch movement.
  function retarget(body, key) {
    const [x,y] = project(body.xyz);
    panX = x-W/2;
    panY = y-H/2;
    camera.center = body.xyz;
    camera.shiftX = camera.shiftY = 0;
    selected = body;
    pick = choice.value = String(key);
    el("read").textContent = choice.selectedOptions[0].textContent;
    if (pick !== "belt") belt.select(false);
    manual = true;
  }

  function outerZoom(previous) {
    const base = kuiperScale();
    if (camera.z < base*1.28 && camera.z < previous) {
      if (selected !== sun || pick==="belt" || pick==="inner" || pick==="10")
        retarget(sun,"all");
      const weight = z=>clamp(z/base-.44,0,.84);
      const keep = weight(camera.z)/Math.max(1e-8,weight(previous));
      panX *= keep;
      panY *= keep;
      if (pick==="all" && !flat && keep<1)
        Object.assign(camera,interpolatePose(camera,cameraFor(sun),1-keep));
    }
    if (camera.z<cloudThreshold() && pick!=="oort") retarget(sun,"oort");
    else if (camera.z>=cloudThreshold() && pick==="oort") retarget(sun,"kuiper");
    else if (camera.z>base*2 && pick==="kuiper") retarget(sun,"all");
  }

  function stepAtlasZoom(t) {
    if (!motion.zoomLog) return false;
    const previous = camera.z;
    const q = motion.stepZoom(t, reduced);
    camera.z *= q;
    if (pick !== "oort") {
      if (q>1 && zoomFocus) {
        const [px,py] = project(zoomFocus.xyz);
        // Keep a small, symbolic body under the cursor as distances grow.
        // Centre it gradually when it becomes a resolved disc.
        const size = camera.z*visualRadius(zoomFocus);
        const threshold=Math.min(Math.min(W,H)*.07,maxRadius(H,zoomFocus)*.7);
        const lock = clamp(size/threshold,0,1);
        const a = 1-Math.pow(1/q,1.8);
        const tx = (px-W/2-panX)/q+panX;
        const ty = (py-H/2-panY)/q+panY;
        panX += W/2+mix(tx,anchorX*(1-lock),a)-px;
        panY += H/2+mix(ty,anchorY*(1-lock),a)-py;
        if (size>=threshold && !flat && !sceneView.failed) {
          retarget(zoomFocus,zoomFocus.id);
          zoomFocus = null;
          centering = true;
          camera.shiftX=panX/W;
          camera.shiftY=panY/H;
          panX=panY=0;
          closeUp=true;
          arrival = {right:camera.right,up:camera.up,fwd:camera.fwd};
          motion.profile=config(selected);
          sceneView.select(selected.id);
          const max = maxScale(H,motion.profile);
          camera.z = Math.min(max,camera.z);
          motion.zoomLog = Math.min(motion.zoomLog,Math.log(max/camera.z));
          sceneView.plan(selected,true,2*camera.z*visualRadius(selected));
          return !!motion.zoomLog;
        }
      } else {
        panX = (panX-anchorX)*q+anchorX;
        panY = (panY-anchorY)*q+anchorY;
      }
    }
    outerZoom(previous);
    return !!motion.zoomLog;
  }

  let zoomFocus = null;
  let centering = false;
  let lastZoom = -Infinity;
  function zoom(f, cx = W / 2, cy = H / 2) {
    if (!loaded) return;
    cancelRequest();
    const now=performance.now();
    const fresh=now-lastZoom>480 || Math.hypot(cx-W/2-anchorX,cy-H/2-anchorY)>24;
    if (fresh || f<1 || cx-W/2!==anchorX || cy-H/2!==anchorY) descent.reset();
    if (fresh || f<1) centering=false;
    lastZoom=now;
    anchorX=cx-W/2;
    anchorY=cy-H/2;
    const min = oortScale(W,H)*.75;
    if (moving && !orbital()) stopMove();
    if (orbital()) {
      zoomFocus=null;
      const target = motion.zoom(steer().z, f, min, maxScale(H,motion.profile));
      sceneView.plan(selected, true, target * visualRadius(selected) * 2);
    } else {
      manual = true;
      if (fresh || f<1 || pick==="oort") zoomFocus=null;
      if (!flat && f>1 && !zoomFocus && pick!=="oort" && !belt.blend && !belt.flying) {
        const hit = trackAt(cx,cy,true);
        if (hit && byId[hit.id] && !hit.traceOnly) zoomFocus=hit;
        else if (selected!==sun && Math.hypot(cx-W/2-panX,cy-H/2-panY)<24)
          zoomFocus=selected;
      }
      const limit = zoomFocus ? maxScale(H,config(zoomFocus)) : Math.min(W,H)/9;
      const z=motion.zoom(camera.z,f,min,limit);
      // Prepare only the body locked under the pointer. The atlas keeps
      // rendering until the normal perspective threshold is crossed.
      if (zoomFocus && f>1 && !flat && !sceneView.failed)
        sceneView.plan(zoomFocus,true,Math.max(200,2*z*visualRadius(zoomFocus)));
      else if (f<1) sceneView.cancelPlan();
      if (pick==="belt") belt.zoom(f,z/beltScale(W,H),
        !zoomFocus && pointsAtBelt(camera,project(sun.xyz),cx,cy) && !trackAt(cx,cy));
    }
    redraw();
  }
  function stopMove() {
    cancelRequest();
    if (!moving) return;
    moving = null;
    manual = true;
    if (pick === "oort" || camera.z < cloudThreshold()) {
      panX = panY = 0;
      camera.center = selected.xyz;
      return;
    }
    panX += dot(minus(selected.xyz, camera.center), camera.right) * camera.z;
    panY -= dot(minus(selected.xyz, camera.center), camera.up) * camera.z;
    camera.center = selected.xyz;
  }
  function trackAt(cx, cy, touch = false) {
    if (flight) return null;
    if (skyTargets) {
      // The HUD is drawn on top. Its labels take precedence over the disc
      // behind them, then the 3D ray resolves overlaps by depth.
      for (const hit of hits) {
        if (!hit.label) continue;
        const [x,y,w,h] = hit.label, pad = touch ? 8 : 3;
        if (cx>=x-pad && cx<=x+w+pad && cy>=y-pad && cy<=y+h+pad) return hit.b;
      }
      return skyTargets.pick(cx,cy,touch);
    }
    let best = Infinity,
      body = null;
    for (let h of hits) {
      let d;
      if (h.label) {
        let [x, y, w, z] = h.label;
        d = Math.hypot(cx - clamp(cx, x, x + w), cy - clamp(cy, y, y + z));
        if (d > 10) continue;
        d -= 6;
      } else {
        d = Math.hypot(cx - h.x, cy - h.y);
        if (d > Math.max(21, h.r + 6)) continue;
        if (d < h.r) d = -1 + d / (h.r || 1);
      }
      if (d < best) {
        best = d;
        body = h.b;
      }
    }
    return body;
  }
  function item(where, val, title) {
    let opt = document.createElement("option");
    opt.value = val;
    opt.textContent = title;
    where.append(opt);
  }
  function group(label) {
    let opt = document.createElement("optgroup");
    opt.label = label;
    choice.append(opt);
    return opt;
  }
  item(choice, "all", "Système solaire");
  item(choice, "inner", "Planètes internes");
  item(choice, "belt", "Ceinture d’astéroïdes");
  item(choice, "kuiper", "Ceinture de Kuiper");
  item(choice, "oort", "Nuage d’Oort");
  item(choice, "comets", "Comètes");
  item(choice, 10, "Soleil");
  let group1 = group("Planètes");
  const menuGroups = new Map();
  for (const b of planets) item(group1, b.id, b.name);
  for (const b of planets) {
    if (!b.sats.length) continue;
    let group2 = group(
      b.id === 399
        ? "Lune de la Terre"
        : "Lunes " + (b.id === 799 ? "d’" : "de ") + b.name,
    );
    menuGroups.set(b.id,group2);
    for (const moon of b.sats) item(group2, moon.id, moon.name);
  }
  const minor = group("Ceinture principale");
  menuGroups.set("belt",minor);
  const outerMenu = group("Objets transneptuniens");
  menuGroups.set("kuiper",outerMenu);
  for (const b of transNeptunians) item(outerMenu, b.id, b.name);
  const plutoMoons = group("Lune de Pluton");
  menuGroups.set(999,plutoMoons);
  for (const moon of byId[999].sats) item(plutoMoons,moon.id,moon.name);
  const cometMenu = group("Comètes");
  menuGroups.set("comets", cometMenu);
  for (const b of comets) item(cometMenu, b.id, b.name + " · " + b.designation);
  const details = new DetailGroups(redraw,loadAtlas,key=>{
    const menu=menuGroups.get(key);
    menu.disabled=true;
    menu.label+=" · Éphémérides indisponibles";
    if (requested && groupOf(requested.body)===key) cancelRequest();
  });
  for (const b of asteroids) item(minor, b.id, b.name);
  choice.value = "all";
  pace.value = "1";
  choice.addEventListener("change", () => fly(choice.value));
  el("earth").addEventListener("click", () => {
    flat = false;
    el("flat").setAttribute("aria-pressed", "false");
    fly(399, true);
  });
  el("more").addEventListener("click", () => zoom(2.75));
  el("less").addEventListener("click", () => zoom(1 / 2.75));
  el("home").addEventListener("click", back);
  el("flat").addEventListener("click", () => {
    flat = !flat;
    el("flat").setAttribute("aria-pressed", String(flat));
    fly(pick, closeUp);
  });
  el("actual").addEventListener("click", () => {
    literal = !literal;
    sceneView.settings.literal = literal;
    if (belt.blend || belt.flying) fly("belt");
    el("actual").setAttribute("aria-pressed", String(literal));
    redraw();
  });
  pace.addEventListener("change", () => {
    clock.setSpeed(Number(pace.value));
    el("alert").hidden = true;
    redraw();
  });
  const activeTouches = new Map();
  let down = null,
    moved = false;
  function local(e) {
    let r = canvas.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  }
  function touchInfo() {
    let [[x, y], [a, b]] = Array.from(activeTouches.values());
    return [Math.max(4, Math.hypot(x - a, y - b)), (x + a) / 2, (y + b) / 2];
  }
  canvas.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || activeTouches.size >= 2 || !loaded) return;
    canvas.setPointerCapture(e.pointerId);
    let p = local(e);
    if (!activeTouches.size) {
      motion.reset();
      down = p;
      moved = false;
    } else moved = true;
    activeTouches.set(e.pointerId, p);
    canvas.classList.add("dragging");
  });
  canvas.addEventListener("pointermove", (e) => {
    let [x, y] = local(e),
      last = activeTouches.get(e.pointerId);
    if (!last) {
      if (e.pointerType === "mouse" && !activeTouches.size) {
        let b = trackAt(x, y);
        if ((b?.id || 0) !== hov) {
          hov = b?.id || 0;
          redraw();
        }
      }
      return;
    }
    if (!moved && Math.hypot(x - down[0], y - down[1]) < 4) return;
    cancelRequest();
    moved = true;
    if (!orbital()) stopMove();
    let prev = activeTouches.size === 2 ? touchInfo() : null;
    activeTouches.set(e.pointerId, [x, y]);
    if (prev) {
      let [d, u, v] = touchInfo();
      zoom(d / prev[0], prev[1], prev[2]);
      if (!orbital() && pick !== "oort") {
        panX += u - prev[1];
        panY += v - prev[2];
        // The pan already follows the fingers. Apply pending zoom around
        // their new midpoint, including two pointer moves in the same frame.
        anchorX = u - W/2;
        anchorY = v - H/2;
      }
    } else if (orbital()) {
      descent.reset();
      if (flight) flight.drag(x-last[0],y-last[1],H,e.shiftKey);
      else motion.drag(steer(), x - last[0], y - last[1], H, reduced);
    } else if (["belt", "kuiper", "oort", "comets"].includes(pick) && !flat && !e.shiftKey) {
      manual = true;
      turn(camera, (last[0] - x) * 2/H, (y - last[1]) * 2/H);
    } else if (pick !== "oort") {
      panX += x - last[0];
      panY += y - last[1];
    }
    hov = 0;
    redraw();
  });
  for (let evt of ["pointerup", "pointercancel", "lostpointercapture"])
    canvas.addEventListener(evt, (e) => {
      if (!activeTouches.delete(e.pointerId)) return;
      if (activeTouches.size === 0) {
        canvas.classList.remove("dragging");
        if (orbital() && moved) {
          if (evt !== "pointerup") motion.reset();
          else if (performance.now() - motion.last > 95) motion.vx = motion.vy = 0;
          redraw();
        }
        if (evt === "pointerup" && !moved) {
          const b = trackAt(...local(e),e.pointerType === "touch");
          if (skyTargets && b && b!==selected) fly(b.id,true);
          else target(b);
        }
      }
    });
  canvas.addEventListener("pointerleave", () => {
    hov = 0;
    redraw();
  });
  canvas.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      zoom(
        Math.exp(
          clamp(-e.deltaY * (e.deltaMode === 1 ? 0.085 : 0.0034), -1, 1),
        ),
        ...local(e),
      );
    },
    { passive: false },
  );
  root.addEventListener("keydown", (e) => {
    if (
      guide.open || document.getElementById("settings").open ||
      e.ctrlKey ||
      e.altKey ||
      e.metaKey ||
      e.target.tagName === "SELECT"
    )
      return;
    if (e.key === "+" || e.key === "=") zoom(2);
    else if (e.key === "-") zoom(0.5);
    else if (e.key === "Escape") back();
    else return;
    e.preventDefault();
  });
  document.addEventListener("visibilitychange", () => {
    clock.last = null;
    if (document.hidden) {
      clearTimeout(timer);
      cancelAnimationFrame(frameId);
      frameId = 0;
    } else redraw();
  });
  async function launch() {
    try {
      loadSky(redraw);
      await Promise.all([
        loadAtlas(10),
        readOrbits(),
      ]);
      solve(clamp(ms, start, stop));
      loaded = true;
      belt.overview.load(redraw).catch(() => {});
      frame();
      camera = cameraFor();
      el("boot").hidden = true;
      if (window.ResizeObserver)
        new ResizeObserver(() => {
          if (
            Math.round(canvas.getBoundingClientRect().width) !== W ||
            Math.round(canvas.getBoundingClientRect().height) !== H
          )
            frame();
        }).observe(canvas);
      else window.addEventListener("resize", frame);
      redraw();
    } catch (err) {
      el("boot").textContent =
        "Impossible de lire les éphémérides dans ce navigateur.";
      console.error(err);
    }
  }
  launch();
})();
