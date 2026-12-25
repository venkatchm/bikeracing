/** Rain on screen: falling streaks, a grey sky, a dark shining road and spray off the tyres. Reads how wet it is; never decides it. */
import type { Scene } from '@babylonjs/core/scene';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Material } from '@babylonjs/core/Materials/material';
import { Effect } from '@babylonjs/core/Materials/effect';
import { ParticleSystem } from '@babylonjs/core/Particles/particleSystem';
import type { Texture } from '@babylonjs/core/Materials/Textures/texture';
import type { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { clamp, damp, lerp, makeRng } from '../sim/math.ts';
import type { World } from './world.ts';

const BOX = 22, GREY = new Color3(0.36, 0.4, 0.45);
Effect.ShadersStore.rainVertexShader = `precision highp float; attribute vec3 position; attribute vec2 uv; uniform mat4 viewProjection; uniform vec3 eye; uniform vec3 fall; uniform vec3 rel; varying float vA; varying float vU;
void main(){ vec3 c=(fract(position-(eye-fall)/${BOX}.0)-0.5)*${BOX}.0; vec3 a=c, dir=rel*0.016; vec3 side=normalize(cross(dir,a+vec3(0.0001))); float d=length(a); vec3 p=eye+a+dir*(uv.y-0.5)+side*(uv.x-0.5)*(0.006+0.0011*d); vA=smoothstep(0.7,2.5,d)*smoothstep(${BOX / 2}.0,6.0,d); vU=uv.y; gl_Position=viewProjection*vec4(p,1.0); }`;
Effect.ShadersStore.rainFragmentShader = `precision highp float; varying float vA; varying float vU; uniform float k; void main(){ gl_FragColor=vec4(0.72,0.77,0.84,0.34*k*vA*sin(vU*3.1416)); }`;

export class Weather {
  /** 0 clear to 1 pouring; how wet the road looks. */ rain = 0; wet = 0; private gloom = 0; private seen = -1; private drops: Mesh; private mat: ShaderMaterial; private lid: Mesh; private lidM: StandardMaterial; private fell = new Vector3(); private last = new Vector3(); private vel = new Vector3(); private spray: ParticleSystem; private from: { p: Vector3; vx: number; vz: number; k: number }[] = []; private scene: Scene; private sun: DirectionalLight; private world: World; private o: { haze: Color3; fog: number };
  constructor(scene: Scene, world: World, sun: DirectionalLight, puff: Texture, o: { haze: Color3; fog: number; drops: number }) {
    this.scene = scene; this.world = world; this.sun = sun; this.o = o; const r = makeRng(5), P: number[] = [], U: number[] = [], I: number[] = []; for (let i = 0; i < o.drops; i++) { const q = [r(), r(), r()], b = i * 4; for (let v = 0; v < 4; v++) { P.push(...q); U.push(v & 1, v >> 1); } I.push(b, b + 1, b + 2, b + 2, b + 1, b + 3); }
    const d = new VertexData(); d.positions = P; d.uvs = U; d.indices = I; this.drops = new Mesh('rain', scene); d.applyToMesh(this.drops); const m = (this.mat = new ShaderMaterial('rain', scene, { vertex: 'rain', fragment: 'rain' }, { attributes: ['position', 'uv'], uniforms: ['viewProjection', 'eye', 'fall', 'rel', 'k'], needAlphaBlending: true })); m.backFaceCulling = false; m.alphaMode = 2; m.disableDepthWrite = true; this.drops.material = m; this.drops.alwaysSelectAsActiveMesh = true; this.drops.isPickable = false; this.drops.setEnabled(false);
    this.lidM = new StandardMaterial('overcast', scene); this.lidM.disableLighting = true; this.lidM.emissiveColor = GREY; this.lidM.backFaceCulling = false; this.lidM.disableDepthWrite = true; this.lidM.transparencyMode = Material.MATERIAL_ALPHABLEND; this.lid = CreateSphere('overcast', { diameter: 8000, segments: 12 }, scene); this.lid.material = this.lidM; this.lid.infiniteDistance = true; this.lid.applyFog = false; this.lid.isPickable = false; this.lid.alphaIndex = -10; this.lid.setEnabled(false);
    const p = (this.spray = new ParticleSystem('spray', 700, scene)); p.particleTexture = puff; p.blendMode = ParticleSystem.BLENDMODE_STANDARD; p.minLifeTime = 0.35; p.maxLifeTime = 0.95; p.minSize = 0.25; p.maxSize = 0.5; p.addSizeGradient(0, 0.25, 0.4); p.addSizeGradient(1, 1.7, 2.6); p.color1 = new Color4(0.75, 0.79, 0.85, 0.2); p.color2 = new Color4(0.66, 0.7, 0.77, 0.12); p.colorDead = new Color4(0.7, 0.74, 0.8, 0); p.minEmitPower = p.maxEmitPower = 1; p.gravity = new Vector3(0, -0.8, 0); p.emitter = new Vector3(); p.emitRate = 0;
    let q: (typeof this.from)[0] | undefined; p.startPositionFunction = (_w, pos) => { q = this.from[Math.floor(Math.random() * this.from.length)]; if (q) { const b = Math.random() * 0.02; pos.set(q.p.x - q.vx * b + (Math.random() - 0.5) * 0.2, q.p.y + 0.08, q.p.z - q.vz * b + (Math.random() - 0.5) * 0.2); } }; p.startDirectionFunction = (_w, dir) => { const k = 0.35 + Math.random() * 0.3; dir.set((q?.vx ?? 0) * k + (Math.random() - 0.5) * 2, 0.8 + Math.random() * 2.4, (q?.vz ?? 0) * k + (Math.random() - 0.5) * 2); }; p.start();
  }
  /** `bikes`: rear tyre contact points near the camera, with velocity. */
  update(dt: number, eye: Vector3, bikes: { p: Vector3; vx: number; vz: number }[], snap: boolean) {
    this.gloom = snap ? Math.max(this.rain, this.wet * 0.6) : damp(this.gloom, Math.max(this.rain, this.wet * 0.6), 0.5, dt); const g = this.gloom < 0.004 ? 0 : this.gloom, mark = Math.round(g * 200) * 1000 + Math.round(this.wet * 200);
    if (mark !== this.seen) { this.seen = mark; const sc = this.scene, haze = Color3.Lerp(this.o.haze, GREY, g), fog = lerp(this.o.fog, 0.00125, g); sc.fogColor = haze; sc.fogDensity = fog; this.sun.intensity = lerp(3.4, 1.05, g); sc.environmentIntensity = lerp(0.85, 0.72, g); this.lidM.alpha = Math.min(0.985, 1.25 * g); this.lid.setEnabled(g > 0.01); this.world.crowd?.weather(haze, fog, lerp(1, 0.55, g)); this.world.pits.weather(haze, fog, lerp(1, 0.55, g)); this.world.marshals.weather(haze, fog, lerp(1, 0.7, g)); this.world.soak(this.wet); }
    if (dt > 0) { const j = eye.subtract(this.last); if (j.length() < 12) this.vel = Vector3.Lerp(this.vel, j.scale(1 / dt), 0.35); this.last.copyFrom(eye); const w = new Vector3(1.4, -9.5, 0.6); this.fell.addInPlace(w.scale(dt)); if (this.fell.length() > 4000) this.fell.scaleInPlace(0); this.mat.setVector3('rel', w.subtract(this.vel)); }
    this.drops.setEnabled(this.rain > 0.02); if (this.rain > 0.02) { this.mat.setVector3('eye', eye); this.mat.setVector3('fall', this.fell); this.mat.setFloat('k', this.rain); }
    this.from.length = 0; if (this.wet > 0.12) for (const b of bikes) { const v = Math.hypot(b.vx, b.vz); if (v > 14) this.from.push({ ...b, k: v }); } this.spray.emitRate = dt > 0 ? Math.min(640, this.from.length * 150 * clamp(this.wet * 1.3, 0, 1)) : 0; this.spray.updateSpeed = dt;
  }
}
