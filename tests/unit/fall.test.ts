import { describe, expect, it } from 'vitest';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { BODY, Fall } from '../../src/game/fall.ts';
import { Track } from '../../src/sim/track.ts';

const track = new Track();
/** Roughly a rider in the saddle: right, up, forward of the bike. */
const SEAT: Record<string, number[]> = { pelvis: [0, 0.94, -0.33], spine: [0, 1.02, -0.22], chest: [0, 1.1, -0.06], neck: [0, 1.2, 0.13], head: [0, 1.3, 0.24], uaL: [-0.18, 1.14, 0.08], faL: [-0.34, 0.95, 0.2], haL: [-0.25, 0.9, 0.42], uaR: [0.18, 1.14, 0.08], faR: [0.34, 0.95, 0.2], haR: [0.25, 0.9, 0.42], thL: [-0.1, 0.9, -0.31], shL: [-0.24, 0.8, 0.08], ftL: [-0.2, 0.5, -0.38], toeL: [-0.2, 0.44, -0.24], thR: [0.1, 0.9, -0.31], shR: [0.24, 0.8, 0.08], ftR: [0.2, 0.5, -0.38], toeR: [0.2, 0.44, -0.24] };
const start = (kind: string, s: number, n: number, v: number, turn = 0, lean = 0.9) => {
  const w = track.toWorld(s, n), yaw = track.headingAt(s) + turn, f = [Math.sin(yaw), Math.cos(yaw)], y0 = track.heightAt(s, n), pose: Record<string, Vector3> = {};
  for (const k of BODY) { const [x, y, z] = SEAT[k], a = x * Math.cos(lean) + y * Math.sin(lean), b = y * Math.cos(lean) - x * Math.sin(lean); pose[k] = new Vector3(w.x + a * f[1] + z * f[0], y0 + Math.max(0.2, b), w.z - a * f[0] + z * f[1]); }
  return new Fall(track, pose, { vx: f[0] * v, vz: f[1] * v, yaw, side: Math.sign(lean), kind });
};
const bones = [['thL', 'shL'], ['shL', 'ftL'], ['uaR', 'faR'], ['faR', 'haR'], ['pelvis', 'spine'], ['spine', 'chest'], ['neck', 'head']];

describe('a rider coming off', () => {
  for (const kind of ['lowside', 'highside', 'overbars', 'loopout', 'barrier']) for (const v of [12, 35, 70]) it(`${kind} at ${v} m/s: stays above the road, in one piece, and comes to rest lying down`, () => {
    const F = start(kind, 60, 0, v), len = bones.map(([a, b]) => Vector3.Distance(F.at[a], F.at[b])); let down = 0, late = 0, low = 9, stretch = 0; const y0 = () => F.clearance;
    for (let i = 0; i < 60 * 12 && !F.asleep; i++) { F.update(1 / 60); low = Math.min(low, F.clearance); bones.forEach(([a, b], k) => { stretch = Math.max(stretch, Math.abs(Vector3.Distance(F.at[a], F.at[b]) / len[k] - 1)); }); if (y0() < 0.01) down++; if (down > 30) late = Math.max(late, F.clearance); }
    const p = track.project(F.x, F.z, null), g = track.heightAt(p.s, p.n); expect(low).toBeGreaterThan(-0.03); expect(stretch).toBeLessThan(0.12); expect(late).toBeLessThan(0.25); expect(F.asleep).toBe(true); expect(F.at.pelvis.y - g).toBeLessThan(0.45); expect(F.at.head.y - g).toBeLessThan(0.6);
  });
  it('is stopped by the tyre wall', () => { const c = track.corners[0], side = -1, s = c.start; const F = start('barrier', s, side * (track.at(track.wallL, s) - 4), 25, -1.2, 0.2); for (let i = 0; i < 600; i++) { F.update(1 / 60); const p = track.project(F.x, F.z, null); expect(Math.abs(p.n)).toBeLessThan(track.at(p.n < 0 ? track.wallL : track.wallR, p.s)); } });
  it('moves the same however the picture is timed', () => { const a = start('lowside', 60, 0, 30), b = start('lowside', 60, 0, 30); for (let i = 0; i < 60; i++) a.update(1 / 60); for (let i = 0; i < 120; i++) b.update(1 / 120); expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(0.6); });
});
