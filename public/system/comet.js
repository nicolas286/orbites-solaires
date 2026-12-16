import {
  AdditiveBlending, InstancedBufferGeometry, InstancedBufferAttribute, Mesh, PlaneGeometry,
  ShaderMaterial, Vector2, Vector3,
} from "../vendor/three.module.js";
import { generator } from "./scatter.js";

// The coma surrounds the rotating nucleus. Its outflow follows the Sun and
// orbital plane, not the spin. Distances and luminosities are illustrative.
export function cometActivity(id, economy) {
  const count = economy ? 6000 : 12000;
  const rand = generator(id, 1986);
  const samples = [], kind = [];
  for (let i = 0; i < count; i++) {
    const angle = rand() * Math.PI * 2;
    const spread = Math.sqrt(-2 * Math.log(1 - rand()));
    samples.push(rand(), spread * Math.cos(angle), spread * Math.sin(angle));
    kind.push(i % 3, rand());
  }
  // Stretch small quads along the flow. Round point sprites break up into
  // visible blobs when the trail crosses the screen at a shallow angle.
  const geo = new InstancedBufferGeometry();
  const plane = new PlaneGeometry(1,1);
  geo.setIndex(plane.index);
  geo.setAttribute("position",plane.attributes.position);
  geo.setAttribute("samplePoint",new InstancedBufferAttribute(new Float32Array(samples),3));
  geo.setAttribute("particle",new InstancedBufferAttribute(new Float32Array(kind),2));
  geo.instanceCount = count;
  const uniforms = {
    axis: { value: new Vector3() }, trail: { value: new Vector3() },
    elapsed: { value: 0 }, pixels: { value: 1 }, gain: { value: 12000 / count },
  };
  const mat = new ShaderMaterial({
    transparent:true, depthWrite:false, blending:AdditiveBlending, uniforms,
    vertexShader: `
      uniform vec3 axis, trail;
      uniform float elapsed, pixels, gain;
      attribute vec3 samplePoint;
      attribute vec2 particle;
      varying vec2 uvQuad;
      varying vec4 light;
      void main() {
        vec3 normal = cross(axis, trail);
        float k = particle.y;
        float age = fract(samplePoint.x + elapsed * (particle.x==1. ? .08 : .04));
        float distanceAlong, bend, width, alpha;
        vec2 size;
        vec3 direction = axis;
        vec3 color;
        vec2 dispersion = samplePoint.yz;
        if (particle.x == 0.) {
          // A diffuse blue-green head with an extended sunward halo.
          float z = 2.*k-1.;
          float r = .84 + 2.45*age*age;
          distanceAlong = r*z + .38*age;
          bend = 0.;
          width = r*sqrt(1.-z*z);
          dispersion = normalize(dispersion);
          size = vec2(.52+.92*age);
          color = vec3(.32,1.,.91);
          alpha = .018*(1.-age);
        } else if (particle.x == 1.) {
          // Narrow ion streamers point away from the Sun.
          distanceAlong = 16.*age;
          float strand = floor(k*9.);
          float drift = 1.12*sin(strand*4.)+.14*sin(16.*age+strand-elapsed*1.00530965);
          bend = age*drift;
          dispersion.y += sin(strand*7.)*1.3;
          width = .09+.29*age;
          direction += (trail*drift + .29*(trail*dispersion.x + normal*dispersion.y))/16.;
          size = vec2(1.7+1.6*age,.115+.24*age);
          color = mix(vec3(.20,.44,1.),vec3(.39,.91,1.),k);
          alpha = (.011+.041*age)*(1.-age)*(1.-age);
        } else {
          // Slower dust fans out and lags behind the orbital motion.
          distanceAlong = 10.*age;
          bend = age*(.34+age*(3.3+2.7*k));
          width = .21+.78*age;
          direction += trail*(.034+age*(.66+.54*k))+.078*(trail*dispersion.x+normal*dispersion.y);
          size = vec2(1.42+age,.33+.63*age);
          color = mix(vec3(1.,.69,.41),vec3(1.,.94,.76),k);
          alpha = (.012+.032*age)*(1.-age)*(1.-age);
        }
        vec3 p = axis*distanceAlong + trail*bend +
          width*(trail*dispersion.x + normal*dispersion.y);
        vec4 eye = modelViewMatrix * vec4(p,1.);
        vec3 tangent = mat3(modelViewMatrix)*direction;
        float depth = isOrthographic ? 1. : max(.1,-eye.z);
        if(!isOrthographic) tangent.xy += eye.xy*tangent.z/depth;
        vec2 along = length(tangent.xy)>.001 ? normalize(tangent.xy) : vec2(1.,0.);
        size.x = mix(size.y,size.x,min(1.,length(tangent.xy)));
        vec2 footprint = min(size, vec2(180.,100.)*depth/pixels);
        uvQuad = position.xy;
        eye.xy += mat2(along,vec2(-along.y,along.x))*(uvQuad*footprint);
        gl_Position = projectionMatrix * eye;
        light = vec4(color, gain*alpha*smoothstep(.0,.095,age));
      }`,
    fragmentShader: `
      varying vec4 light;
      varying vec2 uvQuad;
      void main() {
        float g = max(0.,1.-4.*dot(uvQuad,uvQuad));
        gl_FragColor = vec4(light.rgb,light.a*g*g*g*g);
      }`,
  });
  const points = new Mesh(geo, mat);
  points.frustumCulled = false;
  const size = new Vector2();
  points.onBeforeRender = (renderer, scene, camera) => {
    uniforms.pixels.value = renderer.getDrawingBufferSize(size).y * camera.projectionMatrix.elements[5] * .5;
  };
  points.update = (localSun, inverse, pole, seconds) => {
    uniforms.axis.value.copy(localSun).negate();
    uniforms.trail.value.fromArray(pole).applyQuaternion(inverse).cross(localSun).normalize();
    uniforms.elapsed.value = seconds % 25;
  };
  return points;
}
