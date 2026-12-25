/** Loads the bike and rider built by tools/assets, and paints them in any team's colours. */
import type { Scene } from '@babylonjs/core/scene';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { sheet, lay, type Place } from './decals.ts';

export interface Team { name: string; rider: string; short: string; num: number; main: string; second: string; accent: string; suit?: [string, string]; helmet?: [string, string] }
/** Fictional riders and teams. The player is always the first. */
export const TEAMS: Team[] = [
  { name: 'HALVORN', rider: 'You', short: 'YOU', num: 27, main: '#e8e3d8', second: '#0c3c48', accent: '#f2552c' },
  { name: 'KESTRO', rider: 'Tomas Reiko', short: 'REI', num: 11, main: '#c8181f', second: '#16181c', accent: '#f4f1ea' },
  { name: 'OVANTA', rider: 'Luca Ferrandi', short: 'FER', num: 64, main: '#1546b8', second: '#e9ecef', accent: '#ffcf1f' },
  { name: 'MIRALTO', rider: 'Jonas Aldane', short: 'ALD', num: 7, main: '#f5b400', second: '#17191d', accent: '#e8322a' },
  { name: 'NORDVEK', rider: 'Emil Strand', short: 'STR', num: 28, main: '#17191d', second: '#54d62c', accent: '#f4f1ea' },
  { name: 'CASTELL', rider: 'Diego Marrán', short: 'MAR', num: 81, main: '#f26a14', second: '#122a55', accent: '#f4f1ea' },
  { name: 'SORANO', rider: 'Kenji Arata', short: 'ARA', num: 30, main: '#f4f4f2', second: '#c3112d', accent: '#1b1d22' },
  { name: 'PELAGO', rider: 'Andre Vasko', short: 'VAS', num: 52, main: '#12a7a0', second: '#101418', accent: '#ff4f8b' },
  { name: 'TRAMONT', rider: 'Ruben Oduya', short: 'ODU', num: 19, main: '#6a2bbf', second: '#f0eee9', accent: '#ffd12e' },
  { name: 'BRIGHTON', rider: 'Callum Hart', short: 'HAR', num: 35, main: '#0b6b3a', second: '#ece7dc', accent: '#d8a13a' },
];

interface Entry { n: string; lod: number; v: number; i: number; lo: number[]; sz: number[]; p: number; nr: number; uv: number; ix: number; w32: boolean; w?: number; jt?: number }
export interface Geo { pos: Float32Array; nor: Float32Array; uv: Float32Array; idx: Uint16Array | Uint32Array; w?: Float32Array; j?: Float32Array }
export interface BikeInfo { rear: number[]; front: number[]; steer: number[]; head: number[]; swing: number[] }
export interface RiderInfo { bones: string[]; joints: number[][]; hand: { axis: number[]; mid: number[]; grip: number[] } }
type Img = { d: Uint8ClampedArray; w: number; h: number };

const M = (f: string) => `${import.meta.env.BASE_URL}assets/models/${f}`;
async function bin(file: string) {
  const r = await fetch(M(file)); if (!r.ok) throw new Error(`${file}: ${r.status}`); const b = await r.arrayBuffer(), n = new Uint32Array(b, 0, 1)[0], head = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))), o0 = 4 + n, geo = new Map<string, Geo>();
  for (const e of head.m as Entry[]) {
    const q = new Uint16Array(b, o0 + e.p, e.v * 4), nq = new Int8Array(b, o0 + e.nr, e.v * 4), uq = new Uint16Array(b, o0 + e.uv, e.v * 2), pos = new Float32Array(e.v * 3), nor = new Float32Array(e.v * 3), uv = new Float32Array(e.v * 2);
    for (let i = 0; i < e.v; i++) { for (let k = 0; k < 3; k++) { pos[i * 3 + k] = e.lo[k] + (q[i * 4 + k] / 65535) * e.sz[k]; nor[i * 3 + k] = nq[i * 4 + k] / 127; } uv[i * 2] = uq[i * 2] / 65535; uv[i * 2 + 1] = uq[i * 2 + 1] / 65535; }
    const idx = e.w32 ? new Uint32Array(b.slice(o0 + e.ix, o0 + e.ix + e.i * 4)) : new Uint16Array(b.slice(o0 + e.ix, o0 + e.ix + e.i * 2));
    // Babylon treats the side whose cross product opposes the normal as the front.
    let s = 0; for (let t = 0; t < Math.min(e.i, 3000); t += 3) { const [a, c, d] = [idx[t] * 3, idx[t + 1] * 3, idx[t + 2] * 3], ux = pos[c] - pos[a], uy = pos[c + 1] - pos[a + 1], uz = pos[c + 2] - pos[a + 2], vx = pos[d] - pos[a], vy = pos[d + 1] - pos[a + 1], vz = pos[d + 2] - pos[a + 2]; s += Math.sign((uy * vz - uz * vy) * nor[a] + (uz * vx - ux * vz) * nor[a + 1] + (ux * vy - uy * vx) * nor[a + 2]); }
    if (s > 0) for (let t = 0; t < e.i; t += 3) { const x = idx[t]; idx[t] = idx[t + 1]; idx[t + 1] = x; }
    const g: Geo = { pos, nor, uv, idx }; if (e.w !== undefined) { g.w = Float32Array.from(new Uint8Array(b, o0 + e.w, e.v * 4), (x) => x / 255); g.j = Float32Array.from(new Uint8Array(b, o0 + e.jt!, e.v * 4)); for (let i = 0; i < e.v; i++) { let t = 0; for (let k = 0; k < 4; k++) t += g.w[i * 4 + k]; for (let k = 0; k < 4; k++) g.w[i * 4 + k] /= t || 1; } } geo.set(`${e.n}.${e.lod}`, g);
  }
  return { head, geo };
}
async function pixels(file: string): Promise<Img> { const im = new Image(); im.src = M(file); await im.decode(); const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d', { willReadFrequently: true })!; x.drawImage(im, 0, 0); return { d: x.getImageData(0, 0, c.width, c.height).data, w: c.width, h: c.height }; }
function halve(a: Img): Img { const w = a.w >> 1, h = a.h >> 1, d = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let k = 0; k < 4; k++) { const i = (y * 2 * a.w + x * 2) * 4 + k; d[(y * w + x) * 4 + k] = (a.d[i] + a.d[i + 4] + a.d[i + a.w * 4] + a.d[i + a.w * 4 + 4]) >> 2; } return { d, w, h }; }
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

export interface Paint { bike: PBRMaterial; rider: PBRMaterial; sheet: PBRMaterial }
export class Kit {
  bikeInfo!: BikeInfo; riderInfo!: RiderInfo; geo = new Map<string, Geo>(); private img: Record<string, Img> = {}; private base = new Map<string, Mesh>(); private shared = new Map<string, Texture>(); private big: boolean;
  private constructor(big: boolean) { this.big = big; }
  static async load(big: boolean) {
    const k = new Kit(big), [b, r, bb, bi, rb, ri] = await Promise.all([bin('bike.bin'), bin('rider.bin'), pixels(`bike_base_${big ? 4 : 2}k.webp`), pixels(`bike_idx_${big ? 4 : 2}k.webp`), pixels(`rider_base_${big ? 2 : 1}k.webp`), pixels(`rider_idx_${big ? 2 : 1}k.webp`)]);
    k.bikeInfo = b.head; k.riderInfo = r.head; for (const [n, g] of [...b.geo, ...r.geo]) k.geo.set(n, g); k.img = { bb, bi, rb, ri }; if (big) Object.assign(k.img, { bbS: halve(halve(bb)), biS: halve(halve(bi)), rbS: halve(rb), riS: halve(ri) }); else Object.assign(k.img, { bbS: halve(bb), biS: halve(bi), rbS: rb, riS: ri });
    return k;
  }
  /** Geometry is uploaded once and shared by every bike on the grid. */
  mesh(scene: Scene, key: string, name: string) {
    let m = this.base.get(key); if (!m) { const g = this.geo.get(key)!; m = new Mesh('base.' + key, scene); const d = new VertexData(); d.positions = g.pos; d.normals = g.nor; d.uvs = g.uv; d.indices = g.idx; d.applyToMesh(m); if (g.w) { m.setVerticesData(VertexBuffer.MatricesWeightsKind, g.w); m.setVerticesData(VertexBuffer.MatricesIndicesKind, g.j!); } m.setEnabled(false); m.isPickable = false; this.base.set(key, m); }
    const c = m.clone(name, null, true); c.setEnabled(true); c.isPickable = false; return c;
  }
  /** Graphics cut from a mesh; the shape is shared by all teams, only the sheet differs. */
  graphics(scene: Scene, key: string, places: Place[], shift?: number[]) { const id = 'g.' + key; if (!this.geo.has(id)) this.geo.set(id, lay(this.geo.get(key)!, places, shift)); return this.geo.get(id)!.idx.length ? this.mesh(scene, id, 'graphics') : null; }
  /** A bare head for the podium: five people, shared out among the riders. */
  static HEADS = 5; /** Fetches the faces before they are needed. */ warm(scene: Scene) { for (let k = 0; k < Kit.HEADS; k++) for (const n of ['head', 'lash']) if (this.geo.has(`${n}${k}.0`)) this.file(scene, `${n}${k}.webp`); } private skins = new Map<string, PBRMaterial>();
  head(scene: Scene, k: number) {
    return ['head', 'lash'].filter((n) => this.geo.has(`${n}${k}.0`)).map((n) => {
      const id = n + k, mesh = this.mesh(scene, id + '.0', 'face'); let m = this.skins.get(id); if (!m) { m = new PBRMaterial(id, scene); m.albedoTexture = this.file(scene, id + '.webp'); m.metallic = 0; m.roughness = 0.58; m.environmentIntensity = 1; m.maxSimultaneousLights = 2; m.backFaceCulling = false; m.twoSidedLighting = true; if (n === 'lash') { m.albedoTexture.hasAlpha = true; m.useAlphaFromAlbedoTexture = true; m.transparencyMode = 1; m.alphaCutOff = 0.4; } this.skins.set(id, m); }
      mesh.material = m; return mesh;
    });
  }
  private common = new Map<string, PBRMaterial>();
  /** Materials every bike shares: painted race parts, the clear screen and bare titanium. */
  mat(scene: Scene, n: 'parts' | 'screen' | 'titan' | 'carbon') {
    let m = this.common.get(n); if (m) return m; m = new PBRMaterial(n, scene); m.maxSimultaneousLights = 2; const c = (h: string) => Color3.FromHexString(h).toLinearSpace();
    if (n === 'parts') { m.metallic = 0; m.roughness = 0.3; m.backFaceCulling = false; m.twoSidedLighting = true; } else if (n === 'screen') { m.albedoColor = c('#20262c'); m.metallic = 0; m.roughness = 0.04; m.alpha = 0.3; m.backFaceCulling = false; } else if (n === 'titan') { m.albedoColor = c('#b9a48e'); m.metallic = 1; m.roughness = 0.28; } else { m.albedoColor = c('#121316'); m.metallic = 0.2; m.roughness = 0.38; }
    this.common.set(n, m); return m;
  }
  private file(scene: Scene, n: string) { let t = this.shared.get(n); if (!t) { t = new Texture(M(n), scene, false, false); t.anisotropicFilteringLevel = 8; this.shared.set(n, t); } return t; }
  private mix(scene: Scene, base: Img, idx: Img, cols: number[][], per?: (x: number, y: number) => number[][] | null) {
    const n = base.w * base.h, o = new Uint8Array(n * 4), b = base.d, q = idx.d; let c = cols;
    for (let i = 0; i < n; i++) { const p = i * 4; if (per) { const alt = per((i % base.w) / base.w, ((i / base.w) | 0) / base.h); c = alt ?? cols; } const r = q[p], g = q[p + 1], a = q[p + 2], k = Math.max(0, 255 - r - g - a); for (let e = 0; e < 3; e++) o[p + e] = (b[p + e] * (k + (r * c[0][e] + g * c[1][e] + a * c[2][e]) / 255)) / 255; o[p + 3] = 255; }
    const t = RawTexture.CreateRGBATexture(o, base.w, base.h, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE); t.anisotropicFilteringLevel = 8; t.wrapU = t.wrapV = Texture.CLAMP_ADDRESSMODE; return t;
  }
  paint(scene: Scene, team: Team, hero: boolean): Paint {
    const L = this.big ? 4 : 2, R = this.big ? 2 : 1, S = hero ? '' : 'S', cols = [team.main, team.second, team.accent].map(rgb), suit = team.suit ? [...team.suit.map(rgb), rgb(team.accent)] : cols, hel = team.helmet ? [...team.helmet.map(rgb), rgb(team.accent)] : cols;
    const mat = (n: string, tx: RawTexture, orm: string, nor: string) => { const m = new PBRMaterial(n, scene); m.albedoTexture = tx; m.metallic = 1; m.roughness = 1; m.metallicTexture = this.file(scene, orm); m.useRoughnessFromMetallicTextureAlpha = false; m.useRoughnessFromMetallicTextureGreen = true; m.useMetallnessFromMetallicTextureBlue = true; m.useAmbientOcclusionFromMetallicTextureRed = false; m.bumpTexture = this.file(scene, nor); m.invertNormalMapX = true; m.environmentIntensity = 1; m.maxSimultaneousLights = 2; return m; };
    const bike = mat('bike', this.mix(scene, this.img['bb' + S], this.img['bi' + S], cols), `bike_orm_${hero ? L : 2}k.webp`, `bike_nor_${hero ? L : 2}k.webp`), rider = mat('rider', this.mix(scene, this.img['rb' + S], this.img['ri' + S], suit, (x, y) => (x < 0.5 && y > 0.5 ? hel : null)), `rider_orm_${hero ? R : 1}k.webp`, `rider_nor_${hero ? R : 1}k.webp`);
    bike.backFaceCulling = false; bike.twoSidedLighting = true; rider.backFaceCulling = false; rider.twoSidedLighting = true; if (hero) { bike.clearCoat.isEnabled = true; bike.clearCoat.intensity = 0.35; bike.clearCoat.roughness = 0.08; }
    const decal = (n: string, tx: Texture) => { const d = new PBRMaterial(n, scene); d.metallic = 0; d.roughness = 0.5; tx.wrapU = tx.wrapV = Texture.CLAMP_ADDRESSMODE; tx.hasAlpha = true; d.albedoTexture = tx; d.useAlphaFromAlbedoTexture = true; d.transparencyMode = 1; d.alphaCutOff = 0.45; d.zOffset = -1; d.environmentIntensity = 1; return d; };
    return { bike, rider, sheet: decal('sheet', sheet(scene, team)) };
  }
}
export const ghostMat = (scene: Scene) => { const m = new PBRMaterial('ghost', scene); m.albedoColor = Color3.FromHexString('#bfe9ea').toLinearSpace(); m.emissiveColor = new Color3(0.12, 0.3, 0.32); m.metallic = 0; m.roughness = 0.5; m.alpha = 0.26; return m; };
