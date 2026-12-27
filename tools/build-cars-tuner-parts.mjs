// Bolted-on parts of the Kurogane R: riveted arches, dive planes, a tall wing, the roll cage, the cooler behind the bumper.
import { bar, flow, ramp, rod, rounded, sweep } from './build-cars-body.mjs';
import { DARK, GLOSS, SATIN, slats, solid } from './build-cars-fittings.mjs';
import { ALLOY, bothSides, CARBON, foil, loft, PAINT, pipe, plate, STEEL, wing } from './build-cars-kit.mjs';
import { add, cross, KIND as K, look, norm, scale, Soup, sub } from './build-cars-mesh.mjs';
import { box, cylinder, lathe, tube } from './build-cars-parts.mjs';

/** A domed fixing on the surface: `p`, `n`, radius. */
export function rivet(s, { p, n }, r, L = STEEL, seg = 6) {
  const u = norm(cross(n, Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), v = cross(n, u), ring = (k, h) => Array.from({ length: seg + 1 }, (_, i) => { const a = (i / seg) * Math.PI * 2; return add(p, add(scale(n, h), add(scale(u, Math.cos(a) * r * k), scale(v, Math.sin(a) * r * k)))); });
  return solid(s, (t) => loft(t, [ring(1.35, 0), ring(1.25, r * 0.24), ring(0.80, r * 0.55), ring(0.02, r * 0.9)], L, { closed: true }));
}

/**
 * A wide arch bolted over the bodywork: hub [z, y], `open` radius of the opening, `reach` radius where the flange ends, `out` x of the lip. `a0`..`a1` in
 * degrees, 0 at the front, 90 on top. The flange follows the skin, then the arch swells out to a flat lip.
 */
export function wideArch(s, skin, [z, y], { open, reach, out, a0 = -24, a1 = 204, n = 32, L = PAINT, fix = 12 }) {
  const at = (a, r) => { const q = (a * Math.PI) / 180; return [z - Math.cos(q) * r, y + Math.sin(q) * r]; }, base = (a, r) => { const [zz, y0] = at(a, r); let yy = Math.max(0.185, y0); for (let k = 0; k < 20; k++) { const h = skin.at('side', zz, yy); if (h) return h; yy -= 0.006; } return { p: [0.86, yy, zz], n: [1, 0, 0] }; };
  // How far the flange may reach at each angle before it would climb over the shoulder, smoothed so that its edge stays one curve.
  const angle = (i) => a0 + ((a1 - a0) * i) / n, free = Array.from({ length: n + 1 }, (_, i) => { let r = reach; for (; r > open + 0.03; r -= 0.004) { const [zz, yy] = at(angle(i), r), h = skin.at('side', zz, Math.max(0.185, yy)); if (h && (yy < 0.6 || (h.p[0] > 0.80 && h.n[0] > 0.5))) break; } return r; });
  const near = (list, i, k) => list.slice(Math.max(0, i - k), i + k + 1), low = free.map((_, i) => Math.min(...near(free, i, 4))), soft = low.map((_, i) => { const q = near(low, i, 4); return q.reduce((x, y) => x + y, 0) / q.length; }), reachAt = (a) => { const t = Math.min(n - 1e-6, Math.max(0, ((a - a0) / (a1 - a0)) * n)), i = Math.floor(t); return soft[i] + (soft[i + 1] - soft[i]) * (t - i); };
  const rows = [], bolts = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n, R = reachAt(a), b0 = base(a, R), b1 = base(a, R - 0.026), b2 = base(a, R - 0.032), lipX = out - 0.012 * ramp(0.75, 1, Math.abs((a - 90) / 114)), row = [add(b0.p, scale(b0.n, -0.002)), add(b0.p, scale(b0.n, 0.0035)), add(b0.p, scale(b0.n, 0.005)), add(b1.p, scale(b1.n, 0.005)), add(b2.p, scale(b2.n, 0.0065))];
    // The swell: a cubic from the flange to the lip, steep first, then flat like a pressed panel.
    const rL = open + 0.030, end = at(a, rL), P0 = row[4], P3 = [lipX, Math.max(0.165, end[1]), end[0]], P1 = add(P0, scale(sub(P3, P0), 0.20)), P2 = [lipX - 0.006, P0[1] * 0.42 + P3[1] * 0.58, P0[2] * 0.42 + P3[2] * 0.58]; P1[0] += (lipX - P0[0]) * 0.22;
    for (let k = 1; k <= 7; k++) { const t = k / 7, u = 1 - t; row.push([0, 1, 2].map((c) => u ** 3 * P0[c] + 3 * u * u * t * P1[c] + 3 * u * t * t * P2[c] + t ** 3 * P3[c])); }
    const e = (r, x) => { const [zz, yy] = at(a, r); return [x, Math.max(0.162, yy), zz]; };
    row.push(e(open + 0.006, lipX + 0.001), e(open + 0.0015, lipX - 0.001), e(open, lipX - 0.006), e(open + 0.002, lipX - 0.022), e(open + 0.040, 0.84)); rows.push(row);
  }
  solid(s, (t) => { loft(t, rows, (i, j) => (j >= 14 ? DARK : L), {}); });
  for (const [r, sg] of [[rows[0], -1], [rows[n], 1]]) { const f = r.slice(1, 15), c = f.reduce((a, p) => add(a, scale(p, 1 / f.length)), [0, 0, 0]); loft(s, [f, f.map(() => c)], DARK, { flip: sg > 0 }); }
  for (let k = 0; k < fix; k++) { const a = a0 + 8 + ((a1 - a0 - 16) * k) / (fix - 1), b = base(a, reachAt(a) - 0.0135); bolts.push({ p: add(b.p, scale(b.n, 0.0045)), n: b.n }); }
  for (const b of bolts) rivet(s, b, 0.0060); return s;
}

/** A carbon dive plane on the corner of the bumper: inner edge on the skin from `z0` to `z1`, rising by `rise`. */
export function divePlane(s, skin, z0, z1, y, rise, width) {
  const inner = Array.from({ length: 9 }, (_, i) => { const t = i / 8, q = skin.at('side', z0 + (z1 - z0) * t, y + rise * t ** 1.6); return q && { ...q, t }; }).filter(Boolean), rows = inner.map(({ p, n, t }) => { const w = width * (0.25 + 0.75 * Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.5)), d = norm([Math.max(0.5, n[0]), 0.05, n[2] * 0.6]), q = add(p, scale(d, w)), i = add(p, scale(d, -0.01)); return [i, [q[0], q[1] + 0.004, q[2]], [q[0], q[1] + 0.012 * t + 0.004, q[2]], [q[0] - 0.004, q[1] + 0.012 * t + 0.004, q[2]], [q[0] - 0.006, q[1] - 0.001, q[2]], [i[0], i[1] - 0.006, i[2]]]; });
  solid(s, (t) => loft(t, rows, CARBON, {})); for (const r of [rows[0], rows[rows.length - 1]]) loft(s, [r.slice(0, 3), r.slice(3).reverse()], CARBON, {}); return s;
}

/** The big wing: a deep main plane and a flap between end plates, on two drilled alloy uprights that stand on the boot lid. */
export function bigWing(body, deck, { y = 1.262, z = 2.03, half = 0.815 } = {}) {
  const main = (t) => ({ x: t * half, y: y - 0.020 * (1 - t * t) ** 2, z: z - 0.012 * (1 - t * t), chord: 0.235, angle: 0.10 }), flap = (t) => ({ x: t * half, y: y + 0.040 - 0.016 * (1 - t * t) ** 2, z: z + 0.222 - 0.010 * (1 - t * t), chord: 0.080, angle: 0.42 });
  solid(body, (s) => wing(s, main, CARBON, { steps: 16, shape: foil(8, 0.12, -0.075) })); solid(body, (s) => wing(s, flap, look(K.accent, [1, 1, 1], 0.32, 0.3), { steps: 14, shape: foil(5, 0.12, -0.05) }));
  bothSides(body, (s) => {
    plate(s, rounded([[z - 0.045, y - 0.070], [z + 0.225, y - 0.085], [z + 0.325, y + 0.020], [z + 0.325, y + 0.115], [z + 0.12, y + 0.070], [z - 0.030, y + 0.040]], 0.022, { step: 0.012 }), half + 0.003, 0.006, CARBON);
    for (const [zz, yy] of [[z + 0.05, y - 0.005], [z + 0.17, y + 0.002], [z + 0.265, y + 0.055]]) cylinder(s, [half + 0.005, yy, zz], [half + 0.0095, yy, zz], 0.006, STEEL, { seg: 8 });
    // Uprights: a swept plate with a flange at the foot. Its holes are dark discs on both faces.
    const x = 0.46, foot = deck(x, z + 0.02) ?? 0.92, up = rounded([[z - 0.085, foot - 0.004], [z + 0.105, foot - 0.004], [z + 0.060, foot + 0.10], [z + 0.112, y - 0.030], [z + 0.030, y - 0.012], [z - 0.030, foot + 0.12]], 0.03, { step: 0.012 });
    plate(s, up, x, 0.009, ALLOY); box(s, [x, foot + 0.001, z + 0.01], [0.026, 0.004, 0.100], ALLOY); for (const dz of [-0.065, 0.085]) for (const dx of [-0.017, 0.017]) cylinder(s, [x + dx, foot + 0.004, z + 0.01 + dz], [x + dx, foot + 0.011, z + 0.01 + dz], 0.0062, STEEL, { seg: 6 });
    for (const [dz, k, r] of [[0.012, 0.28, 0.021], [0.020, 0.50, 0.018], [0.042, 0.70, 0.014]]) { const yy = foot + (y - foot) * k; for (const sg of [-1, 1]) lathePlate(s, [x + sg * 0.0047, yy, z + dz], r, sg); } return s;
  });
}
function lathePlate(s, c, r, sg) { const ring = (k, h) => Array.from({ length: 17 }, (_, i) => { const a = (i / 16) * Math.PI * 2; return [c[0] + sg * h, c[1] + Math.cos(a) * r * k, c[2] + Math.sin(a) * r * k]; }); loft(s, [ring(1.1, 0), ring(1.05, 0.0012), ring(0.92, 0.0004)], ALLOY, { closed: true, flip: sg > 0 }); loft(s, [ring(0.95, 0.0005), ring(0.02, 0.0005)], DARK, { closed: true, flip: sg > 0 }); }

/** Main hoop, front legs along the pillars, a cross behind the seats and a harness bar. `under(z, x)` is the height of the skin. */
export function rollCage(s, under, L) {
  const r = 0.019, top = (z, x) => (under(z, x) ?? 1.2) - 0.045, hz = 0.46, T = (pts, k = r) => tube(s, pts, k, L, { seg: 8 }), arch = flow([[0.665, 0.30], [0.665, 0.80], [0.625, 1.02], [0.555, top(hz, 0.555)], [0.42, top(hz, 0.42)], [0, top(hz, 0)]], { step: 0.07 });
  T([...arch.map(([x, y]) => [x, y, hz]), ...[...arch].reverse().slice(1).map(([x, y]) => [-x, y, hz])]); T([[-0.655, 0.86, hz], [0.655, 0.86, hz]], 0.016); T([[-0.655, 0.36, hz], [0.545, top(hz, 0.55), hz]], 0.016);
  for (const sg of [-1, 1]) { const run = [[0.40, 0.550], [0.10, 0.552], [-0.18, 0.560], [-0.42, 0.592], [-0.62, 0.628]].map(([z, x]) => [sg * x, top(z, x), z]); T([[sg * 0.555, top(hz, 0.555), hz], ...run, [sg * 0.665, 0.62, -0.74], [sg * 0.67, 0.25, -0.76]]); T([[sg * 0.655, 0.36, hz], [sg * 0.672, 0.58, -0.10], [sg * 0.668, 0.52, -0.74]], 0.016); T([[sg * 0.50, top(hz, 0.5), hz], [sg * 0.52, 0.78, 1.20]], 0.016); }
}

/** An intercooler core with its end tanks and pipes, across the car behind the lower bumper. */
export function cooler(s, { z = -2.10, y = 0.300, half = 0.50, tall = 0.105 } = {}) {
  const CORE = look(K.part, [0.40, 0.41, 0.42], 0.36, 1); box(s, [0, y, z + 0.045], [half, tall, 0.032], look(K.part, [0.03, 0.03, 0.032], 0.6, 0.4));
  slats(s, Array.from({ length: 10 }, (_, i) => { const yy = y - tall + (2 * tall * (i + 0.5)) / 10; return [[-half, yy, z + 0.006], [half, yy, z + 0.006]]; }), CORE, { chord: 0.016, thick: 0.007, lean: 0 });
  for (const sg of [-1, 1]) { tube(s, [[sg * (half + 0.030), y - tall, z + 0.03], [sg * (half + 0.036), y, z + 0.03], [sg * (half + 0.030), y + tall, z + 0.03]], 0.042, ALLOY, { seg: 14 }); }
  return s;
}

/** One great pipe out of the bumper, blued at its mouth. */
export function bigPipe(s, [x, y, z]) {
  const TITAN = look(K.part, [0.52, 0.50, 0.50], 0.22, 1), BLUED = look(K.part, [0.20, 0.17, 0.42], 0.2, 1); tube(s, [[x, y - 0.010, z - 0.62], [x, y - 0.004, z - 0.30], [x, y - 0.002, z - 0.20]], [0.050, 0.078, 0.078], TITAN, { seg: 28 });
  pipe(s, [[x, y - 0.002, z - 0.20], [x, y, z - 0.07], [x, y + 0.001, z - 0.02]], [0.060, 0.060, 0.062], TITAN, { seg: 32, deep: 0.16, wall: 0.06 }); sweep(s, Array.from({ length: 25 }, (_, i) => { const a = (i / 24) * Math.PI * 2; return { p: [x + Math.cos(a) * 0.061, y + Math.sin(a) * 0.061, z - 0.030], n: [Math.cos(a), Math.sin(a), 0] }; }), bar(0.018, 0.0016, 0.3), BLUED, { closed: true }); return s;
}

/** A bonnet pin: a round plate, the pin and its spring clip. */
export function bonnetPin(s, { p, n }) {
  const t = lathe(new Soup(), [[0.024, 0], [0.024, 0.0025], [0.021, 0.0035], [0.009, 0.0035], [0.0075, 0.006], [0.0062, 0.020], [0.001, 0.0225]], STEEL, 18), u = norm(cross(n, [0, 0, 1])), v = cross(n, u);
  solid(s, (q) => q.append(t.transform(([h, a, b]) => add(p, add(scale(n, h), add(scale(u, a), scale(v, b)))), ([h, a, b]) => add(scale(n, h), add(scale(u, a), scale(v, b)))))); const at = (a, b, h) => add(p, add(scale(n, h), add(scale(u, a), scale(v, b)))); tube(s, [at(-0.012, 0, 0.012), at(0.016, 0, 0.012), at(0.026, 0.008, 0.009), at(0.016, 0.014, 0.008), at(-0.004, 0.013, 0.010)], 0.0016, STEEL, { seg: 5 }); return s;
}
export { GLOSS, rod, SATIN };
