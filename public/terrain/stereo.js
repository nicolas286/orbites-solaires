import {DataTexture,LinearFilter,RepeatWrapping,Vector3,Vector4} from "../vendor/three.module.js";
import {windowAt,extent,reliefRoot} from "./hrsc/grid.js";
import {terrainCapabilities} from "./photo-grid.js";
import {hrsc} from "./hrsc/sites.js";
import {mars} from "./flight.js";
import {RAD} from "../vectors.js";

const meters=mars.radius*RAD;
const melas={name:"melas-orbit",west:(mars.east-16384)/meters,north:(mars.north+16384)/meters,span:32768/meters};
const ramp=t=>Math.max(0,Math.min(1,t));
function smooth(t){const x=ramp(t);return x*x*(3-2*x);}

export function stereoUniforms(){
  return {
    hrscStretch:{value:1},hrscMap:{value:null},hrscArea:{value:new Vector4(0,0,1,0)},
    stereoMap:{value:null},stereoArea:{value:new Vector4(0,0,1,0)},
  };
}

export const heightGLSL=/* glsl */ `
uniform vec4 hrscArea,stereoArea;
uniform float hrscStretch;
uniform sampler2D hrscMap,stereoMap;
vec2 surveyUV(vec2 st,vec4 area,float stretch){
  vec2 delta=(st-.5)*vec2(360.,-180.)-area.xy;
  return vec2(mod(delta.x,360.)/stretch,delta.y)/area.z;
}
float surveyWeight(vec2 q,vec4 area,float stretch){
  vec2 edge=min(q,1.-q);
  if(area.z*stretch>359.) edge.x=1.;
  return area.w*smoothstep(0.,.09,min(edge.x,edge.y));
}
float measured(vec2 st,float h,sampler2D heights,vec4 area,float stretch){
  if(area.w<=0.) return h;
  vec2 q=surveyUV(st,area,stretch);
  float a=surveyWeight(q,area,stretch);
  if(a<=0.) return h;
  vec3 v=textureLod(heights,q,0.).rgb;
  if(v.b<.999) return h;
  return mix(h,dot(v.rg,vec2(256.,1.)*255.)-32768.,a*v.b);
}
`;

export const stereoLight=heightGLSL+/* glsl */ `
float zAt(sampler2D h,vec2 uv){
  vec3 v=textureLod(h,uv,0.).rgb;
  return v.b<.999 ? -32768. : dot(v.rg,vec2(256.,1.)*255.)-32768.;
}
void lightSurvey(sampler2D heights,vec4 area,float stretch,vec2 st,vec3 p,vec3 e,vec3 t,vec3 sun,
                 inout vec3 normal,inout float shade){
  if(area.w<=0.) return;
  vec2 q=surveyUV(st,area,stretch);
  float a=surveyWeight(q,area,stretch);
  if(a<=0.) return;
  float stepUV=1./float(textureSize(heights,0).x);
  vec2 d=vec2(stepUV,0.);
  vec4 z=vec4(zAt(heights,q-d),zAt(heights,q+d),zAt(heights,q-d.yx),zAt(heights,q+d.yx));
  float h=zAt(heights,q);
  if(h< -9000. || any(lessThan(z,vec4(-9000.)))) return;
  vec2 m=vec2(max(.01,stretch*sin(st.y*3.14159265)),1.)*(area.z*59274.7);
  vec2 slope=(z.yz-z.xw)/(2.*stepUV*m);
  normal=normalize(mix(normal,normalize(p-e*slope.x-t*slope.y),a));
  float day=dot(p,sun);
  if(day<.55 && day>-.06){
    vec2 ray=vec2(dot(e,sun),-dot(t,sun))/m;
    float lit=1.;
    for(int i=1;i<=8;i++){
      float r=float(i*i)*stepUV*m.y;
      vec2 uv=q+r*ray;
      if(any(lessThan(uv,vec2(0.))) || any(greaterThan(uv,vec2(1.)))) break;
      float delta=zAt(heights,uv)-h-day*r-.5*r*r/3396190.;
      lit=min(lit,1.-smoothstep(.005,.055,delta/r));
    }
    shade=mix(shade,min(shade,lit),a);
  }
}
`;

class ElevationLayer {
  constructor(map,area,invalidate,stretch={value:1}){
    this.stretch=stretch;
    this.map=map;
    this.area=area.value;
    this.invalidate=invalidate;
  }

  update(site,blend){
    if(!site){
      if(this.target || this.values) this.dispose();
      return;
    }
    if(this.target!==site.name){
      this.controller?.abort();
      clearTimeout(this.timer);
      this.target=site.name;
      if(this.site?.name!==site.name){
        this.controller=new AbortController();
        const signal=this.controller.signal;
        if(site.stride) this.timer=setTimeout(()=>this.load(site,signal),120);
        else this.load(site,signal);
      }
    }
    if(!this.values) return;
    const fade=smooth((performance.now()-this.start)/350);
    this.area.w=fade*blend;
    if(fade<1) this.invalidate();
  }

  async load(site,signal){
    const high=site===melas;
    const file=high?"./melas-orbit.bin":(site.stride ? reliefRoot : "./hrsc/")+site.name+".bin";
    try{
      const response=await fetch(new URL(file,import.meta.url),{signal});
      if(response.status!==200) throw Error(file);
      const stream=response.body.pipeThrough(new DecompressionStream("gzip"));
      const data=new Int16Array(await new Response(stream).arrayBuffer());
      if(signal.aborted) return;
      const n=high?512:site.stride?extent:1024;
      if(data.length!==n*n) throw Error(file);
      const rgba=new Uint8Array(n*n*4);
      for(let i=0;i<data.length;i++){
        if(i%n) data[i]+=data[i-1];
        const h=data[i]+32768;
        rgba[4*i]=h>>8;
        rgba[4*i+1]=h&255;
        rgba[4*i+2]=h ? 255 : 0;
      }
      const texture=new DataTexture(rgba,n,n);
      texture.minFilter=texture.magFilter=LinearFilter;
      texture.needsUpdate=true;
      if(site.pole) texture.wrapS=RepeatWrapping;
      const continuing=this.site?.stride && site.stride && this.area.w>0;
      this.map.value?.dispose();
      this.site=site;
      this.stretch.value=site.stretch||1;
      this.map.value=texture;
      this.area.set(site.west,-site.north,site.span,0);
      // Adjacent windows already share the same elevations. Keep the
      // previous fade across a pan instead of briefly flattening the mesh.
      if(!continuing) this.start=performance.now();
      this.values=data;
      this.invalidate();
    }catch{
      // A stale request must never clear the current map. During an outage
      // keep MOLA, and retry this survey if the camera is still there.
      if(!signal.aborted) this.timer=setTimeout(()=>{
        this.target=null;
        this.invalidate();
      },30000);
    }
  }

  height(lon,lat,h){
    const {x,y,z,w}=this.area;
    if(!w) return h;
    const u=((lon/RAD-x+360)%360)/(z*this.stretch.value),v=(-lat/RAD-y)/z;
    const a=w*smooth(Math.min(this.site.pole?1:Math.min(u,1-u),v,1-v)/.09);
    if(!a) return h;
    const data=this.values,n=Math.sqrt(data.length);
    const i=u*n-.5,j=v*n-.5;
    if(j<0 || j>=n-1 || (!this.site.pole && (i<0 || i>=n-1))) return h;
    const col=(Math.floor(i)+n)%n, next=col===n-1 ? 1-n : 1;
    const k=Math.floor(j)*n+col;
    if(Math.min(data[k],data[k+next],data[k+n],data[k+n+next])===-32768) return h;
    const row=p=>data[p]+(data[p+next]-data[p])*(i-Math.floor(i));
    return h+a*(row(k)+(row(k+n)-row(k))*(j%1)-h);
  }

  dispose(){
    clearTimeout(this.timer);
    this.target=null;
    this.controller?.abort();
    this.map.value?.dispose();
    this.map.value=this.values=this.site=null;
    this.area.w=0;
  }
}

export class StereoRelief {
  constructor(model,invalidate){
    const u=model.uniforms;
    this.regional=new ElevationLayer(u.hrscMap,u.hrscArea,invalidate,u.hrscStretch);
    this.invalidate=invalidate;
    this.local=new ElevationLayer(u.stereoMap,u.stereoArea,invalidate);
  }

  update(model,camera,altitude){
    const p=new Vector3().copy(camera.position).applyQuaternion(model.group.quaternion.clone().invert());
    p.y/=model.uniforms.polar.value;
    const lon=Math.atan2(-p.z,p.x)/RAD,lat=Math.asin(p.normalize().y)/RAD;
    const distance=s=>Math.max(Math.abs(lon-s.west-s.span/2),Math.abs(lat-s.north+s.span/2));
    const closest=hrsc.reduce((best,s)=>distance(s)<distance(best)?s:best);
    if(altitude<1500 && !this.checked){
      this.checked=true;
      terrainCapabilities().then(({relief})=>{this.global=relief;this.invalidate();});
    }
    let site=null;
    if(altitude<1500){
      if(distance(closest)<.95 || (!this.global && distance(closest)<2.8)) site=closest;
      else if(this.global) site=windowAt(lon,lat);
    }
    this.regional.update(site,smooth((1500-altitude)/850));
    if(this.regional.site && this.regional.site.name!==site?.name){
      const {x,y,z}=this.regional.area;
      if(((lon-x+360)%360)>z*this.regional.stretch.value || -lat<y || -lat>y+z)
        this.regional.area.w=0;
    }
    const candidate=altitude<390 && distance(melas)<1.9;
    // Keep the small stereo inset warm if the wheel reverses near its LOD.
    const retain=this.local.site && altitude<550 && distance(melas)<2.2;
    this.local.update(candidate || retain ? melas : null,smooth((390-altitude)/160));
  }

  height(lon,lat,h){
    return this.local.height(lon,lat,this.regional.height(lon,lat,h));
  }

  dispose(){
    this.regional.dispose();
    this.local.dispose();
  }
}
