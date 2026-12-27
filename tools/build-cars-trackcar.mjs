// Kamikiri R: a track-only car whose body hangs over an open floor, modelled with tools/build-cars-body.mjs.
import { bar, circle, cutter, feature, field, flow, flush, gap, inset, lip, ramp, rod, rounded, SEAL, Skin, spline, sweep } from './build-cars-body.mjs';
import { caliper, rimSpan } from './build-cars-caliper.mjs';
import { cabin, DARK, farRim, forgedRim, GLOSS, lightBar, meeting, mirror, SATIN, slats, webbing, wiper } from './build-cars-fittings.mjs';
import { ACCENT, BLACK, bothSides, CARBON, coilover, foil, HEAD, loft, PAINT, pipe, plate, sheet, STEEL, TAIL, turnedTyre, wing } from './build-cars-kit.mjs';
import { add, KIND as K, look, norm, scale, simplify, Soup } from './build-cars-mesh.mjs';
import { outward, tailCap, tuck } from './build-cars-outward.mjs';
import { box, cylinder, lathe, tube } from './build-cars-parts.mjs';
import { trackcarLivery } from './build-cars-trackcar-livery.mjs';
import { canopyCage, hullCage } from './build-cars-trackcar-shape.mjs';

const TINT = look(K.part, [0.02, 0.02, 0.02], 0.03, 0), PANE = look(K.part, [0.012, 0.013, 0.015], 0.04, 0), LAMP = look(K.head, [0.07, 0.075, 0.085], 0.1, 0), MESH = look(K.part, [0.02, 0.02, 0.021], 0.5, 0.4), TITAN = look(K.part, [0.42, 0.36, 0.33], 0.28, 1), BOWL = look(K.part, [0.012, 0.012, 0.014], 0.25, 0.3), CAST = look(K.part, [0.16, 0.16, 0.17], 0.42, 0.9);
const FRONT = [-1.38, 0.335], REAR = [1.38, 0.35], ARCH_F = 0.372, ARCH_R = 0.390, INNER = 0.575;
/** The kit's wings and slats, turned to face outwards. */
const airfoil = (s, span, L, opts) => s.append(outward(wing(new Soup(), span, L, { ...opts, caps: false }))), blades = (s, ...rest) => s.append(outward(slats(new Soup(), ...rest)));
/** Upright plates under the tail, from z0 to z1, deeper towards the back. */
const strakes = (s, xs, [z0, z1], [low, up], L, drop = 0.02) => { const edge = (y) => Array.from({ length: 9 }, (_, i) => [z0 + ((z1 - z0) * i) / 8, y(i / 8)]); for (const x of xs) plate(s, [...edge((t) => low - drop + (up - low) * 0.55 * t ** 1.6 + Math.max(0, t - 0.88) * 0.35), ...edge((t) => low + (up - low) * t ** 1.4 + 0.01).reverse()], x, 0.007, L); };
const FAR = { error: 0.006, turn: 0.16, seam: 0.006, longest: 0.3, bend: 0.8 };
/** The lower edge of the wing-shaped body seen from the side: paint above, carbon below. */
const EDGE_LINE = [[-2.6, 0.200], [-2.2, 0.232], [-1.95, 0.262], [-1.7, 0.352], [-1.38, 0.446], [-0.8, 0.447], [0, 0.440], [0.8, 0.472], [1.38, 0.502], [2.15, 0.588], [2.6, 0.62]];

function hull(body, glass, far = false) {
  const h = Skin.of(hullCage(), far ? 2 : 3), region = (name, ...rest) => (far && /^(vent|nosebox|clip|tailclip|flap)$/.test(name) ? h : h.region(name, ...rest)), low = (p) => p[0] > 0.6;
  // Form: a sharp rim along the edge of the wing and a ridge over each wheel.
  const rim = cutter('side', flow([[-2.0, 0.30], [-1.75, 0.46], [-1.38, 0.575], [-0.8, 0.520], [0, 0.500], [0.8, 0.565], [1.38, 0.660], [2.3, 0.645]]), { closed: false, where: (p) => p[0] > 0.74 });
  const ridge = cutter('top', flow([[-2.05, 0.690], [-1.38, 0.742], [-0.8, 0.782], [0, 0.798], [0.8, 0.785], [1.38, 0.790], [2.3, 0.775]]), { closed: false, where: (p, n) => n[1] > 0.2 });
  if (!far) h.refine(0.015, (p, n, l) => p[0] > 0.6 && ((p[0] > 0.74 && Math.abs(rim.d(p)) < 0.02 + l * 0.3) || (n[1] > 0.3 && Math.abs(ridge.d(p)) < 0.018 + l * 0.3)));
  h.deform(feature(rim, { height: 0.017, up: 0.085, down: 0.075, r: 0.004, fade: (p) => 0.35 + 0.65 * ramp(-1.9, -1.2, p[2]) }), low);
  h.deform(feature(ridge, { height: 0.013, up: 0.09, down: 0.09, r: 0.005, fade: (p) => ramp(-2.0, -1.6, p[2]) * (1 - 0.75 * hillAt(p[2], 0, 0.75)) }), (p, n) => p[0] > 0.55 && n[1] > 0.1);
  region('deck', cutter('top', flow([[-0.86, 0], [-0.85, 0.30], [-0.74, 0.44], [-0.35, 0.505], [0.25, 0.485], [0.42, 0.42], [0.46, 0.25], [0.46, 0]]).concat([[0.46, -0.2], [-0.86, -0.2]]), { where: (p, n) => n[1] > 0.3 }));
  for (const [c, r] of [[FRONT, ARCH_F], [REAR, ARCH_R]]) region('arch', field((p) => Math.max(Math.hypot(p[2] - c[0], p[1] - c[1]) - r, INNER - p[0]), (p, n) => p[0] > 0.45 && (n[0] > 0.05 || n[1] < -0.2)));
  // Lamps: a blade over the front of each wheel, a slot across the tail.
  region('lamp', cutter('top', flow([[-1.952, 0.585], [-1.905, 0.700], [-1.800, 0.825], [-1.620, 0.925], [-1.655, 0.862], [-1.775, 0.745], [-1.840, 0.655], [-1.885, 0.590]], { closed: true }), { where: (p, n) => p[2] < -1.5 && n[1] > 0.02 && p[1] > 0.28 }));
  const rise = (x) => 0.028 + 0.045 * (x / 0.8) ** 2; region('tailslot', cutter('front', [...flow([[-0.3, 0.568], [0.3, 0.568 + rise(0.3)], [0.6, 0.572 + rise(0.6)], [0.850, 0.590 + rise(0.85)]]), ...flow([[0.862, 0.655 + rise(0.85)], [0.6, 0.625 + rise(0.6)], [0.3, 0.615 + rise(0.3)], [-0.3, 0.615]])], { where: (p, n) => p[2] > 1.95 && n[2] > 0.15 }));
  region('duct', cutter('front', rounded([[0.585, 0.655, 0.02], [0.655, 0.690, 0.03], [0.815, 0.682, 0.03], [0.838, 0.590, 0.03], [0.700, 0.578, 0.03], [0.600, 0.608, 0.02]]), { where: (p, n) => p[2] > 0.0 && p[2] < 0.95 && n[1] > 0.05 && n[2] < -0.05 }));
  for (let i = 0; i < 6; i++) { const q = -1.30 + i * 0.072; region('vent', cutter('top', rounded([[q, 0.660 + i * 0.006], [q + 0.030, 0.885 - i * 0.004], [q + 0.066, 0.878 - i * 0.004], [q + 0.036, 0.664 + i * 0.006]], 0.010), { where: (p, n) => n[1] > 0.05 && p[1] > 0.5 })); }
  // Wells beside the nose: cut through roof and floor of the body, so the front suspension shows.
  region('well', cutter('top', flow([[-1.835, 0.420], [-1.70, 0.355], [-1.50, 0.352], [-1.27, 0.395], [-1.185, 0.455], [-1.27, 0.505], [-1.50, 0.515], [-1.70, 0.505]], { closed: true }), { where: (p) => p[0] > 0.2 && p[2] < -1 }));
  region('belly', cutter('side', [...flow(EDGE_LINE), [2.6, -0.3], [-2.6, -0.3]], { where: () => true }), { from: 'body' });
  region('nosebox', cutter('top', flow([[-2.5, 0.250], [-1.95, 0.285], [-1.45, 0.310], [-1.28, 0.25], [-1.20, 0.10], [-1.19, 0]]).concat([[-1.19, -0.4], [-2.5, -0.4]]), { where: (p, n) => p[2] < -0.9 && n[1] > 0.05 && p[1] > 0.22 }), { from: 'body' });
  region('clip', cutter('side', [[-0.80, 1.2], [-0.72, 0], [-3, 0], [-3, 1.2]], { where: () => true }), { from: 'body' });
  region('tailclip', cutter('side', [[0.62, 1.2], [0.90, 0], [3, 0], [3, 1.2]], { where: () => true }), { from: 'body' });
  const looks = { body: PAINT, arch: null, deck: null, well: null, belly: CARBON };
  if (far) { h.settle({ ...FAR, rough: ['deck', 'arch', 'belly'] }).emit({ body }, { looks: { ...looks, lamp: PANE, tailslot: BLACK, duct: BLACK }, seams: [['*', '*', flush, flush]] }); return h; }
  h.settle({ error: 0.0005, turn: 0.0205, rough: ['belly', 'arch', 'deck'] });
  const cut = (n) => new RegExp(`^(${n})$`), hole = (dir, len, L = BLACK, r = 0.005) => [flush, lip({ r, len, dir, inner: L })];
  h.emit({ body, glass }, {
    looks: { ...looks, vent: null, duct: null, tailslot: null, lamp: { look: TINT, to: 'glass' } },
    seams: [
      ['arch', 'belly', flush, flush], ['arch', '*', ...hole([-1, 0, 0], 0.045, DARK, 0.006)], ['deck', '*', flush, flush], ['well', 'belly', flush, flush], ['well', '*', ...hole([0, -1, 0], 0.050, CARBON)], ['lamp', '*', inset({ drop: 0.001, w: 0.003 }), lip({ r: 0.003, len: 0.045, dir: [-0.05, -0.35, 0.9], inner: BOWL })],
      ['tailslot', '*', ...hole([0, 0, -1], 0.06)], ['duct', '*', ...hole([0, -0.55, 0.83], 0.10)], ['vent', '*', ...hole([0, -1, 0.3], 0.030, BLACK, 0.0025)], ['belly', '*', gap({ w: 0.0025, r: 0.0015, depth: 0.006 })], [cut('nosebox|clip|tailclip|body'), '*', gap()], ['*', '*', gap()],
    ],
  });
  return h;
}
const hillAt = (z, c, w) => { const t = Math.abs(z - c) / w; return t >= 1 ? 0 : (1 - t * t) ** 2; };

function canopy(body, glass, far = false) {
  const c = Skin.of(canopyCage(), far ? 2 : 3); tailCap(body, [[0, 0.710], [0.052, 0.704], [0.095, 0.680], [0.130, 0.645], [0.155, 0.610], [0.170, 0.565], [0.175, 0.515]], 2.035, BLACK);
  c.region('window', cutter('side', rounded([[-0.520, 0.56, 0.02], [-0.440, 0.700, 0.08], [-0.20, 0.868, 0.10], [0.05, 0.928, 0.08], [0.17, 0.900, 0.05], [0.235, 0.56, 0.02]]), { where: (p, n) => n[0] > 0.25 && p[2] < 0.6 }));
  c.region('screen', cutter('top', flow([[-1.4, -0.4], [-1.4, 0.3], [-1.10, 0.48], [-0.68, 0.495], [-0.40, 0.432], [-0.24, 0.340], [-0.185, 0.22], [-0.175, 0], [-0.175, -0.4]], { closed: true, step: 0.01 }), { where: (p, n) => p[2] < 0.2 && n[1] > 0.1 }), { from: 'body' });
  c.region('strip', cutter('top', [[-0.345, -0.6], [-0.360, 0], [-0.345, 0.6], [0.3, 0.6], [0.3, -0.6]], { where: (p, n) => n[1] > 0.3 }), { from: 'screen' });
  c.region('surround', cutter('side', rounded([[-1.5, 0.4], [-1.5, 1.2], [-0.20, 1.2, 0.02], [-0.10, 0.955, 0.06], [0.24, 0.945, 0.05], [0.32, 0.56, 0.02], [0.32, 0.4]]), { where: (p) => p[2] < 0.6 }), { from: 'body' });
  if (!far) {
    for (let k = 0; k < 5; k++) { const z = 0.68 + k * 0.115; c.region('slot', cutter('side', rounded([[z, 0.655 - k * 0.008], [z + 0.060, 0.840 - k * 0.026], [z + 0.100, 0.832 - k * 0.026], [z + 0.040, 0.648 - k * 0.008]], 0.012), { where: (p) => p[2] > 0.5 }), { from: 'body' }); }
    c.region('port', cutter('top', rounded([[1.50, 0.050], [1.50, 0.128], [1.80, 0.118], [1.80, 0.046]], 0.034), { where: (p, n) => n[1] > 0.1 }), { from: 'body' });
  }
  c.region('hidden', cutter('side', [[-2, 0.500], [0, 0.535], [0.6, 0.555], [1.6, 0.590], [2.4, 0.590], [2.4, 0], [-2, 0]], { where: () => true }));
  const looks = { body: PAINT, surround: GLOSS, hidden: null };
  if (far) { c.settle({ ...FAR, rough: ['hidden'] }).emit({ body }, { looks: { ...looks, window: PANE, screen: PANE }, seams: [['*', '*', flush, flush]] }); return c; }
  c.region('cover', cutter('side', [[0.36, 0], [0.41, 1.4], [4, 1.4], [4, 0]], { where: () => true }), { from: 'body' });
  c.settle({ error: 0.0005, turn: 0.0205, rough: ['hidden'] });
  c.emit({ body, glass }, { looks: { ...looks, slot: null, port: null, window: { look: TINT, to: 'glass' }, screen: { look: TINT, to: 'glass' } }, seams: [['hidden', '*', flush, flush], [/slot|port/, '*', flush, lip({ r: 0.003, len: 0.03, dir: [-0.5, -0.7, 0.3], inner: BLACK })], ['strip', 'screen', flush, flush], [/window|screen|strip/, '*', inset(), gap({ w: 0.0025, r: 0.0012, depth: 0.010 })], ['*', 'open', flush, flush], ['surround', '*', gap({ w: 0.002, r: 0.001, depth: 0.004 })], ['*', '*', gap()]] });
  return c;
}

/** A blade of light with three short bars under it; one line across the tail. */
function lamps(s, h) {
  s.append(h.copy('lamp', (p) => add(p, [-0.004, -0.018, 0.045]), BOWL));
  lightBar(s, h.trace('top', flow([[-1.940, 0.592], [-1.893, 0.702], [-1.792, 0.822], [-1.650, 0.906]], { step: 0.02 }), 'lamp'), HEAD, { r: 0.0065, deep: 0.009, channel: BLACK });
  for (const [a, b] of [[[-1.905, 0.630], [-1.866, 0.612]], [[-1.880, 0.688], [-1.836, 0.668]], [[-1.845, 0.744], [-1.797, 0.722]], [[-1.795, 0.796], [-1.752, 0.772]]]) { const path = h.trace('top', [a, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], b], 'lamp'); if (path.length > 1) { lightBar(s, path, look(K.head, [0.8, 0.85, 0.95], 0.1, 0), { r: 0.0060, deep: 0.022 }); sweep(s, path.map(({ p, n }) => ({ p: add(p, scale(n, -0.050)), n })), bar(0.022, 0.022, 0.2), SATIN, { caps: true }); } }
}
const tailBar = (t) => [t * 0.835, 0.598 + 0.050 * t ** 2, 2.150 - 0.030 * t ** 2];

/** The liner over a wheel: the body above it is hollow. */
function liner(s, [z, y], r, x1, h, seg = 18) {
  const a0 = 0.13, arc = (x) => Array.from({ length: seg + 1 }, (_, i) => { const a = a0 + ((Math.PI - 2 * a0) * i) / seg, p = [x, y + Math.sin(a) * r, z - Math.cos(a) * r], side = x > 0.8 ? h.at('side', p[2], p[1]) : null; if (side) p[0] = Math.min(p[0], side.p[0] - 0.02); const over = p[1] > y + r * 0.4 ? h.at('top', p[2], p[0]) : null; if (over) p[1] = Math.min(p[1], over.p[1] - 0.014); return p; });
  const inner = arc(INNER); loft(s, [arc(x1), inner], DARK, { flip: true }); for (const [dx, flip] of [[0, true], [-0.004, false]]) { const wall = inner.map(([x, u, q]) => [x + dx, u, q]); loft(s, [wall, wall.map(([x, , q]) => [x, y + 0.03, q])], DARK, { flip }); }
}

/** Wishbones, uprights and the dampers behind the open wheels. */
function suspension(s) {
  const arm = (a, b, r = 0.011, L = CARBON) => { const d = norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), n = norm([-d[1], d[0], 0]); sweep(s, [{ p: a, n }, { p: b, n }], [[-r * 2.4, 0], [-r, r * 0.55], [r, r * 0.55], [r * 2.4, 0], [r, -r * 0.55], [-r, -r * 0.55], [-r * 2.4, 0]], L); };
  for (const [z, y, x0] of [[...FRONT, 0.285], [...REAR, 0.20]]) {
    const hub = 0.655; for (const dy of [0.105, -0.115]) for (const dz of [-0.19, 0.17]) arm([x0 - 0.03, y + dy * 0.75, z + dz], [hub, y + dy, z + (dz > 0 ? 0.02 : -0.02)]);
    arm([x0 + 0.02, y + 0.12, z + 0.03], [hub, y - 0.09, z + 0.01], 0.009, STEEL);
    const drum = lathe(new Soup(), [[0.045, 0.600], [0.105, 0.604], [0.150, 0.640], [0.156, 0.700], [0.020, 0.702]], CARBON, 24); drum.transform(([x, a, b]) => [x, a + y, b + z]); s.append(drum);
  }
  cylinder(s, [0.12, REAR[1], REAR[0]], [0.62, REAR[1], REAR[0]], 0.019, CAST, { seg: 10 }); coilover(s, [0.16, 0.385, 1.50], [0.50, 0.300, 1.44], 0.030, ACCENT, STEEL, { turns: 5 });
}

/** Behind the openings on the right side. */
function openings(s, h) {
  const by = (d) => (p) => add(p, d);
  s.append(h.copy('duct', by([0, -0.050, 0.075]), DARK)).append(h.copy('vent', by([0, -0.028, 0.008]), BLACK)).append(h.copy('tailslot', by([0, 0, -0.055]), DARK));
  webbing(s, h, 'top', 'duct', [0.05, 0.90, 0.55, 0.86], MESH, { shift: [0, -0.042, 0.030], pitch: 0.036 });
  liner(s, FRONT, ARCH_F + 0.003, 0.955, h); liner(s, REAR, ARCH_R + 0.003, 0.985, h);
}

const wingLine = (t) => ({ x: t * 0.95, y: 1.030 + 0.012 * (1 - t ** 2), z: 1.965, chord: 0.290, angle: 0.10 }), flapLine = (t) => ({ x: t * 0.95, y: 1.072 + 0.012 * (1 - t ** 2), z: 2.232, chord: 0.120, angle: 0.46 });
const noseLine = (k) => (t) => { const u = Math.abs(t); return { x: t * 0.955, y: [0.098, 0.128][k] + 0.050 * (1 - ramp(0.12, 0.42, u)), z: [-2.355, -2.155][k] + 0.13 * u ** 2.2, chord: [0.215, 0.120][k] * (1 - 0.10 * u), angle: [0.06, 0.34][k] }; };
const FIN = [[0.80, 0.955], [1.30, 0.865], [1.75, 0.755], [2.06, 0.675], [2.15, 0.690], [2.215, 0.96], [2.10, 1.075], [1.55, 1.118], [1.10, 1.128]], END = [[1.84, 0.93], [2.06, 0.86], [2.26, 0.88], [2.36, 1.01], [2.36, 1.150], [1.93, 1.125]], SWAN = [[1.70, 0.62], [1.90, 0.62], [1.84, 0.88], [1.88, 1.03], [1.98, 1.105], [2.12, 1.115], [2.125, 1.082], [2.05, 1.065], [2.01, 1.10], [1.96, 1.150], [1.86, 1.140], [1.75, 1.04], [1.70, 0.86]];

/** Front wing, floor with vanes, tunnels, fin and rear wing. */
function aero(body, far = false) {
  const steps = far ? 10 : 28, foilOf = (t, c) => foil(far ? 3 : 7, t, c), cor = (list, r, step = 0.02) => (far ? list : rounded(list, r, { step }));
  airfoil(body, noseLine(0), CARBON, { steps, shape: foilOf(0.10, -0.09) }); airfoil(body, noseLine(1), ACCENT, { steps, shape: foilOf(0.10, -0.08) });
  bothSides(body, (s) => {
    plate(s, cor([[-2.27, 0.062], [-1.86, 0.062], [-1.84, 0.150], [-1.97, 0.285], [-2.12, 0.260], [-2.25, 0.150]], 0.04), 0.955, 0.008, CARBON); plate(s, cor([[-2.27, 0.140], [-2.10, 0.135], [-2.04, 0.235], [-2.20, 0.245]], 0.02), 0.115, 0.010, CARBON);
    // Floor with a turned-up edge and a cut before the rear wheel.
    sheet(s, cor([[-0.96, 0], [-0.96, 0.42], [-0.80, 0.70], [-0.62, 0.94], [-0.45, 0.975], [0.70, 0.985], [0.86, 0.93], [0.93, 0.70], [1.05, 0.60], [1.05, 0]], 0.04, 0.03).filter((p) => p[1] >= 0), 0.068, 0.011, CARBON);
    if (!far) {
      plate(s, rounded([[-0.45, 0.074], [0.62, 0.074], [0.70, 0.125], [0.30, 0.118], [-0.35, 0.108]], 0.02, { step: 0.03 }), 0.975, 0.006, CARBON, { lean: 0.15 });
      for (let k = 0; k < 4; k++) { const x = 0.50 + k * 0.125, z = -0.93 + k * 0.10; plate(s, rounded([[z, 0.072], [z + 0.30, 0.072], [z + 0.24, 0.20 + k * 0.01], [z + 0.06, 0.350 - k * 0.030], [z - 0.02, 0.330 - k * 0.030]], 0.02, { step: 0.03 }), x, 0.005, CARBON, { bow: ([q]) => 0.9 * Math.max(0, q - z) ** 2 }); }
      for (const z of [-0.30, 0.15, 0.58]) tube(s, [[0.93, 0.078, z], [0.90, 0.445, z + 0.04]], 0.0055, STEEL, { seg: 6 });
    }
    // Swan necks hold the wing from above.
    plate(s, cor(SWAN, 0.03), 0.335, 0.012, CARBON); { const e = cor(END, 0.03); plate(s, e, 0.958, 0.006, PAINT); plate(s, e, 0.952, 0.004, CARBON); } box(s, [0.955, 1.080, 2.362], [0.0075, 0.058, 0.004], TAIL);
    if (!far) { blades(s, [[[0.880, 0.360, -1.900], [0.970, 0.378, -1.800]]], CARBON, { chord: 0.15, thick: 0.005, lean: -0.42 }); strakes(s, [0.22, 0.36, 0.50], [1.30, 2.24], [0.090, 0.380], CARBON, 0.03); }
    return s;
  });
  // The tunnels: two arches that open towards the tail, seen from behind.
  const T = far ? 5 : 11, X = far ? [-0.62, -0.58, -0.14, -0.08, 0.08, 0.14, 0.58, 0.62] : Array.from({ length: 33 }, (_, i) => -0.64 + (1.28 * i) / 32), arch = (x) => { const u = Math.abs(x); return ramp(0.06, 0.16, u) * (1 - ramp(0.555, 0.635, u)); };
  const tunnel = (lift) => Array.from({ length: T }, (_, i) => { const t = i / (T - 1), z = 1.0 + 1.24 * t, rise = 0.33 * t ** 1.5; return X.map((x) => [x, 0.076 + rise * arch(x) + 0.10 * t ** 2 + lift, z]); });
  loft(body, tunnel(0), CARBON, { flip: true }); loft(body, tunnel(0.006), CARBON, {});
  plate(body, cor(FIN, 0.05), 0, 0.013, PAINT);
  const ws = far ? 8 : 20; airfoil(body, wingLine, PAINT, { steps: ws, shape: foilOf(0.11, -0.085) }); airfoil(body, flapLine, ACCENT, { steps: ws, shape: foilOf(0.09, -0.07) });
  const path = Array.from({ length: far ? 9 : 25 }, (_, i) => { const p = tailBar(-1 + (2 * i) / (far ? 8 : 24)); return { p, n: norm([p[0] * 0.15, 0.05, 1]) }; }); sweep(body, path, bar(0.026, 0.006), BLACK, { caps: true }); lightBar(body, path, TAIL, { r: 0.0080, deep: -0.008 });
}

/** The snorkel on the roof. */
function scoop(body) {
  const base = spline([[-0.10, 1.030], [0.22, 1.050], [0.60, 1.020], [1.00, 0.955]]), rows = Array.from({ length: 13 }, (_, i) => { const t = i / 12, w = 0.150 - 0.088 * t, up = 0.092 * (1 - t ** 2.1) + 0.004, z = -0.02 + 0.98 * t; return Array.from({ length: 19 }, (_, j) => { const a = Math.PI * (j / 18), c = Math.cos(a), q = Math.sin(a); return [-Math.sign(c) * Math.abs(c) ** 0.65 * w, base(z) - 0.016 + q ** 0.7 * (up + 0.014), z + 0.06 * (1 - t) * q]; }); });
  loft(body, rows, (i) => (i < 1 ? CARBON : PAINT), {}); const mouth = rows[0], inn = (k, dz) => mouth.map(([x, y, z]) => [x * k, 1.065 + (y - 1.065) * k, z + dz]);
  loft(body, [mouth, inn(0.93, 0.003), inn(0.85, 0.16), mouth.map(([, , z]) => [0, 1.07, z + 0.16])], (i) => (i ? BLACK : CARBON), { flip: true }); plate(body, rounded([[0.0, 1.03], [0.10, 1.03], [0.10, 1.115], [0.045, 1.115]], 0.01, { step: 0.02 }), 0, 0.006, CARBON);
}

/** Gearbox under the tail, pipes, rain light, aerial, fasteners. */
function details(body, h, c) {
  body.append(outward(loft(new Soup(), [[1.05, 0.20, 0.13, 0.42], [1.45, 0.150, 0.18, 0.46], [1.75, 0.125, 0.26, 0.50], [2.10, 0.075, 0.38, 0.50], [2.20, 0.060, 0.40, 0.49]].map(([z, w, a, b]) => { const r = 0.03; return [[-w, a + r, z], [-w + r, a, z], [w - r, a, z], [w, a + r, z], [w, b - r, z], [w - r, b, z], [-w + r, b, z], [-w, b - r, z], [-w, a + r, z]]; }), CAST, { closed: true })));
  for (const z of [1.55, 1.68, 1.80, 1.92]) box(body, [0, 0.38, z], [0.150 - (z - 1.55) * 0.12, 0.085, 0.004], CAST);
  box(body, [0, 0.445, 2.200], [0.064, 0.048, 0.012], BLACK); for (let k = 0; k < 3; k++) box(body, [0, 0.421 + k * 0.024, 2.214], [0.042, 0.007, 0.003], TAIL);
  bothSides(body, (s) => {
    pipe(s, [[0.10, 0.700, 1.36], [0.096, 0.752, 1.52], [0.092, 0.800, 1.62], [0.090, 0.838, 1.695]], [0.030, 0.034, 0.036, 0.037], TITAN, { seg: 26, deep: 0.12, wall: 0.08 });
    const pin = (q) => { if (q) { cylinder(s, add(q.p, scale(q.n, -0.002)), add(q.p, scale(q.n, 0.0012)), 0.0095, BLACK, { seg: 12 }); cylinder(s, add(q.p, scale(q.n, 0.001)), add(q.p, scale(q.n, 0.0022)), 0.0062, STEEL, { seg: 10 }); } };
    for (const [z, x] of [[-1.90, 0.262], [-1.45, 0.285], [-1.25, 0.10], [-0.83, 0.62], [-0.81, 0.80], [0.67, 0.62], [0.72, 0.90]]) pin(h.at('top', z, x)); return s;
  });
  const q = c.at('top', -0.02, 0.24); if (q) tube(body, [[-0.24, q.p[1] - 0.004, -0.02], [-0.24, q.p[1] + 0.012, -0.02], [-0.24, q.p[1] + 0.085, 0.005]], [0.010, 0.0045, 0.002], BLACK, { seg: 6 });
}

function farShell() {
  const s = new Soup(), h = hull(s, null, true); canopy(s, null, true);
  bothSides(s, (t) => {
    sweep(t, h.trace('top', [[-1.915, 0.640], [-1.835, 0.760], [-1.700, 0.865]], 'lamp'), bar(0.03, 0.006), LAMP, { caps: true }); liner(t, FRONT, ARCH_F, 0.955, h, 7); liner(t, REAR, ARCH_R, 0.985, h, 7);
    box(t, [0.735, 0.800, -0.62], [0.055, 0.026, 0.03], PAINT); box(t, [0.60, 0.755, -0.60], [0.10, 0.006, 0.02], CARBON); for (const x of [0.22, 0.36, 0.50]) box(t, [x, 0.22, 2.0], [0.004, 0.09, 0.20], CARBON); return t;
  });
  aero(s, true); box(s, [0, 0.34, 1.65], [0.12, 0.10, 0.55], CAST); return simplify(s, 5000, { error: 0.05 });
}

export const trackcar = {
  id: 'trackcar', lods: [76000, 17000, 4800], wheelTris: 100, tyre: 'letters', rim2: 220, curve: 0, defines: ['TRACKCAR', 'LINED'], aoRays: 64, colourBits: 8, credit: 'Modelled for this game', livery: trackcarLivery,
  model(ctx) {
    const { shape: sh, soups } = ctx;
    for (const [end, R, w, bead, dish] of [['F', sh.radiusFront, sh.tyreFront, 0.236, 0.050], ['R', sh.radiusRear, sh.tyreRear, 0.240, 0.090]]) { soups[`rim${end}`] = forgedRim(bead, w * 0.95, { design: 'turbine', spokes: 11, dish, width: 0.021 }); ctx.farRim = { ...ctx.farRim, [end]: farRim(bead, w * 0.95, { dish }) }; soups[`tyre${end}`] = turnedTyre(R, w, bead, { round: 0.10, bulge: 0.05, seg: 72 }); }
  },
  extra(ctx) {
    const { body, glass, soups, wheel } = ctx, count = (n) => process.env.KIT_STATS && console.log(n, body.tris); ctx.caliper = caliper(wheel.F.R, rimSpan(soups.rimF), [0.55, 0.30, 0.02]);
    const h = hull(body, glass), c = canopy(body, glass); count('skins');
    bothSides(body, (s) => {
      lamps(s, h); openings(s, h); suspension(s); s.append(c.copy(['slot', 'port'], (p) => add(p, [-0.022, -0.012, 0.006]), BLACK));
      sweep(s, meeting(c, h, [-0.98, -0.90, -0.80, -0.66, -0.50, -0.32, -0.12, 0.08, 0.28, 0.5, 0.75, 1.0, 1.25, 1.5, 1.75, 1.95], 0.06, 0.62), rod(0.006, 6), SEAL);
      mirror(s, [0.515, 0.700, -0.52], [0.735, 0.800, -0.60], { L: PAINT, size: [0.080, 0.036, 0.075], blade: 0.024 }); return s;
    });
    count('sides'); wiper(body, c.trace('top', flow([[-1.00, 0.02], [-0.86, 0.045], [-0.66, 0.045], [-0.50, 0.02]], { step: 0.07 })), [0, 0.625, -1.06]);
    aero(body); scoop(body); details(body, h, c); count('aero');
    const half = spline([[-0.88, 0.40], [-0.4, 0.485], [0, 0.480], [0.36, 0.42]]); /* The tub is wider than the keel. */ const keel = ([x, y, z]) => [y < 0.45 ? Math.max(-0.28, Math.min(0.28, x)) : x, y, z]; body.append(tuck(cabin(new Soup(), { x: 0.155, floor: 0.14, eye: [0.835, 0.00], half, front: -0.84, back: 0.34, dash: [0.675, -0.46], belt: 0.57, recline: 0.62, passenger: false, suit: [0.10, 0.11, 0.12] }).transform(keel), c, -0.2)); count('cabin');
    ctx.farBody = farShell(); count(`far ${ctx.farBody.tris}, all`); trackcar.lods = [Math.ceil(body.tris) + 1, 14500, 4600];
  },
};
