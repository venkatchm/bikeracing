/** Builds Valdoro's visible world from the same Track the physics uses, so what you see is what the tyres feel. */
import { CREW_A, CREW_B, PitWall } from './crew.ts';
import type { Scene } from '@babylonjs/core/scene';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Matrix, Quaternion, Vector3, Vector4 } from '@babylonjs/core/Maths/math.vector';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import { KERB_W, PIT, RUNOFF_W, type Track } from '../sim/track.ts';
import { clamp, lerp, makeRng, mod, smoothstep } from '../sim/math.ts';
import { Crowd, type Spot } from './crowd.ts';
import { bannerSheet, galleries } from './fans.ts';
import { Walls } from './walls.ts';
import { Marshals } from './flags.ts';
import type { RaceLine } from '../sim/raceline.ts';
import * as T from './canvasTex.ts';

export const A = (f: string) => `${import.meta.env.BASE_URL}assets/${f}`;
/** Sun direction taken from the brightest pixel of the sky photograph (47 degrees up). */
export const SUN_UV = { u: 0.6045, v: 0.2365 };
export const HAZE = new Color3(0.60, 0.66, 0.76);
export interface World { shadowReceivers: Mesh[]; guide: Guide; groundAt: (x: number, z: number) => number; crowd: Crowd | null; walls: Walls; pits: PitWall; marshals: Marshals; /** Darkens and polishes the road, 0 dry to 1 soaked. */ soak: (wet: number) => void; /** Start lamps: how many are red. */ lamps: (n: number) => void }
type V3 = [number, number, number];

const noise2 = (() => { const r = makeRng(77), g = Array.from({ length: 4096 }, () => r()); const at = (x: number, y: number) => g[(mod(x, 64) * 64 + mod(y, 64)) | 0]; return (x: number, y: number) => { const i = Math.floor(x), j = Math.floor(y), u = smoothstep(0, 1, x - i), v = smoothstep(0, 1, y - j); return lerp(lerp(at(i, j), at(i + 1, j), u), lerp(at(i, j + 1), at(i + 1, j + 1), u), v); }; })();

export function buildWorld(scene: Scene, t: Track, line: RaceLine, q: { normals: boolean; trees: number; crowd: number; atlas: string; post: boolean; fog: number; tier: 'low' | 'medium' | 'high' }): World {
  const L = t.length, recv: Mesh[] = [];
  const pbr = (name: string, map: string | null, o: { rough?: number; tint?: Color3; nor?: string; scaleN?: number } = {}) => {
    const m = new PBRMaterial(name, scene); m.metallic = 0; m.roughness = o.rough ?? 0.95; m.albedoColor = o.tint ?? Color3.White();
    if (map) { const x = new Texture(A(map), scene); x.anisotropicFilteringLevel = 8; m.albedoTexture = x; }
    if (o.nor && q.normals) { const n = new Texture(A(o.nor), scene); n.anisotropicFilteringLevel = 4; n.level = o.scaleN ?? 1; m.bumpTexture = n; }
    m.environmentIntensity = 0.75; return m;
  };
  const asphalt = pbr('asphalt', 'asphalt.jpg', { rough: 0.82, tint: new Color3(5.7, 6.9, 7.7), nor: 'asphalt_n.jpg', scaleN: 0.7 });
  const runoff = pbr('runoff', 'asphalt.jpg', { rough: 0.85, tint: new Color3(2.2, 8.2, 7.6), nor: 'asphalt_n.jpg', scaleN: 0.5 });
  const grass = pbr('grass', 'grass.jpg', { rough: 1, tint: new Color3(0.72, 0.95, 0.62) });
  const gravel = pbr('gravel', 'gravel.jpg', { rough: 1, tint: new Color3(1.05, 0.95, 0.78), nor: 'gravel_n.jpg' });
  const paint = pbr('paint', null, { rough: 0.6, tint: new Color3(0.86, 0.85, 0.82) }); paint.zOffset = -2;
  const canvasMat = (name: string, tx: Texture, rough = 0.7, two = false) => { const m = pbr(name, null, { rough }); m.albedoTexture = tx; if (tx.hasAlpha) { m.transparencyMode = 1; m.alphaCutOff = 0.35; } if (two) { m.backFaceCulling = false; m.twoSidedLighting = true; } return m; };
  const kerbM = canvasMat('kerb', T.kerb(scene), 0.6), boardM = canvasMat('boards', T.boards(scene), 0.55, true), fenceM = canvasMat('fence', T.fence(scene), 0.6, true);
  const garageM = canvasMat('garage', T.garage(scene), 0.55, true);
  const conc = pbr('concrete', null, { rough: 0.9, tint: new Color3(0.6, 0.59, 0.56) }), steel = pbr('steel', null, { rough: 0.45, tint: new Color3(0.72, 0.73, 0.74) }), dark = pbr('dark', null, { rough: 0.6, tint: new Color3(0.05, 0.055, 0.065) });
  const petrol = pbr('petrol', null, { rough: 0.5, tint: Color3.FromHexString(T.PAL.petrol).toLinearSpace() }), white = pbr('white', null, { rough: 0.6, tint: new Color3(0.82, 0.8, 0.76) });
  for (const m of [conc, steel, white, petrol]) { m.backFaceCulling = false; m.twoSidedLighting = true; }

  // ---- mesh helpers
  const finish = (name: string, pos: number[], idx: number[], uv: number[], col: number[] | null, mat: PBRMaterial, up = true) => {
    const nor: number[] = []; VertexData.ComputeNormals(pos, idx, nor);
    if (up) { let s = 0; for (let i = 1; i < nor.length; i += 3) s += nor[i]; if (s < 0) { for (let i = 0; i < idx.length; i += 3) [idx[i], idx[i + 1]] = [idx[i + 1], idx[i]]; for (let i = 0; i < nor.length; i++) nor[i] = -nor[i]; } }
    const d = new VertexData(); d.positions = pos; d.indices = idx; d.normals = nor; d.uvs = uv; if (col) d.colors = col;
    const m = new Mesh(name, scene); d.applyToMesh(m); m.material = mat; m.freezeWorldMatrix(); m.isPickable = false; m.doNotSyncBoundingInfo = true; return m;
  };
  /** Lofts columns of [lateral offset, height above surface] along the lap, in culling-friendly chunks. */
  const strip = (name: string, s0: number, s1: number, step: number, cols: (s: number) => [number, number][] | null, uvOf: (s: number, n: number, c: number) => [number, number], mat: PBRMaterial, o: { color?: (s: number, n: number) => V3; receive?: boolean; up?: boolean; chunk?: number } = {}) => {
    const chunk = o.chunk ?? 420;
    for (let a = s0; a < s1 - 0.01; a += chunk) {
      const b = Math.min(s1, a + chunk), n = Math.max(1, Math.round((b - a) / step)), pos: number[] = [], idx: number[] = [], uv: number[] = [], col: number[] = []; let prev = -1, w = 0;
      for (let i = 0; i <= n; i++) {
        const s = lerp(a, b, i / n), c = cols(s); if (!c) { prev = -1; continue; }
        const base = pos.length / 3, f = t.frame(s); w = c.length;
        c.forEach(([off, dy], k) => {
          pos.push(f.x + Math.cos(f.heading) * off, t.baseHeight(s, off) + dy, f.z - Math.sin(f.heading) * off); uv.push(...uvOf(s, off, k));
          if (o.color) { const [r, g, bl] = o.color(s, off); col.push(r, g, bl, 1); }
          if (k && prev >= 0) idx.push(prev + k - 1, prev + k, base + k - 1, prev + k, base + k, base + k - 1);
        }); prev = base;
      }
      if (idx.length) { const m = finish(name, pos, idx, uv, o.color ? col : null, mat, o.up ?? true); if (o.receive) { m.receiveShadows = true; recv.push(m); } }
    }
  };
  const span = (a: number, b: number, k: number): number[] => Array.from({ length: k + 1 }, (_, i) => lerp(a, b, i / k));
  const flat = (a: number, b: number, k: number, dy = 0): [number, number][] => span(a, b, k).map((n) => [n, dy]);
  const worldUV = (scale: number) => (s: number, n: number): [number, number] => [n / scale, s / scale];

  // ---- road: rubbered racing line, patches and joints as vertex tint
  const BRIDGE = 1880, sunShade = (s: number) => { const d = Math.min(Math.abs(t.rel(s - BRIDGE)), Math.abs(t.rel(s)) + 1.5); return 1 - 0.45 * smoothstep(5.5, 3, d); };
  strip('road', 0, L, 2, () => flat(-t.hw, t.hw, 16), worldUV(3.4), asphalt, { receive: true, color: (s, n) => {
    const ln = t.at(line.n, s), k = Math.min(1, Math.abs(t.at(line.curv, s)) * 60 + (line.brake[Math.floor(mod(s, L) / t.ds) % t.count] ? 0.55 : 0)), d = Math.abs(n - ln);
    let v = 1 - (0.2 + 0.34 * k) * Math.exp(-((d / 1.5) ** 2)); v *= 0.93 + 0.14 * noise2(s / 46, n / 9 + 7); if (Math.abs(n) > t.hw - 1) v *= 1.06; if (noise2(Math.floor(s / 90), 3.5) > 0.72) v *= 0.9;
    v *= sunShade(s); return [v, v, v * 0.995];
  } });
  for (const sgn of [-1, 1]) strip('edge', 0, L, 2, () => flat(sgn * (t.hw - 0.32), sgn * (t.hw - 0.14), 1, 0.004), worldUV(1), paint);
  // ---- kerbs, painted verge, grass, gravel
  for (const sgn of [-1, 1]) {
    const K = sgn < 0 ? t.kerbL : t.kerbR, GR = sgn < 0 ? t.gravL : t.gravR, W = sgn < 0 ? t.wallL : t.wallR, e = t.hw;
    strip('kerb', 0, L, 1, (s) => { const k = t.at(K, s); return k < 0.02 ? null : span(0, KERB_W, 5).map((d) => [sgn * (e + d), k * 0.03 * Math.sin((Math.PI * d) / KERB_W) + 0.006] as [number, number]); }, (s, _n, c) => [s / 3, c / 5], kerbM, { receive: true });
    strip('verge', 0, L, 2, () => flat(sgn * e, sgn * (e + KERB_W + RUNOFF_W), 2, -0.004), worldUV(5), runoff, { receive: true, color: (s, n) => { const v = 0.8 + 0.3 * noise2(s / 20, n + 30); return [v, v, v]; } });
    const macro = (s: number, n: number): V3 => { const a = noise2(s / 28 + 9, n / 11), b = noise2(s / 7, n / 5 + 40); const v = 0.72 + 0.34 * a + 0.14 * b; return [v * (1.02 + 0.25 * a), v, v * 0.92]; };
    strip('grass', 0, L, 4, (s) => { const w = t.at(W, s), p = sgn > 0 ? t.pitCentre(t.rel(s)) : null; const from = e + KERB_W + RUNOFF_W; if (p !== null && t.rel(s) > PIT.wallA && t.rel(s) < PIT.wallB) return flat(from, PIT.wallN, 3, -0.006); return span(from, w + 26, 8).map((n) => { const x = clamp((n - w) / 26, 0, 1); const f = t.toWorld(s, sgn * n); return [sgn * n, x > 0 ? (terrain(f.x, f.z) - t.baseHeight(s, sgn * n)) * smoothstep(0, 1, x) - 0.006 : -0.006] as [number, number]; }); }, worldUV(7), grass, { receive: true, color: macro });
    strip('gravel', 0, L, 2, (s) => { const g = t.at(GR, s); if (g < 0.03) return null; const w = t.at(W, s) - 1.6, a = e + 7 - 0.4 * noise2(s / 5, 2), b = lerp(a + 0.1, w, smoothstep(0, 1, g)); return span(a, b, 4).map((n, i) => [sgn * n, i === 0 || i === 4 ? 0 : 0.03] as [number, number]); }, worldUV(4), gravel, { receive: true, color: (s, n) => { const v = 0.85 + 0.25 * noise2(s / 9, n / 4); return [v, v, v]; } });
    // ---- barriers: sponsor boards on straights, tyre walls where bikes arrive fast
    const inPit = (s: number) => sgn > 0 && t.rel(s) > PIT.wallA - 4 && t.rel(s) < PIT.wallB + 4;
    // The tyres and foam blocks are in walls.ts; behind the tyres stands a fixed sponsor board.
    strip('board', 0, L, 2, (s) => inPit(s) || t.wallKind(s, sgn) !== 'tyres' ? null : [[sgn * (t.at(W, s) + 0.3), 0], [sgn * (t.at(W, s) + 0.3), 1.25]], (s, _n, c) => [(-sgn * s) / 52, c], boardM, { up: false });
    strip('fence', 0, L, 4, (s) => { const r = t.rel(s); const stand = (r > -260 && r < 420 && sgn < 0) || t.at(GR, s) > 0.5; return !stand ? null : [[sgn * (t.at(W, s) + 0.9), 0.9], [sgn * (t.at(W, s) + 0.9), 3.6]]; }, (s, _n, c) => [s / 2.7, c], fenceM, { up: false });
  }

  // ---- start line, grid, pit complex
  strip('startline', -0.8, 0.8, 0.8, () => flat(-t.hw, t.hw, 2, 0.006), (s, n) => [n / 6.5, (s + 0.8) / 1.6], Object.assign(canvasMat('chk', T.checker(scene), 0.7), { zOffset: -3 }));
  for (let k = 0; k < 18; k++) { const s = -8 - k * 6, n = [-4, 0, 4][k % 3]; strip('grid', s, s + 0.14, 0.14, () => flat(n - 0.8, n + 0.8, 1, 0.005), worldUV(1), paint); for (const e of [-0.8, 0.68]) strip('grid', s - 1.2, s, 1.2, () => flat(n + e, n + e + 0.12, 1, 0.005), worldUV(1), paint); }
  strip('pitlane', PIT.entryA, PIT.exitB, 3, (s) => { const c = t.pitCentre(s)!; const wide = s > PIT.wallA && s < PIT.wallB; const a = Math.max(t.hw + 0.05, c - PIT.laneHalf), b = wide ? PIT.garageN + 0.5 : c + PIT.laneHalf; return b - a < 0.2 ? null : flat(a, b, 3, 0.012); }, worldUV(5), asphalt, { receive: true, color: (s, n) => { const v = 0.95 + 0.15 * noise2(s / 14, n / 5); return [v, v, v]; } });
  for (const d of [-PIT.laneHalf + 0.3, PIT.laneHalf - 0.5]) strip('pitline', PIT.entryB, PIT.exitB - 30, 3, (s) => { const n = t.pitCentre(s)! + d; return n < t.hw + 0.4 ? null : flat(n, n + 0.14, 1, 0.02); }, worldUV(1), paint);
  strip('pitwall', PIT.wallA, PIT.wallB, 6, () => [[PIT.wallN - 0.3, 0], [PIT.wallN - 0.3, 1.1], [PIT.wallN + 0.3, 1.1], [PIT.wallN + 0.3, 0]], (s, _n, c) => [(c < 2 ? -s : s) / 44, c === 1 || c === 2 ? 1 : 0], boardM, { up: false });
  strip('pitfence', PIT.wallA, PIT.wallB, 6, (s) => s > CREW_A - 3 && s < CREW_B + 3 ? null : [[PIT.wallN, 1.1], [PIT.wallN, 2.6]], (s, _n, c) => [s / 2.7, c], fenceM, { up: false });
  strip('garages', PIT.wallA + 5, PIT.wallB - 25, 10, () => [[PIT.garageN + 0.6, 0], [PIT.garageN + 0.6, 9]], (s, _n, c) => [-s / 26, c], garageM, { up: false });
  strip('pitroof', PIT.wallA + 3, PIT.wallB - 23, 10, () => [[PIT.garageN - 2.4, 9.0], [PIT.garageN - 2.4, 9.5], [PIT.garageN + 14, 9.9], [PIT.garageN + 14, 0]], worldUV(4), white, { up: false });
  const at = (m: Mesh, s: number, n: number, dy: number, yaw = 0) => { const w = t.toWorld(s, n); m.position.set(w.x, t.baseHeight(s, n) + dy, w.z); m.rotation.y = w.heading + yaw; m.isPickable = false; m.freezeWorldMatrix(); return m; };
  const box = (s: number, n: number, dy: number, sz: V3, mat: PBRMaterial, yaw = 0) => { const m = CreateBox('box', { width: sz[0], height: sz[1], depth: sz[2] }, scene); m.material = mat; return at(m, s, n, dy, yaw); };
  for (const s of [PIT.wallA + 5, PIT.wallB - 25]) box(s, PIT.garageN + 7.4, 4.8, [14, 9.6, 0.5], white);
  // race control tower
  box(-120, PIT.garageN + 9, 9, [9, 18, 12], white); box(-120, PIT.garageN + 8.4, 19.5, [12, 4, 15], dark); box(-120, PIT.garageN + 8.4, 21.8, [13, 0.6, 16], petrol);
  /** Gantry spanning the road, with a readable banner both ways. */
  const gantry = (s: number, name: string, legs: [number, number], y: number) => {
    const w = legs[1] - legs[0], mid = (legs[0] + legs[1]) / 2, bm = canvasMat('ban' + name, T.banner(scene, name), 0.5);
    for (const n of legs) box(s, n, y / 2, [0.6, y + 1.8, 0.6], steel); box(s, mid, y + 1, [w, 2.0, 1.1], dark);
    for (const f of [-1, 1]) { const m = CreateBox('banner', { width: w - 1, height: 1.7, depth: 0.05, wrap: true }, scene); m.material = bm; at(m, s + f * 0.6, mid, y + 1, f < 0 ? 0 : Math.PI); }
  };
  gantry(0, 'VALDORO  ·  APEX LINE', [-9.5, 11.4], 6.2); gantry(BRIDGE, 'HALVORN  ·  HALVORN', [-15, 15], 6.4);
  const lampOff = pbr('lampOff', null, { tint: new Color3(0.03, 0.02, 0.02), rough: 0.4 }), lampOn = pbr('lampOn', null, { tint: new Color3(0.3, 0, 0), rough: 0.4 }); lampOn.emissiveColor = new Color3(3.2, 0.06, 0.03); box(-0.75, 0, 4.72, [5.6, 0.95, 0.2], dark); const lampSets = [0, 1, 2, 3, 4].map((k) => [0, 1].map((j) => { const m = CreateSphere('lamp', { diameter: 0.38, segments: 10 }, scene); m.material = lampOff; return at(m, -0.9, -2.1 + k * 1.05, 4.94 - j * 0.44); }));
  const lamps = (n: number) => lampSets.forEach((a, k) => a.forEach((m) => { m.material = k < n ? lampOn : lampOff; }));

  // ---- grandstands: real stepped tiers with seated crowds
  const cr = makeRng(97), seats: Spot[][] = [], lawn: Spot[] = [], spans: [number, number, number][] = [], fanM = canvasMat('fanbanners', bannerSheet(scene), 0.6, true);
  const stand = (s0: number, s1: number, side: number, gap: number, rows: number, order: number[]) => {
    spans.push([s0, s1, side]); const halls = galleries(s0, s1, order), whose = (s: number) => halls.find((g) => s < g.s1)?.team ?? order[order.length - 1];
    const inner = (s: number) => t.at(side < 0 ? t.wallL : t.wallR, s) + gap, tier: [number, number][] = []; for (let r = 0; r < rows; r++) tier.push([r * 0.95, 1.6 + r * 0.55], [r * 0.95 + 0.95, 1.6 + r * 0.55]);
    const g = 0; strip('standfront', s0, s1, 6, (s) => [[side * inner(s), -1], [side * inner(s), 1.6]], (s, _n, c) => [(-side * s) / 44, c], boardM, { up: false });
    strip('tiers', s0, s1, 6, (s) => tier.map(([d, y]) => [side * (inner(s) + d), y + g]), worldUV(3), conc, { up: false });
if (q.crowd) { const set: Spot[] = []; for (let s = s0 + 1.2; s < s1 - 1; s += 0.62) for (let r = 0; r < rows; r++) { if (cr() < 0.1 || Math.abs(((s - s0) % 24) - 12) < 0.7) continue; const n = side * (inner(s) + r * 0.95 + 0.45 + 0.2 * cr()), w = t.toWorld(s + cr() * 0.3, n); set.push({ x: w.x, y: t.baseHeight(s, n) + 1.6 + r * 0.55, z: w.z, yaw: w.heading - side * 1.5708 + (cr() - 0.5) * 0.7, team: cr() < 0.86 ? whose(s) : undefined }); } seats.push(set); }
    const top = 1.6 + rows * 0.55, back = rows * 0.95; strip('roof', s0 - 1, s1 + 1, 6, (s) => [[side * (inner(s) - 0.5), top + 5.2], [side * (inner(s) + back + 1.5), top + 3.4], [side * (inner(s) + back + 1.5), top + 3.0], [side * (inner(s) - 0.5), top + 4.95]], worldUV(4), white, { up: false });
    // Each gallery's banner hangs from the roof edge, and a second one lies over the front wall.
    for (const g of halls) for (const [y0, y1, off, wide] of [[top + 3.3, top + 5.0, -0.62, 0.62], [0.1, 1.5, -0.06, 0.8]]) { const mid = (g.s0 + g.s1) / 2, w = Math.min(y0 > 3 ? 17 : 15, (g.s1 - g.s0) * wide) / 2, v0 = 1 - (g.team + 0.985) / 10, v1 = 1 - (g.team + 0.015) / 10; strip('fanbanner', mid - w, mid + w, 2, (s) => [[side * (inner(s) + off), y0], [side * (inner(s) + off), y1]], (s, _n, c) => { const u = (s - mid + w) / (2 * w); return [side < 0 ? u : 1 - u, c ? v1 : v0]; }, fanM, { up: false }); }
    strip('standback', s0, s1, 6, (s) => [[side * (inner(s) + back + 0.4), -2], [side * (inner(s) + back + 0.4), top + 1.2]], worldUV(4), petrol, { up: false });
    for (let s = s0; s <= s1 + 0.1; s += (s1 - s0) / Math.round((s1 - s0) / 12)) box(s, side * (inner(s) + back + 0.8), (top + 3.4) / 2, [0.35, top + 3.4, 0.35], steel);
  };
  // Every rider has a gallery on the main straight, the player's first past the start line, and more at the corners.
  stand(-210, -20, -1, 5, 16, [6, 7, 8, 9]); stand(20, 260, -1, 5, 16, [0, 1, 2, 3, 4, 5]); { const c = t.corners; stand(c[0].start + 20, c[0].end - 6, -1, 6, 11, [1, 0, 2]); stand(c[5].start + 6, c[5].end, -1, 6, 11, [9, 4]); stand(c[9].start + 10, c[9].end - 8, 1, 6, 9, [5, 6, 3]); stand(c[2].start + 30, c[2].end - 40, -1, 6, 9, [7, 0, 8]); }

  // ---- braking boards, marshal posts, camera towers
  const bk = (['300', '200', '100', '50'] as const).map((n) => [+n, canvasMat('bb' + n, T.board(scene, n, T.PAL.white, T.PAL.ink), 0.6)] as const);
  for (const c of t.corners) { const i = Math.floor(mod(c.start - 40, L) / t.ds); if (!hardStop(line, t, c.start)) continue; for (const [d, m] of bk) { const s = c.start - d; const m2 = CreateBox('bb', { width: 1.1, height: 1.1, depth: 0.06, faceUV: [new Vector4(0.12, 0.12, 0.13, 0.13), ...Array.from({ length: 5 }, () => new Vector4(0, 0, 1, 1))] }, scene); m2.material = m; at(m2, s, (c.dir > 0 ? -1 : 1) * (t.hw + 4.4), 1.25); box(s, (c.dir > 0 ? -1 : 1) * (t.hw + 4.4), 0.35, [0.08, 0.7, 0.05], steel); } void i; }
  const posts: { s: number; side: number }[] = []; for (let s = 220; s < L; s += 330) { const side = t.at(t.curv, s) > 0 ? -1 : 1, w = t.at(side < 0 ? t.wallL : t.wallR, s) + 2.4; if (t.rel(s) > PIT.entryA && t.rel(s) < PIT.exitB && side > 0) continue; posts.push({ s: s + 2.6, side }); box(s, side * w, 1.4, [2, 2.8, 2.4], white); box(s, side * w, 2.9, [2.5, 0.15, 3], petrol); box(s, side * (w - 1.1), 1.9, [0.1, 0.7, 1.4], dark); }

  // ---- terrain: follows the circuit nearby, rises into hills beyond
  function terrain(x: number, z: number) {
    let wsum = 0, h = 0, near = 1e9; for (let i = 0; i < t.count; i += 14) { const d2 = (x - t.x[i]) ** 2 + (z - t.z[i]) ** 2, w = 1 / (d2 * d2 + 1e4); wsum += w; h += w * t.elev[i]; if (d2 < near) near = d2; }
    const d = Math.sqrt(near), far = smoothstep(70, 900, d); return h / wsum - 2.2 * smoothstep(0, 40, d) + far * (18 + 150 * noise2(x / 520 + 5, z / 520 + 3) * far + 34 * noise2(x / 150, z / 150)) + smoothstep(50, 160, d) * 7 * (noise2(x / 70, z / 70) - 0.35);
  }
  {
    const N = 120, cx = (Math.min(...t.x) + Math.max(...t.x)) / 2, cz = (Math.min(...t.z) + Math.max(...t.z)) / 2, R = 2600, pos: number[] = [], idx: number[] = [], uv: number[] = [], col: number[] = [];
    const g = (i: number) => { const u = (i / N) * 2 - 1; return R * (0.42 * u + 0.58 * u * u * u); };
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
      const x = cx + g(i), z = cz + g(j); let y = terrain(x, z); const p = t.project(x, z, null); const w = t.at(p.n < 0 ? t.wallL : t.wallR, p.s); if (Math.abs(p.n) < w + 45) y = Math.min(y, t.at(t.elev, p.s) - 2) - 3.5 * smoothstep(w + 45, w + 18, Math.abs(p.n));
      pos.push(x, y, z); uv.push(x / 41, z / 41); const v = 0.42 + 0.34 * noise2(x / 60, z / 60) + 0.3 * noise2(x / 17, z / 17) + 0.16 * noise2(x / 330, z / 330), f = noise2(x / 210 + 20, z / 210); col.push(v * (0.95 + 0.4 * f), v, v * (0.75 + 0.1 * f), 1);
      if (i && j) { const a = j * (N + 1) + i; idx.push(a - 1, a, a - N - 2, a, a - N - 1, a - N - 2); }
    }
    finish('terrain', pos, idx, uv, col, grass);
  }

  // ---- olive and carob trees: photo-scanned models baked to crossed cards
  const r = makeRng(42), mats = ['tree_a.png', 'tree_b.png', 'tree_c.png'].map((f) => { const m = new StandardMaterial(f, scene), x = new Texture(A(f), scene); x.hasAlpha = true; x.level = 2.1; m.diffuseTexture = x; m.useAlphaFromDiffuseTexture = true; m.transparencyMode = 1; m.alphaCutOff = 0.4; m.backFaceCulling = false; m.specularColor = Color3.Black(); m.emissiveColor = new Color3(0.62, 0.66, 0.55); m.diffuseColor = new Color3(0.55, 0.55, 0.5); return m; });
  const inst: Matrix[][] = [[], [], []], disc: Matrix[] = [];
  for (let k = 0, n = 0; k < q.trees * 6 && n < q.trees; k++) {
    const s = r() * L, side = r() < 0.5 ? -1 : 1, w = t.at(side < 0 ? t.wallL : t.wallR, s), off = side * (w + 9 + r() * r() * 190), p = t.toWorld(s, off); if (noise2(p.x / 45, p.z / 45) < 0.5) continue;
    const rel = t.rel(s); if (rel > -430 && rel < 460 && Math.abs(off) < 75) continue; if (t.corners.some((c) => s > c.start - 30 && s < c.end + 30) && Math.abs(off) < w + 26) continue;
    const pr = t.project(p.x, p.z, null); if (Math.abs(pr.n) < t.at(pr.n < 0 ? t.wallL : t.wallR, pr.s) + 7) continue;
    const near = clamp((Math.abs(pr.n) - t.at(pr.n < 0 ? t.wallL : t.wallR, pr.s)) / 26, 0, 1), y = lerp(t.baseHeight(pr.s, pr.n), terrain(p.x, p.z), smoothstep(0, 1, near)) - 0.15, h = 6.5 + r() * 5;
    const m = Math.floor(r() * 3); inst[m].push(Matrix.Compose(new Vector3(h, h, h), Quaternion.RotationYawPitchRoll(r() * 6.28, 0, 0), new Vector3(p.x, y, p.z))); disc.push(Matrix.Compose(new Vector3(h * 0.8, 1, h * 0.8), Quaternion.Identity(), new Vector3(p.x + h * 0.12, y + 0.3, p.z))); n++;
  }
  for (let k = 0; k < q.trees * 5; k++) { const a = r() * 6.283, d = 260 + r() * 1250, x = d * Math.cos(a) + 420, z = d * Math.sin(a); if (noise2(x / 130 + 3, z / 130) < 0.52) continue; const pr = t.project(x, z, null); if (Math.abs(pr.n) < 95) continue; const h = 8 + r() * 7; inst[Math.floor(r() * 3)].push(Matrix.Compose(new Vector3(h * 1.25, h, h * 1.25), Quaternion.RotationYawPitchRoll(r() * 6.28, 0, 0), new Vector3(x, terrain(x, z) - 1.4, z))); }
  mats.forEach((m, i) => { const pos: number[] = [], idx: number[] = [], uv: number[] = [], nor: number[] = []; for (let c = 0; c < 2; c++) { const a = (c * Math.PI) / 2, x = Math.cos(a) / 2, z = Math.sin(a) / 2, b = pos.length / 3; pos.push(-x, 0, -z, x, 0, z, x, 1, z, -x, 1, -z); uv.push(0, 0, 1, 0, 1, 1, 0, 1); for (let q2 = 0; q2 < 4; q2++) nor.push(0, 1, 0); idx.push(b, b + 1, b + 2, b, b + 2, b + 3); } const d = new VertexData(); d.positions = pos; d.indices = idx; d.uvs = uv; d.normals = nor; const mesh = new Mesh('tree' + i, scene); d.applyToMesh(mesh); mesh.material = m; mesh.isPickable = false; if (inst[i].length) mesh.thinInstanceAdd(inst[i]); });

  // ---- spectators on the grass banks behind the fences, thickest at the corners
  if (q.crowd) for (let s = 0; s < L; s += 0.55) for (const side of [-1, 1]) {
    const rel = t.rel(s); if ((side > 0 && rel > PIT.entryA - 20 && rel < PIT.exitB + 30) || spans.some(([a, b, k]) => k === side && mod(s - a + 8, L) < b - a + 16)) continue;
    const bend = t.corners.some((c) => s > c.start - 60 && s < c.end + 50 && side === -c.dir), clump = noise2(s / 26 + (side > 0 ? 50 : 0), 3.3); if (cr() > (bend ? 1.5 : 0.75) * smoothstep(0.42, 0.72, clump)) continue;
    for (let j = 0, m = bend ? 2 : 1; j < m; j++) { const w = t.at(side < 0 ? t.wallL : t.wallR, s), n = side * (w + 2.3 + cr() * (bend ? 9 : 5)), p = t.toWorld(s + cr() - 0.5, n), pr = t.project(p.x, p.z, null); if (Math.abs(pr.n) < t.at(pr.n < 0 ? t.wallL : t.wallR, pr.s) + 1.8) continue; const x = clamp((Math.abs(n) - w) / 26, 0, 1), y = t.baseHeight(s, n) + (terrain(p.x, p.z) - t.baseHeight(s, n)) * smoothstep(0, 1, x); const camp = Math.floor(noise2(Math.floor(s / 38) * 3.7 + side, 8.1) * 97) % 10; lawn.push({ x: p.x, y: y - 0.02, z: p.z, yaw: p.heading - side * 1.5708 + (cr() - 0.5) * 1.1, team: cr() < 0.6 ? camp : undefined }); }
  }
  const crowd = q.crowd ? new Crowd(scene, seats, lawn, q.atlas, { density: q.crowd, post: q.post, haze: HAZE, fog: q.fog }) : null;

  const pits = new PitWall(scene, t, A('models/crew.webp'), { post: q.post, haze: HAZE, fog: q.fog });
  const walls = new Walls(scene, t, { rows: q.tier === 'low' ? 1 : 2, reach: { low: 10, medium: 16, high: 26 }[q.tier], seg: q.tier === 'high' ? 14 : 10, board: boardM });
  const marshals = new Marshals(scene, t, posts, A('models/crew.webp'), petrol, { post: q.post, haze: HAZE, fog: q.fog });
  const wetM = [[asphalt, asphalt.albedoColor.clone(), 0.82, 0.16], [runoff, runoff.albedoColor.clone(), 0.85, 0.24], [kerbM, kerbM.albedoColor.clone(), 0.6, 0.16], [paint, paint.albedoColor.clone(), 0.6, 0.18], [grass, grass.albedoColor.clone(), 1, 0.8]] as const;
  const soak = (w: number) => { for (const [m, c, dry, wet] of wetM) { m.roughness = lerp(dry, wet, w); m.albedoColor = c.scale(1 - (m === grass ? 0.25 : 0.42) * w); const b = m.bumpTexture as Texture | null; if (b) b.level = lerp(m === asphalt ? 0.7 : 0.5, 0.22, w); } };
  return { crowd, walls, pits, marshals, soak, lamps, shadowReceivers: recv, guide: new Guide(scene, t, line), groundAt: terrain };
}
function hardStop(line: RaceLine, t: Track, s: number) { const v = (d: number) => line.speed[Math.floor(mod(s - d, t.length) / t.ds) % t.count]; return v(170) - v(-30) > 17; }

/** Optional racing line ribbon and braking bars. Colour answers "am I too fast for what is coming?" */
export class Guide {
  private mesh: Mesh; private bars: Mesh; private col: Float32Array; private last = -1; private t: Track; private line: RaceLine;
  constructor(scene: Scene, t: Track, line: RaceLine) {
    this.t = t; this.line = line; const N = t.count, pos: number[] = [], idx: number[] = [], uv: number[] = []; this.col = new Float32Array(N * 8);
    for (let i = 0; i < N; i++) { const s = i * t.ds; for (const e of [-0.22, 0.22]) { const n = line.n[i] + e, w = t.toWorld(s, n); pos.push(w.x, t.baseHeight(s, n) + 0.02, w.z); uv.push(0, 0); } const a = i * 2, b = ((i + 1) % N) * 2; if (i % 3 !== 2) idx.push(a, b, a + 1, a + 1, b, b + 1); }
    const nor = pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), d = new VertexData(); d.positions = pos; d.indices = idx; d.normals = nor; d.uvs = uv; d.colors = this.col; this.mesh = new Mesh('line', scene); d.applyToMesh(this.mesh, true); this.mesh.hasVertexAlpha = true; this.mesh.alwaysSelectAsActiveMesh = true;
    const m = new StandardMaterial('line', scene); m.emissiveColor = Color3.White(); m.disableLighting = true; m.backFaceCulling = false; m.zOffset = -4; this.mesh.material = m;
    const bp: number[] = [], bi: number[] = []; for (let i = 0; i < N; i++) if (line.brake[i] && !line.brake[mod(i - 1, N)] && [4, 8, 12].every((k) => line.brake[(i + k) % N])) { const s = i * t.ds, b = bp.length / 3; for (const [ds, n] of [[0, -t.hw + 0.5], [0.5, -t.hw + 0.5], [0, t.hw - 0.5], [0.5, t.hw - 0.5]]) { const w = t.toWorld(s + ds, n); bp.push(w.x, t.baseHeight(s + ds, n) + 0.018, w.z); } bi.push(b, b + 1, b + 2, b + 2, b + 1, b + 3); }
    const bd = new VertexData(); bd.positions = bp; bd.indices = bi; bd.normals = bp.map((_, i) => (i % 3 === 1 ? 1 : 0)); this.bars = new Mesh('brakebars', scene); bd.applyToMesh(this.bars); const bm = new StandardMaterial('bars', scene); bm.emissiveColor = new Color3(1, 0.22, 0.08); bm.disableLighting = true; bm.alpha = 0.7; bm.backFaceCulling = false; bm.zOffset = -4; this.bars.material = bm;
    this.mesh.isPickable = this.bars.isPickable = false;
  }
  update(on: boolean, bars: boolean, s: number, v: number) {
    this.mesh.setEnabled(on); this.bars.setEnabled(bars); if (!on) return; const N = this.t.count, i0 = Math.floor(s / this.t.ds); if (i0 === this.last) return; this.last = i0; this.col.fill(0);
    for (let k = 1; k < 130; k++) { const i = (i0 + k) % N, d = k * this.t.ds, u = this.line.speed[i] * 0.97, need = (v * v - u * u) / (2 * d), a = smoothstep(260, 90, d) * smoothstep(1, 5, d) * 0.62, hot = smoothstep(3.5, 9.5, need); for (let e = 0; e < 2; e++) this.col.set([lerp(0.35, 1, smoothstep(0, 0.5, hot)), lerp(0.88, 0.16, hot), lerp(0.78, 0.06, hot), a], i * 8 + e * 4); }
    this.mesh.updateVerticesData('color', this.col);
  }
}
