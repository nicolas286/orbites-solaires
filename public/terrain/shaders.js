import { elevationMap } from "../system/terrain.js";
import { aerial, surfaceLight } from "../system/atmosphere.js";
import { shadowGLSL } from "../system/eclipses.js";
import { noise, marsDust } from "../system/noise.js";

export const terrainLight = /* glsl */ `
#define BODY 499
uniform sampler2D albedo;
uniform vec3 sunlight, haze;
uniform mat3 normalMatrix;
uniform float gain, time;
uniform bool storms;
uniform bool atmosphere, fillLight, scientific, compressedMap;
varying vec3 viewPoint;
` + aerial + surfaceLight + shadowGLSL + noise + marsDust + /* glsl */ `
vec3 atlas(vec2 uv) {
  if(compressedMap) uv.y=1.-uv.y;
  return textureLod(albedo,uv,0.).rgb;
}
vec3 illuminate(vec3 base, vec3 p, vec3 slope, float shade) {
  vec3 v=normalize(-viewPoint);
  vec3 n=normalize(normalMatrix*(p/vec3(1.,polar,1.)));
  vec3 N=normalize(normalMatrix*(slope/vec3(1.,polar,1.)));
  float day=dot(n,sunlight);
  float sun=eclipse(cameraPosition+viewPoint*mat3(viewMatrix));
  float path=smoothstep(0.,65000.,length(viewPoint)*radius);
  if(storms && !scientific && atmosphere) base=dustLayer(base,p,time,path);
  float spec=.016*pow(max(dot(N,normalize(v+sunlight)),0.),36.);
  vec3 c=surfaceLight(base,max(dot(N,sunlight),0.),shade,spec,smoothstep(-.037,.04,day)*sun);
  if(atmosphere){
    float mu=max(0.,dot(n,v));
    c=mix(c,throughAir(c,mu,day,v,sun),path);
  }
  return c;
}
`;

const shared = /* glsl */ `
uniform sampler2D samples;
uniform vec3 tile, radial, eastward, northward;
uniform float radius, polar;
varying vec2 sampleUV, globeUV;
varying float weight;
float heightAt(vec2 uv) {
  return dot(textureLod(samples,uv,0.).rg,vec2(256.,1.)*255.)*.25-8192.;
}
`;

export const globeMesh = /* glsl */ `
uniform float segments;
const vec2 periods = vec2(6.28318530718,3.14159265359);

vec3 globePoint(vec2 uv) {
  vec2 a=(uv-.5)*periods;
  return vec3(cos(a.x)*cos(a.y),sin(a.y),-sin(a.x)*cos(a.y))*(1.+dem(uv));
}

// The global mesh is much coarser than the MOLA texture. Interpolate the
// triangle actually drawn on Mars so the collar meets even the economy mesh.
vec3 globe(vec2 uv) {
  vec2 grid=vec2(segments,segments*.5);
  vec2 base=floor(uv*grid)/grid, q=fract(uv*grid);
  if(q.x+q.y>1.){
    base+=1./grid;
    q=1.-q;
    grid=-grid;
  }
  return (1.-q.x-q.y)*globePoint(base)+q.x*globePoint(base+vec2(1./grid.x,0.))
    +q.y*globePoint(base+vec2(0.,1./grid.y));
}

`;
export const vertexShader = elevationMap + shared + /* glsl */ `
varying vec3 viewPoint;
uniform vec2 center;
uniform float extent;
void main(){
  vec2 metres=tile.xy+position.xy*tile.z;
  globeUV=center+vec2(metres.x,-metres.y)/(radius*vec2(6.28318530718,3.14159265359));
  sampleUV=(position.xy*256.+1.5)/259.;
  weight=1.-smoothstep(extent*.68,extent*.96,max(abs(metres.x),abs(metres.y)));
  // Tangent frame at the centre, with second-order spherical curvature.
  // Keep the high precision anchor in the object's modelView matrix.
  float c=length(radial.xz), s=radial.y;
  float x=metres.x*(c+s*metres.y/radius);
  float y=-metres.y+.5*s*c*metres.x*metres.x/radius;
  float z=heightAt(sampleUV)-.5*(x*x+y*y)/radius;
  vec3 offset=(eastward*x+northward*y+radial*z)/radius;
  if(weight<1.) offset+=radial*(dem(globeUV)-heightAt(sampleUV)/radius+6./radius)*(1.-weight);
  offset-=radial*position.z*clamp(tile.z*.016,8.,540.)/radius;
  offset.y*=polar;
  vec4 view=modelViewMatrix*vec4(offset,1.);
  viewPoint=view.xyz;
  gl_Position=projectionMatrix*view;
}
`;

export const fragmentShader = shared + terrainLight + /* glsl */ `
void main(){
  vec2 stepUV=vec2(1./259.,0.);
  float dx=heightAt(sampleUV+stepUV.xy)-heightAt(sampleUV-stepUV.xy);
  float dy=heightAt(sampleUV+stepUV.yx)-heightAt(sampleUV-stepUV.yx);
  vec3 normalLocal=normalize(radial+(northward*dy-eastward*dx)*(128./tile.z)*weight);
  vec4 data=texture2D(samples,sampleUV);
  // The orthophoto is monochrome. Modulate luminance, preserving atlas chromaticity.
  vec3 base=atlas(globeUV);
  vec3 localColor=(scientific?vec3(.27):base)*pow(max(data.b/.61,.05),1.65);
  vec3 color=illuminate(mix(base,localColor,weight),radial,normalLocal,1.);
  gl_FragColor=vec4(color,1.);
  if(scientific && data.a<.99){
    float hatch=step(.73,fract((gl_FragCoord.x+gl_FragCoord.y)/10.));
    gl_FragColor.rgb=mix(color,vec3(.16,.33,.41),(.2+.3*hatch)*(1.-data.a));
  }
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
