import { describe, expect, it } from 'vitest';
import { Bike, HZ, NO_INPUT, initialState } from '../../src/sim/bike.ts';
import { KeyShaper } from '../../src/sim/keys.ts';
import { makeRng } from '../../src/sim/math.ts';
import { Rider } from '../../src/sim/rider.ts';
import { PRESETS, Session, lineFor } from '../../src/sim/session.ts';
import { Track } from '../../src/sim/track.ts';
const t = new Track();
/** Someone who has never played: holds the throttle most of the time and mashes left, right and brake at random. */
const beginner = (seed: number) => { const r = makeRng(seed * 77), s = new Session(t, PRESETS.easy, { kind: 'flying' }, 1), h = new KeyShaper(), k = { left: false, right: false, gas: true, brake: false, rear: false, hard: false }; let next = 0, falls = 0; for (let i = 0; i < HZ * 200 && !s.finished; i++) { if (i >= next) { const q = r(); k.left = q < 0.33; k.right = q > 0.67; k.gas = r() > 0.12; k.brake = r() < 0.06; next = i + HZ * (0.15 + r() * 1.6); } if (i % 4 === 0) h.update(k, 1 / 60, true); s.step({ ...NO_INPUT, steer: h.s, throttle: h.t, brakeF: h.f, brakeR: h.r }); for (const e of s.takeEvents()) if (e.type === 'crash') falls++; } return { falls, laps: s.timing.laps }; };
describe('Easy', () => {
  it('holding only the throttle completes a clean lap', () => { const s = new Session(t, PRESETS.easy, { kind: 'flying' }, 1); for (let i = 0; i < HZ * 160 && !s.finished; i++) s.step({ ...NO_INPUT, throttle: 1 }); expect(s.timing.laps).toHaveLength(1); expect(s.timing.laps[0].valid).toBe(true); });
  it('mashing keys at random does not throw the rider off', () => { const R = Array.from({ length: 6 }, (_, i) => beginner(i + 1)); expect(R.every((r) => r.laps.length === 1)).toBe(true); expect(R.reduce((a, r) => a + r.falls, 0)).toBe(0); }, 30000);
});
describe('hills', () => {
  it('rise and fall steeply, but leave the pit straight nearly level', () => { let lo = 1e9, hi = -1e9, steep = 0, pit = 0; for (let s = 0; s < t.length; s += 5) { const e = t.at(t.elev, s), g = Math.abs(t.at(t.elev, s + 5) - t.at(t.elev, s - 5)) / 10; lo = Math.min(lo, e); hi = Math.max(hi, e); steep = Math.max(steep, g); if (Math.abs(t.rel(s)) < 230) pit = Math.max(pit, g); } expect(hi - lo).toBeGreaterThan(35); expect(steep).toBeGreaterThan(0.07); expect(steep).toBeLessThan(0.13); expect(pit).toBeLessThan(0.02); });
  it('lift the front wheel over the crests at racing speed', () => { const s = new Session(t, PRESETS.pro, { kind: 'line', s: 2660, pace: 0.93 }, 0); s.autopilot = new Rider(t, lineFor(t), { pace: 0.93 }); let light = 0; while (s.bike.st.s < 2850) { s.step(NO_INPUT); if (s.bike.st.Ff < 30) light++; } expect(s.bike.st.crash).toBe(0); expect(light / HZ).toBeGreaterThan(0.5); });
});
describe('walls', () => {
  const hit = (s: number, side: number, speed: number) => { const b = new Bike(t); b.place(s, side * (t.at(side < 0 ? t.wallL : t.wallR, s) - 6), 0, true); Object.assign(b.st, { ...initialState(), ...b.st, yaw: t.headingAt(s) + side * 1.2, vx: speed, wf: speed / 0.3, wr: speed / 0.325 }); let deep = 0, peak = 0, v = speed; for (let i = 0; i < HZ * 3; i++) { b.step(NO_INPUT); deep = Math.max(deep, Math.abs(b.st.n)); const sp = b.st.crash ? Math.hypot(b.st.vwx, b.st.vwz) : b.st.vx; peak = Math.max(peak, (v - sp) * HZ); v = sp; } return { deep, peak, crash: b.st.crash }; };
  it('tyres and foam let the bike sink in, and never let it through', () => { for (const [s, side, kind, give] of [[1130, -1, 'tyres', 1.1], [2230, 1, 'foam', 0.8]] as const) { expect(t.wallKind(s, side)).toBe(kind); const h = hit(s, side, 22), line = t.at(side < 0 ? t.wallL : t.wallR, s) - 0.5; expect(h.crash).toBeGreaterThan(0); expect(h.deep).toBeGreaterThan(line - give + 0.25); expect(h.deep).toBeLessThanOrEqual(line + 0.05); } });
});
