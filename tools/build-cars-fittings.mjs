// Fittings for cars made with tools/build-cars-body.mjs: wheels, cabins, mirrors, wipers, lamps, meshes, slats.
import { bar, rod, sweep } from './build-cars-body.mjs';
import { ALLOY, BLACK, CARBON, driver, loft, STEEL } from './build-cars-kit.mjs';
import { add, cross, dot, KIND as K, look, norm, scale, Soup, sub } from './build-cars-mesh.mjs';
import { box, cylinder, ellipsoid, lathe, tube } from './build-cars-parts.mjs';

export const MIRROR = look(K.part, [0.72, 0.74, 0.78], 0.02, 1), GLOSS = look(K.part, [0.006, 0.006, 0.007], 0.06, 0.1), SATIN = look(K.part, [0.03, 0.03, 0.032], 0.38, 0.6), DARK = look(K.part, [0.008, 0.008, 0.009], 0.85, 0), CLOTH = look(K.interior, [0.028, 0.028, 0.031], 0.9, 0), HIDE = look(K.interior, [0.05, 0.05, 0.055], 0.55, 0);

/**
 * A forged wheel, hub at the origin, outer face towards +x. `design`: 'y' split spokes, 'star' single spokes, 'mesh' crossed spokes, 'turbine' curved
 * blades, 'dish' deep lip with short spokes, 'disc' closed cover with slots. `bead` radius, `w` width, `dish` how far the hub lies behind the lip.
 */
export function forgedRim(bead, w, { design = 'y', spokes = 10, dish = 0.055, face = SATIN, edge = ALLOY, barrel = SATIN, nut = look(K.accent, [1, 1, 1], 0.3, 0.6), width = 0.030, deep = 0.034, hub = 0.058, seg = 64, bolts = 0 } = {}) {
  const s = new Soup(), out = (w / 2) * 0.94, r1 = bead * 0.955, lipIn = design === 'dish' ? 0.075 : 0.016, r2 = bead * 0.875;
  lathe(s, [[bead * 0.985, out - 0.010], [bead, out - 0.004], [bead * 0.994, out], [r1 + 0.003, out], [r1, out - 0.004]], edge, seg);
  lathe(s, [[r1, out - 0.004], [r1 - 0.004, out - lipIn], [r2, out - lipIn - 0.030], [r2 * 0.97, 0], [r2 * 0.985, -out * 0.7], [r1, -out], [bead, -out]], barrel, seg);
  const xL = out - lipIn - 0.004, xH = out - dish - (design === 'dish' ? 0.02 : 0), R0 = hub * 0.9, R1 = r1 - 0.002;
  // The front of a spoke: flat with chamfers, sides drawn in towards the back. The narrow chamfer catches the light.
  const section = [[-0.62, -1], [-0.92, -0.45], [-1, -0.12], [-0.72, 0], [0, 0.03], [0.72, 0], [1, -0.12], [0.92, -0.45], [0.62, -1]];
  const spoke = (at, wide, n = 8, thick = deep) => { const rows = []; for (let i = 0; i <= n; i++) { const t = i / n, [r, a, a2] = at(t), hw = wide(t) / 2, x = xH + (xL - xH) * ((r - R0) / (R1 - R0)) ** 1.7, d = thick * (1.2 - 0.5 * t), c = Math.cos(a), q = Math.sin(a), c2 = Math.cos(a2 ?? a), q2 = Math.sin(a2 ?? a); rows.push(section.map(([u, v]) => [x + v * d, c * r - q2 * u * hw, q * r + c2 * u * hw])); } loft(s, rows, (i, j) => (j === 2 || j === 5 ? edge : face), {}); };
  const r = (t, a = R0, b = R1) => a + (b - a) * t, foot = (t, k = 0.7) => 1 + k * Math.max(0, (t - 0.8) / 0.2) ** 2;
  for (let k = 0; k < spokes; k++) {
    const a = (k / spokes) * Math.PI * 2, gapA = (Math.PI * 2) / spokes;
    if (design === 'y') { const m = 0.42; spoke((t) => [r(t * m), a], (t) => width * (1.25 - 0.25 * t), 4); for (const sg of [-1, 1]) spoke((t) => { const q = m - 0.05 + (1 - m + 0.05) * t; return [r(q), a + sg * gapA * 0.27 * Math.sin((t * Math.PI) / 2) ** 1.15]; }, (t) => width * (0.72 - 0.12 * t) * foot(t), 8); }
    else if (design === 'mesh') for (const sg of [-1, 1]) spoke((t) => [r(t), a + sg * gapA * (t - 0.12) * 0.98], (t) => width * (0.72 - 0.18 * t) * foot(t), 9, deep * (sg > 0 ? 1 : 0.94));
    else if (design === 'turbine') spoke((t) => [r(t), a + 0.42 * t ** 1.3], (t) => width * (0.8 + 0.7 * t), 9);
    else if (design === 'disc') { const b = a + gapA * 0.86; for (let j = 0; j < 4; j++) { const p = a + ((b - a) * j) / 4, q = a + ((b - a) * (j + 1)) / 4, row = (g) => Array.from({ length: 6 }, (_, i) => { const u = i / 5, rr = R0 + 0.02 + (R1 - R0 - 0.03) * u; return [xH + (xL - xH) * u ** 1.4 + 0.012 * Math.sin((Math.PI * (g - a)) / (b - a)), Math.cos(g) * rr, Math.sin(g) * rr]; }); loft(s, [row(p), row(q)], face, { flip: true }); } }
    else spoke((t) => [r(t), a], (t) => width * (1.35 - 0.35 * t) * foot(t, 1.1), 8);
  }
  lathe(s, [[hub * 1.45, xH - deep], [hub * 1.35, xH - 0.004], [hub * 1.2, xH + 0.004], [hub * 0.75, xH + 0.006], [hub * 0.70, xH + 0.001]], face, 36);
  if (bolts) for (let k = 0; k < bolts; k++) { const a = ((k + 0.5) / bolts) * Math.PI * 2, y = Math.cos(a) * hub * 0.98, z = Math.sin(a) * hub * 0.98; cylinder(s, [xH - 0.006, y, z], [xH + 0.007, y, z], 0.0085, STEEL, { seg: 6 }); lathe(s, [[hub * 0.62, xH], [hub * 0.58, xH + 0.009], [0.001, xH + 0.011]], nut, 24); }
  else { lathe(s, [[hub * 0.68, xH], [hub * 0.66, xH + 0.016], [hub * 0.60, xH + 0.020], [hub * 0.42, xH + 0.020], [hub * 0.38, xH + 0.012], [0.001, xH + 0.013]], nut, 6); lathe(s, [[hub * 0.36, xH + 0.012], [hub * 0.33, xH + 0.017], [0.001, xH + 0.018]], STEEL, 20); }
  return s;
}

/** Honeycomb or bars behind an opening: `frame(u, v)` in 0..1 gives a point; the pattern is drawn as thin ribs. Cheap: `nu` by `nv` ribs. */
export function grille(s, frame, nu, nv, L, { r = 0.0028, slant = 0.5, steps = 8 } = {}) {
  const lineOf = (fn) => { const pts = Array.from({ length: steps + 1 }, (_, i) => fn(i / steps)).filter(([u, v]) => u >= -1e-6 && u <= 1.000001 && v >= -1e-6 && v <= 1.000001); if (pts.length > 1) tube(s, pts.map(([u, v]) => frame(Math.min(1, Math.max(0, u)), Math.min(1, Math.max(0, v)))), r, L, { seg: 4, caps: false }); };
  const span = nv ? 1 / nv : 1; for (let k = 0; k <= nv; k++) lineOf((t) => [t, k * span]);
  for (let k = 0; k <= nu; k++) lineOf((t) => [(k + slant * (t - 0.5)) / nu, t]); return s;
}

/** A sculpted seat: base point on the floor, `w` half width. Two shells: a hard back and a padded front with bolsters. */
export function bucket(s, [x, y, z], { w = 0.235, h = 0.66, lean = 0.42, pad = HIDE, shell = CARBON, stripe = look(K.accent, [1, 1, 1], 0.6, 0) } = {}) {
  const back = (t, u, d) => { const ww = w * (t < 0.30 ? 0.86 + 0.14 * (t / 0.30) : t < 0.68 ? 1 : 1 - 0.52 * ((t - 0.68) / 0.32) ** 1.3), bol = Math.abs(u) ** 3 * (0.10 * (1 - Math.abs(t - 0.4) * 1.1)); return [x + u * ww, y + 0.13 + h * t * Math.cos(lean), z + 0.12 + h * t * Math.sin(lean) - bol + d]; };
  const rows = (n, m, fn) => Array.from({ length: n + 1 }, (_, i) => Array.from({ length: m + 1 }, (_, j) => fn(i / n, -1 + (2 * j) / m)));
  loft(s, rows(9, 14, (t, u) => back(t, u, -0.035 * (1 - u ** 8) * Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.1)) ** 0.4)), (i, j) => (j === 6 || j === 7 ? stripe : pad)); loft(s, rows(6, 10, (t, u) => back(t, u, 0.035)), shell, { flip: true });
  loft(s, rows(7, 14, (t, u) => [x + u * w * (0.93 + 0.07 * Math.sin(Math.PI * t)), y + 0.135 + 0.075 * Math.abs(u) ** 3 + 0.075 * t ** 1.4, z + 0.16 - 0.50 * t]), (i, j) => (j === 6 || j === 7 ? stripe : pad)); loft(s, [[-1, 0.205], [1, 0.205]].map(([u, q]) => [[x + u * w * 0.9, y + q, z - 0.34], [x + u * w * 0.9, y + 0.03, z - 0.30]]), shell, {}); return s;
}

/** A flat-bottomed steering wheel with a small screen and paddles; `c` middle, `tilt` radians back. */
export function sportsWheel(s, c, r = 0.165, tilt = 0.4, { rim = HIDE, mark = look(K.accent, [1, 1, 1], 0.5, 0) } = {}) {
  const at = (x, y, z) => [c[0] + x, c[1] + y * Math.cos(tilt) - z * Math.sin(tilt), c[2] + y * Math.sin(tilt) + z * Math.cos(tilt)], pts = Array.from({ length: 33 }, (_, i) => { const a = (i / 32) * Math.PI * 2, y = Math.max(-0.74, Math.cos(a)); return at(Math.sin(a) * r, y * r, 0); });
  tube(s, pts, r * 0.095, rim, { seg: 8, caps: false }); tube(s, [at(-0.012, r, 0.002), at(0.012, r, 0.002)], r * 0.105, mark, { seg: 8 });
  for (const [x, y] of [[-r, 0], [r, 0], [0, -r * 0.74]]) tube(s, [at(x, y, 0), at(x * 0.3, y * 0.3, -0.012)], [0.010, 0.016], SATIN, { seg: 6 }); ellipsoid(s, at(0, 0, -0.010), [r * 0.36, r * 0.30, 0.022], rim, { seg: 14, rows: 6 }); tube(s, [at(0, 0, -0.02), at(0, -0.01, -0.16)], 0.026, rim, { seg: 10 });
  for (const sg of [-1, 1]) box(s, at(sg * r * 0.62, r * 0.12, -0.034), [r * 0.17, r * 0.20, 0.003], ALLOY, { pitch: tilt }); return s;
}

/**
 * A cabin for two: tub, two seats, dash with a screen, wheel, tunnel, doors and a driver. `x` seat distance from the middle (the driver sits at +x), `floor`
 * height, `eye` [y, z] of the driver, `half(z)` inner half width, `front`/`back` z of the bulkheads, `dash` [y, z].
 */
export function cabin(s, { x = 0.36, floor = 0.17, eye = [0.88, 0.17], half = () => 0.72, front = -0.72, back = 0.52, dash = [0.70, -0.36], belt = 0.68, recline = 0.42, trim = look(K.accent, [1, 1, 1], 0.6, 0), suit, passenger = true } = {}) {
  const zs = Array.from({ length: 9 }, (_, i) => front + ((back - front) * i) / 8), tub = zs.map((z) => { const w = half(z); return [[-w, belt, z], [-w * 0.98, belt - 0.05, z], [-w * 0.94, floor + 0.12, z], [-w * 0.90, floor, z], [-0.13, floor, z], [-0.10, floor + 0.15, z], [0, floor + 0.17, z], [0.10, floor + 0.15, z], [0.13, floor, z], [w * 0.90, floor, z], [w * 0.94, floor + 0.12, z], [w * 0.98, belt - 0.05, z], [w, belt, z]]; });
  loft(s, tub, (i, j) => (j === 1 || j === 10 ? HIDE : j === 0 || j === 11 ? trim : CLOTH), {});
  const w0 = half(front), w1 = half(back); loft(s, [[[-w0, floor, front], [w0, floor, front]], [[-w0, belt, front], [w0, belt, front]]], CLOTH, { flip: true }); loft(s, [[[-w1, floor, back], [w1, floor, back]], [[-w1, belt + 0.02, back], [w1, belt + 0.02, back]], [[-w1 * 0.74, eye[0] + 0.05, back + 0.08], [w1 * 0.74, eye[0] + 0.05, back + 0.08]]], CLOTH, {});
  // Dash: one wing across the car with a hood over the driver's screen.
  const w = half(dash[1]) * 0.97, prof = (u) => { const h = u > 0 ? 0.045 * Math.exp(-(((u * w - x) / 0.17) ** 4)) : 0; return [[u * w, dash[0] - 0.02, front - 0.02], [u * w, dash[0] + h * 0.6, dash[1] - 0.16], [u * w, dash[0] + h, dash[1] - 0.03], [u * w, dash[0] + h - 0.014, dash[1]], [u * w, dash[0] - 0.05, dash[1] - 0.015], [u * w * 0.99, dash[0] - 0.115, dash[1] - 0.05], [u * w * 0.98, dash[0] - 0.24, dash[1] - 0.12]]; };
  loft(s, Array.from({ length: 25 }, (_, i) => prof(-1 + i / 12)), (i, j) => (j === 3 ? CARBON : j === 2 ? trim : HIDE), { flip: true });
  const SCREEN = look(K.interior, [0.10, 0.22, 0.30], 0.1, 0); box(s, [x, dash[0] - 0.005, dash[1] + 0.004], [0.105, 0.030, 0.003], SCREEN, { pitch: -0.25 }); box(s, [0, dash[0] - 0.06, dash[1] + 0.012], [0.062, 0.045, 0.004], SCREEN, { pitch: -0.25 });
  for (const v of [-0.62, 0.86]) for (const q of [-1, 1]) lathePart(s, [v * w + q * 0.03, dash[0] - 0.03, dash[1] + 0.004], 0.02);
  // Tunnel with switches, a roof mirror and belts hanging by the seats.
  loft(s, [front + 0.2, -0.2, 0.1, back - 0.12].map((z, i) => [[-0.085, floor + 0.12, z], [-0.075, floor + 0.21 + [0.10, 0.03, 0, 0][i], z], [0.075, floor + 0.21 + [0.10, 0.03, 0, 0][i], z], [0.085, floor + 0.12, z]]), (i, j) => (j === 1 ? CARBON : HIDE), {}); for (let k = 0; k < 4; k++) cylinder(s, [-0.03 + (k % 2) * 0.06, floor + 0.21, -0.10 + (k >> 1) * 0.06], [-0.03 + (k % 2) * 0.06, floor + 0.226, -0.10 + (k >> 1) * 0.06], 0.012, ALLOY, { seg: 10 });
  const seatZ = eye[1] + 0.02; for (const sg of passenger ? [-1, 1] : [1]) bucket(s, [sg * x, floor - 0.02, seatZ], { lean: recline });
  const hand = [x, dash[0] - 0.055, dash[1] + 0.115]; sportsWheel(s, hand); driver(s, [x, eye[0], eye[1]], { recline, wheel: [hand[0], hand[1], hand[2]], size: 0.92, legs: true, ...(suit ? { suit } : {}) }); return s;
}
function lathePart(s, c, r) { const t = lathe(new Soup(), [[r, 0], [r, 0.008], [r * 0.82, 0.010], [r * 0.78, 0.003], [0.001, 0.003]], SATIN, 16); t.transform((p) => [c[0] + p[2], c[1] + p[1], c[2] + p[0]], (n) => [n[2], n[1], n[0]]); t.flip(); s.append(t); }

/**
 * A door mirror for the right side: `foot` on the body, `head` middle of the glass, `size` half sizes [across, up, deep]. A drop-shaped shell with a rim
 * and the glass set into it.
 */
export function mirror(s, foot, head, { size = [0.105, 0.052, 0.085], L, arm = CARBON, turn = 0.12, blade = 0.034 } = {}) {
  const [w, h, d] = size, seg = 28, ringAt = (k, z, lift = 0) => Array.from({ length: seg + 1 }, (_, j) => { const a = (j / seg) * Math.PI * 2, c = Math.cos(a), q = Math.sin(a), x = Math.sign(c) * Math.abs(c) ** 0.72 * w * k, y = Math.sign(q) * Math.abs(q) ** 0.78 * h * k * (1 - 0.12 * (c > 0 ? 1 : -1) * Math.abs(c)) + lift; return [head[0] + x * Math.cos(turn) + z * Math.sin(turn) * 0.4, head[1] + y, head[2] + z + x * 0.22]; });
  const T = [[1, 0], [1.02, -0.12], [0.99, -0.35], [0.86, -0.62], [0.62, -0.84], [0.34, -0.95], [0.02, -1]]; loft(s, T.map(([k, z]) => ringAt(k, z * d, -0.006 * z)), L, { closed: true });
  loft(s, [ringAt(1, 0), ringAt(0.95, 0.004), ringAt(0.90, 0.001), ringAt(0.885, -0.008)], BLACK, { closed: true, flip: true }); loft(s, [ringAt(0.89, -0.007), ringAt(0.02, -0.004)], MIRROR, { closed: true, flip: true });
  const from = add(head, [-w * 0.55, -h * 0.55, -d * 0.35]), mid = add(scale(add(foot, from), 0.5), [0.0, 0.010, -0.006]), rows = [foot, add(scale(foot, 0.55), scale(mid, 0.45)), mid, from].map((p, i) => { const c = blade * [1.7, 1.15, 0.95, 1][i], t = 0.0075; return Array.from({ length: 13 }, (_, j) => { const a = (j / 12) * Math.PI * 2; return [p[0], p[1] + Math.sin(a) * t, p[2] + Math.cos(a) * c]; }); }); solid(s, (t) => loft(t, rows, arm, { closed: true })); return s;
}

/** A wiper resting on a surface: `path` are { p, n } points under the blade, `pivot` where the arm turns. */
export function wiper(s, path, pivot) {
  sweep(s, path.map(({ p, n }) => ({ p: add(p, scale(n, 0.003)), n })), bar(0.006, 0.016), BLACK, { caps: true }); const m = path[Math.floor(path.length / 2)], top = add(m.p, scale(m.n, 0.024));
  tube(s, [pivot, add(scale(add(pivot, top), 0.5), scale(m.n, 0.010)), top], [0.010, 0.0065, 0.0045], BLACK, { seg: 7 }); cylinder(s, add(pivot, [0, -0.01, 0]), add(pivot, scale(m.n, 0.014)), 0.014, BLACK, { seg: 12 }); return s;
}

/** A glowing bar along a path of { p, n }, set `deep` under the surface, in a dark channel. */
export function lightBar(s, path, L, { r = 0.006, deep = 0.012, channel = null } = {}) { const q = path.map(({ p, n }) => ({ p: add(p, scale(n, -deep)), n })); if (channel) sweep(s, q.map(({ p, n }) => ({ p: add(p, scale(n, -r)), n })), bar(r * 3.4, r * 0.8), channel); return sweep(s, q, rod(r, 7), L, { caps: true }); }

/** Slats across an opening: each a thin blade between two points, turned by `lean`. */
export function slats(s, list, L, { chord = 0.05, thick = 0.005, lean = 0.5 } = {}) { for (const [a, b] of list) { const d = norm(sub(b, a)), c = Math.cos(lean), q = Math.sin(lean), row = (p) => [[-0.5, 0], [-0.3, 0.5], [0.3, 0.5], [0.5, 0], [0.3, -0.5], [-0.3, -0.5], [-0.5, 0]].map(([u, v]) => [p[0], p[1] + u * chord * q + v * thick * c, p[2] + u * chord * c - v * thick * q]); solid(s, (t) => loft(t, [row(a), row(add(a, scale(d, 0.5 * Math.hypot(...sub(b, a))))), row(b)], L, { closed: true })); } return s; }

/** The inside of a wheel arch: `c` = [z, y] of the hub, from x0 (inner wall) to x1. With `skin` it stays under that surface. */
export function wheelhouse(s, [z, y], r, x0, x1, { L = DARK, seg = 20, skin = null } = {}) {
  const at = (x, k, i) => { const a = -0.42 + ((Math.PI + 0.84) * i) / seg; const p = [x, y + Math.sin(a) * r * k, z - Math.cos(a) * r * k], side = skin && k > 0.5 && x > 0.8 * x1 ? skin.at('side', p[2], p[1]) : null; if (side) p[0] = Math.min(p[0], side.p[0] - 0.022); const over = skin && k > 0.5 && p[1] > y + r * 0.5 ? skin.at('top', p[2], p[0]) : null; if (over) p[1] = Math.min(p[1], over.p[1] - 0.014); return p; }, ring = (x, k) => Array.from({ length: seg + 1 }, (_, i) => at(x, k, i));
  return loft(s, [ring(x1, 1), ring(x0, 1), ring(x0, 0.02)], L, { flip: true });
}

/** Thin wires over a region of a skin, moved by `shift`: the mesh in an intake. `box` = [a0, a1, b0, b1] in the plane, `pitch` metres between wires; 'diamond' or 'bars'. */
export function webbing(s, skin, plane, region, box4, L, { shift = [0, 0, 0.04], pitch = 0.034, r = 0.0022, kind = 'diamond', step = 0.045 } = {}) {
  const [a0, a1, b0, b1] = box4, H = b1 - b0, run = (fn) => { let part = []; const end = () => { if (part.length > 1) tube(s, part, r, L, { seg: 3, caps: false }); part = []; }; for (let t = 0; t <= 1.0001; t += Math.min(0.5, step / H)) { const [a, b] = fn(t), hit = a < a0 || a > a1 ? null : skin.at(plane, a, b, region); if (hit) part.push(add(hit.p, shift)); else end(); } end(); };
  if (kind === 'bars') { for (let b = b0 + pitch / 2; b < b1; b += pitch) { const n = Math.ceil((a1 - a0) / 0.06), pts = Array.from({ length: n + 1 }, (_, i) => skin.at(plane, a0 + ((a1 - a0) * i) / n, b, region)).filter(Boolean).map((h) => add(h.p, shift)); if (pts.length > 1) tube(s, pts, r, L, { seg: 5, caps: false }); } return s; }
  for (const sg of [-1, 1]) for (let a = a0 - H; a < a1 + H; a += pitch) run((t) => [a + sg * (t - 0.5) * H * 0.62, b0 + t * H]); return s;
}

// Letters as strokes on a grid 4 wide and 6 high; an invented, slightly squared hand.
const GLYPHS = { A: [[0, 0, 0, 4, 1.4, 6, 4, 6, 4, 0], [0, 2.4, 4, 2.4]], B: [[0, 0, 0, 6, 3.2, 6, 4, 5, 3.2, 3.2, 0, 3.2], [3.2, 3.2, 4, 2, 4, 1, 3, 0, 0, 0]], C: [[4, 6, 1, 6, 0, 5, 0, 1, 1, 0, 4, 0]], D: [[0, 0, 0, 6, 2.6, 6, 4, 4.4, 4, 1.6, 2.6, 0, 0, 0]], E: [[4, 6, 0, 6, 0, 0, 4, 0], [0, 3, 3.2, 3]], F: [[4, 6, 0, 6, 0, 0], [0, 3, 3.2, 3]], G: [[4, 6, 1, 6, 0, 5, 0, 1, 1, 0, 4, 0, 4, 2.8, 2.2, 2.8]], H: [[0, 0, 0, 6], [4, 0, 4, 6], [0, 3, 4, 3]], I: [[0.6, 0, 0.6, 6]], J: [[4, 6, 4, 1, 3, 0, 1, 0, 0, 1]], K: [[0, 0, 0, 6], [4, 6, 0.4, 2.8, 4, 0]], L: [[0, 6, 0, 0, 4, 0]], M: [[0, 0, 0, 6, 2.2, 2.6, 4.4, 6, 4.4, 0]], N: [[0, 0, 0, 6, 4, 0, 4, 6]], O: [[1, 0, 0, 1, 0, 5, 1, 6, 3, 6, 4, 5, 4, 1, 3, 0, 1, 0]], P: [[0, 0, 0, 6, 3, 6, 4, 5, 4, 3.6, 3, 2.6, 0, 2.6]], R: [[0, 0, 0, 6, 3, 6, 4, 5, 4, 3.8, 3, 2.8, 0, 2.8], [1.8, 2.8, 4, 0]], S: [[4, 6, 1, 6, 0, 5, 0, 4, 1, 3, 3, 3, 4, 2, 4, 1, 3, 0, 0, 0]], T: [[0, 6, 4, 6], [2, 6, 2, 0]], U: [[0, 6, 0, 1, 1, 0, 3, 0, 4, 1, 4, 6]], V: [[0, 6, 2, 0, 4, 6]], W: [[0, 6, 1.2, 0, 2.4, 4, 3.6, 0, 4.8, 6]], X: [[0, 0, 4, 6], [0, 6, 4, 0]], Y: [[0, 6, 2, 3, 4, 6], [2, 3, 2, 0]], Z: [[0, 6, 4, 6, 0, 0, 4, 0]], 0: [[1, 0, 0, 1, 0, 5, 1, 6, 3, 6, 4, 5, 4, 1, 3, 0, 1, 0]], 1: [[0.4, 4.6, 1.6, 6, 1.6, 0]], 2: [[0, 5, 1, 6, 3, 6, 4, 5, 4, 4, 0, 0, 4, 0]], 3: [[0, 6, 4, 6, 2, 3.4, 3.4, 3, 4, 2, 4, 1, 3, 0, 0, 0]], 6: [[4, 6, 1, 6, 0, 5, 0, 1, 1, 0, 3, 0, 4, 1, 4, 2.6, 3, 3.4, 0, 3.4]], 7: [[0, 6, 4, 6, 1.4, 0]], 8: [[1, 3.2, 0, 4.2, 0, 5.2, 1, 6, 3, 6, 4, 5.2, 4, 4.2, 3, 3.2, 1, 3.2, 0, 2.2, 0, 1, 1, 0, 3, 0, 4, 1, 4, 2.2, 3, 3.2]], 9: [[4, 2.6, 1, 2.6, 0, 3.6, 0, 5, 1, 6, 3, 6, 4, 5, 4, 1, 3, 0, 0, 0]] };
/** Runs `fn(soup)` for a closed part and turns it inside out when its faces look inwards: such a part would be baked black. */
export function solid(s, fn) {
  const t = new Soup(); fn(t); const n = t.count, mid = [0, 1, 2].map((k) => { let q = 0; for (let i = k; i < n * 3; i += 3) q += t.pos[i]; return q / Math.max(1, n); }), at = (i) => sub(t.pos.slice(i * 3, i * 3 + 3), mid); let v = 0;
  for (let i = 0; i < t.idx.length; i += 3) { const [a, b, c] = [at(t.idx[i]), at(t.idx[i + 1]), at(t.idx[i + 2])], m = cross(sub(b, a), sub(c, a)); v += dot(a, m) * (dot(m, t.nor.slice(t.idx[i] * 3, t.idx[i] * 3 + 3)) < 0 ? -1 : 1); }
  if (v < 0) t.flip(); return s.append(t);
}

/** Raised metal letters. `split` draws every stroke straight, for sharp corners. `at(u, v)` turns metres along and up the word (0, 0 is its middle) into { p, n }; `size` is the letter height. */
export function lettering(s, text, at, size, L = STEEL, { weight = 0.13, space = 0.42, slant = 0.15, high = 0.003, split = false } = {}) {
  const k = size / 6, wide = [...text].map((c) => (c === ' ' ? 2.4 : Math.max(...GLYPHS[c].flat().filter((_, i, a) => i % 2 === 0 || a.length < 0))) ), total = wide.reduce((a, b) => a + b + space * 6, -space * 6); let x = -total / 2;
  [...text].forEach((c, i) => { for (const st of GLYPHS[c] ?? []) { const pts = []; for (let j = 0; j < st.length; j += 2) pts.push(at((x + st[j] + (st[j + 1] - 3) * slant) * k, (st[j + 1] - 3) * k)); if (split) for (let j = 0; j + 1 < pts.length; j++) { const d = scale(norm(sub(pts[j + 1].p, pts[j].p)), size * weight * 0.42); sweep(s, [{ ...pts[j], p: sub(pts[j].p, d) }, { ...pts[j + 1], p: add(pts[j + 1].p, d) }], bar(size * weight, high, 0.25), L, { caps: true }); } else sweep(s, pts, bar(size * weight, high, 0.25), L, { caps: true }); } x += wide[i] + space * 6; }); return s;
}

/** Fins under the tail: plates from z0 to z1 at the given x, following a floor that rises to `up`. */
export function diffuser(s, xs, [z0, z1], [low, up], L, { thick = 0.007, drop = 0.02 } = {}) { for (const x of xs) { const n = 8, top = [], bot = []; for (let i = 0; i <= n; i++) { const t = i / n, z = z0 + (z1 - z0) * t; top.push([z, low + (up - low) * t ** 1.4 + 0.01]); bot.push([z, low - drop + (up - low) * 0.55 * t ** 1.6 + (t > 0.88 ? (t - 0.88) * 0.35 : 0)]); } const X = (sg) => x + (sg * thick) / 2, rows = [top.map(([z, y]) => [X(1), y, z]), bot.map(([z, y]) => [X(1), y, z]), bot.map(([z, y]) => [X(-1), y, z]), top.map(([z, y]) => [X(-1), y, z])]; solid(s, (t) => { for (let q = 0; q < 3; q++) loft(t, [rows[q], rows[q + 1]], L, {}); loft(t, [[rows[0][n], rows[1][n]], [rows[3][n], rows[2][n]]], L, { flip: true }); }); } return s; }

/** Where a canopy meets the shell below it: for each z the point at which both have the same height, as { p, n } for `sweep`. `x0`..`x1` brackets it. */
export function meeting(canopy, shell, zs, x0 = 0.15, x1 = 0.85) {
  const out = []; for (const z of zs) { let lo = x0, hi = x1, hit = null; for (let k = 0; k < 13; k++) { const x = (lo + hi) / 2, a = canopy.at('top', z, x), b = shell.at('top', z, x); if (a && b && a.p[1] > b.p[1]) lo = x; else hi = x; if (b) hit = { p: [x, b.p[1], z], n: a ? norm(add(a.n, b.n)) : b.n }; } if (hit) out.push(hit); } return out;
}

/**
 * A V engine seen from above, crank along z: `c` middle of the block top, `cyl` cylinders a bank. Block, cam covers with ribs and coils, runners to a plenum,
 * throttle bodies, belts and hoses.
 */
export function vEngine(s, c, { cyl = 6, pitch = 0.095, open = 0.55, cover = look(K.accent, [1, 1, 1], 0.4, 0.3), plenum = CARBON, runner = ALLOY, k = 1 } = {}) {
  const L = cyl * pitch * 0.5 + 0.02, CAST = look(K.part, [0.30, 0.30, 0.31], 0.45, 0.9), P = (x, y, z) => add(c, [x * k, y * k, z * k]); box(s, P(0, -0.12, 0), [0.15 * k, 0.12 * k, L * k], CAST);
  for (const sg of [-1, 1]) { const t = new Soup(); box(t, [0, 0, 0], [0.070, 0.075, L], CAST); const cs = [[-0.074, 0.070], [-0.074, 0.098], [-0.050, 0.118], [0.050, 0.118], [0.074, 0.098], [0.074, 0.070]]; loft(t, [-L - 0.01, L + 0.01].map((z) => cs.map(([x, y]) => [x, y, z])), cover, {}); for (const z of [-L - 0.01, L + 0.01]) loft(t, [cs.slice(0, 3).map(([x, y]) => [x, y, z]), cs.slice(3).reverse().map(([x, y]) => [x, y, z])], cover, { flip: z > 0 });
    for (let i = 0; i < 5; i++) box(t, [-0.036 + i * 0.018, 0.1195, 0], [0.0028, 0.003, L * 0.92], ALLOY); for (let i = 0; i < cyl; i++) cylinder(t, [0.078, 0.085, (i - (cyl - 1) / 2) * pitch], [0.088, 0.085, (i - (cyl - 1) / 2) * pitch], 0.008, STEEL, { seg: 8 });
    const a = sg * open, co = Math.cos(a), si = Math.sin(a); t.transform(([x, y, z]) => P(sg * 0.13 + (sg > 0 ? x : -x) * 0 + x * co + y * si, 0.03 - x * si + y * co, z), ([x, y, z]) => [x * co + y * si, -x * si + y * co, z]); s.append(t);
    for (let i = 0; i < cyl; i++) { const z = (i - (cyl - 1) / 2) * pitch; tube(s, [P(sg * 0.105, 0.075, z), P(sg * 0.085, 0.150, z), P(sg * 0.045, 0.175, z)], [0.025 * k, 0.023 * k, 0.022 * k], runner, { seg: 10, caps: false }); } }
  const rows = [-L - 0.03, -L, -L * 0.5, 0, L * 0.5, L, L + 0.03].map((z, i) => { const q = i === 0 || i === 6 ? 0.55 : 1; return Array.from({ length: 17 }, (_, j) => { const a = (j / 16) * Math.PI * 2, x = Math.cos(a), y = Math.sin(a); return P(Math.sign(x) * Math.abs(x) ** 0.6 * 0.062 * q, 0.185 + Math.sign(y) * Math.abs(y) ** 0.7 * 0.036 * q, z); }); }); loft(s, rows, plenum, { closed: true, flip: true });
  for (const sg of [-1, 1]) { tube(s, [P(sg * 0.02, 0.185, -L - 0.02), P(sg * 0.05, 0.18, -L - 0.09), P(sg * 0.16, 0.15, -L - 0.13)], 0.034 * k, SATIN, { seg: 12 }); tube(s, [P(sg * 0.05, 0.205, L * 0.8), P(sg * 0.16, 0.16, L + 0.06), P(sg * 0.24, 0.02, L + 0.08)], 0.013 * k, look(K.part, [0.5, 0.02, 0.01], 0.45, 0.1), { seg: 8 }); } return s;
}

/** The same wheel for the far distance: a dish and a few flat spokes, about 130 triangles. Put it in ctx.farRim.F / .R. */
export function farRim(bead, w, { dish = 0.055, face = SATIN, edge = ALLOY, spokes = 7, width = 0.05 } = {}) {
  const s = new Soup(), out = (w / 2) * 0.94, col = (L, k) => ({ ...L, c: L.c.map((v) => v * k) }); lathe(s, [[bead, out - 0.004], [bead * 0.955, out]], edge, 16); lathe(s, [[bead * 0.95, out - 0.004], [bead * 0.8, out - 0.06], [0.02, out - 0.075]], col(face, 0.35), 16);
  for (let k = 0; k < spokes; k++) { const a = (k / spokes) * Math.PI * 2, c = Math.cos(a), q = Math.sin(a), p = (r, u, x) => [x, c * r - q * u, q * r + c * u]; loft(s, [[p(0.03, -width / 2, out - dish), p(0.03, width / 2, out - dish)], [p(bead * 0.95, -width * 0.4, out - 0.012), p(bead * 0.95, width * 0.4, out - 0.012)]], col(face, 1.6), {}); } return s;
}

/** A projector module looking forwards and slightly up along the bonnet: `p` its lens, `r` radius, `tilt` radians. Only the lens and a thin bezel show. */
export function projector(s, p, r, { tilt = 0.25, lens = look(K.head, [0.5, 0.55, 0.65], 0.03, 0), bezel = SATIN } = {}) {
  const t = lathe(new Soup(), [[r * 1.42, -0.012], [r * 1.36, 0.001], [r * 1.12, 0.002], [r * 1.02, -0.006]], bezel, 24); lathe(t, [[r * 1.02, -0.006], [r * 0.80, 0.002], [r * 0.42, 0.006], [0.001, 0.007]], lens, 24);
  const c = Math.cos(tilt), q = Math.sin(tilt); t.transform(([f, y, x]) => [p[0] + x, p[1] + y * c + f * q, p[2] - f * c + y * q], ([f, y, x]) => [x, y * c + f * q, -f * c + y * q]); return s.append(t);
}
