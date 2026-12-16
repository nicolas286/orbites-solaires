import {
  BackSide, BufferAttribute, BufferGeometry, Group, Mesh, Points, RepeatWrapping,
  ShaderMaterial, SphereGeometry, Texture, AdditiveBlending,
} from "../vendor/three.module.js";
import { north } from "./orientation.js";
import { skyData } from "../sky/catalogue.js";

// The observer stays at the centre of the celestial sphere. The quaternion
// includes any near-surface camera tilt. Translation is deliberately omitted.
const projection = `
  vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
  gl_Position=p.xyww;
`;
const output = `
  uniform float visibility;
  uniform bool hdr;
  vec3 display(vec3 c) {
    return hdr ? pow(c,vec3(2.2)) : c;
  }
`;

export class CelestialSky extends Group {
  map = new Texture();
  uniforms = {
    skyMap: {value:this.map}, visibility:{value:0}, pixelScale:{value:1},
    obliquity:{value:[north[1],north[2]]}, hdr:{value:false},
  };

  constructor() {
    super();
    this.map.wrapS = RepeatWrapping;
    this.background = new Mesh(new SphereGeometry(1,32,16),new ShaderMaterial({
      uniforms:this.uniforms, depthWrite:false, side:BackSide, transparent:true,
      vertexShader:`varying vec3 ray;
        void main(){ray=position; ${projection}}`,
      fragmentShader:output+`
        varying vec3 ray;
        uniform vec2 obliquity;
        uniform sampler2D skyMap;
        void main(){
          vec3 n=normalize(ray);
          vec2 e=obliquity;
          vec3 eq=vec3(n.x,n.y*e.y-n.z*e.x,n.y*e.x+n.z*e.y);
          vec2 uv=vec2(.5-atan(eq.y,eq.x)/6.28318530718,.5+asin(clamp(eq.z,-1.,1.))/3.14159265359);
          vec2 dx=dFdx(uv),dy=dFdy(uv);
          dx.x-=round(dx.x);
          dy.x-=round(dy.x);
          vec3 galaxy=textureGrad(skyMap,uv,dx,dy).rgb;
          gl_FragColor=vec4(display(vec3(4.,9.,19.)/255.+galaxy*vec3(.18,.19,.225)),visibility);
        }`,
    }));
    this.stars = new Points(new BufferGeometry(),new ShaderMaterial({
      uniforms:this.uniforms, transparent:true, depthWrite:false, blending:AdditiveBlending,
      vertexShader:`
        attribute float power;
        attribute vec3 tint;
        uniform float pixelScale;
        varying vec3 light;
        void main(){
          ${projection}
          gl_PointSize=(1.68+power*3.36)*pixelScale;
          light=tint*min(1.6,power*1.6);
        }`,
      fragmentShader:output+`
        varying vec3 light;
        void main(){
          vec2 p=gl_PointCoord-.5;
          float d=dot(p,p);
          gl_FragColor=vec4(display(light*(exp(-d*20.)+.08*exp(-d*6.))),visibility);
        }`,
    }));
    this.background.frustumCulled=this.stars.frustumCulled=false;
    this.background.renderOrder=-3;
    this.stars.renderOrder=-2;
    this.add(this.background,this.stars);
  }

  update(fade, scale, economy, hdr, maps) {
    this.visible = fade>0;
    if (!this.visible) return;
    const image=skyData.preview;
    if (image && image!==this.map.image) {
      this.map.image=image;
      this.map.needsUpdate=true;
    }
    const detail=!economy && maps.get("sky/milkyway",4096,false);
    this.background.visible=!!(detail || image);
    this.uniforms.skyMap.value=detail || this.map;
    const data=skyData.stars;
    this.stars.visible=!!data;
    const geometry=this.stars.geometry;
    if (data && !geometry.hasAttribute("position")) {
      geometry.setAttribute("position",new BufferAttribute(data.position,3));
      geometry.setAttribute("power",new BufferAttribute(data.power,1));
      geometry.setAttribute("tint",new BufferAttribute(data.color,3));
    }
    this.uniforms.visibility.value=fade;
    this.uniforms.pixelScale.value=scale;
    this.uniforms.hdr.value=hdr;
  }

  dispose() {
    this.map.dispose();
    for (const layer of this.children) {
      layer.geometry.dispose();
      layer.material.dispose();
    }
  }
}
