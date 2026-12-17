import { noise } from "./noise.js";

export const elevationMap = /* glsl */ `
uniform sampler2D heightMap;
uniform vec2 texel, elevation;
float dem(vec2 st) {
  vec2 rg=textureLod(heightMap,st,0.).rg;
  return mix(elevation.x,elevation.y,dot(rg,vec2(4080.,15.)/4095.));
}
`;

export const terrain = noise + elevationMap + /* glsl */ `
uniform bool scientific;
uniform float rough;
float altitude(vec3 n,vec2 st) {
  #ifdef DEM
    return dem(st);
  #elif defined(COMET)
    if(scientific) return 0.;
    float ridge=1.8*fbm(n*2.7)+.42*simplex(n*11.);
    #if BODY == 90000030
      ridge-=1.85*exp(-20.*(n.x+.19)*(n.x+.19))*(1.+.7*n.y);
    #endif
    return clamp(rough*ridge,-.19,.065);
  #elif BODY == 607 || BODY == 802 || defined(SMALL_MOON)
    if(scientific) return 0.;
    return rough*(fbm(n*4.)+basin(cells(n*7.).x));
  #elif BODY == 608
    return scientific?0.:rough*exp(-abs(n.y)*100.)*(.6+.35*simplex(n*7.));
  #elif BODY == 601
    float h=length(n-normalize(vec3(-.371,.024,.928)));
    return scientific?0.:.075*basin(h);
  #else
    return 0.;
  #endif
}
`;

export const vertex =
  terrain +
  /* glsl */ `
varying vec3 local, point, normalAt, east, world;
varying vec2 st;
void main(){
  local=normalize(position);
  st=uv;
  #if BODY == 999
    // PIA11707 is centred on the encounter hemisphere (180° east).
    st.x+=.5;
  #endif
  #ifdef OUTER
    point=local;
  #else
    point=local*(1.+altitude(local,uv));
  #ifdef MEASURED_SHAPE
    point=position;
  #endif
  #endif
  world=(modelMatrix*vec4(point,1.)).xyz;
  normalAt=normalMatrix*normal;
  #ifdef COMET
    // Sample the displaced surface at the vertex so the lighting stays
    // smooth across triangle edges, even when the nucleus fills the screen.
    if(!scientific){
      vec3 dir=abs(local.y)<.95?vec3(0.,1.,0.):vec3(1.,0.,0.);
      vec3 e=normalize(cross(dir,local)), t=cross(local,e);
      vec3 u=normalize(local+e*.018), v=normalize(local+t*.018);
      vec3 du=u*(1.+altitude(u,uv))-point;
      vec3 dv=v*(1.+altitude(v,uv))-point;
      normalAt=normalMatrix*normalize(cross(du,dv));
    }
  #endif
  east=normalMatrix*vec3(local.z,0.,-local.x);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(point,1.);
}`;

// Tangent-space slopes and bounded height-field ray march on the illuminated
// side. Curvature lowers the horizon along the tangent ray.
export const slope = /* glsl */ `
vec3 mappedNormal(vec3 n,vec3 e,vec3 t,vec2 uv,vec2 metric){
  float x=dem(uv+vec2(texel.x,0.))-dem(uv-vec2(texel.x,0.));
  float y=dem(uv+vec2(0.,texel.y))-dem(uv-vec2(0.,texel.y));
  vec2 grad=clamp(vec2(x,y)/max(2.*texel*metric,vec2(.00001)),vec2(-1.),vec2(1.));
  return normalize(n-e*grad.x-t*grad.y);
}
float terrainLight(vec2 uv,vec2 metric,vec2 tangent,float day){
  float lit=1.;
  #if !defined(ECONOMY)
  if(day<.36 && day>-.1) {
    float base=dem(uv);
    for(int i=1;i<=9;i++){
      float stepSize=float(i)*float(i+2)*texel.y*.55;
      float delta=dem(uv+stepSize*tangent/metric)-base-day*stepSize-.5*stepSize*stepSize;
      lit=min(lit,1.-smoothstep(.00002,.00014,delta));
    }
  }
  #endif
  return lit;
}
`;
