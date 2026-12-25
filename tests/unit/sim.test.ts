import { describe, expect, test } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { Track, PIT } from '../../src/sim/track.ts'; import { lineFor } from '../../src/sim/session.ts'; import { PoseTrack, quantise, InputRecorder, playInputs } from '../../src/sim/recording.ts';
import { initialState } from '../../src/sim/bike.ts'; import { traceAt } from '../../src/sim/timing.ts'; import { SCENARIOS } from '../../verification/scenarios.ts'; import { CRITERIA } from '../../verification/criteria.ts';
const t = new Track();
describe('track', () => {
  test('is a closed loop with uniform samples', () => { for (let i = 0; i < t.count; i++) { const j = (i + 1) % t.count; expect(Math.hypot(t.x[i] - t.x[j], t.z[i] - t.z[j])).toBeCloseTo(t.ds, 1); } });
  test('projection inverts toWorld, including the pit lane and outside of corners', () => { for (let s = 3; s < t.length; s += 37) for (const n of [-12, -5, 0, 5, 12, 25]) { if (Math.abs(n * t.at(t.curv, s)) > 0.75) continue; const w = t.toWorld(s, n), p = t.project(w.x, w.z, null); expect(p.n).toBeCloseTo(n, 1); expect(Math.abs(t.rel(p.s - s))).toBeLessThan(0.2); } });
  test('racing line stays on the asphalt', () => { for (const n of lineFor(t).n) expect(Math.abs(n)).toBeLessThan(t.hw); });
  test('surface height has no steps near the road', () => { for (let s = 0; s < t.length; s += 11) for (let n = -14; n < 14; n += 0.1) expect(Math.abs(t.heightAt(s, n + 0.1) - t.heightAt(s, n))).toBeLessThan(0.02); });
  test('pit box is on asphalt inside the pit lane', () => expect(t.surfaceAt(PIT.boxS, PIT.laneN)).toBe('asphalt'));
});
describe('recording', () => {
  test('input run-length coding is lossless after quantising', () => { const r = new InputRecorder(), src = Array.from({ length: 500 }, (_, k) => quantise({ steer: Math.sin(k / 20), throttle: k / 500, brakeF: k % 50 > 40 ? 0.5 : 0, brakeR: 0, up: k % 97 === 0, down: false })); src.forEach((i) => r.push(i)); expect([...playInputs(r.runs)]).toEqual(src); });
  test('pose stream survives encoding', () => { const p = new PoseTrack(), a = initialState(); for (let k = 0; k < 50; k++) { a.t = 10 + k / 30; a.x = k; a.lean = Math.sin(k); p.push(a); } const q = PoseTrack.decode(p.encode()); expect(q.count).toBe(50); expect(q.duration).toBeCloseTo(49 / 30, 4); expect(q.sample(1).x).toBeCloseTo(30, 2); });
  test('trace lookup tolerates gaps', () => expect(traceAt([0, , 2, 3] as number[], 10)).toBeCloseTo(1));
});
test('simulation layer never imports rendering, DOM or wall-clock APIs', () => { for (const f of readdirSync('src/sim')) { const s = readFileSync(`src/sim/${f}`, 'utf8'); expect(s, f).not.toMatch(/babylon|document\.|window\.|performance\.now|Date\.now|Math\.random/i); } });
test('catalogue is large enough and ids are unique', () => { expect(SCENARIOS.length).toBeGreaterThanOrEqual(CRITERIA.minScenarios); expect(new Set(SCENARIOS.map((s) => s.id)).size).toBe(SCENARIOS.length); });
