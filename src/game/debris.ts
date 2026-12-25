/** Draws broken-off parts tumbling, sliding and lying on the track. Where they are comes from the simulation. */
import type { Scene } from '@babylonjs/core/scene';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Material } from '@babylonjs/core/Materials/material';
import { Quaternion } from '@babylonjs/core/Maths/math.vector';
import { smoothstep } from '../sim/math.ts';
import { pieceAt, pieceUp, type Piece } from '../sim/wreck.ts';
import type { Track } from '../sim/track.ts';
import { TEAMS } from './models.ts';
import { pieceMesh } from './parts.ts';

export class Debris {
  private shown = new Map<number, Mesh>(); private pool = new Map<string, Mesh>(); private scene: Scene; private track: Track; private mat: Material; private wheel: () => Mesh; private owner: unknown = null;
  constructor(scene: Scene, track: Track, mat: Material, wheel: () => Mesh) { this.scene = scene; this.track = track; this.mat = mat; this.wheel = wheel; }
  get count() { return this.shown.size; }
  private make(p: Piece) { const v = p.kind === 'shard' ? Math.floor(p.seed * 3) : 0, key = `${p.kind}.${p.by}.${v}`; let m = this.pool.get(key); if (!m) { m = p.kind === 'wheel' ? this.wheel() : pieceMesh(this.scene, TEAMS[p.by], p.kind, v); if (p.kind !== 'wheel') m.material = this.mat; m.setEnabled(false); this.pool.set(key, m); } const c = m.clone('debris', null, true); c.setEnabled(true); c.isPickable = false; c.receiveShadows = true; c.rotationQuaternion = new Quaternion(); return c; }
  update(pieces: Piece[], time: number) {
    if (pieces !== this.owner) { this.clear(); this.owner = pieces; }
    for (const p of pieces) {
      const on = time >= p.t0 && time < p.until; let m = this.shown.get(p.id); if (!on) { if (m) { m.dispose(false, false); this.shown.delete(p.id); } continue; } if (!m) this.shown.set(p.id, (m = this.make(p)));
      const { d, v } = pieceAt(p, time), k = p.len > 0.01 ? d / p.len : 1, left = p.len - d, w = p.kind === 'wheel', loose = p.v > 0 ? v / p.v : 0, y = this.track.baseHeight(p.s0 + (((p.s1 - p.s0 + this.track.length * 1.5) % this.track.length) - this.track.length / 2) * k, p.n0 + (p.n1 - p.n0) * k), head = Math.atan2(p.dx, p.dz);
      // Pieces tumble only while they are in the air. Every turn is measured back from the last landing, so they always end lying flat, and then just slide and slew round.
      const { y: up, rest } = pieceUp(p, time);
      if (w) { const fall = smoothstep(0.35, 0.02, loose) * 1.5708; m.position.set(p.x + p.dx * d, y + 0.08 + 0.225 * Math.cos(fall) + up, p.z + p.dz * d); Quaternion.RotationYawPitchRollToRef(head + 0.5 * (1 - loose), d / 0.3, fall, m.rotationQuaternion!); }
      else { m.position.set(p.x + p.dx * d, y + 0.02 + up, p.z + p.dz * d); Quaternion.RotationYawPitchRollToRef(p.seed * 6.28 + left * 0.12, rest * (5 + 9 * p.seed), rest * 4 * (p.seed - 0.5), m.rotationQuaternion!); }
    }
  }
  clear() { for (const m of this.shown.values()) m.dispose(false, false); this.shown.clear(); this.owner = null; }
}
