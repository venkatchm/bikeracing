import { expect, it } from 'vitest';
import { numberProblem } from '../../src/game/storage.ts';
import { TEAMS } from '../../src/game/models.ts';
it('no two riders on the grid share a number', () => { expect(new Set(TEAMS.map((t) => t.num)).size).toBe(TEAMS.length); });
it('a rival\'s number is refused, by name, and free ones are offered; anything outside 1 to 99 is refused', () => { for (const r of TEAMS.slice(1)) { const m = numberProblem(r.num); expect(m).toContain(r.rider); const free = m.match(/(\d+) and (\d+) are free/)!; expect(numberProblem(+free[1])).toBe(''); expect(numberProblem(+free[2])).toBe(''); } for (const n of [0, 100, -3, 2.5, NaN]) expect(numberProblem(n)).not.toBe(''); expect(numberProblem(46)).toBe(''); });
