import { AU } from "./vectors.js";
import { beltScale } from "./asteroids/distribution.js";
import { available, byId, groupOf, readOrbits } from "./astronomy.js";

// One zoom step (×2.75) from the belt reveals the named asteroids. The
// moon systems retain their own threshold, with fly-through still at ×8.
export const asteroidScale = (width,height) => 2.5 * beltScale(width,height);
export const detailScale = (width,height,body) => body?.tno || body?.comet ? 0 :
  body?.asteroid ? asteroidScale(width,height) : 6 * beltScale(width,height);

// Conservative bounds in km, including distant Himalia and Phoebe.
const reach = [[399,420000],[499,25000],[599,15000000],[699,16000000],
               [799,620000],[899,10000000]];

export class DetailGroups {
  active = new Set();
  loading = new Set();
  failed = new Set();

  constructor(redraw, loadAtlas, unavailable) {
    this.redraw = redraw;
    this.loadAtlas = loadAtlas;
    this.unavailable = unavailable;
  }

  require(key) {
    this.active.add(key);
    if (available.has(key) || this.loading.has(key) || this.failed.has(key)) return;
    this.loading.add(key);
    this.loadAtlas(key);
    readOrbits(key).catch(()=>{
      this.failed.add(key);
      this.unavailable(key);
    }).finally(()=>{
      this.loading.delete(key);
      this.redraw();
    });
  }

  update(view) {
    const previous=this.active;
    this.active=new Set();
    this.collect(view);
    this.changed=this.active.size!==previous.size || [...this.active].some(key=>!previous.has(key));
  }

  collect({scale,width,height,project,target,origin,request,closeUp,belt,blend,normal,moving,kuiper,comets}) {
    this.visible = scale>=detailScale(width,height);
    this.asteroidsVisible = scale>=asteroidScale(width,height);
    // Keep an already tracked centre valid when flying through a wide view.
    for(const body of [target, origin]) {
      if(body?.moon || body?.asteroid || body?.tno || body?.comet) this.active.add(groupOf(body));
    }
    if (request) {
      if (scale>=detailScale(width,height,request)) this.require(groupOf(request));
      return;
    }
    if (kuiper) this.require("kuiper");
    if (comets) return this.require("comets");
    if (!this.asteroidsVisible) return;
    if (this.visible && target.id===999) return this.require(999);
    if (closeUp || moving) {
      if (this.visible && target.sats.length && target.id!==10) this.require(target.id);
      return;
    }
    if (blend>.5) return;
    if (this.visible) for (const [id,radius] of reach) {
      const [x,y]=project(byId[id].xyz);
      const margin=radius*scale+12;
      if (x>=-margin && x<=width+margin && y>=-margin && y<=height+margin) this.require(id);
    }
    if (!belt || (target.id!==10 && !target.asteroid && this.active.has(target.id))) return;
    const [x,y]=project([0,0,0]);
    // The projected belt lies inside a disk, outside its foreshortened
    // inner edge. Skip both empty space and the inner planetary system.
    const nearest=Math.hypot(Math.max(-x,x-width,0),Math.max(-y,y-height,0));
    const farthest=Math.hypot(Math.max(x,width-x),Math.max(y,height-y));
    if (nearest<=4.2*AU*scale && farthest>=1.55*AU*scale*Math.abs(normal))
      this.require("belt");
  }
}
