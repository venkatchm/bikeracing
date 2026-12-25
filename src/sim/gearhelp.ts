/** Which gear a good rider would be in: the strongest one now, and the one to be in by the next corner. Advice only; it never touches the bike. */
import { P, type Bike } from './bike.ts';
import { mod } from './math.ts';
import type { RaceLine } from './raceline.ts';
import type { Track } from './track.ts';

export interface GearAdvice { /** Best gear at this moment. */ now: number; /** Gear for the slowest point of the corner being approached, or null when none is near. */ corner: number | null }
const rpmAt = (v: number, g: number) => (v / P.rr) * P.ratios[g - 1] * 9.549;
/** Lowest gear that keeps the engine below `top` at a speed. */
const gearFor = (v: number, top: number) => { let g = 1; while (g < 6 && rpmAt(v, g) > top) g++; return g; };
export function gearAdvice(b: Bike, t: Track, line: RaceLine): GearAdvice {
  const st = b.st, g = st.gear, v = st.vx, N = t.count, i0 = Math.floor(st.s / t.ds), reach = Math.max(60, (v * v) / 16 + 40); if (st.crash) return { now: g, corner: null };
  let slow = v, at = 0; for (let d = 8; d < reach; d += 4) { const u = line.speed[mod(i0 + Math.round(d / t.ds), N)] * b.paceK; if (u < slow - 0.5) { slow = u; at = d; } }
  const corner = at && v - slow > 7 ? gearFor(slow, 14200) : null, braking = st.brakeF > 0.08 || st.throttle < 0.1;
  // Up near the red line; down once the lower gear can take the speed. The gap between the two stops the advice flickering.
  let now = g; if (rpmAt(v, g) > P.redline - 900) now = Math.min(6, g + 1); else if (g > 1 && rpmAt(v, g - 1) < (braking ? 14800 : 13000) && !(corner !== null && g <= corner)) now = g - 1;
  return { now, corner };
}
