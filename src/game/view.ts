/** Everything that puts pixels on screen. Reads simulation state, never writes it. */
import { Engine } from '@babylonjs/core/Engines/engine';
import { Scene } from '@babylonjs/core/scene';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent';
import { HDRCubeTexture } from '@babylonjs/core/Materials/Textures/hdrCubeTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { ImageProcessingConfiguration } from '@babylonjs/core/Materials/imageProcessingConfiguration';
import { DefaultRenderingPipeline } from '@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/defaultRenderingPipeline';
import { PostProcess } from '@babylonjs/core/PostProcesses/postProcess';
import { Effect } from '@babylonjs/core/Materials/effect';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { ParticleSystem } from '@babylonjs/core/Particles/particleSystem';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { BikeState } from '../sim/bike.ts';
import { clamp, damp, lerp, loopDelta, smoothstep } from '../sim/math.ts';
import type { RaceLine } from '../sim/raceline.ts';
import type { WallBike } from './walls.ts';
import type { Track } from '../sim/track.ts';
import { BikeModel } from './bikeModel.ts';
import { TEAMS, type Kit } from './models.ts';
import { A, buildWorld, HAZE, SUN_UV, type World } from './world.ts';
import { Debris } from './debris.ts';
import { lost, type Piece } from '../sim/wreck.ts';
import { Weather } from './weather.ts';
import type { CamMode, Quality } from './storage.ts';

Effect.ShadersStore.apexSpeedFragmentShader = `precision highp float; varying vec2 vUV; uniform sampler2D textureSampler; uniform float k; uniform vec2 c;
void main(){ vec2 d=vUV-c; float r=length(d*vec2(1.15,1.0)); float a=k*smoothstep(0.16,0.75,r); vec4 s=texture2D(textureSampler,vUV); if(a>0.0005){ for(int i=1;i<9;i++){ s+=texture2D(textureSampler,vUV-d*a*float(i)/8.0);} s/=9.0; } gl_FragColor=s; }`;

export type Tier = 'low' | 'medium' | 'high';
const TIERS = { low: { scale: 0.85, maxDpr: 1.25, shadows: 0, normals: false, trees: 260, crowd: 0.35, atlas: '1k', post: false, msaa: 1, sky: 'sky_lo.jpg', env: 64 }, medium: { scale: 1, maxDpr: 1.6, shadows: 1024, normals: true, trees: 650, crowd: 0.7, atlas: '1k', post: true, msaa: 2, sky: 'sky_lo.jpg', env: 128 }, high: { scale: 1, maxDpr: 2, shadows: 2048, normals: true, trees: 1500, crowd: 1, atlas: '2k', post: true, msaa: 4, sky: 'sky_hi.jpg', env: 256 } } as const;
export const autoTier = (): Tier => { const touch = matchMedia('(pointer: coarse)').matches; return touch ? ((navigator.hardwareConcurrency ?? 4) >= 6 ? 'medium' : 'low') : 'high'; };

export class View {
  engine: Engine; scene: Scene; cam: FreeCamera; world: World; bike: BikeModel; ghost: BikeModel; tier: Tier; track: Track; cfg: (typeof TIERS)[Tier];
  private sun: DirectionalLight; private shadow: ShadowGenerator | null = null; private pipe: DefaultRenderingPipeline | null = null; private blur: PostProcess | null = null; private blurK = 0;
  private camPos = new Vector3(); private camFwd = 0; private roll = 0; private fov = 1; private first = true; private lag = 0; private t = 0; private smoke: ParticleSystem; private shotI = -1; private shots: { s0: number; pos: Vector3; kind: 'pan' | 'low' }[] = [];
  weather!: Weather; debris!: Debris; private down: Vector3; kit: Kit; rivals: BikeModel[] = []; private blobs: Mesh[] = []; /** 0 calm to 1 roaring; drives the spectators. */ hype = 0.3; private dyn = 1; private slow = 0;
  constructor(canvas: HTMLCanvasElement, track: Track, line: RaceLine, quality: Quality, kit: Kit) {
    this.track = track; this.kit = kit; this.tier = quality === 'auto' ? autoTier() : quality; const q = (this.cfg = TIERS[this.tier]);
    this.engine = new Engine(canvas, q.msaa > 1 && !q.post, { preserveDrawingBuffer: true, stencil: false, powerPreference: 'high-performance', audioEngine: false }, false); this.applyScale();
    const sc = (this.scene = new Scene(this.engine)); sc.skipPointerMovePicking = true; sc.autoClear = true; sc.clearColor = new Color4(HAZE.r, HAZE.g, HAZE.b, 1); sc.fogMode = Scene.FOGMODE_EXP2; sc.fogDensity = 0.00042; sc.fogColor = HAZE;
    const ip = sc.imageProcessingConfiguration; ip.toneMappingEnabled = true; ip.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES; ip.exposure = 1.3; ip.contrast = 1.12; ip.vignetteEnabled = q.post; ip.vignetteWeight = 0.9; ip.vignetteColor = new Color4(0, 0, 0, 0); 
    sc.environmentTexture = new HDRCubeTexture(A('env.hdr'), sc, q.env, false, true, false, undefined, undefined, undefined, false, true); sc.environmentIntensity = 0.85;
    const th = 2 * Math.PI * (SUN_UV.u - 0.5), ph = Math.PI * SUN_UV.v, toSun = new Vector3(Math.cos(th) * Math.sin(ph), Math.cos(ph), Math.sin(th) * Math.sin(ph)); this.down = toSun.scale(-1);
    this.sun = new DirectionalLight('sun', this.down, sc); this.sun.intensity = 3.4; this.sun.diffuse = new Color3(1, 0.955, 0.87);
    this.cam = new FreeCamera('cam', new Vector3(0, 5, 0), sc); this.cam.inputs.clear(); this.cam.minZ = 0.12; this.cam.maxZ = 5200; this.cam.rotationQuaternion = new Quaternion();
    this.sky(q.sky); this.world = buildWorld(sc, track, line, { normals: q.normals, trees: q.trees, crowd: q.crowd, atlas: A(`models/crowd_${q.atlas}.webp`), post: q.post, fog: sc.fogDensity, tier: this.tier });
    this.bike = new BikeModel(sc, track, kit, { team: TEAMS[0], lods: [this.tier === 'high' ? 0 : 1], hero: true }); this.ghost = new BikeModel(sc, track, kit, { ghost: true, lods: [2] }); this.ghost.setEnabled(false);
    if (q.shadows) { const s = this.sun; s.autoUpdateExtends = false; s.autoCalcShadowZBounds = false; s.orthoLeft = -3.4; s.orthoRight = 3.4; s.orthoTop = 3.4; s.orthoBottom = -3.4; s.shadowMinZ = 1; s.shadowMaxZ = 40; const g = (this.shadow = new ShadowGenerator(q.shadows, s)); g.usePercentageCloserFiltering = true; g.bias = 0.004; g.normalBias = 0.01; g.darkness = 0.12; for (const m of this.bike.meshes) g.addShadowCaster(m, false); g.getShadowMap()!.refreshRate = 1; for (const m of this.bike.meshes) m.receiveShadows = this.tier === 'high'; } else for (const m of this.world.shadowReceivers) m.receiveShadows = false;
    if (q.post) { const p = (this.pipe = new DefaultRenderingPipeline('p', true, sc, [this.cam])); p.samples = q.msaa; p.fxaaEnabled = true; p.bloomEnabled = this.tier === 'high'; p.bloomThreshold = 0.92; p.bloomWeight = 0.22; p.bloomScale = 0.5; p.bloomKernel = 48; const b = (this.blur = new PostProcess('speed', 'apexSpeed', ['k', 'c'], null, 1, this.cam)); b.onApply = (e) => { e.setFloat('k', this.blurK); e.setFloat2('c', 0.5, 0.52); }; }
    this.smoke = this.particles(); this.debris = new Debris(sc, this.track, this.kit.mat(sc, 'parts'), () => this.bike.spareWheel()); this.weather = new Weather(sc, this.world, this.sun, this.puff(), { haze: HAZE, fog: sc.fogDensity, drops: { low: 900, medium: 2200, high: 4200 }[this.tier] }); this.makeShots();
    sc.onBeforeRenderObservable.add(() => {}); addEventListener('resize', () => { this.applyScale(); this.engine.resize(); });
  }
  private applyScale() { const d = Math.min(window.devicePixelRatio || 1, this.cfg.maxDpr) * this.cfg.scale * (this.dyn ?? 1); this.engine.setHardwareScalingLevel(1 / d); }
  /** Lowers render resolution in small steps if the frame budget is missed for a while. */
  /** Lowers resolution when frames run long and raises it again once they do not. Start-up hitches are ignored, and a level that proved too slow is retried only after a long wait. */
  private warm = 0; private good = 0; private wait = 5; private raisedAt = -1e9; private clock = 0;
  governor(dtMs: number, budget: number) {
    const dt = Math.min(dtMs, 60) / 1000; this.clock += dt; if ((this.warm += dt) < 4) return;
    const late = dtMs > budget * 1.18; this.slow = damp(this.slow, late ? 1 : 0, 1.2, dt); this.good = late ? Math.max(0, this.good - 0.5) : this.good + dt;
    if (this.slow > 0.8 && this.dyn > 0.6) { if (this.clock - this.raisedAt < 8) this.wait = Math.min(60, this.wait * 2); this.dyn = Math.max(0.6, this.dyn * 0.88); this.slow = 0.2; this.good = 0; this.applyScale(); }
    else if (this.good > this.wait && this.dyn < 1) { this.dyn = Math.min(1, this.dyn / 0.88); this.good = 0; this.raisedAt = this.clock; this.applyScale(); }
  }
  get renderScale() { return this.dyn; }
  private sky(file: string) {
    const N = 48, M = 24, pos: number[] = [], uv: number[] = [], idx: number[] = []; for (let j = 0; j <= M; j++) for (let i = 0; i <= N; i++) { const u = i / N, v = j / M, th = 2 * Math.PI * (u - 0.5), ph = Math.PI * v; pos.push(Math.cos(th) * Math.sin(ph), Math.cos(ph), Math.sin(th) * Math.sin(ph)); uv.push(u, 1 - v); if (i && j) { const a = j * (N + 1) + i; idx.push(a, a - 1, a - N - 2, a, a - N - 2, a - N - 1); } }
    const d = new VertexData(); d.positions = pos; d.uvs = uv; d.indices = idx; const m = new Mesh('sky', this.scene); d.applyToMesh(m); m.scaling.setAll(4200); m.infiniteDistance = true; m.applyFog = false; m.isPickable = false; m.alwaysSelectAsActiveMesh = true;
    const mat = new StandardMaterial('sky', this.scene); mat.backFaceCulling = false; mat.disableLighting = true; const t = new Texture(A(file), this.scene, true); mat.emissiveTexture = t; t.level = 1.25; mat.emissiveColor = Color3.Black(); mat.disableDepthWrite = true; m.material = mat; m.renderingGroupId = 0;
  }
  puff() {
    const tx = new DynamicTexture('puff', 64, this.scene, false), c = tx.getContext() as unknown as CanvasRenderingContext2D, g = c.createRadialGradient(32, 32, 2, 32, 32, 31); g.addColorStop(0, 'rgba(255,255,255,.7)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); tx.hasAlpha = true; tx.update(); return tx;
  }
  private particles() {
    const tx = this.puff(), p = new ParticleSystem('smoke', 620, this.scene); p.particleTexture = tx; p.blendMode = ParticleSystem.BLENDMODE_STANDARD; p.minLifeTime = 0.35; p.maxLifeTime = 1.3; p.minSize = 0.25; p.maxSize = 0.6; p.addSizeGradient(0, 0.3); p.addSizeGradient(1, 2.1); p.emitRate = 0; p.gravity = new Vector3(0, 0.7, 0); p.minEmitPower = 0.4; p.maxEmitPower = 1.5; p.emitter = new Vector3(); p.minEmitBox = new Vector3(-0.08, 0, -0.1); p.maxEmitBox = new Vector3(0.08, 0.05, 0.1); p.start(); return p;
  }
  /** Sparks and dust from knee sliders. One system serves whichever bikes are touching down. */
  private grind = 0; private touching: { p: Vector3; vx: number; vz: number; k: number }[] = []; private sparks: ParticleSystem | null = null;
  private slide(dt: number, st: BikeState) {
    if (!this.sparks) { const p = (this.sparks = new ParticleSystem('sparks', 420, this.scene)); p.particleTexture = this.puff(); p.blendMode = ParticleSystem.BLENDMODE_ADD; p.minLifeTime = 0.1; p.maxLifeTime = 0.42; p.minSize = 0.012; p.maxSize = 0.034; p.minScaleX = 0.5; p.maxScaleX = 1; p.minScaleY = 2.5; p.maxScaleY = 6; p.billboardMode = ParticleSystem.BILLBOARDMODE_STRETCHED; p.gravity = new Vector3(0, -6, 0); p.color1 = new Color4(1, 0.82, 0.42, 1); p.color2 = new Color4(1, 0.5, 0.14, 1); p.colorDead = new Color4(0.7, 0.12, 0, 0); p.minEmitPower = p.maxEmitPower = 1; p.updateSpeed = 1 / 60; p.emitter = new Vector3(); p.emitRate = 0; let q: { p: Vector3; vx: number; vz: number } | undefined; p.startPositionFunction = (_w, pos) => { q = this.touching[Math.floor(Math.random() * this.touching.length)]; if (q) { const b = Math.random() * 0.016; pos.set(q.p.x - q.vx * b, q.p.y, q.p.z - q.vz * b); } }; p.startDirectionFunction = (_w, dir) => { const k = 0.25 + Math.random() * 0.45, s = 2.4; dir.set((q?.vx ?? 0) * k + (Math.random() - 0.5) * s, 0.3 + Math.random() * 2.1, (q?.vz ?? 0) * k + (Math.random() - 0.5) * s); }; p.start(); }
    this.touching.length = 0; const add = (b: BikeModel, q: BikeState) => { if (b.scrape > 0.25 && !q.crash) this.touching.push({ p: b.slider, vx: Math.sin(q.yaw) * q.vx, vz: Math.cos(q.yaw) * q.vx, k: b.scrape }); }; add(this.bike, st); this.rivals.forEach((m, i) => { const q = this.field_[i]; if (q && m.root.isEnabled(false) && Math.hypot(q.x - this.cam.position.x, q.z - this.cam.position.z) < 70) add(m, q); }); this.sparks.emitRate = dt > 0 ? Math.min(900, this.touching.length * 260) : 0; this.sparks.updateSpeed = dt; this.grind = damp(this.grind, this.bike.scrape, 14, dt);
  }
  /** 0 to 1: the player's slider on the road, for the sound. */ get grinding() { return this.grind; } private field_: BikeState[] = [];
  private makeShots() {
    const t = this.track; for (const c of t.corners) { const outer = -c.dir, w = (s: number, n: number, h: number) => { const p = t.toWorld(s, n); return new Vector3(p.x, t.baseHeight(s, n) + h, p.z); }; const len = c.end - c.start;
      this.shots.push({ s0: c.start - 210, pos: w(c.start - 30, outer * (t.hw + 6.8), 2.6), kind: 'low' }, { s0: c.start - 15, pos: w(c.apex + len * 0.18, outer * (t.at(outer < 0 ? t.wallL : t.wallR, c.apex) + 2), 5.5), kind: 'pan' }, { s0: c.end - 5, pos: w(c.end + 75, c.dir * (t.hw + 4.6), 1.6), kind: 'low' }); }
    { const w = (s: number, n: number, h: number) => { const p = t.toWorld(s, n); return new Vector3(p.x, t.baseHeight(s, n) + h, p.z); }; this.shots.push({ s0: -230, pos: w(-70, -(t.hw + 5), 1.4), kind: 'low' }, { s0: -30, pos: w(75, -(t.hw + 6), 2.2), kind: 'pan' }, { s0: 125, pos: w(265, t.hw + 4, 1.3), kind: 'low' }); }
    this.shots = this.shots.map((s) => ({ ...s, s0: ((s.s0 % t.length) + t.length) % t.length })).sort((a, b) => a.s0 - b.s0); const kept: typeof this.shots = []; for (const s of this.shots) if (!kept.length || s.s0 - kept[kept.length - 1].s0 > 95) kept.push(s);
    // Boards, fences and spectators stand beyond the wall line: lift any camera that looks through them, and drop it if that is not enough.
    const blocked = (c: (typeof kept)[0], to: number) => { let bad = 0, n = 0; for (let s = c.s0; s < to; s += 12) { const b = t.toWorld(s, 0), y = t.baseHeight(s, 0) + 0.8; n++; for (let k = 1; k < 24; k++) { const u = k / 24, x = lerp(b.x, c.pos.x, u), z = lerp(b.z, c.pos.z, u), p = t.project(x, z, null), off = Math.abs(p.n) - t.at(p.n < 0 ? t.wallL : t.wallR, p.s); if (off > -0.6 && off < 14 && lerp(y, c.pos.y, u) < t.baseHeight(p.s, p.n) + 3.2) { bad++; break; } } } return bad / Math.max(1, n); };
    this.shots = kept.filter((c, i) => { const to = i + 1 < kept.length ? kept[i + 1].s0 : t.length; for (let k = 0; k < 5 && blocked(c, to) > 0.1; k++) c.pos.y += 2.2; return blocked(c, to) <= 0.34; });
  }
  cut() { this.first = true; this.shotI = -1; }
  /** Builds the rivals' bikes once, on the first race. Phones get the lightest models only. */
  field(n: number) {
    const touch = matchMedia('(pointer: coarse)').matches; while (this.rivals.length < n) { const m = new BikeModel(this.scene, this.track, this.kit, { team: TEAMS[this.rivals.length + 1], lods: touch || this.tier === 'low' ? [2] : [1, 2] }); if (this.shadow) for (const x of m.meshes) this.shadow.addShadowCaster(x, false); this.rivals.push(m); this.blobs.push(this.blob()); }
    this.rivals.forEach((m, i) => { m.setEnabled(i < n); this.blobs[i].setEnabled(i < n); });
    // One sharp shadow map follows the player; in a race it widens to take in the bikes around them.
    const s = this.sun, w = n ? 9.5 : 3.4; s.orthoLeft = -w; s.orthoRight = w; s.orthoTop = w; s.orthoBottom = -w; this.shadowAhead = n ? 4.5 : 0;
  }
  private shadowAhead = 0; private mine: Mesh | null = null; private blobMat: StandardMaterial | null = null;
  private blob() { if (!this.blobMat) { const m = (this.blobMat = new StandardMaterial('blob', this.scene)), tx = new DynamicTexture('blob', 64, this.scene, true), c = tx.getContext() as unknown as CanvasRenderingContext2D, g = c.createRadialGradient(32, 32, 4, 32, 32, 31); g.addColorStop(0, 'rgba(0,0,0,.85)'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); tx.hasAlpha = true; tx.update(); m.diffuseTexture = tx; m.useAlphaFromDiffuseTexture = true; m.diffuseColor = Color3.Black(); m.specularColor = Color3.Black(); m.disableLighting = true; m.emissiveColor = Color3.Black(); m.zOffset = -3; } const d = new VertexData(); d.positions = [-0.55, 0.03, -1.25, 0.55, 0.03, -1.25, -0.55, 0.03, 1.25, 0.55, 0.03, 1.25]; d.uvs = [0, 0, 1, 0, 0, 1, 1, 1]; d.indices = [0, 1, 2, 2, 1, 3]; d.normals = [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]; const m = new Mesh('blob', this.scene); d.applyToMesh(m); m.material = this.blobMat; m.isPickable = false; this.blobMat.backFaceCulling = false; return m; }
  /** Poses the rivals; far ones update their riders less often. */
  setRivals(st: BikeState[], dt: number, me: BikeState) { this.field_ = st; this.lying([me, ...st]); const c = this.cam.position; this.tick++; st.forEach((q, i) => { const m = this.rivals[i]; if (!m) return; const d = Math.hypot(q.x - c.x, q.z - c.z), vis = d < 700 && !this.gone[i]; m.setEnabled(vis); this.blobs[i].setEnabled(vis); if (!vis) return; m.lodFor(d * (this.cam.fov / 1.05)); if (d > 160 && (this.tick + i) % 3) { m.root.position.x = q.x; m.root.position.z = q.z; return; } m.update(q, d > 160 ? dt * 3 : dt, this.first); const b = this.blobs[i]; b.position.set(q.x - Math.cos(q.yaw) * 0.45 * q.lean * -1, m.groundY, q.z + Math.sin(q.yaw) * 0.45 * q.lean * -1); b.rotation.y = q.yaw; b.scaling.x = 1 + Math.abs(q.lean) * 0.7; }); }
  private tick = 0; /** Rivals whose bike has been cleared away. */ gone: boolean[] = [];
  /** Shows the wreckage of a race at a race time. */
  setWreck(pieces: Piece[], time: number) { this.debris.update(pieces, time); this.bike.setLost(lost(pieces, 0, time)); this.rivals.forEach((m, i) => m.setLost(lost(pieces, i + 1, time))); }
  /** Points the camera for the podium. */
  shoot(from: Vector3, to: Vector3, fov: number) { const f = to.subtract(from).normalize(), p = this.engine.getRenderWidth() < this.engine.getRenderHeight(); this.cam.position.copyFrom(from); Quaternion.RotationYawPitchRollToRef(Math.atan2(f.x, f.z), -Math.asin(f.y), 0, this.cam.rotationQuaternion!); this.cam.fov = p ? Math.min(1.5, fov * 1.75) : fov; this.cam.minZ = 0.1; this.blurK = 0; }
  /** Clears the track for the ceremony, and puts everything back after it. */
  ceremony(stars: BikeModel[] | null, at: Vector3, heads: number[] = []) { this.rivals.forEach((m, i) => { m.setEnabled(!!stars?.includes(m)); this.blobs[i].setEnabled(false); if (!stars) m.afoot(false); }); this.mine?.setEnabled(!stars); if (!stars) this.bike.afoot(false); this.bike.setEnabled(!stars || stars.includes(this.bike)); this.ghost.setEnabled(false); stars?.forEach((m, i) => m.afoot(true, heads[i])); this.smoke.emitRate = 0; if (this.sparks) this.sparks.emitRate = 0; if (stars) { const s = this.sun; s.orthoLeft = s.orthoBottom = -5.5; s.orthoRight = s.orthoTop = 5.5; s.position = at.add(new Vector3(0, 1.5, 0)).subtract(this.down.scale(18)); } this.first = true; }
  /** The surroundings while no bike is being followed. */
  idle(dt: number) { this.weather.update(dt, this.cam.position, [], false); this.world.marshals.update(dt); this.world.walls.update(dt, this.cam.position, this.cam.fov, []); this.world.crowd?.update(dt, this.hype); }

  update(st: BikeState, dt: number, mode: CamMode | 'cine' | 'orbit', shake: number) {
    const snap = this.first; this.t += dt; const b = this.bike; if (!this.field_.length) this.lying([st]); b.update(st, dt, this.first); { const o = (this.mine ??= this.blob()); o.position.set(st.x + Math.cos(st.yaw) * 0.3 * st.lean, b.groundY, st.z - Math.sin(st.yaw) * 0.3 * st.lean); o.rotation.y = st.yaw; o.scaling.x = 0.75 + Math.abs(st.lean) * 0.7; } const cam = this.cam, v = st.vx, sp = clamp(v / 92, 0, 1.1), helmet = mode === 'helmet' && !st.crash; b.setHelmetView(helmet);
    const portrait = this.engine.getRenderWidth() < this.engine.getRenderHeight(); let fov = 1, look: Vector3; const J = (f: number, a: number) => a * (Math.sin(this.t * f) + 0.6 * Math.sin(this.t * f * 2.37 + 1)) * shake;
    const shk = 0.35 * sp * sp + (st.kerb ? 1.5 : 0) + (st.brakeF > 0.3 ? 0.5 * sp : 0) + (Math.abs(st.n) > 9 && st.vx > 3 ? 2 : 0);
    let roll = 0; const course = st.yaw + Math.atan2(st.vy, Math.max(v, 5)) * 0.5, fx = Math.sin(course), fz = Math.cos(course); const setPose = (pos: Vector3, target: Vector3, r: number) => { cam.position.copyFrom(pos); const f = target.subtract(pos).normalize(); Quaternion.RotationYawPitchRollToRef(Math.atan2(f.x, f.z), -Math.asin(clamp(f.y, -1, 1)), r, cam.rotationQuaternion!); };
    if (helmet) {
      const h = b.eye, ahead = st.lean * 0.24, y = st.yaw + ahead; look = new Vector3(h.x + Math.sin(y) * 10, h.y - 2.5 + 10 * Math.sin(st.pitch * 0.6) - st.brakeF * 0.25, h.z + Math.cos(y) * 10); roll = -st.lean * 0.62; fov = lerp(1.2, 1.38, sp); setPose(new Vector3(h.x + J(47, 0.0022) * shk, h.y + J(61, 0.0035) * shk, h.z), look, roll); cam.minZ = 0.06;
    } else if (mode === 'cine') {
      let i = this.shots.length - 1; for (let k = 0; k < this.shots.length; k++) if (this.shots[k].s0 <= st.s) i = k; const s = this.shots[i]; if (i !== this.shotI) { this.shotI = i; this.first = true; } const tgt = new Vector3(st.x + fx * v * 0.04, b.groundY + 0.85, st.z + fz * v * 0.04), d = Vector3.Distance(tgt, s.pos); fov = clamp(2 * Math.atan((s.kind === 'low' ? 3.4 : 3.0) / d), 0.05, 0.85); if (this.first) this.fov = fov; const wob = 0.0025 * d; setPose(s.pos, tgt.add(new Vector3(Math.sin(this.t * 1.7) * wob, Math.sin(this.t * 2.3) * wob * 0.6, 0)), 0); cam.minZ = 0.3;
    } else if (mode === 'orbit') { const a = this.t * 0.22 + 2.2; setPose(new Vector3(st.x + Math.sin(a) * 3.1, b.groundY + 1.05 + 0.3 * Math.sin(this.t * 0.3), st.z + Math.cos(a) * 3.1), new Vector3(st.x, b.groundY + 0.68, st.z), 0); fov = 0.72; cam.minZ = 0.1; }
    else {
      const tail = mode === 'tail', dist = (tail ? 2.05 : 3.35) + (portrait ? 0.5 : 0), hgt = tail ? 1.18 : 1.62; if (this.first) { this.camFwd = course; this.lag = 0; this.roll = 0; } this.camFwd += loopDelta(course, this.camFwd, Math.PI * 2) * (1 - Math.exp(-(tail ? 16 : 9) * dt)); this.lag = damp(this.lag, clamp(st.ax * 0.028, -0.42, 0.32), 5, dt); this.roll = damp(this.roll, -st.lean * (tail ? 0.4 : 0.2), 8, dt);
      const D = dist + this.lag + sp * 0.35, sx = Math.sin(this.camFwd), cz = Math.cos(this.camFwd), side = st.lean * 0.34, pos = new Vector3(st.x - sx * D + cz * side + J(43, 0.004) * shk, 0, st.z - cz * D - sx * side), pr = this.track.project(pos.x, pos.z, st.i), gy = this.track.baseHeight(pr.s, pr.n); pos.y = Math.max(gy + 0.5, damp(this.first ? gy + hgt : this.camPos.y, lerp(gy, b.groundY, 0.6) + hgt, 14, dt)) + J(57, 0.005) * shk; this.camPos.copyFrom(pos);
      const la = 9 + sp * 9, p2 = this.track.frame(st.s + la), gy2 = lerp(b.groundY, p2.elev, 0.5); look = new Vector3(st.x + fx * la * 0.5 + cz * side * 0.5, lerp(b.groundY + 0.95, gy2 + 0.85, 0.5) + st.ax * 0.006, st.z + fz * la * 0.5 - sx * side * 0.5); fov = lerp(0.92, 1.24, sp) + (portrait ? 0.12 : 0); setPose(pos, look, this.roll); cam.minZ = 0.12;
    }
    this.fov = mode === 'cine' ? damp(this.fov, fov, 5, dt) : this.first ? fov : damp(this.fov, fov, 4, dt); cam.fov = this.fov; this.blurK = mode === 'cine' || mode === 'orbit' ? 0 : 0.11 * smoothstep(0.38, 1, sp) * clamp(shake * 1.4, 0, 1); this.first = false;
    this.weather.update(dt, cam.position, [{ p: b.rearContact, m: b, q: st }, ...this.field_.map((q, i) => ({ p: this.rivals[i]?.rearContact, m: this.rivals[i], q }))].filter((o) => o.p && !o.q.crash && o.m.root.isEnabled(false) && Math.hypot(o.q.x - cam.position.x, o.q.z - cam.position.z) < 90).map((o) => ({ p: o.p, vx: Math.sin(o.q.yaw) * o.q.vx, vz: Math.cos(o.q.yaw) * o.q.vx })), snap); this.world.marshals.update(dt);
    this.slide(dt, st); this.world.walls.update(dt, cam.position, cam.fov, this.field_.length && this.rivals.length ? [st, ...this.field_, ...this.bodies()] : [st, ...this.bodies()]);
    this.world.crowd?.update(dt, this.hype); const ah = mode === 'cine' || mode === 'orbit' ? 0 : this.shadowAhead; if (this.shadow) this.sun.position = new Vector3(st.x + fx * ah, b.groundY + 0.4, st.z + fz * ah).subtract(this.down.scale(18));
    const sf = this.track.surfaceAt(st.s, st.n), loose = (sf === 'gravel' || sf === 'grass') && v > 4, spin = st.slipR > 1.25 && v > 3 && !st.crash; (this.smoke.emitter as Vector3).copyFrom(st.crash ? new Vector3(st.x, b.groundY + 0.1, st.z) : b.rearContact); /* a bike on its side ploughs up far more than a tyre does, and drags the cloud along with it */ const plough = loose && !!st.crash, dx = st.vwx, dz = st.vwz; if (plough) { this.smoke.direction1.set(dx * 0.1 - 1.2, 0.5, dz * 0.1 - 1.2); this.smoke.direction2.set(dx * 0.5 + 1.2, sf === 'gravel' ? 2.6 : 1.2, dz * 0.5 + 1.2); } else { this.smoke.direction1.set(0, 1, 0); this.smoke.direction2.set(0, 1, 0); }
    this.smoke.emitRate = plough ? (sf === 'gravel' ? 30 : 12) * Math.min(14, v) : loose ? 90 : spin ? 70 : st.crash && v > 3 ? 60 : 0; const c = loose ? (sf === 'gravel' ? [0.72, 0.64, 0.5] : [0.5, 0.46, 0.32]) : [0.8, 0.8, 0.82]; this.smoke.color1 = new Color4(c[0], c[1], c[2], loose ? 0.42 : 0.26); this.smoke.color2 = new Color4(c[0] * 0.9, c[1] * 0.9, c[2] * 0.9, 0.2); this.smoke.colorDead = new Color4(c[0], c[1], c[2], 0);
  }
  /** Tells each fallen rider which bikes are around them. */
  private lying(st: BikeState[]) { st.forEach((q, i) => { const m = i ? this.rivals[i - 1] : this.bike; if (!m || !q.off) return; m.solids = st.filter((o) => Math.hypot(o.x - q.bx, o.z - q.bz) < 5 && (o !== q || q.off > 0.35)).map((o) => { const flat = Math.abs(Math.sin(o.lean)), fx = Math.sin(o.yaw), fz = Math.cos(o.yaw), k = 0.5 * Math.sin(o.lean); return { x: o.x + fz * k, z: o.z - fx * k, y: this.track.heightAt(o.s, o.n) + 0.6 - 0.34 * flat, fx, fz, half: 0.75, r: 0.24 }; }); }); }
  /** Fallen riders, who also move whatever they slide into. */
  private bodies(): (WallBike | null)[] { return [this.bike, ...this.rivals.slice(0, this.field_.length)].map((m) => (m.fall && !m.fall.asleep && m.root.isEnabled(false) ? { x: m.fall.x, z: m.fall.z, yaw: m.root.rotation.y, ...m.fall.place, crash: 1, vx: m.fall.speed } : null)); }
  setGhost(st: BikeState | null, dt: number, me: BikeState) { const near = st ? Math.hypot(st.x - me.x, st.z - me.z) : 0; this.ghost.setEnabled(!!st && near > 1.4 && near < 400); if (st) this.ghost.update(st, dt); }
  render() { this.scene.render(); }
  async ready() { for (let k = 0; k < 400; k++) { if (this.scene.isReady()) return; await new Promise((r) => setTimeout(r, 25)); } console.warn('scene not fully ready after 10 s; starting anyway'); }
}
