import { clamp, RAD, plus, mul, dot, unit, cross } from "../vectors.js";
import { basis, config, minAltitudeKm } from "../system/profiles.js";
import { focal, turn } from "../earth/camera.js";
import { pickSurface, lockSurface } from "./target.js";

// Distances in metres, except the polar ratio and the orbital handover in radii.
function surfaceFrame(id){
  const {radius,polar,atlas}=config({id});
  return {id,radius:radius*1000,polar:polar/radius,east:0,north:0,
    clearance:minAltitudeKm*1000,...atlas};
}
export const mars = {
  ...surfaceFrame(499), path:"melas", east:-4515300, north:-591400,
  size:32768,
};
const frames={499:mars,301:surfaceFrame(301)};

function toWorld(axes, v) {
  return plus(plus(mul(axes[0],v[0]),mul(axes[1],v[1])),mul(axes[2],v[2]));
}

// Keep one geographic target across wheel events, inertia and LOD changes.
export class Descent {
  reset() {
    this.target = null;
  }

  update(view, before, after, dx, dy, height, terrain, oldX, oldY) {
    const zoomingIn=after<before;
    if (!zoomingIn && after!==before) this.reset();
    if (!zoomingIn && (!this.target || before>1+view.region.limit)) return;
    if (view.tour) return;
    const elevation=p=>terrain?.elevation(p) ?? 0;
    if (!this.target) {
      this.target=pickSurface(view,before,oldX,oldY,height,elevation);
      if (!this.target) return;
      this.initialHeight=elevation(this.target);
    }
    view.altitude=(after-1)*view.region.radius;
    const sample=terrain?.detailed ? elevation : ()=>this.initialHeight;
    lockSurface(view,this.target,after,dx,dy,height,sample);
    view.locate();
  }
}

// The frame is stored on the rotating body. Transporting its three vectors
// avoids longitude jumps, including when dragging straight across a pole.
export class SurfaceFlight {
  tilt = 0;
  orient = false;
  constructor(site,id=499) {
    this.region=frames[id];
    this.status="Relief "+this.region.relief;
    this.altitude = this.region.clearance;
    this.tour = !!site;
    const lon = site ? site[1]*RAD : 0;
    const lat = site ? site[2]*RAD : 0;
    const c = Math.cos(lat);
    this.fwd = [c*Math.cos(lon),Math.sin(lat),-c*Math.sin(lon)];
    this.right = [-Math.sin(lon),0,-Math.cos(lon)];
    this.up = cross(this.fwd,this.right);
    this.locate();
  }

  static capture(body, ms, view, altitude) {
    const flight = new SurfaceFlight(null,body.id);
    const axes = basis(body,ms);
    for (const key of ["fwd","right","up"]) flight[key] = axes.map(a=>dot(view[key],a));
    flight.altitude = altitude;
    flight.locate();
    return flight;
  }

  locate() {
    this.lon = Math.atan2(-this.fwd[2],this.fwd[0]);
    this.lat = Math.asin(clamp(this.fwd[1],-1,1));
    this.x = this.lon*this.region.radius - this.region.east;
    this.y = this.region.north - this.lat*this.region.radius;
    const east = [-Math.sin(this.lon),0,-Math.cos(this.lon)];
    this.heading = Math.atan2(dot(this.up,east),dot(this.right,east));
  }

  pose(body, ms) {
    const axes = basis(body,ms);
    return { right:toWorld(axes,this.right), up:toWorld(axes,this.up), fwd:toWorld(axes,this.fwd) };
  }

  rotate(angle) {
    this.right = unit(plus(mul(this.right,Math.cos(angle)),mul(this.up,-Math.sin(angle))));
    this.up = cross(this.fwd,this.right);
  }

  get angle() {
    const top=this.region.limit*this.region.radius;
    return clamp(this.tilt,0,75)*RAD*clamp((top-this.altitude)/(top-this.region.clearance),0,1);
  }

  drag(dx, dy, height, shift) {
    if (this.orient || shift) {
      this.rotate(-dx*3/height);
      this.tilt = clamp(this.tilt+dy*95/height,0,75);
    } else {
      const step = this.altitude/(this.region.radius*focal(height));
      const c = Math.max(.32,Math.cos(this.angle));
      turn(this,-dx*step/c,dy*step/(c*c));
    }
    this.locate();
  }
}
