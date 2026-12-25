/** Two commentators. The director watches the race and picks a recorded line; it never invents a result, and it lets the engines breathe between lines. */
import type { Entry, Race, RaceEvent } from '../sim/race.ts';
import type { Sound } from './audio.ts';

type Line = [offset: number, bytes: number, seconds: number, who: 'L' | 'X', excited: number, text: string];
interface Cue { ids: string[]; pri: number; until: number; follow?: string[]; still?: () => boolean }
export class Commentary {
  /** Lines that say "twenty seven" are only used by a rider who wears it. */ num27 = true; /** Rivals whose story is still to tell this race. */ tales: number[] = []; told: (id: number) => void = () => {}; private taleAt = -99; private once = new Set<string>();
  on = true; caption: (text: string, secs: number, who: 'L' | 'X') => void = () => {}; /** Everything said, newest last; for tests. */ said: string[] = [];
  private sound: Sound; private index: Record<string, Line> = {}; private pack: ArrayBuffer | null = null; private loading = false; private used = new Map<string, number>(); private n = 0; private q: Cue[] = []; private t = 0; private free = 0; private pri = 0; private quiet = 0; private lap = 1; private passAt = -99; private touchAt = -99; private turn1 = false; private hillAt = -99; private leadId = -1; private leadT = 0; private expert = 0;
  constructor(sound: Sound) { this.sound = sound; }
  async load() { if (this.loading || !this.on) return; this.loading = true; const b = `${import.meta.env.BASE_URL}assets/sound/voice`; try { const [j, p] = await Promise.all([fetch(b + '.json').then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); }), fetch(b + '.bin').then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.arrayBuffer(); })]); this.index = j; this.pack = p; } catch (e) { this.loading = false; console.warn('commentary did not load', e); } }
  get ready() { return !!this.pack; }
  reset() { this.q = []; this.t = 0; this.free = 0; this.pri = 0; this.quiet = 0; this.lap = 1; this.passAt = -99; this.touchAt = -99; this.turn1 = false; this.hillAt = -99; this.leadId = -1; this.leadT = 0; this.expert = 0; this.tales = []; this.taleAt = -99; this.once.clear(); this.timers = []; this.sound.shutUp(); }
  hush() { this.q = []; this.free = this.t; this.pri = 0; this.sound.shutUp(); }
  /** Asks for one of the lines starting with any of `ids`; it is dropped if it cannot be said within `wait` seconds. */
  private cue(ids: string[], pri: number, wait = 2, o: { follow?: string[]; still?: () => boolean } = {}) { this.q.push({ ids, pri, until: this.t + wait, ...o }); }
  private choose(ids: string[]) { const all = Object.keys(this.index).filter((k) => (this.num27 || !/twenty.seven/i.test(this.index[k][5])) &&  ids.some((i) => k === i || (k.startsWith(i) && /^_?\d$/.test(k.slice(i.length))))); let best = '', at = Infinity; for (const k of all) { const u = (this.used.get(k) ?? -1) + ((this.n * 7 + k.length * 3 + k.charCodeAt(k.length - 1) * 5) % 11) * 0.01; if (u < at) { at = u; best = k; } } return best; }
  private speak(c: Cue) {
    const id = this.choose(c.ids); if (!id || !this.pack) return; const [o, n, s, who, , text] = this.index[id]; this.used.set(id, ++this.n); this.said.push(id); if (this.said.length > 200) this.said.shift();
    void this.sound.say(this.pack.slice(o, o + n), id); this.caption(text, s, who); this.free = this.t + s + 0.22; this.pri = c.pri; this.quiet = 0; if (c.follow) this.q.push({ ids: c.follow, pri: 2, until: this.t + s + 1.2 });
  }
  event(e: RaceEvent, r: Race) {
    const me = r.player, T = r.raceTime, name = (id: number) => r.entries.find((x) => x.id === id)!;
    if (e.type === 'light' && e.n === 1) this.cue(r.wet > 0.5 ? ['wetgrid'] : ['grid'], 1, 1); if (e.type === 'go') this.cue(['go'], 9, 0.6);
    if (e.type === 'pass' && T > 9 && name(e.id).finish === null && !name(e.over).session.bike.st.crash && T - this.passAt > 1.5) {
      // Only a pass that sticks is worth a line.
      const a = name(e.id), b = name(e.over), holds = () => a.pos < b.pos && !a.session.bike.st.crash; const go = (ids: string[], pri: number, follow?: string[]) => { this.passAt = T; this.later(0.45, () => holds() && this.cue(ids, pri, 1.8, { follow, still: holds })); }, expert = this.expert++ % 2 ? undefined : ['passx'];
      if (e.id === 0) go(me.pos === 1 ? ['melead'] : [this.n % 2 ? `by_${e.over}` : 'mepass'], me.pos === 1 ? 8 : 6, expert); else if (e.over === 0) go(['melost'], 5); else if (a.pos === 1) go([`lead_${e.id}`], 5); else if (a.pos <= 4 || Math.abs(a.pos - me.pos) <= 1) go([`pass_${e.id}`], 3);
    }
    if (e.type === 'contact' && e.speed > 1.6 && T > 6 && T - this.touchAt > 15) { this.touchAt = T; this.cue(['touch'], 5, 0.8); }
    if (e.type === 'rain' && me.finish === null) this.cue([e.on ? 'rainon' : 'rainoff'], 6, 4, { follow: e.on ? ['rainx'] : undefined }); if (e.type === 'out' && me.finish === null) this.later(6, () => this.cue([`out_${e.id}`], 5, 5));
    if (e.type === 'finish') { if (e.id === 0) this.cue(me.pos === 1 ? ['mewin'] : me.pos <= 3 ? ['mepodium'] : ['mefin'], 9, 2); else if (name(e.id).pos === 1) this.cue([`win_${e.id}`], 8, 2); }
  }
  crash(id: number, r: Race) { if (r.player.finish !== null) return; if (id === 0) { this.q = []; this.timers = []; } if (id === 0) this.cue(['medown'], 10, 0.8, { follow: ['downx'] }); else this.cue([`down_${id}`], 7, 2, { follow: this.expert++ % 2 ? undefined : ['downx'] }); }
  private first(k: string, f: () => void) { if (this.once.has(k)) return; this.once.add(k); f(); }
  yellow() { this.cue(['yellow'], 6, 2.5); }
  collide() { this.cue(['collide'], 8, 1.5); }
  bits(id: number) { if (this.lastBits && performance.now() - this.lastBits < 45000) return; this.lastBits = performance.now(); this.later(id ? 4 : 5, () => this.cue(['bits'], 3, 5)); }
  private lastBits = 0; meout() { this.cue(['meout'], 9, 4); }
  worn() { this.first('worn', () => this.cue(['worn'], 3, 8)); }
  hurt() { this.first('hurt', () => this.cue(['hurt'], 4, 8)); }
  chequer() { this.first('chequer', () => this.cue(['chequer'], 6, 3)); }
  /** The fizz on the podium. */
podium() { this.q = []; this.cue(['spray'], 9, 6); }
  wheelie() { this.cue(['wheelie'], 3, 1.2); }
  wall() { this.later(3.2, () => this.cue(['wall'], 4, 3)); }
  back() { this.cue(['back'], 6, 2.5); }
  best() { this.cue(['best'], 6, 2); }
  solo() { this.cue(['solo'], 2, 6); }
  private timers: { at: number; f: () => void }[] = []; private later(s: number, f: () => void) { this.timers.push({ at: this.t + s, f }); }
  update(dt: number, r: Race | null) {
    this.t += dt; for (const x of this.timers.filter((q) => q.at <= this.t)) x.f(); this.timers = this.timers.filter((q) => q.at > this.t); if (!this.on || !this.pack) { this.q.length = 0; return; }
    if (this.t > this.free) { this.pri = 0; this.quiet += dt; } if (r) this.story(r); this.q = this.q.filter((c) => c.until > this.t && (!c.still || c.still())); if (!this.q.length) return; const top = this.q.reduce((a, b) => (b.pri > a.pri ? b : a));
    // A bigger story may cut in; otherwise wait for the sentence to end.
    if (this.t >= this.free || top.pri >= 10 || top.pri >= this.pri + 3) { this.q.splice(this.q.indexOf(top), 1); this.speak(top); }
  }
  /** Things worth saying when nothing has just happened. */
  private story(r: Race) {
    const me = r.player, L = r.track.length, T = r.raceTime, laps = r.opts.laps; if (!r.started) { if (r.time > 3 && this.quiet > 0.1 && this.said[this.said.length - 1]?.match(/^grid\d/)) this.cue(['gridx'], 1, 0.3); return; }
    if (me.finish !== null) return; if (!this.turn1 && me.prog > 330) { this.turn1 = true; this.cue(['turn1'], 4, 1.5); }
    const lap = Math.floor(me.prog / L) + 1; if (lap > this.lap) { this.lap = lap; const left = laps - lap + 1; if (left === 1 && laps > 1) this.cue(['last'], 7, 4); else if (left === 2 || left === 3) this.cue([`laps${left}`], 5, 4); }
    const lead = r.order[0]; if (lead.id !== this.leadId) { this.leadId = lead.id; this.leadT = T; }
    if (this.tales.length && this.quiet > 3.5 && T > 16 && T - this.taleAt > 32 && !me.session.bike.st.crash) { const id = this.tales.shift()!; this.taleAt = T; if (r.entries[id] && !r.entries[id].out) { this.cue([`story_${id}`], 2, 1); this.told(id); return; } }
    if (this.quiet < 6.5 || T < 14 || me.session.bike.st.crash) return; const k = r.order.indexOf(me), ga = k > 0 ? r.gap(me, r.order[k - 1]) : 99, gb = k < r.order.length - 1 ? r.gap(r.order[k + 1], me) : 99, b: Entry | undefined = r.order[k + 1]; this.quiet = 3;
    if (ga < 0.55 && this.n % 3) this.cue(['chase'], 1, 0.5); else if (gb < 0.45 && this.n % 4 !== 1) this.cue(this.n % 2 && b ? [`behind_${b.id}`] : ['press'], 1, 0.5); else if (me.session.bike.st.s > 1800 && me.session.bike.st.s < 2800 && T - this.hillAt > 90) { this.hillAt = T; this.cue(['hill'], 1, 0.5); } else if (this.n % 3 === 0) this.cue(['colour'], 1, 0.5); else if (lead.id && T - this.leadT > 20 && this.n % 3 === 1) this.cue([`leads_${lead.id}`], 1, 0.5); else if (ga > 1.5 && gb > 1) this.cue(['clear'], 1, 0.5); else this.cue(['colour'], 1, 0.5);
  }
}
