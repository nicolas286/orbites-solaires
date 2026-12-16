import { DoubleSide, Mesh, RingGeometry, ShaderMaterial } from "../vendor/three.module.js";
import { FragmentField } from "./fragments.js";
import { fadeIn } from "./scatter.js";
import { gapToRing, saturnA } from "./ring-profiles.js";

export const bands = /* glsl */ `
  uniform sampler2D ringTex;
  uniform vec2 limits;
  #ifdef RING_COUNT
    uniform vec3 ringLayers[RING_COUNT];
  #endif
  vec4 profile(float r, bool shadow) {
    float pixel = max(.000001, fwidth(r));
    if(r<limits.x || r>limits.y) return vec4(0.);
    float x=(r-limits.x)/(limits.y-limits.x);
    #if BODY == 699
      float footprint=pixel/(limits.y-limits.x);
      vec4 band = textureLod(ringTex,vec2(x,.5),clamp(log2(4096.*footprint),0.,6.));
      float cassini = smoothstep(.032,.042,abs(r-1.986));
      float edge = min(pixel,.0004);
      float encke = 1.-smoothstep(${saturnA[1]}-edge,${saturnA[1]},r)
                       +smoothstep(${saturnA[2]},${saturnA[2]}+edge,r);
      float roche = 1.-smoothstep(${saturnA[3]}-edge,${saturnA[3]},r);
      float ripples = .94+(.04*sin(550.*r)+.02*sin(1240.*r))*(1.-smoothstep(.001,.006,footprint));
      float opacity = band.a * cassini * ripples * encke * roche;
      return vec4(mix(vec3(.59,.51,.41),band.rgb,.56),min(1.,opacity*1.14));
    #elif defined(RING_COUNT)
      // At a distance keep a fine, antialiased marker for subpixel strands.
      float opacity=0.;
      for(int i=0;i<RING_COUNT;i++){
        vec3 layer=ringLayers[i];
        float w=max(layer.y, min(.034,pixel*.65));
        float edge=min(.85*w,pixel*.58);
        float mask=1.-smoothstep(w-edge,w+edge,abs(r-layer.x));
        float gain=shadow ? layer.y/w : min(1.,.026/w);
        opacity=max(opacity,layer.z*mask*gain);
      }
      #if BODY == 799
        return vec4(.32,.33,.31,opacity);
      #else
        return vec4(.32,.27,.25,opacity);
      #endif
    #else
      return vec4(0.);
    #endif
  }
  float ringShadow(vec3 p,vec3 sun) {
    if (p.y*sun.y>=0. || abs(sun.y)<.00001) return 1.;
    vec3 q=p-sun*(p.y/sun.y);
    return exp(-1.12*profile(length(q.xz),true).a/max(.2,abs(sun.y)));
  }
`;

const ringVertex = /* glsl */ `
varying vec3 pos;
void main(){
  pos=vec3(position.x,0.,position.y);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(pos,1.);
}`;
const ringFragment =
  bands +
  /* glsl */ `
varying vec3 pos;
uniform vec3 localSun, observer;
uniform float polar, detail;
uniform bool fillLight, scientific;
void main(){
  float r=length(pos);
  vec4 data=profile(r,false);
  #if BODY == 899
    // Illustrative concentrations in Adams. No claim of measured longitudes.
    if(!scientific && abs(r-ringLayers[RING_COUNT-1].x)<.018){
      float a=atan(pos.z,pos.x);
      vec4 delta=(a-vec4(0.,.187,.22,.43))/vec4(.078,.017,.015,.025);
      float peaks=dot(exp(-delta*delta),vec4(1.,.8,.7,.62))+.5*exp(-pow(abs(a-.557)/.021,2.));
      data.a*=.69+peaks*1.38;
    }
  #endif
  vec3 v=normalize(observer-pos);
  vec3 p=pos/vec3(1.,polar,1.);
  vec3 light=normalize(localSun/vec3(1.,polar,1.));
  float shadow=smoothstep(.988,1.012,length(p+light*max(0.,-dot(p,light))));
  float reflection=step(0.,v.y*localSun.y);
  float illumination=mix(.19,.62,reflection)+.55*sqrt(abs(localSun.y));
  float transmission=.28*pow(max(dot(-v,localSun),0.),6.);
  float alpha=1.-pow(max(0.,1.-data.a),1./max(.15,abs(v.y)));
  alpha*=1.-.55*detail*(1.-smoothstep(.02,.16,length(observer-pos)));
  vec3 c=data.rgb*((illumination+transmission)*shadow+(fillLight?.29:.022));
  gl_FragColor=vec4(c,alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function ringPatch(system, field, i, j, size, count, random) {
  for (let k = 0; k < count; k++) {
    const x = (i + random()) * size, z = (j + random()) * size;
    const r = Math.hypot(x, z);
    if (gapToRing(system, r) > 0) continue;
    const y = (random() - .5) * size * (system.uniforms ? .12 : .045);
    field.add(x, y, z, size * .019 * (.12 + random()**3), system.tint, random);
  }
}

export class Rings {
  constructor(p, u) {
    this.profile = p;
    this.u = u;
    this.disk = new Mesh(
      new RingGeometry(...p.rings, 512),
      new ShaderMaterial({
        uniforms: u,
        vertexShader: ringVertex,
        fragmentShader: ringFragment,
        transparent: true,
        side: DoubleSide,
        depthWrite: false,
        defines: p.ringSystem.uniforms ? { BODY: p.id, RING_COUNT: p.ringSystem.layers.length } : { BODY: p.id },
      }),
    );
    this.disk.material.forceSinglePass = true;
    this.disk.renderOrder = 2;
    this.disk.frustumCulled = false;
  }
  prepare(group, economy) {
    const { id, ringSystem: system } = this.profile;
    const { size, count } = system;
    this.particles = new FragmentField({
      ice: id === 699, ring: true, near: size*1.8, far: size*7, economy,
      grid: { size, spanX: 7, spanZ: 7, count: count[economy ? 0 : 1], seed: id,
        sample: ringPatch.bind(null, system) },
    });
    group.add(this.particles.group);
  }
  update(enabled) {
    if (!this.particles) return;
    const { observer, detail } = this.u;
    const pos = observer.value;
    const system = this.profile.ringSystem;
    const d = Math.hypot(pos.y, gapToRing(system, Math.hypot(pos.x, pos.z)));
    detail.value = enabled ? 1 - fadeIn(d / system.size, 3, 7) : 0;
    this.particles.update(pos, this.u.localSun.value, detail.value);
  }
}
