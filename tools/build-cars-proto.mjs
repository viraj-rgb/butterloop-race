// Tengu 9: an endurance prototype with a closed cockpit, tall covered wheels and a shark fin, modelled with tools/build-cars-body.mjs.
import { archFlare, bar, circle, cutter, feature, field, flow, flush, gap, inset, lip, press, ramp, rod, rounded, SEAL, Skin, spline, sweep } from './build-cars-body.mjs';
import { caliper, rimSpan } from './build-cars-caliper.mjs';
import { cabin, DARK, farRim, forgedRim, GLOSS, lightBar, meeting, mirror, projector, SATIN, slats, webbing, wheelhouse, wiper } from './build-cars-fittings.mjs';
import { ACCENT, BLACK, bothSides, CARBON, foil, HEAD, loft, PAINT, pipe, plate, sheet, STEEL, TAIL, turnedTyre, wing } from './build-cars-kit.mjs';
import { protoLivery } from './build-cars-proto-livery.mjs';
import { canopyCage, hullCage } from './build-cars-proto-shape.mjs';
import { add, KIND as K, look, scale, simplify, Soup } from './build-cars-mesh.mjs';
import { outward, tailCap, tuck } from './build-cars-outward.mjs';
import { box, cylinder, tube } from './build-cars-parts.mjs';

const TINT = look(K.part, [0.02, 0.02, 0.02], 0.03, 0), PANE = look(K.part, [0.012, 0.013, 0.015], 0.04, 0), LAMP = look(K.head, [0.07, 0.075, 0.085], 0.1, 0), MESH = look(K.part, [0.02, 0.02, 0.021], 0.5, 0.4), TITAN = look(K.part, [0.42, 0.36, 0.33], 0.28, 1), BOWL = look(K.part, [0.012, 0.012, 0.014], 0.25, 0.3), HOOK = look(K.part, [0.62, 0.02, 0.01], 0.4, 0);
const FRONT = [-1.57, 0.35], REAR = [1.57, 0.355], ARCH_F = 0.384, ARCH_R = 0.392;
/** The kit's wings and slats, turned to face outwards. */
const airfoil = (s, span, L, opts) => s.append(outward(wing(new Soup(), span, L, { ...opts, caps: false }))), blades = (s, ...rest) => s.append(outward(slats(new Soup(), ...rest)));
/** Upright plates under the tail, from z0 to z1, deeper towards the back. */
const strakes = (s, xs, [z0, z1], [low, up], L, drop = 0.02) => { const edge = (y) => Array.from({ length: 9 }, (_, i) => [z0 + ((z1 - z0) * i) / 8, y(i / 8)]); for (const x of xs) plate(s, [...edge((t) => low - drop + (up - low) * 0.55 * t ** 1.6 + Math.max(0, t - 0.88) * 0.35), ...edge((t) => low + (up - low) * t ** 1.4 + 0.01).reverse()], x, 0.007, L); };
const FAR = { error: 0.006, turn: 0.16, seam: 0.006, longest: 0.3, bend: 0.8 };

/** The outer shell with its openings. */
function hull(body, glass, far = false) {
  const h = Skin.of(hullCage(), far ? 2 : 3), region = (name, ...rest) => (far && /^(vent|under|floor|nosebox|door|handle|flap|clip|tailclip|duct|brake)$/.test(name) ? h : h.region(name, ...rest)), low = (p) => p[0] > 0.6, front = (p) => p[2] < -1.7;
  // Form: flares over the wheels, a crease that runs along both wings, a flank that dives in behind the front wheel.
  const crease = cutter('side', flow([[-2.2, 0.36], [-2.0, 0.555], [-1.57, 0.735], [-0.95, 0.655], [-0.2, 0.565], [0.85, 0.690], [1.57, 0.812], [2.4, 0.735]]), { closed: false, where: (p) => p[0] > 0.72 });
  const leaf = flow([[-1.12, 0.40], [-0.70, 0.525], [-0.25, 0.520], [-0.02, 0.485], [0.03, 0.36], [-0.03, 0.235], [-0.40, 0.205], [-0.90, 0.215]], { closed: true }), scoop = cutter('side', leaf, { where: (p) => p[0] > 0.6 });
  if (!far) h.refine(0.015, (p, n, l) => p[0] > 0.66 && (Math.abs(crease.d(p)) < 0.02 + l * 0.3 || Math.abs(scoop.d(p)) < 0.03));
  h.deform(archFlare(FRONT, ARCH_F, 0.010, 0.13), low).deform(archFlare(REAR, ARCH_R, 0.010, 0.15), low);
  h.deform(feature(crease, { height: 0.014, up: 0.10, down: 0.07, r: 0.005, fade: (p) => ramp(-2.1, -1.7, p[2]) }), low);
  h.deform(press(scoop, (p) => 0.13 * ramp(-1.15, -0.02, p[2]), { soft: 0.07, dir: [-1, 0, 0.05] }), low);
  region('deck', cutter('top', flow([[-0.80, 0], [-0.79, 0.34], [-0.70, 0.52], [-0.35, 0.60], [0.25, 0.575], [0.42, 0.50], [0.46, 0.30], [0.46, 0]]).concat([[0.46, -0.2], [-0.80, -0.2]]), { where: (p, n) => n[1] > 0.3 }));
  const arch = (p, n) => p[0] > 0.60 && (n[0] > 0.05 || n[1] < -0.3);
  region('arch', cutter('side', circle(FRONT, ARCH_F), { where: arch })); region('arch', cutter('side', circle(REAR, ARCH_R), { where: arch }));
  region('under', field((p) => p[1] - 0.20, (p, n) => n[1] < -0.5));
  // Side: the exit behind the front wheel and the mouth of the side pod.
  region('gill', cutter('side', rounded([[-1.155, 0.510, 0.02], [-0.965, 0.500, 0.03], [-0.93, 0.38, 0.05], [-0.96, 0.165, 0.03], [-1.10, 0.165, 0.02]]), { where: (p) => p[0] > 0.6 && p[2] > -1.3 }), { from: 'body' });
  region('podhole', cutter('side', rounded([[-0.185, 0.495], [-0.055, 0.475], [-0.025, 0.36], [-0.075, 0.250], [-0.215, 0.245]], 0.03), { where: (p) => p[0] > 0.5 }), { from: 'body' });
  region('port', cutter('side', rounded([[0.78, 0.415], [1.02, 0.420], [1.05, 0.300], [0.80, 0.295]], 0.05), { where: (p) => p[0] > 0.7 }), { from: 'body' });
  // Face: lamps, brake ducts, the slot over the splitter, radiator inlets at the end of the channels.
  region('lamp', cutter('front', flow([[0.665, 0.655], [0.735, 0.690], [0.800, 0.672], [0.872, 0.590], [0.905, 0.480], [0.880, 0.405], [0.800, 0.415], [0.735, 0.475], [0.675, 0.565]], { closed: true }), { where: (p, n) => front(p) && n[2] < -0.02 }));
  region('brake', cutter('front', rounded([[0.665, 0.300], [0.875, 0.290], [0.890, 0.185], [0.680, 0.185]], 0.025), { where: (p, n) => p[2] < -1.9 && n[2] < -0.1 }));
  region('mouth', cutter('front', rounded([[-0.4, 0.222], [0.27, 0.215, 0.03], [0.31, 0.180, 0.02], [0.60, 0.178, 0.02], [0.600, 0.138, 0.015], [-0.4, 0.138]]), { where: (p, n) => p[2] < -1.9 && n[2] < -0.1 }));
  region('mask', cutter('front', flow([[-0.3, 0.232], [0.20, 0.232], [0.33, 0.196], [0.60, 0.200], [0.66, 0.160], [0.90, 0.160]], { step: 0.01 }).concat([[1.2, 0.16], [1.2, 0], [-0.3, 0]]), { where: (p) => p[2] < -1.96 && p[1] < 0.3 }), { from: 'body' });
  region('duct', cutter('top', rounded([[-1.06, 0.445], [-0.98, 0.585], [-0.80, 0.625], [-0.76, 0.500], [-0.88, 0.440]], 0.03), { where: (p, n) => n[1] > 0.05 && p[2] < -0.6 }), { from: 'body' });
  for (const [z, x0, x1, k] of [[-1.80, 0.670, 0.865, 4], [1.42, 0.700, 0.900, 4]]) for (let i = 0; i < k; i++) { const q = z + i * 0.085; region('vent', cutter('top', rounded([[q, x0], [q + 0.018, x1], [q + 0.062, x1 - 0.006], [q + 0.044, x0 + 0.002]], 0.012), { where: (p, n) => n[1] > 0.05 && p[1] > 0.5 })); }
  // Tail: lamps on the ends of the wings, one opening across the car between them.
  region('taillamp', cutter('front', rounded([[0.700, 0.715, 0.03], [0.865, 0.700, 0.05], [0.915, 0.420, 0.05], [0.840, 0.400, 0.03], [0.790, 0.630, 0.05]]), { where: (p, n) => p[2] > 2.0 && n[2] > 0.1 }));
  region('tailhole', cutter('front', rounded([[-0.4, 0.505], [0.50, 0.505, 0.03], [0.66, 0.600, 0.05], [0.735, 0.560, 0.04], [0.770, 0.340, 0.05], [0.700, 0.300, 0.03], [-0.4, 0.300]]), { where: (p, n) => p[2] > 2.0 && n[2] > 0.1 }), { from: 'body' });
  region('sill', cutter('side', flow([[-1.3, 0.190], [-0.8, 0.200], [0, 0.196], [0.8, 0.200], [1.3, 0.215]]).concat([[1.3, -0.2], [-1.3, -0.2]]), { where: (p) => p[0] > 0.5 }), { from: 'body' });
  region('floor', field((p) => p[1] - 0.128, (p, n) => n[1] < -0.2 || p[1] < 0.2), { from: ['body', 'mask'] });
  // Panels: nose, front section, doors, one-piece tail.
  region('nosebox', cutter('top', flow([[-2.6, 0.335], [-1.9, 0.350], [-1.45, 0.352], [-1.22, 0.30], [-1.14, 0.12], [-1.13, 0]]).concat([[-1.13, -0.4], [-2.6, -0.4]]), { where: (p, n) => p[2] < -0.9 && n[1] > 0.05 && p[1] > 0.23 }), { from: 'body' });
  region('door', cutter('side', rounded([[-0.62, 1.2], [-0.70, 0.62, 0.08], [-0.66, 0.545, 0.05], [0.10, 0.525, 0.10], [0.30, 0.62, 0.08], [0.34, 1.2]]), { where: (p) => p[0] > 0.5 && p[2] > -0.9 && p[2] < 0.6 }), { from: 'body' });
  region('tailclip', cutter('side', [[0.60, 1.2], [0.52, 0.52], [0.66, 0.40], [0.66, 0.0], [3, 0], [3, 1.2]], { where: () => true }), { from: 'body' });
  region('clip', cutter('side', [[-0.86, 1.2], [-0.86, 0], [-3, 0], [-3, 1.2]], { where: () => true }), { from: 'body' });
  region('flap', cutter('top', circle([0.70, 0.800], 0.052), { where: (p, n) => n[1] > 0.25 && p[1] > 0.4 }), { from: ['body', 'tailclip'] });
  if (far) { h.settle({ ...FAR, rough: ['deck', 'arch', 'sill', 'mask'] }).emit({ body }, { looks: { body: PAINT, arch: null, deck: null, lamp: PANE, taillamp: BLACK, mouth: BLACK, podhole: BLACK, gill: BLACK, port: BLACK, tailhole: BLACK, sill: CARBON, mask: GLOSS }, seams: [['*', '*', flush, flush]] }); return h; }
  h.settle({ error: 0.00055, turn: 0.0215, rough: ['floor', 'arch', 'under', 'sill', 'deck', 'mask'] });
  const cut = (n) => new RegExp(`^(${n})$`), hole = (dir, len, L = BLACK, r = 0.005) => [flush, lip({ r, len, dir, inner: L })];
  h.emit({ body, glass }, {
    looks: { body: PAINT, arch: null, under: null, deck: null, gill: null, podhole: null, port: null, brake: null, mouth: null, duct: null, vent: null, tailhole: null, lamp: { look: TINT, to: 'glass' }, taillamp: { look: TINT, to: 'glass' }, mask: GLOSS, sill: CARBON, floor: CARBON },
    seams: [
      ['arch', '*', ...hole([-1, 0, 0], 0.055, DARK, 0.006)], [cut('under|deck'), '*', flush, flush], ['gill', '*', ...hole([-0.95, -0.3, 0], 0.10, DARK)], ['podhole', '*', ...hole([-0.8, 0, 0.6], 0.12, DARK)], ['port', '*', ...hole([-1, 0, 0], 0.09)],
      ['lamp', '*', inset({ drop: 0.001, w: 0.003 }), lip({ r: 0.003, len: 0.050, dir: [-0.1, -0.2, 0.9], inner: BOWL })], ['taillamp', '*', inset({ drop: 0.001, w: 0.003 }), lip({ r: 0.003, len: 0.046, dir: [0, 0, -1], inner: BOWL })], [cut('brake|mouth'), '*', ...hole([0, 0, 1], 0.10)], ['duct', '*', ...hole([0, -1, 0], 0.045)], ['vent', '*', ...hole([0, -1, 0.3], 0.03, BLACK, 0.0025)], ['tailhole', '*', ...hole([0, 0, -1], 0.08)],
      ['floor', '*', flush, flush], [cut('sill|mask'), '*', gap({ w: 0.003, r: 0.002, depth: 0.008 })], ['*', '*', gap()],
    ],
  });
  return h;
}

/** Cockpit: a wrapped windscreen, side windows and a painted roof that runs out over the engine. */
function canopy(body, glass, far = false) {
  const c = Skin.of(canopyCage(), far ? 2 : 3); tailCap(body, [[0, 0.640], [0.07, 0.634], [0.13, 0.610], [0.170, 0.565], [0.195, 0.520], [0.210, 0.480], [0.215, 0.440]], 2.195, BLACK);
  c.region('window', cutter('side', rounded([[-0.455, 0.60, 0.02], [-0.36, 0.730, 0.08], [-0.13, 0.872, 0.10], [0.12, 0.918, 0.08], [0.25, 0.890, 0.05], [0.30, 0.60, 0.02]]), { where: (p, n) => n[0] > 0.25 && p[2] < 0.6 }));
  c.region('screen', cutter('top', flow([[-1.3, -0.4], [-1.3, 0.3], [-1.05, 0.55], [-0.60, 0.578], [-0.33, 0.500], [-0.17, 0.395], [-0.125, 0.25], [-0.115, 0], [-0.115, -0.4]], { closed: true, step: 0.01 }), { where: (p, n) => p[2] < 0.2 && n[1] > 0.1 }), { from: 'body' });
  c.region('strip', cutter('top', [[-0.285, -0.6], [-0.300, 0], [-0.285, 0.6], [0.3, 0.6], [0.3, -0.6]], { where: (p, n) => n[1] > 0.3 }), { from: 'screen' });
  c.region('surround', cutter('side', rounded([[-1.4, 0.4], [-1.4, 1.2], [-0.14, 1.2, 0.02], [-0.02, 0.945, 0.06], [0.33, 0.935, 0.05], [0.39, 0.60, 0.02], [0.39, 0.4]]), { where: (p, n) => p[2] < 0.6 }), { from: 'body' });
  if (!far) for (let k = 0; k < 4; k++) { const z = 1.02 + k * 0.115; c.region('slot', cutter('side', rounded([[z, 0.635 - k * 0.024], [z + 0.050, 0.785 - k * 0.030], [z + 0.090, 0.775 - k * 0.030], [z + 0.040, 0.628 - k * 0.024]], 0.012), { where: (p) => p[2] > 0.8 }), { from: 'body' }); }
  c.region('hidden', cutter('side', [[-2, 0.545], [0, 0.590], [0.6, 0.555], [1.6, 0.505], [2.4, 0.500], [2.4, 0], [-2, 0]], { where: () => true }));
  const looks = { body: PAINT, surround: GLOSS, hidden: null };
  if (far) { c.settle({ ...FAR, rough: ['hidden'] }).emit({ body }, { looks: { ...looks, window: PANE, screen: PANE }, seams: [['*', '*', flush, flush]] }); return c; }
  c.region('cover', cutter('side', [[0.52, 0], [0.62, 1.4], [4, 1.4], [4, 0]], { where: () => true }), { from: 'body' });
  c.settle({ error: 0.0005, turn: 0.0215, rough: ['hidden'] });
  c.emit({ body, glass }, { looks: { ...looks, slot: null, window: { look: TINT, to: 'glass' }, screen: { look: TINT, to: 'glass' } }, seams: [['hidden', '*', flush, flush], ['slot', '*', flush, lip({ r: 0.003, len: 0.03, dir: [-1, 0, 0.4], inner: BLACK })], [/window|screen|strip/, '*', inset(), gap({ w: 0.0025, r: 0.0012, depth: 0.010 })], ['*', 'open', flush, flush], ['strip', 'screen', flush, flush], ['surround', '*', gap({ w: 0.002, r: 0.001, depth: 0.004 })], ['*', '*', gap()]] });
  return c;
}

/** Four projectors down each lamp and a running light along its outer edge; red strips behind. */
function lamps(s, h) {
  s.append(h.copy('lamp', (p) => add(p, [-0.004, -0.018, 0.052]), BOWL)); s.append(h.copy('taillamp', (p) => add(p, [0, 0, -0.045]), BOWL));
  lightBar(s, h.trace('front', flow([[0.690, 0.652], [0.735, 0.674], [0.795, 0.656], [0.858, 0.583], [0.888, 0.480], [0.872, 0.425]], { step: 0.02 }), 'lamp'), HEAD, { r: 0.0060, deep: 0.010, channel: BLACK });
  for (const [x, y, r] of [[0.735, 0.610, 0.026], [0.785, 0.550, 0.028], [0.826, 0.482, 0.026]]) { const q = h.at('front', x, y, 'lamp'); if (q) projector(s, add(q.p, [0, 0, 0.034]), r, { tilt: 0.05 }); }
  lightBar(s, h.trace('rear', flow([[0.722, 0.700], [0.828, 0.685], [0.862, 0.560], [0.886, 0.430]], { step: 0.03 }), 'taillamp'), TAIL, { r: 0.0115, deep: 0.014 });
  for (const y of [0.63, 0.57, 0.51, 0.45]) lightBar(s, h.trace('rear', [[0.80 + (0.63 - y) * 0.16, y], [0.835 + (0.63 - y) * 0.16, y]], 'taillamp'), TAIL, { r: 0.0075, deep: 0.022 });
}

/** Behind the openings: meshes, vanes, wheel houses. Right side. */
function openings(s, h) {
  const by = (d) => (p) => add(p, d);
  s.append(h.copy('mouth', by([0, 0, 0.10]), DARK)).append(h.copy('brake', by([0, 0, 0.10]), DARK)).append(h.copy('duct', by([0, -0.044, 0]), DARK)).append(h.copy('vent', by([0, -0.028, 0.008]), BLACK)).append(h.copy('gill', by([-0.092, -0.028, 0]), DARK)).append(h.copy('podhole', by([-0.09, 0, 0.07]), DARK)).append(h.copy('port', by([-0.09, 0, 0]), DARK)).append(h.copy('tailhole', by([0, 0, -0.080]), DARK));
  webbing(s, h, 'front', 'brake', [0.66, 0.90, 0.18, 0.31], MESH, { shift: [0, 0, 0.05], pitch: 0.036 }); webbing(s, h, 'side', 'podhole', [-0.23, 0.0, 0.24, 0.50], MESH, { shift: [-0.04, 0, 0.03], pitch: 0.036 });
  webbing(s, h, 'rear', 'tailhole', [0.01, 0.78, 0.30, 0.61], MESH, { shift: [0, 0, -0.035], pitch: 0.046, r: 0.0026 });
  blades(s, [0.27, 0.36, 0.45, 0.53].map((y) => [[0.860, y, -1.055], [0.945, y + 0.015, -1.035]]), CARBON, { chord: 0.11, lean: -0.35 });
  wheelhouse(s, FRONT, ARCH_F + 0.004, 0.640, 0.965, { skin: h }); wheelhouse(s, REAR, ARCH_R + 0.004, 0.600, 0.985, { skin: h });
}

const wingLine = (t) => ({ x: t * 0.925, y: 0.985 - 0.012 * t ** 2, z: 2.135, chord: 0.290, angle: 0.10 }), flapLine = (t) => ({ x: t * 0.925, y: 1.022 - 0.012 * t ** 2, z: 2.405, chord: 0.110, angle: 0.42 });
const FIN = [[0.86, 0.90], [1.20, 0.86], [1.70, 0.74], [2.16, 0.60], [2.235, 0.62], [2.265, 0.99], [2.10, 1.055], [1.55, 1.068], [1.15, 1.045]], END = [[1.96, 0.76], [2.20, 0.72], [2.40, 0.74], [2.52, 0.90], [2.52, 1.075], [2.09, 1.075], [2.03, 0.98]];

/** Splitter, dive planes, floor, fin and wing. */
function aero(body, far = false) {
  const nose = flow([[-2.500, -0.001], [-2.490, 0.25], [-2.462, 0.50], [-2.415, 0.74], [-2.345, 0.90], [-2.24, 0.970], [-2.00, 0.985]], { step: far ? 0.2 : 0.05 }).map(([z, x]) => [z, Math.max(0, x)]), wingSteps = far ? 8 : 20, foilOf = (t, c) => foil(far ? 3 : 8, t, c);
  sheet(body, [...nose, [-2.00, 0.55], [-2.05, 0], ...[...nose].reverse().slice(0, -1).map(([z, x]) => [z, -x])], 0.066, 0.012, CARBON);
  bothSides(body, (s) => {
    plate(s, rounded([[-2.36, 0.066], [-2.02, 0.066], [-2.02, 0.205], [-2.20, 0.195]], 0.03, { step: 0.03 }), 0.972, 0.006, CARBON, { bow: ([z]) => -(z < -2.12 ? (z + 2.12) ** 2 * 1.4 : 0) });
    sheet(s, [[-1.12, 0.60], [-1.12, 0.955], [-0.95, 0.985], [1.05, 0.990], [1.12, 0.965], [1.12, 0.60]], 0.084, 0.010, CARBON);
    loft(s, [[-1.12, 0.86], [-0.6, 0.79], [0, 0.755], [0.6, 0.79], [1.12, 0.86]].map(([z, x]) => [[x + 0.05, 0.093, z], [x + 0.012, 0.105, z], [x, 0.150, z]]), CARBON, { flip: true });
    if (!far) { for (const x of [0.36, 0.64]) plate(s, rounded([[-2.40 + x * 0.06, 0.076], [-2.12, 0.076], [-2.12, 0.150], [-2.30, 0.140]], 0.02, { step: 0.03 }), x, 0.005, CARBON); for (const x of [0.48, 0.80]) tube(s, [[x, 0.078, -2.425 + x * 0.07], [x, 0.205, -2.265]], 0.0042, STEEL, { seg: 6 }); }
    plate(s, rounded([[-0.98, 0.092], [-0.62, 0.092], [-0.70, 0.160], [-0.95, 0.195]], 0.02, { step: 0.03 }), 0.980, 0.006, CARBON);
    { const e = rounded(END, 0.025, { step: far ? 0.08 : 0.02 }); plate(s, e, 0.932, 0.006, PAINT); plate(s, e, 0.927, 0.004, CARBON); }
    if (!far) { blades(s, [[[0.905, 0.330, -2.10], [0.985, 0.345, -1.985]], [[0.925, 0.440, -2.03], [0.992, 0.452, -1.945]]], CARBON, { chord: 0.15, thick: 0.005, lean: -0.32 }); sweep(s, [[-0.90, 0.980], [-0.3, 0.984], [0.4, 0.986], [1.0, 0.988]].map(([z, x]) => ({ p: [x - 0.008, 0.095, z], n: [0, 1, 0] })), bar(0.012, 0.0020), ACCENT, { caps: true }); }
    if (!far) strakes(s, [0.12, 0.30, 0.48, 0.66], [1.62, 2.34], [0.105, 0.285], CARBON); else for (const x of [0.12, 0.30, 0.48, 0.66]) box(s, [x, 0.18, 2.12], [0.004, 0.06, 0.20], CARBON);
    return s;
  });
  const rise = (lift) => [1.30, 1.62, 1.86, 2.10, 2.32].map((z, i) => [-0.78, -0.4, 0, 0.4, 0.78].map((x) => [x, [0.080, 0.098, 0.150, 0.225, 0.300][i] + lift, z]));
  loft(body, rise(0), CARBON, { flip: true }); loft(body, rise(0.006), CARBON, {});
  plate(body, far ? FIN : rounded(FIN, 0.05, { step: 0.02 }), 0, 0.013, PAINT);
  airfoil(body, wingLine, CARBON, { steps: wingSteps, shape: foilOf(0.11, -0.08) }); airfoil(body, flapLine, ACCENT, { steps: wingSteps, shape: foilOf(0.09, -0.07) });
}

/** Intake on the roof: a carbon mouth that melts into the spine. */
function scoop(body) {
  const base = spline([[0.02, 1.012], [0.30, 1.018], [0.70, 0.985], [1.10, 0.915]]), rows = Array.from({ length: 13 }, (_, i) => { const t = i / 12, w = 0.135 - 0.075 * t, up = 0.062 * (1 - t ** 1.8) + 0.004, z = 0.06 + 0.98 * t; return Array.from({ length: 17 }, (_, j) => { const a = Math.PI * (j / 16), c = Math.cos(a), q = Math.sin(a); return [-Math.sign(c) * Math.abs(c) ** 0.6 * w, base(z) - 0.014 + q ** 0.6 * (up + 0.012), z - 0.05 * (1 - t) * q]; }); });
  loft(body, rows, (i) => (i < 1 ? CARBON : PAINT), {}); const mouth = rows[0], inn = (k, dz) => mouth.map(([x, y, z]) => [x * k, 1.03 + (y - 1.03) * k, z + dz]);
  loft(body, [mouth, inn(0.93, 0.003), inn(0.86, 0.14), mouth.map(([, , z]) => [0, 1.035, z + 0.14])], (i) => (i ? BLACK : CARBON), { flip: true });
}

/** Small things: aerials, hooks, fasteners, the pipe in the right flank, lit number panels. */
function details(body, h, c) {
  for (const [x, z] of [[0, 0.02], [-0.16, 0.42], [0.16, 0.42]]) { const q = c.at('top', z, Math.abs(x)); if (q) tube(body, [[x, q.p[1] - 0.004, z], [x, q.p[1] + 0.012, z], [x, q.p[1] + 0.075, z + 0.022]], [0.010, 0.0045, 0.002], BLACK, { seg: 6 }); }
  bothSides(body, (s) => {
    const pin = (q) => { if (q) { cylinder(s, add(q.p, scale(q.n, -0.002)), add(q.p, scale(q.n, 0.0012)), 0.0095, BLACK, { seg: 12 }); cylinder(s, add(q.p, scale(q.n, 0.001)), add(q.p, scale(q.n, 0.0022)), 0.0062, STEEL, { seg: 10 }); } };
    for (const [z, x] of [[-1.20, 0.250], [-1.09, 0.10], [-1.45, 0.322], [-1.9, 0.322], [-0.89, 0.72], [-0.89, 0.86], [0.63, 0.66], [0.64, 0.86]]) pin(h.at('top', z, x));
    for (const [z, y] of [[-0.89, 0.50], [-0.89, 0.24], [0.69, 0.34], [0.69, 0.25]]) pin(h.at('side', z, y));
    tube(s, [[0.215, 0.150, -2.25], [0.215, 0.155, -2.385], [0.215, 0.168, -2.405], [0.215, 0.183, -2.405], [0.215, 0.196, -2.385], [0.215, 0.200, -2.25]], 0.0065, HOOK, { seg: 7 });
    return s;
  });
  pipe(body, [[0.70, 0.355, 0.74], [0.84, 0.358, 0.82], [0.93, 0.360, 0.89], [0.972, 0.361, 0.925]], [0.040, 0.044, 0.047, 0.048], TITAN, { seg: 28, deep: 0.12, wall: 0.07 });
  box(body, [0, 0.400, 2.262], [0.050, 0.050, 0.012], BLACK); for (let k = 0; k < 4; k++) box(body, [0, 0.366 + k * 0.023, 2.276], [0.040, 0.007, 0.003], TAIL);
}

function farShell() {
  const s = new Soup(), h = hull(s, null, true); canopy(s, null, true);
  bothSides(s, (t) => { sweep(t, h.trace('front', [[0.735, 0.660], [0.830, 0.600], [0.872, 0.460]], 'lamp'), bar(0.03, 0.006), LAMP, { caps: true }); sweep(t, h.trace('rear', [[0.735, 0.690], [0.835, 0.660], [0.880, 0.440]], 'taillamp'), bar(0.025, 0.006), TAIL, { caps: true }); wheelhouse(t, FRONT, ARCH_F, 0.640, 0.965, { seg: 8, skin: h }); wheelhouse(t, REAR, ARCH_R, 0.600, 0.985, { seg: 8, skin: h }); box(t, [0.80, 0.845, -0.86], [0.06, 0.03, 0.03], PAINT); return t; });
  aero(s, true); return simplify(s, 5000, { error: 0.05 });
}

export const proto = {
  id: 'proto', lods: [76000, 17000, 4800], wheelTris: 100, tyre: 'letters', rim2: 220, curve: 0, defines: ['PROTO', 'LINED'], aoRays: 64, colourBits: 8, credit: 'Modelled for this game', livery: protoLivery,
  model(ctx) {
    const { shape: sh, soups } = ctx;
    for (const [end, R, w, bead, dish] of [['F', sh.radiusFront, sh.tyreFront, 0.232, 0.050], ['R', sh.radiusRear, sh.tyreRear, 0.232, 0.085]]) { soups[`rim${end}`] = forgedRim(bead, w * 0.95, { design: 'y', spokes: 8, dish, width: 0.028 }); ctx.farRim = { ...ctx.farRim, [end]: farRim(bead, w * 0.95, { dish }) }; soups[`tyre${end}`] = turnedTyre(R, w, bead, { round: 0.10, bulge: 0.05, seg: 72 }); }
  },
  extra(ctx) {
    const { body, glass, soups, wheel } = ctx, count = (n) => process.env.KIT_STATS && console.log(n, body.tris); ctx.caliper = caliper(wheel.F.R, rimSpan(soups.rimF), [0.55, 0.30, 0.02]);
    const h = hull(body, glass), c = canopy(body, glass); count('skins');
    bothSides(body, (s) => {
      lamps(s, h); openings(s, h); s.append(c.copy('slot', (p) => add(p, [-0.03, 0, 0.01]), BLACK));
      sweep(s, meeting(c, h, [-0.90, -0.82, -0.72, -0.60, -0.45, -0.28, -0.1, 0.1, 0.3, 0.5, 0.75, 1.0, 1.25, 1.5, 1.75, 2.0, 2.18], 0.12, 0.72), rod(0.006, 6), SEAL);
      mirror(s, [0.700, 0.730, -0.98], [0.780, 0.862, -0.88], { L: PAINT, size: [0.088, 0.042, 0.075] }); return s;
    });
    count('sides'); wiper(body, c.trace('top', flow([[-0.93, 0.02], [-0.80, 0.05], [-0.62, 0.055], [-0.44, 0.03]], { step: 0.07 })), [0, 0.655, -0.985]);
    aero(body); scoop(body); details(body, h, c); count('aero');
    const half = spline([[-0.80, 0.52], [-0.3, 0.585], [0, 0.575], [0.42, 0.50]]); body.append(tuck(cabin(new Soup(), { x: 0.20, floor: 0.13, eye: [0.815, 0.04], half, front: -0.78, back: 0.40, dash: [0.665, -0.42], belt: 0.60, recline: 0.62, passenger: false, suit: [0.55, 0.55, 0.53] }), c, -0.2)); count('cabin');
    ctx.farBody = farShell(); count(`far ${ctx.farBody.tris}, all`); proto.lods = [Math.ceil(body.tris) + 1, 14500, 4600];
  },
};
