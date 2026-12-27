import { clamp, mod } from '../../core/math.ts';
import { type Vec, vec } from './spine.ts';

/** Smooth ways through the air, measured in metres so that speed can be planned. */

const PIECES = 14;

export class Route {
  readonly length: number;
  private readonly at: Float32Array; private readonly far: Float32Array;

  /** A curve through the points. `closed` joins the last to the first. */
  constructor(points: readonly Vec[], closed = false) {
    const n = points.length, spans = closed ? n : n - 1, out: number[] = [];
    const P = (i: number): Vec => (closed ? points[mod(i, n)]! : points[clamp(i, 0, n - 1)]!);
    for (let i = 0; i < spans; i++) {
      const a = P(i - 1), b = P(i), c = P(i + 1), d = P(i + 2);
      // Tangents scaled by the gaps between points, so uneven spacing makes no loops.
      const ab = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z), bc = Math.hypot(c.x - b.x, c.y - b.y, c.z - b.z) || 1e-3, cd = Math.hypot(d.x - c.x, d.y - c.y, d.z - c.z);
      const m = (p: number, q: number, r: number, l0: number, l1: number): number => { const s0 = l0 > 1e-3 ? (q - p) / l0 : 0, s1 = l1 > 1e-3 ? (r - q) / l1 : 0; return l0 <= 1e-3 ? s1 : l1 <= 1e-3 ? s0 : (s0 * l1 + s1 * l0) / (l0 + l1); };
      const tx = [m(a.x, b.x, c.x, ab, bc) * bc, m(b.x, c.x, d.x, bc, cd) * bc], ty = [m(a.y, b.y, c.y, ab, bc) * bc, m(b.y, c.y, d.y, bc, cd) * bc], tz = [m(a.z, b.z, c.z, ab, bc) * bc, m(b.z, c.z, d.z, bc, cd) * bc];
      for (let k = 0; k < PIECES; k++) { const t = k / PIECES, t2 = t * t, t3 = t2 * t, h0 = 2 * t3 - 3 * t2 + 1, h1 = t3 - 2 * t2 + t, h2 = -2 * t3 + 3 * t2, h3 = t3 - t2; out.push(h0 * b.x + h1 * tx[0]! + h2 * c.x + h3 * tx[1]!, h0 * b.y + h1 * ty[0]! + h2 * c.y + h3 * ty[1]!, h0 * b.z + h1 * tz[0]! + h2 * c.z + h3 * tz[1]!); }
    }
    const e = P(spans); out.push(e.x, e.y, e.z); this.at = Float32Array.from(out); this.far = new Float32Array(out.length / 3);
    for (let i = 1; i < this.far.length; i++) this.far[i] = this.far[i - 1]! + Math.hypot(out[i * 3]! - out[i * 3 - 3]!, out[i * 3 + 1]! - out[i * 3 - 2]!, out[i * 3 + 2]! - out[i * 3 - 1]!);
    this.length = this.far[this.far.length - 1]!;
  }

  /** The place `s` metres along. */
  place(s: number, out: Vec): void {
    const { far, at } = this; let lo = 0, hi = far.length - 1; const v = clamp(s, 0, this.length); while (hi - lo > 1) { const m = (lo + hi) >> 1; if (far[m]! <= v) lo = m; else hi = m; }
    const t = (v - far[lo]!) / Math.max(1e-6, far[hi]! - far[lo]!), a = lo * 3, b = hi * 3; out.x = at[a]! + (at[b]! - at[a]!) * t; out.y = at[a + 1]! + (at[b + 1]! - at[a + 1]!) * t; out.z = at[a + 2]! + (at[b + 2]! - at[a + 2]!) * t;
  }
  /** Every stored point, for laying the body along the whole way. */
  points(): Vec[] { return Array.from({ length: this.far.length }, (_, i) => vec(this.at[i * 3], this.at[i * 3 + 1], this.at[i * 3 + 2])); }
  /** Metres along to the stored point closest to `p`. */
  nearest(p: Vec): number { let best = 0, d = Infinity; for (let i = 0; i < this.far.length; i++) { const q = Math.hypot(this.at[i * 3]! - p.x, this.at[i * 3 + 1]! - p.y, this.at[i * 3 + 2]! - p.z); if (q < d) { d = q; best = this.far[i]!; } } return best; }
}

/** Distance flown after a share `f` of the time, for a flight of `length` metres that starts and ends at the given speeds. */
export function progress(f: number, length: number, seconds: number, v0: number, v1: number): number {
  const t = clamp(f, 0, 1), cap = 2.9 * length, a = Math.min(v0 * seconds, cap), b = Math.min(v1 * seconds, cap), t2 = t * t, t3 = t2 * t;
  return length * (3 * t2 - 2 * t3) + a * (t3 - 2 * t2 + t) + b * (t3 - t2);
}
