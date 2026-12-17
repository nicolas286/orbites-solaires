// Pixel edges in the original USGS geographic raster. Use its affine
// transform (the eastern edge is fractionally short of 180°).
export const pixel=.003374120830641;
export const width=106694, height=53347, block=512;
export const extent=3*block;
export const reliefRoot="/terrain/elevation/v1/";
const last=Math.ceil(height/block)-1;

function rowInfo(y){
  const pole=y===0 || y===last;
  const center=pole ? (y===0?0:height) : Math.min(height-extent/2,(y+.5)*block);
  const cos=Math.sin(Math.PI*center/height);
  const stride=pole ? width/extent : Math.min(20,Math.round(1/cos));
  return {pole,center,stride};
}

export function reliefWindow(x,y){
  if(!Number.isInteger(y) || y<0 || y>last) return null;
  const {pole,center,stride}=rowInfo(y);
  if(!Number.isInteger(x) || x<0 || x>=(pole ? 1 : Math.ceil(width/(block*stride)))) return null;
  const left=pole ? 0 : (x-1)*block*stride;
  const top=center-extent/2;
  const span=extent*pixel;
  return {name:x+"-"+y,left,top,stride,pole,west:left*pixel-180,north:90-top*pixel,
    span,stretch:pole ? 360/span : stride};
}

export function windowAt(lon,lat){
  const row=(90-lat)/pixel;
  const y=row>=height-block ? last : Math.floor(row/block);
  const {pole,stride}=rowInfo(y);
  const x=pole ? 0 : Math.floor(((lon+180)%360)/(pixel*block*stride));
  return reliefWindow(x,y);
}
