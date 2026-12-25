import { Track } from '../src/sim/track.ts'; import { Session, PRESETS, hashState, lineFor } from '../src/sim/session.ts'; import { Rider } from '../src/sim/rider.ts'; import { HZ } from '../src/sim/bike.ts';
// Usage: node tools/session-lap.ts <preset> <pace> [auto|assistOnly]
const t = new Track(), preset = (process.argv[2] ?? 'club') as keyof typeof PRESETS, pace = Number(process.argv[3] ?? 1), mode = process.argv[4] ?? 'auto';
const s = new Session(t, PRESETS[preset], { kind: 'flying' }, 2); if (mode === 'auto') s.autopilot = new Rider(t, lineFor(t), { pace });
for (let k = 0; k < HZ * 420 && !s.finished; k++) { s.step({ steer: 0, throttle: 1, brakeF: 0, brakeR: 0, up: false, down: false });
  for (const e of s.takeEvents()) console.log(preset, pace, mode, s.time.toFixed(1), 's=' + s.bike.st.s.toFixed(0), e.type, e.type === 'lap' ? `${e.lap.time.toFixed(3)} [${e.lap.sectors.map(q => q.toFixed(2))}] valid=${e.lap.valid} ${e.lap.reasons}` : JSON.stringify(e)); }
console.log(preset, pace, mode, 'T', s.bike.st.tempF.toFixed(0), s.bike.st.tempR.toFixed(0), hashState(s.bike.st), 'poses', s.lapPoses?.count, 's', s.bike.st.s.toFixed(0), 'v', s.bike.st.vx.toFixed(1));
