/** Spectators: thousands of small animated cut-outs of real 3D people, in the grandstands and on the grass banks, plus waving flags. */
import type { Scene } from '@babylonjs/core/scene';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Effect } from '@babylonjs/core/Materials/effect';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { clamp, makeRng } from '../sim/math.ts';
import { flagSheet, kitColours } from './fans.ts';

export interface Spot { x: number; y: number; z: number; /** Direction they look, radians. */ yaw: number; /** Whose supporter, 0 to 9. */ team?: number }
export const COMMON = `uniform vec3 eye; uniform vec3 haze; uniform float fogD; uniform float tone; varying float vD;
vec3 finish(vec3 c){ float f=clamp(exp(-pow(vD*fogD,2.0)),0.0,1.0); c=mix(haze,c,f); if(tone>0.5){ c*=1.3; c=clamp((c*(2.51*c+0.03))/(c*(2.43*c+0.59)+0.14),0.0,1.0); c=pow(c,vec3(1.0/2.2)); } return c; }`;
// Each person turns towards the camera, but no more than 70 degrees from where they are really looking.
Effect.ShadersStore.crowdVertexShader = `precision highp float; attribute vec3 position; attribute vec2 uv; attribute vec4 color; uniform mat4 viewProjection; uniform float t; uniform float hype; uniform vec3 kit[10]; uniform float fans[10]; ${COMMON}
varying vec2 vUV; varying vec3 vTint; varying vec4 vKit; varying float vTall;
void main(){ int tm=int(floor(color.x+0.001)); float who=floor(fract(color.x+0.0005)*16.0+0.01), hy=tm>0?clamp(hype+fans[tm-1],0.0,1.0):hype, ph=color.y, face=color.z*6.2831853, k=color.w; vec3 toEye=eye-position; vD=length(toEye); float a=atan(toEye.x,toEye.z)-face; a=mod(a+3.14159,6.2831853)-3.14159; a=face+clamp(a,-1.2,1.2);
float up=step(fract(ph*7.31),0.35+0.65*hy), sp=mix(1.6,8.5,up)*(0.8+0.4*fract(ph*3.7)), fr=floor(mod(t*sp+ph*16.0,14.0)); fr=fr>7.0?14.0-fr:fr; float hop=up*hy*0.13*abs(sin(t*(5.0+3.0*fract(ph*5.3))+ph*40.0));
vTall=uv.y; vKit=vec4(tm>0?kit[tm-1]:vec3(1.0), tm>0?step(fract(k*31.7),0.72):0.0); float s=0.93+0.16*k; vec2 q=vec2((uv.x-0.5)*1.2,uv.y*2.4-0.07)*s; vec3 p=position+vec3(cos(a)*-q.x,q.y+hop,sin(a)*q.x); float col=mod(who,2.0)*8.0+fr, row=floor(who/2.0);
vUV=vec2((col+0.03+uv.x*0.94)/16.0,(row+1.0-uv.y*0.98-0.01)/8.0); float tk=fract(k*13.7); vTint=(0.72+0.5*fract(k*5.1))*mix(vec3(1.0),vec3(0.75+0.5*fract(k*9.1),0.8+0.35*tk,0.7+0.55*fract(k*23.0)),0.7); gl_Position=viewProjection*vec4(p,1.0); }`;
Effect.ShadersStore.crowdFragmentShader = `precision highp float; varying vec2 vUV; varying vec3 vTint; varying vec4 vKit; varying float vTall; uniform sampler2D people; uniform vec3 lit; ${COMMON}
void main(){ vec4 c=texture2D(people,vUV); if(c.a<0.42) discard; vec3 b=pow(c.rgb,vec3(2.2))*vTint; float sh=vKit.a*smoothstep(0.36,0.4,vTall)*smoothstep(0.66,0.62,vTall)*0.88; b=mix(b,vKit.rgb*(0.3+1.5*dot(b,vec3(0.33))),sh); gl_FragColor=vec4(finish(b*lit),1.0); }`;
// Flags: colour holds whose flag it is, which way it faces, its size and its rhythm.
Effect.ShadersStore.flagVertexShader = `precision highp float; attribute vec3 position; attribute vec2 uv; attribute vec4 color; uniform mat4 viewProjection; uniform float t; uniform float hype; uniform float fans[10]; ${COMMON}
varying vec2 vUV; varying float vS; varying float vPole;
void main(){ int tm=int(color.x+0.5); float ph=color.w*40.0, size=color.z, hy=clamp(hype+fans[tm],0.0,1.0), slow=t*(1.5+fract(ph)*0.8+hy*0.9)+ph, sw=(0.3+0.45*hy)*sin(slow); vec3 p=position; float h=uv.y*2.5*size, w=uv.x, a=color.y+0.35*cos(slow); vec2 ax=vec2(-cos(a),sin(a)); float wave=0.12*size*w*sin(w*5.5-t*8.0+ph), len=1.3*size; vec2 perp=vec2(-ax.y,ax.x);
p.y+=h*cos(sw)-w*sin(sw)*len*0.9-0.12*w*w*size; p.xz+=ax*(w*len*cos(sw)+h*sin(sw))+perp*wave; float col=mod(float(tm),5.0), row=floor(float(tm)/5.0); vPole=step(w,0.0201)*step(uv.y,0.999); vPole=uv.y<0.66||w<0.0?1.0:0.0; vUV=vec2((col+0.01+0.98*w)/5.0,1.0-(row+1.0-(uv.y-0.66)/0.34*0.98-0.01)/2.0); vS=0.84+0.32*sin(w*5.5-t*8.0+ph); vD=length(eye-p); gl_Position=viewProjection*vec4(p,1.0); }`;
Effect.ShadersStore.flagFragmentShader = `precision highp float; varying vec2 vUV; varying float vS; varying float vPole; uniform sampler2D cloth; uniform vec3 lit; ${COMMON}
void main(){ vec3 c=vPole>0.01?vec3(0.35):pow(texture2D(cloth,vUV).rgb,vec3(2.2))*vS; gl_FragColor=vec4(finish(c*lit),1.0); }`;

export class Crowd {
  private mats: ShaderMaterial[] = []; private t = 0; private hype = 0.3; private hubs: { x: number; z: number; w: number }[] = []; count = 0; private scene: Scene;
  constructor(scene: Scene, stands: Spot[][], lawn: Spot[], atlas: string, o: { density: number; post: boolean; haze: Color3; fog: number }) {
    this.scene = scene; const r = makeRng(31), tx = new Texture(atlas, scene, false, false); tx.anisotropicFilteringLevel = 4;
    const mat = (n: string, lit: number[]) => { const m = new ShaderMaterial(n, scene, { vertex: n, fragment: n }, { attributes: ['position', 'uv', 'color'], uniforms: ['viewProjection', 't', 'hype', 'kit', 'fans', 'eye', 'haze', 'fogD', 'tone', 'lit'], samplers: ['people', 'cloth'] }); m.backFaceCulling = false; m.setColor3('haze', o.haze); m.setFloat('fogD', o.fog); m.setFloat('tone', o.post ? 0 : 1); m.setVector3('lit', new Vector3(lit[0], lit[1], lit[2])); this.mats.push(m); return m; };
    const people = mat('crowd', [1.28, 1.24, 1.16]), cloth = mat('flag', [0.95, 0.92, 0.86]); people.setTexture('people', tx); people.setArray3('kit', kitColours()); cloth.setTexture('cloth', flagSheet(scene));
    const flags: Spot[] = [], put = (spots: Spot[], keep: number) => {
      const s = spots.filter(() => r() < keep); if (!s.length) return; const P = new Float32Array(s.length * 12), U = new Float32Array(s.length * 8), C = new Float32Array(s.length * 16), I = new Uint32Array(s.length * 6);
      s.forEach((q, i) => { const c = [(q.team === undefined ? 0 : q.team + 1) + Math.floor(r() * 16) / 16, r(), ((q.yaw / 6.2831853) % 1 + 1) % 1, r()]; for (let v = 0; v < 4; v++) { P.set([q.x, q.y, q.z], i * 12 + v * 3); U.set([v & 1, v >> 1], i * 8 + v * 2); C.set(c, i * 16 + v * 4); } I.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3], i * 6); if (r() < (q.team === undefined ? 0.004 : 0.06)) flags.push(q); });
      const d = new VertexData(); d.positions = P; d.uvs = U; d.colors = C; d.indices = I; const m = new Mesh('people', scene); d.applyToMesh(m); m.material = people; m.isPickable = false; m.hasVertexAlpha = false; const b = m.getBoundingInfo(); m.buildBoundingInfo(b.minimum.subtractFromFloats(1, 0, 1), b.maximum.add(new Vector3(1, 3, 1))); m.freezeWorldMatrix(); this.count += s.length;
      const n = Math.max(1, Math.round(s.length / 180)); for (let k = 0; k < n; k++) { const q = s[Math.floor(((k + 0.5) / n) * s.length)]; this.hubs.push({ x: q.x, z: q.z, w: 1 }); }
    };
    for (const s of stands) for (let i = 0; i < s.length; i += 1400) put(s.slice(i, i + 1400), o.density); for (let i = 0; i < lawn.length; i += 500) put(lawn.slice(i, i + 500), Math.min(1, o.density * 1.25));
    this.flags = flags.length; if (flags.length) { const pos: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = []; for (const f of flags) { const tm = f.team ?? Math.floor(r() * 10), ph = r(), size = r() < 0.16 ? 1.75 : 0.85 + r() * 0.35, quad = (u0: number, u1: number, v0: number, v1: number) => { const b = pos.length / 3; for (const [u, v] of [[u0, v0], [u1, v0], [u0, v1], [u1, v1]]) { pos.push(f.x, f.y + 0.85, f.z); uv.push(u, v); col.push(tm, f.yaw, size, ph); } idx.push(b, b + 1, b + 2, b + 2, b + 1, b + 3); }; quad(-0.022, -0.001, 0, 1); for (let k = 0; k < 6; k++) quad(k / 6, (k + 1) / 6, 0.6601, 1); } const d = new VertexData(); d.positions = pos; d.uvs = uv; d.colors = col; d.indices = idx; const m = new Mesh('flags', scene); d.applyToMesh(m); m.material = cloth; m.alwaysSelectAsActiveMesh = true; m.isPickable = false; m.hasVertexAlpha = false; }
  }
  weather(haze: Color3, fog: number, lit: number) { this.mats.forEach((m, i) => { const l = i ? [0.95, 0.92, 0.86] : [1.28, 1.24, 1.16]; m.setColor3('haze', haze); m.setFloat('fogD', fog); m.setVector3('lit', new Vector3(l[0] * lit, l[1] * lit, l[2] * lit)); }); }
  flags = 0; private fans = new Array<number>(10).fill(0); private mood = new Array<number>(10).fill(0);
  /** One rider's supporters react: up when things go well, down when they do not. */
  react(team: number, k: number) { if (k > 0 ? k > this.mood[team] : true) this.mood[team] = k; }
  /** `hype` 0 to 1: how loudly the race is going. */
  update(dt: number, hype: number) { this.t = (this.t + dt) % 3600; this.hype += (hype - this.hype) * Math.min(1, dt * 1.5); const c = this.scene.activeCamera; for (let i = 0; i < 10; i++) { this.mood[i] *= Math.exp(-dt * 0.16); this.fans[i] += (this.mood[i] - this.fans[i]) * Math.min(1, dt * 3); } for (const m of this.mats) { m.setFloats('fans', this.fans); m.setFloat('t', this.t); m.setFloat('hype', this.hype); if (c) m.setVector3('eye', c.globalPosition); } }
  /** How close the listener is to spectators (0 to 1), and which side they are on. */
  hear(x: number, z: number, yaw: number) { let near = 0, pan = 0, w = 0; for (const h of this.hubs) { const dx = h.x - x, dz = h.z - z, d = Math.hypot(dx, dz); if (d > 260) continue; const g = 1 / (1 + (d / 32) ** 2); w += g; pan += (g * (dx * Math.cos(yaw) - dz * Math.sin(yaw))) / Math.max(d, 8); near += g; } return { near: clamp(near / 1.6, 0, 1), pan: w ? pan / w : 0 }; }
}
