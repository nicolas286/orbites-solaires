import {
  AdditiveBlending,
  BufferGeometry,
  Float32BufferAttribute,
  Points,
  ShaderMaterial,
} from "../vendor/three.module.js";
import { shadowGLSL } from "./eclipses.js";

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
    vertexShader: shadowGLSL + `
      uniform vec3 localSun;
      uniform float jetPhase;
      varying float opacity;
      void main(){
        float id=floor(position.y*6.);
        float age=fract(position.x+jetPhase);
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
        // The vent turns with its moon. Fade across the terminator and
        // evaluate the same planetary penumbra as the surface, per particle.
        float day=smoothstep(0.,.20,min(dot(axis,localSun),dot(normalize(p),localSun)));
        float light=day>0. ? day*eclipse((modelMatrix*vec4(p,1.)).xyz) : 0.;
        opacity=.19*(1.-age)*light;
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
