import {DataTexture,Vector3} from "../vendor/three.module.js";
import {photoTile,grid,parseTile,columns} from "./photo-grid.js";
import {region,side} from "./ctx-grid.js";

const {west,north,degrees,count,gutter,pixels}=region;
const span=count*degrees;
const width=192, rows=96;
export const overview="overview";

export const photoGLSL=/* glsl */ `
uniform highp sampler2DArray ctxImages;
uniform highp sampler2D photoPages;
uniform vec2 ctxBlend;
uniform float photoRows;
vec2 pageAt(float x,float y,float cols,float offset){
  return texelFetch(photoPages,ivec2(mod(x,cols),y+offset),0).rg*vec2(255.,1.);
}
// Every entry holds an array layer, its opacity, and the column count.
// Sample the coarser layer across a missing neighbour, including at ±180°.
vec2 photoSample(vec2 uv,float rows,float offset,float regional,vec2 dx,vec2 dy){
  float y=min(rows-.00001,uv.y*rows);
  float cols=round(texelFetch(photoPages,ivec2(0,int(y+offset)),0).b*255.);
  vec2 q=vec2(uv.x*cols,y),id=floor(q),p=fract(q);
  vec2 page=pageAt(id.x,id.y,cols,offset);
  if(page.y<=0.) return vec2(0.);
  vec2 steps=sign(p-.5);
  vec2 edge=smoothstep(vec2(0.),vec2(.065),min(p,1.-p));
  float a=pageAt(id.x+steps.x,id.y,cols,offset).y;
  float ny=clamp(id.y+steps.y,0.,rows-1.);
  float nc=round(texelFetch(photoPages,ivec2(0,int(ny+offset)),0).b*255.);
  float b=pageAt(floor(uv.x*nc),ny,nc,offset).y;
  float fade=min(page.y,min(mix(a,1.,edge.x),mix(b,1.,edge.y)));
  float s=regional==1. && rows==1. ? 1. : ${pixels}./${side}.;
  vec2 scale=vec2(cols,rows)*s;
  float value=textureGrad(ctxImages,vec3((p-.5)*s+.5,page.x),dx*scale,dy*scale).r;
  return vec2(value-128./255.,fade);
}
vec3 ctxAlbedo(vec3 base,vec2 st) {
  if(ctxBlend.x<=0.) return base;
  vec2 uv=vec2(fract(st.x),clamp(1.-st.y,0.,1.));
  vec2 dx=dFdx(uv),dy=dFdy(uv);
  dx.x-=round(dx.x);
  dy.x-=round(dy.x);
  vec2 low=photoSample(uv,photoRows*.25,96.,0.,dx,dy);
  vec2 high=photoSample(uv,photoRows,0.,0.,dx,dy);
  float signal=mix(low.x*low.y,high.x,ctxBlend.y*high.y);
  signal*=smoothstep(0.,.002,min(uv.y,1.-uv.y));
  #if BODY == 301
    // At 180° the WAC mosaic switches illumination direction. Fade just the
    // photographic residual across the join, retaining albedo and LOLA relief.
    signal*=smoothstep(0.,.0004,min(uv.x,1.-uv.x));
  #endif
  vec2 q=(uv*vec2(360.,180.)-vec2(${west+180}.,${90-north}))/${span}.;
  vec2 border=min(q,1.-q);
  float mask=smoothstep(.02,.24,min(border.x,border.y)*${count}.);
  if(photoRows==96. && mask>0.){
    vec2 k=vec2(360.,180.)/${span}.;
    vec2 preview=photoSample(q,1.,126.,1.,dx*k,dy*k);
    vec2 detail=photoSample(q,${count}.,120.,1.,dx*k,dy*k);
    float local=mix(preview.x*preview.y,detail.x,ctxBlend.y*detail.y);
    signal=mix(signal,local,mask);
  }
  return base*exp2(signal*2.7*ctxBlend.x);
}
`;

export function photoUniforms(){
  return {ctxImages:{value:null},ctxBlend:{value:new Float32Array(2)},
    photoPages:{value:null},photoRows:{value:0}};
}

export class PhotoPages {
  constructor(body) {
    this.data=new Uint8Array(width*127*4);
    this.texture=new DataTexture(this.data,width,127);
    this.texture.needsUpdate=true;
    for(const level of [0,1]){
      const {height}=grid(body,level);
      for(let y=0;y<height;y++) this.data[4*width*(y+(level?0:rows))+2]=columns(height,y);
    }
    for(let i=0;i<count;i++) this.data[4*width*(120+i)+2]=count;
    this.data[4*width*126+2]=1;
  }
  set(key,layer,fade){
    const t=parseTile(key);
    const i=4*(t ? t.x+width*(t.y+(t.level?0:rows)) :
      key===overview ? width*126 : key%count+width*(120+Math.floor(key/count)));
    const alpha=Math.round(fade*255);
    if(this.data[i]===layer && this.data[i+1]===alpha) return;
    this.data[i]=layer;
    this.data[i+1]=alpha;
    this.texture.needsUpdate=true;
  }
}

// Rays in the unflattened body frame follow the actual, possibly tilted
// camera. Sample just beyond the viewport for a one-tile prefetch margin.
export function visiblePhotos(model,camera,pose,altitude,limit,world){
  if(!world && model.profile.id!==499) return new Set();
  const inv=pose.clone();
  const eye=new Vector3().setFromMatrixPosition(inv);
  inv.multiply(camera.projectionMatrixInverse);
  const polar=model.uniforms.polar.value,dir=new Vector3(),p=new Vector3();
  eye.y/=polar;
  const body=model.profile.id;
  const hits=new Map();
  function add(key,score){
    hits.set(key,Math.min(hits.get(key)??Infinity,score));
  }
  for(let i=-7;i<=7;i++) for(let j=-7;j<=7;j++){
    dir.set(i/6,j/6,0).applyMatrix4(inv);
    dir.y/=polar;
    dir.sub(eye).normalize();
    const d=-dir.dot(eye),disc=d*d+1-eye.lengthSq();
    if(d<=0 || disc<0) continue;
    p.copy(eye).addScaledVector(dir,d-Math.sqrt(disc));
    const u=.5+Math.atan2(-p.z,p.x)/(2*Math.PI),v=.5-Math.asin(Math.max(-1,Math.min(1,p.y)))/Math.PI;
    const score=i*i+j*j;
    if(body===499){
      const x=(u*360-180-west)/degrees,y=(north-90+v*180)/degrees;
      if(x>=0 && y>=0 && x<count && y<count){
        add(overview,score-2);
        if(altitude<850) add(Math.floor(x)+count*Math.floor(y),score);
        if(Math.min(x,y,count-x,count-y)>.24) continue;
      }
    }
    if(world){
      add(photoTile(body,0,u,v),score-1);
      if(altitude<850) add(photoTile(body,1,u,v),score);
    }
  }
  return new Set([...hits].sort((a,b)=>a[1]-b[1]).slice(0,limit).map(([k])=>k));
}
