/** Race parts added to the base motorcycle: wings, brake ducts, tyre covers and lever guards. Original shapes, one vertex-coloured mesh per moving section. */
import type { Scene } from '@babylonjs/core/scene';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { makeRng } from '../sim/math.ts';
import type { PieceKind } from '../sim/wreck.ts';
import type { Team } from './models.ts';

type P4 = [x: number, y: number, z: number, size: number];
const CARBON = '#17181b', lin = (h: string) => { const c = Color3.FromHexString(h).toLinearSpace(); return [c.r, c.g, c.b, 1]; };
class Build {
  pos: number[] = []; nor: number[] = []; col: number[] = []; idx: number[] = []; /** Vertex ranges of parts that can break off. */ cut: [bit: number, from: number, to: number][] = []; part(bit: number, fn: () => void) { const a = this.pos.length / 3; fn(); this.cut.push([bit, a, this.pos.length / 3]); }
  /** Sweeps a section along smoothed points. `wing`: a flat aerofoil whose chord lies along `chord`; otherwise a round bar. */
  sweep(pts: P4[], colour: (t: number) => string, o: { thick?: number; chord?: Vector3; seg?: number } = {}) {
    const seg = o.seg ?? 5, line: P4[] = [], at = (i: number) => pts[Math.max(0, Math.min(pts.length - 1, i))];
    for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < seg || (i === pts.length - 2 && k === seg); k++) { const t = k / seg, a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2); line.push([0, 1, 2, 3].map((e) => 0.5 * (2 * b[e] + (c[e] - a[e]) * t + (2 * a[e] - 5 * b[e] + 4 * c[e] - d[e]) * t * t + (3 * b[e] - a[e] - 3 * c[e] + d[e]) * t * t * t)) as P4); }
    const N = 12, base = this.pos.length / 3, L = line.length - 1;
    line.forEach((p, i) => {
      const a = line[Math.max(0, i - 1)], b = line[Math.min(L, i + 1)], tan = new Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(), c0 = o.chord ?? (Math.abs(tan.y) < 0.8 ? new Vector3(0, 1, 0) : new Vector3(0, 0, 1)), ch = c0.subtract(tan.scale(Vector3.Dot(c0, tan))).normalize(), up = Vector3.Cross(tan, ch), c = lin(colour(i / L));
      for (let k = 0; k < N; k++) { const q = (k / N) * Math.PI * 2, cs = Math.cos(q), sn = Math.sin(q), wing = !!o.thick, u = wing ? cs * p[3] * 0.5 : cs * p[3], w = wing ? sn * o.thick! * 0.5 * (0.35 + 0.65 * Math.min(1, (cs + 1) * 0.9)) : sn * p[3]; this.pos.push(p[0] + ch.x * u + up.x * w, p[1] + ch.y * u + up.y * w, p[2] + ch.z * u + up.z * w); const nu = wing ? cs * 0.35 : cs, nl = Math.hypot(nu, sn) || 1; this.nor.push((ch.x * nu + up.x * sn) / nl, (ch.y * nu + up.y * sn) / nl, (ch.z * nu + up.z * sn) / nl); this.col.push(...c); }
    });
    for (let i = 0; i < L; i++) for (let k = 0; k < N; k++) { const a = base + i * N + k, b = base + i * N + ((k + 1) % N); this.idx.push(a, b, a + N, b, b + N, a + N); }
    for (const [r, s] of [[0, 1], [L, -1]]) for (let k = 1; k < N - 1; k++) { const a = base + r * N; if (s > 0) this.idx.push(a, a + k + 1, a + k); else this.idx.push(a, a + k, a + k + 1); }
  }
  mesh(scene: Scene, name: string) { const d = new VertexData(); d.positions = this.pos; d.normals = this.nor; d.colors = this.col; d.indices = this.idx; const m = new Mesh(name, scene); d.applyToMesh(m); return m; }
}
export interface Parts { chassis: Mesh; lower: Mesh; swing: Mesh; fork: Mesh | null; /** Hides the chassis parts whose bits are set. */ strip: (bits: number) => void }
const F = new Vector3(0, 0.12, 1);
const wing = (b: Build, x: number, team: Team, lod: number, seg: number) => {
    // Front wing: out from the nose, down the end plate and back in, as one closed loop, with a second blade inside it.
    b.sweep([[x * 0.13, 0.905, 0.665, 0.12], [x * 0.2, 0.9, 0.655, 0.125], [x * 0.285, 0.868, 0.625, 0.115], [x * 0.318, 0.83, 0.605, 0.11], [x * 0.312, 0.785, 0.6, 0.11], [x * 0.265, 0.742, 0.61, 0.115], [x * 0.2, 0.722, 0.625, 0.12], [x * 0.13, 0.725, 0.635, 0.12]], (t) => (t > 0.38 && t < 0.56 ? team.accent : t <= 0.38 ? team.main : CARBON), { thick: 0.014, chord: F, seg });
    b.sweep([[x * 0.14, 0.822, 0.665, 0.07], [x * 0.22, 0.818, 0.65, 0.07], [x * 0.308, 0.806, 0.618, 0.065]], () => CARBON, { thick: 0.009, chord: F, seg: lod ? 1 : 3 });
};
const blade = (b: Build, x: number, lod: number) => {
    // Side blade low on the fairing.
    b.sweep([[x * 0.188, 0.47, 0.3, 0.2], [x * 0.232, 0.41, 0.28, 0.18], [x * 0.238, 0.33, 0.25, 0.15], [x * 0.196, 0.27, 0.22, 0.14]], () => CARBON, { thick: 0.009, chord: new Vector3(0, 0.05, 1), seg: lod ? 1 : 4 });
};
const tail = (b: Build, x: number, team: Team, lod: number) => {
    // Tail: an upright fin each side and a small level one outside it.
    b.sweep([[x * 0.07, 0.965, -0.64, 0.13], [x * 0.083, 1.02, -0.665, 0.105], [x * 0.092, 1.075, -0.695, 0.07]], (t) => (t > 0.62 ? team.accent : team.second), { thick: 0.01, chord: new Vector3(0, 0.25, 1), seg: lod ? 1 : 3 });
    b.sweep([[x * 0.075, 0.955, -0.63, 0.11], [x * 0.125, 0.965, -0.65, 0.095], [x * 0.168, 0.985, -0.68, 0.06]], () => team.main, { thick: 0.01, chord: new Vector3(0, 0.12, 1), seg: lod ? 1 : 3 });
};
/** All points are in bike space (x right, y up, z forward, metres); each section is shifted to its own pivot. */
export function raceParts(scene: Scene, team: Team, lod: number, piv: { head: number[]; swing: number[] }): Parts {
  const seg = lod ? 2 : 6, out = {} as Record<string, Mesh>, cuts: Build['cut'] = [], whole: number[] = [], make = (name: string, p: number[], fn: (b: Build, x: number) => void) => { const b = new Build(); fn(b, 1); fn(b, -1); const m = b.mesh(scene, name); for (let i = 0; i < b.pos.length; i += 3) { b.pos[i] -= p[0]; b.pos[i + 1] -= p[1]; b.pos[i + 2] -= p[2]; } m.setVerticesData('position', b.pos, b.cut.length > 0); m.refreshBoundingInfo(); if (b.cut.length) { cuts.push(...b.cut); whole.push(...b.pos); } out[name] = m; };
  make('p.chassis', [0, 0, 0], (b, x) => {
    b.part(x > 0 ? 2 : 1, () => wing(b, x, team, lod, seg)); b.part(8, () => blade(b, x, lod)); b.part(4, () => tail(b, x, team, lod));
    if (x > 0) b.sweep([[0, 0.985, -0.66, 0.02], [0, 1.02, -0.67, 0.017], [0, 1.03, -0.69, 0.019], [0, 1.03, -0.725, 0.017]], () => CARBON, { seg: 2 });
  });
  make('p.lower', piv.head, (b, x) => {
    b.sweep([[x * 0.118, 0.46, 0.665, 0.07], [x * 0.128, 0.4, 0.69, 0.095], [x * 0.13, 0.32, 0.72, 0.1], [x * 0.122, 0.25, 0.735, 0.07]], () => CARBON, { thick: 0.01, chord: new Vector3(0, 0.1, 1), seg: lod ? 1 : 4 });
  });
  make('p.swing', piv.swing, (b, x) => {
    b.sweep([[x * 0.125, 0.44, -0.55, 0.16], [x * 0.138, 0.36, -0.6, 0.19], [x * 0.138, 0.27, -0.64, 0.17]], () => CARBON, { thick: 0.01, chord: new Vector3(0, 0.1, 1), seg: lod ? 1 : 4 });
    if (x > 0) b.sweep([[-0.12, 0.2, -0.5, 0.15], [-0.05, 0.165, -0.49, 0.17], [0.05, 0.165, -0.49, 0.17], [0.12, 0.2, -0.5, 0.15]], () => CARBON, { thick: 0.01, chord: new Vector3(0, 0.25, 1), seg: lod ? 1 : 4 });
    // Tyre hugger over the front of the rear wheel.
    if (x > 0) for (const q of [-0.07, 0, 0.07]) b.sweep([[q, 0.42, -0.41, 0.075], [q, 0.56, -0.455, 0.075], [q, 0.655, -0.55, 0.075], [q, 0.69, -0.66, 0.07]], () => CARBON, { thick: 0.007, chord: new Vector3(1, 0, 0), seg: lod ? 1 : 3 });
  });
  if (!lod) make('p.fork', piv.head, (b, x) => b.sweep([[x * 0.292, 0.885, 0.505, 0.011], [x * 0.306, 0.885, 0.535, 0.009], [x * 0.3, 0.882, 0.585, 0.008], [x * 0.25, 0.88, 0.606, 0.007]], () => (x > 0 ? team.accent : CARBON), { seg: 4 }));
  return { chassis: out['p.chassis'], lower: out['p.lower'], swing: out['p.swing'], fork: out['p.fork'] ?? null, strip: (bits) => { const p = whole.slice(); for (const [bit, a, z] of cuts) if (bits & bit) for (let i = a; i < z; i++) { p[i * 3] = 0; p[i * 3 + 1] = 0.6; p[i * 3 + 2] = 0; } out['p.chassis'].updateVerticesData('position', p); } };
}
/** One broken-off part, centred on itself and lying flat. */
export function pieceMesh(scene: Scene, team: Team, kind: PieceKind, v: number) {
  const b = new Build(); if (kind === 'wingL') wing(b, -1, team, 0, 4); else if (kind === 'wingR') wing(b, 1, team, 0, 4); else if (kind === 'tail') tail(b, 1, team, 0); else if (kind === 'blade') blade(b, 1, 0); else if (kind === 'duct') b.sweep([[0.118, 0.46, 0.665, 0.07], [0.128, 0.4, 0.69, 0.095], [0.13, 0.32, 0.72, 0.1], [0.122, 0.25, 0.735, 0.07]], () => CARBON, { thick: 0.01, chord: new Vector3(0, 0.1, 1), seg: 3 });
  else {
    // A splinter of fairing up to 40 cm long: bent and jagged, painted outside with a band of the second colour, bare carbon inside and along the torn edge.
    const r = makeRng(v * 97 + 13), n = 13, R = 0.065 + 0.03 * v, long = 1.35 + 0.5 * r(), rim = Array.from({ length: n }, (_, i) => { const a = ((i + 0.6 * r()) / n) * 6.283, q = R * (0.6 + 0.5 * r() - (i % 3 === 1 ? 0.2 : 0)); return [Math.cos(a) * q * long, Math.sin(a) * q]; }), at = (x: number, z: number, y: number) => [x, 0.03 - 2.6 * x * x - 1.2 * z * z + y, z];
    const tri = (P: number[][], col: string, up: number) => { const o = b.pos.length / 3; for (const [x, h, z] of P) { b.pos.push(x, h, z); const l = Math.hypot(5.2 * x, 1, 2.4 * z); b.nor.push((5.2 * x * up) / l, up / l, (2.4 * z * up) / l); b.col.push(...lin(col).map((c, k) => (k < 3 ? c * 0.72 : c))); } for (let i = 1; i + 1 < P.length; i++) b.idx.push(o, ...(up > 0 ? [o + i, o + i + 1] : [o + i + 1, o + i])); };
    rim.forEach(([x, z], i) => { const [x2, z2] = rim[(i + 1) % n], k = 0.72 + 0.16 * r(), k2 = 0.72 + 0.16 * r(), band = i > 7 && i < 11 ? team.accent : i === 3 ? team.second : team.main; tri([at(0, 0, 0.004), at(x * k, z * k, 0.004), at(x2 * k2, z2 * k2, 0.004)], band, 1); tri([at(x * k, z * k, 0.003), at(x, z, 0.001), at(x2, z2, 0.001), at(x2 * k2, z2 * k2, 0.003)], CARBON, 1); tri([at(0, 0, 0), at(x, z, 0), at(x2, z2, 0)], CARBON, -1); });
  }
  const lo = [9, 9, 9], hi = [-9, -9, -9]; for (let i = 0; i < b.pos.length; i++) { lo[i % 3] = Math.min(lo[i % 3], b.pos[i]); hi[i % 3] = Math.max(hi[i % 3], b.pos[i]); }
  // Lay the thinnest direction upwards.
  const size = hi.map((h, k) => h - lo[k]), thin = size.indexOf(Math.min(...size)), turn = (a: number[], i: number) => { const [x, y, z] = [a[i], a[i + 1], a[i + 2]]; if (thin === 0) { a[i] = y; a[i + 1] = -x; } else if (thin === 2) { a[i + 1] = -z; a[i + 2] = y; } };
  for (let i = 0; i < b.pos.length; i += 3) { for (let k = 0; k < 3; k++) b.pos[i + k] -= (lo[k] + hi[k]) / 2; turn(b.pos, i); turn(b.nor, i); } return b.mesh(scene, 'piece.' + kind);
}
