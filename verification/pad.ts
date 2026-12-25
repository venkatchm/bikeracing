import { Track, type Surface } from '../src/sim/track.ts';
/** Flat, straight, 400 m wide proving ground so bike behaviour can be measured without the circuit. */
export function pad(surface: Surface = 'asphalt', at: (s: number) => Surface = () => surface): Track {
  const t = new Track();
  for (let i = 0; i < t.count; i++) { t.x[i] = 0; t.z[i] = i * t.ds; }
  for (const a of [t.heading, t.curv, t.elev, t.bank, t.kerbL, t.kerbR, t.gravL, t.gravR]) a.fill(0);
  t.wallL.fill(1e6); t.wallR.fill(1e6); t.hw = 1e5; t.surfaceAt = (s) => at(s); t.pitCentre = () => null; t.inPitLane = () => false; t.rel = () => -2000; // away from pit wall
  return t;
}
