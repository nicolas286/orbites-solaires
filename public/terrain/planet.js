import {heightGLSL,stereoLight,StereoRelief} from "./stereo.js";
import {
  BufferAttribute, BufferGeometry, DataTexture, LinearFilter, LinearMipmapLinearFilter,
  Mesh, RedFormat, RepeatWrapping, ShaderMaterial, Vector4,
} from "../vendor/three.module.js";
import { elevationMap, slope } from "../system/terrain.js";
import { globeMesh, terrainLight } from "./shaders.js";
import { Mola } from "./mola.js";
import { mars } from "./flight.js";
import { photoGLSL } from "./ctx.js";

const common = /* glsl */ `
uniform vec3 radial;
uniform float polar, radius, detailGain, terrainBlend;
uniform sampler2D grains;
uniform vec4 survey;
varying vec3 direction, terrainNormal;
varying vec2 coord;
varying float distanceM, localCover;

// Fixed in the body frame. Three projections remove UV seams at the poles.
float relief(vec3 p,float period,float lod) {
  vec3 w=p*p;
  w*=w;
  w/=dot(w,vec3(1.));
  vec3 uv=p*(radius/period);
  return dot(w,vec3(textureLod(grains,uv.yz,lod).r,textureLod(grains,uv.zx,lod).r,
                    textureLod(grains,uv.xy,lod).r))-.5;
}
`;

const vertexShader = common + heightGLSL + elevationMap + globeMesh + /* glsl */ `
varying vec3 viewPoint;
attribute vec3 surfaceDir;
attribute float altitude;
void main(){
  direction=surfaceDir;
  coord=uv;
  distanceM=length(position)*radius;
  float weight=terrainBlend*(1.-smoothstep(240000.,340000.,distanceM));
  vec2 zone=abs(uv-survey.xy)*vec2(2.,1.)*radius*3.14159265;
  localCover=survey.z*(1.-smoothstep(10000.,15500.,max(zone.x,zone.y)));
  float h=mix(altitude,dem(uv)*radius,survey.z*smoothstep(10500.,15000.,max(zone.x,zone.y))*
      (1.-smoothstep(17700.,31000.,max(zone.x,zone.y))));
  h=measured(uv,h,hrscMap,hrscArea,hrscStretch);
  h=measured(uv,h,stereoMap,stereoArea,1.);
  vec3 offset=position+direction*h/radius;
  if(weight<1.) offset=mix(globe(uv)-radial+direction*8./radius,offset,weight);
  offset.y*=polar;
  vec4 eye=modelViewMatrix*vec4(offset,1.);
  viewPoint=eye.xyz;
  terrainNormal=normal;
  gl_Position=projectionMatrix*eye;
}
`;

const fragmentShader = common + elevationMap + slope + terrainLight + stereoLight + photoGLSL + /* glsl */ `
uniform vec3 localSun;
void main(){
  if(distanceM>390000.) discard;
  vec3 p=normalize(direction);
  vec2 st=coord;
  if(abs(p.y)>.988 || abs(p.z)<.025 && p.x<0.)
    st=vec2(.5+atan(-p.z,p.x)/6.28318530718,.5+asin(clamp(p.y,-1.,1.))/3.14159265);
  if(survey.z>.5 && all(lessThan(abs(st-survey.xy),vec2(.5,1.)*survey.w))) discard;
  vec3 base=ctxAlbedo(atlas(st),st);
  float rangeM=length(viewPoint)*radius;
  float strength=detailGain*(1.-smoothstep(6000.,35000.,rangeM))*(1.-localCover);
  if(strength>0.){
    float lod=max(0.,log2(rangeM/460.));
    float grit=relief(p,473.,lod)+relief(p.zxy,193.,lod+1.3);
    base*=1.+clamp(grit*.22,-.065,.065)*strength;
  }
  // Fade from the same DEM derivatives as the globe to the finer measured slopes.
  float blend=terrainBlend*(1.-smoothstep(240000.,340000.,distanceM));
  vec3 n=normalize(terrainNormal);
  float shade=1.;
  if(blend<1.){
    vec3 e=normalize(vec3(p.z,0.,-p.x)+vec3(0.,0.,1e-8)), t=cross(p,e);
    vec2 metric=vec2(6.283185*max(.025,sin(st.y*3.141593)),3.141593);
    n=mix(mappedNormal(p,e,t,st,metric),n,blend);
    shade=mix(terrainLight(st,metric,vec2(dot(e,localSun),dot(t,localSun)),dot(p,localSun)),1.,blend);
  }
  vec3 eastDir=normalize(vec3(p.z,0.,-p.x)+vec3(0.,0.,1e-8));
  vec3 northDir=cross(p,eastDir);
  lightSurvey(hrscMap,hrscArea,hrscStretch,st,p,eastDir,northDir,localSun,n,shade);
  lightSurvey(stereoMap,stereoArea,1.,st,p,eastDir,northDir,localSun,n,shade);
  vec3 color=illuminate(base,p,n,shade);
  gl_FragColor=vec4(color,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

// One continuous non-uniform grid, dense below the camera and progressively
// coarser towards the horizon. CPU sampling keeps collision and relief aligned.
export class PlanetSurface {
  constructor(model,invalidate) {
    this.stereo = new StereoRelief(model,invalidate);
    this.data = new Mola(invalidate);
    this.model = model;
    const n = this.n = model.economy ? 128 : 256;
    const geometry = new BufferGeometry();
    for (const [name,size] of Object.entries({position:3,surfaceDir:3,normal:3,altitude:1,uv:2}))
      geometry.setAttribute(name,new BufferAttribute(new Float32Array((n+1)**2*size),size));
    const indices = [];
    for(let i=0;i<n;i++) for(let j=0;j<n;j++){
      const k=i*(n+1)+j;
      indices.push(k,k+n+1,k+1,k+1,k+n+1,k+n+2);
    }
    geometry.setIndex(indices);
    const survey = new Vector4(.5+mars.east/(2*Math.PI*mars.radius),.5+mars.north/(Math.PI*mars.radius),
      0,mars.size*.49/(Math.PI*mars.radius));
    const uniforms = this.uniforms = {
      ...model.uniforms, radial:model.uniforms.patchCenter, radius:{value:mars.radius},
      segments:{value:0}, survey:{value:survey}, detailGain:{value:0}, grains:{value:null},
      terrainBlend:{value:0},
    };
    this.mesh = new Mesh(geometry,new ShaderMaterial({vertexShader,fragmentShader,uniforms}));
    this.mesh.frustumCulled = false;
  }

  update(flight,local) {
    const {mesh,model,data,uniforms} = this;
    const science = model.uniforms.scientific.value;
    data.update(flight,science);
    if (!uniforms.grains.value && data.maps.has("detail")) {
      const t = new DataTexture(data.maps.get("detail"),1024,1024,RedFormat);
      t.generateMipmaps=true;
      t.minFilter=LinearMipmapLinearFilter;
      t.magFilter=LinearFilter;
      t.wrapS=t.wrapT=RepeatWrapping;
      t.needsUpdate=true;
      uniforms.grains.value=t;
    }
    const ready = data.maps.has(data.primary) || data.maps.has("overview");
    mesh.visible = ready;
    if (!ready) {
      uniforms.radial.value.set(0,0,0);
      return null;
    }
    uniforms.radial.value.fromArray(flight.fwd);
    const amount = Math.max(0,Math.min(1,(400000-flight.altitude)/180000));
    uniforms.terrainBlend.value=amount*amount*(3-2*amount);
    mesh.position.copy(uniforms.radial.value);
    mesh.position.y*=uniforms.polar.value;
    uniforms.segments.value=segmentsOf(model);
    uniforms.survey.value.z=local ? 1 : 0;
    uniforms.detailGain.value=(!science && uniforms.grains.value) ? 1 : 0;
    const key=[...flight.fwd,data.version].join();
    if (this.key!==key) {
      this.key=key;
      this.rebuild(flight);
    }
    return this.height(flight.lon,flight.lat);
  }

  height(lon,lat) {
    return this.stereo.height(lon,lat,this.data.height(lon,lat));
  }

  rebuild(flight) {
    const {n,mesh,data} = this;
    const {position,surfaceDir,altitude,uv,normal} = mesh.geometry.attributes;
    const {fwd,lon,lat} = flight;
    const east = [-Math.sin(lon),0,-Math.cos(lon)];
    const south = [Math.cos(lon)*Math.sin(lat),-Math.cos(lat),-Math.sin(lon)*Math.sin(lat)];
    const axis = Array.from({length:n+1},(_,i)=>{
      const a=i*2/n-1;
      return (92000*a+308000*a**9)/mars.radius;
    });
    let k=0;
    for (const y of axis) for (const x of axis) {
      const s=1/Math.sqrt(1+x*x+y*y);
      const a=(fwd[0]+x*east[0]+y*south[0])*s;
      const b=(fwd[1]+x*east[1]+y*south[1])*s;
      const c=(fwd[2]+x*east[2]+y*south[2])*s;
      const lng=Math.atan2(-c,a), phi=Math.asin(Math.min(1,Math.max(-1,b)));
      const h=data.height(lng,phi);
      position.setXYZ(k,a-fwd[0],b-fwd[1],c-fwd[2]);
      surfaceDir.setXYZ(k,a,b,c);
      uv.setXY(k,.5+lng/(2*Math.PI),.5+phi/Math.PI);
      altitude.setX(k++,h);
    }
    // Measure both slopes independently. Area-weighted triangle normals
    // amplify tiny height differences along the narrow central grid strips.
    const h=altitude.array;
    for(let i=0;i<=n;i++) for(let j=0;j<=n;j++) {
      const p=i*(n+1)+j;
      const l=Math.max(0,j-1), r=Math.min(n,j+1);
      const u=Math.max(0,i-1), d=Math.min(n,i+1);
      const dx=(h[p+r-j]-h[p+l-j])/((axis[r]-axis[l])*mars.radius);
      const dy=(h[d*(n+1)+j]-h[u*(n+1)+j])/((axis[d]-axis[u])*mars.radius);
      for(let q=0;q<3;q++)
        normal.array[3*p+q]=surfaceDir.array[3*p+q]-east[q]*dx-south[q]*dy;
    }
    for (const attr of [position,surfaceDir,altitude,uv,normal]) attr.needsUpdate=true;
  }

  dispose(compilation) {
    this.model.uniforms.patchCenter.value.set(0,0,0);
    this.stereo.dispose();
    this.data.dispose();
    this.mesh.removeFromParent();
    compilation.then(()=>{
      this.mesh.geometry.dispose();
      this.mesh.material.dispose();
    });
    this.uniforms.grains.value?.dispose();
  }
}

export function segmentsOf(model) {
  return Math.round((Math.sqrt(8*model.geometry.attributes.position.count+1)-3)/2);
}
