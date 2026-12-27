// Kurogane R: a wide-body coupe of 1999, one skin with riveted arches, modelled with tools/build-cars-body.mjs. Read tools/build-cars-hyper.mjs first.
import { bar, circle, cutter, field, flow, flush, gap, inset, lip, ramp, rounded, Skin, spline, sweep } from './build-cars-body.mjs';
import { caliper, rimSpan } from './build-cars-caliper.mjs';
import { cabin, DARK, diffuser, farRim, forgedRim, GLOSS, lettering, lightBar, mirror, projector, slats, solid, webbing, wheelhouse, wiper } from './build-cars-fittings.mjs';
import { ACCENT, BLACK, bothSides, CARBON, foil, HEAD, PAINT, plate, sheet, STEEL, TAIL, turnedTyre, wing } from './build-cars-kit.mjs';
import { add, KIND as K, look, scale, simplify, Soup } from './build-cars-mesh.mjs';
import { box, tube } from './build-cars-parts.mjs';
import { bigPipe, bigWing, bonnetPin, cooler, divePlane, rollCage, wideArch } from './build-cars-tuner-parts.mjs';
import { shellCage } from './build-cars-tuner-shape.mjs';

const EDGE = look(K.part, [0.010, 0.010, 0.011], 0.42, 0), LAMP = look(K.head, [0.25, 0.27, 0.30], 0.1, 0), PANE = look(K.part, [0.012, 0.013, 0.015], 0.04, 0), TINT = look(K.part, [0.02, 0.02, 0.02], 0.03, 0), MESH = look(K.part, [0.02, 0.02, 0.021], 0.5, 0.4), BOWL = look(K.part, [0.014, 0.014, 0.016], 0.25, 0.3), AMBER = look(K.part, [0.70, 0.22, 0.02], 0.12, 0), SEALED = look(K.part, [0.016, 0.016, 0.017], 0.5, 0);
/** Tubes of light under the sills (define UNDERGLOW in car-materials.ts), in the colour of the accent. */
const GLOW = look(K.signal, [1, 1, 1], 0.2, 0);
/** The upper edge of the side glass [z, y], front to back. The door follows it. */
const ROOFLINE = flow([[-0.560, 0.904], [-0.42, 0.999], [-0.24, 1.095], [-0.02, 1.170], [0.26, 1.200], [0.56, 1.184], [0.86, 1.095], [1.136, 0.952]], { step: 0.025 });
const FRONT = [-1.33, 0.33], REAR = [1.33, 0.335], HOLE = 0.402;

function hull(body, glass, far = false) {
  const h = Skin.of(shellCage(), far ? 2 : 3), region = (name, ...rest) => (far && /^(plate|exit|floor|bonnet|door|handle|flap|louvre|lid|bumper|cowl|strip|quarter|rubber)$/.test(name) ? h : h.region(name, ...rest));
  const arch = (p, n) => p[0] > 0.60 && (n[0] > 0.05 || n[1] < -0.3), front = (p) => p[2] < -1.6;
  region('arch', cutter('side', circle(FRONT, HOLE), { where: arch })); region('arch', cutter('side', circle(REAR, HOLE), { where: arch }));
  region('floor', field((p) => p[1] - 0.178, (p, n) => n[1] < -0.2 || p[1] < 0.24), { from: 'body' });
  region('under', cutter('top', [[-0.92, -0.2], [-0.92, 0.62], [0.86, 0.62], [0.86, -0.2]], { where: (p, n) => n[1] < -0.3 && p[1] < 0.3 }));
  // Glass and its dark borders.
  region('window', cutter('side', [...ROOFLINE, ...flow([[1.128, 0.944], [0.70, 0.914], [0.1, 0.893], [-0.545, 0.896]], { step: 0.03 })], { where: (p, n) => n[0] > 0.10 && p[0] > 0.55 && p[1] > 0.84 }));
  region('screen', cutter('top', flow([[-0.780, -0.3], [-0.780, 0], [-0.768, 0.25], [-0.735, 0.45], [-0.675, 0.585]]).concat(flow([[-0.60, 0.606], [-0.40, 0.592], [-0.20, 0.572], [-0.085, 0.555]]), flow([[-0.045, 0.52], [-0.030, 0.30], [-0.025, 0], [-0.025, -0.3]])), { where: (p, n) => n[1] > 0.1 && p[2] < 0.1 }), { from: 'body' });
  region('strip', cutter('top', flow([[-0.175, -0.3], [-0.175, 0], [-0.185, 0.30], [-0.205, 0.7]]).concat([[0.1, 0.7], [0.1, -0.3]]), { where: (p, n) => n[1] > 0.1 }), { from: 'screen' });
  region('back', cutter('top', rounded([[0.800, -0.4], [0.800, 0.515, 0.07], [1.430, 0.520, 0.10], [1.490, 0.30, 0.6], [1.505, -0.4]], 0.05), { where: (p, n) => p[2] > 0.7 && n[1] > 0.1 }), { from: 'body' });
  region('rubber', cutter('top', rounded([[0.835, -0.4], [0.835, 0.478, 0.05], [1.400, 0.482, 0.08], [1.452, 0.28, 0.6], [1.465, -0.4]], 0.05), { where: (p, n) => p[2] > 0.7 && n[1] > 0.1 }), { from: 'back' });
  region('quarter', cutter('side', rounded([[0.505, 1.3], [0.560, 0.8], [0.600, 0.8], [0.545, 1.3]], 0.001), { where: (p) => p[0] > 0.55 }), { from: 'window' });
  region('cowl', cutter('top', flow([[-0.905, -0.4], [-0.905, 0], [-0.890, 0.28], [-0.840, 0.52], [-0.735, 0.655]]).concat([[-0.6, 0.655], [-0.6, -0.4]]), { where: (p, n) => p[2] < -0.55 && n[1] > 0.1 && p[0] < 0.66 }), { from: 'body' });
  // Face: slim lamps under clear covers, one great mouth with the cooler in it, ducts for the brakes.
  region('lamp', cutter('front', rounded([[0.420, 0.556, 0.015], [0.62, 0.572, 0.3], [0.858, 0.600, 0.03], [0.880, 0.520, 0.03], [0.80, 0.484, 0.08], [0.455, 0.492, 0.03]]), { where: (p, n) => front(p) && p[2] < -1.80 && n[2] < 0.05 }));
  region('nostril', cutter('front', rounded([[-0.4, 0.548], [0.335, 0.552, 0.012], [0.360, 0.512, 0.012], [-0.4, 0.508]]), { where: (p, n) => front(p) && n[2] < -0.05 }));
  region('mouth', cutter('front', rounded([[-0.6, 0.440], [0.485, 0.436, 0.045], [0.555, 0.215, 0.04], [-0.6, 0.208]]), { where: (p, n) => front(p) && n[2] < -0.05 }));
  region('duct', cutter('front', rounded([[0.615, 0.415, 0.03], [0.800, 0.408, 0.03], [0.832, 0.255, 0.04], [0.665, 0.232, 0.03]]), { where: (p, n) => front(p) && n[2] < -0.02 }));
  region('bumper', cutter('side', flow([[-2.6, 0.474], [-1.98, 0.474], [-1.80, 0.480], [-1.60, 0.500]]).concat([[-1.60, -0.2], [-2.6, -0.2]]), { where: (p) => p[2] < -1.55 && p[1] < 0.6 }), { from: 'body' });
  // Bonnet in carbon: a wide vent, louvres beside it.
  region('bonnet', cutter('top', flow([[-2.150, -0.4], [-2.150, 0], [-2.132, 0.25], [-2.085, 0.45], [-1.98, 0.600], [-1.80, 0.655], [-1.40, 0.690], [-1.00, 0.712], [-0.84, 0.700], [-0.72, 0.66]], { step: 0.012 }).concat([[-0.72, -0.4]]), { where: (p, n) => p[2] < -0.7 && n[1] > 0.1 }), { from: 'body' });
  region('vent', cutter('top', rounded([[-1.690, -0.4], [-1.690, 0.215, 0.04], [-1.440, 0.300, 0.04], [-1.440, -0.4]], 0.03), { where: (p, n) => n[1] > 0.3 }), { from: 'bonnet' });
  for (let k = 0; k < 4; k++) { const z = -1.36 + k * 0.075; region('louvre', cutter('top', rounded([[z, 0.440 + k * 0.006], [z, 0.610 + k * 0.006], [z + 0.034, 0.610 + k * 0.006], [z + 0.034, 0.440 + k * 0.006]], 0.012), { where: (p, n) => n[1] > 0.3 }), { from: 'bonnet' }); }
  // Flank: door, handle, filler, the slot behind the front wheel.
  region('door', cutter('side', rounded([[-0.715, 0.84, 0.03], [-0.735, 0.55, 0.3], [-0.690, 0.262, 0.05], [0.560, 0.262, 0.08], [0.640, 0.55, 0.3], [0.600, 0.90, 0.12], [0.570, 1.214, 0.04], ...ROOFLINE.filter(([z]) => z < 0.50 && z > -0.50).reverse().map(([z, y]) => [z - 0.016 * ramp(0.2, -0.2, z), y + 0.030, 0.001]), [-0.640, 0.885, 0.04]], 0.05), { where: (p, n) => p[0] > 0.58 && p[1] > 0.2 && n[0] > 0.05 }), { from: 'body' });
  region('handle', cutter('side', rounded([[0.360, 0.748], [0.530, 0.756], [0.532, 0.712], [0.362, 0.704]], 0.016), { where: (p) => p[0] > 0.7 }), { from: 'door' });
  region('flap', cutter('side', circle([1.60, 0.765], 0.062, 48), { where: (p) => p[0] > 0.7 }), { from: 'body' });
  // Tail: smoked panel from corner to corner, boot lid, a cut-away bumper over the diffuser.
  const back = (p) => p[2] > 2.0 && p[1] < 0.885;
  region('panel', cutter('front', rounded([[-0.4, 0.858], [0.60, 0.858, 0.4], [0.848, 0.846, 0.030], [0.872, 0.725, 0.045], [0.78, 0.695, 0.10], [0.42, 0.690, 0.08], [0.34, 0.735, 0.05], [-0.4, 0.735]]), { where: back }), { from: 'body' });
  region('taillens', cutter('front', rounded([[0.405, 0.838, 0.02], [0.60, 0.838, 0.3], [0.828, 0.828, 0.022], [0.848, 0.738, 0.035], [0.77, 0.715, 0.10], [0.445, 0.712, 0.02]]), { where: back }), { from: 'panel' });
  region('lid', cutter('top', rounded([[1.545, -0.4], [1.545, 0.30, 0.3], [1.505, 0.655, 0.05], [2.6, 0.690], [2.6, -0.4]], 0.05), { where: (p, n) => p[2] > 1.4 && p[1] > 0.79 }), { from: 'body' });
  region('tailcut', cutter('front', rounded([[-0.4, 0.395], [0.60, 0.395, 0.06], [0.690, 0.10], [-0.4, 0.10]]), { where: (p) => p[2] > 1.75 && p[1] < 0.45 }), { from: ['body', 'floor'] });
  region('exit', cutter('front', rounded([[0.700, 0.585, 0.02], [0.838, 0.600, 0.02], [0.846, 0.440, 0.03], [0.775, 0.395, 0.03]]), { where: (p) => p[2] > 1.9 && p[1] < 0.62 }), { from: 'body' });
  region('plate', cutter('front', rounded([[-0.4, 0.590], [0.250, 0.590, 0.025], [0.280, 0.462, 0.025], [-0.4, 0.462]]), { where: (p) => p[2] > 1.9 && p[1] < 0.62 }), { from: 'body' });
  region('bumperR', cutter('side', flow([[1.5, 0.640], [1.90, 0.640], [2.6, 0.640]]).concat([[2.6, -0.2], [1.5, -0.2]]), { where: (p) => p[2] > 1.6 && p[1] < 0.7 }), { from: 'body' });
  if (far) { h.settle({ error: 0.006, turn: 0.16, seam: 0.006, longest: 0.3, bend: 0.8, rough: ['arch', 'under', 'tailcut'] }).emit({ body }, { looks: { body: PAINT, arch: null, window: PANE, screen: PANE, strip: ACCENT, back: PANE, lamp: LAMP, nostril: BLACK, mouth: BLACK, duct: BLACK, vent: BLACK, bonnet: CARBON, panel: GLOSS, taillens: look(K.tail, [0.20, 0.006, 0.004], 0.1, 0), tailcut: BLACK }, seams: [['*', '*', flush, flush]] }); return h; }
  h.settle({ error: 0.0004, turn: 0.017, seam: 0.0008, longest: 0.09, rough: ['floor', 'arch', 'under', 'tailcut'] });
  const cut = (n) => new RegExp(`^(${n})$`), hole = (dir, len, inner, r = 0.006) => [flush, lip({ r, len, dir, inner })];
  h.emit({ body, glass }, {
    looks: { body: PAINT, arch: null, under: null, floor: EDGE, window: { look: TINT, to: 'glass' }, quarter: GLOSS, screen: { look: TINT, to: 'glass' }, strip: ACCENT, back: SEALED, rubber: { look: TINT, to: 'glass' }, cowl: SEALED, lamp: { look: TINT, to: 'glass' }, nostril: null, mouth: null, duct: null, bonnet: CARBON, vent: null, louvre: null, handle: BOWL, panel: GLOSS, taillens: { look: TINT, to: 'glass' }, tailcut: null, exit: null, plate: null },
    seams: [
      ['arch', '*', flush, lip({ r: 0.003, len: 0.03, dir: [-1, 0, 0], inner: DARK })], ['under', '*', flush, flush], ['mouth', '*', ...hole([0, 0, 1], 0.12, DARK, 0.010)], ['duct', '*', ...hole([0, 0, 1], 0.09, DARK, 0.007)], ['nostril', '*', ...hole([0, 0, 1], 0.05, DARK, 0.004)],
      ['vent', '*', ...hole([0, -1, 0], 0.06, BLACK, 0.004)], ['louvre', '*', ...hole([0, -1, 0.3], 0.03, BLACK, 0.003)], ['tailcut', '*', ...hole([0, 0, -1], 0.10, BLACK, 0.008)],
      ['exit', '*', ...hole([0, 0, -1], 0.05, BLACK, 0.006)], ['plate', '*', ...hole([0, 0, -1], 0.024, BLACK, 0.004)],
      ['lamp', '*', inset({ drop: 0.001, w: 0.003 }), lip({ r: 0.003, len: 0.070, dir: [-0.05, -0.05, 1], inner: BOWL })], ['taillens', '*', inset({ drop: 0.001, w: 0.003 }), lip({ r: 0.003, len: 0.050, dir: [0, 0, -1], inner: BOWL })],
      ['quarter', '*', flush, flush], ['strip', 'screen', flush, flush], ['rubber', 'back', flush, flush], ['floor', '*', flush, flush], [cut('window|screen|strip|back'), '*', inset({ drop: 0.003, w: 0.003 }), gap({ w: 0.003, r: 0.0016, depth: 0.012 })], ['handle', '*', inset({ drop: 0.012, w: 0.001, depth: 0.012 }), gap({ w: 0.001, r: 0.002, depth: 0.014 })], ['panel', '*', gap({ w: 0.003, r: 0.002, depth: 0.010 })], ['*', '*', gap({ w: 0.0048 })],
    ],
  });
  return h;
}

/** Two round projectors a side in a dark bowl, an indicator in the corner, a thin line of light below. */
function lamps(s, h) {
  s.append(h.copy('lamp', (p) => add(p, [-0.004, -0.004, 0.066]), BOWL));
  for (const [x, y, r] of [[0.540, 0.528, 0.0260], [0.665, 0.533, 0.0260]]) { const q = h.at('front', x, y, 'lamp'); if (!q) continue; const c = add(q.p, [0, 0, 0.034]); projector(s, c, r, { tilt: 0, bezel: STEEL }); tube(s, [add(c, [0, 0, 0.002]), add(c, [0, 0, 0.034])], r * 1.40, BOWL, { seg: 24 }); }
  const q = h.at('front', 0.790, 0.548, 'lamp'); if (q) projector(s, add(q.p, [0, 0, 0.040]), 0.020, { tilt: 0, lens: AMBER, bezel: STEEL });
  lightBar(s, h.trace('front', flow([[0.475, 0.500], [0.62, 0.4985], [0.79, 0.4985], [0.862, 0.527]], { step: 0.02 }), 'lamp'), HEAD, { r: 0.0042, deep: 0.013, channel: BLACK });
}

/** Tail lamps: a wide frame of light a side, open towards the middle, round two short bars, behind smoked glass. */
function tails(s, h) {
  s.append(h.copy('taillens', (p) => add(p, [0, 0, -0.045]), BOWL)); const on = (line, drop) => h.trace('rear', line, 'taillens').map(({ p, n }) => ({ p: add(p, [0, 0, -drop]), n }));
  const frame = on(flow([[0.500, 0.818], [0.60, 0.8195], [0.72, 0.8165], [0.797, 0.811], [0.816, 0.797], [0.826, 0.757], [0.812, 0.742], [0.76, 0.7345], [0.64, 0.7325], [0.500, 0.7315]], { step: 0.018 }), 0.012); if (frame.length > 8) sweep(s, frame, bar(0.0090, 0.006, 0.35), TAIL, { caps: true });
  for (const [x0, x1] of [[0.500, 0.782]]) for (const y of [0.7885, 0.7620]) { const run = on([0, 0.33, 0.66, 1].map((t) => [x0 + (x1 - x0) * t + (0.775 - y) * 0.2, y]), 0.020); if (run.length > 2) sweep(s, run, bar(0.0095, 0.005), look(K.tail, [0.16, 0.005, 0.004], 0.2, 0), { caps: true }); }
}

function openings(s, h) {
  const by = (d) => (p) => add(p, d);
  s.append(h.copy('nostril', by([0, 0, 0.045]), DARK)).append(h.copy('duct', by([0, 0, 0.088]), DARK)).append(h.copy('mouth', by([0, 0, 0.21]), DARK)).append(h.copy('vent', by([0, -0.058, 0]), DARK)).append(h.copy('louvre', by([0, -0.028, 0.008]), BLACK)).append(h.copy('tailcut', by([0, 0, -0.098]), DARK)).append(h.copy('exit', by([0, 0, -0.048]), DARK)).append(h.copy('plate', by([0, 0, -0.022]), CARBON));
  webbing(s, h, 'front', 'duct', [0.60, 0.85, 0.22, 0.42], MESH, { shift: [0, 0, 0.045], pitch: 0.034 }); webbing(s, h, 'rear', 'exit', [0.69, 0.86, 0.38, 0.61], MESH, { shift: [0, 0, -0.022], pitch: 0.032 }); webbing(s, h, 'front', 'nostril', [0, 0.37, 0.50, 0.56], MESH, { shift: [0, 0, 0.022], pitch: 0.026 });
  slats(s, [-1.640, -1.580, -1.520, -1.465].map((z) => { const y = (h.at('top', z, 0.1)?.p[1] ?? 0.75) - 0.012; return [[0, y, z], [0.225 + (z + 1.69) * 0.3, y - 0.004, z]]; }), CARBON, { chord: 0.062, thick: 0.005, lean: 0.55 });
  wheelhouse(s, FRONT, HOLE + 0.004, 0.655, 0.895, { skin: h }); wheelhouse(s, REAR, HOLE + 0.004, 0.640, 0.900, { skin: h });
}

function aero(body, h) {
  // Splitter on two struts, skirts, tubes of light, diffuser.
  const nose = flow([[-2.420, -0.001], [-2.400, 0.24], [-2.345, 0.46], [-2.255, 0.65], [-2.14, 0.80], [-1.98, 0.905], [-1.80, 0.955], [-1.755, 0.965]], { step: 0.05 }).map(([z, x]) => [z, Math.max(0, x)]);
  sheet(body, [...nose, [-1.755, 0.6], [-1.95, 0.0], ...[...nose].reverse().slice(0, -1).map(([z, x]) => [z, -x])].filter((p, i, a) => i === 0 || Math.hypot(p[0] - a[i - 1][0], p[1] - a[i - 1][1]) > 1e-4), 0.112, 0.014, CARBON);
  bothSides(body, (s) => {
    tube(s, [[0.34, 0.124, -2.355], [0.34, 0.262, -2.300]], 0.0055, STEEL, { seg: 8 }); plate(s, rounded([[-2.03, 0.122], [-1.77, 0.122], [-1.77, 0.215], [-1.90, 0.205]], 0.015, { step: 0.02 }), 0.948, 0.006, CARBON, { bow: ([z]) => -(z < -1.77 ? (z + 1.77) ** 2 * 1.0 : 0) });
    sheet(s, [[-0.925, 0.70], [-0.925, 0.955], [-0.80, 0.960], [0.80, 0.965], [0.925, 0.955], [0.925, 0.70]], 0.120, 0.012, CARBON); plate(s, rounded([[-0.90, 0.130], [0.90, 0.130], [0.90, 0.215], [-0.90, 0.195]], 0.01, { step: 0.03 }), 0.888, 0.008, CARBON); plate(s, rounded([[0.60, 0.124], [0.90, 0.124], [0.90, 0.270], [0.80, 0.262]], 0.02, { step: 0.02 }), 0.958, 0.006, CARBON);
    sweep(s, [-0.86, -0.4, 0.1, 0.6, 0.86].map((z) => ({ p: [0.905, 0.119, z], n: [0, -1, 0] })), bar(0.016, 0.012, 0.4), GLOW, { caps: true });
    divePlane(s, h, -2.055, -1.800, 0.300, 0.075, 0.095); divePlane(s, h, -2.030, -1.800, 0.425, 0.060, 0.080);
    solid(s, (t) => diffuser(t, [0.13, 0.30, 0.60], [1.62, 2.20], [0.150, 0.375], CARBON)); return s;
  });
  sheet(body, [[1.60, -0.68], [2.13, -0.68], [2.13, 0.68], [1.60, 0.68]], (z) => 0.160 + 0.155 * ((z - 1.6) / 0.53) ** 1.3, 0.008, CARBON);
  sweep(body, [-0.42, -0.2, 0, 0.2, 0.42].map((x) => ({ p: [x, 0.111, -2.06], n: [0, -1, 0] })), bar(0.014, 0.010, 0.4), GLOW, { caps: true });
  bigWing(body, (x, z) => h.at('top', z, x)?.p[1]); bigPipe(body, [0.45, 0.300, 2.300]);
  // A strap to tow it with.
  sweep(body, flow([[-2.215, 0.232], [-2.305, 0.226], [-2.335, 0.200], [-2.318, 0.165], [-2.29, 0.160]], { step: 0.015 }).map(([z, y], i, a) => { const b = a[Math.min(a.length - 1, i + 1)], c = a[Math.max(0, i - 1)], d = [b[0] - c[0], b[1] - c[1]], l = Math.hypot(...d) || 1; return { p: [-0.40, y, z], n: [0, -d[0] / l, d[1] / l] }; }), bar(0.030, 0.004), look(K.part, [0.62, 0.018, 0.012], 0.8, 0), { caps: true });
}

/** The far distance level from the same lines. */
function farShell() {
  const s = new Soup(), h = hull(s, null, true);
  bothSides(s, (t) => {
    for (const [c, x0] of [[FRONT, 0.655], [REAR, 0.640]]) { wheelhouse(t, c, HOLE, x0, 0.90, { seg: 8, skin: h }); wideArch(t, h, c, { ...ARCH, out: c === FRONT ? 0.998 : 1.008, n: 12, fix: 0, reach: ARCH.reach }); }
    box(t, [0.965, 0.955, -0.44], [0.065, 0.038, 0.045], CARBON); box(t, [0.90, 0.150, 0], [0.05, 0.030, 0.88], CARBON); box(t, [0.46, 1.08, 2.08], [0.005, 0.15, 0.05], STEEL); box(t, [0.818, 1.270, 2.17], [0.004, 0.08, 0.17], CARBON); return t;
  });
  sheet(s, [[-2.41, 0], [-2.345, 0.46], [-2.14, 0.80], [-1.77, 0.96], [-1.77, -0.96], [-2.14, -0.80], [-2.345, -0.46]], 0.112, 0.014, CARBON);
  solid(s, (t) => wing(t, (u) => ({ x: u * 0.815, y: 1.262, z: 2.03, chord: 0.30, angle: 0.16 }), CARBON, { steps: 6, shape: foil(3, 0.12, -0.06) })); box(s, [0.45, 0.30, 2.24], [0.05, 0.05, 0.05], STEEL); return simplify(s, 5000, { error: 0.05 });
}
const ARCH = { open: 0.362, reach: 0.448 };

export const tuner = {
  id: 'tuner', lods: [76000, 17000, 4800], wheelTris: 100, tyre: 'letters', rim2: 220, curve: 0, defines: ['GLOWLINE', 'UNDERGLOW', 'LINED'], aoRays: 64, colourBits: 8, credit: 'Modelled for this game',
  model(ctx) {
    const { shape: sh, soups } = ctx, BRONZE = look(K.part, [0.27, 0.155, 0.065], 0.34, 0.9);
    for (const [end, R, w, bead, dish] of [['F', sh.radiusFront, sh.tyreFront, 0.246, 0.060], ['R', sh.radiusRear, sh.tyreRear, 0.250, 0.085]]) { soups[`rim${end}`] = forgedRim(bead, w * 0.95, { design: 'star', spokes: 6, dish, width: 0.052, deep: 0.046, face: BRONZE, edge: look(K.part, [0.40, 0.25, 0.12], 0.26, 1), hub: 0.066, bolts: 5 }); ctx.farRim = { ...ctx.farRim, [end]: farRim(bead, w * 0.95, { dish, spokes: 6, face: BRONZE, width: 0.07 }) }; soups[`tyre${end}`] = turnedTyre(R, w, bead, { round: 0.10, bulge: 0.05, seg: 72 }); }
  },
  extra(ctx) {
    const { body, glass, soups, wheel } = ctx; ctx.caliper = caliper(wheel.F.R, rimSpan(soups.rimF), [0.60, 0.02, 0.015]);
    const count = (n, s) => process.env.KIT_STATS && console.log(n, body.tris, s ? s.tris : ''), h = hull(body, glass), under = (z, x) => h.at('top', z, x)?.p[1]; count('skin');
    bothSides(body, (s) => {
      lamps(s, h); count(' lamps', s); tails(s, h); count(' tails', s); openings(s, h); count(' openings', s); solid(s, (t) => mirror(t, [0.812, 0.862, -0.520], [0.975, 0.965, -0.430], { L: CARBON, size: [0.088, 0.048, 0.080], blade: 0.030 }));
      wideArch(s, h, FRONT, { ...ARCH, out: 0.998 }); wideArch(s, h, REAR, { ...ARCH, out: 1.008, a1: 190 });
      sweep(s, h.trace('side', [[0.385, 0.738], [0.44, 0.7405], [0.508, 0.742]]).map(({ p, n }) => ({ p: add(p, scale(n, -0.004)), n })), bar(0.018, 0.009, 0.4), PAINT, { caps: true });
      for (const [z, x] of [[-2.030, 0.420]]) { const q = h.at('top', z, x); if (q) bonnetPin(s, q); } return s;
    }); count('sides');
    cooler(body, { z: -2.115, y: 0.318, half: 0.475, tall: 0.112 }); aero(body, h); count('aero');
    for (const a of [-0.36, 0.14]) wiper(body, [0, 0.13, 0.26, 0.40].map((d) => h.at('top', -0.770 + (a > 0 ? 0.01 : 0) + d * 0.08 + Math.abs(a + d) ** 2 * 0.16, Math.abs(a + d - 0.02))).map((q, i) => q && { p: [a + [0, 0.13, 0.26, 0.40][i] - 0.02, q.p[1], q.p[2]], n: [0, q.n[1], q.n[2]] }).filter(Boolean), [a + 0.02, 0.868, -0.850]);
    const L = look(K.accent, [1, 1, 1], 0.35, 0.2); rollCage(body, under, L); count('cage');
    cabin(body, { x: 0.35, floor: 0.20, eye: [1.045, 0.235], half: spline([[-0.76, 0.70], [-0.3, 0.755], [0.2, 0.755], [0.80, 0.70]]), front: -0.76, back: 0.74, dash: [0.865, -0.38], belt: 0.830, recline: 0.34 }); count('cabin');
    sheet(body, [[0.70, -0.68], [1.52, -0.66], [1.52, 0.66], [0.70, 0.68]], 0.862, 0.010, DARK);
    const deep = look(K.accent, [1, 1, 1], 0.4, 0); for (const sg of [-1, 1]) lettering(body, 'KUROGANE', (u, v) => { const z = 0.03 - sg * u, q = h.at('side', z, 0.352 + v) ?? { p: [0.88, 0.352 + v, z], n: [1, 0, 0] }; return { p: [sg * (q.p[0] + 0.0004), q.p[1], z], n: [sg * q.n[0], q.n[1], q.n[2]] }; }, 0.078, deep, { space: 0.30, split: true, high: 0.0012, weight: 0.17 });
    lettering(body, 'KUROGANE R', (u, v) => ({ p: [u, 0.796 + v, (h.at('rear', Math.abs(u), 0.796 + v)?.p[2] ?? 2.24) + 0.0005], n: [0, 0, 1] }), 0.026, STEEL, { space: 0.55, split: true, slant: 0.1 }); count('all');
    ctx.farBody = farShell(); count(`far ${ctx.farBody.tris}, shell`); tuner.lods = [Math.ceil(body.tris) + 1, 14500, 4700];
  },
};
