// Tetrahedral simplex lattice with hashed 3D gradients. All coordinates
// are in the rotating local frame, never screen-space or equirectangular UV.
export const noise = /* glsl */ `
uniform float seed;
vec3 hash3(vec3 p) {
  vec3 q = fract((p + seed)*vec3(.1031,.1030,.0973));
  q += dot(q,q.yxz+33.33);
  return fract((q.xxy+q.yxx)*q.zyx);
}
float corner(vec3 cell, vec3 r) {
  float k = max(.6-dot(r,r),0.);
  return k*k*k*k*dot(hash3(cell)*2.-1.,r);
}
float simplex(vec3 p) {
  vec3 i = floor(p+dot(p,vec3(1./3.)));
  vec3 r = p-i+dot(i,vec3(1./6.));
  vec3 s = step(r.yzx,r);
  vec3 a = min(s,1.-s.zxy), b = max(s,1.-s.zxy);
  return 32.*(corner(i,r)+corner(i+a,r-a+1./6.)+
    corner(i+b,r-b+1./3.)+corner(i+1.,r-.5));
}
float fbm(vec3 p) {
  float f = .56*simplex(p);
  p = p.yzx*2.07+vec3(3.,7.,-1.);
  f += .28*simplex(p);
  f += .14*simplex(p.zxy*2.13);
  #ifndef ECONOMY
    f += .07*simplex(p*4.29);
  #endif
  return f;
}
vec2 cells(vec3 p) {
  vec3 base = floor(p);
  vec2 nearest = vec2(5.);
  for(int z=-1;z<=1;z++) for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){
    vec3 id = base+vec3(x,y,z);
    vec3 d = p-id-(.16+.68*hash3(id));
    float l = dot(d,d);
    nearest.y = min(nearest.y,max(nearest.x,l));
    nearest.x = min(nearest.x,l);
  }
  return sqrt(nearest);
}
float basin(float r) {
  return -.7*(1.-smoothstep(.15,.39,r)) + .29*exp(-1900.*(r-.39)*(r-.39));
}
`;

export const marsDust = /* glsl */ `
vec3 dustLayer(vec3 base, vec3 p, float time, float amount) {
  float dust=smoothstep(.15,.55,fbm(p*5.+vec3(cos(time*.12),sin(time*.12),0.)));
  return mix(base,vec3(.68,.32,.14),.45*dust*amount);
}
`;
