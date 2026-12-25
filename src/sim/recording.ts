import * as dm from './dmath.ts';
import type { BikeInput, BikeState } from './bike.ts';
import { initialState } from './bike.ts';
import { lerp, loopDelta } from './math.ts';

/** Inputs are quantised before the simulation sees them, so a recording replays bit-for-bit. */
export function quantise(i: BikeInput): BikeInput {
  const q = (v: number, n: number, lo: number) => Math.round(Math.min(1, Math.max(lo, v || 0)) * n) / n;
  return { steer: q(i.steer, 127, -1), throttle: q(i.throttle, 100, 0), brakeF: q(i.brakeF, 100, 0), brakeR: q(i.brakeR, 100, 0), up: !!i.up, down: !!i.down };
}
/** Run-length encoded inputs: [steer, throttle, brakeF, brakeR, flags, steps]. */
export type InputRun = [number, number, number, number, number, number];
export class InputRecorder {
  runs: InputRun[] = [];
  push(i: BikeInput) {
    const a = Math.round(i.steer * 127), b = Math.round(i.throttle * 100), c = Math.round(i.brakeF * 100), d = Math.round(i.brakeR * 100), f = (i.up ? 1 : 0) | (i.down ? 2 : 0);
    const r = this.runs[this.runs.length - 1];
    if (r && r[0] === a && r[1] === b && r[2] === c && r[3] === d && r[4] === f) r[5]++; else this.runs.push([a, b, c, d, f, 1]);
  }
}
export function* playInputs(runs: InputRun[]): Generator<BikeInput> {
  for (const [a, b, c, d, f, n] of runs) for (let k = 0; k < n; k++) yield { steer: a / 127, throttle: b / 100, brakeF: c / 100, brakeR: d / 100, up: (f & 1) > 0, down: (f & 2) > 0 };
}

/** Pose stream for ghost and replay: positions, so it is correct even if another browser's dm.sin differs. */
export const POSE_HZ = 30;
const KEYS = ['t', 'x', 'z', 'yaw', 'vx', 'vy', 'lean', 'pitch', 'Y', 'compF', 'compR', 'steer', 'wf', 'wr', 'rpm', 'gear', 'throttle', 'brakeF', 'brakeR', 'tuck', 'crash', 'crashT', 's', 'n', 'slipR', 'ax', 'kerb', 'leanRate', 'vwx', 'vwz', 'fallTo', 'off', 'air', 'bx', 'bz', 'bvx', 'bvz', 'bup'] as const;
/** Layout before riders could come off: the first 27 columns only. Old saved laps are widened when read. */
const W = KEYS.length, W_OLD = 27, STEP = new Set(['gear', 'crash', 'kerb', 'fallTo', 'air', 'bup']), BODY = new Set(['off', 'bx', 'bz', 'bvx', 'bvz']);
const OFF = KEYS.indexOf('off');
export class PoseTrack {
  data: number[] = [];
  push(st: BikeState) { for (const k of KEYS) this.data.push(st[k]); }
  get count() { return this.data.length / W; }
  get t0() { return this.data[0] ?? 0; }
  get duration() { return this.count ? this.data[(this.count - 1) * W] - this.data[0] : 0; }
  /** State `time` seconds after the first sample. */
  sample(time: number, out: BikeState = initialState()): BikeState {
    const n = this.count; if (!n) return out;
    const t = this.t0 + Math.max(0, Math.min(time, this.duration)); let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (this.data[m * W] <= t) lo = m; else hi = m; }
    const a = this.data[lo * W], b = this.data[hi * W], u = b > a ? (t - a) / (b - a) : 0;
    KEYS.forEach((k, j) => {
      const p = this.data[lo * W + j], q = this.data[hi * W + j];
      out[k] = STEP.has(k) ? p : BODY.has(k) && (!this.data[lo * W + OFF] || !this.data[hi * W + OFF]) ? p : k === 'yaw' ? p + loopDelta(q, p, Math.PI * 2) * u : k === 's' && Math.abs(q - p) > 500 ? q : lerp(p, q, u);
    });
    return out;
  }
  encode(): string {
    const f = Float32Array.from(this.data, (v, i) => (i % W === 0 ? v - this.t0 : v)), b = new Uint8Array(f.buffer); let s = '';
    for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
    return btoa(s);
  }
  static decode(s: string) { const raw = atob(s), b = Uint8Array.from(raw, (c) => c.charCodeAt(0)), p = new PoseTrack(), d = Array.from(new Float32Array(b.buffer)); const fits = (w: number) => { if (d.length % w) return false; for (let i = w; i < d.length; i += w) if (!(d[i] > d[i - w])) return false; return true; }; if (fits(W)) p.data = d; else if (fits(W_OLD)) for (let i = 0; i < d.length; i += W_OLD) p.data.push(...d.slice(i, i + W_OLD), ...new Array(W - W_OLD).fill(0)); else throw new Error('pose stream has a different layout'); return p; }
}
