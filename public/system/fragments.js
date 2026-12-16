import {
  Color, Group, IcosahedronGeometry, InstancedMesh, Object3D, ShaderMaterial, Vector3,
} from "../vendor/three.module.js";
import { noise } from "./noise.js";
import { generator } from "./scatter.js";

const vertexShader = noise + `
  varying vec3 vColor, localPosition, radial, rockPosition;
  uniform vec3 eye;
  uniform vec2 range;
  uniform float opacity;
  varying float fade;
  void main() {
    vec3 n = normalize(position);
    vec3 offset = instanceColor*73.;
    rockPosition = n+offset;
    float rock = simplex(n*1.6+offset);
    float grit = simplex(n*4.5+offset);
    float bowl = smoothstep(.77,1.,dot(n,normalize(vec3(cos(offset.x),.6,sin(offset.x)))));
    vec3 p = position*(1.+.26*rock+.105*grit-.16*bowl);
    localPosition = (instanceMatrix * vec4(p,1.)).xyz;
    mat3 m = mat3(instanceMatrix);
    radial = normalize(m*(n/vec3(dot(m[0],m[0]),dot(m[1],m[1]),dot(m[2],m[2]))));
    vColor = instanceColor;
    float d = distance(localPosition,eye);
    fade = opacity*(1.-smoothstep(range.x,range.y,d))*smoothstep(.0,.012*range.y,d);
    gl_Position=projectionMatrix*modelViewMatrix*vec4(localPosition,1.);
  }`;
const fragmentShader = noise + `
  varying vec3 vColor, localPosition, radial, rockPosition;
  varying float fade;
  uniform vec3 localSun;
  uniform bool ice;
  void main(){
    if(fade<.005) discard;
    vec3 face=normalize(cross(dFdx(localPosition),dFdy(localPosition)));
    vec3 n=normalize(mix(face, normalize(radial),.59));
    float grain=fbm(rockPosition*10.);
    #ifndef ECONOMY
      grain+=.45*fbm(rockPosition*53.);
      vec3 dx=dFdx(rockPosition), dy=dFdy(rockPosition);
      float scale=max(length(dx)+length(dy),.0001);
      vec3 slope=normalize(dFdx(localPosition))*dFdx(grain)+normalize(dFdy(localPosition))*dFdy(grain);
      n=normalize(n-.012*slope/scale);
    #endif
    float light=max(0.,dot(n,localSun));
    float spec=ice ? .35*pow(light,12.) : .0;
    gl_FragColor=vec4(vColor*(.085+light*1.53+spec)*clamp(1.+grain,.4,1.7), fade);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

// Region-specific samplers only supply local coordinates, size and tint.
// Two draw calls cover distant chips and detailed nearby chunks.
export class FragmentField {
  group = new Group();
  transform = new Object3D();
  tint = new Color();

  constructor({ ice, grid, near, far, economy = false, ring = ice }) {
    this.group.visible = false;
    this.grid = grid;
    const capacity = (2 * grid.spanX + 1) * (2 * grid.spanZ + 1) * grid.count;
    this.near = near;
    this.material = new ShaderMaterial({
      vertexShader, fragmentShader, transparent: true, depthWrite: true,
      defines: economy || ring ? { ECONOMY: 1 } : {},
      uniforms: {
        seed: { value: ice ? 7.3 : 21.7 },
        eye: { value: new Vector3() }, localSun: { value: new Vector3() },
        opacity: { value: 0 }, ice: { value: ice }, range: { value: [far * .64, far] },
      },
    });
    const levels = ring ? [0, economy ? 1 : 2] : economy ? [1, 5] : [2, 11];
    this.layers = levels.map((detail, i) => {
      const mesh = new InstancedMesh(new IcosahedronGeometry(1, detail), this.material,
        i ? Math.ceil(capacity / 5) : capacity);
      mesh.frustumCulled = false;
      // Three chooses the instancing shader variant before the first patch exists.
      mesh.setColorAt(0, this.tint);
      mesh.renderOrder = 3;
      mesh.count = 0;
      this.group.add(mesh);
      return mesh;
    });
  }

  update(eye, sun, opacity) {
    this.group.visible = opacity > 0;
    if (!this.group.visible) return;
    const u = this.material.uniforms;
    u.eye.value.copy(eye);
    u.localSun.value.copy(sun).normalize();
    u.opacity.value = opacity;
    const { size, spanX, spanZ, count, sample, seed } = this.grid;
    const cx = Math.floor(eye.x / size), cz = Math.floor(eye.z / size);
    if (cx === this.cx && cz === this.cz) return;
    this.cx = cx;
    this.cz = cz;
    for (const mesh of this.layers) mesh.count = 0;
    for (let x = cx - spanX; x <= cx + spanX; x++) {
      for (let z = cz - spanZ; z <= cz + spanZ; z++) {
        sample(this, x, z, size, count, generator(x, seed, z));
      }
    }
    for (const mesh of this.layers) {
      mesh.visible = !!mesh.count;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  add(x, y, z, radius, color, random) {
    const obj = this.transform;
    obj.position.set(x, y, z);
    obj.rotation.set(random()*6.28, random()*6.28, random()*6.28);
    obj.scale.set(radius, radius*(.48+.65*random()), radius*(.55+.7*random()));
    this.tint.set(color).multiplyScalar(.48 + random()*.7);
    let mesh = this.layers[0];
    const high = this.layers[1];
    if (obj.position.distanceTo(this.material.uniforms.eye.value) < Math.min(this.near*2,radius*38) &&
        high.count < high.instanceMatrix.count) mesh = high;
    if (mesh.count === mesh.instanceMatrix.count) return;
    obj.updateMatrix();
    mesh.setColorAt(mesh.count, this.tint);
    mesh.setMatrixAt(mesh.count++, obj.matrix);
  }

  dispose() {
    this.material.dispose();
    for (const mesh of this.layers) {
      mesh.geometry.dispose();
      mesh.dispose();
    }
  }
}
