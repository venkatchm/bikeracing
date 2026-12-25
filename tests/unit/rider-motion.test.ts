import { describe, expect, it } from 'vitest';
import { squatFor } from '../../src/sim/bike.ts';
import { Rider } from '../../src/sim/rider.ts';
import { PRESETS, Session, lineFor } from '../../src/sim/session.ts';
import { Track } from '../../src/sim/track.ts';
import { RiderMotion, styleFor } from '../../src/game/riderMotion.ts';

const track = new Track(), line = lineFor(track);
/** Counts changes of direction bigger than `th`. */
const turns = (A: number[], th: number) => { let n = 0, e = A[0], d = 0; for (const v of A) { if (d >= 0 && v < e - th) { n++; d = -1; e = v; } else if (d <= 0 && v > e + th) { n++; d = 1; e = v; } else if (d > 0 ? v > e : d < 0 ? v < e : false) e = v; } return n; };
/** Most of a lap with steering that arrives as key presses, so the bike twitches like it does under a real keyboard player. */
function lap() {
  const s = new Session(track, PRESETS.club, { kind: 'flying' }, 0), r = new Rider(track, line, { pace: 0.85 }), m = new RiderMotion(styleFor(0)), kiss: number[] = [], leg: number[] = [], lean: number[] = []; let key = 0;
  for (let f = 0; f < 60 * 95; f++) { const q = r.control(s.bike); key += ((Math.abs(q.steer) > (f % 14) / 14 ? Math.sign(q.steer) : 0) - key) * 0.14; for (let k = 0; k < 4; k++) s.step({ ...q, steer: key }); m.update(s.bike.st, track, 1, 1 / 60, f === 0); kiss.push(m.kiss.x); leg.push(m.leg.x); lean.push(s.bike.st.lean); }
  return { kiss, leg, lean, crash: s.bike.st.crash };
}
const L = lap();
describe('rider movement', () => {
  it('moves the head about once per corner even when the bike twitches', () => { expect(L.crash).toBe(0); expect(turns(L.lean, 0.035)).toBeGreaterThan(40); expect(turns(L.kiss, 0.1)).toBeLessThanOrEqual(track.corners.length * 2); });
  it('goes fully down to the inside bar end, on the correct side', () => { expect(Math.max(...L.kiss)).toBeGreaterThan(0.95); expect(Math.min(...L.kiss)).toBeLessThan(-0.95); L.lean.forEach((l, i) => { if (Math.abs(l) > 0.75) expect(L.kiss[i] * l).toBeGreaterThan(0); }); });
  it('takes the inside leg off the peg in some corners, not all the time', () => { const on = L.leg.filter((x) => x > 0.5).length / L.leg.length; expect(on).toBeGreaterThan(0.005); expect(on).toBeLessThan(0.15); });
});
describe('ride-height device', () => {
  const st = { vx: 0, lean: 0, throttle: 0, brakeF: 0, crash: 0 };
  it('is down on the grid, up at speed and up on the brakes', () => { expect(squatFor(st, 0)).toBe(1); expect(squatFor({ ...st, vx: 55, throttle: 1 }, 1)).toBe(0); expect(squatFor({ ...st, vx: 40, brakeF: 0.4 }, 1)).toBe(0); });
  it('goes down again when driving out of a corner, not at full lean', () => { expect(squatFor({ ...st, vx: 30, throttle: 0.9, lean: 0.4 }, 0)).toBe(1); expect(squatFor({ ...st, vx: 30, throttle: 0.9, lean: 0.95 }, 0)).toBe(0); });
});
