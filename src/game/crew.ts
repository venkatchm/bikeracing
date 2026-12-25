/** The pit wall: three people per team who follow the race and react to it, and a pit board hung out as their rider comes past. */
import type { Scene } from '@babylonjs/core/scene';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Effect } from '@babylonjs/core/Materials/effect';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { damp, loopDelta } from '../sim/math.ts';
import { PIT, type Track } from '../sim/track.ts';
import { COMMON } from './crowd.ts';
import { TEAMS } from './models.ts';

/** Where the ten teams stand, metres past the start line. */
export const CREW_A = 34, CREW_B = 148; const GAP = (CREW_B - CREW_A) / 10, BOARD_W = 0.92, BOARD_H = 1.5;
export type Mood = 'calm' | 'crash' | 'joy';
Effect.ShadersStore.crewVertexShader = `precision highp float; attribute vec3 position; attribute vec2 uv; attribute vec4 color; uniform mat4 viewProjection; uniform float t; uniform float mood[10]; uniform vec3 shirt[10]; ${COMMON}
varying vec2 vUV; varying vec3 vShirt;
void main(){ int team=int(color.x*10.0+0.5); float who=floor(color.y*3.0+0.5), ph=color.w; vec3 toEye=eye-position; vD=length(toEye); float a=atan(toEye.x,toEye.z)-color.z*6.2831853; a=mod(a+3.14159,6.2831853)-3.14159; a=color.z*6.2831853+clamp(a,-1.1,1.1);
float m=mood[team], fr=mod(t*(m>1.5?6.0:2.2)+ph*6.0,6.0); fr=floor(fr>3.0?6.0-fr:fr); fr=min(fr,3.0)+4.0*floor(m+0.5); float hop=m>1.5?0.16*abs(sin(t*6.5+ph*9.0)):0.0;
vec3 p=position+vec3(cos(a)*-(uv.x-0.5)*1.2,uv.y*2.4-0.07+hop,sin(a)*(uv.x-0.5)*1.2); vUV=vec2((fr+0.02+uv.x*0.96)/12.0,(who+1.0-uv.y*0.98-0.01)/3.0); vShirt=shirt[team]; gl_Position=viewProjection*vec4(p,1.0); }`;
Effect.ShadersStore.crewFragmentShader = `precision highp float; varying vec2 vUV; varying vec3 vShirt; uniform sampler2D people; uniform vec3 lit; ${COMMON}
void main(){ vec4 c=texture2D(people,vUV); if(c.a<0.42) discard; vec3 q=pow(c.rgb,vec3(2.2)); float k=clamp((c.g-max(c.r,c.b)*1.25)*4.0,0.0,1.0); q=mix(q,vShirt*(q.g*1.9+0.03),k); gl_FragColor=vec4(finish(q*lit),1.0); }`;

export interface BoardText { pos: string; ahead: string; behind: string; foot: string }
interface Board { mesh: Mesh; tex: DynamicTexture; up: number; y: number; s: number }
export class PitWall {
  private mat: ShaderMaterial; private people: Mesh; private boards: Board[] = []; private mood = new Array<number>(10).fill(0); private left = new Array<number>(10).fill(0); private t = 0; private scene: Scene; private track: Track;
  constructor(scene: Scene, track: Track, atlas: string, o: { post: boolean; haze: Color3; fog: number }) {
    this.scene = scene; this.track = track; const m = (this.mat = new ShaderMaterial('crew', scene, { vertex: 'crew', fragment: 'crew' }, { attributes: ['position', 'uv', 'color'], uniforms: ['viewProjection', 't', 'mood', 'shirt', 'eye', 'haze', 'fogD', 'tone', 'lit'], samplers: ['people'] })), tx = new Texture(atlas, scene, false, false); tx.anisotropicFilteringLevel = 4;
    m.backFaceCulling = false; m.setTexture('people', tx); m.setColor3('haze', o.haze); m.setFloat('fogD', o.fog); m.setFloat('tone', o.post ? 0 : 1); m.setVector3('lit', new Vector3(1.28, 1.24, 1.16)); m.setFloats('mood', this.mood); m.setArray3('shirt', TEAMS.flatMap((t) => { const c = Color3.FromHexString(t.main).toLinearSpace(); return [c.r, c.g, c.b]; }));
    const P: number[] = [], U: number[] = [], C: number[] = [], I: number[] = [];
    TEAMS.forEach((_, team) => { for (let k = 0; k < 3; k++) { const s = CREW_A + team * GAP + 1.1 + k * 0.95, w = track.toWorld(s, PIT.wallN + 0.62 + (k % 2) * 0.25), y = track.baseHeight(s, PIT.wallN) + 0.42, yaw = (((w.heading - Math.PI / 2) / 6.2831853) % 1 + 1) % 1, b = P.length / 3; for (let v = 0; v < 4; v++) { P.push(w.x, y, w.z); U.push(v & 1, v >> 1); C.push(team / 10, ((k + team) % 3) / 3, yaw, (team * 0.37 + k * 0.31) % 1); } I.push(b, b + 1, b + 2, b + 2, b + 1, b + 3); } });
    const d = new VertexData(); d.positions = P; d.uvs = U; d.colors = C; d.indices = I; this.people = new Mesh('crew', scene); d.applyToMesh(this.people); this.people.material = m; this.people.alwaysSelectAsActiveMesh = true; this.people.isPickable = false; this.people.hasVertexAlpha = false; TEAMS.forEach((_, i) => this.board(i));
  }
  private board(team: number) {
    const s = CREW_A + team * GAP, tr = this.track, w = tr.toWorld(s, PIT.wallN - 0.5), f = [Math.sin(w.heading), Math.cos(w.heading)], n = [-f[0] * 0.93 - f[1] * 0.36, -f[1] * 0.93 + f[0] * 0.36], rx = -n[1], rz = n[0], h = BOARD_W / 2, q = (u: number, v: number) => [rx * (u - 0.5) * BOARD_W, v * BOARD_H, rz * (u - 0.5) * BOARD_W];
    const mesh = new Mesh('pitboard', this.scene), d = new VertexData(); d.positions = [...q(0, 0), ...q(1, 0), ...q(0, 1), ...q(1, 1), ...q(0.47, -0.55), ...q(0.53, -0.55), ...q(0.47, 0), ...q(0.53, 0)]; d.uvs = [0, 0, 1, 0, 0, 1, 1, 1, 0, 0, 0.01, 0, 0, 0.01, 0.01, 0.01]; d.indices = [0, 1, 2, 2, 1, 3, 4, 5, 6, 6, 5, 7]; d.normals = new Array(8).fill([n[0], 0, n[1]]).flat(); d.applyToMesh(mesh); void h;
    const tex = new DynamicTexture('pitboard', { width: 256, height: 416 }, this.scene, true), mt = new StandardMaterial('pitboard', this.scene); tex.anisotropicFilteringLevel = 8; tex.update(); /* an undrawn canvas texture never counts as loaded, which would hold up the start of the game */ mt.diffuseTexture = tex; mt.specularColor = Color3.Black(); mt.emissiveTexture = tex; mt.emissiveColor = new Color3(0.35, 0.35, 0.35); mt.backFaceCulling = false; mesh.material = mt; mesh.isPickable = false; mesh.position.set(w.x, tr.baseHeight(s, PIT.wallN), w.z); mesh.setEnabled(false); this.boards.push({ mesh, tex, up: 0, y: 0, s });
  }
  weather(haze: Color3, fog: number, lit: number) { this.mat.setColor3('haze', haze); this.mat.setFloat('fogD', fog); this.mat.setVector3('lit', new Vector3(1.28 * lit, 1.24 * lit, 1.16 * lit)); }
  /** Writes a team's board and hangs it out; it goes back behind the wall once the rider has passed. */
  show(team: number, b: BoardText) {
    const B = this.boards[team], t = TEAMS[team], c = B.tex.getContext() as unknown as CanvasRenderingContext2D, F = '"Sofia Sans Extra Condensed","Arial Narrow",sans-serif'; c.fillStyle = '#0c0d0f'; c.fillRect(0, 0, 256, 416); c.fillStyle = t.main; c.fillRect(0, 0, 256, 62); c.textAlign = 'center'; c.textBaseline = 'middle';
    const light = parseInt(t.main.slice(1, 3), 16) * 0.3 + parseInt(t.main.slice(3, 5), 16) * 0.59 + parseInt(t.main.slice(5, 7), 16) * 0.11 > 140; const row = (s: string, y: number, px: number, col: string) => { c.font = `900 ${px}px ${F}`; c.fillStyle = col; c.fillText(s, 128, y, 244); }; row(`${t.name} ${t.num}`, 33, 50, light ? '#0c0d0f' : '#ffffff'); row(b.pos, 112, 96, '#ffe100'); row(b.ahead, 200, 78, '#ffe100'); row(b.behind, 284, 78, '#ffffff'); row(b.foot, 368, 78, '#ffe100'); c.fillStyle = '#3a3c40'; for (const y of [156, 242, 326]) c.fillRect(0, y, 256, 4); B.tex.update(); B.up = 1;
  }
  /** Hands on heads, or arms in the air, for a few seconds. */
  react(team: number, m: Mood, secs = 6) { this.mood[team] = m === 'crash' ? 1 : m === 'joy' ? 2 : 0; this.left[team] = secs; }
  moodOf(team: number): Mood { return (['calm', 'crash', 'joy'] as const)[this.mood[team]]; }
  boardUp(team: number) { return this.boards[team].up === 1; }
  reset() { this.mood.fill(0); this.left.fill(0); for (const b of this.boards) { b.up = 0; b.y = 0; b.mesh.setEnabled(false); } }
  /** `at[i]`: position along the lap of team i's rider, or null. */
  update(dt: number, at: (number | null)[]) {
    this.t = (this.t + dt) % 3600; const cam = this.scene.activeCamera, L = this.track.length;
    this.boards.forEach((b, i) => { const s = at[i]; if (b.up && s !== null && s !== undefined) { const d = loopDelta(s, b.s, L); if (d > 12 && d < 400) b.up = 0; } b.y = damp(b.y, b.up, 7, dt); const on = b.y > 0.03; if (b.mesh.isEnabled(false) !== on) b.mesh.setEnabled(on); if (on) { b.mesh.scaling.y = 1; b.mesh.position.y = this.track.baseHeight(b.s, PIT.wallN) - 0.75 + b.y * 2.05 + 0.02 * Math.sin(this.t * 3 + i); } if (this.left[i] > 0 && (this.left[i] -= dt) <= 0) this.mood[i] = 0; });
    if (cam) { const near = Vector3.DistanceSquared(cam.globalPosition, this.people.getBoundingInfo().boundingSphere.centerWorld) < 700 * 700; this.people.isVisible = near; if (near) { this.mat.setFloat('t', this.t); this.mat.setFloats('mood', this.mood); this.mat.setVector3('eye', cam.globalPosition); } }
  }
}

/** A small television picture of one team's pit wall, shown when something happens to their rider. The clips are pre-rendered in green shirts and coloured here. */
export class CrewCam {
  private clips = new Map<string, HTMLImageElement>(); private el: HTMLElement; private cv: HTMLCanvasElement; private cx: CanvasRenderingContext2D; private cap: HTMLElement; private now: { clip: 'crash' | 'joy'; team: number; t: number; secs: number; last: number } | null = null; private static N = { crash: 24, joy: 24 };
  constructor(el: HTMLElement) { this.el = el; this.cv = el.querySelector('canvas')!; this.cx = this.cv.getContext('2d', { willReadFrequently: true })!; this.cap = el.querySelector('span')!; }
  load() { if (this.clips.size) return; for (const c of ['crash', 'joy']) { const i = new Image(); i.src = `${import.meta.env.BASE_URL}assets/models/tv_${c}.webp`; this.clips.set(c, i); } }
  get playing() { return this.now ? { team: this.now.team, clip: this.now.clip } : null; }
  play(team: number, clip: 'crash' | 'joy', secs = 4.2) { if (this.now && this.now.team === 0 && team !== 0) return; this.now = { clip, team, t: -0.45, secs, last: -1 }; this.cap.textContent = `${TEAMS[team].name} pit wall`; this.el.style.setProperty('--c', TEAMS[team].main); }
  stop() { this.now = null; this.el.classList.remove('on'); }
  update(dt: number) {
    const n = this.now; if (!n) return; n.t += dt; if (n.t > n.secs) { this.stop(); return; } if (n.t < 0) return; const im = this.clips.get(n.clip); if (!im?.complete || !im.naturalWidth) return;
    const N = CrewCam.N[n.clip]; let f = Math.floor(n.t * 9); if (n.clip === 'crash') { if (f >= N) { f = f - N + 1; const c = 5, k = f % (2 * c); f = N - 1 - (k > c ? 2 * c - k : k); } } else { const k = f % (2 * N - 2); f = k >= N ? 2 * N - 2 - k : k; }
    if (f !== n.last) { n.last = f; const { width: w, height: h } = this.cv; this.cx.drawImage(im, (f % 4) * 640, Math.floor(f / 4) * 360, 640, 360, 0, 0, w, h); const d = this.cx.getImageData(0, 0, w, h), a = d.data, m = TEAMS[n.team].main, R = parseInt(m.slice(1, 3), 16) / 255, G = parseInt(m.slice(3, 5), 16) / 255, B = parseInt(m.slice(5, 7), 16) / 255; for (let i = 0; i < a.length; i += 4) { const g = a[i + 1], k = Math.min(1, Math.max(0, (g - Math.max(a[i], a[i + 2]) * 1.25) / 50)); if (k > 0) { const l = g * 1.25 + 10; a[i] += (R * l - a[i]) * k; a[i + 1] += (G * l - g) * k; a[i + 2] += (B * l - a[i + 2]) * k; } } this.cx.putImageData(d, 0, 0); }
    this.el.classList.add('on');
  }
}
