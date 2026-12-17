// Equirectangular, east positive from -180°, rows southward from +90°.
// The server and shaders use the same normalized boundaries at both LODs.
export const photoBodies = {499:192,301:96};
// Changing a preview must not evict the entire HD dataset.
export const photoVersion=(body,level)=>body===499?(level===0?"v4":"v3"):"v2";
export const photoRoot=(body,level)=>"/terrain/photos/"+photoVersion(body,level)+"/";

export function grid(body,level) {
  const width=photoBodies[body]/(level ? 1 : 4);
  return {width,height:width/2};
}

// Group longitudes as meridians converge. The final row spans the pole.
export function columns(height,y) {
  const d=Math.min(y,height-1-y);
  if(d===0) return 1;
  const scale=Math.sin(Math.PI*(d+.5)/height);
  const factor=scale<.09 ? 12 : scale<.19 ? 6 : scale<.36 ? 3 : scale<.6 ? 2 : 1;
  return height*2/factor;
}

export function photoTile(body,level,u,v) {
  const {height}=grid(body,level);
  const y=Math.min(height-1,Math.floor(Math.max(0,v)*height));
  const x=Math.floor((u-Math.floor(u))*columns(height,y));
  return body+"/"+level+"/"+x+"-"+y;
}

export function parseTile(key) {
  const parts=/^(\d{3})\/([01])\/(0|[1-9]\d{0,2})-(0|[1-9]\d{0,2})$/.exec(key);
  if(!parts) return null;
  const [,body,level,x,y]=parts.map(Number);
  if(!photoBodies[body]) return null;
  const {height}=grid(body,level);
  const width=columns(height,y);
  if(y>=height || x>=width) return null;
  return {body,level,x,y,width,height};
}

let metadata;
export function terrainCapabilities(){
  return metadata??=fetch(new URL("./photos.json",import.meta.url))
    .then(r=>r.json()).catch(()=>({enabled:false,relief:false}));
}
