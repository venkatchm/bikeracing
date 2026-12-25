/** Autopilot: drives the same inputs a player has. Used for headless laps, the rookie assists and replays of the cool-down lap. */
import * as dm from './dmath.ts';
import { G, clamp, mod, wrapAngle, makeRng } from './math.ts';
import { PIT, type Track } from './track.ts';
import type { RaceLine } from './raceline.ts';
import { type Bike, type BikeInput, NO_INPUT, P, engineTorque, leverFor } from './bike.ts';

export interface RiderOptions { pace?: number; lineOffset?: number; noise?: number; seed?: number; /** Seconds of road preview for steering. */ look?: number; /** Correction strength; a rider who reacts late must correct more gently. */ gain?: number; /** Seconds ahead the rider pictures the bike, from its present turn, to make up for their own lag. */ lead?: number; /** 1 uses the whole road; less leaves room at the edges. */ width?: number }

export class Rider {
  pace: number; lineOffset: number; noise: number; look: number; gain: number; lead: number; width: number; /** Furthest the rider will stray from their line, metres. */ offMax = 2.5;
  private rng: () => number; private w = 0; private w2 = 0; private k = 0; private pit = false;
  readonly track: Track; readonly line: RaceLine;
  constructor(track: Track, line: RaceLine, o: RiderOptions = {}) {
    this.track = track; this.line = line;
    this.pace = o.pace ?? 0.95; this.lineOffset = o.lineOffset ?? 0; this.noise = o.noise ?? 0; this.look = o.look ?? 0.36; this.gain = o.gain ?? 1; this.lead = o.lead ?? 0; this.width = o.width ?? 1; this.rng = makeRng(o.seed ?? 1);
  }
  /** Steering input that holds the racing line. */
  steer(b: Bike) {
    const st = b.st, t = this.track, v = Math.max(st.vx, 3);
    const la = st.s + v * this.look, off = clamp(this.lineOffset + this.w * this.noise, -this.offMax, this.offMax);
    // Leaving the box: follow the pit lane to where it joins the track before taking the racing line.
    const rel = t.rel(st.s), pc = t.pitCentre(rel);
    if (pc !== null && st.n > t.hw + 2 && rel > -100) this.pit = true; if (pc === null || rel > PIT.exitB - 25) this.pit = false;
    const want = (s: number) => this.pit ? t.pitCentre(Math.min(t.rel(s), PIT.exitB)) ?? 2 : clamp(t.at(this.line.n, s) * this.width + off, -t.hw + 0.5, t.hw - 0.5);
    let s = st.s, n = st.n, course = st.yaw + dm.atan2(st.vy, v);
    if (this.lead > 0) { const T = this.lead, turn = ((G * dm.tan(clamp(st.lean, -1, 1))) / v) * T; n += v * T * dm.sin(wrapAngle(course + turn / 2 - t.headingAt(s + v * T * 0.5))); s = mod(s + v * T, t.length); course += turn; }
    const e = want(s) - n, slope = (want(s + 6) - want(s - 6)) / 12, eh = wrapAngle(t.headingAt(s) + slope - course);
    // Close lateral error with a bounded approach angle, so a big error never becomes a panic lean.
    const lim = clamp(2.2 / v, 0.03, 0.2), aim = clamp(e * clamp(1.6 / v, 0.015, 0.12) * this.gain, -lim, lim);
    const kap = (this.pit ? 0 : t.at(this.line.curv, la)) + ((eh + aim) * 1.9 * this.gain) / (v * 0.85 + 3);
    const lean = dm.atan((v * v * kap) / G);
    return clamp(lean / Math.max(0.02, b.maxLean()), -1, 1);
  }
  /** Deceleration (m/s^2) needed now to meet every speed target ahead. */
  requiredDecel(b: Bike, pace = this.pace) {
    pace *= b.paceK;
    const st = b.st, t = this.track, v = st.vx, N = t.count, i0 = Math.floor(st.s / t.ds);
    let need = -99;
    for (let k = 2; k < 200; k += 2) {
      const d = k * t.ds - v * 0.12; if (d < 1) continue;
      const u = this.line.speed[mod(i0 + k, N)] * pace; need = Math.max(need, (v * v - u * u) / (2 * d) - 0.0009 * v * v);
      if (d > (v * v) / 14 + 20) break;
    }
    // Going downhill the brakes also have to hold the bike against gravity.
    const down = (t.at(t.elev, st.s - 3) - t.at(t.elev, st.s + 3)) / 6; return need > 0 ? need + G * Math.max(0, down) : need;
  }
  control(b: Bike): BikeInput {
    const st = b.st, v = st.vx;
    if (st.crash) return { ...NO_INPUT };
    if (++this.k % 24 === 0) { this.w += (this.rng() * 2 - 1 - this.w) * 0.12; this.w2 += (this.rng() * 2 - 1 - this.w2) * 0.1; }
    const steer = this.steer(b), need = this.requiredDecel(b, this.pace * (1 + this.w2 * 0.05 * this.noise));
    const tgt = this.line.speed[Math.floor(mod(st.s + v * 0.1, this.track.length) / this.track.ds) % this.track.count] * this.pace * b.paceK * (1 + this.w2 * 0.05 * this.noise);
    let throttle = 0, brakeF = 0, brakeR = 0;
    if (need > 3.2 || v > tgt + 3) {
      const lk = Math.min(1, Math.abs(st.lean) / 0.95), lean = 1 - 0.8 * lk * lk; brakeF = Math.min(leverFor(Math.max(need, (v - tgt) * 1.5) * 0.95), lean * 0.85); brakeR = brakeF * 0.3;
      // Without ABS the hand has to know: trail the brake off as lean uses up the grip and the rear goes light.
      if (!b.assists.abs) { const c = Math.min(1, dm.tan(Math.min(1.2, Math.max(Math.abs(st.lean), Math.abs(st.leanCmd)))) / Math.min(st.muF, st.muR)); brakeF = Math.min(brakeF, leverFor(G * (P.a / P.h) * Math.max(0.04, 0.8 - c))); brakeR = 0; }
    }
    else {
      // Throttle discipline: feed drive in only as the bike is picked up, so the front keeps enough load to steer.
      const corner = Math.min(1, dm.tan(Math.min(1.2, Math.max(Math.abs(st.lean), Math.abs(st.leanCmd)))) / Math.min(st.muF, st.muR));
      const allow = G * (P.b / P.h) * Math.max(0.05, 0.98 - corner) + 0.0009 * v * v;
      const full = (engineTorque(st.rpm) * P.ratios[st.gear - 1]) / P.rr / P.m;
      throttle = Math.min(clamp((tgt - v) * 0.35 + 0.25, 0, 1) * (need > 0.5 ? 0.35 : 1), clamp(allow / full, 0, 1));
    }
    return { steer, throttle, brakeF, brakeR, up: false, down: false };
  }
}
