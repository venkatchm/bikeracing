/**
 * A rider with human limits on a keyboard: decides 7 times a second, on what they saw 150 ms ago, with four on/off keys.
 * They look further ahead than the autopilot by their own delay plus half a key ramp, as people do.
 * Added after a real-time browser playtest showed falls the 240 Hz autopilot could never cause.
 */
import { DT, type BikeInput } from '../src/sim/bike.ts'; import { KeyShaper, type KeyState } from '../src/sim/keys.ts'; import { Rider } from '../src/sim/rider.ts';
import { PRESETS, Session, lineFor, type Start } from '../src/sim/session.ts'; import { Track } from '../src/sim/track.ts'; import { approach } from '../src/sim/math.ts'; import { CRASHES } from '../src/sim/bike.ts';
export const HUMAN = { periodS: 0.14, delayS: 0.15, look: 0.55, gain: 0.6, lead: 0.35, width: 0.75 };
export class HumanKeys {
  keys: KeyState = { left: false, right: false, gas: false, brake: false, rear: false, hard: false }; shaper = new KeyShaper(); presses = 0; private k = 0; private seen: BikeInput[] = []; private up = false; private dn = false; private r: Rider;
  constructor(r: Rider) { this.r = r; }
  step(s: Session): BikeInput {
    const every = Math.round(HUMAN.periodS / DT), lag = Math.round(HUMAN.delayS / DT); this.up = this.dn = false;
    if (this.k % 6 === 0) { this.seen.push(this.r.control(s.bike)); if (this.seen.length > lag / 6 + 1) this.seen.shift(); }
    if (this.k++ % every === 0) { const o = this.seen[0], h = this.shaper, k = this.keys, d = o.steer - h.s, n = { ...k, right: d > 0.1 || (k.right && d > -0.05), left: d < -0.1 || (k.left && d < 0.05), brake: o.brakeF > h.f + 0.05 || (o.brakeF > 0.02 && k.brake && o.brakeF > h.f - 0.15), gas: o.brakeF < 0.02 && (o.throttle > h.t - 0.08 || (k.gas && o.throttle > 0.5)) }; for (const q of Object.keys(k) as (keyof KeyState)[]) if (n[q] && !k[q]) this.presses++; this.keys = n; if (!s.assists.autoShift) { this.up = s.bike.st.rpm > 15300 && s.bike.st.gear < 6; this.dn = s.bike.st.rpm < 9200 && s.bike.st.gear > 1; } }
    this.shaper.update(this.keys, DT, s.assists.abs); const h = this.shaper; return { steer: h.s, throttle: h.t, brakeF: h.f, brakeR: h.r, up: this.up, down: this.dn };
  }
}
/** The same delays and decision rate on a gamepad: thumbs move at a finite speed towards what the rider last decided. */
export class HumanStick {
  private k = 0; private seen: BikeInput[] = []; private to: BikeInput = { steer: 0, throttle: 0, brakeF: 0, brakeR: 0, up: false, down: false }; private at = { steer: 0, throttle: 0, brakeF: 0 }; private r: Rider;
  constructor(r: Rider) { this.r = r; }
  step(s: Session): BikeInput {
    const lag = Math.round(HUMAN.delayS / DT), a = this.at; let up = false, down = false;
    if (this.k % 6 === 0) { this.seen.push(this.r.control(s.bike)); if (this.seen.length > lag / 6 + 1) this.seen.shift(); }
    if (this.k++ % Math.round(HUMAN.periodS / DT) === 0) { this.to = this.seen[0]; if (!s.assists.autoShift) { up = s.bike.st.rpm > 15300 && s.bike.st.gear < 6; down = s.bike.st.rpm < 9200 && s.bike.st.gear > 1; } }
    a.steer = approach(a.steer, this.to.steer, 5 * DT); a.throttle = approach(a.throttle, this.to.throttle, (this.to.throttle > a.throttle ? 4 : 8) * DT); a.brakeF = approach(a.brakeF, this.to.brakeF, 6 * DT);
    return { ...a, brakeR: 0, up, down };
  }
}
export interface HumanRun { stick?: boolean; preset: keyof typeof PRESETS; pace: number; seed: number }
export function rideHuman(t: Track, c: HumanRun, laps = 2, start: Start = { kind: 'flying' }) {
  const s = new Session(t, PRESETS[c.preset], start, laps), rider = new Rider(t, lineFor(t), { pace: c.pace, noise: 0.6, seed: c.seed, look: HUMAN.look, gain: HUMAN.gain, lead: HUMAN.lead, width: HUMAN.width }), h = c.stick ? new HumanStick(rider) : new HumanKeys(rider); const falls: { t: number; s: number; v: number; kind: string }[] = []; let max = 0, off = 0;
  for (let k = 0; k < 240 * 170 * laps && !s.finished; k++) { s.step(h.step(s)); const st = s.bike.st; if (!st.crash) max = Math.max(max, Math.abs(st.lean)); if (!st.crash && Math.abs(st.n) > t.hw + 1.2) off++; for (const e of s.takeEvents()) if (e.type === 'crash') falls.push({ t: +s.time.toFixed(1), s: Math.round(st.s), v: Math.round(st.vx * 3.6), kind: e.kind }); }
  return { ...c, finished: s.finished, falls, laps: s.timing.laps.map((l) => ({ time: +l.time.toFixed(2), valid: l.valid, why: l.reasons })), maxLeanDeg: Math.round(max * 57.3), offS: +(off * DT).toFixed(1), run: s.exportRun(`human ${c.preset} pace ${c.pace} seed ${c.seed}`) };
}
