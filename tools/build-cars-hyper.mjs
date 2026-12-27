// Raiden X: a low teardrop hypercar with a glass-covered V12, modelled with tools/build-cars-body.mjs.
import { archFlare, bar, between, circle, cutter, feature, field, flow, flush, gap, inset, lip, press, ramp, rod, rounded, SEAL, Skin, spline, sweep } from './build-cars-body.mjs';
import { caliper, rimSpan } from './build-cars-caliper.mjs';
import { cabin, DARK, diffuser, farRim, forgedRim, GLOSS, SATIN, lettering, lightBar, meeting, mirror, slats, vEngine, webbing, wheelhouse, wiper } from './build-cars-fittings.mjs';
import { ACCENT, BLACK, bothSides, CARBON, CHROME, foil, HEAD, loft, PAINT, pipe, plate, sheet, STEEL, TAIL, turnedTyre, wing } from './build-cars-kit.mjs';
import { canopyCage, hullCage } from './build-cars-hyper-shape.mjs';
import { add, KIND as K, look, norm, scale, simplify, Soup } from './build-cars-mesh.mjs';
import { box, tube } from './build-cars-parts.mjs';

const EDGE = look(K.part, [0.010, 0.010, 0.011], 0.42, 0), LAMP = look(K.head, [0.25, 0.27, 0.30], 0.1, 0), PANE = look(K.part, [0.012, 0.013, 0.015], 0.04, 0), TINT = look(K.part, [0.02, 0.02, 0.02], 0.03, 0), MESH = look(K.part, [0.02, 0.02, 0.021], 0.5, 0.4), TITAN = look(K.part, [0.42, 0.36, 0.33], 0.28, 1), BOWL = look(K.part, [0.012, 0.012, 0.014], 0.25, 0.3);
const FRONT = [-1.36, 0.345], REAR = [1.36, 0.36], ARCH_F = 0.382, ARCH_R = 0.398;

/** The outer shell with its openings, and what sits in them. */
function hull(body, glass, far = false) {
  const h = Skin.of(hullCage(), far ? 2 : 3), region = (name, ...rest) => (far && /^(louvre|under|floor|bonnet|door|handle|flap|intake)$/.test(name) ? h : h.region(name, ...rest)), arch = (p, n) => p[0] > 0.62 && (n[0] > 0.05 || n[1] < -0.3), low = (p) => p[0] > 0.5, front = (p) => p[2] < -1.0, back = (p, n) => p[2] > 1.8 && n[2] > 0.25;
  // Form: flared arches, a shoulder line from lamp to tail, a scoop that eats into the flank behind the door.
  const shoulder = cutter('side', flow([[-1.98, 0.43], [-1.7, 0.625], [-1.36, 0.742], [-0.8, 0.704], [0, 0.688], [0.7, 0.742], [1.36, 0.840], [2.2, 0.782]]), { closed: false, where: (p) => p[0] > 0.7 });
  const leaf = flow([[-0.42, 0.560], [0.2, 0.632], [0.78, 0.690], [0.955, 0.660], [0.965, 0.560], [0.90, 0.440], [0.70, 0.352], [0.2, 0.372], [-0.42, 0.560]].slice(0, -1), { closed: true }), scoop = cutter('side', leaf, { where: (p) => p[0] > 0.7 });
  // Two creases run from the duct to the nose and set the bonnet's middle apart.
  const spine = cutter('top', flow([[-2.5, 0.235], [-2.2, 0.250], [-1.8, 0.315], [-1.36, 0.400], [-0.9, 0.480]]), { closed: false, where: (p, n) => p[2] < -0.6 && n[1] > 0.2 });
  if (!far) h.refine(0.014, (p, n, l) => p[2] < -0.7 && n[1] > 0.2 && Math.abs(spine.d(p)) < 0.015 + l * 0.3);
  h.deform(feature(spine, { height: 0.010, up: 0.13, down: 0.10, r: 0.005, fade: (p) => ramp(-2.36, -2.10, p[2]) * (1 - ramp(-1.3, -0.85, p[2])) }), (p, n) => p[2] < -0.6 && n[1] > 0.1);
  if (!far) h.refine(0.014, (p, n, l) => p[0] > 0.7 && (Math.abs(shoulder.d(p)) < 0.02 + l * 0.3 || Math.abs(scoop.d(p)) < 0.03));
  h.deform(archFlare(FRONT, ARCH_F, 0.016, 0.17), low).deform(archFlare(REAR, ARCH_R, 0.014, 0.2), low);
  h.deform(feature(shoulder, { height: 0.017, up: 0.11, down: 0.075, r: 0.005, fade: (p) => ramp(-1.75, -1.2, p[2]) * (1 - 0.3 * ramp(1.6, 2.1, p[2])) }), low);
  h.deform(press(scoop, (p) => 0.125 * ramp(-0.35, 0.95, p[2]), { soft: 0.075, dir: [-1, 0, 0.10] }), low);
  // Holes. The deck under the glass goes, so cabin and engine have room below it.
  region('deck', cutter('top', flow([[-0.80, 0], [-0.79, 0.42], [-0.72, 0.58], [-0.3, 0.682], [0, 0.680], [0.5, 0.600], [0.95, 0.460], [1.4, 0.320], [1.66, 0.18], [1.66, 0]]).concat([[1.66, -0.2], [-0.80, -0.2]]), { where: (p, n) => n[1] > 0.3 }));
  region('arch', cutter('side', circle(FRONT, ARCH_F), { where: arch })); region('arch', cutter('side', circle(REAR, ARCH_R), { where: arch }));
  region('under', cutter('top', flow([[-0.98, 0], [-0.93, 0.36], [-0.72, 0.60], [-0.4, 0.70], [0, 0.71], [0.4, 0.68], [0.9, 0.575], [1.4, 0.43], [1.66, 0.36], [1.66, 0]], { closed: false }).concat([[1.66, -0.2], [-0.98, -0.2]]), { where: (p, n) => n[1] < -0.3 && p[1] < 0.3 }));
  region('scoophole', cutter('side', rounded([[0.80, 0.640], [0.925, 0.655], [0.935, 0.56], [0.875, 0.44], [0.76, 0.40]], 0.03), { where: (p) => p[0] > 0.7 }));
  // Lamps, face, vents.
  const lamp = flow([[-2.115, 0.500], [-2.03, 0.665], [-1.90, 0.800], [-1.74, 0.876], [-1.60, 0.905], [-1.665, 0.850], [-1.80, 0.755], [-1.93, 0.640]], { closed: true });
  region('lamp', cutter('top', lamp, { where: (p, n) => front(p) && n[1] > 0.02 && p[1] > 0.38 }));
  region('intake', cutter('front', rounded([[0.40, 0.300, 0.02], [0.66, 0.318, 0.03], [0.835, 0.300, 0.03], [0.840, 0.190, 0.03], [0.70, 0.160, 0.03], [0.47, 0.160, 0.02]]), { where: (p, n) => front(p) && n[2] < -0.1 }));
  region('mouth', cutter('front', rounded([[-0.4, 0.262], [0.29, 0.262, 0.03], [0.355, 0.160, 0.02], [-0.4, 0.160]]), { where: (p, n) => front(p) && n[2] < -0.1 }));
  region('mask', cutter('front', flow([[-0.3, 0.292], [0.0, 0.290], [0.34, 0.300], [0.62, 0.338], [0.80, 0.372], [0.905, 0.420]], { step: 0.01 }).concat([[1.2, 0.42], [1.2, 0.0], [-0.3, 0.0]]), { where: (p) => p[2] < -1.45 && p[1] < 0.5 }), { from: 'body' });
  region('duct', cutter('top', rounded([[-1.625, -0.3], [-1.625, 0.17, 0.10], [-1.520, 0.335, 0.05], [-1.335, 0.300, 0.04], [-1.375, 0.12, 0.2], [-1.385, -0.3]], 0.05)));
  for (const k of [0, 1, 2, 3]) { const z = -1.40 + k * 0.062; region('louvre', cutter('top', rounded([[z, 0.735 + k * 0.004], [z + 0.012, 0.875 + k * 0.002], [z + 0.040, 0.872], [z + 0.028, 0.738]], 0.010))); }
  region('gill', cutter('side', rounded([[-0.955, 0.600, 0.03], [-0.80, 0.625, 0.02], [-0.735, 0.34, 0.03], [-0.80, 0.250, 0.03], [-0.93, 0.250, 0.02]]), { where: (p) => p[0] > 0.75 }));
  // The tail: one opening across the car over a carbon valance.
  region('channel', cutter('top', between(flow([[0.62, 0.600], [0.95, 0.640], [1.36, 0.655], [2.040, 0.660]]).concat([[2.045, 0.60], [2.060, 0.45], [2.080, 0.30], [2.085, 0]]), [[0.62, -0.2], [2.085, -0.2]]), { where: (p, n) => p[2] > 0.4 && n[1] > 0 && p[1] > 0.42 && p[0] < 0.8 }), { from: 'body' });
  region('tailhole', cutter('front', rounded([[0.33, 0.720], [0.50, 0.720, 0.05], [0.66, 0.772, 0.05], [0.865, 0.752, 0.035], [0.880, 0.560, 0.05], [0.79, 0.440, 0.05], [0.42, 0.440, 0.05]]), { where: (p, n) => p[2] > 1.8 && (n[2] > 0.05 || p[2] > 2.03) }), { from: 'body' });
  region('valance', cutter('front', flow([[-1, 0.60], [0.40, 0.60], [0.47, 0.450], [0.62, 0.405], [1.2, 0.405]], { step: 0.01 }).concat([[1.2, 0], [-1, 0]]), { where: (p) => p[2] > 1.77 && p[1] < 0.7 }), { from: 'body' });
  region('sill', cutter('side', flow([[-0.80, 0.262], [-0.3, 0.232], [0.4, 0.226], [0.85, 0.262]]).concat([[0.95, -0.2], [-0.95, -0.2]]), { where: (p) => p[0] > 0.6 }), { from: 'body' });
  region('floor', field((p) => p[1] - 0.135, (p, n) => n[1] < -0.2 || p[1] < 0.2), { from: ['body', 'valance'] });
  // Panels.
  region('bonnet', cutter('top', flow([[-2.045, -0.4], [-2.045, 0], [-2.02, 0.22], [-1.93, 0.42], [-1.72, 0.545], [-1.36, 0.60], [-1.08, 0.622], [-0.84, 0.590], [-0.66, 0.50]], { step: 0.01 }).concat([[-0.66, -0.4]]), { where: (p, n) => p[2] < -0.5 && n[1] > 0.1 }), { from: 'body' });
  region('door', cutter('side', rounded([[-0.60, 1.2], [-0.655, 0.74, 0.10], [-0.625, 0.42, 0.22], [-0.52, 0.292, 0.10], [0.36, 0.280, 0.10], [0.505, 0.44, 0.22], [0.42, 0.70, 0.3], [0.52, 1.2]]), { where: (p) => p[0] > 0.58 && p[1] > 0.2 && p[2] > -1 && p[2] < 0.75 }), { from: 'body' });
  region('handle', cutter('side', rounded([[0.20, 0.652], [0.355, 0.668], [0.360, 0.690], [0.205, 0.675]], 0.009), { where: (p) => p[0] > 0.8 }), { from: 'door' });
  region('flap', cutter('top', circle([1.02, 0.868], 0.058), { where: (p, n) => p[0] > 0.7 && n[1] > 0.25 }), { from: 'body' });
  if (far) { h.settle({ error: 0.006, turn: 0.16, seam: 0.006, longest: 0.3, bend: 0.8, rough: ['deck', 'arch', 'sill', 'valance', 'channel', 'mask'] }).emit({ body }, { looks: { body: PAINT, arch: null, deck: null, lamp: LAMP, mouth: BLACK, scoophole: BLACK, duct: BLACK, gill: BLACK, tailhole: BLACK, valance: CARBON, sill: CARBON, channel: CARBON, mask: GLOSS }, seams: [['*', '*', flush, flush]] }); return h; }
  h.settle({ error: 0.0005, turn: 0.0185, rough: ['floor', 'arch', 'under', 'sill', 'valance', 'channel', 'deck'] });
  const cut = (n) => new RegExp(`^(${n})$`);
  h.emit({ body, glass }, {
    looks: { body: PAINT, arch: null, under: null, deck: null, scoophole: null, lamp: { look: TINT, to: 'glass' }, intake: null, mouth: null, duct: null, louvre: null, gill: null, tailhole: null, valance: CARBON, sill: CARBON, floor: CARBON, channel: CARBON, mask: GLOSS, handle: GLOSS },
    seams: [
      ['arch', '*', flush, lip({ r: 0.006, len: 0.055, dir: [-1, 0, 0], inner: DARK })], [cut('under|deck'), '*', flush, flush], ['scoophole', '*', flush, lip({ r: 0.006, len: 0.12, dir: [-1, 0, 0.5], inner: DARK })],
      ['lamp', '*', inset({ drop: 0.001, w: 0.003 }), lip({ r: 0.003, len: 0.055, dir: [-0.1, -0.45, 0.9], inner: BOWL })], [cut('intake|mouth'), '*', flush, lip({ r: 0.007, len: 0.10, dir: [0, 0, 1], inner: BLACK })], ['duct', '*', flush, lip({ r: 0.005, len: 0.07, dir: [0, -1, 0], inner: BLACK })],
      ['louvre', '*', flush, lip({ r: 0.0025, len: 0.03, dir: [0, -1, 0.3], inner: BLACK })], ['gill', '*', flush, lip({ r: 0.005, len: 0.08, dir: [-1, 0, 0], inner: DARK })], ['tailhole', '*', flush, lip({ r: 0.006, len: 0.09, dir: [0, 0, -1], inner: BLACK })],
      ['floor', '*', flush, flush], [cut('valance|sill|channel|mask'), '*', gap({ w: 0.003, r: 0.002, depth: 0.008 })], ['*', '*', gap()],
    ],
  });
  return h;
}

/** Glass house and engine cover. */
function canopy(body, glass, far = false) {
  const c = Skin.of(canopyCage(), far ? 2 : 3);
  // Side window, windscreen, the glass over the engine and vents beside it.
  c.region('window', cutter('side', rounded([[-0.50, 0.60, 0.02], [-0.395, 0.735, 0.10], [-0.06, 0.945, 0.16], [0.26, 0.992, 0.14], [0.52, 0.93, 0.07], [0.60, 0.60, 0.02]]), { where: (p, n) => n[0] > 0.25 && p[2] < 0.9 }));
  c.region('screen', cutter('top', flow([[-1.3, -0.4], [-1.3, 0.3], [-1.05, 0.62], [-0.62, 0.628], [-0.32, 0.535], [-0.09, 0.430], [-0.045, 0.30], [-0.03, 0], [-0.03, -0.4]], { closed: true, step: 0.01 }), { where: (p, n) => p[2] < 0.3 && n[1] > 0.1 }), { from: 'body' });
  c.region('frit', cutter('top', flow([[-0.815, -0.4], [-0.815, 0], [-0.78, 0.30], [-0.70, 0.48], [-0.56, 0.62], [-0.40, 0.72]], { step: 0.02 }).concat([[-1.5, 0.72], [-1.5, -0.4]]), { where: (p, n) => n[1] > 0.1 }), { from: 'screen' });
  c.region('cover', cutter('top', flow([[0.66, -0.4], [0.66, 0], [0.68, 0.17], [0.74, 0.245], [0.86, 0.262], [1.2, 0.215], [1.55, 0.150], [1.66, 0.09], [1.69, 0], [1.69, -0.4]], { closed: true, step: 0.01 })), { from: 'body' });
  if (!far) for (let k = 0; k < 4; k++) { const z = 0.83 + k * 0.13; c.region('slot', cutter('side', rounded([[z, 0.690 - k * 0.012], [z + 0.05, 0.86 - k * 0.028], [z + 0.095, 0.853 - k * 0.028], [z + 0.045, 0.683 - k * 0.012]], 0.012), { where: (p) => p[2] > 0.7 }), { from: 'body' }); }
  c.region('hidden', cutter('side', [[-2, 0.545], [0, 0.60], [0.6, 0.55], [2.4, 0.47], [2.4, 0], [-2, 0]], { where: () => true }));
  if (far) { c.settle({ error: 0.006, turn: 0.16, seam: 0.006, longest: 0.3, bend: 0.8, rough: ['hidden'] }).emit({ body }, { looks: { body: GLOSS, frit: GLOSS, hidden: null, window: PANE, screen: PANE, cover: PANE }, seams: [['*', '*', flush, flush]] }); return c; }
  c.settle({ error: 0.0005, turn: 0.018, rough: ['hidden'] });
  c.emit({ body, glass }, { looks: { body: GLOSS, frit: GLOSS, hidden: null, slot: null, window: { look: TINT, to: 'glass' }, screen: { look: TINT, to: 'glass' }, cover: { look: TINT, to: 'glass' } }, seams: [['hidden', '*', flush, flush], ['slot', '*', flush, lip({ r: 0.003, len: 0.03, dir: [-1, 0, 0.4], inner: BLACK })], ['frit', 'screen', flush, flush], [/window|screen|cover|frit/, '*', inset(), gap({ w: 0.0025, r: 0.0012, depth: 0.010 })], ['*', 'open', lip({ r: 0.005, len: 0.07, dir: [0, 0, -1], inner: BLACK })], ['*', '*', gap()]] });
  return c;
}

/** What sits in the lamps: a dark bowl, a running light along the lower edge and three projectors. */
function lamps(s, h) {
  const back = [-0.006, -0.024, 0.048], sink = (p) => add(p, back); s.append(h.copy('lamp', sink, BOWL));
  const edge = h.trace('top', flow([[-2.095, 0.515], [-2.018, 0.665], [-1.892, 0.792], [-1.74, 0.866], [-1.645, 0.888]], { step: 0.02 }), 'lamp'); lightBar(s, edge, HEAD, { r: 0.0065, deep: 0.011, channel: BLACK });
  // Four slanted blades of light behind it, each on a dark fin.
  for (const [a, b, t] of [[[-2.040, 0.600], [-1.985, 0.560], 1], [[-1.975, 0.690], [-1.905, 0.645], 1], [[-1.895, 0.770], [-1.820, 0.728], 0.95], [[-1.805, 0.826], [-1.735, 0.790], 0.85]]) {
    const path = h.trace('top', flow([a, [(a[0] + b[0]) / 2 + 0.004, (a[1] + b[1]) / 2], b], { step: 0.02 }), 'lamp'); if (path.length < 2) continue;
    lightBar(s, path, look(K.head, [0.75 * t, 0.8 * t, 0.9 * t], 0.1, 0), { r: 0.0042, deep: 0.020 }); sweep(s, path.map(({ p, n }) => ({ p: add(p, scale(n, -0.050)), n })), bar(0.016, 0.024, 0.2), SATIN, { caps: true });
  }
}

/** Behind the openings: meshes, ducts, wheel houses, blades. Everything on the right side. */
function openings(s, h) {
  const down = (dy, dz = 0) => (p) => add(p, [0, dy, dz]);
  s.append(h.copy('intake', (p) => add(p, [0, 0, 0.10]), DARK)).append(h.copy('mouth', (p) => add(p, [0, 0, 0.10]), DARK)).append(h.copy('duct', down(-0.068, 0.0), DARK)).append(h.copy('louvre', down(-0.028, 0.008), BLACK)).append(h.copy('gill', (p) => add(p, [-0.078, 0, 0]), DARK)).append(h.copy('scoophole', (p) => add(p, [-0.10, 0, 0.05]), DARK)).append(h.copy('tailhole', (p) => add(p, [0, 0, -0.085]), DARK));
  webbing(s, h, 'front', 'intake', [0.38, 0.86, 0.150, 0.330], MESH, { shift: [0, 0, 0.055], pitch: 0.036 }); webbing(s, h, 'front', 'mouth', [0, 0.36, 0.150, 0.270], MESH, { shift: [0, 0, 0.055], pitch: 0.036 }); webbing(s, h, 'front', 'tailhole', [0.02, 0.89, 0.43, 0.78], MESH, { shift: [0, 0, -0.045], pitch: 0.048, r: 0.0028 });
  lightBar(s, h.trace('rear', flow([[0.700, 0.765], [0.848, 0.745], [0.866, 0.700], [0.866, 0.575], [0.795, 0.462]], { step: 0.03 }), 'tailhole'), TAIL, { r: 0.0052, deep: 0.018 });
  webbing(s, h, 'side', 'scoophole', [0.74, 0.95, 0.38, 0.67], MESH, { shift: [-0.05, 0, 0.02], pitch: 0.040 });
  // Two blades steer the air out of the bonnet.
  slats(s, [[[-0.001, 0.566, -1.50], [0.315, 0.566, -1.46]]], CARBON, { chord: 0.11, thick: 0.007, lean: -0.32 });
  wheelhouse(s, FRONT, ARCH_F + 0.004, 0.685, 0.965, { skin: h }); wheelhouse(s, REAR, ARCH_R + 0.004, 0.640, 0.985, { skin: h });
  slats(s, [0.33, 0.42, 0.51].map((y) => [[0.885, y, -0.86], [0.965, y + 0.02, -0.80]]), CARBON, { chord: 0.10, lean: -0.3 });
  slats(s, [[[0.44, 0.232, -2.13], [0.80, 0.240, -1.93]]], CARBON, { chord: 0.07, thick: 0.007, lean: 0.12 });
}

const tailLine = (t) => [t * 0.852, 0.722 + 0.018 * t ** 2, 2.182 - 0.115 * Math.abs(t) ** 2.4], wingLine = (t) => ({ x: t * 0.86, y: 0.955 - 0.095 * Math.abs(t) ** 3.2, z: 1.955 + 0.03 * t ** 2, chord: 0.280 - 0.045 * t ** 2, angle: 0.12 });

/** Splitter, skirts, diffuser, tail blade with the light bar, wing. */
function aero(body, h) {
  const nose = flow([[-2.385, -0.001], [-2.362, 0.22], [-2.282, 0.45], [-2.165, 0.64], [-2.05, 0.775], [-1.94, 0.875], [-1.80, 0.945], [-1.745, 0.965]], { step: 0.05 }).map(([z, x]) => [z, Math.max(0, x)]);
  sheet(body, [...nose, [-1.745, 0.6], [-1.9, 0.0], ...[...nose].reverse().slice(0, -1).map(([z, x]) => [z, -x]), ].filter((p, i, a) => i === 0 || Math.hypot(p[0] - a[i - 1][0], p[1] - a[i - 1][1]) > 1e-4), 0.090, 0.016, EDGE);
  bothSides(body, (s) => {
    plate(s, rounded([[-2.03, 0.104], [-1.80, 0.104], [-1.80, 0.172], [-1.90, 0.165]], 0.015, { step: 0.02 }), 0.955, 0.006, CARBON, { bow: ([z]) => -(z < -1.8 ? (z + 1.8) ** 2 * 1.1 : 0) });
    sheet(s, [[-0.93, 0.70], [-0.93, 0.965], [-0.80, 1.005], [0.80, 1.015], [0.93, 1.0], [0.93, 0.70]], 0.090, 0.010, CARBON); plate(s, rounded([[0.62, 0.098], [0.92, 0.098], [0.92, 0.215], [0.80, 0.205]], 0.02, { step: 0.02 }), 1.008, 0.006, CARBON);
    // A thin line in the second colour along the skirt.
    sweep(s, [[-0.80, 1.0055], [-0.4, 1.009], [0.2, 1.012], [0.62, 1.014]].map(([z, x]) => ({ p: [x - 0.012, 0.100, z], n: [0, 1, 0] })), bar(0.012, 0.0022), ACCENT, { caps: true });
    diffuser(s, [0.14, 0.32, 0.50], [1.52, 2.13], [0.115, 0.285], CARBON);
    // Haunch tips carry the lamp; pylons carry the wing.
    const py = rounded([[1.90, 0.60], [2.10, 0.60], [2.175, 0.935], [2.035, 0.945], [1.99, 0.82]], 0.02, { step: 0.03 }); plate(s, py, 0.36, 0.010, CARBON, { lean: 0.03 });
    return s;
  });
  const lamp = tailLine;
  wing(body, (t) => { const [x, y, z] = lamp(t); return { x, y: y + 0.010, z: z - 0.17, chord: 0.17, angle: -0.06, thick: 1 }; }, CARBON, { steps: 22, shape: foil(6, 0.13, 0.02) });
  const path = Array.from({ length: 29 }, (_, i) => { const p = lamp(-1 + i / 14); return { p: add(p, [0, 0, 0.003]), n: norm([p[0] * 0.25, 0.05, 1]) }; }); sweep(body, path, bar(0.034, 0.012, 0.35), BLACK, { caps: true }); lightBar(body, path, TAIL, { r: 0.0085, deep: -0.012 });
  wing(body, wingLine, (i) => (i < 2 || i > 21 ? ACCENT : CARBON), { steps: 24, shape: foil(8, 0.135, -0.05) });
  box(body, [0, 0.335, 2.085], [0.055, 0.020, 0.010], look(K.tail, [0.25, 0.008, 0.006], 0.2, 0)); void h;
}

/** Twelve cylinders under glass, the bay round them and the pipes that leave through the tail. */
function engine(body, c) {
  // The wall between cabin and engine, just under the skin of the canopy.
  const wall = Array.from({ length: 17 }, (_, i) => { const x = -0.6 + i * 0.075, top = c.at('top', 0.60, Math.abs(x)); return [x, Math.max(0.5, (top?.p[1] ?? 0.6) - 0.022), 0.60]; }); loft(body, [wall, wall.map(([x, , z]) => [x, 0.42, z])], DARK, {});
  const zs = [0.60, 0.95, 1.4, 2.02], wide = [0.60, 0.50, 0.36, 0.23]; loft(body, zs.map((z, i) => { const w = wide[i], t = [0.72, 0.68, 0.62, 0.62][i]; return [[-w, t, z], [-w * 0.96, 0.40, z], [w * 0.96, 0.40, z], [w, t, z]]; }), DARK, {});
  vEngine(body, [0, 0.70, 1.10], { k: 0.94 }); for (const sg of [-1, 1]) tube(body, [[sg * 0.42, 0.80, 0.66], [sg * 0.10, 0.905, 1.02], [sg * 0.05, 0.90, 1.10], [-sg * 0.20, 0.74, 1.62]], 0.012, CARBON, { seg: 8 });
  bothSides(body, (s) => { pipe(s, [[0.10, 0.60, 1.62], [0.13, 0.62, 1.85], [0.12, 0.62, 2.10], [0.12, 0.622, 2.205]], [0.045, 0.052, 0.056, 0.058], TITAN, { seg: 32, deep: 0.14, wall: 0.07 }); return s; });
  loft(body, [Array.from({ length: 13 }, (_, i) => { const a = Math.PI * (i / 12); return [Math.cos(a) * 0.255, 0.47 + Math.sin(a) * 0.255, 2.03]; }), Array.from({ length: 13 }, () => [0, 0.47, 2.03])], DARK, {});
}

/** The far distance level from the same lines, a few thousand clean triangles instead of a crumpled copy of the near one. */
function farShell() {
  const s = new Soup(), h = hull(s, null, true); canopy(s, null, true);
  bothSides(s, (t) => {
    for (const [c, r, x0, x1] of [[FRONT, ARCH_F, 0.685, 0.965], [REAR, ARCH_R, 0.640, 0.985]]) wheelhouse(t, c, r, x0, x1, { seg: 8, skin: h });
    box(t, [0.97, 0.900, -0.42], [0.075, 0.035, 0.040], PAINT); box(t, [0.975, 0.105, 0], [0.04, 0.014, 0.86], CARBON); box(t, [0.36, 0.80, 2.06], [0.006, 0.13, 0.06], CARBON);
    for (const x of [0.14, 0.32, 0.50]) box(t, [x, 0.19, 1.95], [0.005, 0.06, 0.17], CARBON); return t;
  });
  aeroFar(s); return simplify(s, 5000, { error: 0.05 });
}

/** Splitter, tail bar and wing with few steps. */
function aeroFar(s) {
  sheet(s, [[-2.375, 0], [-2.282, 0.45], [-2.05, 0.775], [-1.76, 0.96], [-1.76, -0.96], [-2.05, -0.775], [-2.282, -0.45]], 0.090, 0.016, EDGE);
  const bar4 = Array.from({ length: 9 }, (_, i) => { const p = tailLine(-1 + i / 4); return { p: add(p, [0, 0, 0.004]), n: norm([p[0] * 0.25, 0.05, 1]) }; }); sweep(s, bar4, bar(0.034, 0.012, 0.35), BLACK, { caps: true }); sweep(s, bar4.map(({ p, n }) => ({ p: add(p, scale(n, 0.012)), n })), bar(0.016, 0.006), TAIL, { caps: true });
  wing(s, wingLine, CARBON, { steps: 10, shape: foil(3, 0.135, -0.05) });
}

export const hyper = {
  id: 'hyper', lods: [76000, 17000, 4800], wheelTris: 100, tyre: 'letters', rim2: 220, curve: 0, defines: ['HYPER', 'LINED'], aoRays: 64, colourBits: 8, credit: 'Modelled for this game',
  model(ctx) {
    const { shape: sh, soups } = ctx;
    for (const [end, R, w, bead, dish] of [['F', sh.radiusFront, sh.tyreFront, 0.262, 0.045], ['R', sh.radiusRear, sh.tyreRear, 0.272, 0.095]]) { soups[`rim${end}`] = forgedRim(bead, w * 0.95, { design: 'y', spokes: 9, dish }); ctx.farRim = { ...ctx.farRim, [end]: farRim(bead, w * 0.95, { dish }) }; soups[`tyre${end}`] = turnedTyre(R, w, bead, { round: 0.10, bulge: 0.05, seg: 72 }); }
  },
  extra(ctx) {
    const { body, glass, soups, wheel } = ctx; ctx.caliper = caliper(wheel.F.R, rimSpan(soups.rimF), [0.55, 0.30, 0.02]);
    const h = hull(body, glass), c = canopy(body, glass), count = (n) => process.env.KIT_STATS && console.log(n, body.tris); count('skins');
    bothSides(body, (s) => {
      lamps(s, h); openings(s, h); s.append(c.copy('slot', (p) => add(p, [-0.03, 0, 0.01]), BLACK));
      sweep(s, meeting(c, h, [-0.80, -0.75, -0.68, -0.56, -0.42, -0.26, -0.1, 0.1, 0.3, 0.5, 0.7, 0.9, 1.1, 1.3, 1.5, 1.7, 1.9, 2.05]), rod(0.007, 6), SEAL);
      mirror(s, [0.845, 0.752, -0.47], [0.985, 0.905, -0.40], { L: PAINT, size: [0.092, 0.046, 0.085] }); return s;
    });
    count('sides'); wiper(body, c.trace('top', flow([[-0.835, -0.30], [-0.90, -0.05], [-0.895, 0.20], [-0.80, 0.47]], { step: 0.07 }).map(([z, x]) => [z, x]).filter((p) => p[1] >= 0)), [-0.02, 0.715, -0.965]);
    aero(body, h); count('aero'); engine(body, c); count('engine');
    const lerpW = spline([[-0.75, 0.66], [-0.3, 0.725], [0, 0.72], [0.5, 0.64]]); cabin(body, { x: 0.33, floor: 0.16, eye: [0.885, 0.16], half: lerpW, front: -0.74, back: 0.50, dash: [0.70, -0.40], belt: 0.665, recline: 0.5 });
    count('cabin'); lettering(body, 'RAIDEN', (u, v) => ({ p: [u, 0.405 + v, (h.at('rear', Math.abs(u), 0.405 + v)?.p[2] ?? 2.1) + 0.002], n: [0, -0.4, 0.9] }), 0.040, STEEL, { split: true, slant: 0.1 }); count('all');
    ctx.farBody = farShell(); count(`far ${ctx.farBody.tris}, shell`); hyper.lods = [Math.ceil(body.tris) + 1, 14500, 4600];
  },
};
