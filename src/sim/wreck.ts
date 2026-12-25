/** What a crash leaves behind: which parts break off, and how each piece slides to a stop. A piece's whole path is fixed when it breaks off, so the race, the picture and the replay always agree. */
import * as dm from './dmath.ts';
import type { Track } from './track.ts';

export type PieceKind = 'wingL' | 'wingR' | 'tail' | 'blade' | 'duct' | 'wheel' | 'shard';
/** Bits for the parts a bike has lost. Shards are splinters of bodywork, not a named part. */
export const PART: Record<PieceKind, number> = { wingL: 1, wingR: 2, tail: 4, blade: 8, duct: 16, wheel: 32, shard: 0 };
export interface Piece { id: number; by: number; kind: PieceKind; /** Race time it broke off, and when marshals have picked it up. */ t0: number; until: number; x: number; z: number; /** Direction of travel, first speed, slowing, distance to rest. */ dx: number; dz: number; v: number; a: number; len: number; s0: number; n0: number; s1: number; n1: number; seed: number; /** Height it broke off at, and how fast it was thrown upwards. */ h: number; up: number }
const SLOW: Record<PieceKind, number> = { wingL: 6.5, wingR: 6.5, tail: 7, blade: 7.5, duct: 8, wheel: 2.6, shard: 8.5 };

/** Starts a piece at a place with a velocity. It stops at a wall if it would reach one. */
export function throwPiece(t: Track, id: number, by: number, kind: PieceKind, t0: number, x: number, z: number, vx: number, vz: number, seed: number, h = 0.3, up = 0): Piece {
  const v = dm.hypot(vx, vz), a = SLOW[kind] * (0.85 + 0.4 * seed), dx = v > 0.01 ? vx / v : 1, dz = v > 0.01 ? vz / v : 0, far = Math.min(150, (v * v) / (2 * a)), p0 = t.project(x, z, null), s0 = p0.s, n0 = p0.n; let hint = p0.i, len = 0, s1 = s0, n1 = n0;
  for (let d = Math.min(1.5, far); ; d = Math.min(far, d + 1.5)) { const q = t.project(x + dx * d, z + dz * d, hint); if (q.n > t.at(t.wallR, q.s) - 0.4 || q.n < 0.4 - t.at(t.wallL, q.s)) break; hint = q.i; len = d; s1 = q.s; n1 = q.n; if (d >= far) break; }
  const road = Math.abs(n1) < t.hw + 1.5; return { id, by, kind, t0, until: t0 + (road ? 24 + 5 * seed : 60), x, z, dx, dz, v, a, len, s0, n0, s1, n1, seed, h, up };
}
/** Distance a piece has slid, and its speed, at a race time. */
export function pieceAt(p: Piece, time: number) { const t = Math.max(0, time - p.t0), stop = p.v / p.a, d = t >= stop ? (p.v * p.v) / (2 * p.a) : p.v * t - 0.5 * p.a * t * t; return d >= p.len ? { d: p.len, v: 0 } : { d, v: p.v - p.a * t }; }
/** Height of a piece above the road at a race time, and seconds until it stops bouncing (0 once it only slides). Each bounce keeps a third of the speed. */
export function pieceUp(p: Piece, time: number) {
  const g = 9.81; let t = Math.max(0, time - p.t0), h = p.h, u = p.up, y = -1, rest = 0; for (let i = 0; i < 4; i++) { const T = (u + Math.sqrt(u * u + 2 * g * h)) / g; if (y < 0 && t < T) { y = h + u * t - 0.5 * g * t * t; rest = T - t; } else if (y >= 0) rest += T; else t -= T; u = Math.sqrt(u * u + 2 * g * h) * 0.33; h = 0; } return { y: Math.max(0, y), rest: y < 0 ? 0 : rest };
}
/** Parts each rider has lost by a time, as bits. */
export function lost(pieces: Piece[], by: number, time: number) { let b = 0; for (const p of pieces) if (p.by === by && p.t0 <= time) b |= PART[p.kind]; return b; }
