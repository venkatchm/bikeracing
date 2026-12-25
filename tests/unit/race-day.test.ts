import { describe, expect, it } from 'vitest';
import { Bike, HZ, NO_INPUT, P } from '../../src/sim/bike.ts';
import { gearAdvice } from '../../src/sim/gearhelp.ts';
import { loopDelta } from '../../src/sim/math.ts';
import { Race, RaceRider, type RaceEvent, type RaceOptions } from '../../src/sim/race.ts';
import { PRESETS, Session, hashState, lineFor } from '../../src/sim/session.ts';
import { Track } from '../../src/sim/track.ts';
import { PART, lost, pieceAt, throwPiece } from '../../src/sim/wreck.ts';
const t = new Track(), line = lineFor(t);
/** Runs a race with a bot in the player's seat until `stop` or the end. */
const run = (o: Partial<RaceOptions>, stop: (r: Race, e: RaceEvent[]) => boolean = () => false, secs = 480) => { const r = new Race(t, PRESETS.club, { rivals: 9, laps: 3, skill: 'quick', seed: 1, ...o }), d = new RaceRider(t, r, 0.88, 0, 999, r.player.session.bike.st.n), ev: RaceEvent[] = []; d.me = r.player; r.player.session.autopilot = d; while (r.raceTime < secs && !r.over) { r.step(NO_INPUT); const e = r.takeEvents(); ev.push(...e); if (stop(r, e)) break; } return { r, ev }; };
/** One lap by the same rider with Club aids. */
const lapOn = (set: (b: Bike) => void) => { const s = new Session(t, PRESETS.club, { kind: 'flying' }, 1), r = new Rider(t, line, { pace: 0.9 }); set(s.bike); let falls = 0; while (!s.finished && s.steps < HZ * 220) { const c = s.bike.st.crash; s.step(r.control(s.bike)); if (!c && s.bike.st.crash) falls++; } return { falls, time: s.timing.laps[0]?.time ?? 999 }; };
/** A full-lever stop from 180 km/h: distance, greatest nose-down angle and seconds with the rear off the road. */
const stop = (set: (b: Bike) => void = () => {}, brakeF = 1) => { const s = new Session(t, PRESETS.club, { kind: 'at', s: 100, n: 0, speed: 50, warm: true }, 0); set(s.bike); const st = s.bike.st, x = st.s; let nose = 0, air = 0, n = 0; while (st.vx > 6 && n++ < HZ * 9) { s.step({ ...NO_INPUT, brakeF }); nose = Math.max(nose, -st.pitch); if (st.Fr < 1) air++; } return { d: loopDelta(st.s, x, t.length), nose, air: air / HZ, crash: st.crash, end: st.pitch }; };
const leanLimit = (set: (b: Bike) => void) => { const s = new Session(t, PRESETS.club, { kind: 'at', s: 100, n: 0, speed: 40, warm: true }, 0); set(s.bike); for (let i = 0; i < HZ; i++) s.step({ ...NO_INPUT, throttle: 0.3 }); return s.bike.st.limS; };

describe('rain and wear', () => {
  it('rain and worn tyres cost lap time, rain far more, and nobody riding to the conditions falls', () => { const dry = lapOn(() => {}), wet = lapOn((b) => { b.wet = 1; }), worn = lapOn((b) => { b.tyreLife = 1e9; b.wearF = b.wearR = 1; }); expect([dry.falls, wet.falls, worn.falls]).toEqual([0, 0, 0]); expect(wet.time).toBeGreaterThan(dry.time * 1.07); expect(worn.time).toBeGreaterThan(dry.time * 1.01); expect(wet.time).toBeGreaterThan(worn.time); }, 60000);
  it('a wet road stops the bike later and allows less lean', () => { const wet = (b: Bike) => { b.wet = 1; }; expect(stop(wet).d).toBeGreaterThan(stop().d * 1.12); expect(leanLimit(wet)).toBeLessThan(leanLimit(() => {}) - 0.08); });
});
describe('rear wheel under braking', () => {
  it('lifts and is held there on a full-lever stop, without going over', () => { const a = stop(); expect(a.crash).toBe(0); expect(a.nose).toBeGreaterThan(0.12); expect(a.nose).toBeLessThan(0.28); expect(a.air).toBeGreaterThan(1.5); });
  it('stays down for gentle braking, and in the rain', () => { expect(stop(undefined, 0.35).air).toBe(0); expect(stop((b) => { b.wet = 1; }).nose).toBeLessThan(0.07); });
  it('without anti-lock a full grab still throws the rider', () => { const s = new Session(t, PRESETS.pro, { kind: 'at', s: 100, n: 0, speed: 60, warm: true }, 0); for (let i = 0; i < HZ * 3 && !s.bike.st.crash; i++) s.step({ ...NO_INPUT, brakeF: 1 }); expect(s.bike.st.crash).toBeGreaterThan(0); });
  it('mixed weather starts dry and gets wet; dry stays dry', () => { const a = run({ weather: 'mixed', wear: true, seed: 3 }, (r) => r.wet > 0.4); expect(a.ev.some((e) => e.type === 'rain' && e.on)).toBe(true); expect(a.r.wet).toBeGreaterThan(0.4); expect(a.r.sky.length).toBeGreaterThan(20); const b = run({}, undefined, 60); expect(b.r.wet).toBe(0); expect(b.r.player.session.bike.wearF).toBe(0); }, 60000);
});
describe('crashes', () => {
  it('every piece starts at the bike, slows, stops inside the walls and never moves again', () => { for (let k = 0; k < 60; k++) { const s = (k * 77.7) % t.length, w = t.toWorld(s, (k % 9) - 4), a = w.heading + (k % 7) * 0.3 - 0.9, p = throwPiece(t, k, 1, k % 5 ? 'wingL' : 'wheel', 10, w.x, w.z, Math.sin(a) * 55, Math.cos(a) * 55, (k % 10) / 10); expect(pieceAt(p, 10).d).toBe(0); expect(pieceAt(p, 11).d).toBeGreaterThanOrEqual(pieceAt(p, 10.5).d); expect(p.len).toBeGreaterThan(2); const e = pieceAt(p, 60); expect(e.v).toBe(0); expect(pieceAt(p, 90).d).toBe(e.d); expect(p.n1).toBeLessThan(t.at(t.wallR, p.s1)); expect(p.n1).toBeGreaterThan(-t.at(t.wallL, p.s1)); } });
  it('a hard shunt puts both riders down, names who did it, breaks parts off and brings out yellow, then clears', () => {
    const { r } = run({ wrecks: true }, (r) => r.raceTime > 30, 40), A = r.entries[3], B = r.entries[5], a = A.session.bike.st, b = B.session.bike.st; b.x = a.x - Math.sin(a.yaw) * 1.9; b.z = a.z - Math.cos(a.yaw) * 1.9; b.yaw = a.yaw; b.vx = a.vx + 16; b.vy = 0; b.s = a.s - 1.9; b.n = a.n; const ev: RaceEvent[] = []; for (let i = 0; i < HZ; i++) { r.step(NO_INPUT); ev.push(...r.takeEvents()); }
    expect(A.down && B.down).toBe(true); expect(ev).toContainEqual({ type: 'taken', id: 3, by: 5 }); expect(lost(r.pieces, 5, r.raceTime) & (PART.wingL | PART.wingR)).toBeGreaterThan(0); expect(r.yellowAt(A.session.bike.st.s - 200)).not.toBeNull(); expect(r.yellowAt(A.session.bike.st.s + 900)).toBeNull();
    const until = r.raceTime + 75; while (r.raceTime < until) r.step(NO_INPUT); expect(r.pieces.filter((p) => p.by === 5 || p.by === 3).slice(0, 4).every((p) => p.until < r.raceTime)).toBe(true);
  }, 60000);
  it('the same race repeats exactly, wreckage included, and somebody is taken out within a few races', () => { const h = (seed: number) => { const { r, ev } = run({ drama: true, wrecks: true, seed, laps: 2 }); return { h: r.entries.map((e) => hashState(e.session.bike.st)).join() + JSON.stringify(r.pieces), taken: ev.filter((e) => e.type === 'taken').length, over: r.over, out: r.entries.filter((e) => e.out).length, fin: r.entries.filter((e) => e.finish !== null).length }; }; const a = [2, 5, 6, 7].map(h); expect(h(5).h).toBe(a[1].h); expect(a.some((x) => x.taken > 0)).toBe(true); for (const x of a) { expect(x.over).toBe(true); expect(x.out + x.fin).toBe(10); } }, 120000);
  it('without these options nothing breaks and nobody is out', () => { const { r } = run({ laps: 1 }); expect(r.pieces).toHaveLength(0); expect(r.entries.some((e) => e.out)).toBe(false); }, 60000);
});
describe('gear helper', () => {
  const at = (gear: number, v: number, s = 60, brakeF = 0) => { const q = new Session(t, PRESETS.pro, { kind: 'at', s, n: 0, speed: v, warm: true }, 0); Object.assign(q.bike.st, { gear, vx: v, brakeF, throttle: brakeF ? 0 : 1 }); return gearAdvice(q.bike, t, line); }, rpm = (v: number, g: number) => (v / P.rr) * P.ratios[g - 1] * 9.549;
  it('says up near the red line and down when the engine is bogging', () => { let v = 20; while (rpm(v, 3) < P.redline - 500) v++; expect(at(3, v).now).toBe(4); expect(at(5, 25, 60, 0.5).now).toBe(4); });
  it('never sends the engine past the red line, whatever the gear and speed', () => { for (let g = 1; g < 7; g++) for (let v = 8; v < 90; v += 3) { const a = at(g, v, 60, 0.4).now; if (a < g) expect(rpm(v, a)).toBeLessThan(P.redline); } });
  it('following it round a lap is as quick as the automatic box, within 3%', () => {
    const lap = (help: boolean) => { const s = new Session(t, { ...PRESETS.club, autoShift: !help }, { kind: 'flying' }, 1), r = new RaceRiderless(help); while (!s.finished && s.steps < HZ * 200) s.step(r.go(s)); return s.timing.laps[0].time; }; class RaceRiderless { private r; private h; private wait = 0; constructor(h: boolean) { this.h = h; this.r = mk(); } go(s: Session) { const i = this.r.control(s.bike); this.wait--; if (this.h && this.wait < 0) { const g = gearAdvice(s.bike, t, line).now - s.bike.st.gear; if (g) { this.wait = 36; return { ...i, up: g > 0, down: g < 0 }; } } return i; } }
    expect(lap(true)).toBeLessThan(lap(false) * 1.03);
  }, 60000);
});
import { Rider } from '../../src/sim/rider.ts';
const mk = () => new Rider(t, line, { pace: 0.93 });
