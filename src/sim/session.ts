/** One time-trial session: bike + assists + timing + recording. Everything here runs identically with or without a screen. */
import { Bike, DT, HZ, type BikeInput, type BikeState, NO_INPUT, CRASHES, leverFor } from './bike.ts';
import * as dm from './dmath.ts';
import { G, approach, clamp, mod, smoothstep } from './math.ts';
import { buildRaceLine, type RaceLine } from './raceline.ts';
import { InputRecorder, playInputs, PoseTrack, POSE_HZ, quantise, type InputRun } from './recording.ts';
import { Rider } from './rider.ts';
import { Timing, type LapResult } from './timing.ts';
import { PIT, Track } from './track.ts';
import type { RaceOptions } from './race.ts';

export interface Assists { tc: number; abs: boolean; autoShift: boolean; leanLimit: boolean; autoBrake: boolean; steerHelp: number }
export const PRESETS: Record<'easy' | 'rookie' | 'club' | 'pro', Assists> = {
  easy: { tc: 3, abs: true, autoShift: true, leanLimit: true, autoBrake: true, steerHelp: 1 },
  rookie: { tc: 3, abs: true, autoShift: true, leanLimit: true, autoBrake: true, steerHelp: 0.55 },
  club: { tc: 2, abs: true, autoShift: true, leanLimit: true, autoBrake: false, steerHelp: 0.3 },
  pro: { tc: 1, abs: false, autoShift: false, leanLimit: false, autoBrake: false, steerHelp: 0 },
};
/** Metres behind the start line, and metres right of centre, of a grid slot. */
export const gridSlot = (k: number) => ({ back: 9.2 + k * 6, n: [-4, 0, 4][k % 3] });
export type Start = { kind: 'flying' } | { kind: 'grid'; slot: number } | { kind: 'at'; s: number; n: number; speed: number; warm: boolean } | { kind: 'line'; s: number; pace: number };
/** Everything needed to reproduce a run exactly. */
export interface RunFile { v: 1; note?: string; assists: Assists; start: Start; laps: number; inputs: InputRun[]; resets: number[]; /** Present for a race: the rivals are recomputed from this. */ race?: RaceOptions }
export type SessionEvent = { type: 'lap'; lap: LapResult } | { type: 'sector'; index: number; time: number } | { type: 'crash'; kind: string } | { type: 'recovered' } | { type: 'invalid'; reason: string } | { type: 'finished' };

const geometry = new WeakMap<Track, RaceLine>();
export const lineFor = (t: Track) => { let l = geometry.get(t); if (!l) geometry.set(t, (l = buildRaceLine(t))); return l; };
export const RECOVER_S = 1.0;
/** Easy class: metres a second the bike moves across the road while left or right is held. */
export const EASY_LANE = 4.2;
/** Easy stays this share of the racing line's distance from the middle, so there is room for error at the edges. */
const EASY_WIDTH = 0.82;

export class Session {
  readonly track: Track; readonly line: RaceLine; readonly bike: Bike; readonly timing: Timing; readonly helper: Rider;
  assists: Assists; start: Start; targetLaps: number;
  steps = 0; finished = false; autopilot: Rider | null = null;
  recorder = new InputRecorder(); poses = new PoseTrack(); lapPoses: PoseTrack | null = null;
  events: SessionEvent[] = []; resets: number[] = [];
  /** Last input that reached the bike, after assists. */
  applied: BikeInput = { ...NO_INPUT }; private lane = 0; private laneV = 0;

  constructor(track: Track, assists: Assists, start: Start = { kind: 'flying' }, laps = 3) {
    this.track = track; this.line = lineFor(track); this.bike = new Bike(track); this.timing = new Timing(track);
    this.helper = new Rider(track, this.line, { pace: 0.93 });
    this.assists = { ...assists }; this.start = start; this.targetLaps = laps; this.restart(start);
  }
  get time() { return this.steps * DT; }

  restart(start: Start = this.start) {
    this.start = start; this.laneV = 0; this.lane = start.kind === 'grid' && this.assists.steerHelp >= 1 ? gridSlot(start.slot).n - this.track.at(this.line.n, 0) : 0; this.steps = 0; this.finished = false; this.events = []; this.resets = []; this.recorder = new InputRecorder();
    const tr = this.track, b = this.bike;
    if (start.kind === 'grid') { const g = gridSlot(start.slot); b.place(tr.length - g.back, g.n, 0, true); }
    else if (start.kind === 'flying') b.place(tr.length - 470, -5.4, 42, true);
    else if (start.kind === 'line') {
      const l = this.line, i = Math.floor(mod(start.s, tr.length) / tr.ds), N = tr.count;
      b.placeOnPath(start.s, l.n[i], l.speed[i] * start.pace, l.curv[i], (l.n[(i + 3) % N] - l.n[mod(i - 3, N)]) / (6 * tr.ds));
    }
    else b.place(start.s, start.n, start.speed, start.warm);
    b.st.t = 0; Object.assign(this.timing, { laps: [], lap: 0 }); this.timing.relocate(b.st.s, 0); this.poses = new PoseTrack(); this.lapPoses = null;
  }
  /** Put a fallen or lost bike back on the road, rolling. Voids the current lap. */
  recover() { this.resets.push(this.steps); this.doRecover(); }
  private doRecover() {
    this.lane = this.laneV = 0; const b = this.bike, old = b.st, t = this.time, s = mod(old.s, this.track.length), temp = [old.tempF, old.tempR];
    const n = this.track.at(this.line.n, s); b.place(s, clamp(n, -4, 4), 14); b.st.t = t; b.st.tempF = Math.max(70, temp[0] - 8); b.st.tempR = Math.max(70, temp[1] - 8);
    this.timing.nudge(s, t, 'reset'); this.events.push({ type: 'recovered' });
  }

  step(player: BikeInput) {
    const b = this.bike, tr = this.track, tm = this.timing, a = this.assists;
    let inp = quantise(this.autopilot ? this.autopilot.control(b) : player);
    this.recorder.push(inp);
    b.assists.tc = a.tc; b.assists.abs = a.abs; b.assists.autoShift = a.autoShift || !!this.autopilot; b.assists.leanLimit = a.leanLimit;
    const pit = tr.inPitLane(b.st.s, b.st.n); b.limiter = pit ? PIT.limit : 0;
    if (!this.autopilot && !b.st.crash) inp = this.help(inp, pit);
    this.applied = inp;
    const wasCrashed = b.st.crash, wasValid = tm.reasons.length;
    b.step(inp); this.steps++;
    const st = b.st, t = this.time;
    if (st.crash && !wasCrashed) { tm.invalidate('crash'); this.events.push({ type: 'crash', kind: CRASHES[st.crash] }); }
    if (st.crash && (st.restT > RECOVER_S || st.crashT > 7)) this.doRecover();
    const prevSector = tm.lastSector, lap = tm.update(b.st.s, b.st.n, t, pit);
    if (tm.lastSector && tm.lastSector !== prevSector) this.events.push({ type: 'sector', ...tm.lastSector });
    if (tm.reasons.length > wasValid && !lap) this.events.push({ type: 'invalid', reason: tm.reasons[tm.reasons.length - 1] });
    if (this.steps % (HZ / POSE_HZ) === 0 || lap) this.poses.push({ ...b.st, t });
    if (lap) {
      this.lapPoses = this.poses; this.poses = new PoseTrack(); this.poses.push({ ...b.st, t });
      this.events.push({ type: 'lap', lap });
      if (this.targetLaps > 0 && tm.laps.length >= this.targetLaps && !this.finished) { this.finished = true; this.events.push({ type: 'finished' }); }
    }
  }
  /** How much of the road Easy riders may roam over: all of it on a straight, a little either side of the racing line in and just before a corner. */
  private bendAhead(s: number, v: number) { let k = 0; for (let d = 0; d <= 30 + v * 3; d += 8) k = Math.max(k, Math.abs(this.track.at(this.track.curv, s + d))); return 1 - 0.88 * smoothstep(0.0015, 0.006, k); }
  /** Rookie aids act on the player's inputs, never on the physics. */
  private help(inp: BikeInput, pit: boolean): BikeInput {
    const a = this.assists, b = this.bike, st = b.st, tr0 = this.track; if (pit || st.vx < 6 || Math.abs(st.n) > this.track.hw + 6) return inp;
    const out = { ...inp };
    // Easy: the bike leans itself through every corner. Left and right only choose where on the road to ride, like changing lanes.
    if (a.steerHelp >= 1) {
      // Moving across spends grip, so it is quick on the straights and gentle when leaned over, and it never reaches the edge of the road.
      const at = tr0.at(this.line.n, st.s + st.vx * this.helper.look) * EASY_WIDTH, lean = Math.min(1, Math.abs(st.lean) / 0.9), room = tr0.hw - 2, light = clamp(1 + (3 * Math.min(0, tr0.crestAt(st.s), tr0.crestAt(st.s + st.vx * 0.5)) * st.vx * st.vx) / G, 0.15, 1), side = light * clamp((st.vx - 6) / 14, 0.25, 1) * (1 - 0.72 * lean) * (st.brakeF > 0.1 ? 0.35 : 1), near = this.bendAhead(st.s, st.vx), lo = Math.min(0, -room - at) * near, hi = Math.max(0, room - at) * near;
      const want = inp.steer ? inp.steer * EASY_LANE * side : -this.lane * 0.25; const brake = Math.sqrt(2 * 3 * Math.max(0, want > 0 ? hi - this.lane : this.lane - lo)); this.laneV = approach(this.laneV, clamp(want, -brake, brake), (6.5 - 3.5 * lean) * DT); this.lane += this.laneV * DT; const past = this.lane > hi ? this.lane - hi : this.lane < lo ? this.lane - lo : 0; if (past) { this.laneV = 0; this.lane -= clamp(past, -2 * DT, 2 * DT); }
      this.helper.offMax = 12; this.helper.width = EASY_WIDTH; this.helper.lineOffset = this.lane; this.helper.pace = 0.88 * (1 - 0.012 * Math.min(6, Math.abs(this.lane))); 
      // Never lean much further than the road ahead needs: a panic flick, above all on the brakes downhill, is what throws a beginner off.
      const big = Math.max(0.05, b.maxLean()), k = tr0.at(this.line.curv, st.s + st.vx * this.helper.look), need = dm.atan((st.vx * st.vx * k) / G), slack = Math.abs(st.n) > tr0.hw ? 0.5 : st.brakeF > 0.15 ? 0.2 : 0.3; out.steer = clamp(this.helper.steer(b), clamp((need - slack) / big, -1, 1), clamp((need + slack) / big, -1, 1));
    }
    else if (a.steerHelp > 0) out.steer = clamp(inp.steer * (1 - a.steerHelp) + this.helper.steer(b) * a.steerHelp, -1, 1);
    if (a.autoBrake) {
      const need = this.helper.requiredDecel(b);
      if (need > 5.5) { out.brakeF = Math.max(out.brakeF, leverFor(need)); out.brakeR = Math.max(out.brakeR, out.brakeF * 0.3); out.throttle = 0; }
      else if (need > 1.5) out.throttle = Math.min(out.throttle, clamp((5.5 - need) / 8, 0, 1));
      const v = this.line.speed[st.i] * this.helper.pace * b.paceK; if (Math.abs(st.lean) > 0.25 && st.vx > v) out.throttle = Math.min(out.throttle, 0.18);
    }
    return out;
  }
  /** Feeds a recorded run back in, including manual resets. Returns false when the recording is exhausted. */
  *playback(run: RunFile): Generator<void> { const resets = new Set(run.resets); for (const i of playInputs(run.inputs)) { if (resets.has(this.steps)) this.recover(); this.step(i); yield; } }
  takeEvents() { const e = this.events; this.events = []; return e; }
  exportRun(note?: string): RunFile { return { v: 1, note, assists: { ...this.assists }, start: this.start, laps: this.targetLaps, inputs: this.recorder.runs.map((r) => [...r] as InputRun), resets: [...this.resets] }; }
}
/** FNV-1a over the state's float bits: two runs match only if every number matches. */
export function hashState(st: BikeState) {
  const f = new Float64Array(Object.values(st)), b = new Uint8Array(f.buffer); let h = 0x811c9dc5;
  for (let i = 0; i < b.length; i++) { h ^= b[i]; h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}
