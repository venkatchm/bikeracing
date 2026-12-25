// Finds closed, non-overlapping variants of the hand-drafted circuit. Output is pasted into src/sim/track.ts.
import { S, C, integrate, closeLoop, type Segment } from '../src/sim/layout.ts';
import { makeRng } from '../src/sim/math.ts';
import { writeFileSync } from 'node:fs';
const rng = makeRng(Number(process.argv[2] ?? 1));
const j = (v: number, f: number) => v * (1 + (rng() * 2 - 1) * f);
let best: { score: number; segs: Segment[]; info: string } | null = null;
const t0 = Date.now(); let ok = 0;
while (Date.now() - t0 < 20000) {
  const a = [j(100, .15), -j(70, .3), j(105, .25), -j(70, .3), -j(45, .4), j(140, .2), -j(60, .35), j(65, .35), j(65, .3), -j(90, .25), j(85, .25)];
  const last = 360 - a.reduce((p, q) => p + q, 0);
  if (last < 60 || last > 150) continue;
  const segs: Segment[] = [
    S(590), C('T1', a[0], 46, 30), S(j(60, .4)), C('T2', a[1], 75, 28), S(j(230, .3)), C('T3', a[2], 62, 30), S(j(140, .5)),
    C('T4', a[3], 115, 40), S(j(40, .5)), C('T5', a[4], 190, 45), S(j(330, .3)), C('T6', a[5], 27, 20), S(j(200, .4)),
    C('T7', a[6], 72, 28), S(20), C('T8', a[7], 72, 28), S(j(230, .4)), C('T9', a[8], 150, 50), S(j(200, .4)),
    C('T10', a[9], 44, 24), S(j(180, .5)), C('T11', a[10], 90, 36), S(j(160, .4)), C('T12', last, 68, 34), S(500)];
  let c: Segment[]; try { c = closeLoop(segs, 18, 24, 4); } catch { continue; }
  let c2 = c;
  const mainLen = (c2[24] as any).len, q = (c2[18] as any).len;
  if (mainLen < 440 || mainLen > 620 || q < 90 || q > 600) continue;
  const r = integrate(c2, 10); const P = r.pts, n = P.length;
  if (r.length < 4300 || r.length > 5000) continue;
  let sep = 1e9;
  for (let i = 0; i < n; i += 2) for (let k = i + 1; k < n; k += 2) {
    const ds = Math.min(k - i, n - k + i) * 10; if (ds < 260) continue;
    const d = Math.hypot(P[i].x - P[k].x, P[i].z - P[k].z); if (d < sep) sep = d; }
  if (sep < 60) continue; ok++;
  const w = Math.max(...P.map(p => p.x)) - Math.min(...P.map(p => p.x)), h = Math.max(...P.map(p => p.z)) - Math.min(...P.map(p => p.z));
  const score = Math.min(sep, 130) - Math.abs(r.length - 4600) / 20 - Math.max(0, 0.6 - Math.min(w, h) / Math.max(w, h)) * 60;
  if (!best || score > best.score) best = { score, segs: c2, info: `len ${r.length.toFixed(0)} sep ${sep.toFixed(0)} main ${mainLen.toFixed(0)} box ${w.toFixed(0)}x${h.toFixed(0)}` };
}
if (!best) { console.log('none'); process.exit(); }
console.log(ok, best.info);
console.log(best.segs.map(q => q.kind === 'straight' ? `S(${q.len.toFixed(1)})` : `C('${q.name}', ${q.angle.toFixed(1)}, ${q.radius}, ${q.ease})`).join(', '));
const r = integrate(best.segs, 5), xs = r.pts.map(p => p.x), zs = r.pts.map(p => p.z);
const x0 = Math.min(...xs) - 60, z1 = Math.max(...zs) + 60;
const W = Math.max(...xs) - x0 + 60, H = z1 - Math.min(...zs) + 60;
const cAt = r.corners.map(c => ({ n: c.name, p: r.pts[Math.floor(c.apex / r.length * r.pts.length)] }));
writeFileSync(process.argv[3] ?? '/tmp/l.svg', `<svg xmlns="http://www.w3.org/2000/svg" width="700" viewBox="0 0 ${W} ${H}"><rect width="100%" height="100%" fill="#fff"/><path fill="none" stroke="#222" stroke-width="14" d="M${r.pts.map(p => `${(p.x - x0).toFixed(1)},${(z1 - p.z).toFixed(1)}`).join('L')}Z"/>${cAt.map(c => `<text font-size="40" fill="red" x="${c.p.x - x0}" y="${z1 - c.p.z}">${c.n}</text>`).join('')}<circle cx="${-x0}" cy="${z1}" r="14" fill="blue"/></svg>`);
