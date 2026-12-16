import {
  AdditiveBlending,
  CatmullRomCurve3,
  Group,
  Mesh,
  MeshBasicMaterial,
  TubeGeometry,
  Vector3,
  HalfFloatType,
  LinearMipmapLinearFilter,
  WebGLRenderTarget,
  OrthographicCamera,
  Scene,
  PlaneGeometry,
  ShaderMaterial,
} from "../vendor/three.module.js";
import { noise } from "./noise.js";
import { common } from "./surface.js";

export const photosphere =
  noise +
  common +
  /* glsl */ `
void main(){
  vec3 p=normalize(local);
  float mu=max(0.,dot(eyeDir(),normalize(normalAt)));
  vec3 drift=vec3(sin(time),cos(time),sin(.4*time));
  float field=fbm(7.*p+.2*drift);
  float convection=fbm(p*32.+field+.44*drift);
  float flux=fbm(p*110.+2.*convection+drift);
  vec2 granules=cells(p*245.+.1*drift);
  float bright=smoothstep(.01,.19,granules.y-granules.x);
  // Integrate unresolved cells towards their mean, avoiding a sparkling
  // change of texture as individual granules fall below the pixel scale.
  float unresolved=smoothstep(.45,1.8,245.*length(fwidth(p)));
  bright=mix(bright,.6,unresolved);
  flux*=1.-.78*unresolved;
  float spot=smoothstep(.305,.445,field+convection*.22)*(1.-smoothstep(.42,.77,abs(p.y)));
  float filament=exp(-abs(flux+field*.43)*48.)*smoothstep(.07,.33,field);
  float energy=.47+sampleMap(st).g*.59+bright*.4+flux*.46+convection*.52;
  energy*=mix(1.,.06,spot);
  energy+=filament*1.72;
  vec3 c=vec3(2.9,.75,.084)*energy*vec3(1.,energy,energy*energy);
  gl_FragColor=vec4(c*(.32+.68*pow(mu,.69)),1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
export const corona =
  noise +
  common +
  /* glsl */ `
void main(){
  vec3 p=normalize(local),v=eyeDir();
  float mu=dot(normalize(normalAt),v);
  float h=max(0.,1.35*sqrt(max(0.,1.-mu*mu))-1.);
  float ray=max(.04,.55+fbm(p*16.+sin(time*.12))+.15*simplex(p*74.));
  float c=(1.-smoothstep(.12,.33,h))*(.47*exp(-h*80.)+ray*.35*exp(-h*13.));
  gl_FragColor=vec4(1.7,.35,.04,c);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function prominences() {
  const group = new Group();
  const material = new MeshBasicMaterial({
    color: 0xff6017,
    transparent: true,
    opacity: 0.8,
    depthWrite: false,
    blending: AdditiveBlending,
  });
  material.color.multiplyScalar(3);
  for (let i = 0; i < 32; i++) {
    const anchor = new Vector3().setFromSphericalCoords(1, 1.56 + 0.56 * Math.sin(43 * i), i * 2.39996);
    const tangent = new Vector3(-anchor.z, 0.48 * Math.sin(i), anchor.x).normalize();
    const points = [];
    for (let k = 0; k <= 14; k++) {
      const a = (k * Math.PI) / 14;
      points.push(
        anchor
          .clone()
          .multiplyScalar(0.989 + (0.026 + 0.061 * Math.cos(i * 13) ** 4) * Math.sin(a))
          .addScaledVector(tangent, 0.032 * Math.cos(a) + 0.002 * Math.sin(a * 7)),
      );
    }
    const arc = new Mesh(new TubeGeometry(new CatmullRomCurve3(points), 28, 0.0029, 4, false), material);
    group.add(arc);
  }
  return group;
}

// A mip pyramid of the floating-point solar frame gives a broad bloom without
// a full-resolution blur chain. Tone map once, after compositing.
export class SolarBloom {
  camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  scene = new Scene();
  target = new WebGLRenderTarget(1, 1, {
    type: HalfFloatType,
    generateMipmaps: true,
    minFilter: LinearMipmapLinearFilter,
  });
  constructor() {
    const material = new ShaderMaterial({
      uniforms: { hdr: { value: this.target.texture }, strength: { value: 1 } },
      vertexShader: `varying vec2 coord;
        void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}`,
      fragmentShader: `varying vec2 coord; uniform sampler2D hdr; uniform float strength;
        void main(){
          vec3 c=texture2D(hdr,coord).rgb;
          vec3 glow=.18*textureLod(hdr,coord,3.).rgb+.39*textureLod(hdr,coord,5.).rgb+
            .43*textureLod(hdr,coord,7.).rgb;
          gl_FragColor=vec4(c+strength*max(vec3(0.),glow-.025),1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.quad = new Mesh(new PlaneGeometry(2, 2), material);
    this.scene.add(this.quad);
  }
  render(renderer, scene, camera, r) {
    this.target.setSize(renderer.domElement.width, renderer.domElement.height);
    this.quad.material.uniforms.strength.value =
      Math.min(1, Math.max(0, (r - 80) / 65)) * (0.18 + 0.24 * Math.min(1, 230 / r));
    renderer.setRenderTarget(this.target);
    try {
      renderer.render(scene, camera);
    } finally {
      renderer.setRenderTarget(null);
    }
    renderer.render(this.scene, this.camera);
  }
  dispose() {
    this.target.dispose();
    this.quad.geometry.dispose();
    this.quad.material.dispose();
  }
}
