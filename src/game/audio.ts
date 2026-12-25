/**
 * Sound from recordings: seven full-throttle engine loops and one closed-throttle loop, cross-faded by engine speed and
 * throttle, plus crowd recordings. Only wind, tyre slip and kerb rumble are made from filtered noise.
 */
import type { BikeState } from '../sim/bike.ts';
import { clamp, damp, lerp } from '../sim/math.ts';

const BANDS: [string, number][] = [['e25', 2500], ['e38', 3800], ['e59', 5900], ['e82', 8200], ['e107', 10700], ['e118', 11800], ['e133', 13300]];
const OFF: [string, number] = ['off', 7460];
/** The bike revs to 18,000; the recorded engine to 13,300. Pitch is compressed a little so the top band is not stretched thin. */
const heard = (rpm: number) => 2500 * Math.pow(Math.max(rpm, 2300) / 2500, 0.94);
const url = (n: string) => `${import.meta.env.BASE_URL}assets/sound/${n}.wav`;
interface Voice { src: AudioBufferSourceNode; g: GainNode; rpm: number }

/** One motorcycle's engine. */
class Engine {
  private on: Voice[] = []; private off: Voice; readonly out: GainNode; private lp: BiquadFilterNode; private pan: StereoPannerNode | null; private c: AudioContext; private load = 0; private rpm = 3000; private gear = 0; private blip = 0; private rev = 0; private cutT = 0;
  constructor(c: AudioContext, buf: Map<string, AudioBuffer>, dest: AudioNode, bands = BANDS) {
    this.c = c; this.out = c.createGain(); this.out.gain.value = 0; this.lp = c.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 9000; this.pan = c.createStereoPanner ? c.createStereoPanner() : null; this.lp.connect(this.out); if (this.pan) this.out.connect(this.pan).connect(dest); else this.out.connect(dest);
    const v = ([n, rpm]: [string, number]): Voice => { const src = c.createBufferSource(), g = c.createGain(), b = buf.get(n)!; src.buffer = b; src.loop = true; g.gain.value = 0; src.connect(g).connect(this.lp); src.start(0, Math.random() * b.duration); return { src, g, rpm }; }; for (const b of bands) this.on.push(v(b)); this.off = v(OFF);
  }
  set(rpm: number, throttle: number, gain: number, dt: number, o: { pan?: number; doppler?: number; muffle?: number; gear?: number; crash?: boolean; /** Held on the launch limiter. */ launch?: boolean } = {}) {
    const t = this.c.currentTime, k = 0.018; this.rpm = damp(this.rpm, rpm, 40, dt); this.load = damp(this.load, o.crash ? 0 : throttle, throttle > this.load ? 22 : 12, dt);
    // A quickshift cuts the ignition for a moment: a short dip, then the next gear catches.
    if (o.gear !== undefined && o.gear !== this.gear) { if (this.gear) { if (o.gear > this.gear) { this.blip = 0.085; this.ups++; } else this.rev = 0.13; } this.gear = o.gear; } this.blip = Math.max(0, this.blip - dt); this.rev = Math.max(0, this.rev - dt);
    // Going down a gear the box opens the throttle for an instant. On the launch limiter the ignition cuts in and out, about fifteen times a second.
    if (this.rev > 0) this.load = Math.max(this.load, 0.75); this.cutT = o.launch ? (this.cutT + dt) % 0.066 : 0; const cut = this.blip > 0 ? 0.3 : o.launch && this.cutT > 0.036 ? 0.22 : 1;
    const h = heard(this.rpm), d = o.doppler ?? 1, V = this.on; let i = 0; while (i < V.length - 2 && h > V[i + 1].rpm) i++; const u = clamp(Math.log(h / V[i].rpm) / Math.log(V[i + 1].rpm / V[i].rpm), 0, 1), full = Math.sqrt(0.12 + 0.88 * this.load);
    V.forEach((v, j) => { const w = j === i ? Math.cos((u * Math.PI) / 2) : j === i + 1 ? Math.sin((u * Math.PI) / 2) : 0; v.src.playbackRate.setTargetAtTime((h / v.rpm) * d, t, k); v.g.gain.setTargetAtTime(w * full * cut, t, k); });
    this.off.src.playbackRate.setTargetAtTime((h / this.off.rpm) * d, t, k); this.off.g.gain.setTargetAtTime(Math.sqrt(1 - this.load) * 0.8 * clamp((h - 3200) / 3000, 0, 1), t, k);
    this.lp.frequency.setTargetAtTime(lerp(3400, 13000, 0.65 * this.load + (0.35 * h) / 14000) * (o.muffle ?? 1), t, 0.03); this.out.gain.setTargetAtTime(gain * (0.62 + (0.38 * h) / 14000), t, 0.03); if (this.pan) this.pan.pan.setTargetAtTime(clamp(o.pan ?? 0, -1, 1), t, 0.05);
  }
  /** Upshifts since last asked; the exhaust cracks on each. */ private ups = 0; takeUps() { const n = this.ups; this.ups = 0; return n; }
  silence() { this.out.gain.setTargetAtTime(0, this.c.currentTime, 0.08); }
}
export interface OtherBike { st: BikeState; rpm?: number }
export interface Ear { x: number; z: number; yaw: number; vx: number; vz: number }
export class Sound {
  private ctx: AudioContext | null = null; private master!: GainNode; private bikes!: GainNode; private voiceG!: GainNode; private talk: AudioBufferSourceNode | null = null; private sayId = 0; private popAt = 0; private noiseB!: AudioBuffer; /** Seconds of speech left. */ private talkUntil = 0; private me: Engine | null = null; private others: Engine[] = []; private windG!: GainNode; private windF!: BiquadFilterNode; private tyreG!: GainNode; private rumbleG!: GainNode; private crowdG!: GainNode; private cheerG!: GainNode; private crowdP: StereoPannerNode | null = null; private vol = 0.7; private excite = 0; private last = 0; private buf = new Map<string, AudioBuffer>();
  get ready() { return !!this.me; }
  /** Must be called from a user gesture (Safari requirement). */
  start() {
    if (this.ctx) { void this.ctx.resume(); return; }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext; if (!AC) return; const c = (this.ctx = new AC());
    this.master = c.createGain(); this.master.gain.value = this.vol; const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = 0.004; const head = c.createGain(); head.gain.value = 0.84; this.master.connect(comp).connect(head).connect(c.destination);
    // Engines and crowd share one fader, which dips a little under the commentators.
    this.bikes = c.createGain(); this.bikes.connect(this.master); this.voiceG = c.createGain(); this.voiceG.gain.value = this.voiceV; this.voiceG.connect(this.master);
    const len = c.sampleRate * 2, nb = c.createBuffer(1, len, c.sampleRate), d = nb.getChannelData(0); let seed = 1; for (let i = 0; i < len; i++) { seed = (seed * 16807) % 2147483647; d[i] = (seed / 2147483647) * 2 - 1; }
    this.noiseB = nb; const noise = (type: BiquadFilterType, f: number, Q: number) => { const s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(); s.buffer = nb; s.loop = true; b.type = type; b.frequency.value = f; b.Q.value = Q; g.gain.value = 0; s.connect(b).connect(g).connect(this.bikes); s.start(); return [g, b] as const; };
    [this.windG, this.windF] = noise('bandpass', 500, 0.5); [this.tyreG] = noise('bandpass', 1150, 5); [this.rumbleG] = noise('lowpass', 95, 1); [this.scrapeG] = noise('bandpass', 3100, 1.6); [this.rainG] = noise('highpass', 3200, 0.4); [this.rainH] = noise('bandpass', 700, 0.5);
    void this.load(c).catch((e) => console.warn('engine sound did not load', e));
  }
  private async load(c: AudioContext) {
    await Promise.all([...BANDS.map((b) => b[0]), OFF[0], 'crowd', 'cheer'].map(async (n) => { const r = await fetch(url(n)); if (!r.ok) throw new Error(`${n}: ${r.status}`); const b = await r.arrayBuffer(); this.buf.set(n, await new Promise<AudioBuffer>((ok, no) => { void c.decodeAudioData(b, ok, no); })); }));
    const bed = (n: string) => { const s = c.createBufferSource(), g = c.createGain(); s.buffer = this.buf.get(n)!; s.loop = true; g.gain.value = 0; s.connect(g); s.start(0, Math.random() * s.buffer.duration); return g; }; this.crowdG = bed('crowd'); this.cheerG = bed('cheer'); this.crowdP = c.createStereoPanner ? c.createStereoPanner() : null; for (const g of [this.crowdG, this.cheerG]) { if (this.crowdP) g.connect(this.crowdP); else g.connect(this.bikes); } this.crowdP?.connect(this.bikes);
    const mid = BANDS.filter((_, i) => i % 2 === 0 || i > 4); for (let i = 0; i < (matchMedia('(pointer: coarse)').matches ? 3 : 6); i++) this.others.push(new Engine(c, this.buf, this.bikes, mid)); this.me = new Engine(c, this.buf, this.bikes);
  }
  volume(v: number) { this.vol = v; if (this.ctx) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05); }
  private voiceV = 1;
  voiceVolume(v: number) { this.voiceV = v; if (this.ctx) this.voiceG.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05); }
  /** Speaks one recorded line, cutting off whatever was being said. */
  async say(data: ArrayBuffer, _id: string) {
    const c = this.ctx; if (!c || c.state !== 'running') return; const n = ++this.sayId, b = await new Promise<AudioBuffer>((ok, no) => { void c.decodeAudioData(data, ok, no); }).catch(() => null); if (!b || n !== this.sayId) return; this.stopTalk(); const s = c.createBufferSource(); s.buffer = b; const g = c.createGain(); s.connect(g).connect(this.voiceG); s.start(); this.talk = s; this.talkG = g; this.talkUntil = c.currentTime + b.duration; s.onended = () => { if (this.talk === s) this.talk = null; };
  }
  private talkG: GainNode | null = null; private stopTalk() { const c = this.ctx; if (c && this.talk && this.talkG) { this.talkG.gain.setTargetAtTime(0, c.currentTime, 0.025); this.talk.stop(c.currentTime + 0.12); } this.talk = null; this.talkUntil = 0; }
  shutUp() { this.sayId++; this.stopTalk(); }
  /** Unburnt fuel lighting in the exhaust on a closed throttle. */
  private pop(k: number, pan: number) { const c = this.ctx!, t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noiseB; f.type = 'bandpass'; f.frequency.value = 260 + Math.random() * 500; f.Q.value = 0.9; g.gain.setValueAtTime(k, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.05 + Math.random() * 0.05); s.connect(f).connect(g); if (c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); g.connect(p).connect(this.bikes); } else g.connect(this.bikes); s.start(t, Math.random() * 1.5); s.stop(t + 0.12); }
  /** The crowd reacts: starts, passes, finishes. */
  cheer(k = 1) { this.excite = Math.max(this.excite, k); }
  /** Knee slider on the road, 0 to 1. */ scrape = 0; private scrapeG!: GainNode;
  /** A bike going into the tyre wall: a deep rubbery thump and the stacks clattering after it. */
  tyres(k: number) { this.thud(0.7 + 0.6 * k); for (let i = 0; i < 3 + 6 * k; i++) setTimeout(() => this.thud(0.12 + 0.25 * Math.random() * k), 90 + i * 85 + Math.random() * 70); }
  /** Three corks, and the spray after them. */
  corks() { const c = this.ctx; if (!c || c.state !== 'running') return; for (let i = 0; i < 3; i++) setTimeout(() => this.pop(0.9, [0, 0.4, -0.4][i]), 120 * i); const t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noiseB; s.loop = true; f.type = 'highpass'; f.frequency.value = 3800; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.1, t + 0.15); g.gain.setTargetAtTime(0, t + 4.5, 0.8); s.connect(f).connect(g).connect(this.master); s.start(t); s.stop(t + 8); }
  /** Bodywork touching bodywork. */
  thud(k: number) { const c = this.ctx; if (!c || c.state !== 'running') return; const t = c.currentTime, o = c.createOscillator(), g = c.createGain(); o.type = 'triangle'; o.frequency.setValueAtTime(170, t); o.frequency.exponentialRampToValueAtTime(55, t + 0.12); g.gain.setValueAtTime(0.5 * k, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.2); o.connect(g).connect(this.master); o.start(t); o.stop(t + 0.22); }
  /** Rain on the road and the helmet, 0 to 1. */ rain = 0; private rainG!: GainNode; private rainH!: GainNode;
  /** A short original tune for the podium, played on synthesised brass and drums. */
  fanfare() {
    const c = this.ctx; if (!c || c.state !== 'running') return; const out = c.createGain(), t0 = c.currentTime + 0.1, beat = 0.44; out.gain.value = 0.2; out.connect(this.master); this.tune = out;
    const note = (semi: number, at: number, len: number, k: number) => { const f = 261.63 * Math.pow(2, semi / 12), g = c.createGain(), lp = c.createBiquadFilter(), a = t0 + at * beat, e = a + len * beat; lp.type = 'lowpass'; lp.Q.value = 0.8; lp.frequency.setValueAtTime(f * 1.5, a); lp.frequency.linearRampToValueAtTime(f * 6, a + 0.07); lp.frequency.setTargetAtTime(f * 3, a + 0.1, 0.2); g.gain.setValueAtTime(0, a); g.gain.linearRampToValueAtTime(k, a + 0.035); g.gain.setTargetAtTime(k * 0.75, a + 0.06, 0.15); g.gain.setTargetAtTime(0, e - 0.05, 0.06); lp.connect(g).connect(out); for (const d of [-5, 4]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = d; o.connect(lp); o.start(a); o.stop(e + 0.4); } };
    const lead: [number, number, number][] = [[7, 0, 0.5], [7, 0.5, 0.5], [12, 1, 1.5], [16, 2.5, 0.5], [14, 3, 1], [12, 4, 1], [17, 5, 1.5], [16, 6.5, 0.5], [14, 7, 1], [7, 8, 0.5], [9, 8.5, 0.5], [12, 9, 1.5], [14, 10.5, 0.5], [16, 11, 1], [19, 12, 2], [17, 14, 0.5], [14, 14.5, 0.5], [12, 15, 3]], bass: [number[], number, number][] = [[[0, 4, 7], 1, 3], [[5, 9, 12], 5, 2], [[-5, -1, 2], 7, 2], [[-3, 0, 4], 9, 2], [[0, 4, 7], 11, 1], [[5, 9, 12], 12, 2], [[-5, -1, 2], 14, 1], [[0, 4, 7], 15, 3]];
    for (const [n, a, l] of lead) { note(n, a, l, 0.34); note(n - 5 + (n % 2), a, l, 0.1); } for (const [ch, a, l] of bass) { for (const n of ch) note(n - 12, a, l, 0.12); note(ch[0] - 24, a, l, 0.22); }
    for (const a of [1, 3, 5, 7, 9, 11, 12, 14, 14.5, 15]) { const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t = t0 + a * beat; s.buffer = this.noiseB; f.type = 'lowpass'; f.frequency.value = 240; g.gain.setValueAtTime(1.3, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.35); s.connect(f).connect(g).connect(out); s.start(t); s.stop(t + 0.4); }
  }
  private tune: GainNode | null = null; stopTune() { if (this.tune && this.ctx) { this.tune.gain.setTargetAtTime(0, this.ctx.currentTime, 0.1); this.tune = null; } }
  hush() { this.update(null, false, null, [], { near: 0, pan: 0 }); }
  /** `ear` hears `others`; `crowd.near` is 0 far from spectators, 1 beside a full stand. */
  update(st: BikeState | null, inHelmet: boolean, ear: Ear | null = null, others: OtherBike[] = [], crowd = { near: 0, pan: 0 }, rpm?: number, thr?: number) {
    const c = this.ctx; if (!c || c.state !== 'running') return; const t = c.currentTime, dt = clamp(t - this.last, 0.001, 0.1); this.last = t; const set = (p: AudioParam, v: number, k = 0.03) => p.setTargetAtTime(v, t, k);
    if (this.bikes) set(this.bikes.gain, t < this.talkUntil ? 1 - 0.42 * Math.min(1, this.voiceV) : 1, t < this.talkUntil ? 0.06 : 0.25); if (!st) { for (const g of [this.windG, this.tyreG, this.rumbleG, this.scrapeG, this.rainG, this.rainH]) if (g) set(g.gain, 0, 0.1); this.excite = damp(this.excite, 0, 0.32, dt); if (this.crowdG) { set(this.crowdG.gain, crowd.near * 0.5, 0.15); set(this.cheerG.gain, crowd.near * (0.12 + 0.75 * this.excite), 0.15); } this.me?.silence(); for (const o of this.others) o.silence(); return; }
    const muffle = inHelmet ? 0.5 : 1; let mine = 1, pan = 0, dop = 1;
    if (ear) { const h = this.hear(ear, st); mine = h.gain; pan = h.pan * 0.8; dop = h.dop; }
    this.me?.set(rpm ?? st.rpm, thr ?? st.throttle, (st.crash ? 0.2 : 1.25) * mine, dt, { muffle, gear: st.gear, crash: !!st.crash, pan, doppler: dop, launch: rpm !== undefined && (thr ?? 0) > 0.55 && rpm > 8000 });
    if (this.me?.takeUps() && !st.crash) this.pop(0.42 * mine * muffle, pan);
    if (!st.crash && rpm === undefined && st.throttle < 0.08 && st.rpm > 7500 && t > this.popAt) { this.popAt = t + 0.05 + Math.random() * 0.22; if (Math.random() < 0.5) this.pop((0.1 + 0.22 * Math.random()) * mine * muffle, pan); }
    if (this.others.length) { const e = ear ?? { x: st.x, z: st.z, yaw: st.yaw, vx: Math.sin(st.yaw) * st.vx, vz: Math.cos(st.yaw) * st.vx }, near = others.map((o) => ({ o, h: this.hear(e, o.st) })).filter((q) => q.h.d < 220).sort((a, b) => a.h.d - b.h.d); this.others.forEach((v, i) => { const q = near[i]; if (!q) { v.silence(); return; } v.set(q.o.rpm ?? q.o.st.rpm, q.o.st.throttle, q.o.st.crash ? 0 : 0.95 * q.h.gain, dt, { muffle: muffle * clamp(1.1 - q.h.d / 260, 0.25, 1), pan: q.h.pan, doppler: q.h.dop, gear: q.o.st.gear, launch: q.o.rpm !== undefined && q.o.rpm > 8000 }); }); }
    const v = Math.max(0, st.vx) / 95, w = ear ? 0 : 1; set(this.windG.gain, w * v * v * (inHelmet ? 0.62 : 0.3)); set(this.windF.frequency, 260 + 900 * v); set(this.tyreG.gain, clamp((st.slipR - 0.95) * 0.2, 0, 0.14) * (st.vx > 4 ? 1 : 0) * mine); set(this.rumbleG.gain, (st.kerb ? 0.8 : st.crash ? 0.5 * Math.min(1, st.vx / 20) : 0) * mine);
    set(this.scrapeG.gain, this.scrape * 0.2 * Math.min(1, st.vx / 30) * mine * (0.8 + 0.4 * Math.random()), 0.025);
    set(this.rainG.gain, this.rain * 0.055 * (0.6 + 0.7 * v), 0.2); set(this.rainH.gain, this.rain * (inHelmet ? 0.12 : 0.05), 0.2);
    this.excite = damp(this.excite, 0, 0.32, dt); if (this.crowdG) { const n = crowd.near * (inHelmet ? 0.6 : 1) * (1 - 0.35 * Math.min(1, v)); set(this.crowdG.gain, n * 0.5, 0.15); set(this.cheerG.gain, n * (0.12 + 0.75 * this.excite), 0.15); this.crowdP && set(this.crowdP.pan, clamp(crowd.pan, -0.8, 0.8), 0.15); }
  }
  /** Loudness, stereo position and Doppler shift of a bike as heard from `e`. */
  private hear(e: Ear, o: BikeState) { const dx = o.x - e.x, dz = o.z - e.z, d = Math.max(0.5, Math.hypot(dx, dz)), ux = dx / d, uz = dz / d, sp = o.crash ? 0 : o.vx, away = (Math.sin(o.yaw) * sp - e.vx) * ux + (Math.cos(o.yaw) * sp - e.vz) * uz; return { d, gain: 1 / (1 + Math.max(0, d - 2) / 11), pan: (ux * Math.cos(e.yaw) - uz * Math.sin(e.yaw)) * Math.min(1, d / 6), dop: clamp(340 / (340 + away), 0.7, 1.45) }; }
  /** For tests: what is sounding now. */
  debug() { return { ready: this.ready, state: this.ctx?.state ?? 'none', buffers: this.buf.size, rate: this.ctx?.sampleRate ?? 0, excite: this.excite, talking: !!this.talk, bikes: this.bikes?.gain.value ?? 0, crowd: this.crowdG?.gain.value ?? 0 }; }
}
