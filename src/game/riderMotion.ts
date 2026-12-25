/** How a rider moves on the bike: springs that each run at their own pace, fed by the bike's state and by the corner coming up. Display only; the physics never reads it. */
import { G, clamp, lerp, smoothstep } from '../sim/math.ts';
import { squatFor, type BikeState } from '../sim/bike.ts';
import type { Track } from '../sim/track.ts';

/** Personal habits, so ten riders never move as one. */
export interface Style { seed: number; hang: number; elbow: number; leg: number; early: number; head: number; quick: number; /** 1 hangs the chest out wide, lower stays tight to the tank. */ out: number }
export function styleFor(n: number): Style { const r = (k: number) => { const x = Math.sin(n * 91.7 + k * 47.3) * 43758.5453; return x - Math.floor(x); }; return n === 0 ? { seed: 0.3, hang: 1, elbow: 1, leg: 1, early: 1, head: 1, quick: 1, out: 1 } : { seed: r(1) * 50, hang: 0.84 + r(2) * 0.2, elbow: 0.6 + r(3) * 0.4, leg: r(4) > 0.35 ? 0.6 + r(5) * 0.4 : 0, early: 0.7 + r(6) * 0.6, head: 0.75 + r(7) * 0.4, quick: 0.85 + r(8) * 0.3, out: 0.68 + r(9) * 0.36 }; }

class Spring { x = 0; v = 0; w: number; z: number; constructor(w: number, z: number) { this.w = w; this.z = z; } step(to: number, dt: number, push = 0) { this.v += (this.w * this.w * (to - this.x) - 2 * this.z * this.w * this.v + push) * dt; this.x += this.v * dt; } set(x: number) { this.x = x; this.v = 0; } }

export class RiderMotion {
  /** Sideways weight, -1 left to 1 right. Hips lead, the torso follows, the eyes go first. */
  hip: Spring; torso: Spring; look: Spring; tuck: Spring; brake: Spring; drive: Spring; leg: Spring; bob = new Spring(15, 0.32); surge = new Spring(11, 0.42); toe = new Spring(38, 0.7); /** Feet on the ground, body crouched for the launch, and the lowered start ride height. */ footL = new Spring(9, 0.85); footR = new Spring(10, 0.85); crouch = new Spring(5, 0.9); low = new Spring(5.5, 0.6); trail = 0; private armed = false; private squat = 0; twist = new Spring(22, 0.8); fall = 0;
  legSide = 1; bar = 0; nx = 0; ny = 0; /** Head down by the inside bar end, -1 left to 1 right, and how far the corner entry has pulled it there. */ kiss: Spring; private side = 0; private out = false; private leanF = 0; private gas = 0; private grab = 0; private play = [0, 0]; /** How far the body is being held up off the road, smoothed. */ held = 0; style: Style; private t = 0; private lastY = 0; private lastVy = 0; private axS = 0; private gear = 1; private fresh = true;
  constructor(style: Style) { const q = style.quick; this.style = style; this.hip = new Spring(6.6 * q, 0.82); this.torso = new Spring(5.6 * q, 0.86); this.look = new Spring(5.5 * q, 1); this.kiss = new Spring(5 * q, 1); this.tuck = new Spring(6.2 * q, 0.85); this.brake = new Spring(11 * q, 0.72); this.drive = new Spring(6, 0.9); this.leg = new Spring(8.5 * q, 0.68); }

  update(st: BikeState, tr: Track, seatY: number, dt: number, snap: boolean) {
    const q = this.style, v = Math.max(0, st.vx), step = snap || this.fresh ? 1 : 1 - Math.exp(-Math.min(dt, 0.05) * 2.6), want = (t0: number, t1: number) => { let m = 0; for (let i = 0; i < 5; i++) m += tr.at(tr.curv, st.s + Math.max(t0 < 0 ? -9 : 6, v * lerp(t0, t1, i / 4))); return clamp(Math.atan((m / 5) * v * v / G) / 0.72, -1, 1); }, on = v > 8 && !st.crash ? 1 : 0, dead = (x: number, a: number, b: number) => x * smoothstep(a, b, Math.abs(x));
    // The rider commits to the corner, not to every correction at the bars: position comes from the bend itself and from the lean averaged over
    // almost half a second, and small changes are taken up as slack instead of moving the body.
    this.leanF += (st.lean - this.leanF) * step; this.gas += (st.throttle - this.gas) * step; this.grab += (clamp(st.brakeF * 1.8, 0, 1) - this.grab) * step; const slack = (k: number, x: number, b: number) => { const y = clamp(x / (1 - b), -1.15, 1.15); return (this.play[k] = snap || this.fresh ? clamp(x, -1, 1) : clamp(this.play[k], y - b, y + b)); }, now = clamp(this.leanF / 0.8 * 0.55 + on * want(-0.05, 0.4) * 0.5, -1, 1);
    // Weight goes across before the bike does; in a direction change it is already on its way to the other side.
    const br = clamp(st.brakeF * 1.8, 0, 1) * on, next = on * want(0.35 * q.early, (1.05 + this.grab * 0.85) * q.early), eyes = on * want(0.8, 1.7), hip = slack(0, dead(clamp(now * 0.72 + next * 0.55, -1, 1), 0.1, 0.42), 0.13), body = dead(clamp(now * 0.95 + next * 0.3, -1, 1), 0.14, 0.45), hang = this.torso.x * smoothstep(0.2, 0.5, this.gas) * smoothstep(0.12, 0.3, Math.abs(this.leanF)) * 0.96, torso = slack(1, Math.abs(body) < Math.abs(hang) && body * hang >= 0 && next * hang > -0.05 ? hang : body, 0.13);
    const drive = clamp((st.throttle - 0.35) * 1.6, 0, 1), far = Math.abs(eyes), tuck = Math.max(st.tuck, 0.75 * smoothstep(48, 66, v) * smoothstep(0.35, 0.15, Math.abs(st.lean))) * (1 - 0.65 * smoothstep(0.35, 0.8, far)) * (1 - br);
    // Inside leg off the peg on the way in, back before the knee goes down.
    const ask = smoothstep(0.3, 0.5, br) * smoothstep(16, 23, v) * smoothstep(0.62, 0.3, Math.abs(st.lean)) * smoothstep(0.2, 0.5, Math.abs(next + eyes * 0.5)); this.out = q.leg > 0 && (this.out ? br > 0.25 && v > 15 && Math.abs(st.lean) < 0.6 : ask > 0.42) && !st.crash; const dangle = this.out ? Math.max(0.85, q.leg) : 0; if (this.leg.x < 0.08 && dangle > 0) this.legSide = Math.sign(next + eyes * 0.5 + st.lean) || 1;
    // Start: one or both feet down, bike squatted on its ride-height device, chest over the tank. The feet trail as it leaves, then find the pegs; the device lets go at speed or on the first brake.
    this.armed = v < 0.6 && !st.crash ? true : this.armed && !st.crash && v < 52 && !(v > 15 && st.brakeF > 0.15); this.squat = squatFor(st, this.squat);
    const down = st.crash ? 0 : smoothstep(10.5, 6, v), left = down, right = q.seed % 1 > 0.6 ? st.crash ? 0 : smoothstep(6, 2.5, v) : 0, crouch = this.armed ? smoothstep(52, 34, v) : 0, low = this.squat; this.trail = smoothstep(0.4, 5, v);
    // The head has one job per corner: go down beside the inside bar end on the way in, stay there, and come back only once the bike is up.
    // The side is chosen once, with a wide dead band, so nothing in the road ahead can make it waver.
    const turn = clamp(now * 0.9 + next * 0.6, -1, 1), at = Math.abs(turn); if (at > 0.34) this.side = Math.sign(turn); else if (at < 0.12) this.side = 0;
    const kiss = this.side, look = kiss;
    if (snap || this.fresh) { this.leanF = st.lean; this.gas = st.throttle; this.hip.set(hip); this.torso.set(torso); this.look.set(look); this.kiss.set(kiss); this.tuck.set(tuck); this.brake.set(br); this.drive.set(drive); this.leg.set(dangle); this.footL.set(left); this.footR.set(right); this.crouch.set(crouch); this.low.set(low); for (const s of [this.bob, this.surge, this.toe]) s.set(0); this.twist.set(st.throttle); this.fall = st.crash ? 1 : 0; this.lastY = seatY; this.lastVy = 0; this.axS = st.ax; this.gear = st.gear; this.fresh = false; }
    if (dt <= 0) return; dt = Math.min(dt, 0.05); const vy = (seatY - this.lastY) / dt, ay = clamp((vy - this.lastVy) / dt, -22, 22); this.lastY = seatY; this.lastVy = vy; this.axS += (st.ax - this.axS) * (1 - Math.exp(-5 * dt)); if (st.gear !== this.gear) { this.toe.v += st.gear > this.gear ? 11 : -9; this.gear = st.gear; }
    const n = Math.ceil(dt / 0.008), h = dt / n; for (let i = 0; i < n; i++) { this.hip.step(hip, h); this.torso.step(torso, h); this.look.step(look, h); this.kiss.step(kiss, h); this.tuck.step(tuck, h); this.brake.step(br, h); this.drive.step(drive, h); this.leg.step(dangle, h); this.footL.step(left, h); this.footR.step(right, h); this.crouch.step(crouch, h); this.low.step(low, h); this.bob.step(0, h, -ay); this.surge.step(0, h, -clamp(st.ax - this.axS, -9, 9) * 0.7); this.toe.step(0, h); this.twist.step(st.throttle, h); }
    this.bob.x = clamp(this.bob.x, -0.05, 0.05); this.surge.x = clamp(this.surge.x, -0.05, 0.05); this.fall += ((st.crash ? 1 : 0) - this.fall) * (1 - Math.exp(-9 * dt));
    // Wind and effort: small, slow and never repeating. The bars shimmy when the front goes light.
    this.t += dt; const t = this.t + q.seed, sp = clamp(v / 80, 0, 1), wob = (a: number, b: number) => Math.sin(t * a) * 0.6 + Math.sin(t * b + 1.7) * 0.4; this.nx = wob(1.31, 3.17) * 0.006 + wob(11.3, 17.9) * 0.0016 * sp; this.ny = wob(1.9, 4.3) * 0.005 + wob(13.1, 21.7) * 0.0018 * sp;
    this.bar = st.crash ? 0 : Math.sin(t * 47) * 0.011 * drive * smoothstep(0.03, 0.005, st.compF) * smoothstep(12, 30, v);
  }
}
