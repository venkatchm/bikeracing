import * as dm from './dmath.ts';
import { clamp, lerp, mod } from './math.ts';
import type { Track } from './track.ts';

export interface RaceLine { n: Float64Array; curv: Float64Array; speed: Float64Array; brake: Uint8Array; time: number }

const curvature = (ax: number, az: number, bx: number, bz: number, cx: number, cz: number) => {
  const x1 = bx - ax, z1 = bz - az, x2 = cx - bx, z2 = cz - bz, x3 = cx - ax, z3 = cz - az;
  const d = Math.sqrt((x1 * x1 + z1 * z1) * (x2 * x2 + z2 * z2) * (x3 * x3 + z3 * z3));
  return d < 1e-9 ? 0 : (2 * (z1 * x2 - x1 * z2)) / d; // positive = right
};

/** Minimum-curvature-variation line (after R. Coulom's K1999), then a forward/backward speed profile. */
export function buildRaceLine(t: Track, margin = 0.7): RaceLine {
  const N = t.count, n = new Float64Array(N), X = new Float64Array(N), Z = new Float64Array(N);
  const nx = Float64Array.from(t.heading, dm.cos), nz = Float64Array.from(t.heading, (h) => -dm.sin(h));
  const put = (i: number, v: number) => { n[i] = clamp(v, -t.hw + margin, t.hw - margin); X[i] = t.x[i] + nx[i] * n[i]; Z[i] = t.z[i] + nz[i] * n[i]; };
  for (let i = 0; i < N; i++) put(i, 0);
  const steps = [128, 64, 32, 16, 8, 4, 2, 1];
  for (const st of steps) {
    const idx: number[] = []; for (let i = 0; i + st / 2 < N; i += st) idx.push(i);
    const m = idx.length;
    for (let it = 0; it < 60 * Math.sqrt(st) + 40; it++) for (let q = 0; q < m; q++) {
      const pp = idx[mod(q - 2, m)], p = idx[mod(q - 1, m)], i = idx[q], nx1 = idx[(q + 1) % m], nn = idx[(q + 2) % m];
      const r1 = curvature(X[pp], Z[pp], X[p], Z[p], X[i], Z[i]), r2 = curvature(X[i], Z[i], X[nx1], Z[nx1], X[nn], Z[nn]);
      const l1 = dm.hypot(X[i] - X[p], Z[i] - Z[p]), l2 = dm.hypot(X[nx1] - X[i], Z[nx1] - Z[i]);
      const target = (l2 * r1 + l1 * r2) / (l1 + l2);
      // Secant step: curvature is locally linear in lateral offset.
      const k0 = curvature(X[p], Z[p], X[i], Z[i], X[nx1], Z[nx1]), old = n[i], e = 0.01;
      const x = X[i] + nx[i] * e, z = Z[i] + nz[i] * e, k1 = curvature(X[p], Z[p], x, z, X[nx1], Z[nx1]);
      const g = (k1 - k0) / e;
      if (Math.abs(g) > 1e-9) put(i, old + clamp((target - k0) / g, -1.5, 1.5));
    }
    for (let q = 0; q < m; q++) { const a = idx[q], b = idx[(q + 1) % m], len = mod(b - a, N); for (let k = 1; k < len; k++) put((a + k) % N, lerp(n[a], n[b], k / len)); }
  }
  const curv = new Float64Array(N), ds = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const a = mod(i - 3, N), b = (i + 3) % N, c = (i + 1) % N;
    curv[i] = curvature(X[a], Z[a], X[i], Z[i], X[b], Z[b]); ds[i] = dm.hypot(X[c] - X[i], Z[c] - Z[i]);
  }
  const sm = curv.slice(); for (let i = 0; i < N; i++) { let s = 0; for (let k = -3; k <= 3; k++) s += sm[mod(i + k, N)]; curv[i] = s / 7; }
  const { speed, brake, time } = speedProfile(t, curv, ds, 1);
  return { n, curv, speed, brake, time };
}

/** Quasi-static target speeds. `pace` scales the acceleration envelope (1 = a quick club racer). */
export function speedProfile(t: Track, curv: Float64Array, ds: Float64Array | null, pace: number) {
  const N = t.count, v = new Float64Array(N), brake = new Uint8Array(N), g = 9.81, d = (i: number) => (ds ? ds[i] : t.ds);
  const ay = 1.2 * g * pace, ab = 0.88 * g * pace;
  // Hills: a crest takes weight off the tyres and a dip adds it, both with speed squared; going downhill, gravity works against the brakes.
  const crest = Float64Array.from(v, (_, i) => t.crestAt(i * t.ds)), grade = Float64Array.from(v, (_, i) => (t.at(t.elev, i * t.ds + 3) - t.at(t.elev, i * t.ds - 3)) / 6), press = (vv: number, i: number) => clamp(1 + (crest[i] * vv * vv) / g, 0.35, 1.25);
  for (let i = 0; i < N; i++) v[i] = Math.min(96, Math.sqrt((ay + Math.abs(t.bank[i]) * g) / Math.max(1e-4, Math.abs(curv[i]) - (ay / g) * Math.min(crest[i], 0.0008))));
  const left = (vv: number, i: number, m: number) => { const w = press(vv, i), u = (vv * vv * Math.abs(curv[i])) / (ay * w); return m * w * Math.sqrt(Math.max(0.02, 1 - Math.min(1, u * u))); };
  for (let q = 0; q < 2 * N; q++) { const i = q % N, j = (i + 1) % N, vi = v[i]; const pw = Math.min(0.95 * g, 165000 / (245 * Math.max(vi, 8))) - 0.0008 * vi * vi - g * grade[i]; v[j] = Math.min(v[j], Math.sqrt(vi * vi + 2 * Math.max(0, Math.min(pw, left(vi, i, 0.95 * g))) * d(i))); }
  for (let q = 2 * N; q > 0; q--) { const j = q % N, i = mod(q - 1, N); const lim = Math.sqrt(v[j] * v[j] + 2 * Math.max(1.5, left(v[j], j, ab) + 0.0008 * v[j] * v[j] + g * grade[i]) * d(i)); if (lim < v[i]) { v[i] = lim; } }
  let time = 0;
  for (let i = 0; i < N; i++) { const j = (i + 1) % N; const a = (v[j] * v[j] - v[i] * v[i]) / (2 * d(i)); brake[i] = a < -2.5 ? 1 : 0; time += (2 * d(i)) / (v[i] + v[j]); }
  return { speed: v, brake, time };
}
