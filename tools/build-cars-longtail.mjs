// Hakucho 71: a long-tailed endurance racer of 1971. A bubble cabin, a flat twelve under its fan, two fins. Made with tools/build-cars-body.mjs.
import { bar, cutter, field, flow, flush, gap, inset, lip, ramp, rod, rounded, SEAL, Skin, spline, sweep } from './build-cars-body.mjs';
import { caliper, rimSpan } from './build-cars-caliper.mjs';
import { AMBER, blades, BOWL, BRONZE, flagMirror, lampUnit, MESH, PANE, REFLECT, sunBadge, TINT, trumpet } from './build-cars-classic.mjs';
import { cabin, DARK, farRim, forgedRim, lettering, meeting, webbing, wheelhouse, wiper } from './build-cars-fittings.mjs';
import { ACCENT, ALLOY, BLACK, bothSides, CHROME, DARK_METAL, foil, HEAD, loft, PAINT, pipe, plate, STEEL, TAIL, turnedTyre, wing } from './build-cars-kit.mjs';
import { BLACK as INK, WHITE } from './build-cars-livery.mjs';
import { ARCH_F, ARCH_R, canopyCage, form, FRONT, hullCage, REAR } from './build-cars-longtail-shape.mjs';
import { add, KIND as K, look, simplify, Soup } from './build-cars-mesh.mjs';
import { box, cylinder, lathe, tube } from './build-cars-parts.mjs';

const PIT = look(K.part, [0.012, 0.012, 0.013], 0.8, 0), GOLD = look(K.part, [0.52, 0.38, 0.13], 0.34, 0.9), FAN = look(K.part, [0.80, 0.52, 0.10], 0.45, 0.1), LENS = look(K.head, [0.75, 0.78, 0.84], 0.06, 0), GLASS = look(K.head, [0.30, 0.32, 0.36], 0.04, 0);
const oval = ([x, y], rx, ry, n = 40, turn = 0) => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2, u = Math.cos(a) * rx, v = Math.sin(a) * ry; return [x + u * Math.cos(turn) - v * Math.sin(turn), y + u * Math.sin(turn) + v * Math.cos(turn)]; });

/** The outer shell with its openings. */
function hull(body, glass, far = false) {
  const h = form(Skin.of(hullCage(), far ? 2 : 3), far), region = (name, ...rest) => (far && /^(louvre|door|handle|clip|tail|side|cap|slot)$/.test(name) ? h : h.region(name, ...rest)), front = (p, n) => p[2] < -1.3 && n[2] < -0.1; if (!far) h.refine(0.032, (p, n) => p[2] > 2.6 && n[2] > 0.25);
  region('deck', cutter('top', flow([[-0.66, 0], [-0.64, 0.24], [-0.56, 0.38], [-0.42, 0.49], [-0.18, 0.560], [0.1, 0.572], [0.6, 0.545], [1.1, 0.495], [1.45, 0.42], [1.55, 0.30], [1.56, 0]]).concat([[1.56, -0.2], [-0.66, -0.2]]), { where: (p, n) => n[1] > 0.3 }));
  // Nose: a low mouth, faired lamps, the outlet of the radiator and slots over the wheels.
  region('mouth', cutter('front', rounded([[-0.6, 0.232], [0.36, 0.232, 0.03], [0.40, 0.160, 0.03], [-0.6, 0.160]]), { where: front }));
  region('lamp', cutter('front', oval([0.700, 0.452], 0.112, 0.080, 48, -0.10), { where: (p, n) => front(p, n) && p[2] < -1.4 }));
  region('outlet', cutter('top', rounded([[-1.60, -0.3], [-1.60, 0.20, 0.08], [-1.28, 0.31, 0.06], [-1.20, 0.27, 0.06], [-1.20, -0.3]], 0.03)));
  for (let k = 0; k < 5; k++) { const z = -1.285 + k * 0.062; region('louvre', cutter('top', rounded([[z, 0.650], [z, 0.800], [z + 0.028, 0.800], [z + 0.028, 0.650]], 0.010))); }
  // Sides: a duct for the rear brakes; the tail's own openings.
  region('side', cutter('side', flow([[0.34, 0.455], [0.50, 0.500], [0.655, 0.520], [0.690, 0.470], [0.660, 0.405], [0.50, 0.420]], { closed: true }), { where: (p) => p[0] > 0.7 }));
  for (let k = 0; k < 4; k++) { const z = 1.62 + k * 0.075; region('slot', cutter('top', rounded([[z, 0.500 - k * 0.006], [z, 0.655 - k * 0.008], [z + 0.036, 0.652 - k * 0.008], [z + 0.036, 0.497 - k * 0.006]], 0.010))); }
  region('tailhole', cutter('front', rounded([[-1, 0.560], [0.735, 0.560, 0.03], [0.750, 0.425, 0.03], [-1, 0.405]]), { where: (p, n) => p[2] > 2.5 && n[2] > 0.2 }));
  region('floor', field((p) => p[1] - 0.138 - 0.17 * ramp(1.3, 2.8, p[2]), (p, n) => n[1] < -0.2 || p[1] < 0.42), { from: 'body' });
  // Panels: front clip, doors, tail.
  region('door', cutter('side', rounded([[-0.505, 1.2], [-0.535, 0.46, 0.10], [-0.44, 0.205, 0.07], [0.235, 0.205, 0.07], [0.335, 0.40, 0.10], [0.300, 1.2]]), { where: (p) => p[0] > 0.40 && p[2] > -0.8 && p[2] < 0.6 && p[1] > 0.16 }), { from: 'body' });
  region('handle', cutter('side', rounded([[0.115, 0.505], [0.215, 0.510], [0.215, 0.488], [0.115, 0.483]], 0.008), { where: (p) => p[0] > 0.8 }), { from: 'door' });
  region('clip', cutter('side', [[-0.640, 1.3], [-0.705, 0.55], [-0.765, 0.05], [-2.4, 0.05], [-2.4, 1.3]], { where: () => true }), { from: 'body' }); region('tail', cutter('side', [[0.560, 1.3], [0.560, 0.40], [0.655, 0.12], [3.2, 0.12], [3.2, 1.3]], { where: () => true }), { from: 'body' });
  region('cap', cutter('top', oval([-0.86, 0.70], 0.046, 0.046, 32)), { from: ['clip', 'body'] });
  if (far) { h.settle({ error: 0.006, turn: 0.16, seam: 0.006, longest: 0.3, bend: 0.8, rough: ['deck', 'arch', 'floor'] }).emit({ body }, { looks: { body: PAINT, arch: null, deck: null, mouth: BLACK, lamp: LENS, outlet: BLACK, floor: BLACK, tailhole: BLACK }, seams: [['*', '*', flush, flush]] }); return h; }
  h.settle({ error: 0.0003, turn: 0.0155, bend: 0.995, rough: ['floor', 'arch', 'deck'] }).lines.clear();
  const cut = (n) => new RegExp(`^(${n})$`), hole = (len, dir, r = 0.005) => lip({ r, len, dir, inner: BLACK });
  h.emit({ body, glass }, {
    looks: { body: PAINT, arch: null, deck: null, mouth: null, outlet: null, louvre: null, side: null, slot: null, tailhole: null, lamp: { look: TINT, to: 'glass' }, handle: ALLOY, cap: ALLOY, floor: BLACK },
    seams: [
      ['arch', '*', flush, lip({ r: 0.006, len: 0.05, dir: [-1, 0, 0], inner: DARK })], ['deck', '*', flush, flush], ['mouth', '*', flush, hole(0.12, [0, 0, 1], 0.007)], ['lamp', '*', inset({ drop: 0.001, w: 0.003 }), hole(0.075, [0, -0.25, 1])],
      ['outlet', '*', flush, hole(0.05, [0, -1, 0], 0.006)], [cut('louvre|slot'), '*', flush, hole(0.03, [0, -1, 0.3], 0.003)], ['side', '*', flush, hole(0.09, [-1, 0, 0.6])], ['tailhole', '*', flush, hole(0.09, [0, 0, -1])], ['floor', '*', flush, flush], ['*', '*', gap({ w: 0.0036 })],
    ],
  });
  return h;
}

/** The bubble: screen, side panes and the well for the engine. */
function canopy(body, glass, far = false) {
  const c = Skin.of(canopyCage(), far ? 2 : 3), side = (p, n) => n[0] > 0.2 && p[0] > 0.3;
  c.region('screen', cutter('top', flow([[-1.0, -0.4], [-1.0, 0.40], [-0.62, 0.70], [-0.30, 0.66], [-0.185, 0.560], [-0.075, 0.400], [-0.020, 0.25], [0.0, 0], [0.0, -0.4]], { closed: true, step: 0.012 }), { where: (p, n) => p[2] < 0.2 && n[1] > 0.02 }));
  c.region('window', cutter('side', rounded([[-0.125, 0.600, 0.03], [0.030, 0.812, 0.06], [0.300, 0.838, 0.05], [0.400, 0.640, 0.03], [0.360, 0.605, 0.03]], 0.03), { where: side }), { from: 'body' });
  c.region('well', cutter('top', rounded([[0.500, -0.4], [0.500, 0.245, 0.05], [0.95, 0.265, 0.3], [1.440, 0.230, 0.06], [1.470, -0.4]], 0.05)), { from: 'body' });
  c.region('vent', cutter('side', rounded([[0.500, 0.640], [0.560, 0.790], [0.700, 0.765], [0.640, 0.630]], 0.018), { where: side }), { from: 'body' });
  c.region('hidden', cutter('side', [[-2, 0.525], [-0.7, 0.530], [-0.3, 0.530], [0, 0.535], [0.6, 0.555], [1.1, 0.590], [1.6, 0.585], [2.4, 0.55], [2.4, 0], [-2, 0]], { where: () => true }));
  const looks = { body: PAINT, hidden: null, well: null, vent: null, window: { look: TINT, to: 'glass' }, screen: { look: TINT, to: 'glass' } };
  if (far) { c.settle({ error: 0.006, turn: 0.16, seam: 0.006, longest: 0.3, bend: 0.8, rough: ['hidden'] }).emit({ body }, { looks: { ...looks, well: BLACK, vent: BLACK, window: PANE, screen: PANE }, seams: [['*', '*', flush, flush]] }); return c; }
  c.settle({ error: 0.0003, turn: 0.016, bend: 0.995, rough: ['hidden'] });
  c.emit({ body, glass }, { looks, seams: [['hidden', '*', flush, flush], ['well', '*', flush, lip({ r: 0.007, len: 0.05, dir: [0, -1, 0], inner: BLACK })], ['vent', '*', flush, lip({ r: 0.004, len: 0.04, dir: [-1, 0, 0.3], inner: BLACK })], [/window|screen/, '*', inset({ drop: 0.0015, w: 0.003 }), gap({ w: 0.003, r: 0.0016, depth: 0.010 })], ['*', 'open', flush], ['*', '*', gap()]] });
  return c;
}

/** Behind the openings of one side. */
function openings(s, h, c) {
  const by = (x, y, z) => (p) => add(p, [x, y, z]);
  s.append(h.copy('mouth', by(0, 0, 0.118), DARK)).append(h.copy('lamp', by(0, -0.018, 0.072), REFLECT)).append(h.copy('outlet', by(0, -0.048, 0), DARK)).append(h.copy('louvre', by(0, -0.028, 0.008), BLACK)).append(h.copy('slot', by(0, -0.028, 0.008), BLACK)).append(h.copy('side', by(-0.088, 0, 0.050), DARK)).append(h.copy('tailhole', by(0, 0, -0.088), DARK)).append(c.copy('vent', by(-0.038, 0, 0.01), BLACK));
  webbing(s, h, 'front', 'mouth', [0, 0.41, 0.160, 0.232], MESH, { shift: [0, 0, 0.05], pitch: 0.028 }); webbing(s, h, 'front', 'tailhole', [0, 0.56, 0.405, 0.560], MESH, { shift: [0, 0, -0.03], pitch: 0.034, r: 0.0024 });
  for (const [x, y, r] of [[0.655, 0.462, 0.058], [0.766, 0.446, 0.040]]) lampUnit(s, [x, y, h.at('front', x, y).p[2] + 0.050], r, GLASS, { dir: -1, ring: ALLOY });
  for (const [x, L] of [[0.610, TAIL], [0.690, AMBER]]) lampUnit(s, [x, 0.492, (h.at('rear', x, 0.492)?.p[2] ?? 2.77) - 0.022], 0.033, L, { dir: 1, ring: CHROME });
  // Vanes in the outlet and a wire gauze in the brake duct.
  for (let k = 0; k < 5; k++) { const z = -1.545 + k * 0.066, x = 0.205 + k * 0.022; blades(s, [[[-0.001, h.at('top', z, 0).p[1] - 0.012, z], [x, h.at('top', z, x).p[1] - 0.012, z]]], ALLOY, { chord: 0.040, thick: 0.004, lean: -0.55 }); }
  webbing(s, h, 'side', 'side', [0.34, 0.70, 0.40, 0.53], MESH, { shift: [-0.025, 0, 0.01], pitch: 0.030 });
  wheelhouse(s, FRONT, ARCH_F + 0.004, 0.600, 0.880, { skin: h }); wheelhouse(s, REAR, ARCH_R + 0.004, 0.570, 0.920, { skin: h });
  lampUnit(s, [0.560, 0.200, h.at('front', 0.560, 0.200).p[2] - 0.001], 0.026, BLACK, { dir: -1, ring: ALLOY });
}

/** Twelve trumpets in two rows, the big fan that cools them and the frame they stand in. */
function engine(body) {
  const zs = [0.46, 0.8, 1.2, 1.56], w = [0.52, 0.50, 0.44, 0.34]; loft(body, zs.map((z, i) => [[-w[i], 0.60, z], [-w[i] * 0.97, 0.34, z], [w[i] * 0.97, 0.34, z], [w[i], 0.60, z]]), PIT, {}); loft(body, [[[-0.34, 0.62, 1.56], [0.34, 0.62, 1.56]], [[-0.34, 0.34, 1.56], [0.34, 0.34, 1.56]]], PIT, {}); loft(body, [[[-0.27, 0.865, 0.475], [0.27, 0.865, 0.475]], [[-0.38, 0.72, 0.475], [0.38, 0.72, 0.475]], [[-0.48, 0.56, 0.475], [0.48, 0.56, 0.475]], [[-0.50, 0.34, 0.475], [0.50, 0.34, 0.475]]], PIT, {});
  const CAST = look(K.part, [0.42, 0.42, 0.43], 0.55, 0.35); box(body, [0, 0.52, 0.99], [0.22, 0.10, 0.44], CAST); for (const sg of [-1, 1]) { box(body, [sg * 0.33, 0.54, 0.99], [0.10, 0.055, 0.43], look(K.part, [0.16, 0.155, 0.15], 0.6, 0.2)); for (let k = 0; k < 9; k++) box(body, [sg * 0.33, 0.600, 0.60 + k * 0.0975], [0.10, 0.006, 0.006], CAST); }
  for (let k = 0; k < 6; k++) for (const sg of [-1, 1]) { const z = 0.605 + k * 0.152, top = 0.905 - 0.225 * Math.max(0, z - 0.60) ** 1.1; trumpet(body, [sg * 0.168, 0.61, z], [sg * 0.06, 1, 0], 0.030, top - 0.61, ALLOY); }
  // The fan: a ring, blades and a hub, lying flat over the middle cylinders.
  const y0 = 0.755, z0 = 0.985, up = (t) => t.transform(([x, a, b]) => [a, y0 + x, z0 + b], ([x, a, b]) => [a, x, b]), ring = lathe(new Soup(), [[0.128, -0.05], [0.134, 0.020], [0.129, 0.028], [0.121, 0.018], [0.118, -0.05]], FAN, 40), hub = lathe(new Soup(), [[0.048, -0.02], [0.046, 0.016], [0.034, 0.028], [0.001, 0.032]], FAN, 24), leaf = new Soup();
  for (let k = 0; k < 13; k++) { const a = (k / 13) * Math.PI * 2, row = (r, lift, da) => [0, 1].map((j) => { const g = a + da + (j - 0.5) * 0.30; return [lift + (j - 0.5) * 0.030, Math.cos(g) * r, Math.sin(g) * r]; }); loft(leaf, [row(0.045, 0, 0), row(0.085, 0.001, 0.10), row(0.119, 0.002, 0.22)], FAN, {}); }
  for (const t of [ring, hub, leaf]) { up(t).rewind(); body.append(t); }
  for (const sg of [-1, 1]) { tube(body, [[sg * 0.44, 0.60, 0.62], [sg * 0.30, 0.78, 0.55], [0, 0.80, 0.54]], 0.012, STEEL, { seg: 8, caps: false }); tube(body, [[sg * 0.30, 0.62, 0.66], [sg * 0.26, 0.70, 1.0], [sg * 0.24, 0.63, 1.40]], 0.008, look(K.part, [0.5, 0.02, 0.01], 0.45, 0.1), { seg: 6 }); }
}

/** Fins, the blade between them, pipes, badge and number lamps. */
function tail(body, h) {
  const deck = (z) => h.at('top', z, 0.705)?.p[1] ?? 0.6, base = [1.66, 1.85, 2.05, 2.25, 2.45, 2.65, 2.775].map((z) => [z, deck(z) - 0.012]);
  bothSides(body, (s) => {
    plate(s, [...base, ...flow([[2.795, 0.62], [2.815, 0.800], [2.765, 0.868], [2.62, 0.876], [2.30, 0.862], [1.98, 0.828], [1.66, deck(1.66) - 0.012]], { step: 0.05 }).slice(0, -1)], 0.705, 0.013, PAINT);
    pipe(s, [[0.27, 0.45, 2.10], [0.27, 0.465, 2.45], [0.27, 0.480, 2.70], [0.27, 0.485, 2.835]], [0.034, 0.040, 0.050, 0.054], STEEL, { seg: 26, deep: 0.16, wall: 0.07 }); return s;
  });
  const blade = wing(new Soup(), (t) => ({ x: t * 0.698, y: 0.655, z: 2.60, chord: 0.185, angle: 0.24 }), PAINT, { steps: 14, shape: foil(8, 0.10, -0.03), caps: false }); body.append(blade);
  box(body, [0, 0.488, 2.48], [0.12, 0.05, 0.14], DARK_METAL); cylinder(body, [0, 0.488, 2.60], [0, 0.488, 2.645], 0.05, ALLOY, { seg: 20 });
  lettering(body, 'HAKUCHO', (u, v) => { const q = h.at('rear', Math.abs(u) + 0.001, 0.330 + v), nn = q?.n ?? [0, 0, 1], sg = u < 0 ? -1 : 1, z = q?.p[2] ?? 2.79; return { p: [u + nn[0] * sg * 0.002, 0.330 + v + nn[1] * 0.002, z + nn[2] * 0.002], n: [nn[0] * sg, nn[1], nn[2]] }; }, 0.040, CHROME, { weight: 0.18 });
  const nose = h.at('top', -1.86, 0.001); sunBadge(body, nose.p, nose.n, 0.030);
}

/** The far level from the same lines. */
function farShell() {
  const s = new Soup(), h = hull(s, null, true); canopy(s, null, true); wing(s, (t) => ({ x: t * 0.698, y: 0.655, z: 2.60, chord: 0.185, angle: 0.24 }), PAINT, { steps: 4, shape: foil(3, 0.10, -0.03), caps: false });
  bothSides(s, (t) => { for (const [c, r, x0, x1] of [[FRONT, ARCH_F, 0.60, 0.88], [REAR, ARCH_R, 0.57, 0.92]]) wheelhouse(t, c, r, x0, x1, { seg: 8, skin: h }); plate(t, [[1.70, 0.74], [2.3, 0.64], [2.79, 0.59], [2.81, 0.82], [2.62, 0.876], [2.1, 0.845]], 0.705, 0.014, PAINT); box(t, [0.65, 0.492, 2.80], [0.07, 0.03, 0.012], TAIL); return t; });
  return simplify(s, 5000, { error: 0.05 });
}

const NUMBER = '71';
export const longtail = {
  id: 'longtail', lods: [76000, 17000, 4800], wheelTris: 100, tyre: 'letters', rim2: 220, curve: 0, defines: ['CLEAR_GLASS', 'LINED'], aoRays: 64, colourBits: 8, credit: 'Modelled for this game',
  livery: {
    box: [0.99, 2.83, 0.08, 0.98],
    design(l) {
      // A ribbon starts at each lamp, flows over the wheels and closes on the tail.
      l.halves((v, sg) => { v.line([[-2.05, 0.30], [-1.55, 0.36], [-1.0, 0.475], [-0.4, 0.68], [0.2, 0.735], [0.9, 0.66], [1.7, 0.50], [2.85, 0.42]].map(([z, x]) => [z, sg * x]), [0.10, 0.17], '#ff0000', { curve: true }); v.line([[-2.05, 0.215], [-1.55, 0.265], [-1.0, 0.375], [-0.4, 0.575], [0.2, 0.625], [0.9, 0.545], [1.7, 0.385], [2.85, 0.300]].map(([z, x]) => [z, sg * x]), 0.022, '#ff0000', { curve: true }); });
      l.top.disc([2.13, 0], 0.224, INK).disc([2.13, 0], 0.215, WHITE).text([2.13, 0], 0.21, NUMBER, INK, { font: 'plain', dir: 'back' });
      l.sides((v) => { v.disc([-0.12, 0.365], 0.150, INK).disc([-0.12, 0.365], 0.142, WHITE).text([-0.12, 0.362], 0.150, NUMBER, INK, { font: 'plain' }).text([2.12, 0.545], 0.085, 'HAKUCHO', '#ff0000', { font: 'plain', skew: 12 }).text([2.12, 0.455], 0.030, 'TANUKI TYRES', INK, { font: 'plain' }); });
    },
  },
  model(ctx) {
    const { shape: sh, soups } = ctx;
    for (const [end, R, w, bead, dish] of [['F', sh.radiusFront, sh.tyreFront, 0.206, 0.035], ['R', sh.radiusRear, sh.tyreRear, 0.216, 0.095]]) { soups[`rim${end}`] = forgedRim(bead, w * 0.95, { design: 'star', spokes: 5, dish, width: 0.074, deep: 0.040, face: GOLD, edge: GOLD, barrel: GOLD, nut: STEEL }); ctx.farRim = { ...ctx.farRim, [end]: farRim(bead, w * 0.95, { dish, spokes: 5, width: 0.075, face: GOLD, edge: GOLD }) }; soups[`tyre${end}`] = turnedTyre(R, w, bead, { round: 0.13, bulge: 0.07, seg: 72 }); }
  },
  extra(ctx) {
    const { body, glass, soups, wheel } = ctx; ctx.caliper = caliper(wheel.F.R, rimSpan(soups.rimF), [0.30, 0.31, 0.33]);
    const h = hull(body, glass), c = canopy(body, glass), count = (n) => process.env.KIT_STATS && console.log(n, body.tris); count('skins');
    bothSides(body, (s) => {
      openings(s, h, c); sweep(s, meeting(c, h, [-0.74, -0.70, -0.62, -0.52, -0.40, -0.26, -0.1, 0.1, 0.3, 0.5, 0.7, 0.9, 1.1, 1.3, 1.5, 1.7], 0.05, 0.75), rod(0.005, 6), SEAL);
      flagMirror(s, [0.700, 0.600, -0.52], [0.742, 0.716, -0.47], { L: PAINT, arm: ALLOY, size: [0.062, 0.042, 0.090], power: 2.1, blade: 0.016, thick: 0.007 }); return s;
    });
    count('sides'); wiper(body, c.trace('top', [[-0.74, 0.02], [-0.66, 0.05], [-0.56, 0.08], [-0.46, 0.105]]), [0, 0.560, -0.80]); engine(body); tail(body, h); count('engine');
    cabin(body, { x: 0.255, floor: 0.13, eye: [0.765, 0.13], half: spline([[-0.6, 0.42], [-0.3, 0.52], [0, 0.565], [0.45, 0.550]]), front: -0.58, back: 0.46, dash: [0.545, -0.30], belt: 0.545, recline: 0.72 });
    // The hoop behind the seats.
    tube(body, [[-0.44, 0.30, 0.44], [-0.42, 0.68, 0.45], [-0.28, 0.855, 0.45], [0, 0.89, 0.45], [0.28, 0.855, 0.45], [0.42, 0.68, 0.45], [0.44, 0.30, 0.44]], 0.017, ALLOY, { seg: 10 }); void [ACCENT, BRONZE, BOWL, LENS, bar];
    count('cabin'); ctx.farBody = farShell(); count(`far ${ctx.farBody.tris}, shell`); longtail.lods = [Math.ceil(body.tris) + 1, 14500, 4600];
  },
};
