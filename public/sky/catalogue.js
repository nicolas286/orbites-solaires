import { RAD, TAU, clamp } from "../vectors.js";
import { north } from "../earth/orientation.js";

const sin = north[1], cos = north[2];

// Equatorial ICRS coordinates -> ecliptic J2000, shared with the ephemerides.
export function direction(ra, dec) {
  const x = Math.cos(dec)*Math.cos(ra), y = Math.cos(dec)*Math.sin(ra), z = Math.sin(dec);
  return [x, cos*y+sin*z, cos*z-sin*y];
}

export function decode(buffer) {
  if (!buffer.byteLength || buffer.byteLength % 6) throw Error("Catalogue Hipparcos incomplet");
  const input = new DataView(buffer);
  const position = new Float32Array(buffer.byteLength/2);
  const color = new Float32Array(position.length);
  const power = new Float32Array(position.length/3);
  for (let i=0; i<power.length; i++) {
    const j = 6*i;
    const ra = input.getUint16(j,true)*TAU/65536;
    const dec = input.getInt16(j+2,true)*Math.PI/65534;
    position.set(direction(ra,dec),3*i);
    const magnitude = input.getUint8(j+4)/20-2;
    const bv = input.getUint8(j+5)/100-.5;
    // Compressed display range. Blue-white, warm white and orange, by B−V.
    const cool = clamp((.5-bv)/.8,0,1), warm = clamp((bv-.5)/1.35,0,1);
    color.set([1-.32*cool,1-.16*cool-.34*warm,1-.59*warm],3*i);
    power[i] = Math.pow(10,-.105*(magnitude-2));
  }
  return {position, color, power};
}

export const skyData = { stars: null, preview: null };

export function loadSky(invalidate) {
  const image = new Image();
  image.src = new URL("../assets/sky/milkyway-1024.webp", import.meta.url);
  image.decode().then(() => {
    skyData.preview = image;
    invalidate();
  }).catch(() => { /* Keep the resolved stars if the diffuse layer is unavailable. */ });

  fetch(new URL("../assets/sky/hipparcos.bin",import.meta.url))
    .then(r => {
      if (!r.ok) throw Error("Hipparcos indisponible");
      return r.arrayBuffer();
    }).then(data => {
      skyData.stars = decode(data);
      invalidate();
    }).catch(() => { /* The solar system remains usable without the catalogue. */ });
}

// A perspective sky at infinity behind the orthographic map. Only orientation
// and lens affect it. Neither panning nor changing the distance scale moves it.
export function skyFrame(view, width, height, blend=0) {
  const f = height/(2*Math.tan((20+10*blend)*RAD));
  return { ...view, width, height, f, x:width/2, y:height/2 };
}

// Read the final lens including off-axis framing and the near-surface pitch.
export function cameraFrame(camera,width,height) {
  const m = camera.matrixWorld.elements, p = camera.projectionMatrix.elements;
  return { width, height, f:height*p[5]/2, x:(1-p[8])*width/2, y:(1+p[9])*height/2,
    right:m.slice(0,3), up:m.slice(4,7), fwd:m.slice(8,11) };
}

export function projectStars(stars, frame, emit, limit=stars.power.length) {
  const {right:r,up:u,fwd:v,width,height,f,x,y} = frame;
  const p = stars.position;
  for (let i=0; i<limit; i++) {
    const a=p[3*i], b=p[3*i+1], c=p[3*i+2];
    const depth=-(v[0]*a+v[1]*b+v[2]*c);
    if (depth<=0) continue;
    const k=f/depth;
    const px=x+(r[0]*a+r[1]*b+r[2]*c)*k;
    if (px<0 || px>=width) continue;
    const py=y-(u[0]*a+u[1]*b+u[2]*c)*k;
    if (py>=0 && py<height) emit(i,px,py);
  }
}

// Diffuse raster is centred on RA 0, with increasing RA to the left.
export function panoramaIndex(a,b,c,width,height) {
  const ra = Math.atan2(cos*b-sin*c,a);
  const dec = Math.asin(clamp((sin*b+cos*c)/Math.hypot(a,b,c),-1,1));
  const x = Math.floor((.5-ra/TAU)*width)%width;
  const y = Math.min(height-1,Math.floor((.5-dec/Math.PI)*height));
  return 4*(y*width+x);
}
