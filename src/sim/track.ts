import * as dm from './dmath.ts';
import { S, C, closeLoop, integrate, type CornerSpan } from './layout.ts';
import { clamp, lerp, loopDelta, mod, smoothstep } from './math.ts';

export type Surface = 'asphalt' | 'kerb' | 'runoff' | 'grass' | 'gravel';

/** Valdoro: an original circuit. No real venue was traced. Found with tools/search-layout.ts, seed 4. */
const SEGMENTS = [
  S(590), C('Portone', 109.3, 46, 30), S(49.6), C('Lucertola', -49.2, 75, 28), S(224), C('Belvedere', 129.4, 62, 30), S(145.7),
  C('Cresta', -64.4, 115, 40), S(34.3), C('Vigna', -45.6, 190, 45), S(270), C('Mulino', 116.3, 27, 20), S(262.7),
  C('Forbice', -58.7, 72, 28), S(20), C('Lama', 80.8, 72, 28), S(273.4), C('Falco', 69.9, 150, 50), S(172.3),
  C('Pozzo', -97.8, 44, 24), S(99), C('Cava', 68.7, 90, 36), S(215.3), C('Ultima', 101.1, 68, 34), S(561.9),
];
/** Metres along the lap -> metres of height. The pit straight is nearly level; from Vigna to Falco the road drops, crests and dives like a roller coaster. */
const ELEVATION: [number, number][] = [
  [0, 0], [320, 1], [590, 4], [850, 13], [960, 21], [1074, 24], [1245, 32], [1420, 36], [1700, 32], [1870, 27], [2050, 11], [2150, 10],
  [2265, 20], [2390, 15], [2530, 7], [2650, 10], [2775, 21], [2925, 10], [3150, -3], [3330, -9], [3430, -9], [3700, -6], [3900, -3], [4200, -1],
];
export const KERB_W = 1.2, RUNOFF_W = 1.8, DS = 2;
export const PIT = { wallN: 12.6, wallHalf: 0.3, laneN: 21, laneHalf: 5, garageN: 31, entryA: -400, entryB: -240, exitA: 330, exitB: 450, wallA: -225, wallB: 315, boxS: 60, limit: 60 / 3.6 };

export interface Projection { s: number; n: number; i: number; f: number }
export interface TrackFrame { x: number; z: number; heading: number; curvature: number; elev: number; grade: number; bank: number }

export class Track {
  name = 'Valdoro';
  hw = 6.5;
  length: number; count: number; ds: number;
  corners: CornerSpan[];
  x: Float64Array; z: Float64Array; heading: Float64Array; curv: Float64Array;
  elev: Float64Array; bank: Float64Array;
  /** Distance from the centreline to the barrier on each side. */
  wallL: Float64Array; wallR: Float64Array;
  /** 0..1 presence of kerb / gravel per side. */
  kerbL: Float64Array; kerbR: Float64Array; gravL: Float64Array; gravR: Float64Array;
  sectors: number[];
  checkpoints: number[];

  constructor() {
    const segs = closeLoop(SEGMENTS, 18, 24, 0.5);
    const raw = integrate(segs, 0.5);
    this.length = raw.length;
    this.corners = raw.corners;
    const N = (this.count = Math.round(raw.length / DS));
    this.ds = raw.length / N;
    const f = () => new Float64Array(N);
    this.x = f(); this.z = f(); this.heading = f(); this.curv = f(); this.elev = f(); this.bank = f();
    this.wallL = f(); this.wallR = f(); this.kerbL = f(); this.kerbR = f(); this.gravL = f(); this.gravR = f();
    const M = raw.pts.length;
    for (let i = 0; i < N; i++) {
      const u = (i / N) * M, a = Math.floor(u), t = u - a, p = raw.pts[a], q = raw.pts[(a + 1) % M];
      const wrapH = a + 1 >= M ? 2 * Math.PI : 0;
      this.x[i] = lerp(p.x, q.x, t); this.z[i] = lerp(p.z, q.z, t);
      this.heading[i] = lerp(p.heading, q.heading + wrapH, t); this.curv[i] = lerp(p.curvature, q.curvature, t);
      this.bank[i] = clamp(this.curv[i] * 4, -0.06, 0.06);
      this.wallL[i] = 17; this.wallR[i] = 17;
      const fr = i * this.ds; let k = 0;
      while (k + 1 < ELEVATION.length && ELEVATION[k + 1][0] <= fr) k++;
      const e0 = ELEVATION[k], e1 = k + 1 < ELEVATION.length ? ELEVATION[k + 1] : [this.length, ELEVATION[0][1]];
      this.elev[i] = lerp(e0[1], e1[1], (fr - e0[0]) / (e1[0] - e0[0]));
    }
    for (const c of this.corners) {
      const outer = c.dir > 0 ? 'L' : 'R', inner = c.dir > 0 ? 'R' : 'L', len = c.end - c.start;
      const mark = (arr: Float64Array, a: number, b: number, v: number) => {
        for (let q = Math.floor(a / this.ds); q <= b / this.ds; q++) { const j = mod(q, N); arr[j] = Math.max(arr[j], v); }
      };
      mark(this[`kerb${inner}`], c.start + len * 0.2, c.end - len * 0.12, 1);
      mark(this[`kerb${outer}`], c.end - len * 0.3, c.end + 32, 1);
      mark(this[`kerb${outer}`], c.start - 28, c.start + 4, 1);
      mark(this[`grav${outer}`], c.start - 15, c.end + 25, 1);
      mark(this[`wall${outer}`], c.start - 35, c.end + 20, c.radius < 100 ? 46 : 36);
    }
    this.smooth(this.elev, 15, 3); this.smooth(this.bank, 6, 2);
    for (const a of [this.wallL, this.wallR]) this.smooth(a, 14, 2);
    for (const a of [this.kerbL, this.kerbR]) this.smooth(a, 2, 1);
    for (const a of [this.gravL, this.gravR]) this.smooth(a, 5, 1);
    for (let i = 0; i < N; i++) {
      const s = this.rel(i * this.ds);
      if (s > PIT.entryA - 30 && s < PIT.exitB + 20) {
        const c = this.pitCentre(s);
        this.wallR[i] = c === null ? Math.max(this.wallR[i], 17) : s > PIT.wallA && s < PIT.wallB ? PIT.garageN : Math.max(17, c + PIT.laneHalf + 3);
        this.gravR[i] = 0;
      }
    }
    this.sectors = [this.corners[3].start - 60, this.corners[8].start - 40];
    this.checkpoints = Array.from({ length: 24 }, (_, k) => (k * this.length) / 24);
  }

  private smooth(a: Float64Array, r: number, passes: number) {
    const N = a.length;
    for (let p = 0; p < passes; p++) {
      const src = a.slice(); let sum = 0;
      for (let k = -r; k <= r; k++) sum += src[mod(k, N)];
      for (let i = 0; i < N; i++) { a[i] = sum / (2 * r + 1); sum += src[mod(i + r + 1, N)] - src[mod(i - r, N)]; }
    }
  }
  /** How the wall on one side is built: tyre stacks at the corners, foam sponsor blocks elsewhere, concrete along the pits. */
  wallKind(s: number, side: number): 'tyres' | 'foam' | 'concrete' {
    const r = this.rel(s); if (side > 0 && r > PIT.wallA - 4 && r < PIT.wallB + 4) return 'concrete';
    return this.at(side < 0 ? this.gravL : this.gravR, s) > 0.4 ? 'tyres' : 'foam';
  }
  /** How far a hard hit can push into the wall, metres. The soft part lies in front of the barrier line, which nothing passes. */
  wallGive(s: number, side: number) { return { tyres: 1.1, foam: 0.8, concrete: 0 }[this.wallKind(s, side)]; }
  /** Bend of the road in the vertical plane, 1/m: negative over a crest, positive in a dip. */
  crestAt(s: number) { const e = 8; return (this.at(this.elev, s + e) + this.at(this.elev, s - e) - 2 * this.at(this.elev, s)) / (e * e); }
  /** Position relative to the start line in [-L/2, L/2). */
  rel(s: number) { return loopDelta(s, 0, this.length); }
  at(arr: Float64Array, s: number) {
    const u = mod(s, this.length) / this.ds, i = Math.floor(u) % this.count;
    return lerp(arr[i], arr[(i + 1) % this.count], u - Math.floor(u));
  }
  headingAt(s: number) {
    const u = mod(s, this.length) / this.ds, i = Math.floor(u) % this.count, j = (i + 1) % this.count;
    return this.heading[i] + loopDelta(this.heading[j], this.heading[i], 2 * Math.PI) * (u - Math.floor(u));
  }
  frame(s: number): TrackFrame {
    const e = 1;
    return { x: this.at(this.x, s), z: this.at(this.z, s), heading: this.headingAt(s), curvature: this.at(this.curv, s), elev: this.at(this.elev, s), grade: (this.at(this.elev, s + e) - this.at(this.elev, s - e)) / (2 * e), bank: this.at(this.bank, s) };
  }
  toWorld(s: number, n: number) {
    const h = this.headingAt(s);
    return { x: this.at(this.x, s) + dm.cos(h) * n, z: this.at(this.z, s) - dm.sin(h) * n, heading: h };
  }
  /** Nearest centreline point. A hint keeps it local; pass null to search the whole lap. */
  project(x: number, z: number, hint: number | null, out: Projection = { s: 0, n: 0, i: 0, f: 0 }): Projection {
    const N = this.count; let best = Infinity, bi = 0;
    const from = hint === null ? 0 : hint - 20, to = hint === null ? N - 1 : hint + 20;
    for (let q = from; q <= to; q++) {
      const i = mod(q, N), dx = x - this.x[i], dz = z - this.z[i], d = dx * dx + dz * dz;
      if (d < best) { best = d; bi = i; }
    }
    // Refine along the interpolated tangent so s and n are continuous across samples.
    let s = bi * this.ds;
    for (let k = 0; k < 3; k++) {
      const h = this.headingAt(s), dx = x - this.at(this.x, s), dz = z - this.at(this.z, s);
      const along = dx * dm.sin(h) + dz * dm.cos(h), n = dx * dm.cos(h) - dz * dm.sin(h);
      out.n = n; s += clamp(along / Math.max(0.3, 1 - n * this.at(this.curv, s)), -3, 3);
    }
    out.s = mod(s, this.length); out.i = Math.floor(out.s / this.ds) % N; out.f = out.s / this.ds - out.i;
    return out;
  }
  /** Pit-lane centre offset at a start-relative position, or null outside the pit complex. */
  pitCentre(rel: number): number | null {
    if (rel < PIT.entryA || rel > PIT.exitB) return null;
    const edge = this.hw - PIT.laneHalf + 1;
    if (rel < PIT.entryB) return lerp(edge, PIT.laneN, smoothstep(PIT.entryA, PIT.entryB, rel));
    if (rel > PIT.exitA) return lerp(PIT.laneN, edge, smoothstep(PIT.exitA, PIT.exitB, rel));
    return PIT.laneN;
  }
  inPitLane(s: number, n: number) {
    const c = this.pitCentre(this.rel(s));
    return c !== null && n > this.hw + 0.5 && Math.abs(n - c) < PIT.laneHalf;
  }
  surfaceAt(s: number, n: number): Surface {
    const a = Math.abs(n);
    if (a <= this.hw) return 'asphalt';
    if (n > 0) {
      const c = this.pitCentre(this.rel(s));
      if (c !== null && (Math.abs(n - c) < PIT.laneHalf || (n > c && n < PIT.garageN && this.rel(s) > PIT.wallA && this.rel(s) < PIT.wallB))) return 'asphalt';
    }
    const right = n > 0;
    if (a <= this.hw + KERB_W && this.at(right ? this.kerbR : this.kerbL, s) > 0.5) return 'kerb';
    if (a <= this.hw + KERB_W + RUNOFF_W) return 'runoff';
    return this.at(right ? this.gravR : this.gravL, s) > 0.5 && a > this.hw + 7 ? 'gravel' : 'grass';
  }
  /** Smooth surface height without kerb profile: camber near the road, level beyond it. */
  baseHeight(s: number, n: number) {
    const lim = this.hw + 3;
    return this.at(this.elev, s) - dm.tan(this.at(this.bank, s)) * clamp(n, -lim, lim);
  }
  /** Physical height including kerb crown and small rumble strips. */
  heightAt(s: number, n: number) {
    let h = this.baseHeight(s, n);
    const e = Math.abs(n) - this.hw;
    if (e > 0 && e < KERB_W) {
      const k = this.at(n > 0 ? this.kerbR : this.kerbL, s);
      if (k > 0.01) h += k * (0.026 * dm.sin((Math.PI * e) / KERB_W) + 0.003 * dm.sin((2 * Math.PI * s) / 0.9) * smoothstep(0, 0.3, e));
    }
    return h;
  }
}
