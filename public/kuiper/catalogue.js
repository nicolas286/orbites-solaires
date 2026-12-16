// Mean radii (km) and rotation periods (hours). Catalogue numbers are
// distinct from the major-body Horizons code used for Pluto's centre.
export const transNeptunians = [
  [999, "Pluton", 1188.3, 153.29335, "#d5b9a2"],
  [136199, "Éris", 1163, 15.7859 * 24, "#e1dee0"],
  [136108, "Hauméa", 798, 3.9154, "#cacbd2"],
  [136472, "Makémaké", 715, 22.8266, "#d59e82"],
  [50000, "Quaoar", 555, 17.68, "#b89688"],
  [90377, "Sedna", 497.5, 10.273, "#b96954"],
].map(([number, name, r, hours, color]) => ({
  id: number === 999 ? 999 : 2000000 + number,
  number, name, r, color, rot: hours / 24, parent: 10, tno: true,
  kind: number < 100000 && number !== 999 ? "tno" : "dwarf",
  stepDays: number === 999 ? .5 : 8,
}));
