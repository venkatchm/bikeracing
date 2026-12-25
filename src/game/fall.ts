/**
 * A rider coming off: a jointed body that leaves the bike with the speed it had, tumbles, slides and comes to rest on whatever is under it.
 * Picture only. The race itself follows the bike, so nothing here can change a result, and other bikes do not collide with the body.
 */
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { clamp } from '../sim/math.ts';
import { PIT, type Track } from '../sim/track.ts';

/** Body points, with the radius of the body around each and its share of the weight. */
const PARTS: Record<string, [r: number, m: number]> = {
  pelvis: [0.125, 9], spine: [0.12, 8], chest: [0.135, 10], neck: [0.09, 3], head: [0.15, 5], uaL: [0.085, 3], uaR: [0.085, 3], faL: [0.06, 1.6], faR: [0.06, 1.6], haL: [0.055, 1], haR: [0.055, 1],
  thL: [0.105, 6], thR: [0.105, 6], shL: [0.08, 3.5], shR: [0.08, 3.5], ftL: [0.065, 1.4], ftR: [0.065, 1.4], toeL: [0.04, 0.5], toeR: [0.04, 0.5],
};
export const BODY = Object.keys(PARTS);
interface Pt { p: Vector3; q: Vector3; v: Vector3; r: number; w: number; g: number; mu: number; near: number; lim: number; side: number; nx: number; nz: number; n: number }
/** Keeps two points between lo and hi apart. `k` below 1 makes it give. */
interface Link { a: Pt; b: Pt; lo: number; hi: number; k: number }
const H = 1 / 240, V = (x: number, y: number, z: number) => new Vector3(x, y, z);

export interface Throw { /** Speed of the bike, world axes. */ vx: number; vz: number; yaw: number; side: number; kind: string }
export class Fall {
  readonly at: Record<string, Vector3> = {}; private pts: Record<string, Pt> = {}; private all: Pt[] = []; private links: Link[] = []; private track: Track; private t = 0; private acc = 0; private still = 0; private landed = false;
  /** Where the bike lies, so the body does not end up inside it. */ bike = { x: 0, y: 0, z: 0, yaw: 0 };
  constructor(track: Track, pose: Record<string, Vector3>, th: Throw) {
    this.track = track; const f = V(Math.sin(th.yaw), 0, Math.cos(th.yaw)), r = V(f.z, 0, -f.x), sp = Math.hypot(th.vx, th.vz), hot = clamp(sp / 30, 0.25, 1);
    // How each kind of fall throws the rider: lift, sideways push, share of the speed kept, and forward roll.
    const [up, out, keep, roll] = ({ highside: [4.4 * hot, -2.2, 0.97, 3.5], overbars: [2.7 * hot, 0, 1, 5], loopout: [0.8, 0, 0.8, -2], barrier: [2.4 * hot, 0, 1, 4.5] } as Record<string, number[]>)[th.kind] ?? [0.25, 0.5, 0.95, 0], c = pose.pelvis;
    for (const n of BODY) { const [rad, m] = PARTS[n], p = pose[n].clone(), h = p.y - c.y, along = Vector3.Dot(p.subtract(c), f), v = V(th.vx * keep, up, th.vz * keep).addInPlace(r.scale(out * th.side)).addInPlace(f.scale(roll * h)).addInPlace(V(0, -roll * along, 0)); this.at[n] = p; const q: Pt = { p, q: p.clone(), v, r: rad, w: 1 / m, g: 0, mu: 0.6, near: -1, lim: 0, side: 1, nx: 0, nz: 0, n: 0 }; this.pts[n] = q; this.all.push(q); }
    const L = (a: string, b: string, lo = 1, hi = 1, k = 1) => { const A = this.pts[a], B = this.pts[b], d = Vector3.Distance(A.p, B.p); this.links.push({ a: A, b: B, lo: d * lo, hi: d * hi, k }); }, reach = (a: string, m: string, b: string, lo: number) => { const l = Vector3.Distance(this.pts[a].p, this.pts[m].p) + Vector3.Distance(this.pts[m].p, this.pts[b].p); this.links.push({ a: this.pts[a], b: this.pts[b], lo: l * lo, hi: l * 0.985, k: 0.6 }); };
    L('pelvis', 'spine'); L('spine', 'chest'); reach('pelvis', 'spine', 'chest', 0.93); L('chest', 'neck'); L('neck', 'head'); reach('spine', 'chest', 'neck', 0.93); L('chest', 'head', 0.9, 1.15, 0.5); for (const s of ['L', 'R']) { L('head', 'ua' + s, 0.85, 1.3, 0.4); L('chest', 'ua' + s); L('neck', 'ua' + s); L('pelvis', 'th' + s); L('spine', 'th' + s, 0.95, 1.05); L('spine', 'ua' + s, 0.92, 1.1, 0.6); }
    L('uaL', 'uaR'); L('thL', 'thR'); for (const [a, b] of [['thL', 'uaL'], ['thR', 'uaR'], ['thL', 'uaR'], ['thR', 'uaL']]) L(a, b, 0.9, 1.25, 0.3);
    for (const s of ['L', 'R']) { L('ua' + s, 'fa' + s); L('fa' + s, 'ha' + s); reach('ua' + s, 'fa' + s, 'ha' + s, 0.45); L('th' + s, 'sh' + s); L('sh' + s, 'ft' + s); reach('th' + s, 'sh' + s, 'ft' + s, 0.55); L('ft' + s, 'toe' + s); L('sh' + s, 'toe' + s, 0.96, 1.12, 0.6); }
    const apart = (a: string, b: string, d: number) => this.links.push({ a: this.pts[a], b: this.pts[b], lo: d, hi: 9, k: 0.5 }); apart('shL', 'shR', 0.2); apart('ftL', 'ftR', 0.17); for (const s of ['L', 'R']) { apart('fa' + s, 'spine', 0.24); apart('ha' + s, 'spine', 0.22); apart('ha' + s, 'head', 0.22); apart('sh' + s, 'chest', 0.36); }
  }
  /** Middle of the body, and its speed along the ground. */
  get x() { return this.at.pelvis.x; } get z() { return this.at.pelvis.z; } get speed() { const v = this.pts.pelvis.v; return Math.hypot(v.x, v.z); } get asleep() { return this.still > 0.6; }
  /** Lowest clearance between body and ground, metres. */
  get clearance() { let m = 9; for (const q of this.all) m = Math.min(m, q.p.y - q.r - q.g); return m; }
  get place() { const q = this.pts.pelvis; return { s: this.track.ds * Math.max(0, q.near), n: q.n }; }

  update(dt: number) {
    if (this.asleep || dt <= 0) return; this.acc = Math.min(this.acc + dt, 0.12); this.ground(); let k = 0; for (; this.acc >= H; this.acc -= H) { if (k++ % 4 === 3) this.ground(); this.step(); }
    let fast = 0; for (const q of this.all) fast = Math.max(fast, q.v.length()); this.still = fast < 0.16 && this.t > 1 ? this.still + dt : this.t > 9 ? 1 : 0;
  }
  /** Road height, grip and nearest wall under each point. */
  private ground() {
    const t = this.track; for (const q of this.all) {
      const o = t.project(q.p.x, q.p.z, q.near < 0 ? null : q.near); q.near = o.i; q.g = t.heightAt(o.s, o.n); q.n = o.n; const sf = t.surfaceAt(o.s, o.n); q.mu = sf === 'gravel' ? 1 : sf === 'grass' ? 0.55 : 0.6; const h = t.headingAt(o.s), rel = t.rel(o.s); q.nx = Math.cos(h); q.nz = -Math.sin(h); q.side = o.n < 0 ? -1 : 1;
      q.lim = t.at(q.side < 0 ? t.wallL : t.wallR, o.s) - (t.wallGive(o.s, q.side) ? 0.45 : 0.15); if (rel > PIT.wallA && rel < PIT.wallB && o.n > 0 && o.n < PIT.wallN) q.lim = Math.min(q.lim, PIT.wallN - PIT.wallHalf);
    }
  }
  private step() {
    this.t += H; const P = this.pts; for (const q of this.all) { q.v.y -= 9.81 * H; q.q.copyFrom(q.p); q.p.addInPlace(q.v.scale(H)); }
    if (this.t > 0.12) this.clear();
    for (let i = 0; i < 8; i++) {
      for (const l of this.links) { const a = l.a.p, b = l.b.p, dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, n = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6, want = n < l.lo ? l.lo : n > l.hi ? l.hi : n; if (want === n) continue; const c = (((n - want) / n) * l.k) / (l.a.w + l.b.w), u = c * l.a.w, w = c * l.b.w; a.x += dx * u; a.y += dy * u; a.z += dz * u; b.x -= dx * w; b.y -= dy * w; b.z -= dz * w; }
      // Knees only bend forwards and elbows only backwards.
      const hips = P.thR.p.subtract(P.thL.p), front = Vector3.Cross(hips, P.spine.p.subtract(P.pelvis.p)).normalize(), wide = P.uaR.p.subtract(P.uaL.p), face = Vector3.Cross(wide, P.neck.p.subtract(P.chest.p)).normalize();
      for (const s of ['L', 'R']) { this.hinge(P['th' + s], P['sh' + s], P['ft' + s], front, 0.035); this.hinge(P['ua' + s], P['fa' + s], P['ha' + s], face, -0.02); }
      for (const q of this.all) {
        const low = q.g + q.r - q.p.y; if (low > 0) { q.p.y += low; const dx = q.p.x - q.q.x, dz = q.p.z - q.q.z, d = Math.hypot(dx, dz), hold = q.mu * low; if (d > 1e-9) { const k = Math.min(1, hold / d); q.p.x -= dx * k; q.p.z -= dz * k; } }
        const n = q.n + (q.p.x - q.q.x) * q.nx + (q.p.z - q.q.z) * q.nz, over = Math.abs(n) + q.r - q.lim; if (over > 0) { q.p.x -= q.nx * over * q.side; q.p.z -= q.nz * over * q.side; }
      }
    }
    const mid = P.pelvis.v, ease = 1 - 1.6 * H; let mx = mid.x, my = mid.y, mz = mid.z;
    for (const q of this.all) { q.n += (q.p.x - q.q.x) * q.nx + (q.p.z - q.q.z) * q.nz; q.v.set((q.p.x - q.q.x) / H, (q.p.y - q.q.y) / H, (q.p.z - q.q.z) / H); }
    // Muscles damp the limbs against the body. A landing has almost no bounce: a sliding body stays down.
    const cap = this.landed ? 1.1 : 99;
    for (const q of this.all) { q.v.x = mx + (q.v.x - mx) * ease; q.v.z = mz + (q.v.z - mz) * ease; q.v.y = my + (q.v.y - my) * ease; if (q.p.y - q.r - q.g < 0.004) { if (q.r > 0.11 && this.t > 0.15) this.landed = true; q.v.y = Math.min(q.v.y, 0.9); } q.v.y = Math.min(q.v.y, cap); const s = q.v.length(); if (s > 95) q.v.scaleInPlace(95 / s); }
  }
  private hinge(a: Pt, m: Pt, b: Pt, dir: Vector3, by: number) { const s = Math.sign(by), d = Vector3.Dot(m.p.subtract(Vector3.Center(a.p, b.p)), dir) * s, need = Math.abs(by) - d; if (need <= 0) return; const k = need * 0.4 * s; m.p.addInPlace(dir.scale(k)); a.p.subtractInPlace(dir.scale(k * 0.5)); b.p.subtractInPlace(dir.scale(k * 0.5)); }
  /** Eases the body off the bike. */
  private clear() {
    const b = this.bike, fx = Math.sin(b.yaw), fz = Math.cos(b.yaw); for (const q of this.all) { const dx = q.p.x - b.x, dz = q.p.z - b.z, u = clamp(dx * fx + dz * fz, -0.7, 0.7), ex = dx - fx * u, ey = q.p.y - b.y, ez = dz - fz * u, d = Math.hypot(ex, ey, ez), R = 0.3 + q.r; if (d >= R || d < 1e-5) continue; const k = Math.min(R - d, 0.006) / d; q.p.x += ex * k; q.p.y += clamp(ey, 0, 0.1) * k; q.p.z += ez * k; }
  }
}
