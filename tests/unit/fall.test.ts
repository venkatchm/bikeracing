import { describe, expect, it } from 'vitest';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { BODY, Fall } from '../../src/game/fall.ts';
import { Bike, HZ, NO_INPUT, type CrashKind } from '../../src/sim/bike.ts';
import { Track } from '../../src/sim/track.ts';

const track = new Track();
/** Roughly a rider in the saddle: right, up, forward of the bike. */
const SEAT: Record<string, number[]> = { pelvis: [0, 0.94, -0.33], spine: [0, 1.02, -0.22], chest: [0, 1.1, -0.06], neck: [0, 1.2, 0.13], head: [0, 1.3, 0.24], uaL: [-0.18, 1.14, 0.08], faL: [-0.34, 0.95, 0.2], haL: [-0.25, 0.9, 0.42], uaR: [0.18, 1.14, 0.08], faR: [0.34, 0.95, 0.2], haR: [0.25, 0.9, 0.42], thL: [-0.1, 0.9, -0.31], shL: [-0.24, 0.8, 0.08], ftL: [-0.2, 0.5, -0.38], toeL: [-0.2, 0.44, -0.24], thR: [0.1, 0.9, -0.31], shR: [0.24, 0.8, 0.08], ftR: [0.2, 0.5, -0.38], toeR: [0.2, 0.44, -0.24] };
/** The same person standing straight, every bone as long as in the saddle. */
const REST = (() => { const L = (a: string, b: string) => Math.hypot(...SEAT[a].map((v, i) => v - SEAT[b][i])), r: Record<string, Vector3> = { pelvis: new Vector3(0, 0.95, 0) }, up = (n: string, from: string) => { r[n] = r[from].add(new Vector3(0, L(from, n), 0)); }; up('spine', 'pelvis'); up('chest', 'spine'); up('neck', 'chest'); up('head', 'neck');
  for (const [s, k] of [['L', -1], ['R', 1]] as const) { r['ua' + s] = r.chest.add(new Vector3(0.18 * k, 0.14, 0)); r['th' + s] = r.pelvis.add(new Vector3(0.1 * k, -0.04, 0)); for (const [m, e, o] of [['fa', 'ha', 'ua'], ['sh', 'ft', 'th']]) { r[m + s] = r[o + s].add(new Vector3(0, -L(o + s, m + s), 0)); r[e + s] = r[m + s].add(new Vector3(0, -L(m + s, e + s), 0)); } r['toe' + s] = r['ft' + s].add(new Vector3(0, -0.06, L('ft' + s, 'toe' + s) * 0.9)); } return r; })();
/** A real fall in the simulation, with the figure following it. */
const start = (kind: CrashKind, s: number, n: number, v: number, turn = 0, lean = 0.9, lift = 0.2) => {
  const b = new Bike(track); b.place(s, n, v); const st = b.st; st.yaw += turn; st.lean = lean; b.fall(kind); while (!st.off) b.step(NO_INPUT);
  const f = [Math.sin(st.yaw), Math.cos(st.yaw)], y0 = track.heightAt(st.s, st.n), l = st.lean, pose: Record<string, Vector3> = {};
  for (const k of BODY) { const [x, y, z] = SEAT[k], a = x * Math.cos(l) + y * Math.sin(l), h = y * Math.cos(l) - x * Math.sin(l); pose[k] = new Vector3(st.x + a * f[1] + z * f[0], y0 + Math.max(lift, h), st.z - a * f[0] + z * f[1]); }
  const F = new Fall(track, pose, REST, { vx: st.bvx, vz: st.bvz, yaw: st.yaw, tip: st.leanRate * 0.6, up: st.bup, roll: kind === 'overbars' ? 3.2 : kind === 'barrier' ? 2.4 : 0, x: st.x, y: y0, z: st.z });
  let owed = 0; return { F, st, go: (dt: number) => { owed += dt * HZ; for (; owed > 0.999; owed--) b.step(NO_INPUT); F.guide = { x: st.bx, z: st.bz, vx: st.bvx, vz: st.bvz }; F.update(dt); } };
};
const bones = [['thL', 'shL'], ['shL', 'ftL'], ['uaR', 'faR'], ['faR', 'haR'], ['pelvis', 'spine'], ['spine', 'chest'], ['neck', 'head']];

describe('a rider coming off', () => {
  for (const kind of ['lowside', 'highside', 'overbars', 'loopout', 'barrier'] as const) for (const v of [12, 35, 70]) it(`${kind} at ${v} m/s: stays above the road, in one piece, joints within reach, and comes to rest lying down`, () => {
    const { F, st, go } = start(kind, 60, 0, v), len = bones.map(([a, b]) => Vector3.Distance(REST[a], REST[b])); let down = 0, late = 0, low = 9, stretch = 0, strain = 0, off = 0, feet = 0;
    for (let i = 0; i < 60 * 14 && !F.asleep; i++) { go(1 / 60); low = Math.min(low, F.clearance); if (i > 6) { bones.forEach(([a, b], k) => { stretch = Math.max(stretch, Math.abs(Vector3.Distance(F.at[a], F.at[b]) / len[k] - 1)); }); strain = Math.max(strain, F.strain); off = Math.max(off, Math.hypot(F.x - st.bx, F.z - st.bz)); } if (F.clearance < 0.01) down++; if (down > 30) late = Math.max(late, F.clearance); if (down > 60) feet = Math.max(feet, Math.min(F.at.ftL.y, F.at.ftR.y) - track.heightAt(F.place.s, F.place.n)); }
    const p = track.project(F.x, F.z, null), g = track.heightAt(p.s, p.n), seen = { low, stretch, strain, off, late, feet, asleep: F.asleep, pelvis: F.at.pelvis.y - g, head: F.at.head.y - g }; if (process.env.SHOW) console.log(kind, v, JSON.stringify(seen, (_, x) => (typeof x === 'number' ? +x.toFixed(3) : x)));
    expect(low).toBeGreaterThan(-0.03); expect(stretch).toBeLessThan(0.12); expect(late).toBeLessThan(0.25); expect(F.asleep).toBe(true); expect(F.at.pelvis.y - g).toBeLessThan(0.45); expect(F.at.head.y - g).toBeLessThan(0.6);
    expect(strain).toBeLessThan(0.1); expect(off).toBeLessThan(0.6); expect(feet).toBeLessThan(0.6);
  });
  it('a lowside is a slide: with a knee and arm already on the road, nothing is kicked up into the air', () => { for (const hz of [60, 143, 240]) for (const v of [15, 30, 55]) for (const lean of [0.4, 0.75, 1]) { const { F, st, go } = start('lowside', 60, 0, v, 0, lean, -1); let lag = 0; const top0 = Math.max(...BODY.map((k) => F.at[k].y)); let top = -9, feet = -9; for (let i = 0; i < 3 * hz; i++) { go(1 / hz); const g = track.heightAt(F.place.s, F.place.n); top = Math.max(top, ...BODY.map((k) => F.at[k].y - g)); lag = Math.max(lag, Math.hypot(F.x - st.bx, F.z - st.bz) - v / HZ); if (i > hz / 5) feet = Math.max(feet, Math.min(F.at.ftL.y, F.at.ftR.y) - g); } if (process.env.SHOW) console.log('slide', v, lean, top.toFixed(2), feet.toFixed(2)); expect(top).toBeLessThan(top0 - track.heightAt(60, 0) + 0.35); expect(lag).toBeLessThan(0.6); expect(feet).toBeLessThan(0.6); } });
  it('is stopped by the tyre wall', () => { const c = track.corners[0], side = -1, s = c.start; const { F, go } = start('barrier', s, side * (track.at(track.wallL, s) - 4), 25, -1.2, 0.2); for (let i = 0; i < 600; i++) { go(1 / 60); const p = track.project(F.x, F.z, null); expect(Math.abs(p.n)).toBeLessThan(track.at(p.n < 0 ? track.wallL : track.wallR, p.s)); } });
  it('moves the same however the picture is timed', () => { const a = start('lowside', 60, 0, 30), b = start('lowside', 60, 0, 30); for (let i = 0; i < 60; i++) a.go(1 / 60); for (let i = 0; i < 120; i++) b.go(1 / 120); expect(Math.hypot(a.F.x - b.F.x, a.F.z - b.F.z)).toBeLessThan(0.6); });
});
