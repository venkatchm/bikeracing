/**
 * Motorcycle dynamics, no rendering and no wall clock. See docs/PHYSICS.md for derivation and approximations.
 * Conventions: x right, y up, z forward at yaw 0. Positive yaw, lean, steer, lateral offset = right.
 */
import * as dm from './dmath.ts';
import { G, approach, clamp, damp, lerp, smoothstep, wrapAngle } from './math.ts';
import { Track, PIT, type Projection, type Surface } from './track.ts';

export const HZ = 240, DT = 1 / HZ;
/** With automatic gears, seconds for which the rider's own shift overrules the gearbox. */
export const MANUAL_HOLD = 5;

export interface BikeInput { steer: number; throttle: number; brakeF: number; brakeR: number; up: boolean; down: boolean }
export const NO_INPUT: BikeInput = { steer: 0, throttle: 0, brakeF: 0, brakeR: 0, up: false, down: false };

export interface BikeAssists {
  /** Traction control and wheelie control, 0 off to 3 strong. */
  tc: number;
  /** Anti-lock, lean-sensitive, with rear-lift mitigation. */
  abs: boolean;
  autoShift: boolean;
  /** Caps the commanded lean below the estimated grip limit. */
  leanLimit: boolean;
}

export const P = {
  m: 245, h: 0.62, a: 0.73, b: 0.72, Ix: 24, Iy: 40, Iz: 34,
  rf: 0.3, rr: 0.325, If: 0.5, Ir: 0.75, Ie: 0.018,
  kf: 26000, cf: 1900, kr: 31000, cr: 2300, travelF: 0.13, travelR: 0.13, stop: 160000,
  alphaPk: 0.1, kappaPk: 0.09, camber: 0.04,
  cdaTuck: 0.31, cdaUp: 0.43, downforce: 0.09, rho: 1.2,
  brakeF: 1250, brakeR: 300,
  ratios: [15.4, 12.0, 9.85, 8.35, 7.3, 6.5], redline: 17800, limiter: 18100, idle: 3000,
};
/** Lever travel that asks for a given deceleration from the front brake alone. */
export const leverFor = (decel: number) => clamp(-0.5 + Math.sqrt(0.25 + (2 * Math.max(0, decel) * P.m * P.rf) / P.brakeF), 0, 1);
const TORQUE: [number, number][] = [[0, 40], [3000, 55], [6000, 82], [8500, 98], [11000, 113], [13500, 119], [15500, 114], [17000, 105], [18000, 94], [19000, 40]];
export function engineTorque(rpm: number) {
  for (let i = 1; i < TORQUE.length; i++) if (rpm <= TORQUE[i][0]) { const [r0, t0] = TORQUE[i - 1], [r1, t1] = TORQUE[i]; return lerp(t0, t1, (rpm - r0) / (r1 - r0)); }
  return 0;
}
const MU: Record<Surface, number> = { asphalt: 1.56, kerb: 1.4, runoff: 1.35, grass: 0.55, gravel: 0.6 };
/** What is left of that grip on a soaked surface. Paint and kerbs go slippery first. */
const WET: Record<Surface, number> = { asphalt: 0.78, kerb: 0.62, runoff: 0.68, grass: 0.8, gravel: 0.95 };
/** Grip lost to tyre wear, 0 new to 1 finished: gentle at first, then it falls away. */
export const wearLoss = (w: number) => 0.05 * w + 0.12 * w * w * w;
/** Rolling drag as a fraction of load; gravel's depth is what actually stops the bike. */
const ROLL: Record<Surface, number> = { asphalt: 0.014, kerb: 0.016, runoff: 0.016, grass: 0.07, gravel: 0.42 };

/** Normalised combined-slip curve: linear start, peak 1 at s=1, falling to a sliding plateau. */
const slipCurve = (s: number) => { const v = (2 * s) / (1 + s * s); return s <= 1 ? v : 0.72 + 0.28 * v; };
const invSlip = (y: number) => { const a = Math.min(Math.abs(y), 1); return a < 1e-6 ? 0 : (Math.sign(y) * (1 - Math.sqrt(1 - a * a))) / a; };
const tempGrip = (t: number) => (t < 85 ? 1 - 0.13 * dm.pow(clamp((85 - t) / 45, 0, 1.3), 1.4) : t > 118 ? 1 - 0.004 * (t - 118) : 1);

/** Nose-down angle held on the brakes at full lever, radians, beyond the dive of the fork. */
const STOPPIE = 0.13;
export type CrashKind = 'none' | 'lowside' | 'highside' | 'overbars' | 'loopout' | 'barrier';
export const CRASHES: CrashKind[] = ['none', 'lowside', 'highside', 'overbars', 'loopout', 'barrier'];

/** How far the ride-height device lowers the centre of mass when it is fully down, metres. */
export const SQUAT = 0.035;
/** Ride-height device: down on the grid and again on the way out of a corner, up at speed or on the first touch of the brake. Returns the wanted state, 0 or 1. */
export function squatFor(st: { vx: number; lean: number; throttle: number; brakeF: number; crash: number }, was: number) {
  if (st.crash) return 0; if (st.vx < 0.6) return 1; if (st.vx > 52 || (st.vx > 15 && st.brakeF > 0.05)) return 0;
  return st.vx > 14 && st.throttle > 0.55 && Math.abs(st.lean) < 0.75 ? 1 : was;
}
/** Topple rate of a bike and rider about the tyres, 1/s2; the lean at which bars and pegs are on the ground; and lying flat. */
const TOPPLE = 12.9, SIDE_DOWN = 1.1, FLAT = 1.42;
export function initialState() {
  return {
    t: 0, x: 0, z: 0, yaw: 0, vx: 0, vy: 0, r: 0, lean: 0, leanRate: 0, leanCmd: 0,
    Y: 0, Yv: 0, pitch: 0, pitchRate: 0, compF: 0, compR: 0, steer: 0,
    wf: 0, wr: 0, gear: 1, shiftT: 0, shiftDir: 0, rpm: P.idle, throttle: 0, brakeF: 0, brakeR: 0, absK: 1, tcK: 1, wheelK: 1, leanK: 1, limS: 0.8,
    Ff: 0, Fr: 0, Fxf: 0, Fxr: 0, Fyf: 0, Fyr: 0, ax: 0, ay: 0, axS: 0, fxS: 0, slipF: 0, slipR: 0, kappaR: 0, kappaF: 0, alphaR: 0, alphaF: 0, muF: 1.5, muR: 1.5,
    tempF: 62, tempR: 62, tuck: 0, slideMem: 0,
    crash: 0, crashT: 0, vwx: 0, vwz: 0, spin: 0, restT: 0, /** Which way a falling bike goes over, and whether its side has reached the ground. */ fallTo: 0, landed: 0,
    /** The rider's body after a fall: seconds since it left the bike (0 = still on it), time in the air, place and speed, throw upwards. */ off: 0, air: 0, bx: 0, bz: 0, bvx: 0, bvz: 0, bup: 0, bs: 0, bn: 0, bi: 0,
    s: 0, n: 0, i: 0, kerb: 0, /** Ride-height device: wanted position and how far down it is. */ sqW: 0, sq: 0, /** Gear lever: last position, a press waiting to be used, and how long a rider's own choice still overrules the automatic. */ levWas: 0, levReq: 0, levHold: 0,
  };
}
export type BikeState = ReturnType<typeof initialState>;

export class Bike {
  st = initialState();
  assists: BikeAssists = { tc: 2, abs: true, autoShift: true, leanLimit: true };
  surfF: Surface = 'asphalt'; surfR: Surface = 'asphalt';
  /** Speed limiter in m/s, 0 = off. */
  limiter = 0;
  /** Shelter from a bike just ahead, 0 to 1. Set by the race; always 0 when riding alone. */
  draft = 0;
  /** Race conditions, all 0 unless a race sets them. How wet the road is, 0 to 1. */ wet = 0;
  /** Metres after which a normally ridden tyre is finished; 0 = tyres do not wear. */ tyreLife = 0;
  /** Tyre wear, 0 new to 1 finished. */ wearF = 0; wearR = 0;
  /** Falls that left the bike hurt: each takes a little engine power. */ damage = 0;
  /** How much of the dry racing line's speed the tyres still allow. Exactly 1 in the dry on fresh tyres. */
  get paceK() { return this.wet || this.wearF || this.wearR ? Math.sqrt((1 - (1 - WET.asphalt) * this.wet) * (1 - wearLoss(Math.max(this.wearF, this.wearR)))) * (1 - 0.02 * this.wet) : 1; }
  private proj: Projection = { s: 0, n: 0, i: 0, f: 0 }; private projB: Projection = { s: 0, n: 0, i: 0, f: 0 };
  readonly track: Track;
  constructor(track: Track) { this.track = track; this.place(0, 0, 0); }

  private get loose() { const g = (s: Surface) => s === 'grass' || s === 'gravel'; return g(this.surfF) || g(this.surfR); }
  get speed() { return this.st.crash ? dm.hypot(this.st.vwx, this.st.vwz) : this.st.vx; }

  place(s: number, n: number, speed: number, warm = false) {
    const st = Object.assign(this.st, initialState()), w = this.track.toWorld(s, n);
    if (warm) st.tempF = st.tempR = 92;
    st.x = w.x; st.z = w.z; st.yaw = w.heading; st.vx = speed;
    st.wf = speed / P.rf; st.wr = speed / P.rr;
    while (st.gear < 6 && st.wr * P.ratios[st.gear - 1] * 9.549 > 14500) st.gear++;
    this.track.project(st.x, st.z, null, this.proj); st.s = this.proj.s; st.n = this.proj.n; st.i = this.proj.i;
    const L = P.a + P.b, f = this.track.frame(s);
    st.compF = (P.m * G * P.b) / L / P.kf; st.compR = (P.m * G * P.a) / L / P.kr;
    st.pitch = f.grade; st.Y = P.h + this.track.baseHeight(s, n);
    st.Yv = f.grade * speed;
    st.Ff = (P.m * G * P.b) / L; st.Fr = (P.m * G * P.a) / L;
    st.rpm = Math.max(P.idle, st.wr * P.ratios[st.gear - 1] * 9.549);
  }

  /** Place on a path already in balance: heading along it, leaned for its curvature. */
  placeOnPath(s: number, n: number, speed: number, curvature: number, slope: number) {
    this.place(s, n, speed, true); const st = this.st;
    st.yaw += dm.atan(slope); st.lean = st.leanCmd = clamp(dm.atan((speed * speed * curvature) / G), -0.9, 0.9); st.r = speed * curvature; st.ay = speed * speed * curvature;
    st.Fyf = (P.m * st.ay * P.b) / (P.a + P.b); st.Fyr = P.m * st.ay - st.Fyf;
    const k = 1 / dm.cos(st.lean) - 1; st.compF *= 1 + k; st.compR *= 1 + k; st.Y -= (st.compF * k) / (1 + k);
  }

  /** Largest lean the rider will ask for at this speed; low speed is bounded by a 9 m turning radius. */
  maxLean() {
    const st = this.st, v = Math.max(st.vx, 0.1);
    let m = Math.min(1.09, dm.atan((v * v) / (9 * G)));
    if (this.assists.leanLimit) {
      const mu = Math.min(st.muF, st.muR), q = (st.fxS * P.h) / G;
      const load = clamp(Math.min(1 - q / P.b, 1 + q / P.a), 0.15, 1), use = clamp(st.fxS / (mu * G), -0.9, 0.9);
      m = Math.min(m, dm.atan(mu * (this.loose ? 0.68 : 0.9) * Math.min(load + 0.12, Math.sqrt(1 - use * use), 1)) * st.leanK);
    }
    return m;
  }

  step(inp: BikeInput) {
    const st = this.st, tr = this.track;
    st.t += DT;
    if (st.crash) { this.stepCrash(); return; }
    const v = Math.max(st.vx, 0), as = this.assists;
    // ---- road under each wheel
    const hd = tr.headingAt(st.s), rel = wrapAngle(st.yaw - hd), cr = dm.cos(rel), sr = dm.sin(rel);
    const sF = st.s + P.a * cr, nF = st.n + P.a * sr, sR = st.s - P.b * cr, nR = st.n - P.b * sr;
    this.surfF = tr.surfaceAt(sF, nF); this.surfR = tr.surfaceAt(sR, nR);
    const uF = tr.heightAt(sF, nF) + this.rough(this.surfF, sF), uR = tr.heightAt(sR, nR) + this.rough(this.surfR, sR);
    st.kerb = this.surfF === 'kerb' || this.surfR === 'kerb' ? 1 : 0;
    st.muF = MU[this.surfF] * tempGrip(st.tempF); st.muR = MU[this.surfR] * tempGrip(st.tempR);
    if (this.wet) { st.muF *= 1 - (1 - WET[this.surfF]) * this.wet; st.muR *= 1 - (1 - WET[this.surfR]) * this.wet; } if (this.tyreLife) { st.muF *= 1 - wearLoss(this.wearF); st.muR *= 1 - wearLoss(this.wearR); }
    const bank = tr.at(tr.bank, st.s) * cr, grade = ((uF - uR) / (P.a + P.b)) || 0, gradeS = tr.at(tr.elev, st.s + 2) - tr.at(tr.elev, st.s - 2);
    const slope = (gradeS / 4) * cr;

    // ---- suspension along the bike's own axis: heave and pitch, wheels may leave the ground
    const c = dm.cos(st.lean), sn = dm.sin(st.lean), gEff = Math.max(2, G * c + st.ay * sn);
    st.sqW = squatFor(st, st.sqW); st.sq = damp(st.sq, st.sqW, st.sqW ? 6 : 14, DT); const hc = P.h - SQUAT * st.sq; // lowered mass, so drive lifts the front less
    const L = P.a + P.b, cp = dm.cos(st.pitch), sp = dm.sin(st.pitch);
    const sagF = (P.m * G * P.b) / L / P.kf, sagR = (P.m * G * P.a) / L / P.kr;
    const cF = sagF - (st.Y - uF + P.a * sp - P.h * cp), cR = sagR - (st.Y - uR - P.b * sp - P.h * cp);
    const spring = (x: number, xv: number, k: number, d: number, tv: number) => (x <= 0 ? 0 : Math.max(0, k * x + d * xv + (x > tv ? P.stop * (x - tv) : 0)));
    const dF = clamp((cF - st.compF) / DT, -3, 3), dR = clamp((cR - st.compR) / DT, -3, 3);
    st.compF = cF; st.compR = cR;
    const SF = spring(cF, dF, P.kf, P.cf, P.travelF), SR = spring(cR, dR, P.kr, P.cr, P.travelR);
    const aero = 0.5 * P.rho * v * v, down = aero * P.downforce;
    st.Yv += ((SF + SR - down * c) / P.m - gEff) * DT; st.Y += st.Yv * DT;
    const prel = st.pitch - slope, cq = dm.cos(prel), sq = dm.sin(prel);
    const mPitch = SF * (P.a * cq + P.h * sq) - SR * (P.b * cq - P.h * sq) - down * c * 0.45
      + st.Fxr * (hc * cq + P.b * sq) + st.Fxf * (hc * cq - P.a * sq);
    st.pitchRate += (mPitch / P.Iy) * DT; st.pitch += st.pitchRate * DT;
    const toNormal = clamp(G / gEff, 0.35, 1.15);
    st.Ff = SF * toNormal; st.Fr = SR * toNormal;
    const NF = st.Ff, NR = st.Fr, vSafe = Math.max(v, 4);
    const latF = Math.min(0.995, Math.abs(st.Fyf) / Math.max(1, st.muF * NF)), latR = Math.min(0.995, Math.abs(st.Fyr) / Math.max(1, st.muR * NR));

    // Share of peak grip the present lean needs; each axle must keep that much load to hold its half of the turn.
    const corner = Math.min(1, dm.tan(Math.min(1.2, Math.max(Math.abs(st.lean), Math.abs(st.leanCmd)))) / Math.max(0.3, Math.min(st.muF, st.muR)));
    st.axS = damp(st.axS, st.ax, 12, DT); st.fxS = damp(st.fxS, (st.Fxf + st.Fxr) / P.m, 12, DT);
    // ---- brakes
    st.brakeF = approach(st.brakeF, inp.brakeF, DT / (as.abs ? 0.16 : 0.12)); st.brakeR = approach(st.brakeR, inp.brakeR, DT / 0.1);
    let bF = st.brakeF * (0.5 + 0.5 * st.brakeF) * P.brakeF, /* progressive master cylinder */ bR = st.brakeR * P.brakeR;
    if (as.abs) {
      // Pulled hard with the bike upright, the rear wheel is let up and balanced there, as racers do; it comes down again for the corner.
      const hard = smoothstep(0.62, 0.85, st.brakeF) * smoothstep(16, 30, v) * smoothstep(0.32, 0.12, corner) * smoothstep(0.35, 0.05, this.wet), nose = slope - st.pitch, goal = 0.035 + STOPPIE * hard, lift = nose > goal + 0.035 && NR < 60;
      st.absK = clamp(st.absK + (st.slipF > 0.8 || lift ? -14 : 5) * DT, 0.12, 1);
      const rearLiftF = ((P.m * gEff * P.a) / P.h) * lerp(Math.max(0.05, 0.9 - 1.02 * corner), clamp(1 - nose * (P.h / P.a + P.a / P.h) + 3 * (goal - nose) + 0.5 * st.pitchRate, 0.3, 1.25), hard) + aero * 0.1 + Math.min(0, st.Fxr);
      bF = Math.min(bF, P.rf * Math.min(Math.max(60, rearLiftF * (1 - 0.26 * this.wet)), st.muF * NF * 0.9 * Math.sqrt(1 - latF * latF))) * st.absK;
      bR = Math.min(bR, P.rr * st.muR * NR * 0.55 * Math.sqrt(1 - latR * latR));
    }

    // ---- gearbox and engine
    if (st.shiftT > 0) { st.shiftT -= DT; if (st.shiftT <= 0) { st.gear += st.shiftDir; st.shiftDir = 0; } }
    const ratio0 = P.ratios[st.gear - 1], wheelRpm = st.wr * ratio0 * 9.549;
    // One press is one gear, however long the key is held. A press during a shift waits for it to finish.
    const lever = (inp.up ? 1 : 0) - (inp.down ? 1 : 0); if (lever !== st.levWas) { st.levWas = lever; if (lever) { st.levReq = lever; st.levHold = MANUAL_HOLD; } } st.levHold = Math.max(0, st.levHold - DT);
    if (st.shiftT <= 0) {
      const roadRpm = (v / P.rr) * ratio0 * 9.549;
      let dir = st.levReq; st.levReq = 0;
      if (as.autoShift && !dir) {
        // After the rider shifts, the automatic only steps in to save the engine: at the limiter, or when it would bog down.
        const own = st.levHold > 0;
        if (wheelRpm > (own ? P.limiter - 60 : P.redline - 350) && roadRpm > 13500 && st.throttle > 0.2) dir = 1;
        else if (st.gear > 1) { const lower = roadRpm * (P.ratios[st.gear - 2] / ratio0); if ((!own || roadRpm < 6500) && lower < (inp.throttle > 0.6 ? 13200 : 14800) && Math.abs(st.lean) < 0.95) dir = -1; }
      }
      if (dir > 0 && st.gear < 6) { st.shiftDir = 1; st.shiftT = 0.045; }
      if (dir < 0 && st.gear > 1 && wheelRpm * (P.ratios[st.gear - 2] / ratio0) < P.limiter + 200) { st.shiftDir = -1; st.shiftT = 0.075; }
    }
    st.throttle = approach(st.throttle, inp.throttle, DT / 0.09);
    let thr = st.throttle;
    if (this.limiter > 0) thr = Math.min(thr, clamp((this.limiter - v) * 0.6 + 0.12, 0, 1));
    const ratio = ratio0, wRpm = st.wr * ratio * 9.549, clutchSlip = st.gear === 1 && wRpm < 7500;
    let Te: number, reflect = P.Ie * ratio * ratio;
    if (clutchSlip) {
      const launchRpm = lerp(P.idle, 9500, smoothstep(0, 0.6, thr));
      st.rpm = Math.max(damp(st.rpm, Math.max(launchRpm, wRpm), 14, DT), P.idle);
      Te = thr * engineTorque(9500) * 0.95; reflect = 0;
    } else {
      st.rpm = damp(st.rpm, Math.max(wRpm, P.idle), 60, DT);
      const cut = wRpm > P.limiter || st.shiftT > 0 && st.shiftDir > 0;
      // Slipper clutch and engine-brake control, closed throttle only: backs off with lean and with rear slide.
      const ebc = 0.85 * Math.max(0.05, Math.min(clamp((as.abs ? 1.5 : 1.6) - st.slipR, 0, 1), 1.15 - corner));
      const drag = 7 + (15 * wRpm) / P.redline;
      Te = cut ? -4 : thr * (engineTorque(wRpm) + drag) - drag * lerp(ebc, as.abs ? 0.8 : 1, smoothstep(0, 0.2, thr));
      if (st.shiftT > 0 && st.shiftDir < 0) Te = 0; // auto-blip
    }
    let Td = Te * ratio; if (this.damage && Td > 0) Td *= 1 - 0.05 * this.damage;
    if (as.tc > 0) {
      const share = [0, 1.0, 0.92, 0.8][as.tc], tgt = [0, 1.05, 0.88, 0.72][as.tc];
      st.tcK = clamp(st.tcK + (st.slipR > tgt ? -11 : 4) * DT, 0.05, 1);
      // Wheelie control: proportional on nose height and its rate, so the front settles instead of slapping down.
      const nose = st.pitch - slope - [0, 0.09, 0.05, 0.03][as.tc], wk = clamp(1 - nose * 9 - st.pitchRate * 0.9, 0, 1);
      if (NF < 0.12 * P.m * G) st.wheelK = damp(st.wheelK, wk, 30, DT); else st.wheelK = damp(st.wheelK, 1, 6, DT);
      // Judge by the lean the rider asks for, not only the lean they have: otherwise drive unloads the front, the lean limit
      // drops, less lean allows more drive, and the bike runs wide with the bars at full lock.
      const mu0 = Math.min(st.muF, st.muR), turn = as.leanLimit ? Math.max(corner, Math.min(1, dm.tan(Math.abs(inp.steer) * dm.atan(mu0 * 0.85)) / mu0)) : corner;
      // Lean-sensitive, like a race ECU: drive is held back until the front keeps enough load for its half of the turn.
      const antiLift = P.rr * (((P.m * gEff * P.b) / hc) * [0, 0.98, 0.9, 0.8][as.tc] * Math.max(0.05, Math.min(1, [0, 1.02, 0.95, 0.92][as.tc] + 0.12 * (1 - turn) - [0, 0.9, 1.0, 1.0][as.tc] * turn)) + aero * 0.2);
      if (Td > 0) Td = Math.min(Td, antiLift, P.rr * st.muR * NR * share * Math.sqrt(1 - latR * latR) + 15) * st.tcK * st.wheelK;
    } else st.tcK = 1;

    // ---- tyre slip and forces (friction-circle coupled)
    const lowV = v < 5;
    let kF = (st.wf * P.rf - v) / vSafe, kR = (st.wr * P.rr - v) / vSafe;
    const aF = lowV ? 0 : st.steer - dm.atan2(st.vy + P.a * st.r, v), aR = lowV ? 0 : -dm.atan2(st.vy - P.b * st.r, v);
    const syF = (aF + P.camber * st.lean) / P.alphaPk, syR = (aR + P.camber * st.lean) / P.alphaPk;
    const tyre = (sx: number, sy: number, cap: number) => { const m = dm.hypot(sx, sy); if (m < 1e-6) return [0, 0, m]; const f = (cap * slipCurve(m)) / m; return [f * sx, f * sy, m]; };
    const [FxF, FyF0, mF] = tyre(kF / P.kappaPk, syF, st.muF * NF), [FxR, FyR0, mR] = tyre(kR / P.kappaPk, syR, st.muR * NR);
    st.slipF = mF; st.slipR = mR; st.kappaF = kF; st.kappaR = kR; st.alphaF = aF; st.alphaR = aR;
    // Wheel spin, linearised-implicit because tyre stiffness is stiff at low speed.
    const jac = (mu: number, N: number, rad: number, m: number) => (rad * rad * mu * N * 2) / (P.kappaPk * vSafe * (1 + m * m));
    const spinStep = (w: number, T: number, Tb: number, Fx: number, I: number, J: number, rad: number) => {
      const free = w + (DT * (T - rad * Fx)) / (I + DT * J), db = (DT * Tb) / (I + DT * J);
      return Math.max(0, free > db ? free - db : 0);
    };
    // Lean aid also listens to the tyres: once either end slides it asks for less lean until grip returns.
    st.leanK = damp(st.leanK, clamp(1 - 0.55 * (Math.max(mF, mR) - 0.8), 0.6, 1), 8, DT);
    st.wf = spinStep(st.wf, 0, bF, FxF, P.If, jac(st.muF, NF, P.rf, mF), P.rf);
    st.wr = spinStep(st.wr, Td, bR, FxR, P.Ir + reflect, jac(st.muR, NR, P.rr, mR), P.rr);
    if (!Number.isFinite(st.wr)) throw new Error('wheel speed diverged');

    // ---- rider: converts lean command into front lateral force, i.e. countersteer
    const lim0 = this.maxLean(), maxL = st.limS = as.leanLimit ? damp(st.limS, lim0, lim0 < st.limS ? 5 : 2.5, DT) : lim0, /* steady under throttle taps */ rate = lerp(2.7, 1.55, clamp(v / 85, 0, 1)) * (lowV ? 1 : clamp(Math.min(NF, NR) / (0.25 * P.m * G), 0.12, 1));
    st.leanCmd = approach(st.leanCmd, clamp(inp.steer, -1, 1) * maxL, rate * DT);
    let FyF = FyF0, FyR = FyR0;
    if (lowV) {
      const prev = st.lean; st.lean = damp(st.lean, st.leanCmd, 9, DT); st.leanRate = (st.lean - prev) / DT;
      const k = v > 0.05 ? (dm.tan(st.lean) * G) / Math.max(v * v, 0.4) : 0;
      st.r = v * clamp(k, -1 / 6, 1 / 6); st.vy = damp(st.vy, 0, 20, DT); st.steer = damp(st.steer, clamp(inp.steer, -1, 1) * 0.28, 10, DT);
      FyF = (P.m * v * st.r * P.b) / L; FyR = (P.m * v * st.r * P.a) / L; st.ay = v * st.r;
    } else {
      const wn = lerp(9.5, 7, clamp(v / 80, 0, 1)), Ieff = (P.Ix + P.m * P.h * P.h) / (P.m * P.h);
      let leanAcc = clamp(wn * wn * (st.leanCmd - st.lean) - 2 * wn * st.leanRate, -16, 16);
      // Picking a bike up, or just stopping it falling in, takes more front grip than holding the lean. A rider therefore
      // never rolls in faster than the grip left over can stop. Without the aid the rider keeps far less in reserve.
      const sgn = Math.sign(st.lean) || 1, into = st.leanRate * sgn, mu = Math.min(st.muF, st.muR) * Math.sqrt(1 - Math.min(0.9, (st.fxS * st.fxS) / (st.muF * st.muR * G * G)));
      const edge = Math.max(0.1, dm.atan(mu * (as.leanLimit ? 0.97 : 1.03))), room = edge - Math.abs(st.lean);
      if (into > 0) {
        const al = Math.abs(st.lean), stop = Math.max(0.6, ((G * (mu * dm.cos(al) - dm.sin(al))) / Math.max(0.5, dm.cos(al)) / Ieff) * (as.leanLimit ? 0.5 : 0.85));
        const over = into * into / (2 * stop) - Math.max(0, room); if (over > 0) leanAcc = sgn * Math.min(leanAcc * sgn, -Math.min(16, over * 260));
      }
      // Rider weight shift, about 230 N m at most. With the front wheel light the bars do nothing, and the extra
      // term stands in for gyroscopic stiffness plus body balance near upright (approximation, see PHYSICS.md).
      const light = clamp(1 - Math.min(NF, NR) / (0.2 * P.m * G), 0, 1) * smoothstep(0.7, 0.35, Math.abs(st.lean)), save = as.leanLimit ? 5 * smoothstep(0.08, -0.06, room) : 0, // knee-down save, an aid
        bodyMax = 1.6 + 8 * light + save, body = clamp(leanAcc * lerp(0.25, 1, Math.max(light, save / 5)), -bodyMax, bodyMax);
      const gN = (NF + NR) / P.m, need = (gN * sn - Ieff * (leanAcc - body)) / Math.max(0.35, c);
      // The front may only push as hard as the rear can balance in yaw; a light rear wheel under braking limits turn-in.
      const rearHold = (st.muR * NR * P.b) / P.a + 0.05 * P.m * G;
      const aCap = (2 * rearHold) / P.m;
      // Once the rear is sliding the rider steers to the path the bike is actually on, and into the slide.
      const slide = smoothstep(0.55, 1, st.slipR), over = Math.sign(st.alphaR) * Math.max(0, Math.abs(st.alphaR) - 0.6 * P.alphaPk);
      const rWant = (lerp(clamp(need, -aCap, aCap), st.ay, slide) + G * bank) / v - clamp(5 * over, -1.2, 1.2);
      // With the rear nearly airborne, balance what it is actually producing instead of what we wish it did.
      const planted = smoothstep(0.1, 0.32, NR / (P.m * G));
      const want = lerp((P.b / P.a) * FyR, clamp((P.m * need * P.b) / L, -rearHold, rearHold), planted) + (P.Iz * 14 * (rWant - st.r)) / P.a;
      const capF = Math.max(1, st.muF * NF), y = clamp(want / capF, -1, 1);
      let slip = invSlip(y); if (Math.abs(want) > capF) slip = Math.sign(want) * Math.min(as.leanLimit ? 1 : 1.12, Math.abs(want) / capF); // a rider leans on the front up to its peak, not past it
      const dWant = slip * P.alphaPk - P.camber * st.lean + dm.atan2(st.vy + P.a * st.r, v);
      st.steer = approach(st.steer, clamp(dWant, -0.42, 0.42), 9 * DT);
      // ---- roll: inverted pendulum driven by actual tyre force, so lost grip means falling
      const FyT = FyF + FyR;
            const la = (gN * sn - (FyT / P.m) * c) / Ieff + body;
      st.leanRate += la * DT; st.lean += st.leanRate * DT;
    }

    // ---- planar motion
    const roll = (N: number, s: Surface) => ROLL[s] * N * Math.min(1, v / 1.5) * (s === 'gravel' ? 0.55 + 0.45 * Math.min(1, v / 25) : 1);
    const cda = lerp(P.cdaUp, P.cdaTuck, st.tuck) * (1 - 0.32 * this.draft);
    st.tuck = damp(st.tuck, inp.throttle > 0.7 && Math.abs(st.lean) < 0.3 && v > 30 ? 1 : 0, 3, DT);
    const res = roll(NF, this.surfF) + roll(NR, this.surfR) + aero * cda, cd = dm.cos(st.steer), sd = dm.sin(st.steer);
    const fx = FxR + FxF * cd - FyF * sd * (lowV ? 0 : 1) - res - P.m * G * slope;
    const axB = fx / P.m; st.ax = axB;
    st.Fxf = FxF; st.Fxr = FxR; st.Fyf = FyF; st.Fyr = FyR;
    if (!lowV) {
      const fy = FyF * cd + FxF * sd + FyR - down * sn; // winglet load acts along the leaned axis, i.e. outward
      st.ay = damp(st.ay, fy / P.m, 190, DT);
      const vy0 = st.vy;
      st.vy += (fy / P.m + G * bank - st.r * v) * DT; st.vx += (axB + st.r * vy0) * DT;
      st.r += ((P.a * FyF * cd - P.b * FyR) / P.Iz) * DT;
    } else st.vx += axB * DT;
    if (st.vx < 0.02 && axB <= 0) st.vx = 0;
    st.vx = Math.max(0, st.vx);
    st.yaw += st.r * DT;
    const fxw = dm.sin(st.yaw), fzw = dm.cos(st.yaw);
    st.x += (fxw * st.vx + fzw * st.vy) * DT; st.z += (fzw * st.vx - fxw * st.vy) * DT;

    // ---- tyre temperature: carcass flex plus sliding work, cooled by airflow
    const heat = (T: number, F: number, slip: number, k: number) => T + ((F * v * k * (0.35 + Math.min(slip, 2.5))) - (T - 32) * (0.016 + v * 0.00022)) * DT;
    st.tempF = heat(st.tempF, NF + Math.abs(FyF) + Math.abs(FxF), mF, 3.1e-5); st.tempR = heat(st.tempR, NR + Math.abs(FyR) + Math.abs(FxR), mR, 1.65e-5);

    if (this.tyreLife) { const w = (s: number) => ((v * DT) / this.tyreLife) * (0.2 + 1.6 * Math.min(s, 2.2) * Math.min(s, 2.2)) * (1 - 0.6 * this.wet); this.wearF = Math.min(1, this.wearF + w(mF)); this.wearR = Math.min(1, this.wearR + w(mR)); }
    if (this.wet) { const c = 0.012 * this.wet * DT; st.tempF -= (st.tempF - 55) * c; st.tempR -= (st.tempR - 55) * c; }

    this.locate();
    this.checkCrash(slope, mF, mR);
    if (!st.crash) this.collide();
  }

  private rough(s: Surface, d: number) {
    if (s === 'grass') return 0.007 * dm.sin(d * 1.7) + 0.0012 * dm.sin(d * 5.3);
    if (s === 'gravel') return 0.008 * dm.sin(d * 1.3) + 0.0015 * dm.sin(d * 4.9);
    return 0.0008 * dm.sin(d * 0.9) + 0.0002 * dm.sin(d * 4.7);
  }
  private locate() { const st = this.st; this.track.project(st.x, st.z, st.i, this.proj); st.s = this.proj.s; st.n = this.proj.n; st.i = this.proj.i; }

  private checkCrash(slope: number, mF: number, mR: number) {
    const st = this.st, pr = st.pitch - slope, up = -Math.sign(st.lean) * st.leanRate;
    st.slideMem = Math.max(0, st.slideMem - DT); if (mR > 2.2 && Math.abs(st.alphaR) > 0.16) st.slideMem = 0.35;
    if (Math.abs(st.lean) > 1.17) this.fall(st.slideMem > 0 && up > 3 ? 'highside' : 'lowside');
    else if (st.slideMem > 0 && up > 5.5 && st.vx > 12) this.fall('highside');
    else if (Math.abs(st.alphaR) > 0.95 && st.vx > 8) this.fall('lowside');
    else if (pr > 1.0) this.fall('loopout');
    else if (pr < -0.75) this.fall('overbars');
  }
  /** Starts a fall. `to` is the side the bike goes over to and `knock` how fast a blow tips it, rad/s. */
  fall(kind: CrashKind, to = 0, knock = 0) {
    const st = this.st, f = dm.sin(st.yaw), g = dm.cos(st.yaw);
    st.crash = CRASHES.indexOf(kind); st.crashT = 0; st.restT = 0;
    st.vwx = f * st.vx + g * st.vy; st.vwz = g * st.vx - f * st.vy;
    // A bike already well over carries on that way. A highside flips it to the other side.
    const own = Math.sign(st.lean || 1), rate = st.leanRate; st.fallTo = kind === 'highside' ? -own : Math.abs(st.lean) > 0.3 || !to ? own : to; st.leanRate = st.fallTo * Math.max(rate * st.fallTo, kind === 'highside' ? 5.8 : kind === 'barrier' ? 2.2 : 0.5, knock);
    st.landed = st.off = 0; st.spin = clamp(st.r, -2.5, 2.5);
    st.throttle = 0; st.wr *= 0.6;
  }
  /** Contact with another bike: shifts position, changes velocity along the world direction, and rocks the bike. */
  shove(dx: number, dz: number, dvx: number, dvz: number) {
    const st = this.st, f = dm.sin(st.yaw), g = dm.cos(st.yaw); st.x += dx; st.z += dz;
    if (st.crash) { st.vwx += dvx; st.vwz += dvz; return; }
    // The tyres hold a bike sideways far better than they hold it along the road, so only part of a side-on bump becomes sliding.
    const side = clamp((g * dvx - f * dvz) * 0.35, -1, 1); st.vx = Math.max(0, st.vx + f * dvx + g * dvz); st.vy += side; st.leanRate += clamp(side * 0.4, -0.4, 0.4);
  }
  private stepCrash() {
    const st = this.st, to = st.fallTo; st.crashT += DT;
    // Nothing holds the bike up any more: it topples like a hinged pole, slowly from upright and fast from a deep lean.
    let over = st.lean * to; const rate = st.leanRate * to + TOPPLE * dm.sin(over) * DT; over += rate * DT; st.leanRate = rate * to; if (over < 0.02 && rate < 0.5) { over = 0.02; st.leanRate = 0.5 * to; }
    if (over >= FLAT) { over = FLAT; st.leanRate = rate > 1.5 ? -rate * 0.16 * to : 0; } st.lean = over * to;
    const sp = dm.hypot(st.vwx, st.vwz); if (over > SIDE_DOWN && !st.landed) { st.landed = 1; st.spin = clamp(st.spin + to * Math.min(1.5, sp * 0.05), -3, 3); }
    // Still on its wheels it mostly rolls; on its side it grinds along.
    const sf = this.track.surfaceAt(st.s, st.n), slide = sf === 'gravel' ? 0.95 : sf === 'grass' ? 0.5 : 0.52, mu = lerp(sf === 'gravel' ? 0.6 : 0.2, slide, smoothstep(0.85, SIDE_DOWN, over)); 
    const k = sp > 1e-3 ? Math.max(0, sp - mu * G * DT) / sp : 0; st.vwx *= k; st.vwz *= k;
    st.x += st.vwx * DT; st.z += st.vwz * DT;
    st.spin *= 1 - Math.min(1, (0.6 + 6 / (sp + 1)) * DT); st.yaw += st.spin * DT;
    st.pitch = damp(st.pitch, 0, 5, DT); st.steer = damp(st.steer, to * 0.4 * smoothstep(0.6, 1.2, over), 4, DT);
    st.wf *= 1 - 0.8 * DT; st.wr *= 1 - 1.4 * DT; st.rpm = damp(st.rpm, 0, 2.5, DT);
    st.Ff = st.Fr = st.Fxf = st.Fxr = st.Fyf = st.Fyr = 0; st.compF = damp(st.compF, 0.01, 6, DT); st.compR = damp(st.compR, 0.01, 6, DT);
    st.vx = sp * k; st.vy = 0; st.r = 0; st.ax = -mu * G; st.ay = 0;
    if (!st.off) this.letGo(over); else this.stepBody();
    this.locate(); this.collide();
    if (sp < 0.4) st.restT += DT;
  }
  /** The rider stays with a falling bike until its side is down, unless the fall throws them off first. */
  private letGo(over: number) {
    const st = this.st, kind = CRASHES[st.crash], f = dm.sin(st.yaw), g = dm.cos(st.yaw), to = st.fallTo, sp = dm.hypot(st.vwx, st.vwz), hot = clamp(sp / 28, 0.3, 1);
    const vx = st.vwx, vz = st.vwz; if (kind === 'highside' ? over < -0.25 : kind === 'lowside' ? over < SIDE_DOWN : st.crashT < 0.04) return;
    const [up, side, keep] = kind === 'highside' ? [3.2 * hot, 3.4 * hot, 0.98] : kind === 'overbars' ? [2 * hot, 0.6, 1] : kind === 'barrier' ? [1.9 * hot, 0, 1] : kind === 'loopout' ? [0.5, 0, 0.88] : [0, 0.35, 0.985], out = 0.78 * dm.sin(over) * to;
    if (kind === 'overbars') { st.vwx *= 0.86; st.vwz *= 0.86; } /* the front wheel has stopped the bike under the rider */ st.off = DT; st.bup = up; st.air = up ? (up + Math.sqrt(up * up + 2 * G * 0.6)) / G : 0.06; st.bx = st.x + g * out - f * 0.2; st.bz = st.z - f * out - g * 0.2; st.bvx = vx * keep + g * side * to; st.bvz = vz * keep - f * side * to; st.bi = st.i; this.stepBody();
  }
  /** The body flies, then slides to rest. Walls stop it dead rather than bounce it. */
  private stepBody() {
    const st = this.st, tr = this.track, p = tr.project(st.bx, st.bz, st.bi, this.projB); st.off += DT; st.bs = p.s; st.bn = p.n; st.bi = p.i;
    const sf = tr.surfaceAt(p.s, p.n), sp = dm.hypot(st.bvx, st.bvz), mu = st.off < st.air ? 0 : sf === 'gravel' ? 1.05 : 0.62, k = sp > 1e-3 ? Math.max(0, sp - mu * G * DT) / sp : 0; st.bvx *= k; st.bvz *= k; st.bx += st.bvx * DT; st.bz += st.bvz * DT;
    const side = p.n < 0 ? -1 : 1, rel = tr.rel(p.s); let lim = tr.at(side < 0 ? tr.wallL : tr.wallR, p.s) - (tr.wallGive(p.s, side) ? 0.95 : 0.4); if (rel > PIT.wallA && rel < PIT.wallB && p.n > 0 && p.n < PIT.wallN) lim = Math.min(lim, PIT.wallN - PIT.wallHalf - 0.3);
    const over = Math.abs(p.n) - lim; if (over > -0.15) { /* rubbing along the wall */ const v = dm.hypot(st.bvx, st.bvz), k = v > 1e-3 ? Math.max(0, v - 34 * DT) / v : 0; st.bvx *= k; st.bvz *= k; } if (over <= 0) return; const h = tr.headingAt(p.s), nx = dm.cos(h) * side, nz = -dm.sin(h) * side, v = st.bvx * nx + st.bvz * nz, back = Math.min(over, 0.03); st.bx -= nx * back; st.bz -= nz * back; if (v > 0) { const q = st.air > st.off ? 1 : 0.985; st.bvx = (st.bvx - nx * v) * q; st.bvz = (st.bvz - nz * v) * q; }
  }
  private collide() {
    const st = this.st, tr = this.track, rel = tr.rel(st.s);
    let lo = -(tr.at(tr.wallL, st.s) - 0.5), hi = tr.at(tr.wallR, st.s) - 0.5, inPit = false;
    if (rel > PIT.wallA && rel < PIT.wallB) { if (st.n < PIT.wallN) hi = Math.min(hi, PIT.wallN - PIT.wallHalf - 0.4); else { lo = PIT.wallN + PIT.wallHalf + 0.4; inPit = true; } }
    const left = st.n < (lo + hi) / 2, give = inPit || (rel > PIT.entryA - 30 && rel < PIT.exitB + 20 && !left) ? 0 : tr.wallGive(st.s, left ? -1 : 1), deep = left ? lo - st.n : st.n - hi;
    if (deep + give <= 0) return;
    const lim = left ? lo + give : hi - give, h = tr.headingAt(st.s), nx = dm.cos(h), nz = -dm.sin(h);
    const fx = dm.sin(st.yaw), fz = dm.cos(st.yaw);
    let wx = st.crash ? st.vwx : fx * st.vx + fz * st.vy, wz = st.crash ? st.vwz : fz * st.vx - fx * st.vy;
    const vn = wx * nx + wz * nz, into = left ? -vn : vn, dn = lim - st.n;
    // Tyres and foam give way. A bike that hits them hard ploughs in, and the more of the wall it has to shove aside the harder it is slowed.
    if (give && !st.crash && into > 5) { this.fall('barrier'); return; }
    if (give && st.crash && deep < 0) { const v = dm.hypot(wx, wz), k = into > 0 ? Math.min(1, ((25 + 2 * into * into) * DT) / into) : 0, q = v > 1e-3 ? Math.max(0, v - (32 + 4 * v) * DT) / v : 0; /* dug in among the tyres, it is held back lengthways too */ st.vwx = (wx - nx * vn * k) * q; st.vwz = (wz - nz * vn * k) * q; if (into > 0) st.spin += (left ? 1 : -1) * into * 0.25 * DT; return; }
    const back = give && st.crash ? -deep * (left ? -1 : 1) : dn; st.x += nx * back; st.z += nz * back; st.n += back;
    if (into <= 0) return;
    const e = st.crash ? 1.25 : 1.05; wx -= nx * vn * e; wz -= nz * vn * e; wx *= 0.96; wz *= 0.96;
    if (st.crash) { st.vwx = wx; st.vwz = wz; return; }
    if (into > 5) { this.fall('barrier'); st.vwx = wx * 0.7; st.vwz = wz * 0.7; return; }
    const sp = dm.hypot(wx, wz), along = wx * dm.sin(h) + wz * dm.cos(h) >= 0 ? h : h + Math.PI;
    st.yaw = along + (left ? 0.04 : -0.04); st.vx = sp; st.vy = 0; st.r = 0; st.wf = sp / P.rf; st.wr = sp / P.rr;
  }
}
