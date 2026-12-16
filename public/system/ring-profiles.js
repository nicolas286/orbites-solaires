// PDS Ring-Moon Systems Node. Circular centre lines in km, representative
// widths in km, then visual contrast (not optical depth). See docs/asteroides.md.
// PDS Ring-Moon Systems Node, Saturn tables. Pan orbits in the Encke gap.
export const saturnA = [122050,133423,133745,136770].map(km=>km/60268);
const uranus = [
  [41837, 1.5, .21], [42234, 2, .28], [42571, 2, .21],
  [44718, 7, .33], [45661, 8, .31], [47176, 1.6, .18],
  [47627, 3, .25], [48300, 5, .38], [50024, 2, .16], [51149, 64, .75],
];
const neptune = [
  [42000, 2000, .027], [53200, 80, .24], [55200, 4000, .021],
  [57200, 160, .095], [61953, 24, .085], [62933, 15, .39],
];

function narrow(radius, rows, name, size, tint, count) {
  const layers = rows.map(([km, width, contrast]) => ({
    r: km / radius, half: width / (2 * radius), contrast,
  }));
  const main = layers.at(-1);
  // Leave the outer strand inside the lower half of the 40° camera field.
  const offset = size * 2.2;
  return {
    layers, name, size, tint, count,
    distance: main.r + offset, height: offset * .085,
    // Let the antialiasing filter extend beyond the outermost strand.
    limits: [layers[0].r - layers[0].half - .04, main.r + .055],
    uniforms: new Float32Array(layers.flatMap(l => [l.r, l.half, l.contrast])),
  };
}

export function ringProfile(id, radius) {
  if (id === 799) return narrow(radius, uranus, "Epsilon", .0035, 0xa39e98, [48, 64]);
  if (id === 899) return narrow(radius, neptune, "Adams", .0016, 0xab9586, [58, 95]);
  if (id === 699) return {
    limits: [1.11, 2.32], name: "A", distance: 2.14, height: .0018 * 2.14,
    size: .009, tint: 0xede5d7, count: [12, 40],
    layers: [
      { r: (1.23 + 1.945)/2, half: (1.945 - 1.23)/2 },
      { r: (saturnA[0]+saturnA[1])/2, half: (saturnA[1]-saturnA[0])/2 },
      { r: (saturnA[2]+saturnA[3])/2, half: (saturnA[3]-saturnA[2])/2 },
    ],
  };
  return null;
}

export function gapToRing(system, radius, minHalf = 0) {
  let gap = Infinity;
  for (const layer of system.layers)
    gap = Math.min(gap, Math.abs(radius - layer.r) - Math.max(minHalf, layer.half));
  return Math.max(0, gap);
}
