// Equirectangular Mars, east-positive. Rows start at the northern edge.
export const region = Object.freeze({
  west:-73, north:-7.9, degrees:2, count:6, pixels:1152, gutter:12,
});
export const span=region.degrees*region.count;
export const side=region.pixels+2*region.gutter;
