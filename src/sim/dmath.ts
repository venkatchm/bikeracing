/**
 * Deterministic elementary functions.
 *
 * ECMAScript leaves Math.sin, atan2, exp and friends "implementation-approximated", and they really do differ in the last bits
 * between Node 24, Chromium and WebKit. Over a lap those bits grow into a different ride. Everything here uses only
 * + - * / and sqrt, which IEEE 754 defines exactly, so one recorded run plays out identically in every engine.
 * Polynomials are the classic fdlibm kernels (Sun Microsystems, freely distributable); accuracy is about 1 ulp for |x| < 1e5.
 */
const PIO2_HI = 1.5707963267341256, PIO2_LO = 6.077100506506192e-11, INV_PIO2 = 0.6366197723675814;
const ks = (x: number) => { const z = x * x; return x + x * z * (-1.66666666666666324348e-1 + z * (8.33333333332248946124e-3 + z * (-1.98412698298579493134e-4 + z * (2.75573137070700676789e-6 + z * (-2.50507602534068634195e-8 + z * 1.58969099521155010221e-10))))); };
const kc = (x: number) => { const z = x * x; return 1 - (0.5 * z - z * z * (4.16666666666666019037e-2 + z * (-1.38888888888741095749e-3 + z * (2.48015872894767294178e-5 + z * (-2.75573143513906633035e-7 + z * (2.08757232129817482790e-9 + z * -1.13596475577881948265e-11)))))); };
export function sin(x: number) { const n = Math.round(x * INV_PIO2), r = x - n * PIO2_HI - n * PIO2_LO, q = ((n % 4) + 4) % 4; return q === 0 ? ks(r) : q === 1 ? kc(r) : q === 2 ? -ks(r) : -kc(r); }
export function cos(x: number) { const n = Math.round(x * INV_PIO2), r = x - n * PIO2_HI - n * PIO2_LO, q = ((n % 4) + 4) % 4; return q === 0 ? kc(r) : q === 1 ? -ks(r) : q === 2 ? -kc(r) : ks(r); }
export const tan = (x: number) => sin(x) / cos(x);
const AT = [3.33333333333329318027e-1, -1.99999999998764832476e-1, 1.42857142725034663711e-1, -1.11111104054623557880e-1, 9.09088713343650656196e-2, -7.69187620504482999495e-2, 6.66107313738753120669e-2, -5.83357013379057348645e-2, 4.97687799461593236017e-2, -3.65315727442169155270e-2, 1.62858201153657823623e-2];
export function atan(x: number): number {
  const a = Math.abs(x); let hi = 0, lo = 0, t = a;
  if (a >= 2.4375) { if (a > 1e17) return x > 0 ? 1.5707963267948966 : -1.5707963267948966; hi = 1.57079632679489655800; lo = 6.12323399573676603587e-17; t = -1 / a; }
  else if (a >= 1.1875) { hi = 9.82793723247329054082e-1; lo = 1.39033110312309984516e-17; t = (a - 1.5) / (1 + 1.5 * a); }
  else if (a >= 0.6875) { hi = 7.85398163397448278999e-1; lo = 3.06161699786838301793e-17; t = (a - 1) / (a + 1); }
  else if (a >= 0.4375) { hi = 4.63647609000806093515e-1; lo = 2.26987774529616870924e-17; t = (2 * a - 1) / (2 + a); }
  const z = t * t; let p = 0; for (let i = 10; i >= 0; i--) p = AT[i] + z * p; const r = hi - (t * z * p - lo - t); return x < 0 ? -r : r;
}
export function atan2(y: number, x: number): number { if (x > 0) return atan(y / x); if (x < 0) return y >= 0 ? atan(y / x) + Math.PI : atan(y / x) - Math.PI; return y > 0 ? Math.PI / 2 : y < 0 ? -Math.PI / 2 : 0; }
const LN2_HI = 6.93147180369123816490e-1, LN2_LO = 1.90821492927058770002e-10;
const pow2 = (n: number) => { let r = 1, b = n < 0 ? 0.5 : 2, k = Math.abs(n); while (k) { if (k & 1) r *= b; b *= b; k >>= 1; } return r; };
export function exp(x: number): number { if (x < -700) return 0; if (x > 700) return Infinity; const k = Math.round(x / 0.6931471805599453), hi = x - k * LN2_HI, lo = k * LN2_LO, r = hi - lo, t = r * r, c = r - t * (1.66666666666666019037e-1 + t * (-2.77777777770155933842e-3 + t * (6.61375632143793436117e-5 + t * (-1.65339022054652515390e-6 + t * 4.13813679705723846039e-8)))); return (1 - (lo - (r * c) / (2 - c) - hi)) * pow2(k); }
export function log(x: number): number { if (!(x > 0)) return x === 0 ? -Infinity : NaN; let k = 0; while (x > 1.4142135623730951) { x *= 0.5; k++; } while (x < 0.7071067811865476) { x *= 2; k--; } const f = x - 1, s = f / (2 + f), z = s * s, R = z * (6.666666666666735130e-1 + z * (3.999999999940941908e-1 + z * (2.857142874366239149e-1 + z * (2.222219843214978396e-1 + z * (1.818357216161805012e-1 + z * (1.531383769920937332e-1 + z * 1.479819860511658591e-1)))))), h = 0.5 * f * f; return k * LN2_HI - (h - (s * (h + R) + k * LN2_LO) - f); }
export const pow = (x: number, y: number) => (x === 0 ? (y === 0 ? 1 : 0) : exp(y * log(x)));
export const hypot = (x: number, y: number, z = 0) => Math.sqrt(x * x + y * y + z * z);
