import { describe, expect, it } from 'vitest';
import { Bike, HZ, NO_INPUT } from '../../src/sim/bike.ts';
import { KeyShaper } from '../../src/sim/keys.ts';
import { Track } from '../../src/sim/track.ts';
const track = new Track();
const bike = (autoShift: boolean) => { const b = new Bike(track); b.assists = { ...b.assists, autoShift }; b.place(150, 0, 45, true); return b; };
/** A key press as the browser delivers it: held for a tenth of a second. */
const press = (b: Bike, key: 'up' | 'down', secs = 0.6) => { for (let k = 0; k < secs * HZ; k++) b.step({ ...NO_INPUT, throttle: 0.4, [key]: k < 24 }); return b.st.gear; };
describe('gears', () => {
  for (const auto of [false, true]) it(`one press is one gear and it stays, ${auto ? 'automatic' : 'manual'}`, () => { const b = bike(auto), g = b.st.gear; expect(press(b, 'up')).toBe(g + 1); expect(press(b, 'up')).toBe(g + 2); expect(press(b, 'down')).toBe(g + 1); expect(press(b, 'down', 2)).toBe(g); });
  it('a press made during a shift is not lost', () => { const b = bike(false), g = b.st.gear; for (let k = 0; k < 120; k++) b.step({ ...NO_INPUT, throttle: 0.4, up: k < 3 || (k > 5 && k < 9) }); expect(b.st.gear).toBe(g + 2); });
  it('the automatic takes over again when left alone', () => { const b = bike(true); press(b, 'up'); for (let k = 0; k < 9 * HZ; k++) b.step({ ...NO_INPUT, brakeF: b.st.vx > 20 ? 0.4 : 0, throttle: 0.05 }); expect(b.st.gear).toBeLessThan(3); });
});
describe('brake key', () => {
  const run = (hard: boolean, frames: number) => { const h = new KeyShaper(); for (let f = 0; f < frames; f++) h.update({ left: false, right: false, gas: false, brake: true, rear: false, hard }, 1 / 60, true); return h.f; };
  it('taps lightly, holds firm, and Shift gives everything', () => { expect(run(false, 4)).toBeLessThan(0.35); expect(run(false, 60)).toBeCloseTo(0.85, 5); expect(run(true, 60)).toBe(1); });
});
