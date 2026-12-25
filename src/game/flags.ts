/** Marshals round the lap and at the line, and the flags they wave. Kinds follow road-racing custom; the artwork is drawn here. */
import type { Scene } from '@babylonjs/core/scene';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import type { Material } from '@babylonjs/core/Materials/material';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Effect } from '@babylonjs/core/Materials/effect';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { loopDelta } from '../sim/math.ts';
import { PIT, type Track } from '../sim/track.ts';
import type { Race } from '../sim/race.ts';
import { tex } from './canvasTex.ts';
import { COMMON } from './crowd.ts';

export const FLAG = { none: 0, yellow: 1, green: 2, chequered: 3, rain: 4, slippery: 5 } as const;
export type FlagName = keyof typeof FLAG;
const CELLS = 6, MAX = 20;
export const flagArt = (c: CanvasRenderingContext2D, k: number, x: number, w: number, h: number) => {
  c.save(); c.beginPath(); c.rect(x, 0, w, h); c.clip(); c.fillStyle = ['#888', '#ffd800', '#12a03c', '#f7f5f0', '#f7f5f0', '#ffd800'][k]; c.fillRect(x, 0, w, h);
  if (k === 3) { c.fillStyle = '#101214'; for (let i = 0; i < 8; i++) for (let j = 0; j < 6; j++) if ((i + j) % 2) c.fillRect(x + (i * w) / 8, (j * h) / 6, w / 8 + 0.5, h / 6 + 0.5); }
  if (k === 4) { c.strokeStyle = '#d8121c'; c.lineWidth = h * 0.17; c.beginPath(); c.moveTo(x, 0); c.lineTo(x + w, h); c.moveTo(x + w, 0); c.lineTo(x, h); c.stroke(); }
  if (k === 5) { c.fillStyle = '#d8121c'; for (let i = 1; i < 8; i += 2) c.fillRect(x + (i * w) / 8, 0, w / 8, h); } c.restore();
};
Effect.ShadersStore.marshalVertexShader = `precision highp float; attribute vec3 position; attribute vec2 uv; attribute vec4 color; uniform mat4 viewProjection; uniform float t; uniform float kind[${MAX}]; ${COMMON}
varying vec2 vUV; varying float vS; varying float vPole;
void main(){ int id=int(color.x+0.5); float k=kind[id], ph=color.w*40.0, size=color.z, slow=t*4.6+ph, sw=0.95*sin(slow); vec3 p=position; float h=uv.y*1.75*size, w=uv.x, a=color.y+0.5*cos(slow*0.5); vec2 ax=vec2(-cos(a),sin(a)); float len=1.3*size, wave=0.13*size*w*sin(w*6.0-t*11.0+ph); vec2 perp=vec2(-ax.y,ax.x);
p.y+=h*cos(sw)-w*sin(sw)*len*0.9-0.1*w*w*size; p.xz+=ax*(w*len*cos(sw)+h*sin(sw))+perp*wave; vPole=uv.y<0.44||w<0.0?1.0:0.0; vUV=vec2((k+0.01+0.98*clamp(w,0.0,1.0))/${CELLS}.0,(uv.y-0.45)/0.55*0.98+0.01); vS=0.84+0.32*sin(w*6.0-t*11.0+ph); vD=length(eye-p); gl_Position=k<0.5?vec4(3.0,3.0,3.0,1.0):viewProjection*vec4(p,1.0); }`;
Effect.ShadersStore.marshalFragmentShader = Effect.ShadersStore.flagFragmentShader;

interface Post { s: number; side: number; finish: boolean }
export class Marshals {
  posts: Post[] = []; kinds = new Array<number>(MAX).fill(0); private cloth: ShaderMaterial; private people: ShaderMaterial; private t = 0; private mood = new Array<number>(10).fill(0); private scene: Scene;
  constructor(scene: Scene, track: Track, at: { s: number; side: number }[], atlas: string, stand: Material, o: { post: boolean; haze: Color3; fog: number }) {
    this.scene = scene; this.posts = [{ s: 2.5, side: -1, finish: true }, { s: 2.5, side: 1, finish: true }, ...at.slice(0, MAX - 2).map((p) => ({ ...p, finish: false }))];
    const base = (m: ShaderMaterial, lit: number[]) => { m.backFaceCulling = false; m.setColor3('haze', o.haze); m.setFloat('fogD', o.fog); m.setFloat('tone', o.post ? 0 : 1); m.setVector3('lit', new Vector3(lit[0], lit[1], lit[2])); return m; }, U = ['viewProjection', 't', 'eye', 'haze', 'fogD', 'tone', 'lit'];
    this.cloth = base(new ShaderMaterial('marshal', scene, { vertex: 'marshal', fragment: 'marshal' }, { attributes: ['position', 'uv', 'color'], uniforms: [...U, 'kind'], samplers: ['cloth'] }), [1.15, 1.12, 1.05]); this.cloth.setTexture('cloth', tex(scene, 'marshalflags', 256 * CELLS, 192, (c) => { for (let k = 0; k < CELLS; k++) flagArt(c, k, k * 256, 256, 192); })); this.cloth.setFloats('kind', this.kinds);
    this.people = base(new ShaderMaterial('marshalmen', scene, { vertex: 'crew', fragment: 'crew' }, { attributes: ['position', 'uv', 'color'], uniforms: [...U, 'mood', 'shirt'], samplers: ['people'] }), [1.28, 1.24, 1.16]); this.people.setTexture('people', new Texture(atlas, scene, false, false)); this.people.setFloats('mood', this.mood); this.people.setArray3('shirt', Array.from({ length: 10 }, () => [0.95, 0.2, 0.02]).flat());
    const F = { p: [] as number[], u: [] as number[], c: [] as number[], i: [] as number[] }, M = { p: [] as number[], u: [] as number[], c: [] as number[], i: [] as number[] };
    this.posts.forEach((q, id) => {
      const wall = track.at(q.side < 0 ? track.wallL : track.wallR, q.s), pit = q.finish && q.side > 0, off = q.side * (pit ? PIT.wallN : wall + (q.finish ? 0.45 : 1.35)), w = track.toWorld(q.s, off), y = track.baseHeight(q.s, off) + (q.finish ? 1.15 : 0.95), look = w.heading - q.side * 1.5708 + (q.side < 0 ? 0.9 : -0.9) * 0, size = q.finish ? 2 : 1.75;
      { const m = CreateBox('marshalstand', { width: 1.5, height: y - track.baseHeight(q.s, off) + 0.6, depth: 1.5 }, scene); m.position.set(w.x, (y + track.baseHeight(q.s, off) - 0.6) / 2, w.z); m.rotation.y = w.heading; m.material = stand; m.isPickable = false; m.freezeWorldMatrix(); }
      { const b = M.p.length / 3; for (let v = 0; v < 4; v++) { M.p.push(w.x, y, w.z); M.u.push(v & 1, v >> 1); M.c.push((id % 10) / 10, (id % 3) / 3, ((look / 6.2831853) % 1 + 1) % 1, (id * 0.37) % 1); } M.i.push(b, b + 1, b + 2, b + 2, b + 1, b + 3); }
      const quad = (u0: number, u1: number, v0: number, v1: number) => { const b = F.p.length / 3; for (const [u, v] of [[u0, v0], [u1, v0], [u0, v1], [u1, v1]]) { F.p.push(w.x, y + 1.35, w.z); F.u.push(u, v); F.c.push(id, look, size, (id * 0.29) % 1); } F.i.push(b, b + 1, b + 2, b + 2, b + 1, b + 3); }; quad(-0.03, -0.001, 0, 1); for (let k = 0; k < 8; k++) quad(k / 8, (k + 1) / 8, 0.4501, 1);
    });
    for (const [g, mat] of [[F, this.cloth], [M, this.people]] as const) { const d = new VertexData(), m = new Mesh('marshals', scene); d.positions = g.p; d.uvs = g.u; d.colors = g.c; d.indices = g.i; d.applyToMesh(m); m.material = mat; m.alwaysSelectAsActiveMesh = true; m.isPickable = false; m.hasVertexAlpha = false; }
  }
  /** Decides every post's flag from the race: yellow before a fallen rider, green after, rain and slippery-surface flags, chequered at the line. */
  race(r: Race, L: number) {
    const lead = r.order[0], done = lead.finish !== null || (r.started && lead.prog > r.opts.laps * L - 450); this.kinds.fill(0);
    this.posts.forEach((p, i) => { let k = 0; if (p.finish) k = done ? FLAG.chequered : 0; else { if (r.wet > 0.3 && i % 2) k = FLAG.slippery; if (r.litterAt(p.s)) k = FLAG.slippery; else if (r.rain > 0.05 && r.wet < 0.75) k = FLAG.rain; for (const q of r.incidents) { const d = loopDelta(q.s, p.s, L); if (d > -40 && d < 520) k = FLAG.yellow; else if (d <= -40 && d > -400 && k !== FLAG.yellow) k = FLAG.green; } } this.kinds[i] = k; });
  }
  solo(chequered: boolean) { this.kinds.fill(0); if (chequered) this.kinds[0] = this.kinds[1] = FLAG.chequered; }
  weather(haze: Color3, fog: number, lit: number) { for (const [m, l] of [[this.cloth, 1.12], [this.people, 1.24]] as const) { m.setColor3('haze', haze); m.setFloat('fogD', fog); m.setVector3('lit', new Vector3(l * lit, l * lit, l * lit)); } }
  update(dt: number) { this.t = (this.t + dt) % 3600; const e = this.scene.activeCamera?.globalPosition; if (!e) return; this.mood.fill(0); this.posts.forEach((_, i) => { if (this.kinds[i]) this.mood[i % 10] = 2; }); for (const m of [this.cloth, this.people]) { m.setFloat('t', this.t); m.setVector3('eye', e); } this.cloth.setFloats('kind', this.kinds); this.people.setFloats('mood', this.mood); }
}
