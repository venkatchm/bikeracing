import { expect, type Page } from '@playwright/test';
import { Track } from '../../src/sim/track.ts'; import { Session, PRESETS, lineFor, hashState } from '../../src/sim/session.ts'; import { Rider } from '../../src/sim/rider.ts';
export const A = (p: Page, js: string) => p.evaluate(`(()=>{const a=window.__apex;return ${js}})()`) as Promise<any>;
export async function open(p: Page, settings: object = {}, q = '') {
  const errors: string[] = []; p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await p.addInitScript((s) => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('apexline.v1.settings', JSON.stringify(s)); if ('preset' in s) localStorage.setItem('apexline.v1.easyseen', 'true'); } }, { quality: 'low', volume: 0, ...settings });
  await p.goto('/' + q); await p.waitForFunction('window.__ready === true', null, { timeout: 30_000 }); return errors;
}
/** Runs the in-page simulation as fast as it goes until the session finishes. */
export async function finishSession(p: Page, pace = 0.95) { await A(p, 'a.freeze(true)'); await A(p, `a.autopilot(${pace})`); for (let k = 0; k < 60; k++) { const s = await A(p, 'a.step(2400)'); if (s.finished) return s; } throw new Error('session did not finish'); }
export const noErrors = (e: string[]) => expect(e, e.join('\n')).toHaveLength(0);
/** A minute of riding recorded in Node must end in exactly the same state, to the last bit, in this browser. */
export async function crossCheck(page: Page) {
  const N = 240 * 60, t = new Track(), s = new Session(t, PRESETS.club, { kind: 'flying' }, 0), r = new Rider(t, lineFor(t), { pace: 0.97, noise: 0.6, seed: 4 });
  for (let k = 0; k < N; k++) s.step(r.control(s.bike)); const run = s.exportRun('cross-check'); await open(page);
  await page.evaluate((x) => { const a = (window as any).__apex; a.playRun(x); a.freeze(true); }, run); await A(page, `a.step(${N}-a.game.session.steps)`); expect(await A(page, 'a.hash()')).toBe(hashState(s.bike.st));
}
