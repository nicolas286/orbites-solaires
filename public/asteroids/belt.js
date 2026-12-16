import {
  BufferGeometry, InterleavedBuffer, InterleavedBufferAttribute, Points, ShaderMaterial,
  PerspectiveCamera, Scene, Vector3, AdditiveBlending,
} from "../vendor/three.module.js";
import { AU, DAY } from "../vectors.js";
import { basisMatrix } from "../earth/body.js";
import { FragmentField } from "../system/fragments.js";
import { beltEpoch, population } from "./distribution.js";

const vertexShader = `
  attribute vec3 angles;
  uniform vec3 rightAxis, upAxis;
  uniform vec2 center, pixels;
  uniform float days, zoom, density, alpha;
  varying float intensity;
  void main(){
    float a=1.5+2.*position.x, e=position.y, i=position.z*1.57079633;
    float node=angles.x*6.2831853, w=angles.y*6.2831853;
    float m=angles.z*6.2831853+.01720209895*days/(a*sqrt(a));
    float E=m;
    for(int k=0;k<4;k++) E-=(E-e*sin(E)-m)/(1.-e*cos(E));
    vec2 p=a*vec2(cos(E)-e,sqrt(1.-e*e)*sin(E));
    vec2 q=mat2(cos(w),sin(w),-sin(w),cos(w))*p;
    vec3 xyz=vec3(q.x*cos(node)-q.y*cos(i)*sin(node),
      q.x*sin(node)+q.y*cos(i)*cos(node),q.y*sin(i));
    vec2 uv=center+vec2(dot(xyz,rightAxis),-dot(xyz,upAxis))*zoom;
    gl_Position=vec4(uv*pixels-vec2(1.,-1.),0.,1.);
    float size=fract(angles.z*251.);
    gl_PointSize=density*(1.15+1.6*pow(size,5.));
    intensity=alpha*(.22+.78*size);
  }`;
const fragmentShader = `
  varying float intensity;
  void main(){
    float light=1.-smoothstep(.15,.5,length(gl_PointCoord-.5));
    gl_FragColor=vec4(.98,.81,.62,light*intensity);
  }`;

// Local rocks are an explicitly illustrative flight, in arbitrary scene units.
// Cell coordinates are independent of frame rate and of the view direction.
const colors = [0x94877c,0x776b5e,0xb7a99a,0x787777,0xafa08b];
function rockPatch(field, column, z, size, count, random) {
  for (let j = 1; j < count; j++) {
    const x = (random()-.5)*68, y = (random()-.5)*38;
    const radius = .045 + random()**7 * 1.16;
    const depth = (z+random())*size;
    if (Math.hypot(x,y) < radius*1.9+.38) continue;
    field.add(x,y,depth,radius,colors[j%colors.length],random);
  }
  field.add((z%2 ? 1 : -1)*(2.7+random()*2),random()*2-1,z*size+3,1.05,colors[2],random);
}

export class BeltScene {
  scene = new Scene();
  camera = new PerspectiveCamera(60,1,.025,90);
  light = new Vector3(.9,.38,.28);

  constructor(resources) {
    this.resources = resources;
    const { invalidate } = resources;
    this.geometry = new BufferGeometry();
    this.material = new ShaderMaterial({
      vertexShader, fragmentShader, transparent: true, depthWrite: false, depthTest: false,
      blending: AdditiveBlending, uniforms: Object.fromEntries(
        ["rightAxis","upAxis","center","pixels","days","zoom","density","alpha"].map(k=>[k,{value:null}])
      ),
    });
    this.points = new Points(this.geometry,this.material);
    this.points.frustumCulled = false;
    this.points.visible = false;
    this.scene.add(this.points);
    resources.warm(this.points);
    population("belt").then(array => {
      if (this.disposed) return;
      const data = new InterleavedBuffer(array,6);
      this.geometry.setAttribute("position",new InterleavedBufferAttribute(data,3,0,true));
      this.geometry.setAttribute("angles",new InterleavedBufferAttribute(data,3,3,true));
      this.ready = true;
      invalidate();
    }).catch(() => { this.failed = true; invalidate(); });
  }

  draw(renderer, ctx, {view, center, width, height, ms, travel, blend, scale, economy, opacity}) {
    if (!this.ready || !this.resources.ready(this.points)) return false;
    const u = this.material.uniforms;
    u.rightAxis.value = view.right;
    u.upAxis.value = view.up;
    u.center.value = center.slice(0,2);
    u.pixels.value = [2/width,-2/height];
    u.days.value = (ms-beltEpoch)/DAY;
    u.zoom.value = AU*view.z;
    u.density.value = scale;
    const brightness = Math.min(.86, .34 + u.zoom.value/850);
    u.alpha.value = (1-blend)*opacity*brightness*Math.min(1, u.zoom.value/(economy ? 47 : 98));
    this.geometry.setDrawRange(0,economy ? 26000 : 100000);
    this.points.visible = blend < 1;
    const camera = this.camera;
    camera.aspect = width/height;
    camera.updateProjectionMatrix();
    camera.position.set(0,0,-travel);
    camera.quaternion.setFromRotationMatrix(basisMatrix([view.right,view.up,view.fwd]));
    if (!this.reference || blend === 0) this.reference = camera.quaternion.clone().invert();
    camera.quaternion.premultiply(this.reference);
    if (this.field && this.economy !== economy) {
      this.resources.retire(this.field);
      this.field = null;
    }
    if (!this.field) {
      this.economy = economy;
      this.field = new FragmentField({
        ice: false, near: 13, far: 33, economy,
        grid: { size: 7, spanX: 0, spanZ: 5, count: economy ? 28 : 121, seed: 13, sample: rockPatch },
      });
      this.scene.add(this.field.group);
      this.resources.warm(this.field.group);
    }
    if (this.resources.ready(this.field.group)) this.field.update(camera.position,this.light,blend);
    renderer.setClearColor(0,0);
    renderer.render(this.scene,camera);
    ctx.drawImage(renderer.domElement,0,0,width,height);
    return true;
  }

  dispose() {
    this.disposed = true;
    this.geometry.dispose();
    this.material.dispose();
    if (this.field) this.resources.retire(this.field);
  }
}
