import { cross, dot, unit } from "./vectors.js";

// JPL Horizons record IDs. Radii in km, simplified spin in days.
// Unknown rotation for C/2014 UN271: keep a fixed reference orientation.
export const comets = [
  [90000030, "Halley", "1P", 5, 2.2, [1.50, .78, .82]],
  [90002259, "Hale-Bopp", "C/1995 O1", 37, 11.35 / 24, [1.12, .91, .98]],
  [90004313, "Bernardinelli–Bernstein", "C/2014 UN271", 68.5, Infinity, [1.06, .95, .99]],
].map(([id, name, designation, r, rot, shape]) => ({
  id, number:id, name, designation, r, rot, shape, parent:10, kind:"comet", comet:true,
  color:"#88efda", traceOnly:designation !== "1P",
}));

// A long-period comet can have a formally unbound heliocentric osculating
// solution. Draw its actual JPL arc over the simulator interval instead.
export function drawCometArc(ctx, body, project) {
  const data = body.vectors;
  ctx.save();
  ctx.strokeStyle = "#88efdaa6";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  // 8-day samples from 2024-12-01 TDB. Omit the interpolation margins.
  for (let i = 4 * 6; i < data.length - 4 * 6; i += 6) {
    const [x,y] = project(data.subarray(i,i+3));
    ctx.lineTo(x,y);
  }
  ctx.stroke();
  ctx.restore();
}

// Atlas glyphs use the same anti-solar and trailing directions as the 3D
// outflow. Their projected length is symbolic, just like the enlarged dots.
export function drawCometSymbol(ctx, body, x, y, r, view) {
  const away = unit(body.rel);
  const trail = cross(away,body.orbit.N);
  const project = (v, size) => [dot(v,view.right)*size, -dot(v,view.up)*size];
  const [dx,dy] = project(away, r*10);
  const [tx,ty] = project(trail,r*4);
  ctx.save();
  ctx.translate(x,y);
  ctx.globalCompositeOperation = "lighter";
  ctx.lineCap = "round";
  function stream(u,v,bendX,bendY,color,width) {
    const grad = ctx.createLinearGradient(0,0,u,v);
    grad.addColorStop(0,color+"91");
    grad.addColorStop(.52,color+"40");
    grad.addColorStop(1,color+"00");
    ctx.strokeStyle = grad;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(0,0);
    ctx.quadraticCurveTo(bendX,bendY,u,v);
    ctx.stroke();
  }
  stream(dx*.65+tx,dy*.65+ty,dx*.46,dy*.46,"#ffd7a1",r*1.35);
  stream(dx,dy,dx*.5,dy*.5,"#78bfff",r*.86);
  stream(dx,dy,dx*.5,dy*.5,"#b2f6ff",r*.28);
  const glow = ctx.createRadialGradient(0,0,0,0,0,r*3.1);
  glow.addColorStop(0,"#a4fffed9");
  glow.addColorStop(.4,"#5dfdea53");
  glow.addColorStop(1,"#5dfdea00");
  ctx.fillStyle = glow;
  ctx.fillRect(-r*3.1,-r*3.1,r*6.2,r*6.2);
  ctx.restore();
}
