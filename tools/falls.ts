// Lists every fall of the human rider for one class, pace and device. node tools/falls.ts club 0.94 6 [stick]
import { Track } from '../src/sim/track.ts'; import { rideHuman } from '../verification/human.ts';
const [p = 'club', pace = '0.94', n = '6', stick] = process.argv.slice(2), t = new Track(); for (let seed = 1; seed <= +n; seed++) { const r = rideHuman(t, { stick: !!stick, preset: p as any, pace: +pace, seed }); console.log(seed, r.laps.map((l) => `${l.time}${l.valid ? '' : ' ' + l.why.join('+')}`).join(' | '), r.falls.map((f) => `t${f.t} s${f.s} v${f.v} ${f.kind}`).join('; ')); }
