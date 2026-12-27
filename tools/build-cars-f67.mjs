// Tsubame 67: a grand prix car of the cigar years, modelled here from nothing.
import { caliper, rimSpan } from './build-cars-caliper.mjs';
import { ACCENT, ALLOY, BLACK, bothSides, CHROME, coilover, DARK_METAL, driver, loft, PAINT, pipe, raceRim, STEEL, steeringWheel, turnedTyre } from './build-cars-kit.mjs';
import { ACCENT as RED, BLACK as INK, smooth, WHITE } from './build-cars-livery.mjs';
import { KIND as P, look, Soup } from './build-cars-mesh.mjs';
import { box, cylinder, ellipsoid, lathe, tube } from './build-cars-parts.mjs';

/** Hull sections: z, half width, bottom, top, squareness. */
const HULL = [[-2.02, 0.125, 0.285, 0.455, 2.0], [-1.985, 0.165, 0.255, 0.492, 2.0], [-1.9, 0.208, 0.226, 0.532, 2.05], [-1.7, 0.255, 0.192, 0.585, 2.1], [-1.4, 0.295, 0.162, 0.632, 2.2], [-1.0, 0.325, 0.142, 0.676, 2.3], [-0.6, 0.347, 0.132, 0.712, 2.4], [-0.2, 0.36, 0.128, 0.738, 2.45], [0.2, 0.366, 0.128, 0.752, 2.45], [0.55, 0.362, 0.130, 0.752, 2.4], [0.78, 0.350, 0.136, 0.730, 2.35], [0.92, 0.338, 0.142, 0.705, 2.3]];
const COCKPIT = { z: 0.13, half: 0.47, w: 0.25 };
const MAGNESIUM = look(P.part, [0.44, 0.37, 0.24], 0.36, 0.95), LEATHER = look(P.interior, [0.055, 0.022, 0.012], 0.55, 0), ARM = look(P.part, [0.72, 0.72, 0.74], 0.14, 1), HOT = look(P.part, [0.80, 0.77, 0.70], 0.42, 0.25), CAST = look(P.part, [0.36, 0.36, 0.37], 0.45, 0.9);

function section(z) {
  let i = 0; while (i < HULL.length - 2 && HULL[i + 1][0] < z) i++;
  const p = (k) => HULL[Math.max(0, Math.min(HULL.length - 1, k))], a = p(i), b = p(i + 1), t = Math.max(0, Math.min(1, (z - a[0]) / (b[0] - a[0])));
  const slope = (k, c) => { const u = p(k - 1), v = p(k + 1); return (v[c] - u[c]) / (v[0] - u[0] || 1); }, h = b[0] - a[0];
  return [1, 2, 3, 4].map((c) => { const tt = t * t, ttt = tt * t; return (2 * ttt - 3 * tt + 1) * a[c] + (ttt - 2 * tt + t) * h * slope(i, c) + (-2 * ttt + 3 * tt) * b[c] + (ttt - tt) * h * slope(i + 1, c); });
}
/** Point on the hull at height angle `a`: 0 the right flank, quarter turn the top. */
function hull(z, a, grow = 0) {
  const [w, lo, hi, n] = section(z), c = Math.cos(a), s = Math.sin(a), e = 2 / n;
  return [Math.sign(c) * Math.abs(c) ** e * (w + grow), (lo + hi) / 2 + Math.sign(s) * Math.abs(s) ** e * ((hi - lo) / 2 + grow), z];
}
const opening = (z) => { const t = (z - COCKPIT.z) / COCKPIT.half; return Math.abs(t) < 1 ? COCKPIT.w * (1 - Math.abs(t) ** 2.6) ** 0.5 : 0; };
/** Angle from the vertical at which the hull is `x` away from the middle. */
function angleAt(z, x) { if (x <= 0) return 0; let lo = 0, hi = Math.PI / 2; for (let k = 0; k < 24; k++) { const m = (lo + hi) / 2; if (hull(z, Math.PI / 2 - m)[0] < x) lo = m; else hi = m; } return (lo + hi) / 2; }

export const f67 = {
  id: 'f67', lods: [76000, 17000, 4800], wheelTris: 8000, tyre: 'letters', rim2: 220, curve: 0, defines: ['CLASSIC'],
  credit: 'Modelled for this game',
  model(ctx) {
    const { shape: sh, soups } = ctx;
    for (const [end, R, w, bead] of [['F', sh.radiusFront, sh.tyreFront, 0.20], ['R', sh.radiusRear, sh.tyreRear, 0.205]]) {
      const rim = raceRim(bead, w * 0.92, { spokes: 8, dish: end === 'F' ? 0.045 : 0.075, face: MAGNESIUM, lip: MAGNESIUM, spokeW: 0.05, hub: 0.062, taper: 1.05, deep: 0.03 });
      spinner(rim, w * 0.92 * 0.45 - (end === 'F' ? 0.045 : 0.075)); soups[`rim${end}`] = rim;
      soups[`tyre${end}`] = turnedTyre(R, w, bead, { round: 0.22, bulge: 0.10, seg: 84 });
    }
  },
  extra(ctx) {
    const { body, glass, soups, wheel, shape } = ctx;
    ctx.caliper = caliper(wheel.F.R, rimSpan(soups.rimF), [0.30, 0.30, 0.31]);
    shell(body); cockpit(body, glass); engine(body); suspension(body, shape); pipes(body);
    driver(body, [0, 0.80, 0.26], { recline: 0.62, wheel: [0, 0.635, -0.20], size: 0.94, suit: [0.42, 0.41, 0.38] });
  },
  livery: {
    box: [0.95, 2.1, 0.05, 1.05],
    design(l) {
      const roundel = (v, c, r, dir) => { v.disc(c, r + 0.012, INK, dir ? { ry: r + 0.012 } : {}); v.disc(c, r, WHITE); v.text(c, r * 1.05, '11', INK, { font: 'poster', ...(dir ? { dir } : {}) }); };
      l.sides((v) => {
        v.poly([[-2.1, 0], [-1.66, 0], [-1.60, 1.05], [-2.1, 1.05]], RED); v.poly([[-1.62, 0], [-1.585, 0], [-1.525, 1.05], [-1.56, 1.05]], WHITE);
        v.line(smooth([[-1.55, 0.44], [-0.6, 0.435], [0.95, 0.425]], false), 0.028, RED); v.line([[-1.55, 0.405], [0.95, 0.395]], 0.008, WHITE);
        roundel(v, [0.60, 0.44], 0.135); v.text([-1.02, 0.535], 0.05, 'Tsubame', WHITE, { font: 'hand', skew: 6 }); v.text([-0.28, 0.245], 0.032, 'HAYATE MOTOR OIL', WHITE, { font: 'plain' });
      });
      l.top.poly([[-2.1, -0.4], [-1.60, -0.4], [-1.60, 0.4], [-2.1, 0.4]], RED); l.top.poly([[-1.575, -0.4], [-1.54, -0.4], [-1.54, 0.4], [-1.575, 0.4]], WHITE);
      l.halves((v, sg) => v.line([[-1.54, sg * 0.055], [0.95, sg * 0.055]], 0.05, RED)); roundel(l.top, [-0.98, 0], 0.17, 'back');
    },
  },
};

/** Knock-off nut with two ears. */
function spinner(s, x) {
  lathe(s, [[0.05, x], [0.047, x + 0.028], [0.03, x + 0.036], [0.001, x + 0.036]], CHROME, 24);
  for (const a of [0.4, 0.4 + Math.PI]) tube(s, [[x + 0.018, Math.cos(a) * 0.035, Math.sin(a) * 0.035], [x + 0.03, Math.cos(a) * 0.075, Math.sin(a) * 0.075]], [0.013, 0.008], CHROME, { seg: 8 });
}

const rivet = (s, p) => ellipsoid(s, p, [0.0045, 0.0045, 0.0045], look(P.paint, [0.9, 0.9, 0.9], 0.3, 0.4), { seg: 6, rows: 4 });

function shell(body) {
  const stations = []; for (let i = 0; i <= 74; i++) stations.push(-2.02 + (2.94 * i) / 74);
  const N = 64, rows = stations.map((z) => { const a0 = angleAt(z, opening(z)); return Array.from({ length: N + 1 }, (_, j) => hull(z, Math.PI / 2 - a0 - (j / N) * (Math.PI * 2 - 2 * a0))); });
  loft(body, rows, PAINT, {});
  // Inside of the tub, seen past the driver.
  loft(body, rows.filter((_, i) => stations[i] > -0.42 && stations[i] < 0.66).map((r) => r.map(([x, y, z]) => [x * 0.955, y - 0.012 * Math.sign(y - 0.44), z])), look(P.interior, [0.10, 0.10, 0.105], 0.5, 0.6), { flip: true });
  // Rolled edge round the cockpit.
  const edge = []; for (let k = 0; k <= 48; k++) { const t = (k / 48) * Math.PI * 2, u = Math.sin(t), z = COCKPIT.z - Math.cos(t) * COCKPIT.half * 0.999, x = opening(z), p = hull(z, Math.PI / 2 - angleAt(z, x)); edge.push([Math.sign(u) * x, p[1] + 0.004, z]); }
  tube(body, edge, 0.013, LEATHER, { seg: 8, caps: false });
  // Nose opening: bright ring, dark duct, slatted radiator.
  const ring = Array.from({ length: 33 }, (_, j) => hull(-2.018, (j / 32) * Math.PI * 2)); tube(body, ring, 0.011, CHROME, { seg: 8, caps: false });
  const duct = (z, k) => ring.map(([x, y]) => [x * k, 0.37 + (y - 0.37) * k, z]); loft(body, [duct(-2.018, 0.98), duct(-1.80, 1.15)], BLACK, { closed: false }); loft(body, [duct(-1.80, 1.15), duct(-1.795, 0.01)], BLACK, {});
  for (let k = -5; k <= 5; k++) box(body, [0, 0.37 + k * 0.014, -1.86], [0.125 * Math.sqrt(1 - (k / 6.4) ** 2), 0.0022, 0.006], ALLOY);
  // Seams with rivets, belly panels and quick fasteners.
  for (const z of [-1.52, -0.62, 0.72]) {
    const line = Array.from({ length: 41 }, (_, j) => hull(z, -0.75 + (j / 40) * (Math.PI + 1.5), 0.0008)); tube(body, line, 0.0017, BLACK, { seg: 4, caps: false });
    for (const dz of [-0.02, 0.02]) for (let j = 0; j <= 22; j++) { const a = -0.6 + (j / 22) * (Math.PI + 1.2), p = hull(z + dz, a, 0.0006); if (Math.abs(p[0]) > opening(z + dz) + 0.012) rivet(body, p); }
  }
  bothSides(body, (s) => { for (let i = 0; i < 26; i++) { const z = -1.42 + i * 0.083; rivet(s, hull(z, -0.42, 0.0006)); } tube(s, Array.from({ length: 24 }, (_, i) => hull(-1.5 + i * 0.1, -0.37, 0.0006)), 0.0016, BLACK, { seg: 4 }); return s; });
  lathePart(body, [0.17, 0.735, -0.62], 0.038, 0.016); // fuel filler
  bothSides(body, (s) => { // NACA-like ducts beside the cockpit and a mirror on its stalk
    cylinder(s, hull(-0.42, 0.95), [0.385, 0.80, -0.44], 0.006, CHROME, { seg: 6 }); ellipsoid(s, [0.395, 0.815, -0.44], [0.055, 0.033, 0.03], CHROME, { seg: 16, rows: 8 }); ellipsoid(s, [0.395, 0.815, -0.422], [0.047, 0.026, 0.014], look(P.part, [0.7, 0.72, 0.76], 0.02, 1), { seg: 14, rows: 6 });
    return s;
  });
}
function lathePart(s, c, r, h) { const t = lathe(new Soup(), [[r, 0], [r, h * 0.7], [r * 0.85, h], [0.001, h]], CHROME, 20); t.transform((p) => [c[0] + p[1], c[1] + p[0], c[2] + p[2]], (n) => [n[1], n[0], n[2]]); t.flip(); s.append(t); }

function cockpit(body, glass) {
  // Windscreen: a low perspex wrap, taller in the middle.
  const cols = 28, foot = [], top = [];
  for (let j = 0; j <= cols; j++) { const u = -1 + (2 * j) / cols, t = u * 1.32, z = COCKPIT.z - Math.cos(t) * (COCKPIT.half + 0.02), x = Math.sign(u) * opening(Math.max(z, COCKPIT.z - COCKPIT.half * 0.9995)) * (Math.abs(u) > 0.02 ? 1.03 : 0), p = hull(z, Math.PI / 2 - angleAt(z, Math.abs(x))), h = 0.135 * (1 - Math.abs(u) ** 2.6) + 0.012; foot.push([x, p[1] - 0.002, z]); top.push([x * 0.93, p[1] + h, z + h * 0.62]); }
  const mid = foot.map((p, j) => p.map((v, a) => (v + top[j][a]) / 2 - (a === 2 ? 0.012 : 0)));
  loft(glass, [foot, mid, top], look(P.part, [0.02, 0.02, 0.02], 0.05, 0), {}); tube(body, top, 0.0035, CHROME, { seg: 6, caps: false }); tube(body, foot, 0.004, ALLOY, { seg: 6, caps: false });
  // Seat back, dash with three dials, wooden wheel, gear lever.
  const back = []; for (let i = 0; i <= 8; i++) { const t = i / 8; back.push(Array.from({ length: 13 }, (_, j) => { const u = -1 + j / 6; return [u * 0.24, 0.20 + 0.50 * t, 0.36 + 0.24 * t - 0.09 * u * u]; })); }
  loft(body, back, LEATHER, {});
  box(body, [0, 0.625, -0.33], [0.22, 0.05, 0.008], look(P.interior, [0.05, 0.05, 0.052], 0.35, 0.7));
  for (const [x, r] of [[-0.10, 0.027], [0, 0.036], [0.10, 0.027]]) { const d = lathe(new Soup(), [[r, 0], [r, 0.012], [r * 0.9, 0.012], [r * 0.88, 0.004], [0.001, 0.004]], look(P.interior, [0.55, 0.55, 0.52], 0.25, 0.4), 20); d.transform((p) => [x + p[2], 0.632 + p[1], -0.322 + p[0]], (n) => [n[2], n[1], n[0]]); d.flip(); body.append(d); }
  steeringWheel(body, [0, 0.635, -0.21], 0.165, 0.34, look(P.interior, [0.15, 0.055, 0.018], 0.28, 0), { spokeLook: ALLOY });
  // Roll hoop.
  tube(body, [[-0.17, 0.70, 0.64], [-0.155, 0.90, 0.63], [-0.08, 0.975, 0.63], [0.08, 0.975, 0.63], [0.155, 0.90, 0.63], [0.17, 0.70, 0.64]], 0.014, ARM, { seg: 10 }); tube(body, [[0.10, 0.96, 0.63], [0.13, 0.66, 0.92]], 0.010, ARM, { seg: 8 }); tube(body, [[-0.10, 0.96, 0.63], [-0.13, 0.66, 0.92]], 0.010, ARM, { seg: 8 });
}

/** Twelve cylinders in a V with a trumpet over each, ribbed cam covers, plug leads and the gearbox behind. */
function engine(body) {
  box(body, [0, 0.33, 1.17], [0.13, 0.15, 0.34], CAST); box(body, [0, 0.185, 1.17], [0.16, 0.025, 0.33], CAST);
  for (const sg of [-1, 1]) {
    const t = new Soup(); box(t, [0, 0, 0], [0.066, 0.12, 0.325], CAST); box(t, [0, 0.135, 0], [0.078, 0.028, 0.335], ACCENT); for (let k = 0; k < 9; k++) box(t, [0, 0.166, -0.28 + k * 0.07], [0.055, 0.004, 0.010], ACCENT); for (let k = 0; k < 7; k++) cylinder(t, [0.081, 0.135, -0.30 + k * 0.1], [0.087, 0.135, -0.30 + k * 0.1], 0.008, STEEL, { seg: 8 });
    const a = sg * 0.52, c = Math.cos(a), s = Math.sin(a); t.transform(([x, y, z]) => [sg * 0.125 + x * c + y * s, 0.50 - x * s + y * c, 1.17 + z], ([x, y, z]) => [x * c + y * s, -x * s + y * c, z]); body.append(t);
    for (let k = 0; k < 6; k++) { // trumpets
      const z = 0.90 + k * 0.107, h = lathe(new Soup(), [[0.021, 0], [0.021, 0.10], [0.024, 0.125], [0.033, 0.142], [0.037, 0.146], [0.034, 0.143], [0.021, 0.12], [0.017, 0.04], [0.001, 0.04]], k % 2 ? CHROME : CHROME, 18), lean = sg * 0.16, cc = Math.cos(lean), ss = Math.sin(lean);
      h.transform((p) => [sg * 0.045 + p[1] * cc + p[0] * ss, 0.655 - p[1] * ss + p[0] * cc, z + p[2]], (n) => [n[1] * cc + n[0] * ss, -n[1] * ss + n[0] * cc, n[2]]); h.flip(); body.append(h);
      tube(body, [[sg * 0.225, 0.64, z], [sg * 0.17, 0.72, z + 0.02], [sg * 0.10, 0.66, 1.52]], 0.0045, look(P.part, [0.5, 0.05, 0.02], 0.5, 0), { seg: 5, caps: false });
    }
  }
  box(body, [0, 0.60, 1.17], [0.075, 0.05, 0.32], CAST); for (const x of [-0.06, 0.06]) cylinder(body, [x, 0.62, 1.51], [x, 0.62, 1.60], 0.036, BLACK, { seg: 16 });
  // Gearbox, bell housing, oil cooler and catch tank.
  const g = lathe(new Soup(), [[0.001, -0.02], [0.155, -0.02], [0.155, 0.04], [0.115, 0.12], [0.105, 0.34], [0.085, 0.38], [0.055, 0.44], [0.001, 0.44]], CAST, 28); g.transform((p) => [p[2], 0.355 + p[1], 1.50 + p[0]], (n) => [n[2], n[1], n[0]]); g.flip(); body.append(g);
  for (let k = 0; k < 7; k++) box(body, [0, 0.355, 1.64 + k * 0.032], [0.125, 0.10, 0.004], CAST);
  box(body, [0, 0.56, 1.83], [0.12, 0.05, 0.02], BLACK); for (let k = -4; k <= 4; k++) box(body, [0, 0.56 + k * 0.011, 1.852], [0.115, 0.0018, 0.003], ALLOY);
  cylinder(body, [0.20, 0.26, 1.50], [0.20, 0.26, 1.72], 0.05, ALLOY, { seg: 18 });
}

function suspension(body, sh) {
  const F = -sh.frontAxle, R = sh.rearAxle, yf = sh.radiusFront, yr = sh.radiusRear;
  bothSides(body, (s) => {
    const xf = sh.trackFront - sh.tyreFront / 2 + 0.02, xr = sh.trackRear - sh.tyreRear / 2 + 0.03;
    // Front: a rocker on top, a wide wishbone below, steering arm, anti-roll bar, coil over damper.
    for (const dz of [-0.16, 0.16]) { tube(s, [[0.27, yf - 0.10, F + dz], [xf, yf - 0.115, F]], 0.011, ARM, { seg: 8 }); tube(s, [[0.265, yf + 0.13, F + dz * 0.8], [xf, yf + 0.115, F]], 0.010, ARM, { seg: 8 }); }
    tube(s, [[0.25, yf + 0.04, F + 0.13], [xf, yf + 0.03, F + 0.12]], 0.008, ARM, { seg: 7 }); cylinder(s, [xf, yf - 0.13, F], [xf, yf + 0.13, F], 0.02, CAST, { seg: 12 }); cylinder(s, [xf - 0.02, yf, F], [sh.trackFront, yf, F], 0.03, CAST, { seg: 14 });
    coilover(s, [0.30, yf + 0.27, F + 0.02], [xf - 0.06, yf - 0.09, F + 0.02], 0.028, look(P.part, [0.6, 0.45, 0.05], 0.4, 0.1), ARM, { turns: 8 });
    // Rear: half shaft with two joints, wishbones, long radius rods to the tub.
    cylinder(s, [0.11, 0.36, R], [xr, yr, R], 0.019, STEEL, { seg: 12 }); for (const x of [0.17, xr - 0.06]) cylinder(s, [x, 0.36 + ((yr - 0.36) * (x - 0.11)) / (xr - 0.11), R], [x + 0.045, 0.36 + ((yr - 0.36) * (x - 0.07)) / (xr - 0.11), R], 0.036, CAST, { seg: 14 });
    for (const dz of [-0.12, 0.14]) tube(s, [[0.13, yr - 0.14, R + dz], [xr, yr - 0.13, R + dz * 0.3]], 0.011, ARM, { seg: 8 }); tube(s, [[0.12, yr + 0.15, R + 0.05], [xr, yr + 0.14, R]], 0.011, ARM, { seg: 8 });
    tube(s, [[0.335, 0.27, 0.42], [xr, yr - 0.10, R - 0.05]], 0.011, ARM, { seg: 8 }); tube(s, [[0.33, 0.56, 0.48], [xr, yr + 0.12, R - 0.05]], 0.011, ARM, { seg: 8 });
    cylinder(s, [xr, yr - 0.15, R], [xr, yr + 0.15, R], 0.024, CAST, { seg: 12 }); cylinder(s, [xr - 0.02, yr, R], [sh.trackRear, yr, R], 0.034, CAST, { seg: 14 });
    coilover(s, [0.22, yr + 0.30, R + 0.07], [xr - 0.05, yr - 0.10, R + 0.07], 0.030, look(P.part, [0.6, 0.45, 0.05], 0.4, 0.1), ARM, { turns: 8 });
    return s;
  });
  void DARK_METAL;
}

/** Six short pipes a side sweep into one long tail pipe that ends behind the gearbox. */
function pipes(body) {
  bothSides(body, (s) => {
    for (let k = 0; k < 6; k++) { const z = 0.90 + k * 0.107, d = 1.62 + k * 0.012; tube(s, [[0.215, 0.545, z], [0.285, 0.52, z + 0.03], [0.30 - k * 0.006, 0.475 + (k % 3) * 0.022, z + 0.14], [0.27 - (k % 2) * 0.03, 0.47 + (k % 3) * 0.016, 1.52], [0.185, 0.47, d]], 0.0165, HOT, { seg: 9, caps: false }); }
    pipe(s, [[0.19, 0.47, 1.58], [0.175, 0.47, 1.68], [0.163, 0.47, 1.80], [0.16, 0.47, 2.03]], [0.040, 0.034, 0.037, 0.050], HOT, { seg: 22, deep: 0.16 });
    return s;
  });
}
