/**
 * What stands at the edge of the circuit: stacks of real tyres at the corners and foam sponsor blocks elsewhere. Both move when a bike hits them.
 * The physics decides how the wall slows the bike (see Bike.collide); this file moves the wall itself, from where the bikes are, so replays show it too.
 */
import type { Scene } from '@babylonjs/core/scene';
import type { Material } from '@babylonjs/core/Materials/material';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import { clamp, loopDelta, makeRng, mod } from '../sim/math.ts';
import type { Track } from '../sim/track.ts';

export interface WallBike { x: number; z: number; yaw: number; s: number; n: number; crash: number; vx: number }
const R = 0.31, H = 0.225, LAYERS = 4, PITCH = 0.65, FACE = 0.97, G = 9.81, GROUP = 28, MAX_AWAKE = 90;
const RUBBER = [0.055, 0.055, 0.06], WHITE = [0.72, 0.7, 0.66], RED = [0.62, 0.075, 0.03], TEAL = [0.02, 0.2, 0.22];
interface Tyre { x: number; y: number; z: number; x0: number; y0: number; z0: number; g: number; vx: number; vy: number; vz: number; ax: number; az: number; ang: number; w: number; spin: number; spin0: number; still: number; awake: boolean; moved: boolean; group: Group; slot: number; near: number }
interface Group { near: Mesh; far: Mesh; tyres: Tyre[]; mat: Float32Array; cx: number; cz: number; dirty: boolean; next: Group[] }
interface Post { x: number; z: number; y: number; nx: number; nz: number; s: number; d: number; v: number; rest: number }
interface Foam { side: number; s0: number; s1: number; posts: Post[]; mesh: Mesh; pos: Float32Array; busy: boolean }

/** A tyre lying flat, turned from its outline. The far version is only the outside of the same shape. */
function tyreMesh(scene: Scene, name: string, near: boolean, seg: number) {
  const prof: [number, number, number][] = near ? [[R - 0.012, -0.075, 0.8], [R, -0.03, 1.1], [R, 0.03, 1.1], [R - 0.012, 0.075, 0.8], [R - 0.05, 0.108, 0.75], [0.205, 0.1, 1], [0.175, 0.055, 0.35], [0.175, -0.055, 0.25], [0.205, -0.1, 0.5], [R - 0.05, -0.108, 0.5]] : [[R - 0.05, -0.108, 0.45], [R, 0, 1.1], [R - 0.05, 0.108, 0.8], [0.19, 0.085, 0.5]];
  const pos: number[] = [], idx: number[] = [], nor: number[] = [], col: number[] = [], M = prof.length, rows = near ? M : M - 1;
  for (let i = 0; i <= seg; i++) { const a = (i / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); for (const [r, y, k] of prof) { pos.push(r * c, y, r * s); col.push(k, k, k, 1); } }
  for (let i = 0; i < seg; i++) for (let k = 0; k < rows; k++) { const a = i * M + k, b = i * M + ((k + 1) % M); idx.push(a, a + M, b, b, a + M, b + M); }
  VertexData.ComputeNormals(pos, idx, nor); let out = 0; for (let i = 0; i < pos.length; i += 3) if (Math.hypot(pos[i], pos[i + 2]) > 0.28) out += nor[i] * pos[i] + nor[i + 2] * pos[i + 2]; if (out < 0) { for (let i = 0; i < idx.length; i += 3) [idx[i], idx[i + 1]] = [idx[i + 1], idx[i]]; for (let i = 0; i < nor.length; i++) nor[i] = -nor[i]; }
  // The seam closes on itself, so its two copies must share a normal.
  for (let k = 0; k < M; k++) for (let e = 0; e < 3; e++) { const a = k * 3 + e, b = seg * M * 3 + a; nor[a] = nor[b] = (nor[a] + nor[b]) / 2; }
  const d = new VertexData(); d.positions = pos; d.indices = idx; d.normals = nor; d.colors = col; const m = new Mesh(name, scene); d.applyToMesh(m); m.isPickable = false; m.hasVertexAlpha = false; return m;
}

export class Walls {
  /** Hardest hit by the player since last asked, m/s. */ hit = 0; private groups: Group[] = []; private foams: Foam[] = []; private awake: Tyre[] = []; private last = new Map<number, { x: number; z: number }>(); private rnd = makeRng(5); private t: Track; private reach: number;
  private m = new Matrix(); private q = new Quaternion(); private q2 = new Quaternion(); private one = new Vector3(1, 1, 1); private p = new Vector3();
  constructor(scene: Scene, t: Track, o: { rows: number; reach: number; seg: number; board: Material }) {
    this.t = t; this.reach = o.reach; const rubber = new PBRMaterial('rubber', scene); rubber.metallic = 0; rubber.roughness = 0.78; rubber.environmentIntensity = 0.8; rubber.maxSimultaneousLights = 1; rubber.backFaceCulling = false;
    for (const side of [-1, 1]) {
      const W = side < 0 ? t.wallL : t.wallR; let run: number[] = [], all = 0;
      const flush = () => { if (run.length) this.group(scene, rubber, side, run, all, o); all += run.length; run = []; };
      for (let s = 0; s < t.length;) {
        if (t.wallKind(s, side) !== 'tyres') { flush(); all = 0; s += 0.5; continue; }
        run.push(s); if (run.length === GROUP) flush(); const n = side * (t.at(W, s) - 0.96), a = t.toWorld(s, n), b = t.toWorld(s + 0.5, side * (t.at(W, s + 0.5) - 0.96)); s += (0.5 * PITCH) / Math.max(0.2, Math.hypot(b.x - a.x, b.z - a.z));
      } flush(); this.foamSide(scene, side, o.board);
    }
    for (const g of this.groups) g.next = this.groups.filter((h) => Math.hypot(h.cx - g.cx, h.cz - g.cz) < 34);
  }
  private group(scene: Scene, mat: Material, side: number, ss: number[], k0: number, o: { rows: number; seg: number }) {
    const t = this.t, W = side < 0 ? t.wallL : t.wallR, g: Group = { near: tyreMesh(scene, 'tyre', true, o.seg), far: tyreMesh(scene, 'tyrefar', false, 8), tyres: [], mat: new Float32Array(ss.length * LAYERS * o.rows * 16), cx: 0, cz: 0, dirty: false, next: [] }, col = new Float32Array(ss.length * LAYERS * o.rows * 4), r = this.rnd;
    ss.forEach((s0, i) => { for (let row = 0; row < o.rows; row++) { const s = s0 + (row % 2) * 0.32, n = side * (t.at(W, s) - 0.96 + row * 0.57), w = t.toWorld(s, n), y = t.baseHeight(s, n), k = k0 + i, paint = k % 12 < 3 ? WHITE : k % 24 > 17 && k % 24 < 21 ? RED : k % 24 > 5 && k % 24 < 9 ? TEAL : RUBBER;
      for (let l = 0; l < LAYERS; l++) { const slot = g.tyres.length, c = paint === RUBBER && l === LAYERS - 1 && k % 2 === 0 ? RUBBER : paint, v = 0.85 + r() * 0.3, x = w.x + (r() - 0.5) * 0.035, z = w.z + (r() - 0.5) * 0.035, yy = y + H * (l + 0.5), sp = r() * 6.28; col.set([c[0] * v, c[1] * v, c[2] * v, 1], slot * 4); g.tyres.push({ x, y: yy, z, x0: x, y0: yy, z0: z, g: y, vx: 0, vy: 0, vz: 0, ax: 1, az: 0, ang: 0, w: 0, spin: sp, spin0: sp, still: 0, awake: false, moved: false, group: g, slot, near: Math.floor(s / t.ds) % t.count }); } } });
    for (const q of g.tyres) { g.cx += q.x / g.tyres.length; g.cz += q.z / g.tyres.length; this.write(q); }
    for (const m of [g.near, g.far]) { m.material = mat; m.thinInstanceSetBuffer('matrix', g.mat, 16, false); m.thinInstanceSetBuffer('color', col, 4, true); m.thinInstanceRefreshBoundingInfo(false); const b = m.getBoundingInfo(); m.buildBoundingInfo(b.minimum.subtractFromFloats(4, 1, 4), b.maximum.add(new Vector3(4, 2, 4))); m.freezeWorldMatrix(); }
    g.near.setEnabled(false); this.groups.push(g);
  }
  private write(q: Tyre) { Quaternion.RotationAxisToRef(this.p.set(q.ax, 0, q.az), q.ang, this.q); Quaternion.RotationYawPitchRollToRef(q.spin, 0, 0, this.q2); this.q.multiplyToRef(this.q2, this.q); Matrix.ComposeToRef(this.one, this.q, this.p.set(q.x, q.y, q.z), this.m); this.m.copyToArray(q.group.mat, q.slot * 16); q.group.dirty = true; }

  private foamSide(scene: Scene, side: number, mat: Material) {
    const t = this.t, W = side < 0 ? t.wallL : t.wallR, STEP = 1.5, face = (s: number) => t.at(W, s) - (t.wallGive(s, side) && !(side > 0 && t.rel(s) > -430 && t.rel(s) < 470) ? FACE : 0.12); let posts: Post[] = [], s0 = 0;
    const flush = (s1: number) => {
      if (posts.length > 1) {
        const n = posts.length, pos = new Float32Array(n * 9), uv: number[] = [], idx: number[] = [], nor: number[] = []; const f: Foam = { side, s0, s1, posts, mesh: new Mesh('foam', scene), pos, busy: false };
        posts.forEach((p, i) => { const u = (-side * p.s) / 44; uv.push(u, 0, u, 0.985, u, 0.999); nor.push(-p.nx, 0, -p.nz, -p.nx * 0.7, 0.7, -p.nz * 0.7, 0, 1, 0); if (i) { const a = (i - 1) * 3, b = i * 3; for (let k = 0; k < 2; k++) idx.push(a + k, b + k, a + k + 1, a + k + 1, b + k, b + k + 1); } }); this.shape(f);
        const d = new VertexData(); d.positions = pos; d.uvs = uv; d.indices = idx; d.normals = nor; d.applyToMesh(f.mesh, true); f.mesh.material = mat; f.mesh.isPickable = false; f.mesh.freezeWorldMatrix(); const b = f.mesh.getBoundingInfo(); f.mesh.buildBoundingInfo(b.minimum.subtractFromFloats(1, 0, 1), b.maximum.add(new Vector3(1, 1, 1))); this.foams.push(f);
      } posts = [];
    };
    const steps = Math.ceil(t.length / STEP); for (let i = 0; i <= steps; i++) { const s = Math.min(t.length, i * STEP), q = mod(s, t.length); if (t.wallKind(q, side) !== 'foam') { flush(s); continue; } const n = side * face(q), w = t.toWorld(q, n), h = t.headingAt(q); const post: Post = { x: w.x, z: w.z, y: t.baseHeight(q, n), nx: Math.cos(h) * side, nz: -Math.sin(h) * side, s, d: 0, v: 0, rest: 0 }; if (!posts.length) s0 = s; posts.push(post); if (posts.length > 60) { flush(s); s0 = s; posts.push({ ...post }); } } flush(t.length);
  }
  private shape(f: Foam) { f.posts.forEach((p, i) => { const lean = p.d * 1.18, top = 1.05 - p.d * 0.12; f.pos.set([p.x + p.nx * p.d, p.y, p.z + p.nz * p.d, p.x + p.nx * lean, p.y + top, p.z + p.nz * lean, p.x + p.nx * (lean + 0.5), p.y + top, p.z + p.nz * (lean + 0.5)], i * 9); }); }

  /** Marshals rebuild everything before each start. */
  reset() {
    for (const g of this.groups) { for (const q of g.tyres) if (q.moved) { Object.assign(q, { x: q.x0, y: q.y0, z: q.z0, vx: 0, vy: 0, vz: 0, ang: 0, w: 0, spin: q.spin0, awake: false, moved: false }); this.write(q); } this.push(g); }
    for (const f of this.foams) if (f.posts.some((p) => p.d || p.rest)) { for (const p of f.posts) p.d = p.v = p.rest = 0; this.shape(f); f.mesh.updateVerticesData('position', f.pos); f.busy = false; } this.awake = []; this.last.clear(); this.hit = 0;
  }
  private push(g: Group) { if (!g.dirty) return; g.dirty = false; g.near.thinInstanceBufferUpdated('matrix'); g.far.thinInstanceBufferUpdated('matrix'); }
  private wake(q: Tyre) { if (q.awake) return; q.awake = q.moved = true; q.still = 0; this.awake.push(q); const a = q.slot - (q.slot % LAYERS); for (let k = q.slot + 1; k < a + LAYERS; k++) this.wake(q.group.tyres[k]); /* whatever stood on it falls */ }

  /** Tyres and foam moved out of place, for tests. */
  get moved() { let tyres = 0, foam = 0, far = 0; for (const g of this.groups) for (const q of g.tyres) if (q.moved) { const d = Math.hypot(q.x - q.x0, q.y - q.y0, q.z - q.z0); if (d > 0.1) tyres++; far = Math.max(far, d); } for (const f of this.foams) for (const p of f.posts) foam = Math.max(foam, p.d); return { tyres, far, foam, awake: this.awake.length, total: this.groups.reduce((a, g) => a + g.tyres.length, 0) }; }

  update(dt: number, cam: Vector3, fov: number, bikes: (WallBike | null)[]) {
    const zoom = 1.05 / Math.max(0.05, fov); for (const g of this.groups) { const d = Math.max(0, Math.hypot(g.cx - cam.x, g.cz - cam.z) - 9) / Math.min(zoom, 5), near = d < this.reach, far = !near && d < 900; if (g.near.isEnabled(false) !== near) g.near.setEnabled(near); if (g.far.isEnabled(false) !== far) g.far.setEnabled(far); }
    if (dt <= 0) return; dt = Math.min(dt, 0.05); const t = this.t;
    bikes.forEach((b, i) => {
      if (!b) { this.last.delete(i); return; }
      const old = this.last.get(i), jump = !old || Math.hypot(b.x - old.x, b.z - old.z) > 6; this.last.set(i, { x: b.x, z: b.z }); if (jump) return; const side = b.n < 0 ? -1 : 1, W = t.at(side < 0 ? t.wallL : t.wallR, b.s), room = W - FACE - Math.abs(b.n); if (room > 1.8) return;
      const vx = (b.x - old.x) / dt, vz = (b.z - old.z) / dt, kind = t.wallKind(b.s, side); if (kind === 'foam') this.bend(b, side, W, dt, i === 0); else if (kind === 'tyres') this.ram(b, vx, vz, i === 0, dt);
    });
    const n = Math.max(1, Math.ceil(dt * 120)); for (let k = 0; k < n && this.awake.length; k++) this.tick(dt / n); if (this.awake.length) this.settle();
    for (const f of this.foams) { if (!f.busy) continue; let live = 0; for (const p of f.posts) { p.v += (90 * (p.rest - p.d) - 8 * p.v) * dt; p.d = Math.max(0, p.d + p.v * dt); live = Math.max(live, Math.abs(p.v), Math.abs(p.rest - p.d)); } this.shape(f); f.mesh.updateVerticesData('position', f.pos); if (live < 0.004) f.busy = false; }
    for (const g of this.groups) this.push(g);
  }
  /** A bike pressing into a foam block dents it and shoves its neighbours; it springs back most of the way. */
  private bend(b: WallBike, side: number, W: number, dt: number, me: boolean) {
    const rel = b.yaw - this.t.headingAt(b.s), need = Math.abs(b.n) + 0.34 + 0.5 * Math.abs(Math.sin(rel)) - (W - FACE); if (need < 0.02) return; const L = this.t.length;
    for (const f of this.foams) { if (f.side !== side || loopDelta(b.s, (f.s0 + f.s1) / 2, L) > (f.s1 - f.s0) / 2 + 6 || loopDelta(b.s, (f.s0 + f.s1) / 2, L) < -(f.s1 - f.s0) / 2 - 6) continue; for (const p of f.posts) { const ds = loopDelta(p.s, b.s, L); if (Math.abs(ds) > 6) continue; const d = need * Math.exp(-((ds / 2.1) ** 2)); if (d > p.d) { const v = Math.min(14, (d - p.d) / dt); if (me && v > 2) this.hit = Math.max(this.hit, v); p.d = d; p.v = Math.max(p.v, v * 0.4); p.rest = Math.max(p.rest, Math.min(0.75, d * 0.55)); f.busy = true; } } }
  }
  /** A bike pushing into tyres: anything it overlaps is thrown out of the way, the upper tyres highest. */
  private ram(b: WallBike, vx: number, vz: number, me: boolean, dt: number) {
    const fx = Math.sin(b.yaw), fz = Math.cos(b.yaw), half = b.crash ? 0.72 : 0.62, rad = (b.crash ? 0.4 : 0.3) + R, gy = this.t.baseHeight(b.s, b.n);
    for (const g of this.groups) { if (Math.hypot(g.cx - b.x, g.cz - b.z) > 22) continue; for (const q of g.tyres) {
      const dx = q.x - b.x, dz = q.z - b.z; if (dx * dx + dz * dz > 2.6 || q.y - gy > 1.05) continue; const u = clamp(dx * fx + dz * fz, -half, half); let nx = dx - fx * u, nz = dz - fz * u; const d = Math.hypot(nx, nz); if (d >= rad) continue; if (d < 1e-4) { nx = 1; nz = 0; } else { nx /= d; nz /= d; }
      const into = Math.max(0, (vx - q.vx) * nx + (vz - q.vz) * nz), pen = rad - d; if (!q.awake && pen < 0.015 && into < 0.5) continue; this.wake(q); q.x += nx * pen; q.z += nz * pen; const k = Math.min(16, into) * (0.75 + 0.35 * this.rnd()), up = Math.max(0, (q.y - q.g) / (H * LAYERS)); if (me && into > 1.5) this.hit = Math.max(this.hit, into);
      q.vx += nx * k; q.vz += nz * k; { /* bolted in stacks, so a hit shoves them rather than firing them across the track */ const sp = Math.hypot(q.vx, q.vz), top = 2.6 + 1.6 * up; if (sp > top) { q.vx *= top / sp; q.vz *= top / sp; } } if (into > 2) { q.vy = Math.max(q.vy, Math.min(2.2, into * (0.03 + 0.11 * up) * this.rnd())); q.ax = nz; q.az = -nx; q.w += Math.min(6, into * 0.5) * (this.rnd() - 0.25) * up * Math.min(1.5, dt * 60); }
    } }
  }
  private tick(h: number) {
    const A = this.awake; A.sort((a, b) => a.y - b.y);
    for (const q of A) {
      q.vy -= G * h; q.x += q.vx * h; q.y += q.vy * h; q.z += q.vz * h; q.ang += q.w * h;
      const tilt = Math.abs(Math.sin(q.ang)), hh = (H / 2) * Math.abs(Math.cos(q.ang)) + R * tilt; let floor = q.g;
      // Neighbours: stand on what is below, push aside what is level.
      for (const g of q.group.next) for (const o of g.tyres) {
        if (o === q) continue; const dx = q.x - o.x, dz = q.z - o.z; if (dx > 0.62 || dx < -0.62 || dz > 0.62 || dz < -0.62) continue; const d = Math.hypot(dx, dz), dy = q.y - o.y; if (d >= 2 * R || Math.abs(dy) > H + 0.12) { continue; }
        if (dy > H * 0.62) { if (d < R * 1.15) floor = Math.max(floor, o.y + H / 2); continue; } if (dy < -H * 0.62) continue;
        const nx = d > 1e-4 ? dx / d : 1, nz = d > 1e-4 ? dz / d : 0, pen = 2 * R - d, rel = (q.vx - o.vx) * nx + (q.vz - o.vz) * nz;
        if (!o.awake) { if (rel < -1.3 && A.length < MAX_AWAKE) this.wake(o); else { q.x += nx * pen; q.z += nz * pen; if (rel < 0) { q.vx -= nx * rel; q.vz -= nz * rel; } continue; } }
        q.x += nx * pen * 0.5; q.z += nz * pen * 0.5; o.x -= nx * pen * 0.5; o.z -= nz * pen * 0.5; if (rel < 0) { const j = rel * 0.5; q.vx -= nx * j; q.vz -= nz * j; o.vx += nx * j; o.vz += nz * j; }
      }
      if (q.y - hh <= floor) { q.y = floor + hh; const v = q.vy; q.vy = v < -1.4 ? -v * 0.32 : 0; const sp = Math.hypot(q.vx, q.vz), roll = tilt > 0.6 ? 4 : 7.5, k = sp > 1e-3 ? Math.max(0, sp - roll * h) / sp : 0; q.vx *= k; q.vz *= k; const flat = Math.round(q.ang / Math.PI) * Math.PI; q.w += (-Math.sin(2 * (q.ang - flat)) * 26 - q.w * 5) * h; q.spin += sp * 0.4 * h; if (sp < 0.12 && Math.abs(q.w) < 0.3 && Math.abs(q.ang - flat) < 0.06 && Math.abs(v) < 0.4) { q.still += h; if (q.still > 0.35) { q.awake = false; q.vx = q.vy = q.vz = q.w = 0; q.ang = flat; q.y = floor + H / 2; } } else q.still = 0; }
      this.write(q);
    }
    this.awake = A.filter((q) => q.awake);
  }
  /** Keeps loose tyres on the ground they have reached, and on this side of the spectator fence. */
  private settle() {
    const t = this.t; for (const q of this.awake) { const p = t.project(q.x, q.z, q.near); q.near = p.i; const side = p.n < 0 ? -1 : 1, W = t.at(side < 0 ? t.wallL : t.wallR, p.s) - 0.03, over = Math.abs(p.n) - W; q.g = t.baseHeight(p.s, p.n) + (t.surfaceAt(p.s, p.n) === 'gravel' ? 0.035 : 0); if (over > 0) { const h = t.headingAt(p.s), nx = Math.cos(h) * side, nz = -Math.sin(h) * side, v = q.vx * nx + q.vz * nz; q.x -= nx * over; q.z -= nz * over; if (v > 0) { q.vx -= nx * v * 1.3; q.vz -= nz * v * 1.3; } } }
  }
}
