/**
 * A race: one player and up to nine rivals. Every rival is a complete Session, so it obeys exactly the player's physics,
 * tyres and crash rules; it only gets its inputs from a RaceRider instead of a person. There is no rubber-banding.
 */
import * as dm from './dmath.ts';
import { CRASHES, DT, HZ, NO_INPUT, type Bike, type BikeInput, type BikeState } from './bike.ts';
import { approach, clamp, lerp, loopDelta, makeRng, smoothstep } from './math.ts';
import { playInputs, PoseTrack, POSE_HZ } from './recording.ts';
import { Rider } from './rider.ts';
import { Session, gridSlot, type Assists, type RunFile } from './session.ts';
import type { Track } from './track.ts';
import { PART, lost, pieceAt, throwPiece, type Piece, type PieceKind } from './wreck.ts';

export type Skill = 'relaxed' | 'quick' | 'expert';
export interface RaceOptions { rivals: number; laps: number; skill: Skill; seed: number; /** Player's grid position, 1 = pole. */ grid?: number; /** Dry unless set. 'mixed' brings rain part-way through. */ weather?: Weather; /** Tyres wear out over the race, and falls hurt the engine. */ wear?: boolean; /** Rivals can make mistakes: chosen from the seed, then left to the physics. */ drama?: boolean; /** Impacts can break parts off, bring other riders down and end races. */ wrecks?: boolean }
export type Weather = 'dry' | 'mixed' | 'wet';
/** A rider down or crawling: marshals wave yellow before the place until `until`. */
export interface Incident { id: number; s: number; until: number }
/** Fastest and slowest rival as a share of the ideal line's speed. */
export const SKILLS: Record<Skill, [number, number]> = { relaxed: [0.87, 0.8], quick: [0.93, 0.87], expert: [0.985, 0.935] };
export interface Entry { id: number; /** The bike's side has hit the ground in this fall. */ broke?: boolean; session: Session; rider: RaceRider | null; /** Metres raced; zero at the start line, negative on the grid. */ prog: number; pos: number; grid: number; finish: number | null; best: number | null; trace: number[]; react: number; safeUntil: number; prevS: number; /** Sideways speed across the track, smoothed. */ nv: number; prevN: number; /** Out of the race. The bike lies where it stopped until `clearAt`, then marshals have it behind the wall. */ out: boolean; clearAt: number; /** This rider's next fall ends their race. */ doomed?: boolean; /** Already counted as fallen. */ down: boolean; /** The rider whose crash or shunt brought this one down, and how hard the blow was. */ hit: { by: number; into: number; nx: number; nz: number } | null }
export type RaceEvent = { type: 'go' } | { type: 'light'; n: number } | { type: 'contact'; a: number; b: number; hard: boolean; speed: number } | { type: 'finish'; id: number } | { type: 'pass'; id: number; over: number } | { type: 'rain'; on: boolean } | { type: 'out'; id: number } | { type: 'taken'; id: number; by: number } | { type: 'parts'; id: number; kinds: PieceKind[]; s: number } | { type: 'debris'; id: number; piece: number } | { type: 'yellowpass'; id: number; over: number };
/** Yellow covers this many metres before an incident, and this many after it. */
export const YELLOW: [number, number] = [320, 40];
export const TRACE_M = 10, LIGHT_S = 0.8;
/** A bike seen from above: 2.1 m long, 0.6 m across the bars and knees, a tyre's width at each end. */
const HALF = 0.95, NODES = [-0.95, -0.5, 0, 0.5, 0.95], girth = (u: number) => lerp(0.3, 0.1, smoothstep(0.4, HALF, Math.abs(u)));
/** Outline of a bike and rider: middle, direction. Leaning or lying over moves the bulk to one side of the tyres. */
const outline = (st: BikeState) => { const fx = dm.sin(st.yaw), fz = dm.cos(st.yaw), o = 0.48 * dm.sin(st.lean); return { x: st.x + fz * o, z: st.z - fx * o, fx, fz }; };
type Outline = ReturnType<typeof outline>;
/** Radius of a fallen rider, and the mass of a rider against a bike. */ const BODY_R = 0.28, BODY_M = 0.3;
const CLUB: Assists = { tc: 2, abs: true, autoShift: true, leanLimit: true, autoBrake: false, steerHelp: 0 };

/** Drives like Rider, but sees the other bikes: picks a side to pass, follows when there is no room, gives space alongside. */
export class RaceRider extends Rider {
  me!: Entry; race!: Race; private base: number; private home: number; private off = 0; private offV = 0; private bold: number; private phase: number; private side = 0; private hold = 0; private n = 0; private lane: number; /** Seconds left of a mistake: too much front brake, too far over. */ oops = 0; /** Seconds left of braking far too late, and the rider being run into. */ late = 0; prey: Entry | null = null; private out: BikeInput = { ...NO_INPUT }; private cap = 99;
  constructor(t: Track, race: Race, pace: number, home: number, seed: number, lane = 0) { super(t, race.line, { pace, noise: 0.35, seed, gain: 0.6 }); this.race = race; this.base = pace; this.home = home; this.offMax = 12; this.lane = lane; const q = makeRng(seed * 31 + 7); this.bold = q(); this.phase = q() * 6.283; this.off = lane - t.at(race.line.n, 0); }
  relax() { this.base = 0.72; }
  override control(b: Bike): BikeInput {
    // Decides 60 times a second; that is plenty, and a quarter of the work.
    if (this.n++ % 4 === 0) { this.look2(b); this.out = super.control(b); if (b.st.vx > this.cap) { const x = b.st.vx - this.cap; this.out.throttle = 0; if (x > 0.8 && !b.st.crash) this.out.brakeF = Math.max(this.out.brakeF, clamp(x * 0.14, 0, 0.8 * (1 - 0.8 * Math.min(1, Math.abs(b.st.lean))))); } }
    if (this.late > 0 && this.prey) { this.late -= DT; const o = this.prey.session.bike.st; if (!b.st.crash && !o.crash) { this.lineOffset = this.off = o.n - this.track.at(this.line.n, o.s); return { ...super.control(b), throttle: 0.1, brakeF: 0, brakeR: 0 }; } this.late = 0; }
    if (this.oops > 0) { this.oops -= DT; if (!b.st.crash) return { ...this.out, throttle: 0, brakeF: 1 }; }
    return this.out;
  }
  private look2(b: Bike) {
    const st = b.st, t = this.track, hw = t.hw - 0.75, dt = 4 * DT, line = t.at(this.line.n, st.s + st.vx * this.look), L = t.length, E = this.race.entries, me = this.me;
    // Offsets are measured from the racing line at each bike's own position, so two bikes hold station through a corner.
    const mine = st.n - t.at(this.line.n, st.s), lean = Math.min(1, Math.abs(st.lean)), merge = clamp((me.prog - 90) / 420, 0, 1); let want = this.home * merge + (this.lane - line) * (1 - merge), cap = 99, push = 0, duel = 0, target: Entry | null = null, tg = 1e9, tn = 0;
    this.hold -= dt; let crowd = 0; const yellow = this.race.yellowAt(st.s) !== null;
    /** A rider on the road: slow in time and go round. */
    const around = (s: number, n: number, v: number) => { const ds = loopDelta(s, st.s, L), off = n - t.at(this.line.n, s), dn = off - mine; if (ds < -1 || ds > 90 || Math.abs(n) > t.hw + 1) return; if (ds < 4 && Math.abs(dn) < 2) push += (Math.abs(dn) < 0.05 ? 1 : -Math.sign(dn)) * (2 - Math.abs(dn)); if (ds > 1.2 && Math.abs(dn) < 2 && ds < tg) { fallen = true; target = null; tg = ds; tn = off; } if (ds > 1.5 && Math.abs(dn) < 1.3) cap = Math.min(cap, Math.max(4.5, Math.sqrt(v * v + 14 * Math.max(0, ds - 3)))); }; let fallen = false;
    for (const e of E) {
      if (e === me || this.race.time < e.safeUntil || this.race.time > e.clearAt) continue; const o = e.session.bike.st; if (o.off) around(o.bs, o.bn, dm.hypot(o.bvx, o.bvz)); const ds = loopDelta(o.s, st.s, L); if (ds > 90 || ds < -4) continue;
      const vo = o.crash ? 0 : o.vx, off = o.n - t.at(this.line.n, o.s), dn = off - mine, soon = dn + (e.nv - me.nv) * 0.3, gap = Math.abs(soon), close = st.vx - vo; if (ds > -2 && ds < 25) crowd++; if (ds > -4 && ds < 12 && !o.crash) duel = 1;
      if (Math.abs(ds) < 3.4 && gap < 2) push += (Math.abs(dn) < 0.05 ? (me.id > e.id ? 1 : -1) : -Math.sign(dn)) * (2 - gap) * (dn * soon < 0 ? 1.5 : 1);
      if (ds > 1.2 && Math.abs(dn) < 2 && ds < tg && (ds < 20 || close * 3.2 > ds - 6)) { target = e; fallen = false; tg = ds; tn = off; }
      // Until there is clear air beside the bike ahead, stay able to stop short of it.
      if (ds > 1.5 && Math.min(gap, Math.abs(dn)) < 1.15 + 0.008 * ds) { const free = Math.max(0, ds - 2.6 - vo * 0.034), bite = o.crash ? 7 : 2.4 * (1 - 0.6 * lean); cap = Math.min(cap, ds < 2.6 + vo * 0.022 ? vo - 1.5 : vo + Math.min(free * 0.9, Math.sqrt(2 * bite * free))); if (vo < 4 && ds > 1.5) cap = Math.max(cap, 4.5); /* never queue behind a parked bike: creep round it */ }
    }
    if (target || fallen) {
      const T = target as Entry | null, o = T?.session.bike.st ?? { crash: 1, vx: 0 }, vo = o.crash ? 0 : o.vx, hold = yellow && vo > 12, room = o.crash || vo < 8 ? 2.4 : 1.75, faster = st.vx - vo > 0.4 || this.base > (T?.rider?.base ?? 0) - 0.03 || b.draft > 0.35 || o.crash;
      if (faster && !hold) {
        const k = t.at(t.curv, st.s + 60), bend = Math.abs(k) > 0.003 ? Math.sign(k) : 0; let best = 1e9, pick = 0;
        for (const s of [-1, 1]) { const w = tn + s * room; if (Math.abs(w + line) > hw || Math.abs(w + t.at(this.line.n, st.s + st.vx)) > hw) continue; let c = Math.abs(w - mine) - (s === bend ? 0.9 : 0) - (s === this.side && this.hold > 0 ? 2.5 : 0) + lean * 2; for (const e of E) { if (e === me || e === T) continue; const q = e.session.bike.st, d = loopDelta(q.s, st.s, L); if (d > -4 && d < tg + 8 && Math.abs(q.n - t.at(this.line.n, q.s) - w) < 1.7) c += 5; } if (c < best) { best = c; pick = s; } }
        if (pick && best < 5) { if (pick !== this.side || this.hold <= 0) { this.side = pick; this.hold = 1.8; } want = tn + pick * room; }
      }
    } else if (this.hold > 0) want = this.off;
    // Loose parts on the road: go round them.
    if (this.race.pieces.length && !push) { const p = this.race.litterAt(st.s); if (p) { const ds = loopDelta(p.s1, st.s, L), dn = p.n1 - t.at(this.line.n, p.s1) - want; if (ds > 0 && ds < 30 + st.vx && Math.abs(dn) < 1.1) want += (dn > 0 ? -1 : 1) * (1.1 - Math.abs(dn)); } }
    if (push) want = mine + clamp(push, -1.8, 1.8);
    // A pass is one flowing movement: the bike eases across, holds the new line and eases back. Speed and acceleration sideways are both
    // limited, quick on the straights and gentle when leaned over, where moving across would spend grip the corner needs.
    const goal = clamp(want, -hw - line, hw - line), top = (push ? 3.2 : 2.9) * (1 - 0.6 * lean), acc = (push ? 14 : 6.5) * (1 - 0.45 * lean), d = goal - this.off, vWant = clamp(Math.sign(d) * Math.min(Math.abs(d) * 2.2, Math.sqrt(2 * acc * 0.6 * Math.abs(d))), -top, top);
    this.offV = approach(this.offV, vWant, acc * dt); this.off = clamp(this.off + this.offV * dt, -hw - line, hw - line); this.lineOffset = this.off; this.cap = cap; const form = 1 + 0.011 * dm.sin(me.prog / 730 + this.phase) + duel * (0.004 + 0.012 * this.bold); this.pace = Math.min(0.985, this.base * form * (1 - 0.006 * Math.min(5, Math.abs(this.off))) * (crowd > 2 ? 0.99 : 1)) * (yellow ? 0.95 : 1) * (me.prog < 900 ? 0.95 : 1);
  }
}

export class Race {
  readonly track: Track; readonly opts: RaceOptions; readonly entries: Entry[] = []; readonly player: Entry; readonly line; steps = 0; readonly holdS: number; events: RaceEvent[] = []; order: Entry[] = []; poses: PoseTrack[] = []; contacts = 0;
  /** Everything that has broken off so far, including what marshals have since cleared. */ pieces: Piece[] = []; private luck: () => number; private ran = new Set<number>();
  /** Rain and wetness once a second, for the replay. */ sky: number[] = []; /** Rain falling, 0 to 1, and how wet it has made the road. */ rain = 0; wet = 0; incidents: Incident[] = []; private showers: [number, number][] = []; private slips: { id: number; prog: number; out: boolean; late: boolean }[] = []; private raining = false;
  /** Engine speed shown while the bikes stand on the grid with the clutch in. */
  revs: number[] = []; private lit = 0; private rng: () => number;
  constructor(track: Track, assists: Assists, opts: RaceOptions) {
    this.track = track; this.opts = opts; const n = clamp(Math.round(opts.rivals), 1, 9), rng = (this.rng = makeRng(opts.seed * 7919 + 17)), [hi, lo] = SKILLS[opts.skill], grid = clamp(opts.grid ?? Math.ceil((n + 1) * 0.7), 1, n + 1), slots: number[] = []; for (let k = 0; k <= n; k++) if (k !== grid - 1) slots.push(k);
    this.luck = makeRng(opts.seed * 15485863 + 5); this.holdS = 5 * LIGHT_S + 0.5 + rng() * 1.4;
    const add = (id: number, slot: number, a: Assists) => { const session = new Session(track, a, { kind: 'grid', slot }, 0); const e: Entry = { id, session, rider: null, prog: track.rel(session.bike.st.s), pos: slot + 1, grid: slot + 1, finish: null, best: null, trace: [], react: 0, safeUntil: 0, prevS: session.bike.st.s, nv: 0, prevN: session.bike.st.n, out: false, clearAt: Infinity, down: false, hit: null }; this.entries.push(e); this.poses.push(new PoseTrack()); this.revs.push(3000); return e; };
    this.player = add(0, grid - 1, assists); this.line = this.player.session.line; const names = slots.map((_, i) => i + 1); for (let i = names.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [names[i], names[j]] = [names[j], names[i]]; }
    // Quicker riders qualify nearer the front, with a little shuffling.
    slots.forEach((slot, i) => { const u = n > 1 ? i / (n - 1) : 0, pace = hi + (lo - hi) * clamp(u + (rng() - 0.5) * 0.35, 0, 1), e = add(names[i], slot, CLUB), r = new RaceRider(track, this, pace, (rng() - 0.5) * 0.9, opts.seed * 100 + slot + 1, gridSlot(slot).n); r.me = e; e.rider = r; e.session.autopilot = r; e.react = 0.14 + rng() * 0.26; }); this.entries.sort((a, b) => a.id - b.id); this.rank(); this.plan();
  }
  /** Weather, wear and rivals' mistakes come from their own random stream, so races without them are unchanged. */
  private plan() {
    const o = this.opts, q = makeRng(o.seed * 104729 + 41), dist = o.laps * this.track.length, est = dist / 40;
    if (o.weather === 'wet') { this.showers.push([-1, 1e9]); this.rain = this.wet = 0.8; this.raining = true; }
    if (o.weather === 'mixed') { const a = est * (0.1 + 0.3 * q()); this.showers.push([a, a + Math.max(70, est * (0.35 + 0.5 * q()))]); }
    if (o.wear) for (const e of this.entries) e.session.bike.tyreLife = Math.max(dist * 0.55, 1.3 * this.track.length);
    if (o.drama) { const n = Math.min(this.entries.length - 1, o.laps <= 1 ? 1 : o.laps <= 4 ? 2 : 3), pool = this.entries.filter((e) => e.rider).map((e) => e.id); for (let k = 0; k < n; k++) { const id = pool.splice(Math.floor(q() * pool.length), 1)[0]; this.slips.push({ id, prog: Math.max(700, dist * (k + 0.2 + 0.6 * q()) / n), out: q() < 0.55, late: false }); } if (o.wrecks && pool.length && q() < 0.75) this.slips.push({ id: pool[Math.floor(q() * pool.length)], prog: Math.max(500, dist * (0.12 + 0.5 * q())), out: false, late: true }); }
  }
  /** The incident a rider at `s` is being warned about, or null. */
  yellowAt(s: number) { for (const i of this.incidents) { const d = loopDelta(i.s, s, this.track.length); if (d < YELLOW[0] && d > -YELLOW[1]) return i; } return null; }
  private conditions() {
    if (this.showers.length && this.raceTime * 1 >= this.sky.length / 2) this.sky.push(this.rain, this.wet);
    const T = this.raceTime, on = this.showers.some(([a, b]) => T >= a && T < b); if (on !== this.raining) { this.raining = on; this.events.push({ type: 'rain', on }); }
    if (!this.showers.length) return; this.rain = approach(this.rain, on ? 0.9 : 0, DT / 14); this.wet = approach(this.wet, on ? 0.95 : 0, DT / (on ? 38 : 110)); for (const e of this.entries) e.session.bike.wet = this.wet;
  }
  /** A rider just ahead, whom `e` could run into. */
  private near(e: Entry) { const st = e.session.bike.st; return this.entries.find((o) => { const q = o.session.bike.st, ds = loopDelta(q.s, st.s, this.track.length); return o !== e && (o.rider || this.opts.wear) && !q.crash && ds > 3 && ds < 13 && Math.abs(q.n - st.n) < 2.4; }); }
  /** Lets a chosen rider overdo it in the next corner. What happens then is physics: some save it. */
  private mistakes() {
    for (const x of [...this.slips]) {
      let e = this.entries[x.id]; if (x.late && e.prog >= x.prog) e = this.entries.find((q) => q.rider && !q.session.bike.st.crash && q.session.bike.st.vx > 28 && q.session.bike.st.brakeF > 0.2 && this.near(q)) ?? e;
      const b = e.session.bike, st = b.st; if (e.prog < x.prog || st.crash || e.finish !== null || !e.rider) continue;
      if (x.late) { // Brakes too late behind somebody. Whether they touch, and who falls, is up to the physics. Outside Pro the player is never the one in the way.
        if (st.vx < 28 || st.brakeF < 0.2) continue; const o = this.near(e); if (!o) continue;
        e.rider.prey = o; e.rider.late = 1.5; this.slips.splice(this.slips.indexOf(x), 1); continue;
      }
      if (Math.abs(st.lean) < 0.7 || st.vx < 22 || Math.abs(loopDelta(st.s, this.player.session.bike.st.s, this.track.length)) < 12) continue; b.assists.abs = false; e.session.assists = { ...e.session.assists, abs: false, leanLimit: false }; e.rider.oops = 1.1; e.doomed = x.out; this.slips.splice(this.slips.indexOf(x), 1); }
  }
  get time() { return this.steps * DT; } get raceTime() { return Math.max(0, this.time - this.holdS); } get started() { return this.time >= this.holdS; }
  /** Red lamps lit now, 0 to 5. All go out together at the start. */
  get lights() { return this.started ? 0 : Math.min(5, Math.floor(this.time / LIGHT_S)); }
  get over() { return this.entries.every((e) => e.finish !== null || e.out); }

  step(input: BikeInput) {
    this.steps++; const t = this.time;
    if (t < this.holdS) { const l = this.lights; if (l !== this.lit) { this.lit = l; this.events.push({ type: 'light', n: l }); } this.revs.forEach((r, i) => { const thr = i ? (t > this.holdS - 1.6 ? 0.62 + 0.1 * dm.sin(t * (7 + i)) : 0.12 + 0.12 * dm.sin(t * 3 + i * 2)) : input.throttle; this.revs[i] = r + (3000 + thr * 9500 - r) * 0.035; }); return; }
    if (this.lit) { this.lit = 0; this.events.push({ type: 'go' }); /* the clutch comes out from the revs held on the grid */ this.entries.forEach((e, i) => { e.session.bike.st.rpm = this.revs[i]; }); }
    this.shelter(); this.conditions(); if (this.steps % 12 === 0 && this.slips.length) this.mistakes();
    for (const e of this.entries) {
      if (e.rider && this.raceTime < e.react) continue; const s = e.session; if (e.out && ((s.bike.st.restT > 0.5 && dm.hypot(s.bike.st.bvx, s.bike.st.bvz) < 0.2) || s.bike.st.crashT > 11)) continue; const crashed = s.bike.st.crash; s.step(e.rider || s.autopilot ? NO_INPUT : input);
      const b = s.bike.st, d = loopDelta(b.s, e.prevS, this.track.length); e.prevS = b.s; e.nv += ((b.n - e.prevN) / DT - e.nv) * 0.06; e.prevN = b.n; const p0 = e.prog; e.prog += d; if (crashed && !b.crash) { e.safeUntil = t + 2.5; if (e.rider) e.session.assists = { ...CLUB }; }
      if (!b.crash) { e.down = e.broke = false; if (!crashed) e.hit = null; }
      if (b.crash && !e.down) { e.down = true; if (this.opts.wear) s.bike.damage = Math.min(3, s.bike.damage + 1); this.incidents = this.incidents.filter((i) => i.id !== e.id); this.incidents.push({ id: e.id, s: b.s, until: t + 9 }); }
      // Parts break when something strikes: the wall at once, the road when the bike's side comes down.
      if (b.crash && !e.broke && (b.landed || CRASHES[b.crash] === 'barrier')) { e.broke = true; if (this.opts.wrecks) this.wreck(e); if (e.doomed && e.finish === null) { e.out = true; e.clearAt = t + 14; this.events.push({ type: 'out', id: e.id }); } }
      for (let k = Math.floor(p0 / TRACE_M) + 1; k <= Math.floor(e.prog / TRACE_M); k++) if (k >= 0 && e.trace[k] === undefined) e.trace[k] = this.raceTime;
      const goal = this.opts.laps * this.track.length; if (e.finish === null && e.prog >= goal) { e.finish = this.raceTime - (d > 0 ? ((e.prog - goal) / d) * DT : 0); s.finished = true; this.events.push({ type: 'finish', id: e.id }); if (e.rider) e.rider.relax(); }
    }
    for (const i of this.incidents) { const e = this.entries[i.id], b = e.session.bike.st; if (b.crash && !e.out) { i.s = b.s; i.until = Math.max(i.until, t + 4); } else if (e.out) { i.s = b.s; i.until = e.clearAt; } } if (this.incidents.length) this.incidents = this.incidents.filter((i) => i.until > t);
    if (this.pieces.length) this.litter(); this.contact(); if (this.steps % 12 === 0) this.rank(); if (this.steps % (HZ / POSE_HZ) === 0) this.entries.forEach((e, i) => this.poses[i].push({ ...e.session.bike.st, t: this.raceTime }));
  }
  /** The loose part a rider at `s` is about to reach, or null. */
  litterAt(s: number) { const T = this.raceTime; let best: Piece | null = null, at = YELLOW[0]; for (const p of this.pieces) if (T < p.until && p.kind !== 'shard' && Math.abs(p.n1) < this.track.hw + 0.5) { const d = loopDelta(p.s1, s, this.track.length); if (d < at && d > 0) { best = p; at = d; } } return best; }
  /** Breaks parts off a bike. A part can only be lost once. */
  private shed(e: Entry, kinds: PieceKind[], nx = 0, nz = 0, force = 0, at: { x: number; z: number } | null = null) {
    const st = e.session.bike.st, T = this.raceTime, gone = lost(this.pieces, e.id, T), fx = dm.sin(st.yaw), fz = dm.cos(st.yaw), q = this.luck, list = kinds.filter((k) => !PART[k] || !(gone & PART[k])); if (!list.length) return;
    const vx = st.crash ? st.vwx : fx * st.vx + fz * st.vy, vz = st.crash ? st.vwz : fz * st.vx - fx * st.vy; for (const k of list) { const along = k === 'tail' ? -0.6 : k === 'blade' ? 0.25 : k === 'shard' ? q() - 0.3 : 0.7, side = k === 'wingL' ? -0.3 : k === 'wingR' ? 0.3 : (q() - 0.5) * 0.4, keep = 0.86 + 0.14 * q(), kick = 0.25 + 0.16 * force, u = q() - 0.5, w = q() - 0.5, low = st.crash ? st.fallTo * 0.55 * dm.sin(Math.abs(st.lean)) : 0, loose = k === 'shard' && at; /* splinters start where the blow landed, other parts where they were bolted on */
      this.pieces.push(throwPiece(this.track, this.pieces.length, e.id, k, T, loose ? at.x + u * 0.25 : st.x + fx * along + fz * (side + low), loose ? at.z + w * 0.25 : st.z + fz * along - fx * (side + low), vx * keep - nx * kick * q() + u * 1.6, vz * keep - nz * kick * q() + w * 1.6, q(), st.landed ? 0.12 : 0.45, 0.3 + Math.min(2.6, 0.12 * force + 0.02 * dm.hypot(vx, vz)) * q())); }
    this.events.push({ type: 'parts', id: e.id, kinds: list, s: st.s });
  }
  /** A fall: what breaks depends on how it happened and how fast. A heavy enough blow ends the race. */
  private wreck(e: Entry) {
    const st = e.session.bike.st, v = e.session.bike.speed, q = this.luck, barrier = CRASHES[st.crash] === 'barrier', h = e.hit, blow = h ? h.into : barrier ? v * 0.45 : v * 0.12, k: PieceKind[] = []; if (h && h.by !== e.id) this.events.push({ type: 'taken', id: e.id, by: h.by });
    if (v > 16) k.push(st.lean < 0 ? 'wingL' : 'wingR'); if (v > 28) k.push('blade'); if (barrier || blow > 6) k.push('wingL', 'wingR', 'duct'); if (v > 38 && q() < 0.6) k.push('tail'); for (let i = Math.min(5, Math.round(blow * 0.3 + v * 0.03)); i > 0; i--) k.push('shard');
    // Only Pro riding puts the player out; elsewhere the player can always go on.
    const end = blow + 4 * q() > (e.rider ? 7.5 : 12.5) && (e.rider || this.opts.wear); if (end && e.finish === null) { e.doomed = true; if (blow > 9 || v > 45) k.push('wheel'); }
    this.shed(e, [...new Set(k.filter((x) => x !== 'shard')), ...k.filter((x) => x === 'shard')], 0, 0, blow);
  }
  /** Running over a loose part gives the bike a kick. */
  private litter() {
    const T = this.raceTime; for (const p of this.pieces) { if (T > p.until || T < p.t0 + 0.6 || p.kind === 'shard') continue; const { d } = pieceAt(p, T), x = p.x + p.dx * d, z = p.z + p.dz * d; for (const e of this.entries) { const b = e.session.bike, st = b.st, dx = st.x - x, dz = st.z - z; if (dx * dx + dz * dz > 0.3 || st.crash || st.vx < 8 || this.ran.has(p.id * 16 + e.id)) continue; this.ran.add(p.id * 16 + e.id); const k = (p.seed < 0.5 ? -1 : 1) * (p.kind === 'wheel' ? 1.1 : 0.35); b.shove(0, 0, dm.cos(st.yaw) * k, -dm.sin(st.yaw) * k); this.events.push({ type: 'debris', id: e.id, piece: p.id }); } }
  }
  /** Classified by finishing time, then by distance covered. */
  private rank() {
    const o = [...this.entries].sort((a, b) => (a.finish !== null && b.finish !== null ? a.finish - b.finish : a.finish !== null ? -1 : b.finish !== null ? 1 : a.out !== b.out ? (a.out ? 1 : -1) : b.prog - a.prog)); o.forEach((e, i) => { if (e.pos > i + 1 && this.started && this.order.length) { const over = o[i + 1]; if (over) { this.events.push({ type: 'pass', id: e.id, over: over.id }); if (!e.rider && !over.out && !over.session.bike.st.crash && over.session.bike.st.vx > 12 && e.finish === null && this.raceTime > 9 && this.yellowAt(e.session.bike.st.s)) this.events.push({ type: 'yellowpass', id: e.id, over: over.id }); } } }); o.forEach((e, i) => { e.pos = i + 1; }); this.order = o;
  }
  /** Seconds that `e` trails `lead`, measured where both have been. */
  gap(e: Entry, lead: Entry) { if (e.finish !== null && lead.finish !== null) return e.finish - lead.finish; const k = Math.floor(Math.min(e.prog, this.opts.laps * this.track.length) / TRACE_M), a = lead.trace[k], b = e.trace[k]; return a === undefined || b === undefined ? 0 : (e.finish ?? b) - a; }
  private shelter() {
    if (this.steps % 4) return; for (const e of this.entries) { const st = e.session.bike.st; let best = 0; if (st.vx > 25) for (const o of this.entries) { if (o === e) continue; const q = o.session.bike.st, ds = loopDelta(q.s, st.s, this.track.length); if (ds < 1.5 || ds > 26 || q.crash) continue; best = Math.max(best, clamp(1 - (ds - 3) / 23, 0, 1) * clamp(1.6 - Math.abs(q.n - st.n), 0, 1)); } e.session.bike.draft = best; }
  }
  /** Bike-to-bike contact: an inelastic push along the line between the nearest points. Hard hits put bikes down. */
  private contact() {
    const E = this.entries, t = this.time;
    for (let i = 0; i < E.length; i++) for (let j = i + 1; j < E.length; j++) {
      const a = E[i].session.bike, b = E[j].session.bike, p = a.st, q = b.st, dx = q.x - p.x, dz = q.z - p.z; if (dx * dx + dz * dz > 9 || t < E[i].safeUntil || t < E[j].safeUntil || t > E[i].clearAt || t > E[j].clearAt) continue;
      const A0 = outline(p), B0 = outline(q), hitAt = touching(A0, B0); if (!hitAt) continue; const { nx, nz, gap } = hitAt, ax = A0.fx, az = A0.fz, bx = B0.fx, bz = B0.fz;
      const vel = (s: typeof p, x: number, z: number) => (s.crash ? [s.vwx, s.vwz] : [x * s.vx + z * s.vy, z * s.vx - x * s.vy]), va = vel(p, ax, az), vb = vel(q, bx, bz), into = (va[0] - vb[0]) * nx + (va[1] - vb[1]) * nz, sep = Math.min(0.02, -gap / 2) + 0.001, imp = into > 0 ? into * 0.56 : 0;
      a.shove(-nx * sep, -nz * sep, -nx * imp, -nz * imp); b.shove(nx * sep, nz * sep, nx * imp, nz * imp);
      if (into > 0.6) { this.contacts++; const W = !!this.opts.wrecks, slid = !!p.crash !== !!q.crash, hard = into > (W ? (slid ? 3 : 3.8) : 5.5); this.events.push({ type: 'contact', a: E[i].id, b: E[j].id, hard, speed: into }); if (hard) { // the rider who runs into the other comes off worse
        const aBehind = nx * ax + nz * az > 0.6, bBehind = -(nx * bx + nz * bz) > 0.6; const tip = Math.min(3.6, 0.5 + 0.28 * into), sa = -Math.sign(nx * az - nz * ax) || 1, sb = Math.sign(nx * bz - nz * bx) || 1; if (!p.crash && (aBehind || !bBehind || (W && into > 6.5) || (W && !slid && this.luck() < 0.45))) a.fall('lowside', sa, tip); if (!q.crash && (bBehind || into > (W ? 6.5 : 8) || (W && !slid && this.luck() < 0.45))) b.fall('lowside', sb, tip);
        // Blame: whoever was already down, or ran into the back of the other.
        if (W) { const A = E[i], B = E[j], blame = p.crash && A.down ? A.id : q.crash && B.down ? B.id : aBehind ? A.id : bBehind ? B.id : va[0] * nx + va[1] * nz > -(vb[0] * nx + vb[1] * nz) ? A.id : B.id; if (p.crash && !A.down) A.hit = { by: blame, into, nx, nz }; if (q.crash && !B.down) B.hit = { by: blame, into, nx: -nx, nz: -nz }; } }
        // A knock without a fall can still snap a wing or a tail fin.
        if (W && into > 2.3) for (const [e, s, cx, cz, o] of [[E[i], p, ax, az, 1], [E[j], q, bx, bz, -1]] as const) if (!s.crash && this.luck() < 0.7) { const f = (nx * cx + nz * cz) * o, r = (nx * cz - nz * cx) * o; this.shed(e, f > 0.75 ? ['wingR', 'shard'] : f < -0.75 ? ['tail', 'shard'] : r > 0 ? ['wingR'] : ['wingL'], nx * o, nz * o, into, hitAt); } }
    }
    this.bodies();
  }
  /** Riders on the road: bikes, their own or others', push them along, and a moving bike that strikes one is knocked off line or down. */
  private bodies() {
    const E = this.entries, t = this.time, W = !!this.opts.wrecks; for (const e of E) {
      const b = e.session.bike.st; if (!b.crash || !b.off || t > e.clearAt) continue;
      for (const o of E) {
        if (t > o.clearAt || (o === e ? b.off < 0.35 : t < o.safeUntil)) continue; const bike = o.session.bike, st = bike.st; const dx = b.bx - st.x, dz = b.bz - st.z; if (dx * dx + dz * dz > 4) { if (o.id > e.id && st.off) this.pair(b, st); continue; }
        const q = outline(st), u = clamp((b.bx - q.x) * q.fx + (b.bz - q.z) * q.fz, -HALF, HALF); let nx = b.bx - q.x - q.fx * u, nz = b.bz - q.z - q.fz * u; const d = dm.hypot(nx, nz), gap = d - girth(u) - BODY_R; if (gap < 0) {
          if (d < 1e-6) { nx = q.fz; nz = -q.fx; } else { nx /= d; nz /= d; } const push = Math.min(0.012, -gap); b.bx += nx * push; b.bz += nz * push; const vx = st.crash ? st.vwx : q.fx * st.vx + q.fz * st.vy, vz = st.crash ? st.vwz : q.fz * st.vx - q.fx * st.vy, into = (vx - b.bvx) * nx + (vz - b.bvz) * nz;
          if (into > 0) { const j = Math.min(5, into * (1 - BODY_M)); b.bvx += nx * j; b.bvz += nz * j; const back = Math.min(3, into * BODY_M); bike.shove(0, 0, -nx * back, -nz * back); if (o !== e && !st.crash && into > 1.5) { this.contacts++; const hard = into > 5; this.events.push({ type: 'contact', a: o.id, b: e.id, hard, speed: into }); if (hard && W) { bike.fall('lowside', -Math.sign(nx * q.fz - nz * q.fx) || 1, 1.2); o.hit = { by: e.id, into: into * BODY_M, nx: -nx, nz: -nz }; } } }
        } if (o.id > e.id && st.off) this.pair(b, st);
      }
    }
  }
  /** Two riders on the road do not end up in the same place. */
  private pair(a: BikeState, b: BikeState) { let nx = b.bx - a.bx, nz = b.bz - a.bz; const d = dm.hypot(nx, nz); if (d > 2 * BODY_R + 0.1 || d < 1e-6) return; nx /= d; nz /= d; const push = Math.min(0.01, (2 * BODY_R + 0.1 - d) / 2), into = (a.bvx - b.bvx) * nx + (a.bvz - b.bvz) * nz; a.bx -= nx * push; a.bz -= nz * push; b.bx += nx * push; b.bz += nz * push; if (into > 0) { const j = into * 0.5; a.bvx -= nx * j; a.bvz -= nz * j; b.bvx += nx * j; b.bvz += nz * j; } }
  /** The player asks for their bike back on the road; nobody can hit it for a moment. */
  recoverPlayer() { if (!this.started || this.player.out) return; this.player.session.recover(); this.player.safeUntil = this.time + 2.5; }
  takeEvents() { const e = this.events; this.events = []; return e; }
  exportRun(note?: string): RunFile { return { ...this.player.session.exportRun(note), race: { ...this.opts } }; }
  /** Repeats a recorded race. The rivals recompute themselves and come out the same, bit for bit. */
  *playback(run: RunFile): Generator<void> { const resets = new Set(run.resets), s = this.player.session; for (const i of playInputs(run.inputs)) { do { if (this.started && resets.has(s.steps)) { resets.delete(s.steps); this.recoverPlayer(); } const n = s.steps; this.step(i); yield; if (s.steps !== n) break; } while (true); } }
}

/** Where two outlines overlap most: the direction from the first to the second, how far apart they are (negative when they overlap) and the place. */
function touching(a: Outline, b: Outline) {
  let gap = 0, nx = 0, nz = 0, x = 0, z = 0, hit = false;
  const test = (p: Outline, u: number, q: Outline, flip: number) => { const px = p.x + p.fx * u, pz = p.z + p.fz * u, w = clamp((px - q.x) * q.fx + (pz - q.z) * q.fz, -HALF, HALF), dx = q.x + q.fx * w - px, dz = q.z + q.fz * w - pz, d = dm.hypot(dx, dz), g = d - girth(u) - girth(w); if (g >= gap) return; hit = true; gap = g; if (d < 1e-6) { nx = p.fz * flip; nz = -p.fx * flip; } else { nx = (dx / d) * flip; nz = (dz / d) * flip; } x = px + dx / 2; z = pz + dz / 2; };
  for (const u of NODES) { test(a, u, b, 1); test(b, u, a, -1); } return hit ? { gap, nx, nz, x, z } : null;
}
