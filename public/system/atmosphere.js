// Visual thicknesses in equatorial radii. The mesh bounds both the low
// aerosol layer and the much fainter upper haze, including on the atlas.
export const airRadius = (id) => id === 606 ? 1.064 : id === 399 ? 1.028 : 1.035;

// Keep the same linear-light response on the sphere and on terrain tiles.
export const surfaceLight = /* glsl */ `
vec3 surfaceLight(vec3 base, float lit, float shade, float spec, float visible) {
  return base*gain*((fillLight?.3:.006)+(lit*1.19*shade+.025)*visible)+spec*visible;
}
`;

// Two exponential density profiles. The phase functions use the angle
// between incoming sunlight and the ray towards the observer. Coefficients
// are illustrative, tuned for the exposure of each map in linear RGB.
export const aerial = /* glsl */ `
  vec3 airLight(float day, float phase, float low, float high) {
    float rayleigh = .75 * (1. + phase * phase);
    // Henyey-Greenstein phase with g = .76, capped near the solar disc.
    float q = max(.0576, 1.5776 - 1.52 * phase);
    float forward = min(12., .4224 * inversesqrt(q*q*q));
    float upperSun = smoothstep(-.19, .23, day);
    float lowerSun = smoothstep(-.085, .26, day);
    #if BODY == 399
      float twilight = exp(-abs(day + .018) * 19.);
      vec3 upper = vec3(.065,.32,1.) * (.68 * rayleigh + .045 * forward);
      vec3 lower = vec3(1.,.86,.68) * (.17 + .068 * forward);
      lower += vec3(.62,.12,.018) * twilight * 3.;
    #elif BODY == 499
      vec3 upper = vec3(.46,.19,.09) * (.43 * rayleigh);
      vec3 lower = mix(haze,vec3(.29,.56,1.),smoothstep(.85,1.,phase)) * (.34 + .085 * forward);
    #elif BODY == 606
      vec3 upper = vec3(.12,.38,.82) * (.36 * rayleigh + .068 * forward);
      vec3 lower = haze * (.74 + .26 * forward);
    #elif BODY == 299
      vec3 upper = vec3(.84,.72,.56) * (.39 * rayleigh + .095 * forward);
      vec3 lower = haze * (.58 + .17 * forward);
    #elif BODY == 801
      vec3 upper = haze * (.12 * rayleigh);
      vec3 lower = haze * (.09 + .02 * forward);
    #else
      vec3 upper = mix(haze,vec3(.24,.51,.89),.48) * (.29 * rayleigh + .046 * forward);
      vec3 lower = haze * (.37 + .092 * forward);
    #endif
    return upper * (high * upperSun) + lower * (low * lowerSun);
  }

  vec3 throughAir(vec3 color, float mu, float day, vec3 v, float sun) {
    // A grazing ray looks through more air. Bound the path at the horizon
    // instead of dividing by a vanishing cosine.
    float high = .016 + .984 * exp(-6.8 * mu);
    float low = exp(-12. * mu);
    float transmission = 1. - .48 * high - .27 * low;
    #if BODY == 606
      // The blue layer is mostly visible beyond the dense amber veil.
      high *= .19;
      low = exp(-7. * mu);
    #endif
    return color * transmission + sun * airLight(day, dot(-v,sunlight), low, high);
  }
`;

// Only the sky outside the opaque disc reaches this back-face shader.
// Inverse-transform the ray to unit-sphere coordinates for oblate planets.
// Clamp the closest point to the eye when the camera is inside the shell.
export const limb = /* glsl */ `
  uniform mat3 normalMatrix;
  vec4 limbLight(vec3 v) {
    vec3 back = normalize(local) * OUTER;
    vec3 ray = v * normalMatrix * OUTER;
    float metric = length(ray);
    ray /= metric;
    float mid = max(0.,-dot(back,ray));
    float span = 2. * mid;
    if (!isOrthographic) span = min(span, length(cameraPosition-world) * metric);
    float distanceToPeak = min(mid,span);
    vec3 peak = back + distanceToPeak * ray;
    float h = max(0.,length(peak)-1.);
    vec3 n = normalize(normalMatrix * peak);
    // Higher layers see the Sun below the local surface horizon.
    float day = dot(n,sunlight) + .78 * sqrt(2. * h);
    float phase = dot(-v,sunlight);
    #if BODY == 606
      float low = exp(-h * 58.);
      float layer = (h-.034) / .012;
      float high = .19 * low + .75 * exp(-layer*layer);
      float alpha = min(1.,low * 1.42 + high * .55);
    #else
      #if BODY == 399
        const float falloff = 158.;
      #elif defined(GIANT)
        const float falloff = 195.;
      #else
        const float falloff = 132.;
      #endif
      float high = exp(-h * falloff);
      float low = high * high * high;
      float alpha = sqrt(high);
    #endif
    float edge = 1. - smoothstep(.74,1.,h / (OUTER-1.));
    float path = smoothstep(0.,.16,span);
    vec3 sampleAt = world + (mat3(transpose(viewMatrix)) * v) * (distanceToPeak / metric);
    vec3 color = airLight(day,phase,low,high);
    if (!isOrthographic && phase > .96) {
      // Forward scattering near sunrise. Measure the angular separation
      // along and across the actual tangent, even inside the outer shell.
      vec3 center = normalize(mat3(viewMatrix) * (bodyFrame.xyz - cameraPosition));
      float radius = length(cross(center,v));
      vec3 delta = v + sunlight;
      float along = dot(delta,cross(n,v)) / max(.012,radius);
      float above = dot(delta,n);
      float width = .005 + .053 * radius;
      float separation = above / width;
      float arc = exp(-8. * along*along - separation*separation);
      arc *= smoothstep(.96,.995,phase) * smoothstep(.012,.065,radius);
      // A low, dense strip and a longer, cooler upper fringe. The last
      // light in the upper layers persists after the direct disc sets.
      #if BODY == 399
        vec3 lowerTint = vec3(1.,.145,.009);
        vec3 upperTint = vec3(.22,.54,1.);
      #elif BODY == 499
        vec3 lowerTint = vec3(.25,.55,1.);
        vec3 upperTint = vec3(1.,.41,.15);
      #else
        vec3 lowerTint = haze;
        vec3 upperTint = mix(haze,vec3(.42,.64,1.),.36);
      #endif
      float dense = smoothstep(.08,.58,high);
      color *= 1. - arc * dense * .88;
      color += arc * (lowerTint * 7. * high + upperTint * 1.25 * (1.-dense));
      alpha += (1.-alpha) * arc * .78;
    }
    color *= eclipse(sampleAt);
    return vec4(color, alpha * edge * path);
  }
`;
