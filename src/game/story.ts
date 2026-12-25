/** The thread that runs through a race: who the rivals are, and what has happened so far. Riders and their histories are invented. */
import type { Track } from '../sim/track.ts';
import type { Race } from '../sim/race.ts';
import { TEAMS } from './models.ts';

export const BACKSTORY: Record<number, [string, string]> = {
  1: ['Championship leader', 'Reiko needs points today to stay in front.'], 2: ['Two crashes in two races', 'Ferrandi badly needs a finish.'], 3: ['The last season', 'Aldane retires this year and wants one more win.'], 4: ['Loves the rain', 'Strand is hoping for dark clouds.'], 5: ['Flat out, always', 'Marrán crashes more than anyone here.'], 6: ['Smooth as glass', 'Arata never looks in a hurry.'], 7: ['Back from injury', 'Vasko broke a collarbone five weeks ago.'], 8: ['Nineteen years old', 'Oduya is in a first full season.'], 9: ['Home race', 'Hart grew up ten minutes from Valdoro.'],
};
export const last = (id: number) => (id ? TEAMS[id].rider.split(' ')[1] : 'You');
/** "at Turn 5, Falco", or the stretch after it. */
export function placeName(t: Track, s: number) { const C = t.corners; let k = C.length - 1; C.forEach((c, i) => { if (s > c.start - 90) k = i; }); if (s < C[0].start - 90) return 'on the start straight'; const c = C[k]; return s < c.end + 70 ? `at Turn ${k + 1}, ${c.name}` : `after Turn ${k + 1}`; }
export interface Beat { lap: number; text: string; pri: number }
export class Story {
  beats: Beat[] = []; reset() { this.beats = []; }
  add(r: Race, text: string, pri = 1) { this.beats.push({ lap: Math.max(1, Math.min(r.opts.laps, Math.floor(r.player.prog / r.track.length) + 1)), text, pri }); }
  /** The few things worth remembering, in the order they happened. */
  best(n = 5) { const keep = new Set([...this.beats].sort((a, b) => b.pri - a.pri).slice(0, n)); return this.beats.filter((b) => keep.has(b)); }
}
