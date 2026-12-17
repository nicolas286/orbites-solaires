import {stereoLight} from "../terrain/stereo.js";
import { terrain, slope } from "./terrain.js";
import { photoGLSL } from "../terrain/ctx.js";
import { noise, marsDust } from "./noise.js";
import { bands } from "./rings.js";
import { shadowGLSL } from "./eclipses.js";
import { aerial, limb, surfaceLight } from "./atmosphere.js";

export const common = /* glsl */ `
varying vec3 local, point, normalAt, east, world;
varying vec2 st;
uniform sampler2D albedo, veil;
#if BODY == 499
  uniform vec3 patchCenter;
#endif
uniform vec3 sunlight, localSun, tint, haze;
uniform float time, gain, polar;
uniform bool fillLight, atmosphere, storms, enhanced, compressedMap;
vec4 sampleMap(vec2 uv) {
  if(compressedMap) uv.y=1.-uv.y;
  return texture2D(albedo,uv);
}
vec3 eyeDir(){
  return isOrthographic?vec3(0.,0.,1.):normalize(mat3(viewMatrix)*(cameraPosition-world));
}
`;
const geology = /* glsl */ `
vec3 reconstruction(vec3 p,float dust,out float height){
  vec3 q=p+vec3(fbm(p*5.),fbm(p.yzx*6.),fbm(p.zxy*4.))*.038;
  float ridges=fbm(q*27.)+.4*fbm(p*94.);
  vec2 cell=cells(q*8.);
  float cracks=1.-smoothstep(.004,.038,cell.y-cell.x);
  float bowls=basin(cells(p*13.).x)+.53*basin(cells(p*44.).x);
  float value=.75+.41*dust+.42*ridges;
  #if defined(FISSURES) || defined(RIFT) || defined(CLIFFS) || defined(WISPS)
    value-=cracks*.32;
    value+=.13*bowls;
    #if defined(CLIFFS)
      value+=.24*sin(170.*q.x+42.*q.y)*smoothstep(.13,.5,dust);
    #endif
  #elif defined(COMET)
    value+=.42*bowls-.31*cracks+.4*fbm(q*110.);
  #elif defined(LAKES)
    value*=.6+.45*step(.23,abs(p.y)+dust);
    if(abs(p.y)>.82 && ridges<-.08) value*=.12;
  #elif defined(FROST)
    value+=.1*bowls;
    value=mix(value,1.3+.3*ridges,smoothstep(.35,.8,abs(q.y)+.4*dust));
  #elif defined(NITROGEN)
    value+=.26*abs(p.y)+.08*bowls-.17*cracks;
  #else
    value+=.53*bowls-.08*cracks;
  #endif
  height=value;
  return tint*clamp(value,.16,1.56);
}

vec3 geology(vec3 p,vec4 photo,inout float relief){
  float cover=photo.a;
  #ifdef UNKNOWN
    cover=0.;
  #endif
  #if BODY == 301
    if(scientific && abs(p.y)>.93969) return photo.rgb*vec3(.69,.86,1.);
  #endif
  if(scientific) {
    #ifdef COMET
      return tint;
    #endif
    #ifdef MEASURED_SHAPE
      return vec3(.24);
    #endif
    if(cover<.5) return vec3(.085,.12,.17)*(1.+.21*sin(160.*(p.x+p.y+p.z)));
    return photo.rgb;
  }
  vec3 c=photo.rgb;
  #if BODY == 199
    c*=vec3(1.09,1.,.94);
  #elif BODY == 299
    c*=vec3(1.55,.86,.37);
  #elif BODY == 606
    c*=vec3(1.,.80,.55);
  #elif BODY == 501
    c*=vec3(1.12,1.03,.86);
  #elif BODY == 502
    c*=vec3(1.11,1.,.81);
  #elif BODY == 503
    c*=vec3(1.1,1.01,.92);
  #elif BODY == 504
    c*=vec3(1.17,1.02,.92);
  #elif BODY == 607
    c*=vec3(.87,.64,.5);
  #elif BODY == 608
    c*=mix(vec3(.8,.55,.44),vec3(1.,.99,1.),smoothstep(.1,.4,c.r));
  #elif BODY > 600 && BODY < 800
    c*=vec3(.92,.98,1.08);
  #endif
  #if defined(MASKED) || defined(UNKNOWN)
    float mask=smoothstep(.53,.995,cover);
    if(mask<1.){
      float h;
      vec3 invented=reconstruction(p,fbm(p*4.),h);
      #if BODY == 2000000 || BODY == 2000324
        float pits=basin(cells(p*36.).x)+.46*basin(cells(p*95.).x);
        invented*=clamp(1.+.32*fbm(p*120.)+.42*pits,.32,1.58);
        h+=pits*.38;
      #elif BODY == 606
        vec3 iss=texture2D(veil,st).rgb;
        invented=vec3(1.,.80,.55)*(.04+.37*iss.g+.09*h);
      #elif BODY == 299
        invented=vec3(.29,.14,.065)*h;
      #elif BODY == 199
        invented=vec3(.085,.075,.067)*h;
      #elif BODY == 503 || BODY == 504
        invented=vec3(.115,.102,.086)*h;
      #endif
      relief=mix(h*.35,relief,mask);
      c=mix(invented,c,mask);
    }
  #endif
  #if defined(FISSURES) || defined(STRIPES) || defined(GROOVES) || defined(WISPS) || defined(CLIFFS) || defined(RIFT)
    vec3 warp=p+.017*fbm(p*24.);
    vec2 cell=cells(warp*6.);
    float streak=1.-smoothstep(.002,.021,cell.y-cell.x);
    #ifdef STRIPES
      streak=max(streak*.24,smoothstep(.8,.99,-p.y)*pow(abs(cos(warp.x*21.+warp.z*5.)),14.));
      c=mix(c,vec3(.026,.14,.23),streak*.67);
    #elif defined(GROOVES)
      streak=sin(warp.x*530.+warp.z*210.)*smoothstep(.12,.42,fbm(p*7.));
    #elif defined(WISPS)
      c+=streak*.12;
    #else
      c*=1.-streak*.28;
    #endif
    relief-=streak*.22;
  #elif defined(SPONGE) || defined(BASINS)
    float crater=basin(cells(p*18.).x);
    #ifdef SPONGE
      c*=1.+crater*.9;
      relief+=crater;
    #else
      relief+=crater*.22;
    #endif
  #elif defined(NITROGEN)
    c+=vec3(.04,.04,.05)*smoothstep(.6,.95,abs(p.y));
  #endif
  return c;
}
`;

const air = /* glsl */ `
vec2 advect(vec3 p,vec2 uv){
  float lat=p.y;
  float band=sin(lat*32.+.28*sin(lat*62.));
  float jet=.009*sin(time*.45+lat*26.)+.003*band*sin(time*.83);
  float swirl=fbm(p*vec3(12.,34.,12.)+vec3(sin(time*.25),0.,cos(time*.25)));
  vec2 offset=vec2(jet+.003*swirl,swirl*.005)*(1.-lat*lat);
  #if BODY == 599 || BODY == 899
    #if BODY == 599
      vec2 center=vec2(.366,.388);
    #else
      vec2 center=vec2(.55,.38);
    #endif
    vec2 q=(uv-center)*vec2(1.,.86);
    float r=length(q);
    float speed=.26*sin(time*.74)*exp(-r*r*980.);
    q=mat2(cos(speed),sin(speed),-sin(speed),cos(speed))*q;
    offset=mix(center+q/vec2(1.,.86)-uv,offset,smoothstep(.017,.046,r));
  #endif
  #if BODY == 699
    if(lat>.91) offset.y+=.004*cos(6.*atan(p.z,p.x))*smoothstep(.91,.97,lat);
  #endif
  return uv+offset;
}
vec3 gaseous(vec3 p,vec2 uv){
  vec2 adv=scientific?uv:advect(p,uv);
  vec3 c=sampleMap(adv).rgb;
  #if BODY == 899
    if(!enhanced) c=vec3(.24,.54,.67)*(.59+1.15*c.g+.23*c.b);
  #elif BODY == 799
    if(!enhanced) c=mix(c,vec3(.29,.64,.67),.36);
  #elif BODY == 599
    float eye=1.-smoothstep(.008,.028,length((adv-vec2(.366,.388))*vec2(1.,.85)));
    if(!scientific) c*=mix(vec3(1.),vec3(1.32,.68,.57),eye);
  #endif
  return c;
}
vec3 clouds(vec3 p,vec2 uv){
  #if BODY == 299
    float angle=6.2831853*time;
    uv.x+=time+.019*sin(7.*p.y+angle);
    vec3 a=texture2D(veil,uv).rgb;
    vec3 b=texture2D(veil,uv+vec2(.08+.012*sin(angle+p.y*6.),.008*sin(13.*p.y))).rgb;
    vec3 deck=mix(a,b,.36);
    #ifndef ECONOMY
      if(!scientific) deck*=1.+.26*(a.g-b.g)+.12*simplex(p*vec3(19.,48.,19.)+sin(angle));
    #endif
    return deck;
  #else
    float wind=sin(time*.12);
    float belt=fbm(p*vec3(2.,11.,2.)+wind);
    vec3 amber=mix(vec3(.94,.365,.078),vec3(.65,.29,.12),smoothstep(.48,.95,p.y));
    #ifndef ECONOMY
      if(!scientific) belt+=.38*simplex(p*vec3(9.,68.,9.)+belt+wind);
    #endif
    return amber*(.69+.07*p.y+.21*belt);
  #endif
}
`;

export const surface =
  terrain +
  common +
  shadowGLSL +
  bands +
  slope +
  geology +
  air +
  aerial +
  surfaceLight +
  marsDust +
  /* glsl */ `
#ifdef CTX
${photoGLSL}
#if BODY == 499
${stereoLight}
#endif
#endif
void main(){
  #if BODY == 499
    if(dot(normalize(local),patchCenter)>.9948) discard;
  #endif
  vec3 p=normalize(local), n=normalize(normalAt), v=eyeDir();
  vec3 e=normalize(east), t=cross(n,e);
  float mu=max(0.,dot(n,v)), day=dot(n,sunlight);
  float sun=eclipse(world);
  vec3 N=n;
  vec3 base;
  float terrainShade=1.;
  float shine=.016;
  #ifdef GIANT
    base=gaseous(p,st);
  #else
    #if BODY == 299 || BODY == 606
    // The opaque cloud deck completely hides the radar mosaic and its
    // procedural gap filling. Keep both paths behind a uniform branch.
    if(atmosphere) base=clouds(p,st);
    else {
    #endif
    #ifdef UNKNOWN
      vec4 raw=vec4(0.);
    #else
      vec4 raw=sampleMap(st);
    #endif
    float relief=raw.g;
    base=geology(p,raw,relief);
    #ifdef DEM
      vec2 metric=vec2(6.283185*max(.025,sin(st.y*3.141593)),3.141593);
      N=mappedNormal(n,e,t,st,metric);
      terrainShade=terrainLight(st,metric,vec2(dot(e,sunlight),dot(t,sunlight)),day);
    #else
      if(!scientific){
        vec3 dx=dFdx(world),dy=dFdy(world);
        vec3 gradient=(dFdx(relief)*normalize(dx)+dFdy(relief)*normalize(dy));
        N=normalize(n-mat3(viewMatrix)*gradient*1.05);
      }
    #endif
    #if BODY == 502 || BODY == 602 || BODY == 801
      shine=.12*clamp(.65+relief,0.,1.);
    #endif
    #if BODY == 299 || BODY == 606
    }
    #endif
    #ifdef CTX
      base=ctxAlbedo(base,st);
      #if BODY == 499
        lightSurvey(hrscMap,hrscArea,hrscStretch,st,n,e,t,sunlight,N,terrainShade);
      #endif
    #endif
    #if BODY == 499
      if(storms && !scientific && atmosphere){
        base=dustLayer(base,p,time,1.);
      }
    #endif
  #endif
  #ifdef RINGS
    sun*=ringShadow(point*vec3(1.,polar,1.),localSun);
  #endif
  float lit=max(dot(N,sunlight),0.);
  float spec=shine*pow(max(dot(N,normalize(v+sunlight)),0.),36.);
  float edge=smoothstep(-.037,.04,day);
  #ifdef GIANT
    lit=pow(lit,.72);
    edge=smoothstep(-.105,.07,day);
  #endif
  vec3 color=surfaceLight(base,lit,terrainShade,spec,edge*sun);
  #ifdef AIR
    if(atmosphere) color=throughAir(color,mu,day,v,sun);
  #endif
  gl_FragColor=vec4(color,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export const halo = common + shadowGLSL + aerial + limb + /* glsl */ `
void main(){
  gl_FragColor=limbLight(eyeDir());
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export const shell =
  noise +
  common +
  shadowGLSL +
  "uniform bool scientific;\n" +
  air +
  /* glsl */ `
void main(){
  vec3 n=normalize(normalAt),v=eyeDir(),p=normalize(local);
  float d=dot(n,sunlight),mu=max(0.,dot(n,v));
  float light=(.11+max(0.,d))*smoothstep(-.18,.16,d)*eclipse(world);
  vec2 uv=st+vec2(.006*sin(time*.59+9.*p.y),.002);
  #ifdef GIANT
    vec3 c=gaseous(p,uv);
    float alpha=.18+.11*sin(p.y*49.);
    #ifndef ECONOMY
      float wisps=simplex(p*vec3(45.,156.,45.)+sin(time*.14));
      c*=1.+.48*wisps;
      alpha+=.12*wisps;
    #endif
  #else
    vec3 c=clouds(p,uv);
    float alpha=.32+.16*sin(p.y*10.+time*.17);
  #endif
  c*=light+(fillLight?.23:.004);
  // Fade the upper cloud texture into the haze before the solid limb.
  // Its tangent is at mu = sqrt(1 - 1 / radius²), highest on Titan.
  gl_FragColor=vec4(c,clamp(alpha,0.,1.)*smoothstep(.15,.32,mu));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
