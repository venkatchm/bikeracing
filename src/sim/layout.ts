/** Circuit geometry primitives: straights and corners (clothoid - arc - clothoid). Positive angle = right. */
import * as dm from './dmath.ts';
export interface Straight { kind: 'straight'; len: number }
export interface Corner { kind: 'corner'; name: string; angle: number; radius: number; ease: number }
export type Segment = Straight | Corner;
export const S = (len: number): Straight => ({ kind: 'straight', len });
export const C = (name: string, angle: number, radius: number, ease: number): Corner => ({ kind: 'corner', name, angle, radius, ease });

export interface RawPoint { x: number; z: number; heading: number; curvature: number }
export interface CornerSpan { name: string; start: number; apex: number; end: number; dir: number; radius: number }

/** Integrates segments from the origin heading +z. */
export function integrate(segs: Segment[], step: number) {
  const pts: RawPoint[] = [];
  const corners: CornerSpan[] = [];
  let x = 0, z = 0, h = 0, s = 0;
  for (const seg of segs) {
    let len: number, kAt: (d: number) => number;
    if (seg.kind === 'straight') { len = seg.len; kAt = () => 0; }
    else {
      const a = (Math.abs(seg.angle) * Math.PI) / 180, dir = Math.sign(seg.angle), k = 1 / seg.radius;
      const arc = a * seg.radius - seg.ease;
      if (arc < 0) throw new Error(`${seg.name}: clothoids too long for the corner angle`);
      len = arc + 2 * seg.ease;
      const e = seg.ease;
      kAt = (d) => dir * k * Math.min(1, d / e, (len - d) / e);
      corners.push({ name: seg.name, start: s, apex: s + len / 2, end: s + len, dir, radius: seg.radius });
    }
    const n = Math.max(1, Math.round(len / step)), d = len / n;
    for (let i = 0; i < n; i++) {
      const k = Math.max(-1, Math.min(1, kAt((i + 0.5) * d)));
      pts.push({ x, z, heading: h, curvature: kAt(i * d) });
      const hm = h + (k * d) / 2;
      x += dm.sin(hm) * d; z += dm.cos(hm) * d; h += k * d;
    }
    s += len;
  }
  return { pts, corners, length: s, end: { x, z, heading: h } };
}

/** Closes the loop exactly by solving two straights' lengths (linear once headings are fixed). */
export function closeLoop(segs: Segment[], i: number, j: number, step: number): Segment[] {
  const headingAt = (idx: number) => segs.slice(0, idx).reduce((h, q) => h + (q.kind === 'corner' ? (q.angle * Math.PI) / 180 : 0), 0);
  const out = segs.map((q) => ({ ...q }));
  (out[i] as Straight).len = 0.001; (out[j] as Straight).len = 0.001;
  const { end } = integrate(out, step);
  const a = headingAt(i), b = headingAt(j);
  const det = dm.sin(a) * dm.cos(b) - dm.sin(b) * dm.cos(a);
  if (Math.abs(det) < 0.05) throw new Error('closing straights are nearly parallel');
  const li = (-end.x * dm.cos(b) + end.z * dm.sin(b)) / det;
  const lj = (-end.z * dm.sin(a) + end.x * dm.cos(a)) / det;
  (out[i] as Straight).len = li; (out[j] as Straight).len = lj;
  return out;
}
