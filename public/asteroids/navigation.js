import { fadeIn } from "../system/scatter.js";
import { BeltOverview, drawResonances } from "./distribution.js";
import { AU } from "../vectors.js";

const approachStart = 8, approachEnd = 14;

// Intersect the atlas pointer ray with the ecliptic. A nearly edge-on
// projection cannot distinguish the belt from the inner planets reliably.
export function pointsAtBelt(view, [sx, sy], x, y) {
  const { right, up, fwd, z } = view;
  if (Math.abs(fwd[2]) < .25) return false;
  const u = (x - sx)/(AU*z), v = (sy - y)/(AU*z);
  const t = -(u*right[2] + v*up[2])/fwd[2];
  const radius = Math.hypot(u*right[0] + v*up[0] + t*fwd[0],
    u*right[1] + v*up[1] + t*fwd[1]);
  return radius >= 2.2 && radius <= 3.2;
}

// The atlas remains in physical coordinates. Only the optional fly-through
// switches to illustrative distances, with no astronomical picking or ruler.
export class BeltNavigation {
  overview = new BeltOverview();
  blend = 0;
  distance = 0;
  flying = false;
  resonances = false;

  constructor(el, guide, view, redraw, traverse, reset) {
    this.tools = el("belt-tools");
    this.toggle = guide.querySelector('[data-f="belt-visible"]');
    this.toggle.addEventListener("change", redraw);
    this.view = view;
    this.travel = el("travel");
    this.travel.onclick = () => {
      if (this.blend || this.flying) return reset();
      this.flying = true;
      this.last = performance.now();
      traverse(approachEnd + 2);
    };
    this.lines = el("resonances");
    this.lines.onclick = () => {
      this.resonances = !this.resonances;
      this.lines.setAttribute("aria-pressed", String(this.resonances));
      redraw();
    };
    this.mode = el("science");
    this.mode.onclick = () => {
      const input = view.dialog.querySelector('[name="mode"]');
      input.value = view.settings.mode === "science" ? "immersive" : "science";
      input.dispatchEvent(new Event("change"));
      if (this.blend || this.flying) reset();
    };
  }

  select(active) {
    this.tools.hidden = !active;
    this.approaching = false;
    this.flying = false;
    this.distance = this.blend = 0;
  }

  get enabled() {
    return !this.tools.hidden || this.toggle.checked;
  }

  zoom(factor, ratio, overBand) {
    if (factor < 1 && ratio <= approachStart) {
      this.flying = false;
      this.approaching = this.blend > 0;
    }
    if (!this.blend && !this.flying) {
      this.approaching = factor > 1 && overBand && !this.travel.hidden;
    }
  }

  update(t, ratio, flat, literal, reduced, moving) {
    if (this.tools.hidden) return;
    const science = this.view.settings.mode === "science";
    const ready = this.view.engine?.belt?.ready && !this.view.engine.lost;
    if (this.mode.getAttribute("aria-pressed") !== String(science))
      this.mode.setAttribute("aria-pressed", String(science));
    const hide = flat || literal || science || !ready;
    if (this.travel.hidden !== hide) this.travel.hidden = hide;
    if (hide || moving || (this.blend && ratio <= approachStart)) this.approaching = false;
    this.blend = !hide && !moving && (this.flying || this.approaching)
      ? fadeIn(ratio, approachStart, approachEnd) : 0;
    if (this.flying && !reduced && this.blend) {
      this.distance += Math.min(60, Math.max(0, t-this.last))*.003*this.blend;
    }
    this.last = t;
    if (this.lines.hidden !== (this.blend > .5)) this.lines.hidden = this.blend > .5;
    const label = this.blend || this.flying ? "Vue globale" : "Traverser";
    if (this.travel.textContent !== label) this.travel.textContent = label;
    this.depth = this.distance + 14 * Math.max(0, Math.log(ratio/approachStart));
  }

  draw(ctx, atlas, frame) {
    const active = !this.tools.hidden;
    const drawn = active && atlas && this.view.engine.drawBelt(ctx, {
      ...frame, travel: this.depth, blend: this.blend, opacity: this.resonances ? .52 : 1,
    });
    if (!drawn) this.overview.draw(ctx, frame.view, frame.center, frame.ms, active ? 1 : .65);
    if (active && this.resonances && !this.lines.hidden) drawResonances(ctx, frame.view, frame.center);
  }
}
