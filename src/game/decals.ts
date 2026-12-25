/** Team graphics: one sheet per team holding its name, number and sponsors, laid onto the bodywork, leathers and helmet. Every name is invented for this game. */
import type { Scene } from '@babylonjs/core/scene';
import { FONT, tex } from './canvasTex.ts';
import type { Geo, Team } from './models.ts';

const W = 2048, H = 2048; type Cell = [x: number, y: number, w: number, h: number];
const SPONSORS: [string, string | null, string][] = [['TERSA', '#f7f5f0', '#f2552c'], ['PELLARO', '#14171c', '#f3c33c'], ['SOLVANE', '#1c3f9e', '#ffffff'], ['AXOVOLT', '#0f1114', '#5fe04a'], ['VALDORO', '#0e4a56', '#ece7dc'], ['RIDGEWAY', '#ffffff', '#14171c'], ['LUMEK', '#ffd23a', '#14171c'], ['CORDIX', '#c4161c', '#ffffff']];
const cells: Record<string, Cell> = { word: [0, 0, 1024, 256], num: [1024, 0, 512, 256], name: [1536, 0, 512, 128], plain: [1536, 128, 512, 128], plate: [0, 512, 680, 480], suit: [0, 1024, 760, 1024] }; SPONSORS.forEach(([n], i) => { cells[n] = [(i % 4) * 512, 256 + Math.floor(i / 4) * 128, 512, 128]; });
export interface Place { cell: string; axis: 0 | 1 | 2; sign: number; u: [number, number]; v: [number, number]; d?: [number, number]; /** Lettering runs down the panel. */ turn?: boolean; /** How squarely a surface must face this way to carry the graphic. */ face?: number }
const both = (p: Omit<Place, 'sign'>): Place[] => [{ ...p, sign: 1 }, { ...p, sign: -1 }];

export const BIKE: Place[] = [
  ...both({ cell: 'word', axis: 0, u: [0.12, 0.46], v: [0.555, 0.64] }), ...both({ cell: 'plate', axis: 0, u: [0.19, 0.455], v: [0.645, 0.832] }), ...both({ cell: 'plate', axis: 0, u: [-0.68, -0.5], v: [0.885, 1.012] }),
  { cell: 'plate', axis: 2, sign: 1, u: [-0.115, 0.115], v: [0.775, 0.925], d: [0.5, 1.2] },
  ...both({ cell: 'SOLVANE', axis: 0, u: [0.2, 0.42], v: [0.468, 0.524] }), ...both({ cell: 'TERSA', axis: 0, u: [0.0, 0.17], v: [0.385, 0.43] }), ...both({ cell: 'AXOVOLT', axis: 0, u: [-0.02, 0.18], v: [0.8, 0.852] }), ...both({ cell: 'LUMEK', axis: 0, u: [0.52, 0.66], v: [0.69, 0.728] }),
];
export const FENDER: Place[] = both({ cell: 'CORDIX', axis: 0, u: [0.6, 0.82], v: [0.565, 0.622] });
/** Measured on the leathers in their standing pose: arms out and down, front towards +z. */
export const SUIT: Place[] = [
  { cell: 'suit', axis: 2, sign: -1, u: [-0.2, 0.2], v: [0.86, 1.45], d: [0, 1], face: -0.35 },
  { cell: 'word', axis: 2, sign: 1, u: [-0.146, -0.014], v: [1.284, 1.326] }, { cell: 'PELLARO', axis: 2, sign: 1, u: [0.018, 0.128], v: [1.295, 1.3225] }, { cell: 'SOLVANE', axis: 2, sign: 1, u: [0.018, 0.128], v: [1.26, 1.2875] },
  ...both({ cell: 'AXOVOLT', axis: 0, u: [-0.03, 0.022], v: [0.74, 0.93], turn: true }), ...both({ cell: 'RIDGEWAY', axis: 0, u: [-0.034, 0.012], v: [1.3, 1.41], turn: true }),
  ...both({ cell: 'CORDIX', axis: 2, u: [0.055, 0.14], v: [0.78, 0.8] }).filter((p) => p.sign > 0),
];
export const HELMET: Place[] = [...both({ cell: 'num', axis: 0, u: [-0.1, 0], v: [1.7, 1.755] }), ...both({ cell: 'TERSA', axis: 0, u: [-0.05, 0.05], v: [1.615, 1.64] }), { cell: 'name', axis: 2, sign: -1, u: [-0.075, 0.075], v: [1.66, 1.7] }];

/** Lettering for the back of the suit. The leather, its panels and seams are part of the suit itself (tools/assets/suitmodel.py). */
function leathers(c: CanvasRenderingContext2D, t: Team, [cx, cy, cw, ch]: Cell) {
  const X = (m: number) => cx + ((m + 0.2) / 0.4) * cw, Y = (m: number) => cy + (1 - (m - 0.86) / 0.59) * ch, main = t.suit?.[0] ?? t.main, second = t.suit?.[1] ?? t.second, ink = (on: string) => (lum(on) > 128 ? '#15171b' : '#f7f5f0');
  c.textAlign = 'center'; c.textBaseline = 'middle'; c.save(); c.translate(X(0), Y(1.2)); c.scale(1, 0.92); c.font = `italic 900 330px ${FONT}`; c.fillStyle = ink(main); c.fillText(String(t.num), 0, 0, 330); c.restore();
  c.font = `italic 900 62px ${FONT}`; c.fillStyle = ink(second); c.fillText(t.rider === 'You' ? t.name : t.rider.split(' ')[1].toUpperCase(), X(0), Y(1.372), 190);
}
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), lum = (h: string) => { const [r, g, b] = rgb(h); return 0.3 * r + 0.59 * g + 0.11 * b; };
export const sheet = (scene: Scene, t: Team) => tex(scene, 'sheet' + t.num, W, H, (c) => {
  const ink = lum(t.main) > 128 ? '#14171c' : '#f7f5f0', edge = ink === '#14171c' ? '#f7f5f0' : '#14171c'; c.clearRect(0, 0, W, H); c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
  c.font = `italic 900 230px ${FONT}`; c.fillStyle = ink; c.fillText(t.name, 512, 140, 960);
  c.font = `italic 900 250px ${FONT}`; c.lineWidth = 24; c.strokeStyle = ink; c.strokeText(String(t.num), 1280, 140, 440); c.fillStyle = Math.abs(lum(t.accent) - lum(ink)) > 70 ? t.accent : edge; c.fillText(String(t.num), 1280, 140, 440);
  c.font = `italic 900 118px ${FONT}`; c.lineWidth = 14; c.strokeStyle = edge; const nm = t.rider === 'You' ? 'APEX LINE' : t.rider.split(' ')[1].toUpperCase(); c.strokeText(nm, 1792, 70, 480); c.fillStyle = ink; c.fillText(nm, 1792, 70, 480);
  // Number plates: a plain panel in the opposite tone to the bodywork, so the number reads from any side and at any distance.
  const dark = lum(t.main) > 105, panel = dark ? '#111418' : '#f7f5f0', digit = dark ? '#ffffff' : '#111418', n = String(t.num); { const [x, y, w, h] = cells.plate; c.fillStyle = panel; c.beginPath(); c.roundRect(x + 6, y + 6, w - 12, h - 12, 60); c.fill(); c.lineWidth = 20; c.strokeStyle = t.accent; c.beginPath(); c.roundRect(x + 20, y + 20, w - 40, h - 40, 48); c.stroke(); c.font = `italic 900 470px ${FONT}`; c.fillStyle = digit; c.fillText(n, x + w / 2, y + h / 2 + 22, w - 90); }
  leathers(c, t, cells.suit);
  for (const [n, bg, fg] of SPONSORS) { const [x, y, w, h] = cells[n]; if (bg) { c.fillStyle = bg; c.beginPath(); c.roundRect(x + 4, y + 4, w - 8, h - 8, 10); c.fill(); } c.fillStyle = fg; c.font = `italic 900 112px ${FONT}`; c.fillText(n, x + w / 2, y + h / 2 + 8, w - 50); }
}, true, true);

/** Cuts each graphic out of the surface it sits on, so it follows the panel and bends with the leathers. */
export function lay(g: Geo, places: Place[], shift: number[] = [0, 0, 0], bones = 16): Geo {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [], ws: number[] = [], js: number[] = [], P = g.pos, N = g.nor, S = 8 + (g.w ? bones : 0);
  const get = (i: number, ua: number, va: number) => { const o = new Array<number>(S).fill(0); for (let k = 0; k < 3; k++) { o[k] = P[i * 3 + k]; o[3 + k] = N[i * 3 + k]; } o[6] = P[i * 3 + ua] + shift[ua]; o[7] = P[i * 3 + va] + shift[va]; if (g.w) for (let k = 0; k < 4; k++) o[8 + g.j![i * 4 + k]] += g.w[i * 4 + k]; return o; };
  for (const p of places) {
    const ua = p.axis === 0 ? 2 : 0, va = p.axis === 1 ? 2 : 1, [cx, cy, cw, ch] = cells[p.cell], flip = p.axis === 0 ? p.sign < 0 : p.sign > 0;
    for (let t = 0; t < g.idx.length; t += 3) {
      const v = [g.idx[t], g.idx[t + 1], g.idx[t + 2]], out = (k: number, r: [number, number]) => { const a = P[v[0] * 3 + k] + shift[k], b = P[v[1] * 3 + k] + shift[k], c = P[v[2] * 3 + k] + shift[k]; return Math.max(a, b, c) <= r[0] || Math.min(a, b, c) >= r[1]; };
      if (out(ua, p.u) || out(va, p.v) || ((N[v[0] * 3 + p.axis] + N[v[1] * 3 + p.axis] + N[v[2] * 3 + p.axis]) / 3) * p.sign < (p.face ?? 0.4)) continue; const d = ((P[v[0] * 3 + p.axis] + P[v[1] * 3 + p.axis] + P[v[2] * 3 + p.axis]) / 3) * p.sign; if (p.d ? d < p.d[0] || d > p.d[1] : p.axis === 0 && d < 0.01) continue;
      let poly = v.map((i) => get(i, ua, va));
      for (const [e, lim, s] of [[6, p.u[0], 1], [6, p.u[1], -1], [7, p.v[0], 1], [7, p.v[1], -1]] as const) { const q: number[][] = []; for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length], da = (a[e] - lim) * s, db = (b[e] - lim) * s; if (da >= 0) q.push(a); if (da >= 0 !== db >= 0) { const f = da / (da - db); q.push(a.map((x, k) => x + (b[k] - x) * f)); } } poly = q; if (poly.length < 3) break; }
      if (poly.length < 3) continue; const base = pos.length / 3;
      for (const o of poly) { const l = Math.hypot(o[3], o[4], o[5]) || 1; for (let k = 0; k < 3; k++) { pos.push(o[k] + (o[3 + k] / l) * 0.0018); nor.push(o[3 + k] / l); } let a = (o[6] - p.u[0]) / (p.u[1] - p.u[0]), b = (o[7] - p.v[0]) / (p.v[1] - p.v[0]); if (flip) a = 1 - a; if (p.turn) [a, b] = [1 - b, a]; uv.push((cx + 2 + a * (cw - 4)) / W, 1 - (cy + 2 + (1 - b) * (ch - 4)) / H); if (g.w) { const top = o.slice(8).map((x, i) => [x, i]).sort((x, y) => y[0] - x[0]).slice(0, 4), sum = top.reduce((x, y) => x + y[0], 0); for (const [x, i] of top) { ws.push(x / sum); js.push(i); } } }
      for (let i = 1; i < poly.length - 1; i++) idx.push(base, base + i, base + i + 1);
    }
  }
  // A small plate across the tail, facing whoever is behind.
  if (places === BIKE) { const [cx, cy, cw, ch] = cells.plate, b = pos.length / 3, c = [0, 0.962, -0.722], hw = 0.058, hh = 0.042, t = 0.5; for (const back of [0, 1]) for (const [u, v] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { pos.push(c[0] + u * hw, c[1] + v * hh * Math.cos(t), c[2] + v * hh * Math.sin(t) + back * 0.004); nor.push(0, back ? -Math.sin(t) : Math.sin(t), back ? Math.cos(t) : -Math.cos(t)); uv.push((cx + 8 + ((u + 1) / 2) * (cw - 16)) / W, 1 - (cy + 8 + ((1 - v) / 2) * (ch - 16)) / H); } idx.push(b, b + 1, b + 2, b + 2, b + 1, b + 3, b + 4, b + 6, b + 5, b + 5, b + 6, b + 7, b, b + 2, b + 1, b + 1, b + 2, b + 3); }
  return { pos: new Float32Array(pos), nor: new Float32Array(nor), uv: new Float32Array(uv), idx: new Uint32Array(idx), ...(g.w ? { w: new Float32Array(ws), j: new Float32Array(js) } : {}) };
}
