/** Which rider's supporters sit where, and the flags, banners and colours they bring. All names and designs are original. */
import type { Scene } from '@babylonjs/core/scene';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { FONT, tex } from './canvasTex.ts';
import { TEAMS } from './models.ts';

/** Which rider's supporters fill a stretch of seats: the grandstands are split into one gallery per rider. */
export interface Gallery { team: number; s0: number; s1: number }
export function galleries(s0: number, s1: number, order: number[]): Gallery[] { const w = (s1 - s0) / order.length; return order.map((team, i) => ({ team, s0: s0 + i * w, s1: s0 + (i + 1) * w })); }
export const surname = (i: number) => (i ? TEAMS[i].rider.split(' ')[1].toUpperCase() : TEAMS[0].name);
const light = (h: string) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); return 0.3 * r + 0.59 * g + 0.11 * b > 128; };
/** Ten flags on one sheet, five across and two down. */
export const flagSheet = (scene: Scene) => tex(scene, 'fanflags', 1280, 360, (c) => TEAMS.forEach((t, i) => {
  const x = (i % 5) * 256, y = Math.floor(i / 5) * 180, ink = light(t.main) ? '#14171c' : '#f7f5f0'; c.save(); c.beginPath(); c.rect(x, y, 256, 180); c.clip(); c.fillStyle = t.main; c.fillRect(x, y, 256, 180); c.fillStyle = t.second; c.beginPath(); c.moveTo(x, y + 180); c.lineTo(x, y + 128); c.lineTo(x + 256, y + 112); c.lineTo(x + 256, y + 180); c.fill(); c.fillStyle = t.accent; c.beginPath(); c.moveTo(x, y + 128); c.lineTo(x + 256, y + 112); c.lineTo(x + 256, y + 121); c.lineTo(x, y + 137); c.fill();
  c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round'; c.font = `italic 900 136px ${FONT}`; c.lineWidth = 12; c.strokeStyle = light(t.accent) === light(t.main) ? ink : t.accent; c.strokeText(String(t.num), x + 128, y + 66, 230); c.fillStyle = light(t.accent) === light(t.main) ? t.main : ink; c.fillText(String(t.num), x + 128, y + 66, 230); c.fillStyle = light(t.second) ? '#14171c' : '#f7f5f0'; c.font = `italic 900 46px ${FONT}`; c.fillText(surname(i), x + 128, y + 155, 236); c.restore();
}));
/** Ten long banners stacked in one picture. */
export const bannerSheet = (scene: Scene) => tex(scene, 'fanbanners', 1024, 1280, (c) => TEAMS.forEach((t, i) => {
  const y = i * 128, ink = light(t.main) ? '#14171c' : '#f7f5f0'; c.fillStyle = t.main; c.fillRect(0, y, 1024, 128); c.fillStyle = t.second; c.fillRect(0, y, 210, 128); c.fillStyle = t.accent; c.fillRect(210, y, 12, 128); c.fillRect(0, y + 118, 1024, 10); c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `italic 900 122px ${FONT}`; c.fillStyle = light(t.second) ? '#14171c' : '#f7f5f0'; c.fillText(String(t.num), 104, y + 66, 180); c.fillStyle = ink; c.fillText(i ? surname(i) : 'HALVORN', 622, y + 66, 760);
}));
export const kitColours = () => TEAMS.flatMap((t) => { const a = Color3.FromHexString(t.main).toLinearSpace(); return [a.r, a.g, a.b]; });
