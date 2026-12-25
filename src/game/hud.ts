import type { BikeState } from '../sim/bike.ts';
import { P } from '../sim/bike.ts';
import type { Session } from '../sim/session.ts';
import { traceAt } from '../sim/timing.ts';
import type { Race } from '../sim/race.ts';
import type { Track } from '../sim/track.ts';
import type { BoardText } from './crew.ts';
import { FLAG, flagArt, type FlagName } from './flags.ts';
import { TEAMS } from './models.ts';
import { fmt, fmtDelta, type Best } from './storage.ts';
const $ = (id: string) => document.getElementById(id)!;
export const REASONS: Record<string, string> = { 'track-limits': 'Track limits: lap will not count', 'missed-checkpoint': 'Checkpoint missed: lap will not count', crash: 'Crash: lap will not count', reset: 'Reset: lap will not count', 'pit-lane': 'Pit lane: lap will not count', 'wrong-way': 'Wrong way: lap will not count' };
export class Hud {
  private cache = new Map<string, string>(); private msgT = 0; private rv!: SVGElement[]; private me!: SVGElement; private gh!: SVGElement; private secs: HTMLElement[]; private leds: HTMLElement[];
  constructor(track: Track) {
    $('h-leds').innerHTML = '<i></i>'.repeat(14); this.leds = [...$('h-leds').children] as HTMLElement[]; this.secs = [...$('h-secs').children] as HTMLElement[];
    const R = 106, pt = (d: number, r: number) => { const a = (d * Math.PI) / 180; return [120 + Math.sin(a) * r, 112 - Math.cos(a) * r]; };
    $('h-ticks').innerHTML = [-60, -45, -30, -15, 0, 15, 30, 45, 60].map((a) => { const [x1, y1] = pt(a, R), [x2, y2] = pt(a, R - (a % 30 ? 7 : 12)); return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`; }).join('');
    const arc = (a: number, b: number) => { const [x1, y1] = pt(a, R), [x2, y2] = pt(b, R); return `M${x1} ${y1}A${R} ${R} 0 0 1 ${x2} ${y2}`; }; document.querySelector('#h-lean .arc')!.setAttribute('d', arc(-62, 62)); $('h-lim').setAttribute('d', arc(-62, -54) + arc(54, 62)); $('h-needle').setAttribute('d', 'M120 18L127 34H113Z');
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < track.count; i++) { x0 = Math.min(x0, track.x[i]); x1 = Math.max(x1, track.x[i]); z0 = Math.min(z0, track.z[i]); z1 = Math.max(z1, track.z[i]); } const pad = 60, svg = $('h-map'); svg.setAttribute('viewBox', `${x0 - pad} ${-z1 - pad} ${x1 - x0 + 2 * pad} ${z1 - z0 + 2 * pad}`); let d = ''; for (let i = 0; i < track.count; i += 6) d += `${d ? 'L' : 'M'}${track.x[i].toFixed(0)} ${(-track.z[i]).toFixed(0)}`; svg.innerHTML = `<path class="o" stroke-width="52" d="${d}Z"/><path class="l" stroke-width="20" d="${d}Z"/><circle class="gh" r="30"/>${TEAMS.slice(1).map((t) => `<circle class="rv" r="30" fill="${t.main}" style="display:none"/>`).join('')}<circle class="me" r="38" stroke-width="12"/>`; this.gh = svg.querySelector('.gh')!; this.rv = [...svg.querySelectorAll<SVGElement>('.rv')]; this.me = svg.querySelector('.me')!;
  }
  private set(id: string, v: string) { if (this.cache.get(id) !== v) { this.cache.set(id, v); $(id).textContent = v; } }
  private cls(id: string, c: string, on: boolean) { const k = id + '.' + c, v = on ? '1' : '0'; if (this.cache.get(k) !== v) { this.cache.set(k, v); $(id).classList.toggle(c, on); } }
  private gear = 0; private pitT = 0; private sayT = 0;
  /** The same board the crew hangs over the wall, kept on screen long enough to read. */
  pitBoard(b: BoardText, team = 0, secs = 5.5) { const row = (id: string, t: string) => { const [k, ...r] = t.split(' '); $(id).innerHTML = r.length ? `<small>${k}</small>${r.join(' ')}` : t; }; $('hp-team').textContent = `${TEAMS[team].name} ${TEAMS[team].num}`; $('hp-pos').textContent = b.pos; row('hp-a', b.ahead); row('hp-b', b.behind); $('hp-l').textContent = b.foot; $('h-pit').classList.add('on'); this.pitT = secs; }
  say(text: string, secs: number) { const e = $('h-say'); e.textContent = text; e.classList.add('on'); this.sayT = secs + 0.3; }
  clearExtras() { this.pitT = this.sayT = 0; $('h-pit').classList.remove('on'); $('h-say').classList.remove('on'); }
  message(text: string, warn = false, secs = 2.4) { const m = $('h-msg'); m.textContent = text; m.classList.toggle('warn', warn); m.classList.add('on'); this.msgT = secs; }
  clearMessage() { this.msgT = 0; $('h-msg').classList.remove('on'); }
  resetSectors() { for (const e of this.secs) { e.textContent = ''; e.className = ''; } }
  sector(i: number, time: number, best: Best | null, valid: boolean) { if (i === 0) this.resetSectors(); const e = this.secs[i], b = best?.sectors[i]; e.textContent = time.toFixed(2); e.className = !valid ? 'bad' : b == null || time <= b ? (b == null ? 'green' : 'purple') : 'yellow'; }
  /** One clear instruction at a time, for riders who are still learning the circuit. */
  cue(t: string) { this.set('h-cue', t); this.cls('h-cue', 'on', !!t); }
  /** The flag being shown to the rider, or a piece of news when there is none. */
  flag(kind: FlagName | 'news' | '', title = '', sub = '') { const k = `${kind}|${title}|${sub}`; if (this.cache.get('flag') === k) return; this.cache.set('flag', k); const e = $('h-flag'); if (!kind) { e.classList.remove('on'); return; } $('hf-t').textContent = title; $('hf-s').textContent = sub; const c = $('hf-c') as HTMLCanvasElement; c.style.display = kind === 'news' || kind === 'none' ? 'none' : ''; if (kind !== 'news' && kind !== 'none') flagArt(c.getContext('2d')!, FLAG[kind], 0, c.width, c.height); e.dataset.k = kind; e.classList.add('on'); }
  /** Gear helper: which way to shift now, or the gear for the corner ahead. */
  shift(dir: -1 | 0 | 1, gear: number, corner: number | null) { const t = dir > 0 ? `▲ Shift up to ${gear}` : dir < 0 ? `▼ Shift down to ${gear}` : corner ? `Next corner: gear ${corner}` : ''; this.set('h-shift', t); this.cls('h-shift', 'on', !!t); this.cls('h-shift', 'up', dir > 0); this.cls('h-shift', 'dn', dir < 0); }
  /** Tyre life and bike damage; hidden when the race has no wear. */
  worn(on: boolean, life: number, damage: number, wet: number) { document.body.classList.toggle('wears', on); if (on) { $('h-life').style.transform = `scaleX(${life.toFixed(2)})`; this.cls('h-life', 'low', life < 0.35); } this.set('h-wet', damage ? 'DAMAGE' : wet > 0.25 ? 'WET' : ''); }
  update(dt: number, s: Session, best: Best | null, ghost: BikeState | null, units: 'kmh' | 'mph') {
    const st = s.bike.st, tm = s.timing, t = s.time; if (this.msgT > 0 && (this.msgT -= dt) <= 0) $('h-msg').classList.remove('on'); if (this.pitT > 0 && (this.pitT -= dt) <= 0) $('h-pit').classList.remove('on'); if (this.sayT > 0 && (this.sayT -= dt) <= 0) $('h-say').classList.remove('on');
    this.set('h-lap', !tm.active ? 'WARM-UP' : s.finished ? 'FINISHED' : s.targetLaps ? `LAP ${tm.lap} / ${s.targetLaps}` : `LAP ${tm.lap}`); this.set('h-valid', tm.active && !tm.valid ? 'INVALID' : ''); this.set('h-cur', tm.active ? fmt(tm.elapsed(t)).slice(0, -1) : 'Out lap'); this.set('h-best', fmt(best?.time)); const last = tm.laps[tm.laps.length - 1]; this.set('h-last', last ? fmt(last.time) + (last.valid ? '' : ' ×') : '–');
    if (best && tm.active && tm.valid && !st.crash && tm.elapsed(t) > 1.5) { const d = tm.elapsed(t) - traceAt(best.trace as number[], st.s); this.set('h-delta', fmtDelta(d)); this.cls('h-delta', 'up', d <= 0); } else this.set('h-delta', '');
    const v = (st.crash ? Math.hypot(st.vwx, st.vwz) : st.vx) * (units === 'mph' ? 2.23694 : 3.6); this.set('h-speed', String(Math.round(v))); this.set('h-unit', units === 'mph' ? 'mph' : 'km/h'); this.set('h-gear', st.vx < 0.3 && st.throttle < 0.02 ? 'N' : String(st.gear)); const deg = Math.round((Math.abs(st.lean) * 180) / Math.PI); this.set('h-deg', deg + '°');
    $('h-needle').setAttribute('transform', `rotate(${(Math.max(-64, Math.min(64, (st.lean * 180) / Math.PI))).toFixed(1)} 120 112)`);
    const on = Math.round(Math.max(0, (st.rpm - 9000) / (P.redline - 400 - 9000)) * 14), k = String(on); if (this.cache.get('leds') !== k) { this.cache.set('leds', k); this.leds.forEach((e, i) => e.classList.toggle('on', i < on)); } this.cls('h-leds', 'shift', st.rpm > P.redline - 500);
    $('h-thr').style.transform = `scaleX(${st.throttle.toFixed(2)})`; $('h-brk').style.transform = `scaleX(${st.brakeF.toFixed(2)})`; $('h-brr').style.transform = `scaleX(${st.brakeR.toFixed(2)})`;
    if (st.gear !== this.gear) { const e = $('h-gear'), c = st.gear > this.gear ? 'up' : 'dn'; if (this.gear) { e.classList.remove('up', 'dn'); void e.offsetWidth; e.classList.add(c); } this.gear = st.gear; } const auto = s.assists.autoShift, own = !auto || st.levHold > 0; this.set('h-auto', own ? 'MANUAL' : 'AUTO'); this.cls('h-auto', 'own', auto && own); this.cls('h-tc', 'on', st.tcK < 0.9 || st.wheelK < 0.8); this.cls('h-abs', 'on', st.absK < 0.95); this.set('h-tyre', `F ${Math.round(st.tempF)}°  R ${Math.round(st.tempR)}°`); const lo = Math.min(st.tempF, st.tempR); this.cls('h-tyre', 'cold', lo < 74); this.cls('h-tyre', 'hot', Math.max(st.tempF, st.tempR) > 122);
    this.me.setAttribute('cx', st.x.toFixed(0)); this.me.setAttribute('cy', (-st.z).toFixed(0)); this.gh.style.display = ghost ? '' : 'none'; if (ghost) { this.gh.setAttribute('cx', ghost.x.toFixed(0)); this.gh.setAttribute('cy', (-ghost.z).toFixed(0)); }
  }
  /** Position, laps, start lamps and the riders around you. */
  race(r: Race | null, show: { x: number; z: number }[]) {
    if (!r) { if (document.body.dataset.race !== undefined) { delete document.body.dataset.race; this.rv.forEach((e) => { e.style.display = 'none'; }); } this.cls('h-lights', 'on', false); return; }
    document.body.dataset.race = ''; const me = r.player, n = r.entries.length, laps = r.opts.laps; this.set('h-p', String(me.pos)); this.set('h-of', '/' + n); this.set('h-rlap', me.finish !== null ? 'Finished' : `Lap ${Math.min(laps, Math.max(1, Math.floor(me.prog / r.track.length) + 1))}/${laps}`);
    this.cls('h-lights', 'on', !r.started); const L = String(r.lights); if (this.cache.get('lights') !== L) { this.cache.set('lights', L); [...$('h-lights').children].forEach((e, i) => e.classList.toggle('lit', i < +L)); }
    this.rv.forEach((e, i) => { const s = r.entries[i + 1]?.out ? undefined : show[i]; e.style.display = s ? '' : 'none'; if (s) { e.setAttribute('cx', s.x.toFixed(0)); e.setAttribute('cy', (-s.z).toFixed(0)); } });
    if (performance.now() - this.boardAt < 250) return; this.boardAt = performance.now(); const k = r.order.indexOf(me), rows = document.body.classList.contains('touch') ? 3 : 7, a = Math.max(0, Math.min(n - rows, k - Math.floor(rows / 2)));
    const html = r.order.slice(a, a + rows).map((e, i) => { const t = TEAMS[e.id], g = e.out ? 'Out' : e === me || !r.started || r.raceTime < 5 ? '' : r.order.indexOf(e) < k ? '−' + Math.max(0, r.gap(me, e)).toFixed(1) : '+' + Math.max(0, r.gap(e, me)).toFixed(1); return `<li${e === me ? ' class="me"' : ''}><span>${a + i + 1}</span><u style="background:${t.main};color:${ink(t.main)}">${t.num}</u>${t.short}<em>${e.finish !== null && e !== me ? 'Fin' : g}</em></li>`; }).join(''); if (html !== this.board) { this.board = html; $('h-board').innerHTML = html; }
  }
  private board = ''; private boardAt = 0;
}
/** Black or white, whichever reads on a team's colour. */
export const ink = (h: string) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); return 0.3 * r + 0.59 * g + 0.11 * b > 128 ? '#14171c' : '#f7f5f0'; };
