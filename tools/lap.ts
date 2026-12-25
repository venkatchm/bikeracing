import { Track } from '../src/sim/track.ts'; import { buildRaceLine } from '../src/sim/raceline.ts'; import { Bike, HZ, CRASHES } from '../src/sim/bike.ts'; import { Rider } from '../src/sim/rider.ts';
const pace = Number(process.argv[2] ?? 0.95), t = new Track(), line = buildRaceLine(t), b = new Bike(t), r = new Rider(t, line, { pace });
b.place(t.length - 480, 0, 40, true); let last = b.st.s, laps = 0, t0 = 0, mx = 0, ml = 0, maxOff = 0, ma = 0, mb = 0;
for (let k = 0; k < HZ * 330 && laps < 3; k++) {
  b.step(r.control(b)); const st = b.st; mx = Math.max(mx, st.vx); ml = Math.max(ml, Math.abs(st.lean)); ma = Math.max(ma, st.ax); mb = Math.min(mb, st.ax);
  maxOff = Math.max(maxOff, Math.abs(st.n));
  if (process.argv[3] && k % 24 === 0) console.log(st.t.toFixed(1), 's', st.s.toFixed(0), 'n', st.n.toFixed(1), 'v', (st.vx * 3.6).toFixed(0), 'g', st.gear, 'rpm', st.rpm.toFixed(0), 'lean', (st.lean * 57.3).toFixed(0), 'pit', (st.pitch * 57.3).toFixed(1), 'NF', st.Ff.toFixed(0), 'NR', st.Fr.toFixed(0), 'sl', st.slipF.toFixed(2), st.slipR.toFixed(2), 'th', st.throttle.toFixed(2), 'br', st.brakeF.toFixed(2), 'ax', (st.ax / 9.81).toFixed(2), 'T', st.tempF.toFixed(0), st.tempR.toFixed(0));
  if (st.crash) { console.log('CRASH', CRASHES[st.crash], 's', st.s.toFixed(0), 'v', (st.vx * 3.6).toFixed(0)); break; }
  if (last > t.length - 50 && st.s < 50) { if (laps) console.log('lap', (st.t - t0).toFixed(2)); t0 = st.t; laps++; } last = st.s;
}
console.log('pace', pace, 'vmax', (mx * 3.6).toFixed(0), 'lean', (ml * 57.3).toFixed(0), 'ax', (ma / 9.81).toFixed(2), (mb / 9.81).toFixed(2), 'maxoff', maxOff.toFixed(1), 'T', b.st.tempF.toFixed(0), b.st.tempR.toFixed(0), 'end', b.st.t.toFixed(0));
