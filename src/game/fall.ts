/**
 * How a rider looks after coming off. The simulation decides where the body goes and what it hits (see Bike.stepBody and Race.bodies); this turns that into a jointed figure
 * that leaves the saddle in the pose it had, falls, slides and lies still. Joints stop where a person's do, and light muscle tone draws the limbs towards a relaxed, half-bent shape.
 */
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { clamp } from '../sim/math.ts';
import { PIT, type Track } from '../sim/track.ts';

/** Body points, with the radius of the body around each and its share of the weight. */
const PARTS: Record<string, [r: number, m: number]> = {
  pelvis: [0.125, 11], spine: [0.12, 9], chest: [0.135, 12], neck: [0.09, 4], head: [0.15, 5], uaL: [0.085, 4], uaR: [0.085, 4], faL: [0.06, 2], faR: [0.06, 2], haL: [0.055, 1.2], haR: [0.055, 1.2],
  thL: [0.105, 7], thR: [0.105, 7], shL: [0.08, 4], shR: [0.08, 4], ftL: [0.065, 1.8], ftR: [0.065, 1.8], toeL: [0.04, 0.6], toeR: [0.04, 0.6],
};
export const BODY = Object.keys(PARTS);
interface Pt { p: Vector3; q: Vector3; v: Vector3; r: number; w: number; m: number; g: number; mu: number; near: number; lim: number; side: number; nx: number; nz: number; n: number; /** How far below the road this point still is from the moment of letting go; eased out, never kicked out. */ deep: number }
/** Keeps two points between lo and hi apart. `k` below 1 makes it give. */
interface Link { a: Pt; b: Pt; lo: number; hi: number; k: number }
/** Something solid lying or standing on the track: a line `half` long each way at height y, with thickness r. */
export interface Solid { x: number; y: number; z: number; fx: number; fz: number; half: number; r: number }
/** Where the simulation has the body. */
export interface Guide { x: number; z: number; vx: number; vz: number }
/** Speed of the bike when the rider parts from it: along the ground, turning about its length (rad/s, towards `right`), upwards, and forward roll of the rider. */
export interface Throw { vx: number; vz: number; yaw: number; tip: number; up: number; roll: number; x: number; y: number; z: number }
const H = 1 / 240, V = (x: number, y: number, z: number) => new Vector3(x, y, z), dot = Vector3.Dot;

export class Fall {
  readonly at: Record<string, Vector3> = {}; private pts: Record<string, Pt> = {}; private all: Pt[] = []; private links: Link[] = []; private tone: Link[] = []; private track: Track; private t = 0; private still = 0; private mass = 0; private len: Record<string, number> = {};
  solids: Solid[] = []; guide: Guide | null = null;
  /** `rest` is the same person standing straight; it gives the true size of every part. */
  constructor(track: Track, pose: Record<string, Vector3>, rest: Record<string, Vector3>, th: Throw) {
    this.track = track; const f = V(Math.sin(th.yaw), 0, Math.cos(th.yaw)), r = V(f.z, 0, -f.x), c = pose.pelvis;
    for (const n of BODY) {
      const [rad, m] = PARTS[n], p = pose[n].clone(), side = (p.x - th.x) * r.x + (p.z - th.z) * r.z, high = p.y - th.y, ahead = dot(p.subtract(c), f), v = V(th.vx, th.up, th.vz).addInPlace(r.scale(th.tip * high)).addInPlace(V(0, -th.tip * side, 0)).addInPlace(f.scale(th.roll * (p.y - c.y))).addInPlace(V(0, -th.roll * ahead, 0));
      this.at[n] = p; const q: Pt = { p, q: p.clone(), v, r: rad, w: 1 / m, m, g: 0, mu: 0.6, near: -1, lim: 0, side: 1, nx: 0, nz: 0, n: 0, deep: 0 }; this.pts[n] = q; this.all.push(q); this.mass += m;
    }
    const D = (a: string, b: string) => Vector3.Distance(rest[a], rest[b]), P = this.pts, link = (a: string, b: string, lo = 1, hi = lo, k = 1) => { const d = D(a, b); this.links.push({ a: P[a], b: P[b], lo: d * lo, hi: d * hi, k }); }, apart = (a: string, b: string, d: number) => this.links.push({ a: P[a], b: P[b], lo: d, hi: 9, k: 0.6 }), rest_ = (a: string, b: string, d: number, k: number) => this.tone.push({ a: P[a], b: P[b], lo: d * 0.94, hi: d * 1.06, k });
    // Trunk: nearly rigid, a little bend and twist.
    link('pelvis', 'spine'); link('spine', 'chest'); link('pelvis', 'chest', 0.95, 1); link('chest', 'neck'); link('neck', 'head'); link('spine', 'neck', 0.94, 1); link('chest', 'head', 0.9, 1.02); link('uaL', 'uaR'); link('thL', 'thR');
    for (const s of ['L', 'R']) { const o = s === 'L' ? 'R' : 'L'; link('chest', 'ua' + s); link('neck', 'ua' + s); link('spine', 'ua' + s, 0.95, 1.05); link('pelvis', 'th' + s); link('spine', 'th' + s, 0.96, 1.04); link('chest', 'th' + s, 0.93, 1.03); link('th' + s, 'ua' + s, 0.88, 1.05, 0.6); link('th' + s, 'ua' + o, 0.9, 1.06, 0.6); link('head', 'ua' + s, 0.85, 1.15, 0.6); }
    for (const s of ['L', 'R']) {
      link('ua' + s, 'fa' + s); link('fa' + s, 'ha' + s); link('th' + s, 'sh' + s); link('sh' + s, 'ft' + s); link('ft' + s, 'toe' + s); link('sh' + s, 'toe' + s, 0.97, 1.1); const arm = D('ua' + s, 'fa' + s) + D('fa' + s, 'ha' + s), leg = D('th' + s, 'sh' + s) + D('sh' + s, 'ft' + s); this.len['a' + s] = D('ua' + s, 'fa' + s); this.len['l' + s] = D('th' + s, 'sh' + s);
      this.links.push({ a: P['ua' + s], b: P['ha' + s], lo: arm * 0.42, hi: arm * 0.985, k: 0.7 }, { a: P['th' + s], b: P['ft' + s], lo: leg * 0.5, hi: leg * 0.985, k: 0.7 });
      apart('fa' + s, 'spine', 0.25); apart('ha' + s, 'spine', 0.24); apart('ha' + s, 'chest', 0.24); apart('ha' + s, 'head', 0.24); apart('fa' + s, 'head', 0.24); apart('sh' + s, 'chest', 0.42); apart('sh' + s, 'spine', 0.3);
      rest_('th' + s, 'ft' + s, leg * 0.9, 0.03); rest_('ua' + s, 'ha' + s, arm * 0.8, 0.03); rest_('fa' + s, 'th' + s, 0.36, 0.02); rest_('sh' + s, 'ua' + s, D('th' + s, 'ua' + s) + this.len['l' + s] * 0.9, 0.02);
    }
    this.ground(); for (const q of this.all) q.deep = Math.max(0, q.g + q.r - q.p.y);
    apart('shL', 'shR', 0.19); apart('ftL', 'ftR', 0.17); apart('haL', 'haR', 0.13); rest_('shL', 'shR', 0.36, 0.03); rest_('ftL', 'ftR', 0.42, 0.03); link('pelvis', 'neck', 0.93, 1);
  }
  get x() { return this.at.pelvis.x; } get z() { return this.at.pelvis.z; } get speed() { const v = this.pts.pelvis.v; return Math.hypot(v.x, v.z); } get asleep() { return this.still > 0.5; }
  /** Lowest clearance between body and ground, metres. */
  get clearance() { let m = 9; for (const q of this.all) m = Math.min(m, q.p.y - q.r - q.g); return m; }
  get place() { const q = this.pts.pelvis; return { s: this.track.ds * Math.max(0, q.near), n: q.n }; }
  /** How far each joint is past its limit, worst first, as a share of the bone; for tests. */
  get strain() { let m = 0; for (const l of this.links) if (l.k === 1) { const d = Vector3.Distance(l.a.p, l.b.p); m = Math.max(m, l.lo - d, d - l.hi); } const b = this.axes(); for (const s of ['L', 'R']) m = Math.max(m, -0.3 * this.len['l' + s] - dot(this.at['sh' + s].subtract(this.at['th' + s]), b.front)); return m; }

  update(dt: number) {
    if (this.asleep || dt <= 0) return; dt = Math.min(dt, 0.12); const n = Math.max(1, Math.round(dt / H)), o = this.guide; const h = dt / n; /* the guide is where the body is at the end of this frame */ if (o) { o.x -= o.vx * dt; o.z -= o.vz * dt; } this.ground(); for (let k = 0; k < n; k++) { if (k % 4 === 3) this.ground(); this.step(h); }
    let fast = 0; for (const q of this.all) fast = Math.max(fast, q.v.length()); const g = this.guide, moving = g ? Math.hypot(g.vx, g.vz) > 0.1 : false; this.still = !moving && fast < 0.2 && this.t > 1 ? this.still + dt : !moving && this.t > 10 ? 1 : 0;
  }
  /** Road height, grip and nearest wall under each point. */
  private ground() {
    const t = this.track; for (const q of this.all) {
      const o = t.project(q.p.x, q.p.z, q.near < 0 ? null : q.near); q.near = o.i; q.g = t.heightAt(o.s, o.n); q.n = o.n; const sf = t.surfaceAt(o.s, o.n); q.mu = sf === 'gravel' ? 1 : 0.6; const h = t.headingAt(o.s), rel = t.rel(o.s); q.nx = Math.cos(h); q.nz = -Math.sin(h); q.side = o.n < 0 ? -1 : 1;
      q.lim = t.at(q.side < 0 ? t.wallL : t.wallR, o.s) - (t.wallGive(o.s, q.side) ? 0.4 : 0.12); if (rel > PIT.wallA && rel < PIT.wallB && o.n > 0 && o.n < PIT.wallN) q.lim = Math.min(q.lim, PIT.wallN - PIT.wallHalf);
    }
  }
  private axes() { const A = this.at, hips = A.thR.subtract(A.thL).normalize(), up = A.chest.subtract(A.pelvis).normalize(), wide = A.uaR.subtract(A.uaL).normalize(), high = A.neck.subtract(A.spine).normalize(); return { hips, up, wide, high, front: Vector3.Cross(hips, up).normalize(), face: Vector3.Cross(wide, high).normalize() }; }
  private pull(l: Link, k: number) { const a = l.a.p, b = l.b.p, dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, n = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6, want = n < l.lo ? l.lo : n > l.hi ? l.hi : n; if (want === n) return; const c = (((n - want) / n) * k) / (l.a.w + l.b.w), u = c * l.a.w, w = c * l.b.w; a.x += dx * u; a.y += dy * u; a.z += dz * u; b.x -= dx * w; b.y -= dy * w; b.z -= dz * w; }
  /** Keeps b at least `min` along `dir` from a. */
  private beyond(a: Pt, b: Pt, dir: Vector3, min: number) { const need = min - ((b.p.x - a.p.x) * dir.x + (b.p.y - a.p.y) * dir.y + (b.p.z - a.p.z) * dir.z); if (need <= 0) return; const k = (need * 0.5) / (a.w + b.w), u = k * a.w, w = k * b.w; a.p.x -= dir.x * u; a.p.y -= dir.y * u; a.p.z -= dir.z * u; b.p.x += dir.x * w; b.p.y += dir.y * w; b.p.z += dir.z * w; }
  /** Keeps the middle joint of a limb on the side it bends to. */
  private hinge(a: Pt, m: Pt, b: Pt, dir: Vector3, by: number) { const need = by - ((m.p.x - (a.p.x + b.p.x) / 2) * dir.x + (m.p.y - (a.p.y + b.p.y) / 2) * dir.y + (m.p.z - (a.p.z + b.p.z) / 2) * dir.z); if (need <= 0) return; const k = need * 0.4; m.p.addInPlaceFromFloats(dir.x * k, dir.y * k, dir.z * k); const j = -k * 0.5; a.p.addInPlaceFromFloats(dir.x * j, dir.y * j, dir.z * j); b.p.addInPlaceFromFloats(dir.x * j, dir.y * j, dir.z * j); }
  private step(H: number) {
    this.t += H; const soft = H * 240; const P = this.pts; let cx = 0, cz = 0, ux = 0, uz = 0, uy = 0; for (const q of this.all) { uy += q.v.y * q.m; cx += q.p.x * q.m; cz += q.p.z * q.m; ux += q.v.x * q.m; uz += q.v.z * q.m; } cx /= this.mass; cz /= this.mass; ux /= this.mass; uz /= this.mass;
    // Follow the simulated body: the whole figure is moved together, so its shape and tumbling stay its own.
    let ax = 0, az = 0; const g = this.guide; if (g) { ax = clamp((g.x - cx) * 140 + (g.vx - ux) * 22, -120, 120) * H; az = clamp((g.z - cz) * 140 + (g.vz - uz) * 22, -120, 120) * H; g.x += g.vx * H; g.z += g.vz * H; }
    for (const q of this.all) { q.v.x += ax; q.v.z += az; q.v.y -= 9.81 * H; q.q.copyFrom(q.p); q.p.addInPlaceFromFloats(q.v.x * H, q.v.y * H, q.v.z * H); }
    for (const q of this.all) q.deep = Math.max(0, q.deep - 0.9 * H);
    for (const l of this.tone) this.pull(l, l.k * soft); for (const o of this.solids) this.clear(o);
    for (let i = 0; i < 8; i++) {
      for (const l of this.links) this.pull(l, l.k);
      if (i % 2 === 0) {
        const { hips, front, wide, high, face } = this.axes(), out = { L: hips.scale(-1), R: hips }, arm = { L: wide.scale(-1), R: wide }, back = face.scale(-1), down = high.scale(-1);
        for (const s of ['L', 'R'] as const) {
          const th = P['th' + s], sh = P['sh' + s], ua = P['ua' + s], fa = P['fa' + s], ha = P['ha' + s], l = this.len['l' + s], a = this.len['a' + s]; this.hinge(th, sh, P['ft' + s], front, 0.03); this.hinge(ua, fa, ha, back, 0.02);
          this.beyond(th, sh, front, -0.2 * l); /* hip back */ this.beyond(th, sh, out[s], -0.2 * l); this.beyond(sh, th, out[s], -0.6 * l); /* splits */ this.beyond(ua, fa, face, -0.45 * a); this.beyond(ua, fa, arm[s], -0.3 * a); this.beyond(ua, fa, down, -0.75 * a); /* arm overhead */
        }
        this.beyond(P.neck, P.head, high, 0.115); this.beyond(P.neck, P.head, face, -0.03);
      }
      for (const q of this.all) {
        const low = q.g + q.r - q.deep - q.p.y; if (low > 0) { q.p.y += low; const dx = q.p.x - q.q.x, dz = q.p.z - q.q.z, d = Math.hypot(dx, dz), hold = q.mu * low; if (d > 1e-9) { const k = Math.min(1, hold / d); q.p.x -= dx * k; q.p.z -= dz * k; } }
        const n = q.n + (q.p.x - q.q.x) * q.nx + (q.p.z - q.q.z) * q.nz, over = Math.abs(n) + q.r - q.lim; if (over > 0) { q.p.x -= q.nx * over * q.side; q.p.z -= q.nz * over * q.side; }
      }
    }
    // Speeds follow from where everything ended up. Limbs are damped against the body, and flesh does not bounce.
    let mx = 0, my = 0, mz = 0; for (const q of this.all) { q.n += (q.p.x - q.q.x) * q.nx + (q.p.z - q.q.z) * q.nz; q.v.set((q.p.x - q.q.x) / H, (q.p.y - q.q.y) / H, (q.p.z - q.q.z) / H); mx += q.v.x * q.m; my += q.v.y * q.m; mz += q.v.z * q.m; } mx /= this.mass; my /= this.mass; mz /= this.mass;
    // How fast the body as a whole slides is the simulation's business, friction included; here friction only turns and tumbles it.
    if (g) { const ox = ux + ax - mx, oz = uz + az - mz; mx += ox; mz += oz; for (const q of this.all) { q.v.x += ox; q.v.z += oz; q.p.x += ox * H; q.p.z += oz * H; q.n += (ox * q.nx + oz * q.nz) * H; const over = Math.abs(q.n) + q.r - q.lim; if (over > 0) { const v = (q.v.x * q.nx + q.v.z * q.nz) * q.side; q.p.x -= q.nx * over * q.side; q.p.z -= q.nz * over * q.side; q.n -= over * q.side; if (v > 0) { q.v.x -= q.nx * v * q.side; q.v.z -= q.nz * v * q.side; } } } }
    // Landing on the road or on a bike can stop a fall, but a body has no spring in it: contact never sends it up.
    const kick = my - Math.max(uy / this.mass - 9.81 * H, 0.25); if (kick > 0) { my -= kick; for (const q of this.all) q.v.y -= kick; }
    let down = 0; for (const q of this.all) if (q.p.y - q.r - q.g < 0.01) down += q.m; const ease = 1 - (down > this.mass * 0.25 ? 7 : 2) * H, cap = down > 0 && this.t > 0.1 ? 0.8 : 99, fast = this.t < 0.3 ? 3 : 5.5; for (const q of this.all) { q.v.x = mx + (q.v.x - mx) * ease; q.v.y = Math.min(cap, my + (q.v.y - my) * ease); q.v.z = mz + (q.v.z - mz) * ease; /* no limb is flung about faster than a body turns */ const ux = q.v.x - mx, uy = q.v.y - my, uz = q.v.z - mz, u = Math.hypot(ux, uy, uz); if (u > fast) { const k = fast / u; q.v.set(mx + ux * k, my + uy * k, mz + uz * k); } }
  }
  /** Eases the body off a bike. */
  private clear(b: Solid) {
    for (const q of this.all) { const dx = q.p.x - b.x, dz = q.p.z - b.z; if (dx * dx + dz * dz > 2.6) continue; const u = clamp(dx * b.fx + dz * b.fz, -b.half, b.half), ex = dx - b.fx * u, ey = q.p.y - b.y, ez = dz - b.fz * u, d = Math.hypot(ex, ey, ez), R = b.r + q.r; if (d >= R || d < 1e-5) continue; const k = Math.min(R - d, 0.009) / d, ny = ey / d, mx = ex * k, my = this.t < 0.6 ? 0 : Math.max(0, ey) * k, /* while it is still coming down, a bike alongside only shoves it sideways */ mz = ez * k; q.p.x += mx; q.p.y += my; q.p.z += mz;
      // Being moved clear must not fire the body into the air: only its fall onto the bike is stopped.
      q.q.x += mx; q.q.y += my; q.q.z += mz; if (ny > 0.3 && my > 0 && q.p.y < q.q.y) q.q.y = q.p.y; }
  }
}
