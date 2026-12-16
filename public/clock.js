import { clamp, start, stop } from "./astronomy.js";

export class SimulationClock {
  ms = clamp(Date.now(), start, stop);
  speed = 1;
  last = null;

  setSpeed(speed) {
    this.speed = speed;
    this.last = null;
    if (speed === 1 || (speed && this.ms >= stop))
      this.ms = clamp(Date.now(), start, stop);
  }

  tick(t) {
    if (this.speed === 1) this.ms = Date.now();
    else if (this.speed && this.last !== null)
      this.ms += clamp(t - this.last, 0, 180) * this.speed;
    this.last = t;
    if (this.ms >= start && this.ms <= stop) return true;
    this.ms = clamp(this.ms, start, stop);
    this.speed = 0;
    return false;
  }
}
