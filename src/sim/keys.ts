/** Turns on/off keys into analogue controls. Pure, so headless tests press the same keys the browser does. */
import { approach } from './math.ts';
export interface KeyState { left: boolean; right: boolean; gas: boolean; brake: boolean; rear: boolean; hard: boolean }
export class KeyShaper {
  s = 0; t = 0; f = 0; r = 0; private held = 0; private dir = 0;
  clear() { this.s = this.t = this.f = this.r = this.held = 0; }
  update(k: KeyState, dt: number, abs: boolean) {
    // A short tap is a small correction; holding the key builds towards full lean ever faster.
    const dir = (k.right ? 1 : 0) - (k.left ? 1 : 0); this.held = dir !== 0 && dir === this.dir ? this.held + dt : 0; this.dir = dir;
    const against = dir !== 0 && dir * this.s < 0;
    // Pro has no lean limit, so plain keys stop at what the tyres usually have; Shift adds the rest, as it does for the brake.
    this.s = approach(this.s, dir * (abs || k.hard ? 1 : 0.8), dt * (abs ? 1 : 0.8) * (dir === 0 ? 3 : against ? 4.5 : 0.9 + Math.min(1.9, this.held * 6)));
    // Fingers are switches but a wrist is not: roll on and off, so tapping gives part throttle instead of a rocking bike.
    this.t = approach(this.t, k.gas ? 1 : 0, dt * (k.gas ? 2.6 : k.brake ? 9 : 3.2));
    // Brake: a tap is a light squeeze for settling the bike, holding squeezes on to firm, Shift grabs all of it. It comes off over a sixth of a second, so tapping trails it into the corner.
    const most = k.hard ? 1 : abs ? 0.85 : 0.62; this.f = approach(this.f, k.brake ? most : 0, dt * (k.brake ? (k.hard ? 6 : this.f < 0.3 ? 4 : 3.1) : 6));
    this.r = approach(this.r, k.rear ? 0.8 : k.brake ? (abs ? 0.3 : 0.1) : 0, dt * 6);
  }
}
