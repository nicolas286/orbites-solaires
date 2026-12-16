import { shadowGLSL } from "../system/eclipses.js";
import { aerial, limb } from "../system/atmosphere.js";
// Lighting is evaluated in linear RGB in view space. All distances in
// the Earth renderer are expressed in equatorial radii.
export const vertex = /* glsl */ `
  varying vec3 world, local;
  #ifdef LAND
    uniform sampler2D terrain;
  #endif
  varying vec2 coord;
  varying vec3 eye, pole, east;
  void main() {
    coord = uv;
    local = position;
    vec3 displaced = position;
    #ifdef LAND
      // Blue Marble topography, linear 0–6400 m. Smooth below the mesh scale.
      float h = (1. - textureLod(terrain, uv, 2.).a) * (255. / 127.);
      displaced *= 1. + h * (6.4 / 6378.137);
    #endif
    vec4 p = modelViewMatrix * vec4(displaced, 1.);
    world = (modelMatrix * vec4(displaced,1.)).xyz;
    eye = -p.xyz;
    pole = normalMatrix * normal;
    east = normalMatrix * vec3(position.z, 0., -position.x);
    gl_Position = projectionMatrix * p;
  }
`;

const shared = shadowGLSL + /* glsl */ `
  varying vec3 world, local;
  varying vec2 coord;
  varying vec3 eye, pole, east;
  uniform vec3 sunlight;
  uniform sampler2D clouds;
  uniform bool showClouds, atmosphere, fillLight;
  uniform float drift;
  vec3 viewer() {
    return isOrthographic ? vec3(0.,0.,1.) : normalize(eye);
  }
  float coverage(vec2 uv) {
    // Smooth zonal drift. Derivatives stay continuous at the date line.
    float lat = (uv.y - 0.5) * 3.14159265;
    float jet = 0.011 * sin(5. * lat + drift) + 0.008 * cos(9. * lat - 2. * drift);
    uv.x -= drift / 6.2831853 + jet * cos(lat);
    return smoothstep(0.035, 0.94, texture2D(clouds, uv).r);
  }
  vec2 sunOffset(vec3 n,vec3 e,float day) {
    vec2 dir = vec2(dot(e,sunlight),dot(cross(n,e),sunlight));
    vec2 metric = vec2(6.2831853 * max(.08,sin(coord.y * 3.14159265)),3.14159265);
    return dir * (10./6378.) / (metric * max(day,.12));
  }
` + aerial;

const output = /* glsl */ `
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export const surface = shared + /* glsl */ `
  uniform sampler2D dayMap, night, terrain;
  uniform bool cities;
  void main() {
    vec3 n = normalize(pole);
    vec3 v = viewer();
    vec3 e = normalize(east);
    vec3 north = cross(n, e);
    vec3 info = texture2D(terrain, coord).rgb;
    float water = smoothstep(0.18, 0.9, info.b);
    vec2 slope = (info.rg - vec2(128./255.)) * 2.7;
    vec3 relief = normalize(n + (e*slope.x + north*slope.y) * (1.-water));
    float day = dot(n, sunlight);
    float mu = clamp(dot(n, v), 0., 1.);
    float visibility = eclipse(world);
    float sun = smoothstep(-0.075, 0.08, day)*visibility;
    float diffuse = max(dot(relief, sunlight), 0.);
    float shadow = 0.;
    if (showClouds) {
      // Project towards the light onto the cloud shell, 10 km above sea level.
      shadow = coverage(coord + sunOffset(n,e,day));
    }
    vec3 albedo = texture2D(dayMap, coord).rgb;
    albedo *= mix(vec3(1.), vec3(.22,.48,.72), water);
    vec3 halfVector = normalize(sunlight + v);
    float gloss = max(0., dot(n, halfVector));
    float fresnel = .023 + .977 * pow(1. - mu, 5.);
    float specular = water * fresnel * (20. * pow(gloss, 240.) + 2.8 * pow(gloss, 35.));
    float ambient = fillLight ? .32 : .003;
    vec3 direct = albedo * (1.18 * diffuse + .07) + vec3(1.,.94,.83) * specular;
    vec3 color = ambient * albedo + direct * sun * (1.-.62 * shadow);
    if (cities && day < 0.) {
      vec3 lights = texture2D(night, coord).rgb;
      float dark = 1. - smoothstep(-.20, 0., day);
      color += max(vec3(0.), lights - vec3(.005)) * vec3(2.2,1.66,1.15) * dark;
    }
    if (atmosphere) color = throughAir(color,mu,day,v,visibility);
    gl_FragColor = vec4(color, 1.);
` + output;

export const weather = shared + /* glsl */ `
  void main() {
    vec3 n = normalize(pole), v = viewer();
    float day = dot(n, sunlight);
    float mu = max(0., dot(n, v));
    float visibility = eclipse(world);
    float lit = smoothstep(-.095, .08, day)*visibility;
    float cover = coverage(coord);
    #ifndef ECONOMY
      // Sample the sunward flank of the same drifting cloud bank.
      float ahead = coverage(coord + .65 * sunOffset(n,normalize(east),day));
      lit *= clamp(1. + .85 * (cover-ahead), .52, 1.42);
    #endif
    vec3 light = vec3(1.,.98,.96);
    if (atmosphere) light = mix(vec3(1.45,.42,.13),light,smoothstep(-.055,.15,day));
    vec3 color = vec3(fillLight ? .26 : .004) + light * lit * (.16 + .97 * pow(max(day,0.),.65));
    if (atmosphere) color = throughAir(color,mu,day,v,visibility);
    gl_FragColor = vec4(color, .94 * cover);
` + output;

export const halo = shared + limb + /* glsl */ `
  void main() {
    gl_FragColor = limbLight(viewer());
` + output;
