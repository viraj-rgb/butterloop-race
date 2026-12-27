// Brake calipers, shared by every car with discs.
import { KIND as P, look, Soup } from './build-cars-mesh.mjs';
import { quad } from './build-cars-parts.mjs';

/** Rim extent along the axle, for the caliper. */
export const rimSpan = (soup) => { const b = soup.bounds(); return { lo: b.lo[0], hi: b.hi[0] }; };

/** Brake caliper as a curved block hugging the disc at the front of the wheel. */
export function caliper(R, rim, colour) {
  const s = new Soup(), L = look(P.part, colour, 0.35, 0.3), dr = R * 0.48, x = rim.lo + 0.32 * (rim.hi - rim.lo), t = R * 0.07;
  const r0 = dr * 0.68, r1 = dr * 1.07, a0 = 1.1, a1 = 1.95, n = 8;
  const at = (r, a, xx) => [xx, Math.cos(a) * r, -Math.sin(a) * r];
  for (let i = 0; i < n; i++) {
    const a = a0 + ((a1 - a0) * i) / n, b = a0 + ((a1 - a0) * (i + 1)) / n;
    quad(s, at(r1, a, x - t), at(r1, b, x - t), at(r1, b, x + t * 0.4), at(r1, a, x + t * 0.4), L);
    quad(s, at(r0, b, x - t), at(r0, a, x - t), at(r0, a, x + t * 0.4), at(r0, b, x + t * 0.4), L);
    quad(s, at(r0, a, x + t * 0.4), at(r1, a, x + t * 0.4), at(r1, b, x + t * 0.4), at(r0, b, x + t * 0.4), L);
    quad(s, at(r1, a, x - t), at(r0, a, x - t), at(r0, b, x - t), at(r1, b, x - t), L);
  }
  for (const a of [a0, a1]) quad(s, at(r0, a, x - t), at(r1, a, x - t), at(r1, a, x + t * 0.4), at(r0, a, x + t * 0.4), L);
  return s;
}
