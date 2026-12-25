/** Keyboard, gamepad and touch, merged into one BikeInput. Digital keys are ramped so they can still be modulated. */
import type { BikeInput } from '../sim/bike.ts';
import { clamp } from '../sim/math.ts';
import { KeyShaper } from '../sim/keys.ts';
export type Action = 'pause' | 'camera' | 'reset' | 'restart' | 'dev';
export class Input {
  private keys = new Set<string>(); shaper = new KeyShaper(); private upQ = 0; private dnQ = 0; private padPrev: boolean[] = [];
  onAction: (a: Action) => void = () => {}; sens = 1; abs = true; touch = { steer: 0, throttle: 0, brake: 0, active: false };
  lastDevice: 'keyboard' | 'gamepad' | 'touch' = 'keyboard';
  private root: HTMLElement;
  constructor(root: HTMLElement) {
    this.root = root;
    const map: Record<string, Action> = { Escape: 'pause', KeyP: 'pause', KeyC: 'camera', KeyR: 'reset', Backspace: 'restart', Backquote: 'dev' };
    addEventListener('keydown', (e) => { if ((e.target as HTMLElement).closest?.('input,select')) return; if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code) && !(e.target as HTMLElement).closest?.('button')) e.preventDefault(); if (e.repeat) return; this.keys.add(e.code); this.lastDevice = 'keyboard'; if (e.code === 'KeyE') this.upQ = 6; if (e.code === 'KeyQ') this.dnQ = 6; if (map[e.code]) this.onAction(map[e.code]); });
    addEventListener('keyup', (e) => this.keys.delete(e.code)); addEventListener('blur', () => this.clear()); document.addEventListener('visibilitychange', () => document.hidden && this.clear());
    this.bindTouch();
  }
  clear() { this.keys.clear(); this.touch.steer = this.touch.throttle = this.touch.brake = 0; this.shaper.clear(); }
  private bindTouch() {
    const $ = (id: string) => this.root.querySelector<HTMLElement>(id)!, steer = $('#t-steer'), knob = $('#t-knob'), thr = $('#t-throttle'), brk = $('#t-brake');
    const pad = (el: HTMLElement, move: (e: PointerEvent, o: { x: number; y: number }) => void, end: () => void) => { let id = -1, o = { x: 0, y: 0 }; el.addEventListener('pointerdown', (e) => { e.preventDefault(); if (id !== -1) return; id = e.pointerId; try { el.setPointerCapture(id); } catch { /* synthetic events have no active pointer */ } o = { x: e.clientX, y: e.clientY }; this.lastDevice = 'touch'; this.touch.active = true; move(e, o); }); el.addEventListener('pointermove', (e) => { if (e.pointerId === id) move(e, o); }); for (const n of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) el.addEventListener(n, (e) => { if (e.pointerId === id) { id = -1; end(); } }); };
    pad(steer, (e, o) => { const v = clamp((e.clientX - o.x) / 78, -1, 1); this.touch.steer = Math.sign(v) * Math.pow(Math.abs(v), 1.25); knob.style.transform = `translateX(${v * 58}px)`; }, () => { this.touch.steer = 0; knob.style.transform = ''; });
    const level = (el: HTMLElement, key: 'throttle' | 'brake') => pad(el, (e) => { const b = el.getBoundingClientRect(), v = clamp(1.12 - (e.clientY - b.top) / (b.height * 0.8), 0.12, 1); this.touch[key] = v; el.style.setProperty('--v', String(v)); }, () => { this.touch[key] = 0; el.style.setProperty('--v', '0'); }); level(thr, 'throttle'); level(brk, 'brake');
    for (const [id, a] of [['#t-up', 'upQ'], ['#t-down', 'dnQ']] as const) $(id).addEventListener('pointerdown', (e) => { e.preventDefault(); this[a] = 6; });
  }
  read(dt: number): BikeInput {
    const k = (...c: string[]) => c.some((x) => this.keys.has(x)), h = this.shaper;
    h.update({ left: k('ArrowLeft', 'KeyA'), right: k('ArrowRight', 'KeyD'), gas: k('ArrowUp', 'KeyW'), brake: k('ArrowDown', 'KeyS'), rear: k('Space'), hard: k('ShiftLeft', 'ShiftRight') }, dt, this.abs);
    const o: BikeInput = { steer: h.s, throttle: h.t, brakeF: h.f, brakeR: h.r, up: this.upQ > 0, down: this.dnQ > 0 }; if (this.upQ) this.upQ--; if (this.dnQ) this.dnQ--;
    const T = this.touch; if (T.steer) o.steer = T.steer; o.throttle = Math.max(o.throttle, T.throttle); o.brakeF = Math.max(o.brakeF, T.brake); if (T.brake) o.brakeR = Math.max(o.brakeR, T.brake * 0.3);
    const g = navigator.getGamepads?.().find((p) => p?.connected && p.mapping === 'standard');
    if (g) { const x = g.axes[0], d = Math.abs(x) < 0.08 ? 0 : Math.sign(x) * Math.pow((Math.abs(x) - 0.08) / 0.92, 1.5), bt = (i: number) => g.buttons[i]?.value ?? 0, edge = (i: number) => { const on = bt(i) > 0.5, was = this.padPrev[i]; this.padPrev[i] = on; return on && !was; }; if (d || bt(6) > 0.05 || bt(7) > 0.05) this.lastDevice = 'gamepad'; if (d) o.steer = d; o.throttle = Math.max(o.throttle, bt(7)); o.brakeF = Math.max(o.brakeF, bt(6)); o.brakeR = Math.max(o.brakeR, bt(0) * 0.8, bt(6) * 0.25); if (edge(5)) o.up = true; if (edge(4)) o.down = true; if (edge(9)) this.onAction('pause'); if (edge(3)) this.onAction('camera'); if (edge(1)) this.onAction('reset'); }
    o.steer = clamp(o.steer * this.sens, -1, 1); return o;
  }
}
