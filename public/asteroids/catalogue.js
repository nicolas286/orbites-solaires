// Number, French label, volume-equivalent diameter (km), sidereal period
// (hours), illustrative surface tint. Internal keys are separate from NAIF IDs.
export const asteroids = [
  [1, "Cérès", 939.4, 9.07417, "#b0a9a0"],
  [4, "Vesta", 523.2, 5.342128, "#cab8a5"],
  [2, "Pallas", 511, 7.813221, "#8c929c"],
  [10, "Hygie", 433, 13.828, "#8a8886"],
  [704, "Interamnia", 332, 8.727, "#938b84"],
  [52, "Europe (52)", 319, 5.6304, "#969493"],
  [511, "Davida", 298, 5.1297, "#928782"],
  [87, "Sylvia", 274, 5.184, "#867c74"],
  [15, "Eunomie", 270, 6.083, "#c8ac92"],
  [31, "Euphrosyne", 268, 5.53, "#878582"],
  [3, "Junon", 254, 7.21, "#b5a290"],
  [324, "Bamberga", 227, 29.43, "#8b8076"],
  [16, "Psyché", 223, 4.196, "#bab9b4"],
  [24, "Thémis", 208, 8.374, "#96979a"],
  [7, "Iris", 199, 7.139, "#d5b59c"],
  [6, "Hébé", 195, 7.2745, "#ceb59a"],
  [130, "Électre", 199, 5.225, "#867f79"],
  [22, "Calliope", 150, 4.1483, "#aca8a2"],
  [216, "Cléopâtre", 118, 5.385, "#bdb5ab"],
  [21, "Lutèce", 98, 8.1655, "#ab9f92"],
].map(([number, name, diameter, hours, color]) => ({
  id: 2000000 + number, number, name, color, r: diameter / 2, rot: hours / 24,
  kind: number === 1 ? "dwarf" : "asteroid", asteroid: true, moon: false, parent: 10,
  xyz: [0, 0, 0], rel: [0, 0, 0],
}));
