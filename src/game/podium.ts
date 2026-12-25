/** After a race: the first three on the podium with their helmets off, spraying each other. Short, and nothing else. Uses the race's own riders, standing up. */
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { CreateLathe } from '@babylonjs/core/Meshes/Builders/latheBuilder';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { ParticleSystem } from '@babylonjs/core/Particles/particleSystem';
import type { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { lerp, smoothstep } from '../sim/math.ts';
import type { BikeModel, Stance } from './bikeModel.ts';
import { flagSheet } from './fans.ts';
import { FONT, PAL, tex } from './canvasTex.ts';
import { Kit } from './models.ts';
import type { View } from './view.ts';

const S0 = 176, N0 = 9.1, V = (x: number, y: number, z: number) => new Vector3(x, y, z);
/** Step for first, second and third: sideways place (the winner's right is +x) and height. */
const STEP: [number, number][] = [[0, 1.0], [1.75, 0.68], [-1.75, 0.45]];
/** Which way each bottle points, +1 to the rider's right. */
const SIDE = [1, -1, 1];
/** Extra soft light: the riders stand with the sun behind them. */
const FILL = 1.9;
/** Seconds: the corks go, the camera pulls back from the winner, and it ends. */
export const SHOW = { fizz: 0.7, wide: 3, end: 9 };
export class Podium {
  t = 0; on = false; private root: TransformNode | null = null; private flags: Mesh[] = []; private bottles: Mesh[] = []; private confetti: ParticleSystem[] = []; private jets: ParticleSystem[] = []; private who: { id: number; m: BikeModel }[] = []; private view: View; private yaw = 0; private base = V(0, 0, 0);
  constructor(view: View) { this.view = view; }
  private build(puff: Texture) {
    const sc = this.view.scene, t = this.view.track, w = t.toWorld(S0, N0), root = (this.root = new TransformNode('podium', sc)); this.yaw = w.heading - Math.PI / 2; this.base = V(w.x, Math.max(t.baseHeight(S0, N0 - 3), t.baseHeight(S0, N0 + 2)), w.z); root.position.copyFrom(this.base); root.rotation.y = this.yaw;
    const mat = (n: string, c: string, rough = 0.5, metal = 0, tx?: Texture) => { const m = new PBRMaterial(n, sc); m.albedoColor = tx ? Color3.White() : Color3.FromHexString(c).toLinearSpace(); m.roughness = rough; m.metallic = metal; if (tx) m.albedoTexture = tx; m.backFaceCulling = false; m.twoSidedLighting = true; return m; }, add = <T extends Mesh>(m: T, x: number, y: number, z: number, mt: PBRMaterial) => { m.parent = root; m.position.set(x, y, z); m.material = mt; m.isPickable = false; m.receiveShadows = true; return m; };
    const floor = mat('podfloor', PAL.petrolDark, 0.6), side = mat('podside', '#f4f1ea', 0.4); add(CreateBox('stage', { width: 11, height: 1, depth: 6 }, sc), 0, -0.42, 0.4, floor);
    STEP.forEach(([x, h], i) => { const col = ['#d9a92e', '#b9bec6', '#b0713c'][i]; add(CreateBox('step', { width: 1.7, height: h, depth: 1.5 }, sc), x, h / 2 + 0.08, 0, side); add(CreateBox('steptop', { width: 1.74, height: 0.05, depth: 1.54 }, sc), x, h + 0.08, 0, mat('podtop', col, 0.35, 0.3)); const m = mat('podnum', '', 0.5, 0, tex(sc, 'podnum' + i, 256, 256, (c) => { c.fillStyle = '#f4f1ea'; c.fillRect(0, 0, 256, 256); c.fillStyle = PAL.petrol; c.font = `italic 900 250px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(String(i + 1), 128, 142); })); const p = add(CreatePlane('podnum', { size: Math.min(0.62, h * 0.8) }, sc), x, h * 0.5 + 0.08, 0.76, m); p.rotation.y = Math.PI; });
    const wall = mat('podwall', '', 0.7, 0, tex(sc, 'podwall', 2048, 1024, (c) => { c.fillStyle = PAL.petrolDark; c.fillRect(0, 0, 2048, 1024); c.fillStyle = PAL.ember; c.beginPath(); c.moveTo(0, 1024); c.lineTo(0, 900); c.lineTo(2048, 640); c.lineTo(2048, 1024); c.fill(); c.fillStyle = PAL.petrol; c.beginPath(); c.moveTo(0, 900); c.lineTo(0, 830); c.lineTo(2048, 570); c.lineTo(2048, 640); c.fill(); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = PAL.bone; c.font = `italic 900 250px ${FONT}`; c.fillText('VALDORO', 1024, 190); c.font = `italic 900 78px ${FONT}`; for (let i = 0; i < 12; i++) { c.fillStyle = i % 2 ? PAL.brass : PAL.bone; c.fillText(['PELLARO TYRES', 'OVANTA OIL', 'TERSA', 'APEX LINE'][i % 4], 260 + (i % 4) * 510, 390 + Math.floor(i / 4) * 200, 440); } })); const back = add(CreatePlane('podwall', { width: 9.6, height: 4.8 }, sc), 0, 2.45, -1.75, wall); back.rotation.y = Math.PI; add(CreateBox('podframe', { width: 9.9, height: 5, depth: 0.12 }, sc), 0, 2.45, -1.86, mat('podframe', '#1b1e22'));
    const steel = mat('podsteel', '#aab0b6', 0.35, 0.8), sheet = flagSheet(sc), cloth = mat('podflags', '', 0.85, 0, sheet); for (let i = 0; i < 3; i++) { const x = STEP[i][0] * 1.5; add(CreateCylinder('pole', { height: 8.4, diameter: 0.06, tessellation: 10 }, sc), x - 0.72, 4.2, -2.1, steel); const f = add(CreatePlane('podflag', { width: 1.4, height: 0.98, updatable: true }, sc), x, 4, -2.1, cloth); f.rotation.y = Math.PI; this.flags.push(f); }
    const bottle = [[0, 0], [0.042, 0], [0.045, 0.02], [0.045, 0.17], [0.03, 0.22], [0.015, 0.25], [0.014, 0.31], [0, 0.31]].map(([x, y]) => V(x, y, 0));
    for (let i = 0; i < 3; i++) { const b = CreateLathe('fizz', { shape: bottle, tessellation: 18, sideOrientation: Mesh.DOUBLESIDE }, sc); b.material = mat('fizz', '#0f3a22', 0.12, 0.1); b.isPickable = false; b.setEnabled(false); this.bottles.push(b); }
    const dot = tex(sc, 'confetto', 16, 16, (c) => { c.fillStyle = '#fff'; c.fillRect(1, 3, 14, 10); }, false, true); for (const [a, b] of [['#f2552c', '#ffd12e'], ['#12a7a0', '#f7f5f0'], ['#f0b429', '#c8181f']]) { const p = new ParticleSystem('confetti', 420, sc); p.particleTexture = dot; p.blendMode = ParticleSystem.BLENDMODE_STANDARD; p.emitter = this.base.add(V(0, 6.4, 0)); p.createBoxEmitter(V(-0.6, -0.4, -0.6), V(0.6, -1.2, 0.6), V(-5, 0, -3.5), V(5, 0.6, 3.5)); p.color1 = Color4.FromHexString(a + 'ff'); p.color2 = Color4.FromHexString(b + 'ff'); p.colorDead = p.color2; p.minSize = 0.04; p.maxSize = 0.085; p.minLifeTime = 4; p.maxLifeTime = 6.5; p.minEmitPower = 0.5; p.maxEmitPower = 1.1; p.gravity = V(0.1, -0.35, 0.05); p.minAngularSpeed = -7; p.maxAngularSpeed = 7; p.maxInitialRotation = 6; p.emitRate = 0; p.start(); this.confetti.push(p); }
    for (let i = 0; i < 3; i++) { const p = new ParticleSystem('fizzjet', 1500, sc); p.particleTexture = puff; p.blendMode = ParticleSystem.BLENDMODE_STANDARD; p.emitter = V(0, 0, 0); p.color1 = new Color4(1, 0.98, 0.9, 0.85); p.color2 = new Color4(1, 0.93, 0.74, 0.5); p.colorDead = new Color4(1, 1, 1, 0); p.addSizeGradient(0, 0.012, 0.026); p.addSizeGradient(0.5, 0.014, 0.034); p.addSizeGradient(1, 0.03, 0.075); p.minLifeTime = 0.35; p.maxLifeTime = 0.85; p.minEmitPower = 3.6; p.maxEmitPower = 6.4; p.gravity = V(0, -7, 0); p.emitRate = 0; p.start(); this.jets.push(p); }
  }
  /** `ids`: first, second and third. */
  start(ids: number[]) { const v = this.view; if (!this.root) this.build(v.puff()); this.root!.setEnabled(true); this.t = 0; this.on = true; v.scene.environmentIntensity *= FILL; this.who = ids.map((id) => ({ id, m: id ? v.rivals[id - 1] : v.bike })); const heads: number[] = []; for (const w of [...this.who].sort((a, b) => a.id - b.id)) { let h = w.id % Kit.HEADS; while (heads.includes(h)) h = (h + 1) % Kit.HEADS; heads[this.who.indexOf(w)] = h; } v.ceremony(this.who.map((w) => w.m), this.base, heads); this.who.forEach((w, i) => { const f = this.flags[i], u = (w.id % 5) / 5, y = 1 - (Math.floor(w.id / 5) + 1) / 2; f.setVerticesData('uv', [u + 0.2, y, u, y, u, y + 0.5, u + 0.2, y + 0.5].map((x, k) => (k % 2 ? x : u + 0.2 - (x - u))), true); }); }
  stop() { if (!this.on) return; this.on = false; this.view.scene.environmentIntensity /= FILL; this.root?.setEnabled(false); for (const m of this.bottles) m.setEnabled(false); for (const p of [...this.confetti, ...this.jets]) { p.emitRate = 0; p.reset(); } this.view.ceremony(null, this.base); }
  /** The hands for each moment, measured from between the feet: x to the rider's right, y up, z forward. */
  private stance(i: number, m: BikeModel): Stance {
    const t = this.t, H = m.shoulderY, S = SHOW, shake = smoothstep(S.fizz + 0.15, S.fizz - 0.1, t), late = smoothstep(S.end - 2.1, S.end - 1.5, t), u = t * 1.05 + i * 2.1, up = i ? 0 : smoothstep(3.4, 3.9, t) * smoothstep(5.6, 5.1, t), bob = Math.sin(t * 2.3 + i * 2);
    const side = SIDE[i];
    // One hand on the base and one on the neck, the bottle pointed at the others; the winner lifts it overhead once, and all three raise a fist at the end.
    const hand = (x: number) => { const f = x * side; let p = V(x * 0.1 + 0.05 * Math.sin(u * 2.2), H - 0.27 + f * 0.06 + 0.045 * Math.sin(t * 13 + i) * (1 + shake) + 0.04 * bob, 0.36 + f * 0.03); p = Vector3.Lerp(p, V(x * 0.09 + 0.05 * bob, H + 0.4 + f * 0.055, 0.16), up); return x < 0 ? Vector3.Lerp(p, V(-0.3, H + 0.5 + 0.05 * Math.sin(t * 9 + i), 0.12), late) : Vector3.Lerp(p, V(0.25, H - 0.3, 0.3), late); };
    const turn = i ? -Math.sign(STEP[i][0]) * 0.8 : 0.35 + 0.35 * Math.sin(t * 1.3), k = 1 - late; return { L: hand(-1), R: hand(1), turn: turn * 0.6 * k, look: turn * 0.35 * k + 0.08 * bob, sway: 0.025 * bob, hop: 0.045 * Math.abs(Math.sin(t * 5.5 + i)) * (0.35 + 0.65 * Math.max(up, late)), nod: -0.12 * up - 0.05 * late + 0.06 * k * (1 - up) };
  }
  update(dt: number) {
    if (!this.on) return; this.t += dt; const t = this.t, cy = Math.cos(this.yaw), sy = Math.sin(this.yaw), out = (p: Vector3) => V(this.base.x + p.x * cy + p.z * sy, this.base.y + p.y, this.base.z - p.x * sy + p.z * cy);
    this.who.forEach(({ m }, i) => {
      const [x, h] = STEP[i], g = this.stance(i, m), hands = m.stand(out(V(x, h + 0.1, 0)), this.yaw, g), bt = this.bottles[i], late = t > SHOW.end - 1.9; bt.setEnabled(true);
      { const front = SIDE[i] > 0 ? hands.R : hands.L, d = (late ? V(0.1, 1, 0) : front.subtract(SIDE[i] > 0 ? hands.L : hands.R)).normalize(); bt.position.copyFrom(late ? hands.R : front).addInPlace(d.scale(late ? -0.12 : -0.23)); bt.rotation.set(Math.acos(d.y), Math.atan2(d.x, d.z), 0); const neck = bt.position.add(d.scale(0.32)); d.y += 0.22; d.normalize(); const j = this.jets[i]; (j.emitter as Vector3).copyFrom(neck); j.direction1 = d.add(V(-0.11, -0.07, -0.11)); j.direction2 = d.add(V(0.11, 0.13, 0.11)); j.minEmitBox = j.maxEmitBox = Vector3.Zero(); }
      this.jets[i].emitRate = t > SHOW.fizz + i * 0.12 && !late ? 1300 : 0; this.jets[i].updateSpeed = dt; const f = this.flags[i]; f.position.y = [7.2, 6.7, 6.4][i]; f.rotation.y = Math.PI + 0.12 * Math.sin(t * 2 + i);
    });
    for (const p of this.confetti) { p.emitRate = t > SHOW.fizz && t < SHOW.end - 1 ? 95 : 0; p.updateSpeed = dt; }
    // Cameras: close on the player, or on the winner, as the cork goes; then a slow sweep in front of all three.
    const shot = (from: Vector3, to: Vector3, fov: number) => this.view.shoot(out(from), out(to), fov), me = Math.max(0, this.who.findIndex((w) => w.id === 0)), [x, h] = STEP[me];
    if (t < SHOW.wide) { const u = t / SHOW.wide; shot(V(x + lerp(0.95, 0.55, u), h + 1.55, lerp(3.3, 2.6, u)), V(x, h + 1.33, 0), 0.62); } else { const u = (t - SHOW.wide) / (SHOW.end - SHOW.wide), a = lerp(0.42, -0.38, smoothstep(0, 1, u)); shot(V(Math.sin(a) * 6.2, lerp(2.3, 1.9, u), Math.cos(a) * 6.2), V(0, 1.95, 0), 0.62); }
  }
}
