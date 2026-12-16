import {
  AdditiveBlending,
  BufferGeometry,
  Float32BufferAttribute,
  Points,
  ShaderMaterial,
} from "../vendor/three.module.js";

export function jets(profile, uniforms) {
  const geo = new BufferGeometry(),
    coords = [];
  let seed = profile.id;
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (let i = 0; i < 2300; i++) coords.push(rand(), rand(), rand());
  geo.setAttribute("position", new Float32BufferAttribute(coords, 3));
  const mat = new ShaderMaterial({
    uniforms,
    defines: { BODY: profile.id },
    vertexShader: `
      uniform float time;
      varying float opacity;
      void main(){
        float id=floor(position.y*6.);
        float age=fract(position.x+time*.28);
        float a=position.z*6.28318;
        #if BODY == 501
          float lat=.57*sin(id*6.92),lift=.13;
        #elif BODY == 602
          float lat=-1.42-.11*sin(id),lift=.43;
        #else
          float lat=-.91-.28*sin(id),lift=.058;
        #endif
        vec3 axis=vec3(cos(id*2.4)*cos(lat),sin(lat),sin(id*2.4)*cos(lat));
        vec3 side=normalize(cross(axis,vec3(0.,1.,0.)));
        vec3 spread=side*cos(a)+cross(side,axis)*sin(a);
        float height=age;
        #if BODY == 501
          height=4.*age*(1.-age);
        #endif
        vec3 p=axis*(1.+lift*height)+spread*age*lift*(.12+fract(position.y*6.)*.53);
        #if BODY == 501
          p+=side*age*.057+spread*.035*age*age;
        #endif
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
        gl_PointSize=1.65;
        opacity=.19*(1.-age);
      }`,
    fragmentShader: `varying float opacity;
      void main(){
        #if BODY == 501
          gl_FragColor=vec4(1.,.68,.28,opacity);
        #else
          gl_FragColor=vec4(.71,.91,1.,opacity);
        #endif
      }`,
    depthWrite: false,
    transparent: true,
    blending: AdditiveBlending,
  });
  const points = new Points(geo, mat);
  points.frustumCulled = false;
  return points;
}
