/** Motorcycle and rider on screen: moving wheels, fork, swingarm and a skinned rider posed by inverse kinematics from the physics state. */
import type { Scene } from '@babylonjs/core/scene';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { CreateTube } from '@babylonjs/core/Meshes/Builders/tubeBuilder';
import type { Material } from '@babylonjs/core/Materials/material';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Bone } from '@babylonjs/core/Bones/bone';
import { Skeleton } from '@babylonjs/core/Bones/skeleton';
import { RiderMotion, styleFor } from './riderMotion.ts';
import { G, clamp, lerp, smoothstep, wrapAngle } from '../sim/math.ts';
import { CRASHES, P, type BikeState } from '../sim/bike.ts';
import { BODY, Fall, type Solid } from './fall.ts';
import type { Track } from '../sim/track.ts';
import { BIKE, FENDER, HELMET, SUIT } from './decals.ts';
import { raceParts } from './parts.ts';
import { TEAMS, ghostMat, type Kit, type Team } from './models.ts';

const V = (x: number, y: number, z: number) => new Vector3(x, y, z), A3 = (a: number[]) => new Vector3(a[0], a[1], a[2]);
const GROUPS = ['chassis', 'fork', 'lower', 'fw', 'rw', 'swing'] as const;
/** A rider on their feet. Hands are measured from between the feet: x right, y up, z forward. Angles in radians. */
export interface Stance { L: Vector3; R: Vector3; turn: number; look: number; sway: number; hop: number; nod: number }
type Lod = { on: boolean; rider: Set<Mesh>; meshes: Mesh[]; helmet: Mesh[]; body: Mesh; glass?: Mesh };
export interface Look { ghost?: boolean; team?: Team; /** Detail levels to build, nearest first. */ lods: number[]; hero?: boolean }

export class BikeModel {
  root: TransformNode; private lean: TransformNode; private chassis: TransformNode; private fork: TransformNode; private lower: TransformNode; private frontWheel: TransformNode; private rearWheel: TransformNode; private swing: TransformNode;
  meshes: Mesh[] = []; private lods: Lod[] = []; private cur = 0; private skel!: Skeleton; private bones: Bone[] = []; private joint: Record<string, Vector3> = {}; private kit: Kit; private track: Track;
  motion: RiderMotion; private spinF = 0; private spinR = 0; private rest: Record<string, { o: Vector3; x: Vector3; y: Vector3; z: Vector3 }> = {}; private helmetView = false;
  /** World-space eye point and forward for the helmet camera. */
  eye = V(0, 1.3, 0); leanShown = 0; groundY = 0; exhaust = V(0, 0, 0); rearContact = V(0, 0, 0);

  constructor(scene: Scene, track: Track, kit: Kit, look: Look) {
    this.track = track; this.kit = kit; this.motion = new RiderMotion(styleFor(look.team && !look.ghost ? TEAMS.indexOf(look.team) : 0)); const node = (n: string, p: TransformNode | null) => { const t = new TransformNode(n, scene); t.parent = p; return t; }, I = kit.bikeInfo;
    this.root = node('bike', null); this.lean = node('lean', this.root); this.chassis = node('chassis', this.lean); this.fork = node('fork', this.chassis); this.lower = node('lower', this.fork); this.frontWheel = node('fw', this.lower); this.swing = node('swing', this.chassis); this.rearWheel = node('rw', this.swing);
    // The fork node's y axis is the steering axis; parts were exported unrotated about the head, so each gets the inverse tilt.
    const rake = Math.atan2(-I.steer[2], I.steer[1]), head = A3(I.head), tilt = Matrix.RotationX(rake), into = (v: Vector3) => Vector3.TransformCoordinates(v, tilt); this.rake = rake;
    this.fork.position.copyFrom(head); this.fork.rotation.x = -rake; this.frontWheel.position = into(A3(I.front).subtract(head)); this.swing.position = A3(I.swing); this.rearWheel.position = A3(I.rear).subtract(this.swing.position);
    const parent: Record<string, TransformNode> = { chassis: this.chassis, fork: this.fork, lower: this.lower, fw: this.frontWheel, rw: this.rearWheel, swing: this.swing };
    const ghost = look.ghost ? ghostMat(scene) : null, paint = ghost ? null : kit.paint(scene, look.team!, !!look.hero), bikeM: Material = ghost ?? paint!.bike, riderM: Material = ghost ?? paint!.rider;
    this.setupBones(scene);
    for (const l of look.lods) {
      const L: Lod = { on: false, rider: new Set(), meshes: [], helmet: [], body: null as unknown as Mesh }, put = (m: Mesh, p: TransformNode, mat: Material) => { m.parent = p; m.material = mat; m.isPickable = false; L.meshes.push(m); return m; };
      for (const g of GROUPS) { const m = put(kit.mesh(scene, `${g}.${l}`, g), parent[g], bikeM); if (g === 'fw' && paint) this.tear.push([32, m]); if (g === 'fork' || g === 'lower' || g === 'fw') m.rotation.x = rake; }
      for (const g of ['body', 'helmet'] as const) { const m = put(kit.mesh(scene, `${g}.${l}`, g), this.chassis, riderM); m.skeleton = this.skel; m.numBoneInfluencers = 4; m.alwaysSelectAsActiveMesh = true; L.rider.add(m); if (g === 'helmet') L.helmet.push(m); else L.body = m; }
      { const m = put(kit.mesh(scene, `screen.${l}`, 'screen'), this.chassis, ghost ?? kit.mat(scene, 'screen')); if (!ghost) L.glass = m; }
      if (paint) {
        const near = Math.min(l, 1), g = (k: string, pl: typeof BIKE, shift?: number[]) => kit.graphics(scene, k, pl, shift), a = g(`chassis.${near}`, BIKE), b = l < 2 ? g(`lower.${l}`, FENDER, I.head) : null, skin = (m: Mesh | null, hat: boolean) => { if (!m) return; put(m, this.chassis, paint.sheet); m.skeleton = this.skel; m.numBoneInfluencers = 4; m.alwaysSelectAsActiveMesh = true; L.rider.add(m); if (hat) L.helmet.push(m); };
        if (a) put(a, this.chassis, paint.sheet); if (b) put(b, this.lower, paint.sheet).rotation.x = rake; if (l < 2) skin(g(`body.${l}`, SUIT), false); if (l < 1) skin(g(`helmet.${l}`, HELMET), true);
        const parts = raceParts(scene, look.team!, l, { head: I.head, swing: I.swing }), pm = kit.mat(scene, 'parts'); put(parts.chassis, this.chassis, pm); put(parts.lower, this.lower, pm).rotation.x = rake; this.tear.push([16, parts.lower]); this.strips.push(parts.strip); put(parts.swing, this.swing, pm); if (parts.fork) put(parts.fork, this.fork, pm).rotation.x = rake;
      }
      if (!ghost && l < 2) for (const m of this.extras(scene, l)) { m.parent = this.chassis; m.isPickable = false; L.meshes.push(m); }
      this.meshes.push(...L.meshes); this.lods.push(L);
    }
    this.setLod(0); this.props = supports(kit, scene, look.lods[look.lods.length - 1], { chassis: this.chassis, fork: this.fork, lower: this.lower, fw: this.frontWheel, rw: this.rearWheel, swing: this.swing });
  }
  private rake = 0.35; private strips: ((bits: number) => void)[] = []; private tear: [number, Mesh][] = []; private bits = 0;
  /** Takes off the parts whose bits are set, or puts everything back with 0. */
  setLost(bits: number) { if (bits === this.bits) return; this.bits = bits; for (const f of this.strips) f(bits); for (const [b, m] of this.tear) m.scaling.setAll(bits & b ? 1e-4 : 1); }
  /** A copy of the front wheel, for when it comes off. */
  spareWheel() { const src = this.tear.find(([b]) => b === 32)![1], m = src.clone('spare', null, true); m.scaling.setAll(1); m.rotation.set(0, 0, 0); return m; }
  /** Race exhaust: an original part added to the base model. */
  private extras(scene: Scene, lod: number) {
    const cap = Mesh.CAP_ALL, ti = this.kit.mat(scene, 'titan'), t = lod ? 8 : 18, tube = (pts: number[][], r: number | number[], m: Material) => { const a = Array.isArray(r) ? r : null, x = CreateTube('ex', { path: pts.map(A3), radius: a ? 0 : (r as number), radiusFunction: a ? (i) => a[i] : undefined, tessellation: t, cap }, scene); x.material = m; return x; };
    const pipe = Mesh.MergeMeshes([tube([[0.06, 0.2, 0.02], [0.08, 0.185, -0.12], [0.115, 0.215, -0.26], [0.135, 0.29, -0.36]], 0.024, ti), tube([[0.135, 0.285, -0.35], [0.142, 0.32, -0.41], [0.155, 0.4, -0.55], [0.158, 0.418, -0.585]], [0.026, 0.047, 0.05, 0.034], ti)], true, true)!; pipe.material = ti;
    return [pipe, tube([[0.1575, 0.415, -0.58], [0.1582, 0.42, -0.592]], 0.027, this.kit.mat(scene, 'carbon'))];
  }

  // ---- rider skeleton: parentless bones, each given its full transform every frame
  private setupBones(scene: Scene) {
    const R = this.kit.riderInfo; this.skel = new Skeleton('rider', 'rider', scene); R.bones.forEach((n, i) => { const j = A3(R.joints[i]); this.joint[n] = j; const m = Matrix.Translation(j.x, j.y, j.z); this.bones.push(new Bone(n, this.skel, null, m.clone(), m.clone(), m.clone(), i)); });
    const J = this.joint, up = V(0, 1, 0), X = V(1, 0, 0); for (const n of ['pelvis', 'spine', 'chest', 'head']) this.rest[n] = frame(up, X);
    for (const s of ['L', 'R']) {
      for (const [a, b, c] of [['ua', 'fa', 'ha'], ['th', 'sh', 'ft']]) { const p = J[a + s], q = J[b + s], r = J[c + s], line = r.subtract(p).normalize(), pole = q.subtract(p); pole.subtractInPlace(line.scale(Vector3.Dot(pole, line))); const h = Vector3.Cross(pole, line).normalize(); this.rest[a + s] = frame(q.subtract(p).normalize(), h); this.rest[b + s] = frame(r.subtract(q).normalize(), h); }
      this.rest['ft' + s] = frame(up, X); const m = s === 'L' ? 1 : -1, H = R.hand, mid = V(H.mid[0] * m, H.mid[1], H.mid[2]), ax = V(H.axis[0] * m, H.axis[1], H.axis[2]); this.rest['ha' + s] = frame(mid.subtract(J['ha' + s]).normalize(), ax);
    }
  }
  private setBone(n: string, at: Vector3, y: Vector3, xHint: Vector3) {
    const r = this.rest[n], f = frame(y, xHint), b = this.bones[this.kit.riderInfo.bones.indexOf(n)], m = b.getLocalMatrix() as Matrix, v: number[] = [];
    // R takes each rest axis to its posed axis: sum of outer products, written for row vectors.
    const a = [r.x, r.y, r.z], p = [f.x, f.y, f.z], c = ['x', 'y', 'z'] as const; for (const i of c) { for (const j of c) v.push(a[0][i] * p[0][j] + a[1][i] * p[1][j] + a[2][i] * p[2][j]); v.push(0); } v.push(at.x, at.y, at.z, 1); Matrix.FromArrayToRef(v, 0, m); b.markAsDirty();
  }

  setHelmetView(on: boolean) { if (on === this.helmetView) return; this.helmetView = on; for (const l of this.lods) for (const m of l.helmet) m.isVisible = !on; }
  setEnabled(on: boolean) { this.root.setEnabled(on); }
  private face: Mesh[] = []; private faceId = -1;
  /** Hides the motorcycle and leaves its rider. Given a head, the helmet comes off. */
  afoot(on: boolean, head = -1) {
    if (!on) head = -1; if (head !== this.faceId) { for (const m of this.face) m.dispose(); this.face = head < 0 ? [] : this.kit.head(this.root.getScene(), head); for (const m of this.face) { m.parent = this.chassis; m.skeleton = this.skel; m.numBoneInfluencers = 4; m.alwaysSelectAsActiveMesh = true; } this.faceId = head; }
    this.setHelmetView(false); if (on) { this.setLod(0); this.setEnabled(true); } for (const l of this.lods) for (const m of l.meshes) if (!l.rider.has(m)) m.isVisible = !on; if (head >= 0) this.setHelmetView(true);
  }
  private legs() { const J = this.joint; return J.thL.subtract(J.shL).length() + J.shL.subtract(J.ftL).length(); }
  /** Height of the shoulders of a rider on their feet. */
  get shoulderY() { const J = this.joint; return ANKLE + this.legs() * 0.985 - (J.thL.y - J.pelvis.y) + (J.uaL.y - J.pelvis.y); }
  /** Stands the rider at a place in the world and returns where the hands are. */
  stand(at: Vector3, yaw: number, o: Stance) {
    this.root.position.copyFrom(at); this.root.rotation.set(0, yaw, 0); this.lean.rotation.set(0, 0, 0); this.chassis.rotation.set(0, 0, 0); this.chassis.position.set(0, 0, 0); const J = this.joint, X = V(1, 0, 0), tw = V(Math.cos(o.turn), 0, -Math.sin(o.turn)), half = V(Math.cos(o.turn * 0.4), 0, -Math.sin(o.turn * 0.4)), hr = J.thR.subtract(J.pelvis), pel = V(o.sway, ANKLE + this.legs() * 0.985 - hr.y + o.hop, -0.01), up = V(0, 1, 0);
    const d0 = V(-o.sway, 1, 0.05).normalize(), d1 = V(0, 1, -0.02).normalize(), d2 = V(0, 1, 0.06 + o.nod).normalize(), spine = pel.add(d0.scale(J.spine.y - J.pelvis.y)), chest = spine.add(d1.scale(J.chest.y - J.spine.y)), neck = chest.add(d2.scale(J.head.y - J.chest.y - 0.03)); this.setBone('pelvis', pel, d0, half); this.setBone('spine', spine, d1, half.add(tw).normalize()); this.setBone('chest', chest, d2, tw);
    const ly = o.turn + o.look; this.setBone('head', neck, V(0, 1, 0.04 + o.nod).normalize(), V(Math.cos(ly), 0, -Math.sin(ly))); const z = Vector3.Cross(tw, d2).normalize(), cw = this.chassis.computeWorldMatrix(true), res: Record<string, Vector3> = {};
    for (const [n, x] of [['L', -1], ['R', 1]] as const) {
      const rel = J['ua' + n].subtract(J.chest), sp = chest.add(tw.scale(rel.x * 0.96)).add(d2.scale(rel.y - 0.026)).add(z.scale(rel.z)), l1 = J['ua' + n].subtract(J['fa' + n]).length(), l2 = J['fa' + n].subtract(J['ha' + n]).length(), q = n === 'L' ? o.L : o.R, hand = V(q.x * Math.cos(o.turn) + q.z * Math.sin(o.turn), q.y + o.hop, q.z * Math.cos(o.turn) - q.x * Math.sin(o.turn)), d = hand.subtract(sp), wrist = d.length() > (l1 + l2) * 0.985 ? sp.add(d.normalize().scale((l1 + l2) * 0.985)) : hand;
      this.limb('ua' + n, 'fa' + n, sp, wrist, l1, l2, V(x * 0.75, -0.55, -0.45)); const fwd = wrist.subtract(sp).normalize().add(V(0, 0.15, 0.25)).normalize(); this.setBone('ha' + n, wrist, fwd, V(-x, 0, 0.2)); res[n] = Vector3.TransformCoordinates(wrist.add(fwd.scale(0.08)), cw);
      const hj = J['th' + n].subtract(J.pelvis), hip = pel.add(half.scale(hj.x)).add(V(0, hj.y, 0)), ank = V(x * 0.15, ANKLE + o.hop * 0.7, x * 0.03), t1 = J['th' + n].subtract(J['sh' + n]).length(), t2 = J['sh' + n].subtract(J['ft' + n]).length(); this.limb('th' + n, 'sh' + n, hip, ank, t1, t2, V(x * 0.25, 0, 1)); this.setBone('ft' + n, ank, up, V(Math.cos(x * 0.28), 0, -Math.sin(x * 0.28))); void X;
    }
    return { L: res.L, R: res.R };
  }
  /** Set while the winner celebrates on the way round: sitting up, fist in the air. */ joy = 0;
  /** Picks a detail level by distance in metres. */
  lodFor(d: number) { if (this.lods.length < 2) return; const k = this.cur ? (d < 30 ? 0 : 1) : d > 36 ? 1 : 0; if (k !== this.cur) this.setLod(k); }
  private setLod(k: number) { this.cur = k; this.lods.forEach((l, i) => { for (const m of l.meshes) m.setEnabled(i === k); }); }

  /** Where the knee slider meets the road, and how firmly, 0 to 1. */ slider = new Vector3(); scrape = 0;
  update(st: BikeState, dt: number, snap = false) {
    const t = this.track, hd = t.headingAt(st.s), rel = wrapAngle(st.yaw - hd), cr = Math.cos(rel), bank = t.at(t.bank, st.s) * (Math.abs(st.n) < t.hw + 3 ? 1 : 0) * cr;
    const gy = t.heightAt(st.s, st.n), slope = ((t.at(t.elev, st.s + 2) - t.at(t.elev, st.s - 2)) / 4) * cr; this.groundY = gy;
    this.root.position.set(st.x, gy, st.z); this.root.rotation.set(-slope, st.yaw, 0);
    const M = this.motion, plant = clamp(M.footL.x - M.footR.x, 0, 1), low = clamp(M.low.x, -0.2, 1.1); const down = st.crash ? smoothstep(0, 0.5, st.crashT) : 0, laid = st.crash ? Math.sign(st.lean || 1) * Math.min(Math.abs(st.lean), this.props.rest[st.lean < 0 ? 0 : 1]) : st.lean;
    this.lean.rotation.z = -(laid + bank) + plant * (1 - M.trail) * 0.045; this.leanShown = st.lean;
    const L = P.a + P.b, sagF = (P.m * G * P.b) / L / P.kf, sagR = (P.m * G * P.a) / L / P.kr, heave = st.Y - gy - P.h, pr = st.pitch - slope;
    // The chassis pitches about the centre of mass; each wheel then droops or compresses back to its own contact.
    this.chassis.rotation.x = -pr - low * 0.012; this.chassis.position.set(0, -low * 0.042 + clamp(heave, -0.12, 1.5) * (1 - down) + P.h - P.h * Math.cos(pr), P.h * Math.sin(pr));
    const cF = clamp(st.compF, -0.0, 0.14) - sagF + low * 0.034, cR = clamp(st.compR, -0.0, 0.14) - sagR + low * 0.05;
    this.lower.position.y = cF / Math.cos(this.rake); this.fork.rotation.y = st.steer + this.motion.bar; this.swing.rotation.x = cR / 0.42;
    this.spinF += (st.wf * dt) % 6.283; this.spinR += (st.wr * dt) % 6.283; this.frontWheel.rotation.x = this.spinF; this.rearWheel.rotation.x = this.spinR;
    if (st.crash) this.settle(st); else { const rear = this.tread(1, st.lean), e = (this.tread(0, st.lean) - rear) / L; this.root.position.y += rear + P.b * e; this.root.rotation.x -= e; }
    this.ride(st, dt, snap); const cw = this.chassis.computeWorldMatrix(true);
    Vector3.TransformCoordinatesToRef(V(0.158, 0.42, -0.6), cw, this.exhaust); Vector3.TransformCoordinatesToRef(V(0, 0.02, -P.b), this.lean.computeWorldMatrix(true), this.rearContact);
  }

  private props: Props;
  /** A tyre is round across its tread, so a leaning bike stands on the tyre's shoulder, a little higher than on its middle. */
  private tread(i: 0 | 1, lean: number) { const T = this.props.tread[i], k = Math.min(Math.abs(lean) / 0.05, T.length - 1.001), j = Math.floor(k); return lerp(T[j], T[j + 1], k - j); }
  /** Lifts a fallen bike until its lowest part rests on the road instead of sinking into it. */
  private settle(st: BikeState) {
    const low = this.lowest(st); this.root.position.y -= low * (low < 0 ? 1 : smoothstep(0, 0.4, st.crashT)); this.root.computeWorldMatrix(true);
  }
  /** Height of the lowest part of the bike above the ground under it. */
  lowest(st: BikeState) {
    const t = this.track, h = t.headingAt(st.s), sx = Math.sin(h), cz = Math.cos(h), at = new Vector3(); this.root.computeWorldMatrix(true); this.lean.computeWorldMatrix(true); this.chassis.computeWorldMatrix(true); let low = 9;
    for (const { node, pts, bit } of this.props.sets) { if (bit & this.bits) continue; for (const q of [this.fork, this.lower, this.swing]) q.computeWorldMatrix(true); const m = node.computeWorldMatrix(true); for (const p of pts) { Vector3.TransformCoordinatesToRef(p, m, at); const dx = at.x - st.x, dz = at.z - st.z; low = Math.min(low, at.y - t.heightAt(st.s + dx * sx + dz * cz, st.n + dx * cz - dz * sx)); } }
    return low;
  }
  /** The rider's body once it has come off the bike. */ fall: Fall | null = null; private hold: Record<string, [number, number, number, number, number, number]> = {};
  /** On the bike the rider is posed from the physics; after a fall the body moves on its own. */
  private ride(st: BikeState, dt: number, snap: boolean) {
    if (!st.crash || !st.off) { const back = !!this.fall; this.fall = null; this.poseRider(st, dt, snap || back); return; }
    if (!this.fall || snap) {
      const late = st.off > 0.12; this.poseRider(st, 0, snap || late); const cw = this.chassis.computeWorldMatrix(true), at = (n: string, up = 0, on = 0) => { const m = this.bones[this.kit.riderInfo.bones.indexOf(n)].getLocalMatrix(), r = this.rest[n]; return Vector3.TransformCoordinates(Vector3.TransformCoordinates(r.y.scale(up).add(r.z.scale(on)), m), cw); };
      const pose: Record<string, Vector3> = {}, plain: Record<string, Vector3> = {}, J = this.joint; for (const n of BODY) { pose[n] = n === 'neck' ? at('head') : n === 'head' ? at('head', 0.15) : n.startsWith('toe') ? at('ft' + n[3], -0.07, 0.15) : at(n); plain[n] = n === 'neck' ? J.head : n === 'head' ? J.head.add(V(0, 0.15, 0)) : n.startsWith('toe') ? J['ft' + n[3]].add(V(0, -0.07, 0.15)) : J[n]; }
      // Hands keep the angle to the forearm that they had on the bars.
      for (const s of ['L', 'R']) { const f = this.limbFrame(pose['ua' + s], pose['fa' + s], pose['ha' + s], Vector3.Up()), w = this.bones[this.kit.riderInfo.bones.indexOf('ha' + s)].getLocalMatrix(), R = this.rest['ha' + s], y = Vector3.TransformNormal(Vector3.TransformNormal(R.y, w), cw), x = Vector3.TransformNormal(Vector3.TransformNormal(R.x, w), cw), d = Vector3.Dot; this.hold[s] = [d(y, f.x), d(y, f.y), d(y, f.z), d(x, f.x), d(x, f.y), d(x, f.z)]; }
      const kind = CRASHES[st.crash], roll = kind === 'overbars' ? 1.3 : kind === 'barrier' ? 1.1 : kind === 'highside' ? 0.5 : 0; this.fall = new Fall(this.track, pose, plain, { vx: late ? 0 : st.bvx, vz: late ? 0 : st.bvz, yaw: st.yaw, tip: late ? 0 : clamp(st.leanRate, -5, 5) * 0.6, up: late ? 0 : st.bup, roll: late ? 0 : roll, x: st.x, y: this.groundY, z: st.z });
      if (late) for (let i = 0; i < 45; i++) { this.fall.guide = { x: st.bx, z: st.bz, vx: 0, vz: 0 }; this.fall.update(1 / 30); }
    }
    const F = this.fall, stop = Math.hypot(st.bvx, st.bvz) < 0.05; F.guide = { x: st.bx, z: st.bz, vx: stop ? 0 : st.bvx, vz: stop ? 0 : st.bvz }; F.solids = this.solids; F.update(dt); this.poseFallen(F);
  }
  /** The bikes near this one, for its rider to land on or slide against. Set by the view. */ solids: Solid[] = [];
  private limbFrame(a: Vector3, m: Vector3, b: Vector3, spare: Vector3) { const y = b.subtract(m).normalize(), n = b.subtract(a).normalize(), o = m.subtract(a); o.subtractInPlace(n.scale(Vector3.Dot(o, n))); const x = o.lengthSquared() > 1e-5 ? Vector3.Cross(o, n) : Vector3.Cross(y, spare); return frame(y, x.lengthSquared() > 1e-9 ? x : V(1, 0.1, 0.1)); }
  /** Puts the skeleton on the points of a fallen body. */
  private poseFallen(F: Fall) {
    const inv = this.chassis.computeWorldMatrix(true).clone().invert(), A = F.at, L = (v: Vector3) => Vector3.TransformCoordinates(v, inv), D = (v: Vector3) => Vector3.TransformNormal(v, inv), set = (n: string, p: Vector3, y: Vector3, x: Vector3) => this.setBone(n, L(p), D(y).normalize(), D(x)), hips = A.thR.subtract(A.thL).normalize(), wide = A.uaR.subtract(A.uaL).normalize();
    set('pelvis', A.pelvis, A.spine.subtract(A.pelvis), hips); set('spine', A.spine, A.chest.subtract(A.spine), hips.add(wide)); set('chest', A.chest, A.neck.subtract(A.chest), wide); set('head', A.neck, A.head.subtract(A.neck), wide);
    for (const s of ['L', 'R']) {
      const back = Vector3.Cross(wide, A.neck.subtract(A.chest)).scale(-1), arm = this.limbFrame(A['ua' + s], A['fa' + s], A['ha' + s], back), h = this.hold[s], mix = (i: number) => arm.x.scale(h[i]).add(arm.y.scale(h[i + 1])).add(arm.z.scale(h[i + 2])); set('ua' + s, A['ua' + s], A['fa' + s].subtract(A['ua' + s]), arm.x); set('fa' + s, A['fa' + s], arm.y, arm.x); const tip = mix(0); if (A['ha' + s].y - this.groundY < 0.2) tip.y = Math.max(tip.y, 0.05); set('ha' + s, A['ha' + s], tip, mix(3));
      const leg = this.limbFrame(A['th' + s], A['sh' + s], A['ft' + s], hips); set('th' + s, A['th' + s], A['sh' + s].subtract(A['th' + s]), leg.x); set('sh' + s, A['sh' + s], leg.y, leg.x); const toe = A['toe' + s].subtract(A['ft' + s]).normalize(), x = Vector3.Cross(A['sh' + s].subtract(A['ft' + s]), toe); if (x.lengthSquared() < 1e-6) x.copyFrom(hips); set('ft' + s, A['ft' + s], Vector3.Cross(toe, x), x);
    }
    Vector3.LerpToRef(A.neck, A.head, 0.8, this.eye);
  }

  private beat = 0;
  private poseRider(st: BikeState, dt: number, snap: boolean) {
    this.beat += dt;
    const J = this.joint, M = this.motion, S = M.style, W = this.chassis.computeWorldMatrix(true).m, gy = this.groundY; M.update(st, this.track, W[13] - gy + W[5] * 0.9, dt, snap);
    const h = clamp(M.hip.x, -1.1, 1.1) * S.hang, s = clamp(M.torso.x, -1.08, 1.08) * S.hang, a = Math.min(1, Math.abs(s)), ah = Math.min(1, Math.abs(h)), sg = Math.sign(s) || 1, br = clamp(M.brake.x, 0, 1.1), joy = this.joy, tk = clamp(M.tuck.x, 0, 1.05) * (1 - joy), dr = M.drive.x, leg = clamp(M.leg.x, 0, 1.05), steer = st.steer + M.bar;
    // World up seen from the bike, and the height above the road of a point on it.
    const up = V(W[1], W[5], W[9]), high = (p: Vector3) => p.x * W[1] + p.y * W[5] + p.z * W[9] + W[13] - gy;
    const pel = V(h * 0.205, 0.94 - ah * 0.05 + br * 0.012, -0.335 - tk * 0.095 + br * 0.045 * (1 - tk) - ah * 0.045 - dr * (1 - tk) * 0.02);
    const mid = V(0, 1.115 - tk * 0.145 + br * 0.085 - dr * (1 - tk) * 0.03, 0.085 - tk * 0.045 - br * 0.035 + dr * (1 - tk) * 0.02), low = V(sg * 0.34 * S.out, 0.985 + br * 0.04 - (1 - S.out) * 0.03, 0.075 - br * 0.02 + dr * 0.03), e = a * a * (3 - 2 * a) * 0.45 + a * 0.55, sh = Vector3.Lerp(mid, low, e);
    const cr = clamp(M.crouch.x, 0, 1.05) * (1 - tk) * (1 - a); sh.y -= cr * 0.105; sh.z += cr * 0.1; pel.z += cr * 0.045; pel.x -= clamp(M.footL.x - M.footR.x, 0, 1) * (1 - M.trail) * 0.02;
    if (joy) { sh.y += 0.13 * joy; sh.z -= 0.13 * joy; } sh.x += M.nx + leg * M.legSide * 0.035; sh.y += M.bob.x + M.ny; sh.z += M.surge.x; pel.y += M.bob.x * 0.3; pel.z += M.surge.x * 0.4;
    // The low shoulder stays clear of the road however far the bike leans.
    const clear = high(sh.add(V(sg * 0.16, -0.09, 0.02))) - 0.15; { const need = Math.max(0, -clear); M.held = snap ? need : Math.max(need - 0.03, M.held + (need - M.held) * (1 - Math.exp(-4 * dt))); sh.addInPlace(up.scale(M.held)); }
    const roll = s * 0.62 - h * 0.05, dir = sh.subtract(pel).normalize(), rollX = V(Math.cos(roll), -Math.sin(roll), -s * 0.22), right = rollX.subtract(dir.scale(Vector3.Dot(rollX, dir))).normalize(), back = Vector3.Cross(right, dir).normalize(); if (back.y < 0) back.scaleInPlace(-1);
    // A rounded back: the lower spine is more upright than the chest. The pelvis turns less than the shoulders.
    const curl = 0.24 + 0.16 * tk + 0.08 * a - br * 0.06, d0 = dir.add(back.scale(curl)).normalize(), d1 = d0.add(dir).normalize(), d2 = dir.subtract(back.scale(curl * 0.9)).normalize(), go = (from: Vector3, d: Vector3, a1: string, b1: string) => from.add(d.scale(J[b1].y - J[a1].y)), hipR = Vector3.Lerp(V(Math.cos(h * 0.35), -Math.sin(h * 0.35), -h * 0.3), right, 0.3).normalize();
    const spine = go(pel, d0, 'pelvis', 'spine'), chest = go(spine, d1, 'spine', 'chest'), neck = go(chest, d2, 'chest', 'head').add(back.scale(0.012)).subtract(d2.scale(0.055));
    this.setBone('pelvis', pel, d0.add(V(0, 0.3, 0)).normalize(), hipR); this.setBone('spine', spine, d1, hipR.add(right).normalize()); this.setBone('chest', chest, d2, right);
    // Eyes go to the exit first; the helmet tips part of the way back towards level.
    const ks = clamp(M.kiss.x, -1, 1), ka = Math.abs(ks), ry = clamp(M.look.x, -1, 1) * 0.5 * S.head, tip = this.leanShown * (0.42 + 0.12 * (1 - S.head)) * smoothstep(0.05, 0.5, Math.abs(this.leanShown)), dip = lerp(0.02, 0.1, a) + (1 - tk) * 0.03 + ka * 0.06, hf = V(Math.sin(ry) * Math.cos(dip), -Math.sin(dip), Math.cos(ry) * Math.cos(dip)), hr = Vector3.Cross(V(-Math.sin(tip) * 1, Math.cos(tip), 0), hf).normalize(), hu = Vector3.Cross(hf, hr).normalize(), hb = neck.add(V(ks * 0.055, -ka * 0.035 - M.bob.x * 0.4, 0.035 + ka * 0.02)); // the neck soaks up most of the bumps, so the helmet stays still
    this.setBone('head', hb, hu, hr);
    for (const [n, x] of [['L', -1], ['R', 1]] as const) {
      const J0 = J['ua' + n], rel = J0.subtract(J.chest), reach = x === sg ? a * 0.02 : 0, sp = chest.add(right.scale(rel.x)).add(d2.scale(rel.y - 0.012 + reach)).add(Vector3.Cross(right, d2).scale(rel.z)), inside = x === sg ? a : 0, outside = x === sg ? 0 : a;
      const grip = V(x * 0.237, 0.879, 0.487), hd = A3(this.kit.bikeInfo.head), ax = A3(this.kit.bikeInfo.steer), gr = Vector3.TransformCoordinates(grip.subtract(hd), Matrix.RotationAxis(ax, steer)).add(hd), hand = this.kit.riderInfo.hand, off = V(-x * hand.grip[0], hand.grip[1], hand.grip[2]);
      if (joy && x < 0) gr.copyFrom(Vector3.Lerp(gr, sh.add(V(-0.3, 0.5 + 0.09 * Math.sin(this.beat * 11), 0.12)), joy));
      const wrists = lerp(-0.12, 0.02, tk) - inside * 0.12 + (x > 0 ? M.twist.x * 0.26 - 0.1 : 0), inb = V(-x, 0, -steer).add(V(0, 0.08 + inside * 0.25, 0)).normalize(), toG = gr.subtract(sp).normalize(), fwd = V(toG.x * 0.35, wrists + toG.y * 0.35, 1).normalize(), rf = this.rest['ha' + n], pf = frame(fwd, inb), o = off.subtract(J['ha' + n]), wrist = gr.subtract(pf.x.scale(Vector3.Dot(o, rf.x))).subtract(pf.y.scale(Vector3.Dot(o, rf.y))).subtract(pf.z.scale(Vector3.Dot(o, rf.z)));
      const l1 = J0.subtract(J['fa' + n]).length(), l2 = J['fa' + n].subtract(J['ha' + n]).length(), ow = 0.6 + br * 0.3 + (1 - tk) * 0.15 + cr * 0.6, rest = V(x * (ow + outside * 0.2), -0.6 + outside * 0.45 + br * 0.15, -0.3), drop = V(x * 0.75, -0.95, -0.25).subtract(rest).scaleInPlace(inside * S.elbow).addInPlace(rest);
      this.limb('ua' + n, 'fa' + n, sp, wrist, l1, l2, this.lift(sp, wrist, l1, l2, drop, V(x, 0.7, -0.3), inside > 0.2 ? 0.075 : -9, high)); this.setBone('ha' + n, wrist, fwd, inb);
      const off1 = x === M.legSide ? leg : 0, inH = x === (Math.sign(h) || 1) ? ah : 0, outH = x === (Math.sign(h) || 1) ? 0 : ah, hj = J['th' + n], hr2 = hj.subtract(J.pelvis), hip = pel.add(hipR.scale(hr2.x)).add(V(0, hr2.y, 0)), ank = V(x * (0.205 + inH * 0.02), 0.5 + inH * 0.012, -0.41 - inH * 0.02), t1 = hj.subtract(J['sh' + n]).length(), t2 = J['sh' + n].subtract(J['ft' + n]).length();
      if (off1 > 0) { ank.copyFrom(Vector3.Lerp(ank, V(x * 0.5, 0.24, -0.27), off1)); const g = high(ank) - 0.13; if (g < 0) ank.addInPlace(up.scale(-g)); }
      const foot = clamp((n === 'L' ? M.footL : M.footR).x, 0, 1);
      if (foot > 0.01) { const to = V(x * (0.33 + M.trail * 0.03), 0.16, lerp(-0.2, -0.62, M.trail)); to.addInPlace(up.scale(lerp(0.118, 0.17, M.trail) - high(to))); ank.copyFrom(Vector3.Lerp(ank, to, foot)); }
      const kn = V(x * (0.3 + inH * 1.75 - outH * 0.14 + off1 * 0.25 + foot * 0.25), 0.1 - inH * 0.4, 1); this.limb('th' + n, 'sh' + n, hip, ank, t1, t2, this.lift(hip, ank, t1, t2, kn, V(x * 0.5, 0.9, 0.8), inH > 0.2 ? 0.075 : -9, high));
      // At full lean the slider goes down onto the road and stays there, skimming it.
      if (x === (Math.sign(h) || 1)) { const w = smoothstep(0.6, 0.72, Math.abs(this.leanShown)) * smoothstep(0.35, 0.7, inH) * (x * this.leanShown > 0 ? 1 : 0); this.scrape = 0; if (w > 0) { const knee = this.kneeDown(hip, ank, t1, t2, this.lift(hip, ank, t1, t2, kn, V(x * 0.5, 0.9, 0.8), 0.075, high), x, SLIDER, high, w); this.limb('th' + n, 'sh' + n, hip, ank, t1, t2, knee.pole); const p = Vector3.TransformCoordinates(knee.at, this.chassis.computeWorldMatrix(true)); this.slider.set(p.x, gy + 0.012, p.z); this.scrape = st.vx > 6 ? smoothstep(SLIDER + 0.03, SLIDER + 0.006, high(knee.at)) : 0; } }
      const toe = 0.42 + tk * 0.15 + inH * 0.2 - outH * 0.05 - off1 * 0.55 - foot * lerp(0.3, -0.35, M.trail) - (n === 'L' ? M.toe.x : 0) - (n === 'R' ? M.brake.x * 0.05 : 0), spl = x * (0.06 + inH * 0.45 + off1 * 0.2); this.setBone('ft' + n, ank, V(Math.sin(toe) * Math.sin(spl), Math.cos(toe), Math.sin(toe) * Math.cos(spl)), V(Math.cos(spl), 0, -Math.sin(spl)));
    }
    const cw = this.chassis.computeWorldMatrix(true), ey = hb.add(hu.scale(0.13)).add(hf.scale(0.13)); Vector3.TransformCoordinatesToRef(Vector3.Lerp(ey, V(0, 1.22, 0.16), 0.55 * a), cw, this.eye);
  }
  /** Swings an elbow or knee from where the rider wants it towards a raised position, just far enough to clear the road. */
  private lift(from: Vector3, to: Vector3, l1: number, l2: number, want: Vector3, raised: Vector3, min: number, high: (p: Vector3) => number) {
    if (min < -1) return want; const d = to.subtract(from), len = Math.min(d.length(), (l1 + l2) * 0.996), n = d.normalizeToNew(), x = (l1 * l1 - l2 * l2 + len * len) / (2 * len), h = Math.sqrt(Math.max(1e-5, l1 * l1 - x * x)), at = (k: number) => { const p = Vector3.Lerp(want, raised, k); return high(from.add(n.scale(x)).add(p.subtract(n.scale(Vector3.Dot(p, n))).normalize().scale(h))) - min; };
    let lo = at(0); if (lo >= 0) return want; for (let i = 1; i <= 8; i++) { const v = at(i / 8); if (v >= 0) return Vector3.Lerp(want, raised, (i - 1 + lo / (lo - v)) / 8); lo = v; } return raised;
  }
  /** Swings the knee outwards and down until its slider reaches the road, or as near as the leg allows. */
  private kneeDown(from: Vector3, to: Vector3, l1: number, l2: number, pole: Vector3, side: number, want: number, high: (p: Vector3) => number, w: number) {
    const d = to.subtract(from), len = Math.min(d.length(), (l1 + l2) * 0.996), n = d.normalizeToNew(), x = (l1 * l1 - l2 * l2 + len * len) / (2 * len), h = Math.sqrt(Math.max(1e-5, l1 * l1 - x * x)), flat = (p: Vector3) => p.subtract(n.scale(Vector3.Dot(p, n))).normalize(), a = flat(pole), low = flat(V(side, -0.75, 0.35)), at = (k: number) => from.add(n.scale(x)).add(flat(Vector3.Lerp(a, low, k)).scale(h));
    let k0 = 0, k1 = 1; if (high(at(0)) > want) { for (let i = 0; i < 9; i++) { const m = (k0 + k1) / 2; if (high(at(m)) > want) k0 = m; else k1 = m; } } else k1 = 0; const k = k1 * w; return { pole: Vector3.Lerp(a, low, k), at: at(k) };
  }
  /** Two-bone reach; stretches a little rather than let a hand or foot come off. */
  private limb(a: string, b: string, from: Vector3, to: Vector3, l1: number, l2: number, pole: Vector3) {
    const d = to.subtract(from), len = d.length(), n = d.scale(1 / len), k = Math.max(1, len / ((l1 + l2) * 0.996)); l1 *= k; l2 *= k; const x = (l1 * l1 - l2 * l2 + len * len) / (2 * len), h = Math.sqrt(Math.max(1e-5, l1 * l1 - x * x)), o = pole.subtract(n.scale(Vector3.Dot(pole, n))).normalize(), mid = from.add(n.scale(x)).add(o.scale(h)), hinge = Vector3.Cross(o, n).normalize();
    this.setBone(a, from, mid.subtract(from).normalize(), hinge); this.setBone(b, mid, to.subtract(mid).normalize(), hinge);
  }
}
/** Height of the ankle joint above the sole. */
const ANKLE = 0.12;
/** Height of the knee joint when its slider touches, metres. */
const SLIDER = 0.085;
/** Right-angled axes with y along the bone and x as near as possible to the hint. */
function frame(y: Vector3, hint: Vector3) { const x = hint.subtract(y.scale(Vector3.Dot(hint, y))).normalize(), z = Vector3.Cross(x, y).normalize(); return { o: Vector3.Zero(), x, y: y.clone(), z }; }

/** Outermost points of a bike, by moving part, and how far it can lie over to each side before its bodywork touches: left, right. */
interface Props { sets: { node: TransformNode; pts: Vector3[]; /** Not there once this part has been lost. */ bit: number }[]; rest: [number, number]; /** Front and rear: how far the tyre's shoulder would sink at each 0.05 rad of lean if the bike turned about the middle of the tread. */ tread: [number[], number[]] }
function supports(kit: Kit, scene: Scene, lod: number, nodes: Record<string, TransformNode>): Props {
  const sets: Props['sets'] = [], rest: [number, number] = [1.42, 1.42], tread: Props['tread'] = [[], []]; nodes.chassis.parent!.computeWorldMatrix(true); const home = (nodes.chassis.parent as TransformNode).computeWorldMatrix(true).clone().invert();
  for (const g of GROUPS) {
    const node = nodes[g], wheel = g === 'fw' || g === 'rw', src = kit.mesh(scene, `${g}.${lod}`, 'probe'), raw = src.getVerticesData('position')!, turn = g === 'fork' || g === 'lower' || g === 'fw' ? Matrix.RotationX(Math.atan2(-kit.bikeInfo.steer[2], kit.bikeInfo.steer[1])) : Matrix.Identity(), all: Vector3[] = [], keep = new Set<Vector3>(); src.dispose(); for (let i = 0; i < raw.length; i += 3) all.push(Vector3.TransformCoordinates(V(raw[i], raw[i + 1], raw[i + 2]), turn));
    const far = (d: Vector3) => { let b = all[0], m = -1e9; for (const p of all) { const k = p.x * d.x + p.y * d.y + p.z * d.z; if (k > m) { m = k; b = p; } } keep.add(b); };
    if (wheel) for (let i = 0; i < 20; i++) for (const x of [-0.7, 0, 0.7]) far(V(x, Math.sin(i * 0.314159), Math.cos(i * 0.314159))); else for (let i = 0; i < 48; i++) { const y = 1 - (2 * (i + 0.5)) / 48, q = Math.sqrt(1 - y * y), a = i * 2.39996; far(V(q * Math.cos(a), y, q * Math.sin(a))); }
    if (g !== 'chassis') { node.parent && (node.parent as TransformNode).computeWorldMatrix(true); } const m = node.computeWorldMatrix(true).multiply(home), P0 = [...keep]; sets.push({ node, pts: P0, bit: g === 'fw' ? 32 : 0 });
    if (wheel) { const at = all.map((p) => Vector3.TransformCoordinates(p, m)), T = tread[g === 'fw' ? 0 : 1]; for (let k = 0; k <= 26; k++) { const c = Math.cos(k * 0.05), q = Math.sin(k * 0.05); let low = 0; for (const p of at) low = Math.max(low, Math.abs(p.x) * q - p.y * c); T.push(low); } for (let k = 26; k >= 0; k--) T[k] = Math.max(0, T[k] - T[0]); }
    if (!wheel) for (const p of P0) { const q = Vector3.TransformCoordinates(p, m); if (Math.abs(q.x) > 0.08) { const k = q.x < 0 ? 0 : 1; rest[k] = Math.min(rest[k], Math.atan2(q.y, Math.abs(q.x))); } }
  }
  // Wing tips stick out further than anything else until they snap off. Once down, a bike rocks a little past first touch.
  sets.push({ node: nodes.chassis, pts: [V(-0.232, 0.306, 0.31)], bit: 1 }, { node: nodes.chassis, pts: [V(0.232, 0.306, 0.31)], bit: 2 }); rest[0] += 0.14; rest[1] += 0.14; return { sets, rest, tread };
}
