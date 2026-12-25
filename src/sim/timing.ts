import { loopDelta, mod } from './math.ts';
import { Track, KERB_W } from './track.ts';

export type InvalidReason = 'track-limits' | 'missed-checkpoint' | 'crash' | 'reset' | 'pit-lane' | 'wrong-way';
export interface LapResult { lap: number; time: number; sectors: number[]; valid: boolean; reasons: InvalidReason[]; trace: number[] }
export const TRACE_DS = 10;

/** Lap timing. Pure function of successive (s, n, t); knows nothing about bikes. */
export class Timing {
  active = false; lap = 0; start = 0; sector = 0; next = 0; reasons: InvalidReason[] = []; sectorTimes: number[] = [];
  trace: number[] = []; laps: LapResult[] = [];
  /** Set when a sector ends, for the HUD. */
  lastSector: { index: number; time: number } | null = null;
  private prevS = 0; private prevT = 0; private back = 0;
  readonly track: Track;
  constructor(track: Track) { this.track = track; }

  /** Call after any teleport: the current lap no longer counts and must be started again at the line. */
  relocate(s: number, t: number) { this.prevS = s; this.prevT = t; this.active = false; this.reasons = []; this.sectorTimes = []; this.trace = []; this.lastSector = null; this.back = 0; }
  /** Bike moved to a nearby spot mid-lap (crash recovery): the lap keeps running but is void. */
  nudge(s: number, t: number, why: InvalidReason) { this.prevS = s; this.prevT = t; this.invalidate(why); }
  invalidate(r: InvalidReason) { if (this.active && !this.reasons.includes(r)) this.reasons.push(r); }
  get valid() { return this.reasons.length === 0; }
  elapsed(t: number) { return this.active ? t - this.start : 0; }

  /** Returns the finished lap when the line is crossed. */
  update(s: number, n: number, t: number, inPit: boolean): LapResult | null {
    const L = this.track.length, d = loopDelta(s, this.prevS, L), s0 = this.prevS, t0 = this.prevT;
    this.prevS = s; this.prevT = t;
    if (Math.abs(d) > 5) { this.invalidate('missed-checkpoint'); }
    this.back = d < 0 ? this.back - d : Math.max(0, this.back - d);
    if (this.back > 12) this.invalidate('wrong-way');
    if (Math.abs(n) > this.track.hw + KERB_W && !inPit) this.invalidate('track-limits');
    if (inPit) this.invalidate('pit-lane');
    if (d <= 0) return null;
    const crossed = (mark: number) => { const a = mod(mark - s0, L); return a > 0 && a <= d ? t0 + ((t - t0) * a) / d : null; };

    let done: LapResult | null = null;
    const line = crossed(0) ?? (s0 === 0 ? null : null);
    if (line !== null) {
      if (this.active && this.next < this.track.checkpoints.length) this.invalidate('missed-checkpoint');
      if (this.active) {
        this.sectorTimes.push(line - this.start - this.sectorTimes.reduce((a, b) => a + b, 0));
        const trace = this.trace; trace[Math.ceil(L / TRACE_DS)] = line - this.start;
        done = { lap: this.lap, time: line - this.start, sectors: this.sectorTimes, valid: this.valid && this.sectorTimes.length === 3, reasons: this.reasons, trace };
        this.lastSector = { index: 2, time: this.sectorTimes[this.sectorTimes.length - 1] };
        this.laps.push(done);
      }
      this.active = true; this.lap++; this.start = line; this.sector = 0; this.next = 1; this.reasons = inPit ? ['pit-lane'] : []; this.sectorTimes = []; this.trace = [0]; this.back = 0;
    }
    if (!this.active) return done;
    const cp = this.track.checkpoints;
    if (this.next < cp.length && crossed(cp[this.next]) !== null) this.next++;
    const sec = this.track.sectors[this.sector];
    if (sec !== undefined) { const at = crossed(sec); if (at !== null) { const time = at - this.start - this.sectorTimes.reduce((a, b) => a + b, 0); this.sectorTimes.push(time); this.lastSector = { index: this.sector, time }; this.sector++; } }
    const bin = Math.floor(s / TRACE_DS); if (this.trace[bin] === undefined) this.trace[bin] = t - this.start;
    return done;
  }
}
/** Time at distance s on a stored trace, tolerant of missing bins. */
export function traceAt(trace: number[], s: number) {
  const u = s / TRACE_DS, i = Math.floor(u); let a = i, b = i + 1;
  while (a > 0 && trace[a] == null) a--; while (b < trace.length - 1 && trace[b] == null) b++;
  const ta = trace[a] ?? 0, tb = trace[b] ?? ta; return b === a ? ta : ta + ((tb - ta) * (u - a)) / (b - a);
}
