(() => {
  "use strict";

  // Catalogue, décodage des éphémérides et calcul des positions dans le repère écliptique J2000.
  const PI = Math.PI,
    TAU = 2 * PI,
    RAD = PI / 180,
    AU = 149597870.7,
    DAY = 86400000;
  const origin = Date.UTC(2024, 11, 20),
    start = Date.UTC(2025, 0, 1),
    stop = Date.UTC(2032, 0, 1) - 1;
  const clamp = (t, a, b) => Math.max(a, Math.min(b, t)),
    mix = (a, b, f) => a + (b - a) * f;
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    len = (a) => Math.hypot(...a);
  const plus = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
    minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k],
    unit = (a) => mul(a, 1 / (len(a) || 1));
  const cross = (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
  const zero = [0, 0, 0];
  const catalogue = [
    [10, "Soleil", 695700, "#ffc075", 25.4],
    [199, "Mercure", 2439.4, "#c7beb2", 58.6462],
    [299, "Vénus", 6051.8, "#ffcb8b", -243.018],
    [399, "Terre", 6371.0084, "#6ec0ff", 0.99726968],
    [499, "Mars", 3389.5, "#ff916f", 1.02595676],
    [599, "Jupiter", 69911, "#ebc4a4", 0.41354],
    [699, "Saturne", 58232, "#f4d6a2", 0.44401],
    [799, "Uranus", 25362, "#87edea", -0.71833],
    [899, "Neptune", 24622, "#7ba1ff", 0.67125],
    [301, "Lune", 1737.4, "#dcd7d0"],
    [401, "Phobos", 11.08, "#d9b393"],
    [402, "Déimos", 6.2, "#d5cdc4"],
    [501, "Io", 1821.49, "#ffda79"],
    [502, "Europe", 1560.8, "#ede3ce"],
    [503, "Ganymède", 2631.2, "#d6b497"],
    [504, "Callisto", 2410.3, "#b3b0a7"],
    [601, "Mimas", 198.2, "#c0c5d6"],
    [602, "Encelade", 252.1, "#c4efff"],
    [603, "Téthys", 531.1, "#dfd9cf"],
    [604, "Dioné", 561.4, "#eadfd3"],
    [605, "Rhéa", 763.5, "#dcd1c8"],
    [606, "Titan", 2574.76, "#ffc377"],
    [607, "Hypérion", 135, "#c2af9c"],
    [608, "Japet", 734.3, "#ceb9ac"],
    [705, "Miranda", 235.8, "#c9cbdb"],
    [701, "Ariel", 578.9, "#b7d9de"],
    [702, "Umbriel", 584.7, "#c1c1c6"],
    [703, "Titania", 788.9, "#d3c3b9"],
    [704, "Obéron", 761.4, "#c6c7d7"],
    [801, "Triton", 1352.6, "#eed0c1"],
    [802, "Néréide", 170, "#b5c3d8"],
  ];
  let bodies = catalogue.map(([id, name, r, color, rot]) => ({
    id,
    name,
    r,
    color,
    rot,
    moon: id !== 10 && id % 100 !== 99,
    parent:
      id === 10 ? 0 : id % 100 === 99 ? 10 : Math.floor(id / 100) * 100 + 99,
    xyz: zero,
    rel: zero,
  }));
  const byId = Object.fromEntries(bodies.map((b) => [b.id, b])),
    sun = byId[10];
  for (let b of bodies) b.sats = bodies.filter((k) => k.parent === b.id);
  const planets = sun.sats,
    moons = bodies.filter((k) => k.moon);
  async function readOrbits() {
    const bytes = Uint8Array.from(atob(packed), (x) => x.charCodeAt(0));
    const rd = new Blob([bytes])
      .stream()
      .pipeThrough(new DecompressionStream("gzip"))
      .getReader();
    const buf = new Uint8Array(plainSize);
    let offset = 0;
    while (true) {
      let a = await rd.read();
      if (a.done) break;
      buf.set(a.value, offset);
      offset += a.value.length;
    }
    if (offset !== buf.length) throw Error("Éphémérides incomplètes");
    let ptr = 0;
    function unpack() {
      let n = 0,
        f = 1,
        c;
      do {
        c = buf[ptr++];
        n += (c & 127) * f;
        f *= 128;
      } while (c >= 128);
      return n % 2 ? -(n + 1) * 0.5 : n * 0.5;
    }
    for (const id of dataOrder) {
      const b = byId[id],
        [ref, freq, phase, res, step, count] = meta[id];
      let tab = [];
      for (let j = 0; j < 6; j++) {
        let sum = unpack(),
          dif = 0,
          row = new Float64Array(count);
        row[0] = sum * res;
        for (let i = 1; i < count; i++) {
          dif += unpack();
          sum += dif;
          row[i] = sum * res;
        }
        tab.push(row);
      }
      Object.assign(b, {
        ref,
        freq,
        phase,
        step,
        count,
        tab,
        period: TAU / freq,
      });
    }
    if (ptr !== buf.length) throw Error("Données incorrectes");
  }
  function position(b, t) {
    const s = t / b.step,
      k = clamp(Math.floor(s) - 3, 0, b.count - 8),
      x = s - k;
    let vals = [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < 8; i++) {
      let f = 1;
      for (let j = 0; j < 8; j++) if (i !== j) f *= (x - j) / (i - j);
      for (let j = 0; j < 6; j++) vals[j] += f * b.tab[j][k + i];
    }
    const [da, dl, c, d, p, q] = vals,
      [A, B, C, a0] = b.ref;
    const tilt = Math.sqrt(Math.max(0, 1 - p * p - q * q));
    const w = plus(C, mul(plus(mul(A, p), mul(B, q)), 1 / (1 + tilt)));
    const P = minus(A, mul(w, p)),
      Q = minus(B, mul(w, q));
    const e = Math.hypot(c, d),
      a = a0 * (1 + da),
      peri = Math.atan2(d, c);
    const M = (dl + b.freq * t + b.phase - peri) % TAU;
    let E = M;
    for (let j = 0; j < 9; j++) {
      let v = (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
      E -= v;
      if (Math.abs(v) < 1e-13) break;
    }
    const X = mul(plus(mul(P, Math.cos(peri)), mul(Q, Math.sin(peri))), a);
    const Y = mul(
      plus(mul(P, -Math.sin(peri)), mul(Q, Math.cos(peri))),
      a * Math.sqrt(1 - e * e),
    );
    b.rel = plus(mul(X, Math.cos(E) - e), mul(Y, Math.sin(E)));
    b.xyz = plus(byId[b.parent].xyz, b.rel);
    b.orbit = { X, Y, e, a, E, N: unit(cross(P, Q)) };
    return b.rel;
  }
  function solve(ms) {
    const t = (ms - origin) / DAY;
    for (let i = 1; i < bodies.length; i++) position(bodies[i], t);
  }

  // Champ d’étoiles, éclairage, textures et anneaux.
  const textures = {},
    atlas = new Map(),
    tmp = document.createElement("canvas"),
    tmpctx = tmp.getContext("2d", { willReadFrequently: true });
  function paper(w, h = w) {
    let c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    return c;
  }
  async function loadTex([key, src]) {
    let pic = new Image();
    pic.src = "data:image/webp;base64," + src;
    await pic.decode();
    let w = pic.naturalWidth,
      h = pic.naturalHeight;
    tmp.width = w;
    tmp.height = h;
    tmpctx.drawImage(pic, 0, 0);
    textures[key] = { w, h, bytes: tmpctx.getImageData(0, 0, w, h).data };
  }
  function noiseSet(n) {
    let seed = n >>> 0;
    return () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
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
  function skyField() {
    let c = paper(Math.ceil(W * dpr), Math.ceil(H * dpr)),
      g = c.getContext("2d");
    let rnd = noiseSet(104781),
      tile = new Float32Array(65536);
    for (let i = 0; i < tile.length; i++) tile[i] = rnd() - 0.5;
    function fb(x, y) {
      let a = Math.floor(x),
        b = Math.floor(y),
        u = x - a,
        v = y - b;
      let m = a & 255,
        n = (a + 1) & 255,
        s = (b & 255) * 256,
        t = ((b + 1) & 255) * 256;
      u *= u * (3 - 2 * u);
      v *= v * (3 - 2 * v);
      return (
        (tile[m + s] * (1 - u) + tile[n + s] * u) * (1 - v) +
        (tile[m + t] * (1 - u) + tile[n + t] * u) * v
      );
    }
    const w = Math.min(1000, Math.ceil(W * 1.1)),
      h = Math.ceil((w * H) / W),
      gas = paper(w, h),
      a = gas.getContext("2d"),
      im = a.createImageData(w, h);
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        let x = i / w,
          y = j / h,
          p = x * 2.7,
          q = y * 1.9,
          m = fb(p, q),
          u = 0.66 * fb(2 * p, 2 * q) + m;
        let d = y - 0.76 + 0.64 * x + 0.14 * u + 0.06 * fb(8 * p, 7 * q);
        let v =
          0.85 * u +
          0.55 * fb(4 * p, 4 * q) +
          0.39 * fb(8 * p, 8 * q) +
          0.32 * fb(16 * p, 16 * q) +
          0.21 * fb(32 * p, 32 * q) +
          0.16 * fb(70 * p, 70 * q) +
          0.08 * fb(156 * p, 140 * q) +
          0.08 * (rnd() - 0.5);
        let dust =
          Math.exp(-Math.abs(d) * 5) *
          Math.max(0, 0.66 + v) ** 1.9 *
          11 *
          (1 - 0.64 * Math.exp(-Math.abs(d + 0.04 * v) * 60));
        let E =
          0.5 +
          Math.max(0, 1 - 2.2 * ((x - 0.51) ** 2 + (y - 0.5) ** 2)) * 0.73;
        let t = 4 * (i + w * j);
        im.data[t] = (5 + dust * 0.63 + u * 1.7) * E;
        im.data[t + 1] = (10 + dust * 0.93 + u * 2) * E;
        im.data[t + 2] = (19 + dust * 1.34 + u * 3) * E;
        im.data[t + 3] = 255;
      }
    a.putImageData(im, 0, 0);
    g.drawImage(gas, 0, 0, c.width, c.height);
    g.scale(dpr, dpr);
    const colors = [
      "#d0deff",
      "#becde6",
      "#f3e8d9",
      "#e9f2ff",
      "#ffcd8b",
      "#92bdff",
    ];
    for (let i = 0; i < W * H * 0.011; i++) {
      let x = rnd() * W,
        y = rnd() * H,
        k = rnd(),
        r = 0.16 + 0.55 * k * k + 0.57 * k ** 48;
      if (i % 3 === 0)
        y = (0.76 - (0.64 * x) / W + 0.18 * (rnd() + rnd() - 1)) * H;
      let col = colors[Math.floor(rnd() * colors.length)];
      if (k > 0.981) haze(g, x, y, r * 5, col, 0.21);
      g.globalAlpha = 0.12 + 0.4 * rnd() + 0.4 * k ** 14;
      g.fillStyle = col;
      g.beginPath();
      g.arc(x, y, r, 0, TAU);
      g.fill();
      g.globalAlpha = 1;
    }
    return c;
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
  function rings(g, x, y, r, v, near) {
    let h = Math.max(0.04, Math.abs(Math.sin(v.tilt)));
    g.save();
    g.translate(x, y);
    g.rotate(v.spin);
    g.scale(1, h);
    const map = [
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
        g.strokeStyle = i % 4 ? "#e4d4b8" : "#c6b499";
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
    if (b === sun) {
      haze(g, x, y, r * 5.2, "#ff9941", 0.36, r * 0.85);
      haze(g, x, y, r * 2.1, "#ffb341", 0.6, r * 0.94);
      haze(g, x, y, r * 1.26, "#ffdf95", 0.85, r * 0.97);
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
    let disk = globe(b, r, view, ms, guide);
    if (b.id === 699) rings(g, x, y, r, disk, false);
    g.drawImage(disk.c, x - r, y - r, 2 * r, 2 * r);
    if (b.id === 699) rings(g, x, y, r, disk, true);
  }

  // Projection orthographique, orbites et placement des noms.
  const root = document.getElementById("ecliptique-live");
  const el = (k) => root.querySelector('[data-f="' + k + '"]');
  const canvas = el("map"),
    g = canvas.getContext("2d", { alpha: false }),
    choice = el("body"),
    pace = el("speed");
  let W = 0,
    H = 0,
    dpr = 1,
    field,
    base = 14;
  let pick = "all",
    selected = sun,
    flat = false,
    literal = false,
    closeUp = false,
    loaded = false;
  let moving = null,
    frameId = 0,
    timer = 0,
    ms = Date.now(),
    speed = 1,
    lastClock = 0,
    hov = 0,
    hits = [],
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
  };
  const polarMoon = {
    399: 301,
    499: 401,
    599: 503,
    699: 605,
    799: 703,
    899: 801,
  };
  let camera = {
    z: 1,
    center: zero,
    right: [1, 0, 0],
    up: [0, 1, 0],
    fwd: [0, 0, 1],
  };
  let manual = false;
  function cameraFor(b = selected) {
    let normal = [0, 0, 1];
    if (b !== sun) {
      const owner = b.moon ? b.parent : b.id;
      const node = byId[polarMoon[owner]];
      if (node) {
        normal = node.ref[2];
        if (normal[2] < 0) normal = mul(normal, -1);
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
    let radius =
      pick === "all"
        ? 30.5 * AU
        : pick === "inner"
          ? 1.72 * AU
          : b === sun
            ? sun.r * 1.65
            : closeUp
              ? b.r * (b.id === 699 ? 2.67 : 1.55)
              : systemR[b.id];
    if (!radius) radius = b.r * 1.55;
    let z =
      (Math.min(
        W - (W < 480 ? 36 : 78),
        (H - 88) / (closeUp || (b === sun && pick === "10") ? 1 : face),
      ) *
        0.47) /
      radius;
    if (pick === "all")
      z = Math.min(
        z,
        Math.min(H * 0.301, Math.max(58, H * 0.5 - 85)) / (face * radius),
      );
    if (!closeUp && (b.id === 899 || b.id === 699)) {
      let lim = Infinity;
      for (let moon of b.sats) {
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
    return { right, up, fwd, z, center: b.xyz };
  }
  function toward(p, q, f) {
    return plus(mul(p, 1 - f), mul(q, f));
  }
  function newView() {
    const next = cameraFor();
    if (moving) {
      let a = moving.from;
      let t = clamp((performance.now() - moving.ts) / moving.duration, 0, 1);
      let h = t * t * (3 - 2 * t);
      if (t >= 1) {
        moving = null;
        camera = next;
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
      let fwd = unit(toward(a.fwd, next.fwd, h)),
        right = unit(toward(a.right, next.right, h));
      let up = unit(cross(fwd, right));
      right = cross(up, fwd);
      camera = { z, center: point, right, up, fwd };
    } else {
      if (!manual) camera = next;
      camera.center = selected.xyz;
    }
  }
  function project(v) {
    let q = minus(v, camera.center),
      s = camera.z;
    return [
      W * 0.5 + panX + dot(q, camera.right) * s,
      H * 0.5 + panY - dot(q, camera.up) * s,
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
    const hot = b === selected || b.id === hov;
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
  function objects() {
    let set = [],
      s = camera.z;
    let mobile = W < 475;
    for (let b of bodies) {
      let [x, y, z] = project(b.xyz),
        r = b.r * s,
        guide = false;
      let group =
        b.moon &&
        b.orbit.a * s < (b.parent === selected.id ? 3.5 : 13) &&
        b !== selected;
      if (group) continue;
      if (!literal) {
        let cap = (glyphR[b.id] || 4.65) * (mobile ? 0.86 : 1);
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
        r > 5 * Math.hypot(W, H)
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
    let maxLen = Math.min(W * 0.25, 116);
    let dist = maxLen / camera.z;
    let unit = dist > 0.7 * AU ? AU : 1,
      val = dist / unit;
    let step = 10 ** Math.floor(Math.log10(val));
    let k = [5, 2, 1].find((i) => i * step <= val) || 1;
    let n = k * step,
      pixels = n * unit * camera.z,
      y = H - 17,
      x = W - 18;
    line(x - pixels, y, x, y, "#d7e4f0", 1.25);
    for (let a of [x - pixels, x]) line(a, y - 3, a, y + 3, "#d7e4f0");
    textAt(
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
  function hud() {
    let stamp = daystamp(ms);
    const fade = g.createLinearGradient(0, 0, 0, H);
    fade.addColorStop(0, "#030913db");
    fade.addColorStop(46 / H, "#03091300");
    fade.addColorStop(1 - 60 / H, "#03091300");
    fade.addColorStop(1 - 33 / H, "#030913b5");
    fade.addColorStop(1, "#030913db");
    g.fillStyle = fade;
    g.fillRect(0, 0, W, H);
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
    let title =
      pick === "all"
        ? "Système solaire"
        : pick === "inner"
          ? "Planètes internes"
          : selected.name;
    let sub = literal ? "Tailles réelles" : "Repères agrandis";
    if (selected !== sun) {
      let v = len(selected.rel);
      const p = byId[selected.parent];
      sub = p.name + "  ·  " + (W < 475 ? pretty(v) : distance(v));
      if (closeUp) sub = "Diamètre  ·  " + distance(2 * selected.r);
    } else if (pick === "10") sub = "Diamètre  ·  " + distance(2 * sun.r);
    textAt(title, 16, H - 37, "#eff6ff", "left", base, 500);
    textAt(sub, 16, H - 17, "#b3c9df", "left", small);
    bar();
    g.restore();
  }
  function labels(set) {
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
        b.moon || compact ? low : Math.max(low, Math.round(base * factor));
      let name = b.name,
        cur = b.id === hov || (b === selected && selected !== sun);
      g.font = (cur ? 500 : 400) + " " + size + "px " + family;
      let w = g.measureText(name).width,
        h = size + 4;
      let answer;
      let [u, v] = project(b === sun ? zero : byId[b.parent].xyz);
      let bearing = Math.atan2(y - v, x - u),
        upright = b === sun ? -PI / 2 : bearing;
      let extra = b.id === 699 ? r * 1.02 : 0;
      let initial = compact
        ? Math.max(45, Math.min(83, W * 0.127))
        : b === sun && AU * camera.z < 29
          ? 11
          : 7;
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
          : b.moon
            ? "#d9e3ed"
            : "#ebf3ff";
      textAt(b.name, mx - w * 0.5, my, col, "left", size, cur ? 500 : 400);
      g.restore();
      hits.push({ label: rect, b });
    }
  }
  function render() {
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.drawImage(field, 0, 0, W, H);
    hits = [];
    for (let b of planets) orbitCurve(b);
    for (let b of moons)
      if (b.orbit.a * camera.z >= (b.parent === selected.id ? 3.5 : 10))
        orbitCurve(b);
    let set = objects().sort((a, b) => a.z - b.z);
    for (let v of set) {
      let { b, x, y, r } = v;
      drawBody(g, v, camera, ms);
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
    labels(set);
    hud();
  }

  // Guide et plein écran.
  const guide = document.getElementById("guide");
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
    if (speed === 1) ms = Date.now();
    else if (speed && lastClock) ms += clamp(t - lastClock, 0, 180) * speed;
    lastClock = t;
    if (ms < start || ms > stop) {
      ms = clamp(ms, start, stop);
      speed = 0;
      pace.value = "0";
      el("alert").hidden = false;
    }
    solve(ms);
    newView();
    render();
    if (moving || speed > 1) redraw();
    else if (speed === 1)
      timer = setTimeout(redraw, Math.max(40, 1008 - (Date.now() % 1000)));
  }
  function frame() {
    if (!loaded) return;
    let rect = canvas.getBoundingClientRect();
    W = Math.round(rect.width);
    H = Math.round(rect.height);
    if (!W || !H) return;
    dpr = Math.max(1, Math.min(2.5, devicePixelRatio || 1));
    let style = getComputedStyle(root);
    base = Math.max(13, Math.min(19, parseFloat(style.fontSize) || 14));
    small = Math.max(11, Math.round(base * 0.86));
    family = style.fontFamily || "system-ui, sans-serif";
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    field = skyField();
    redraw();
  }
  function fly(dest, detail = false) {
    if (!loaded) return;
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
    selected = byId[dest] || sun;
    closeUp =
      detail || pick === "10" || (selected !== sun && !selected.sats.length);
    choice.value = pick;
    el("read").textContent =
      choice.selectedOptions[0].textContent + (detail ? " · Gros plan" : "");
    const to = cameraFor();
    const dist = len(minus(to.center, from.center));
    let span = Math.max(
      Math.abs(Math.log(to.z / from.z)),
      Math.log(1 + (dist * from.z) / W),
    );
    moving = reduced
      ? null
      : {
          from,
          ts: performance.now(),
          duration: clamp(450 + span * 67, 460, 1480),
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
    if (selected.moon) fly(selected.parent);
    else if (closeUp && selected.sats.length && selected !== sun)
      fly(selected.id);
    else if (pick === "10" || (selected !== sun && selected.id <= 499))
      fly("inner");
    else fly("all");
  }
  function zoom(f, cx = W / 2, cy = H / 2) {
    if (!loaded) return;
    stopMove();
    manual = true;
    let limit = Math.min(W, H) / 9;
    if (f > 1) {
      for (const body of bodies) {
        let [px, py] = project(body.xyz);
        let dx = Math.hypot(px - cx, py - cy);
        if (dx <= body.r * camera.z) {
          limit = Math.min(
            limit,
            Math.max(camera.z, (Math.min(W, H) * 0.47) / body.r),
          );
        }
      }
    }
    let z = clamp(camera.z * f, W / (200 * AU), limit);
    let q = z / camera.z;
    panX = (panX + W * 0.5 - cx) * q + cx - W * 0.5;
    panY = (panY + H * 0.5 - cy) * q + cy - H * 0.5;
    camera.z = z;
    redraw();
  }
  function stopMove() {
    if (!moving) return;
    moving = null;
    manual = true;
    panX += dot(minus(selected.xyz, camera.center), camera.right) * camera.z;
    panY -= dot(minus(selected.xyz, camera.center), camera.up) * camera.z;
    camera.center = selected.xyz;
  }
  function trackAt(cx, cy) {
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
  item(choice, 10, "Soleil");
  let group1 = group("Planètes");
  for (const b of planets) item(group1, b.id, b.name);
  for (const b of planets) {
    if (!b.sats.length) continue;
    let group2 = group(
      b.id === 399
        ? "Lune de la Terre"
        : "Lunes " + (b.id === 799 ? "d’" : "de ") + b.name,
    );
    for (const moon of b.sats) item(group2, moon.id, moon.name);
  }
  choice.value = "all";
  pace.value = "1";
  choice.addEventListener("change", () => fly(choice.value));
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
    el("actual").setAttribute("aria-pressed", String(literal));
    redraw();
  });
  pace.addEventListener("change", () => {
    speed = Number(pace.value);
    lastClock = 0;
    el("alert").hidden = true;
    if (speed === 1) ms = Date.now();
    else if (speed && ms >= stop)
      ms = Math.max(start, Math.min(stop, Date.now()));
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
    moved = true;
    stopMove();
    let prev = activeTouches.size === 2 ? touchInfo() : null;
    activeTouches.set(e.pointerId, [x, y]);
    if (prev) {
      let [d, u, v] = touchInfo();
      zoom(d / prev[0], prev[1], prev[2]);
      panX += u - prev[1];
      panY += v - prev[2];
    } else {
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
        if (evt === "pointerup" && !moved) target(trackAt(...local(e)));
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
      stopMove();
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
      guide.open ||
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
    lastClock = 0;
    if (!document.hidden) redraw();
  });
  async function launch() {
    try {
      await Promise.all([
        readOrbits(),
        Promise.allSettled(Object.entries(textureData).map(loadTex)),
      ]);
      solve(clamp(ms, start, stop));
      loaded = true;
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
