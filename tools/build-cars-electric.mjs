// Denko Zero: an electric hypercar drawn as one skin, modelled with tools/build-cars-body.mjs. Read tools/build-cars-hyper.mjs first.
import { archFlare, bar, between, circle, cutter, feature, field, flow, flush, gap, inset, lip, press, ramp, rod, rounded, SEAL, Skin, spline, sweep } from './build-cars-body.mjs';
import { caliper, rimSpan } from './build-cars-caliper.mjs';
import { shellCage } from './build-cars-electric-shape.mjs';
import { cabin, DARK, diffuser, farRim, forgedRim, GLOSS, lettering, lightBar, mirror, projector, SATIN, slats, solid, webbing, wheelhouse, wiper } from './build-cars-fittings.mjs';
import { ACCENT, BLACK, bothSides, CARBON, foil, HEAD, loft, PAINT, plate, sheet, STEEL, TAIL, turnedTyre, wing } from './build-cars-kit.mjs';
import { add, KIND as K, look, norm, scale, simplify, Soup } from './build-cars-mesh.mjs';
import { box } from './build-cars-parts.mjs';

const EDGE = look(K.part, [0.010, 0.010, 0.011], 0.42, 0), LAMP = look(K.head, [0.25, 0.27, 0.30], 0.1, 0), PANE = look(K.part, [0.012, 0.013, 0.015], 0.04, 0), TINT = look(K.part, [0.02, 0.02, 0.02], 0.03, 0), MESH = look(K.part, [0.02, 0.02, 0.021], 0.5, 0.4), BOWL = look(K.part, [0.012, 0.012, 0.014], 0.25, 0.3);
/** The line of light: faint by day, bright at night, its colour comes from the paint (define GLOWLINE in car-materials.ts). */
const GLOW = look(K.signal, [1, 1, 1], 0.2, 0);
const FRONT = [-1.37, 0.35], REAR = [1.37, 0.355], ARCH_F = 0.386, ARCH_R = 0.392;

const bladeTop = flow([[-1.05, 0.262], [-0.72, 0.285], [-0.2, 0.318], [0.35, 0.385], [0.78, 0.478], [1.02, 0.560]], { step: 0.012 });
/** The strip of light runs along the upper edge of the blade. */
const STRIP = flow([[-0.945, 0.2715], [-0.72, 0.285], [-0.2, 0.318], [0.35, 0.385], [0.78, 0.478], [0.968, 0.541]], { step: 0.03 });

/** The edge between the dark glass and the painted arc; a second strip follows it over the roof. */
const inner = [[-0.80, 0.560], [-0.45, 0.553], [0.0, 0.532], [0.4, 0.512], [0.9, 0.482], [1.3, 0.452], [1.70, 0.415], [2.02, 0.375]], ARC = flow([...inner, [2.055, 0.33], [2.060, 0.2], [2.060, 0]], { step: 0.05 }).filter(([z]) => z > -0.62);

function hull(body, glass, far = false) {
  const h = Skin.of(shellCage(), far ? 2 : 3), region = (name, ...rest) => (far && /^(floor|bonnet|door|handle|port|nostril|seat|slot|quarter|curtain|hatch|roofgap)$/.test(name) ? h : h.region(name, ...rest));
  const arch = (p, n) => p[0] > 0.60 && (n[0] > 0.05 || n[1] < -0.3), low = (p) => p[0] > 0.5, front = (p) => p[2] < -1.0;
  // Form: tight lips round the wheels, a shoulder that sharpens over the haunch, a flank that falls inwards under a rising edge.
  const shoulder = cutter('side', flow([[-1.99, 0.440], [-1.7, 0.640], [-1.33, 0.752], [-0.8, 0.708], [-0.2, 0.684], [0.4, 0.704], [0.95, 0.780], [1.45, 0.822], [2.25, 0.782]]), { closed: false, where: (p) => p[0] > 0.7 });
  const flank = cutter('side', between(flow([[-1.02, 0.500], [-0.5, 0.468], [0, 0.470], [0.5, 0.520], [0.98, 0.640]]), [[-1.02, 0.20], [0.98, 0.20]]), { where: (p) => p[0] > 0.7 });
  const spine = cutter('top', flow([[-2.5, 0.30], [-2.1, 0.345], [-1.7, 0.425], [-1.3, 0.520], [-0.95, 0.600]]), { closed: false, where: (p, n) => p[2] < -0.7 && n[1] > 0.2 });
  if (!far) h.refine(0.014, (p, n, l) => (p[2] < -0.8 && n[1] > 0.2 && Math.abs(spine.d(p)) < 0.012 + l * 0.3) || (p[0] > 0.7 && (Math.abs(shoulder.d(p)) < 0.014 + l * 0.3 || Math.abs(flank.d(p)) < 0.02)));
  h.deform(feature(spine, { height: 0.015, up: 0.17, down: 0.13, r: 0.010, fade: (p) => ramp(-2.38, -2.05, p[2]) * (1 - ramp(-1.62, -1.05, p[2])) }), (p, n) => p[2] < -0.7 && n[1] > 0.1);
  h.deform(archFlare(FRONT, ARCH_F, 0.015, 0.16), low).deform(archFlare(REAR, ARCH_R, 0.014, 0.19), low);
  h.deform(press(flank, (p) => 0.050 * ramp(-0.98, 0.1, p[2]) * (1 - 0.55 * ramp(0.75, 1.0, p[2])), { soft: 0.13, dir: [-1, 0, 0] }), low);
  h.deform(feature(shoulder, { height: 0.016, up: 0.12, down: 0.075, r: 0.005, fade: (p) => ramp(0.76, 0.86, p[0]) * ramp(-1.8, -1.35, p[2]) * (1 - 0.62 * ramp(-1.0, -0.4, p[2]) * (1 - ramp(0.1, 0.9, p[2]))) }), low);
  region('arch', cutter('side', circle(FRONT, ARCH_F), { where: arch })); region('arch', cutter('side', circle(REAR, ARCH_R), { where: arch }));
  region('floor', field((p) => p[1] - 0.135, (p, n) => n[1] < -0.2 || p[1] < 0.2), { from: 'body' });
  region('under', cutter('top', [[-1.02, -0.2], [-1.02, 0.66], [0.62, 0.66], [0.62, -0.2]], { where: (p, n) => n[1] < -0.3 && p[1] < 0.3 }));
  // Glass: one dark pane from the bonnet over the roof, the side windows under a painted arc.
  region('window', cutter('side', rounded([[-0.900, 0.826, 0.012], [-0.70, 0.864, 0.6], [-0.30, 0.945, 0.7], [0.10, 1.004, 0.6], [0.46, 0.990, 0.5], [0.80, 0.928, 0.3], [1.02, 0.872, 0.012], [0.62, 0.836, 0.6], [0.10, 0.800, 0.8], [-0.45, 0.788, 0.6]], 0.02), { where: (p, n) => n[0] > 0.02 && p[0] < 0.80 && p[0] > 0.52 && p[2] < 1.1 && p[1] > 0.74 }));
  region('screen', cutter('top', flow([[-1.150, 0], [-1.135, 0.20], [-1.075, 0.390], [-0.955, 0.520], ...inner]).concat([[2.02, -0.3], [-1.150, -0.3]]), { where: (p, n) => n[1] > 0.1 && p[1] > 0.7 }));
  region('quarter', field((p) => 0.520 - p[2] + (p[1] - 0.9) * 0.2, (p) => p[2] > 0.3), { from: 'window' });
  region('frit', cutter('top', flow([[-1.055, -0.3], [-1.055, 0], [-1.035, 0.20], [-0.975, 0.350], [-0.86, 0.470], [-0.74, 0.60]]).concat([[-1.5, 0.60], [-1.5, -0.3]]), { where: (p, n) => n[1] > 0.1 }), { from: 'screen' });
  region('spine', cutter('top', [[0.60, -0.3], [0.60, 0.7], [2.4, 0.7], [2.4, -0.3]], { where: (p, n) => n[1] > 0.1 && p[1] > 0.7 }), { from: 'screen' });
  region('roofgap', cutter('top', flow([[-0.012, -0.3], [-0.012, 0], [-0.03, 0.30], [-0.07, 0.7]]).concat([[0.7, 0.7], [0.7, -0.3]]), { where: (p, n) => n[1] > 0.1 && p[1] > 0.7 }), { from: 'screen' });
  for (let k = 0; k < 6; k++) { const z = 0.80 + k * 0.165, w = 0.395 - k * 0.026; region('slot', cutter('top', rounded([[z, -0.5], [z, w * 0.5, 0.3], [z + 0.055, w, 0.012], [z + 0.090, w, 0.012], [z + 0.036, w * 0.5, 0.3], [z + 0.036, -0.5]], 0.02), { where: (p, n) => n[1] > 0.1 && p[1] > 0.7 }), { from: 'spine' }); }
  // Face: a blade of light across the car that climbs the wings, a low mouth, slots that blow past the wheels.
  region('lamp', cutter('front', between(flow([[-0.2, 0.411], [0, 0.411], [0.40, 0.414], [0.60, 0.432], [0.745, 0.478], [0.845, 0.556], [0.893, 0.640]]), flow([[-0.2, 0.383], [0, 0.383], [0.40, 0.381], [0.62, 0.378], [0.775, 0.396], [0.875, 0.466], [0.907, 0.556], [0.897, 0.638]])), { where: (p, n) => front(p) && n[2] < 0.05 && p[1] > 0.33 && p[2] < -1.55 }));
  region('nostril', cutter('top', rounded([[-1.640, 0.375, 0.012], [-1.500, 0.374, 0.5], [-1.315, 0.418, 0.012], [-1.330, 0.452, 0.012], [-1.500, 0.428, 0.5]], 0.015)));
  region('mouth', cutter('front', rounded([[-0.4, 0.280], [0.53, 0.280, 0.03], [0.625, 0.162, 0.03], [-0.4, 0.162]]), { where: (p, n) => front(p) && n[2] < -0.1 }));
  region('curtain', cutter('front', rounded([[0.785, 0.325, 0.02], [0.850, 0.345, 0.018], [0.872, 0.190, 0.018], [0.745, 0.170, 0.02]]), { where: (p, n) => front(p) && n[2] < -0.05 && p[1] < 0.4 }));
  region('chin', cutter('front', flow([[-0.3, 0.182], [0, 0.182], [0.40, 0.182], [0.60, 0.190], [0.69, 0.220], [0.745, 0.290], [0.790, 0.352], [0.862, 0.385], [0.935, 0.390]], { step: 0.012 }).concat([[1.2, 0.39], [1.2, 0], [-0.3, 0]]), { where: (p) => p[2] < -1.62 && p[1] < 0.42 }), { from: 'body' });
  // Flank: a carbon blade that rises to the rear wheel with the strip of light above it, a slot that lets the front wheel breathe.
  region('blade', cutter('side', bladeTop.concat([[1.05, -0.2], [-1.05, -0.2]]), { where: (p) => p[0] > 0.6 && p[2] > -1.05 && p[2] < 1.05 && p[1] < 0.6 }), { from: 'body' });
  region('gill', cutter('side', rounded([[-0.945, 0.640, 0.02], [-0.900, 0.640, 0.012], [-0.868, 0.360, 0.03], [-0.930, 0.352, 0.02]]), { where: (p) => p[0] > 0.7 }));
  // Tail: a black panel that holds the light, vents at its corners, carbon below.
  const back = (p) => p[2] > 2.02 && p[1] < 0.80;
  region('panel', cutter('front', rounded([[-0.4, 0.775], [0.55, 0.766, 0.4], [0.885, 0.748, 0.05], [0.918, 0.545, 0.07], [0.80, 0.470, 0.10], [0.42, 0.520, 0.12], [-0.4, 0.530]]), { where: back }), { from: 'body' });
  region('vent', cutter('front', rounded([[0.580, 0.700, 0.02], [0.838, 0.690, 0.025], [0.868, 0.560, 0.035], [0.79, 0.505, 0.03], [0.640, 0.525, 0.02]]), { where: back }), { from: 'panel' });
  region('valance', cutter('front', flow([[-1, 0.455], [0.30, 0.452], [0.55, 0.425], [0.80, 0.360], [1.2, 0.330]], { step: 0.012 }).concat([[1.2, 0], [-1, 0]]), { where: (p) => p[2] > 1.78 && p[1] < 0.5 }), { from: 'body' });
  // Panels.
  region('bonnet', cutter('top', flow([[-2.10, -0.4], [-2.10, 0], [-2.075, 0.22], [-1.97, 0.45], [-1.76, 0.590], [-1.45, 0.655], [-1.18, 0.665], [-1.00, 0.640], [-0.80, 0.560]], { step: 0.012 }).concat([[-0.80, -0.4]]), { where: (p, n) => p[2] < -0.7 && n[1] > 0.1 }), { from: 'body' });
  region('door', cutter('side', rounded([[-0.74, 1.3], [-0.775, 0.70, 0.12], [-0.72, 0.42, 0.20], [-0.60, 0.20, 0.10], [0.30, 0.20, 0.10], [0.56, 0.46, 0.25], [0.52, 0.72, 0.2], [0.46, 1.3]]), { where: (p, n) => p[0] > 0.42 && p[1] > 0.19 && p[2] > -1 && p[2] < 0.75 }), { from: 'body' });
  region('handle', cutter('side', rounded([[0.225, 0.622], [0.405, 0.644], [0.408, 0.662], [0.228, 0.640]], 0.008), { where: (p) => p[0] > 0.8 }), { from: 'door' });
  region('port', cutter('side', rounded([[1.72, 0.690], [1.86, 0.690], [1.86, 0.600], [1.72, 0.600]], 0.026), { where: (p) => p[0] > 0.8 }), { from: 'body' });
  region('hatch', cutter('top', rounded([[1.02, 0.72, 0.05], [2.14, 0.655, 0.06], [2.14, -0.4], [1.02, -0.4]], 0.05), { where: (p, n) => p[2] > 0.9 && n[1] > 0.25 }), { from: 'body' });
  if (far) { h.settle({ error: 0.006, turn: 0.16, seam: 0.006, longest: 0.3, bend: 0.8, rough: ['arch', 'blade', 'valance', 'under'] }).emit({ body }, { looks: { body: PAINT, arch: null, window: PANE, screen: PANE, frit: GLOSS, spine: GLOSS, lamp: LAMP, mouth: BLACK, chin: GLOSS, blade: CARBON, gill: BLACK, panel: GLOSS, vent: BLACK, valance: CARBON }, seams: [['*', '*', flush, flush]] }); return h; }
  h.settle({ error: 0.0005, turn: 0.0172, seam: 0.0003, longest: 0.06, rough: ['floor', 'arch', 'under', 'valance', 'chin'] });
  const cut = (n) => new RegExp(`^(${n})$`);
  h.emit({ body, glass }, {
    looks: { body: PAINT, arch: null, under: null, window: { look: TINT, to: 'glass' }, screen: { look: TINT, to: 'glass' }, roofgap: { look: TINT, to: 'glass' }, frit: GLOSS, spine: GLOSS, slot: null, lamp: { look: TINT, to: 'glass' }, mouth: null, curtain: null, chin: GLOSS, floor: CARBON, blade: CARBON, quarter: GLOSS, gill: null, nostril: null, panel: GLOSS, vent: null, valance: CARBON, handle: GLOSS },
    seams: [
      ['arch', '*', flush, lip({ r: 0.006, len: 0.055, dir: [-1, 0, 0], inner: DARK })], ['under', '*', flush, flush], ['quarter', 'window', flush, flush],
      ['slot', '*', flush, lip({ r: 0.003, len: 0.03, dir: [0, -1, 0.2], inner: BLACK })], ['lamp', '*', inset({ drop: 0.001, w: 0.0025 }), lip({ r: 0.0025, len: 0.045, dir: [-0.05, -0.1, 1], inner: BOWL })],
      [cut('mouth|curtain'), '*', flush, lip({ r: 0.007, len: 0.09, dir: [0, 0, 1], inner: BLACK })], ['nostril', '*', flush, lip({ r: 0.004, len: 0.05, dir: [0, -1, 0.2], inner: BLACK })], ['gill', '*', flush, lip({ r: 0.005, len: 0.07, dir: [-1, 0, 0], inner: DARK })], ['vent', '*', flush, lip({ r: 0.004, len: 0.09, dir: [0, 0, -1], inner: BLACK })],
      ['floor', '*', flush, flush], ['frit', 'screen', flush, flush], [cut('window|quarter|screen|roofgap|frit|spine'), '*', inset(), gap({ w: 0.0025, r: 0.0012, depth: 0.010 })], [cut('valance|blade|chin|panel'), '*', gap({ w: 0.003, r: 0.002, depth: 0.008 })], ['*', '*', gap()],
    ],
  });
  return h;
}

/** The line of light in its dark slot, three small projectors where it widens. */
function lamps(s, h) {
  s.append(h.copy('lamp', (p) => add(p, [-0.004, -0.004, 0.042]), BOWL));
  const line = h.trace('front', flow([[0, 0.397], [0.40, 0.3985], [0.60, 0.412], [0.750, 0.449], [0.850, 0.520], [0.8925, 0.615]], { step: 0.02 }), 'lamp'); lightBar(s, line, HEAD, { r: 0.0052, deep: 0.009, channel: BLACK });
  for (const [x, y] of [[0.660, 0.398], [0.735, 0.412], [0.803, 0.443]]) { const q = h.at('front', x, y, 'lamp'); if (q) projector(s, add(q.p, [-0.004, 0.003, 0.016]), 0.0125, { tilt: 0.05 }); }
}

function openings(s, h) {
  const by = (d) => (p) => add(p, d);
  s.append(h.copy('mouth', by([0, 0, 0.09]), DARK)).append(h.copy('curtain', by([0, 0, 0.09]), DARK)).append(h.copy('nostril', by([0, -0.045, 0.01]), DARK)).append(h.copy('gill', by([-0.068, 0, 0]), DARK)).append(h.copy('vent', by([0, 0, -0.085]), DARK)).append(h.copy('slot', by([0, -0.028, 0.006]), BLACK));
  webbing(s, h, 'front', 'mouth', [0, 0.63, 0.150, 0.290], MESH, { shift: [0, 0, 0.05], pitch: 0.032 }); webbing(s, h, 'front', 'vent', [0.56, 0.88, 0.49, 0.71], MESH, { shift: [0, 0, -0.045], pitch: 0.034 });
  sweep(s, h.trace('side', STRIP).map(({ p, n }) => ({ p: add(p, scale(n, -0.0035)), n })), bar(0.0095, 0.0075, 0.4), GLOW, { caps: true });
  sweep(s, h.trace('top', ARC).map(({ p, n }) => ({ p: add(p, scale(n, -0.0035)), n })), bar(0.0080, 0.0070, 0.4), GLOW, { caps: true });
  wheelhouse(s, FRONT, ARCH_F + 0.004, 0.675, 0.965, { skin: h }); wheelhouse(s, REAR, ARCH_R + 0.004, 0.640, 0.985, { skin: h });
  slats(s, [[[0.80, 0.50, -0.905], [0.955, 0.505, -0.895]]], CARBON, { chord: 0.05, lean: -0.3 });
}

/** The maker's mark: a dark round with a bolt across it. */
function badge(s, { p, n }) {
  const t = norm([0, n[2], -n[1]]), up = scale(t, t[1] < 0 ? -1 : 1), at = (u, v, h) => add(p, add([u, 0, 0], add(scale(up, v), scale(n, h)))), ring = Array.from({ length: 29 }, (_, i) => { const a = (i / 28) * Math.PI * 2; return { p: at(Math.cos(a) * 0.026, Math.sin(a) * 0.026, -0.001), n }; });
  solid(s, (b) => loft(b, [[0.026, 0], [0.026, 0.002], [0.001, 0.0025]].map(([r, h]) => Array.from({ length: 29 }, (_, i) => { const a = (i / 28) * Math.PI * 2; return at(Math.cos(a) * r, Math.sin(a) * r, h); })), GLOSS, { closed: true })); sweep(s, ring, bar(0.004, 0.0045, 0.3), STEEL, { closed: true });
  for (const [a, b] of [[[0.005, 0.018], [-0.007, 0.0]], [[-0.009, 0.0], [0.009, 0.0]], [[0.007, 0.0], [-0.005, -0.018]]]) sweep(s, [a, b].map(([u, v]) => ({ p: at(u, v, 0.002), n })), bar(0.0042, 0.002), STEEL, { caps: true });
}

const wingLine = (t) => ({ x: t * 0.625, y: 0.886 - 0.018 * t ** 2, z: 2.095 - 0.04 * t ** 2, chord: 0.250 - 0.10 * t ** 4, angle: 0.13 });
const tailLoop = flow([[0, 0.7490], [0.45, 0.7455], [0.80, 0.731], [0.872, 0.705], [0.892, 0.640], [0.884, 0.560], [0.800, 0.492], [0.640, 0.508], [0.44, 0.545]], { step: 0.025 });

function aero(body, h) {
  const nose = flow([[-2.405, -0.001], [-2.385, 0.24], [-2.305, 0.47], [-2.19, 0.66], [-2.08, 0.79], [-1.97, 0.885], [-1.83, 0.95], [-1.77, 0.965]], { step: 0.05 }).map(([z, x]) => [z, Math.max(0, x)]);
  sheet(body, [...nose, [-1.77, 0.6], [-1.95, 0.0], ...[...nose].reverse().slice(0, -1).map(([z, x]) => [z, -x])].filter((p, i, a) => i === 0 || Math.hypot(p[0] - a[i - 1][0], p[1] - a[i - 1][1]) > 1e-4), 0.088, 0.014, EDGE);
  bothSides(body, (s) => {
    sheet(s, [[-0.94, 0.70], [-0.94, 0.965], [-0.80, 0.992], [0.80, 1.002], [0.94, 0.995], [0.94, 0.70]], 0.086, 0.010, CARBON);
    sweep(s, [[-0.80, 0.992], [-0.4, 0.996], [0.2, 1.0], [0.72, 1.002]].map(([z, x]) => ({ p: [x - 0.012, 0.096, z], n: [0, 1, 0] })), bar(0.012, 0.0022), ACCENT, { caps: true });
    solid(s, (t) => diffuser(t, [0.15, 0.34, 0.53, 0.70], [1.60, 2.20], [0.115, 0.330], CARBON));
    lightBar(s, h.trace('rear', tailLoop), TAIL, { r: 0.0062, deep: -0.002 }); return s;
  });
  solid(body, (s) => wing(s, wingLine, PAINT, { steps: 26, shape: foil(8, 0.095, -0.04) }));
  bothSides(body, (s) => plate(s, rounded([[2.14, 0.79], [2.27, 0.79], [2.29, 0.895], [2.17, 0.890]], 0.015, { step: 0.02 }), 0.30, 0.010, CARBON));
  box(body, [0, 0.300, 2.165], [0.055, 0.018, 0.010], look(K.tail, [0.25, 0.008, 0.006], 0.2, 0));
}

/** The far distance level from the same lines. */
function farShell() {
  const s = new Soup(), h = hull(s, null, true);
  bothSides(s, (t) => {
    for (const [c, r, x0, x1] of [[FRONT, ARCH_F, 0.675, 0.965], [REAR, ARCH_R, 0.640, 0.985]]) wheelhouse(t, c, r, x0, x1, { seg: 8, skin: h });
    box(t, [0.98, 0.880, -0.60], [0.060, 0.026, 0.040], PAINT); box(t, [0.97, 0.100, 0], [0.04, 0.012, 0.88], CARBON);
    for (const [y, x] of [[0.7505, 0.45]]) box(t, [x, y, 2.335], [0.43, 0.007, 0.012], TAIL); sweep(t, h.trace('side', STRIP.filter((_, i) => i % 8 === 0)).map(({ p, n }) => ({ p: add(p, scale(n, 0.001)), n })), bar(0.010, 0.002), GLOW); sweep(t, h.trace('top', ARC.filter((_, i) => i % 7 === 0)).map(({ p, n }) => ({ p: add(p, scale(n, 0.001)), n })), bar(0.010, 0.002), GLOW);
    for (const x of [0.15, 0.34, 0.53]) box(t, [x, 0.20, 2.0], [0.005, 0.06, 0.18], CARBON); return t;
  });
  sheet(s, [[-2.395, 0], [-2.305, 0.47], [-2.08, 0.79], [-1.79, 0.96], [-1.79, -0.96], [-2.08, -0.79], [-2.305, -0.47]], 0.088, 0.014, EDGE);
  solid(s, (t) => wing(t, wingLine, PAINT, { steps: 8, shape: foil(3, 0.095, -0.04) })); return simplify(s, 5000, { error: 0.05 });
}

export const electric = {
  id: 'electric', lods: [76000, 17000, 4800], wheelTris: 100, tyre: 'letters', rim2: 220, curve: 0, defines: ['GLOWLINE', 'LINED'], aoRays: 64, colourBits: 8, credit: 'Modelled for this game',
  model(ctx) {
    const { shape: sh, soups } = ctx;
    for (const [end, R, w, bead, dish] of [['F', sh.radiusFront, sh.tyreFront, 0.268, 0.030], ['R', sh.radiusRear, sh.tyreRear, 0.274, 0.055]]) { soups[`rim${end}`] = forgedRim(bead, w * 0.95, { design: 'turbine', spokes: 11, dish, width: 0.044 }); ctx.farRim = { ...ctx.farRim, [end]: farRim(bead, w * 0.95, { dish }) }; soups[`tyre${end}`] = turnedTyre(R, w, bead, { round: 0.10, bulge: 0.05, seg: 72 }); }
  },
  extra(ctx) {
    const { body, glass, soups, wheel } = ctx; ctx.caliper = caliper(wheel.F.R, rimSpan(soups.rimF), [0.02, 0.34, 0.42]);
    const count = (n) => process.env.KIT_STATS && console.log(n, body.tris), h = hull(body, glass); count('skin');
    bothSides(body, (s) => { lamps(s, h); openings(s, h); solid(s, (t) => mirror(t, [0.880, 0.752, -0.640], [1.005, 0.872, -0.585], { L: PAINT, size: [0.080, 0.036, 0.080], blade: 0.026 })); return s; }); count('sides');
    aero(body, h); count('aero');
    wiper(body, h.trace('top', flow([[-1.085, 0.02], [-1.075, 0.20], [-1.005, 0.40]], { step: 0.07 })), [0.0, 0.800, -1.125]);
    badge(body, h.at('top', -2.235, 0));
    cabin(body, { x: 0.35, floor: 0.15, eye: [0.925, 0.13], half: spline([[-0.92, 0.66], [-0.4, 0.735], [0, 0.74], [0.55, 0.68]]), front: -0.92, back: 0.56, dash: [0.735, -0.46], belt: 0.700, recline: 0.46 }); count('cabin');
    lettering(body, 'DENKO', (u, v) => ({ p: [u, 0.640 + v, (h.at('rear', Math.abs(u), 0.640 + v)?.p[2] ?? 2.3) + 0.001], n: [0, -0.1, 0.99] }), 0.030, TAIL, { space: 1.1, slant: 0, split: true }); count('all');
    ctx.farBody = farShell(); count(`far ${ctx.farBody.tris}, shell`); electric.lods = [Math.ceil(body.tris) + 1, 14500, 4600]; void norm; void rod; void SEAL; void SATIN;
  },
};
