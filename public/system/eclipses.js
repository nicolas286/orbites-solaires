import { activeBodies, hasPosition, sun, minus, mul, len, dot, unit, cross } from "../astronomy.js";
import { visualRadius } from "./profiles.js";

// Broad phase in double precision. Include the whole receiving disk, not
// only its centre, so a grazing penumbra is not culled.
export function blockers(body) {
  if (body === sun || !hasPosition(body)) return [];
  const light = minus(sun.xyz, body.xyz);
  const d = len(light),
    axis = unit(light),
    R = visualRadius(body);
  const result = [];
  for (const other of activeBodies) {
    if (other === body || other === sun || !hasPosition(other)) continue;
    const p = minus(other.xyz, body.xyz),
      t = dot(p, axis);
    if (t <= -R || t >= d) continue;
    const r = visualRadius(other);
    if (len(minus(p, mul(axis, t))) > r + 1.6 * R + (sun.r * t) / d) continue;
    result.push({ p: mul(p, 1 / R), r: r / R, extent: r / len(p) });
  }
  return result.sort((a, b) => b.extent - a.extent).slice(0, 8);
}

export function updateLight(uniforms, body) {
  if (body === sun) return [];
  const radius = visualRadius(body);
  uniforms.sunRadius.value = sun.r / radius;
  uniforms.toSun.value.fromArray(minus(sun.xyz, body.xyz)).multiplyScalar(1 / radius);
  const list = blockers(body);
  uniforms.blockerCount.value = list.length;
  list.forEach(({ p, r }, i) => uniforms.blocker.value[i].set(...p, r));
  return list;
}

export function totalEclipse(body, list = blockers(body)) {
  if (!list.length || !hasPosition(body)) return false;
  const axis = unit(mul(body.xyz, -1));
  const angle = Math.asin(sun.r / len(body.xyz));
  return list.some(({ p, r }) => {
    const distance = len(p);
    const separation = Math.atan2(len(cross(axis, p)), dot(axis, p));
    // Conservative bound including the angular width of the receiver.
    return separation + angle + Math.asin(1 / distance) < Math.asin(r / distance);
  });
}

export const shadowGLSL = /* glsl */ `
  // XYZ is the displayed centre, W converts scene units to physical radii.
  uniform vec4 bodyFrame;
  uniform vec3 toSun;
  uniform float sunRadius;
  uniform vec4 blocker[8];
  uniform int blockerCount;
  // Fraction of the solar disk covered by a foreground disk in the tangent plane.
  float eclipse(vec3 p) {
    if (blockerCount == 0) return 1.;
    p = (p - bodyFrame.xyz) * bodyFrame.w;
    vec3 light = toSun - p;
    vec3 axis = normalize(light);
    float a = asin(min(1.,sunRadius/length(light)));
    float visible = 1.;
    for(int i=0;i<8;i++){
      if (i>=blockerCount) break;
      vec3 offset = blocker[i].xyz - p;
      if(dot(offset,axis)<=0.) continue;
      float b = asin(min(1.,blocker[i].w/length(offset)));
      float d = asin(min(1.,length(cross(normalize(offset),axis))));
      if(d>=a+b) continue;
      if(d<=abs(a-b)) {
        visible *= max(0.,1.-b*b/(a*a));
      } else {
        float x = (d*d+a*a-b*b)/(2.*d);
        float area = a*a*acos(clamp(x/a,-1.,1.)) +
          b*b*acos(clamp((d-x)/b,-1.,1.)) - d*sqrt(max(0.,a*a-x*x));
        visible *= clamp(1.-area/(3.14159265*a*a),0.,1.);
      }
    }
    return visible;
  }
`;
