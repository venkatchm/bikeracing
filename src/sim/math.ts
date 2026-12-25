import * as dm from './dmath.ts';
export const G = 9.81;
export const DEG = Math.PI / 180;
export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smoothstep = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const mod = (v: number, n: number) => ((v % n) + n) % n;
/** Signed shortest difference a-b on a loop of length n. */
export const loopDelta = (a: number, b: number, n: number) => mod(a - b + n / 2, n) - n / 2;
export const wrapAngle = (a: number) => loopDelta(a, 0, Math.PI * 2);
export const approach = (v: number, target: number, maxStep: number) =>
  v < target ? Math.min(v + maxStep, target) : Math.max(v - maxStep, target);
/** Frame-rate independent exponential smoothing. */
export const damp = (v: number, target: number, rate: number, dt: number) =>
  lerp(v, target, 1 - dm.exp(-rate * dt));

/** mulberry32: small seeded PRNG, identical in Node and every browser. */
export function makeRng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
