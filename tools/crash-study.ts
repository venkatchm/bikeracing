// node tools/crash-study.ts <class> <pace> <weather> <first seed> <last seed> [events 1|0] [throttle]: falls, takedowns, broken parts and retirements in full three-lap races. "throttle" holds the throttle and nothing else, for Easy.
import { NO_INPUT } from '../src/sim/bike.ts'; import { Race, RaceRider, type Skill, type Weather } from '../src/sim/race.ts'; import { PRESETS } from '../src/sim/session.ts'; import { Track } from '../src/sim/track.ts';
const [cls = 'club', skill = 'quick', weather = 'dry', a = '1', b = '5', events = '1', hold] = process.argv.slice(2), t = new Track(), on = events === '1';
for (let seed = +a; seed <= +b; seed++) {
  const r = new Race(t, PRESETS[cls as keyof typeof PRESETS], { rivals: 9, laps: 3, skill: skill as Skill, seed, weather: weather as Weather, wear: cls === 'pro', drama: on, wrecks: on }), n: Record<string, number> = { taken: 0, out: 0, debris: 0, contact: 0 }, was: boolean[] = []; let falls = 0, mine = 0, touch = 0;
  if (!hold) { const d = new RaceRider(t, r, skill === 'relaxed' ? 0.8 : 0.88, 0, 999, r.player.session.bike.st.n); d.me = r.player; r.player.session.autopilot = d; }
  while (r.raceTime < 560 && !r.over) { r.step(hold ? { ...NO_INPUT, throttle: 1 } : NO_INPUT); for (const e of r.takeEvents()) { if (e.type in n) n[e.type]++; if (e.type === 'contact' && !(e.a && e.b)) touch++; } for (const e of r.entries) { if (e.down && !was[e.id]) { falls++; if (!e.id) mine++; } was[e.id] = e.down; } }
  console.log(cls, skill, weather, 'seed', seed, r.over ? 'finished' : 'NOT FINISHED', `P${r.player.pos}${r.player.out ? ' (out)' : ''}`, 'my falls', mine, 'my touches', touch, 'all falls', falls, JSON.stringify(n), 'parts', r.pieces.length);
}
