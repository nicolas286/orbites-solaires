import { clamp, start, stop } from "./astronomy.js";

export class SimulationClock {
  ms = clamp(Date.now(), start, stop);
  // Procedural motion has no ephemeris. Keep it on the display timeline,
  // including when the same body moves between the atlas and the 3D view.
  effectSeconds = 0;
  speed = 1;
  last = null;

  setSpeed(speed) {
    this.speed = speed;
    this.last = null;
    if (speed === 1 || (speed && this.ms >= stop))
      this.ms = clamp(Date.now(), start, stop);
  }

  tick(t) {
    const elapsed = this.last === null ? 0 : clamp(t - this.last, 0, 180);
    if (this.speed) this.effectSeconds += elapsed / 1000;
    if (this.speed === 1) this.ms = Date.now();
    else this.ms += elapsed * this.speed;
    this.last = t;
    if (this.ms >= start && this.ms <= stop) return true;
    this.ms = clamp(this.ms, start, stop);
    this.speed = 0;
    return false;
  }
}
