// Akatsuki 87: an eighties wedge. Pop-up lamps, a slatted engine cover between two buttresses, a hoop of a wing. Made with tools/build-cars-body.mjs.
import { bar, cutter, field, flow, flush, gap, inset, lip, ramp, rod, rounded, SEAL, Skin, spline, sweep } from './build-cars-body.mjs';
import { caliper, rimSpan } from './build-cars-caliper.mjs';
import { AMBER, blades, BOWL, dialRim, flagMirror, lampUnit, MESH, PANE, REFLECT, sunBadge, TINT } from './build-cars-classic.mjs';
import { cabin, DARK, farRim, GLOSS, lettering, meeting, SATIN, vEngine, webbing, wheelhouse, wiper } from './build-cars-fittings.mjs';
import { ALLOY, BLACK, bothSides, DARK_METAL, foil, HEAD, loft, PAINT, pipe, sheet, STEEL, sweptFoil, TAIL, turnedTyre } from './build-cars-kit.mjs';
import { add, KIND as K, look, scale, simplify, Soup } from './build-cars-mesh.mjs';
import { box, cylinder, tube } from './build-cars-parts.mjs';
import { ARCH_F, ARCH_R, canopyCage, form, FRONT, hullCage, REAR } from './build-cars-wedge-shape.mjs';

const TRIM = look(K.part, [0.014, 0.014, 0.015], 0.38, 0), GUN = look(K.part, [0.34, 0.33, 0.31], 0.30, 0.95), LENS = look(K.head, [0.8, 0.84, 0.92], 0.06, 0);
const LID = [[-1.945, 0.440], [-1.945, 0.735], [-1.665, 0.775], [-1.665, 0.450]], HINGE_Z = -1.665, RAISE = 0.56;

/** The outer shell with its openings. */
function hull(body, glass, far = false) {
  const h = form(Skin.of(hullCage(), far ? 2 : 3), far), region = (name, ...rest) => (far && /^(louvre|bonnet|door|handle|marker|vent|seam|flap|lid)$/.test(name) ? h : h.region(name, ...rest));
  const front = (p, n) => p[2] < -1.7 && n[2] < -0.1, rear = (p, n) => p[2] > 1.8 && n[2] > 0.2;
  region('deck', cutter('top', flow([[-0.88, 0], [-0.87, 0.42], [-0.79, 0.58], [-0.58, 0.695], [0, 0.735], [0.5, 0.735], [0.9, 0.700], [1.3, 0.640], [1.55, 0.58], [1.66, 0.48], [1.67, 0]]).concat([[1.67, -0.2], [-0.88, -0.2]]), { where: (p, n) => n[1] > 0.3 }));
  region('ducthole', cutter('side', rounded([[0.585, 0.665], [0.722, 0.672], [0.730, 0.452], [0.605, 0.458]], 0.018), { where: (p) => p[0] > 0.7 }));
  // Bonnet, lamp lids, vents.
  region('lid', cutter('top', rounded(LID, 0.014)));
  region('vent', cutter('top', rounded([[-1.400, -0.3], [-1.400, 0.330, 0.02], [-1.270, 0.350, 0.02], [-1.270, -0.3]], 0.012)));
  region('bonnet', cutter('top', rounded([[-2.075, -0.3], [-2.075, 0.395, 0.03], [-1.10, 0.425, 0.03], [-1.10, -0.3]], 0.02)), { from: 'body' });
  for (let k = 0; k < 5; k++) { const z = -1.385 + k * 0.066; region('louvre', cutter('top', rounded([[z, 0.690], [z, 0.850], [z + 0.030, 0.850], [z + 0.030, 0.690]], 0.008))); }
  // The face: one slot from corner to corner, driving lamps at its ends, a black chin.
  region('mouth', cutter('front', rounded([[-0.6, 0.342], [0.505, 0.342], [0.505, 0.222], [-0.6, 0.222]], 0.012), { where: front }));
  region('driving', cutter('front', rounded([[0.535, 0.342], [0.820, 0.342], [0.820, 0.222], [0.535, 0.222]], 0.012), { where: front }));
  region('chin', cutter('front', [[-1, 0.196], [1.3, 0.196], [1.3, -0.2], [-1, -0.2]], { where: (p) => p[2] < -1.3 && p[1] < 0.5 }), { from: 'body' });
  region('marker', cutter('side', rounded([[-2.030, 0.375], [-1.875, 0.390], [-1.875, 0.345], [-2.030, 0.330]], 0.008), { where: (p) => p[0] > 0.7 }));
  // Doors and sills.
  region('sill', cutter('side', [[-0.90, 0.232], [0.90, 0.232], [1.2, -0.2], [-1.2, -0.2]], { where: (p) => p[0] > 0.6 }), { from: 'body' });
  region('door', cutter('side', rounded([[-0.70, 1.2], [-0.745, 0.60, 0.08], [-0.690, 0.255, 0.04], [0.315, 0.255, 0.05], [0.455, 0.545, 0.10], [0.400, 1.2]]), { where: (p) => p[0] > 0.62 && p[2] > -1 && p[2] < 0.7 && p[1] > 0.2 }), { from: 'body' });
  region('handle', cutter('side', rounded([[0.160, 0.715], [0.300, 0.728], [0.300, 0.700], [0.160, 0.688]], 0.006), { where: (p) => p[0] > 0.8 }), { from: 'door' });
  region('flap', cutter('top', rounded([[0.62, 0.795], [0.62, 0.905], [0.745, 0.915], [0.745, 0.800]], 0.012), { where: (p, n) => p[0] > 0.7 && n[1] > 0.4 }), { from: 'body' });
  // Tail: lamps behind slats, a painted bar, a black valance.
  region('tailhole', cutter('front', rounded([[-1, 0.792], [0.895, 0.782], [0.900, 0.590], [-1, 0.590]], 0.02), { where: rear }), { from: 'body' });
  region('valance', cutter('front', rounded([[-1, 0.470], [0.70, 0.470, 0.02], [0.78, 0.430, 0.02], [1.3, 0.430], [1.3, -0.2], [-1, -0.2]]), { where: (p) => p[2] > 1.3 && p[1] < 0.7 }), { from: 'body' });
  region('floor', field((p) => p[1] - 0.150, (p, n) => n[1] < -0.2 || p[1] < 0.2), { from: ['body', 'valance', 'sill', 'chin'] });
  if (far) { h.settle({ error: 0.006, turn: 0.16, seam: 0.006, longest: 0.3, bend: 0.8, rough: ['deck', 'arch', 'sill', 'valance', 'floor'] }).emit({ body }, { looks: { body: PAINT, arch: null, deck: null, mouth: BLACK, driving: LENS, chin: TRIM, sill: TRIM, floor: BLACK, valance: TRIM, ducthole: BLACK, tailhole: BLACK }, seams: [['*', '*', flush, flush]] }); return h; }
  h.settle({ error: 0.00028, turn: 0.018, bend: 0.997, rough: ['floor', 'arch', 'sill', 'valance', 'deck', 'chin'] }).lines.clear(); // the tracks have done their work
  const cut = (n) => new RegExp(`^(${n})$`), hole = (len, dir, r = 0.004) => lip({ r, len, dir, inner: BLACK });
  h.emit({ body, glass }, {
    looks: { body: PAINT, arch: null, deck: null, lid: null, vent: null, louvre: null, mouth: null, ducthole: null, tailhole: null, driving: { look: TINT, to: 'glass' }, marker: AMBER, chin: TRIM, sill: TRIM, floor: BLACK, valance: TRIM, handle: BLACK },
    seams: [
      ['arch', '*', flush, lip({ r: 0.006, len: 0.055, dir: [-1, 0, 0], inner: DARK })], ['deck', '*', flush, flush],
      ['lid', '*', flush, hole(0.05, [0, -1, 0], 0.0025)], ['vent', '*', flush, hole(0.05, [0, -1, 0])], ['louvre', '*', flush, hole(0.03, [0, -1, 0.3], 0.0025)],
      ['mouth', '*', flush, hole(0.10, [0, 0, 1], 0.006)], ['driving', '*', inset({ drop: 0.002, w: 0.003 }), hole(0.055, [0, 0, 1])], ['ducthole', '*', flush, lip({ r: 0.005, len: 0.11, dir: [-1, 0, 0.35], inner: DARK })],
      ['tailhole', '*', flush, hole(0.07, [0, 0, -1], 0.006)], ['floor', '*', flush, flush], [cut('chin|sill|valance|marker'), '*', gap({ w: 0.003, r: 0.002, depth: 0.008 })], ['*', '*', gap()],
    ],
  });
  return h;
}

/** Cabin shell: windscreen, side glass, the slotted panels behind it and the two buttresses. */
function canopy(body, glass, far = false) {
  const c = Skin.of(canopyCage(), far ? 2 : 3), side = (p, n) => n[0] > 0.2 && p[0] > 0.45;
  c.region('window', cutter('side', rounded([[-0.575, 0.768, 0.015], [-0.185, 1.004, 0.03], [0.325, 1.022, 0.03], [0.485, 0.842, 0.02]], 0.02), { where: side }));
  c.region('quarter', cutter('side', rounded([[0.545, 0.850], [0.405, 1.012], [0.86, 0.972], [1.12, 0.900]], 0.012), { where: side }));
  c.region('screen', cutter('top', rounded([[-0.975, -0.4], [-0.975, 0.24, 0.3], [-0.905, 0.572, 0.05], [-0.215, 0.492, 0.04], [-0.165, 0.20, 0.4], [-0.165, -0.4]], 0.03), { where: (p, n) => p[2] < 0.1 && n[1] > 0.1 }), { from: 'body' });
  c.region('frit', cutter('top', flow([[-0.895, -0.4], [-0.895, 0], [-0.875, 0.30], [-0.825, 0.56]], { step: 0.02 }).concat([[-1.5, 0.6], [-1.5, -0.4]]), { where: (p, n) => n[1] > 0.1 }), { from: 'screen' });
  c.region('bay', cutter('top', rounded([[0.660, -0.4], [0.660, 0.435, 0.02], [1.640, 0.505, 0.02], [1.640, -0.4]], 0.02)), { from: 'body' });
  c.region('hidden', cutter('side', [[-2, 0.60], [-0.6, 0.625], [0, 0.690], [0.6, 0.735], [1.1, 0.800], [1.6, 0.830], [2.4, 0.86], [2.4, 0], [-2, 0]], { where: () => true }), { from: 'body' });
  const looks = { body: PAINT, frit: GLOSS, hidden: null, quarter: null, bay: null, window: { look: TINT, to: 'glass' }, screen: { look: TINT, to: 'glass' } };
  if (far) { c.settle({ error: 0.006, turn: 0.16, seam: 0.006, longest: 0.3, bend: 0.8, rough: ['hidden'] }).emit({ body }, { looks: { ...looks, quarter: BLACK, bay: BLACK, window: PANE, screen: PANE }, seams: [['*', '*', flush, flush]] }); return c; }
  c.settle({ error: 0.00028, turn: 0.018, bend: 0.997, rough: ['hidden'] });
  c.emit({ body, glass }, { looks, seams: [['hidden', '*', flush, flush], ['frit', 'screen', flush, flush], ['bay', '*', flush, lip({ r: 0.005, len: 0.035, dir: [0, -1, 0], inner: BLACK })], ['quarter', '*', flush, lip({ r: 0.003, len: 0.03, dir: [-1, 0, 0], inner: BLACK })], [/window|screen|frit/, '*', inset({ drop: 0.002, w: 0.004 }), gap({ w: 0.0035, r: 0.0014, depth: 0.010 })], ['*', 'open', flush], ['*', '*', gap()]] });
  return c;
}

/** Lamp boxes under the lids, as their own mesh: the game turns them up about the hinge when it gets dark. */
function popups(h) {
  const s = new Soup(), y = (z, x) => h.at('top', z, x, ['lid', 'body']).p[1], hinge = y(HINGE_Z + 0.001, 0.61);
  bothSides(s, (t) => {
    t.append(h.copy('lid', (p, n) => add(p, scale(n, -0.0006)), PAINT));
    // Four walls hang from the lid; the front one stands upright once the lamp is raised.
    const in_ = 0.007, z0 = LID[0][0] + in_, z1 = HINGE_Z - in_, x0 = 0.445 + in_, x1 = 0.735 - in_, x2 = 0.772 - in_, deep = 0.152, lean = Math.tan(RAISE), up = (z, x) => [x, y(z, x) - 0.002, z];
    const at = (u, v) => { const p = up(z0, x0 + (x1 - x0) * u); return [p[0], p[1] - deep * v, p[2] + deep * v * lean]; }, back = [up(z1, x0 + 0.004), up(z1, x2)], foot = back.map((p) => [p[0], p[1] - 0.05, p[2]]);
    loft(t, [[up(z0, x0), back[0]], [at(0, 1), foot[0]]], TRIM, {}); loft(t, [[up(z0, x1), back[1]], [at(1, 1), foot[1]]], TRIM, { flip: true }); loft(t, [[at(0, 1), at(1, 1)], [foot[0], foot[1]]], TRIM, { flip: true });
    // A frame, a bright bowl and two square lenses set into the front.
    const sink = (u, v, d) => { const p = at(u, v); return [p[0], p[1] - d * Math.sin(RAISE), p[2] + d * Math.cos(RAISE)]; }, ring = (a, d) => [[a, a * 1.9], [1 - a, a * 1.9], [1 - a, 1 - a * 1.9], [a, 1 - a * 1.9], [a, a * 1.9]].map(([u, v]) => sink(u, v, d));
    loft(t, [ring(0, 0), ring(0.045, 0)], TRIM, { flip: true }); loft(t, [ring(0.045, 0), ring(0.06, 0.028)], REFLECT, { flip: true });
    for (const [a, b] of [[0.075, 0.485], [0.515, 0.925]]) { const rows = [0, 1, 2, 3, 4].map((i) => [0, 1, 2, 3, 4, 5, 6].map((j) => { const u = a + ((b - a) * j) / 6, v = 0.15 + (0.70 * i) / 4, e = Math.max(Math.abs(j - 3) / 3, Math.abs(i - 2) / 2); return sink(u, v, 0.026 - 0.010 * (1 - e ** 3)); })); loft(t, rows, HEAD, {}); }
    return t;
  });
  s.transform(([x, yy, z]) => [x, yy - hinge, z - HINGE_Z]); return { s: s.rewind() ?? s, at: { y: hinge, z: HINGE_Z, angle: RAISE } };
}

/** Behind the openings: ducts, meshes, strakes, driving lamps, tail lamps. */
function openings(s, h) {
  const by = (x, y, z) => (p) => add(p, [x, y, z]);
  s.append(h.copy('mouth', by(0, 0, 0.098), DARK)).append(h.copy('driving', by(0, 0, 0.050), REFLECT)).append(h.copy('vent', by(0, -0.048, 0), DARK)).append(h.copy('louvre', by(0, -0.028, 0.008), BLACK)).append(h.copy('ducthole', by(-0.105, 0, 0.036), DARK)).append(h.copy('tailhole', by(0, 0, -0.068), DARK));
  webbing(s, h, 'front', 'mouth', [0, 0.505, 0.222, 0.342], MESH, { shift: [0, 0, 0.060], pitch: 0.030 });
  blades(s, [0.262, 0.302].map((y) => [[-0.001, y, -2.115], [0.500, y, -2.090]]), TRIM, { chord: 0.040, thick: 0.007, lean: 0 });
  for (const [x, w] of [[0.605, 0.055], [0.745, 0.060]]) { const z = h.at('front', x, 0.282).p[2] + 0.034; box(s, [x, 0.282, z], [w, 0.046, 0.004], x < 0.7 ? LENS : AMBER); box(s, [x, 0.282, z - 0.002], [w + 0.006, 0.0015, 0.004], BLACK); }
  for (let k = 0; k < 4; k++) { const z = -1.385 + k * 0.034; blades(s, [[[-0.001, h.at('top', -1.41, 0).p[1] + 0.004 + k * 0.007, z], [0.322, h.at('top', -1.41, 0.32).p[1] + 0.004 + k * 0.007, z + 0.001]]], TRIM, { chord: 0.036, thick: 0.005, lean: -0.55 }); }
  // Four blades over the duct keep the line of the flank.
  for (let k = 0; k < 4; k++) { const y = 0.488 + k * 0.047; const rows = [0.28, 0.40, 0.52, 0.64, 0.745].map((z) => { const e = h.at('side', z, z > 0.7 ? 0.395 : 0.395), top = spline([[0, 0.940], [0.5, 0.968], [0.80, 1.000]])(z); void e; return { p: [top - 0.020 * (1 - ramp(0.24, 0.5, z)) - 0.004, y + 0.06 * (z - 0.28) * (k / 3), z], n: [1, 0, 0] }; }); sweep(s, rows, [[-0.004, -0.045], [-0.004, 0], [0.004, 0], [0.004, -0.045], [-0.004, -0.045]], TRIM, { caps: true }); }
  // Two round lamps a side behind five slats.
  for (const [x, core] of [[0.545, AMBER], [0.755, null]]) lampUnit(s, [x, 0.690, (h.at('rear', x, 0.690)?.p[2] ?? 2.08) - 0.050], 0.078, TAIL, { dir: 1, ring: BOWL, core });
  for (let k = 0; k < 4; k++) { const y = 0.628 + k * 0.041; const path = Array.from({ length: 12 }, (_, i) => h.at('rear', (i / 11) * 0.888, y, 'tailhole')).filter(Boolean).map(({ p, n }) => ({ p: add(p, [0, 0, -0.012]), n })); sweep(s, path, bar(0.009, 0.010, 0.3), TRIM, { caps: true }); }
  wheelhouse(s, FRONT, ARCH_F + 0.004, 0.640, 0.900, { skin: h }); wheelhouse(s, REAR, ARCH_R + 0.004, 0.610, 0.960, { skin: h });
}

/** Slats, engine and the wall behind the seats. */
function engineBay(body, c) {
  const top = spline([0.70, 0.9, 1.1, 1.3, 1.5, 1.62].map((z) => [z, c.at('top', z, 0.50 + (z - 0.7) * 0.03, 'body')?.p[1] ?? 0.9])), wide = (z) => 0.428 + (z - 0.66) * 0.0714;
  blades(body, Array.from({ length: 7 }, (_, k) => { const z = 0.755 + k * 0.137; return [[-wide(z), top(z) + 0.004, z], [wide(z), top(z) + 0.004, z]]; }), TRIM, { chord: 0.128, thick: 0.013, lean: 0.10 });
  const wall = (y, z) => Array.from({ length: 9 }, (_, i) => [-0.60 + i * 0.15, y, z]); loft(body, [wall(0.98, 0.600), wall(0.82, 0.605), wall(0.40, 0.62)], DARK, {});
  loft(body, [[0.62, 0.68], [1.0, 0.66], [1.4, 0.62], [1.72, 0.56]].map(([z, w]) => [[-w, 0.84, z], [-w * 0.98, 0.42, z], [w * 0.98, 0.42, z], [w, 0.84, z]]), DARK, {}); loft(body, [[[-0.56, 0.84, 1.72], [0.56, 0.84, 1.72]], [[-0.55, 0.42, 1.72], [0.55, 0.42, 1.72]]], DARK, {});
  vEngine(body, [0, 0.665, 1.12], { cyl: 4, k: 1.12, plenum: GUN });
  for (const sg of [-1, 1]) { cylinder(body, [sg * 0.40, 0.655, 1.36], [sg * 0.40, 0.655, 1.50], 0.075, STEEL, { seg: 18 }); cylinder(body, [sg * 0.40, 0.655, 1.31], [sg * 0.40, 0.655, 1.36], 0.095, GUN, { seg: 18 }); tube(body, [[sg * 0.40, 0.70, 1.33], [sg * 0.36, 0.80, 1.24], [sg * 0.16, 0.815, 1.42], [sg * 0.05, 0.83, 1.36]], 0.030, ALLOY, { seg: 10 }); }
}

const HOOP = [[0.838, 0.800], [0.858, 0.95], [0.862, 1.05], [0.846, 1.128], [0.800, 1.178], [0.728, 1.200], [0.55, 1.208], [0.28, 1.213], [0, 1.215]];
/** The hoop: posts and blade in one piece. */
function hoop(s, steps = 1) {
  const right = steps > 1 ? HOOP.filter((_, i) => i % 2 === 0) : flow(HOOP, { step: 0.045 }), path = [...right.map(([x, y]) => [-x, y]), ...[...right].reverse().slice(1)], h = (t) => Math.min(1, Math.max(0, (path[Math.round(t * (path.length - 1))][1] - 0.835) / 0.36));
  const t = sweptFoil(new Soup(), path, { z: (t) => 1.62 + 0.20 * h(t), chord: (t) => 0.40 - 0.09 * h(t), angle: (t) => 0.10 * ramp(0.7, 1, h(t)), shape: foil(steps > 1 ? 3 : 8, 0.085, -0.03) }, PAINT); t.flip(); s.append(t);
}

/** Chin, skirts, diffuser, pipes, badge. */
function aero(body, h) {
  const nose = [[-2.172, 0], [-2.168, 0.40], [-2.155, 0.66], [-2.118, 0.80], [-2.040, 0.875], [-1.62, 0.915]]; sheet(body, [...nose, [-1.62, -0.945], ...[...nose].reverse().slice(0, -1).map(([z, x]) => [z, -x]).slice(1)], 0.102, 0.022, TRIM);
  bothSides(body, (s) => {
    sheet(s, [[-0.86, 0.74], [-0.86, 0.945], [0.80, 0.965], [0.80, 0.74]], 0.108, 0.012, TRIM); 
    for (const x of [0.055, 0.150]) pipe(s, [[x, 0.355, 1.80], [x, 0.358, 2.00], [x, 0.360, 2.155]], 0.040, STEEL, { seg: 24, deep: 0.12, wall: 0.08 });
    return s;
  });
  lettering(body, 'AKATSUKI', (u, v) => ({ p: [u, 0.528 + v, (h.at('rear', Math.abs(u), 0.528 + v)?.p[2] ?? 2.1) + 0.004], n: [0, 0, 1] }), 0.034, STEEL);
  box(body, [0, 0.445, 2.080], [0.10, 0.018, 0.004], look(K.tail, [0.25, 0.008, 0.006], 0.2, 0));
}

/** The far level from the same lines. */
function farShell() {
  const s = new Soup(), h = hull(s, null, true); canopy(s, null, true); hoop(s, 2);
  bothSides(s, (t) => {
    for (const [c, r, x0, x1] of [[FRONT, ARCH_F, 0.640, 0.90], [REAR, ARCH_R, 0.610, 0.96]]) wheelhouse(t, c, r, x0, x1, { seg: 8, skin: h });
    box(t, [0.935, 0.860, -0.40], [0.085, 0.045, 0.045], PAINT); for (const x of [0.545, 0.755]) box(t, [x, 0.690, 2.075], [0.062, 0.055, 0.012], TAIL); return t;
  });
  return simplify(s, 5000, { error: 0.05 });
}

export const wedge = {
  id: 'wedge', lods: [76000, 17000, 4800], wheelTris: 100, tyre: 'letters', rim2: 220, curve: 0, defines: ['WEDGE', 'LINED'], aoRays: 64, colourBits: 8, credit: 'Modelled for this game',
  model(ctx) {
    const { shape: sh, soups } = ctx;
    for (const [end, R, w, bead, dish, lipIn] of [['F', sh.radiusFront, sh.tyreFront, 0.222, 0.018, 0.020], ['R', sh.radiusRear, sh.tyreRear, 0.228, 0.030, 0.070]]) { soups[`rim${end}`] = dialRim(bead, w * 0.95, { dish, lip: lipIn, face: GUN, edge: ALLOY, nut: DARK_METAL }); ctx.farRim = { ...ctx.farRim, [end]: farRim(bead, w * 0.95, { dish: 0.03, spokes: 5, width: 0.09, face: GUN }) }; soups[`tyre${end}`] = turnedTyre(R, w, bead, { round: 0.10, bulge: 0.05, seg: 72 }); }
  },
  extra(ctx) {
    const { body, glass, soups, wheel } = ctx; ctx.caliper = caliper(wheel.F.R, rimSpan(soups.rimF), [0.04, 0.04, 0.045]);
    const h = hull(body, glass), c = canopy(body, glass), count = (n) => process.env.KIT_STATS && console.log(n, body.tris); count('skins');
    const pop = popups(h); ctx.parts = { popup0: pop.s }; ctx.extra.popup = pop.at;
    bothSides(body, (s) => {
      openings(s, h); s.append(c.copy('quarter', (p) => add(p, [-0.030, 0, 0]), BLACK));
      for (let k = 0; k < 4; k++) { const y = 0.872 + k * 0.032, path = Array.from({ length: 9 }, (_, i) => c.at('side', 0.42 + i * 0.085, y, 'quarter')).filter(Boolean).map(({ p, n }) => ({ p: add(p, [-0.008, 0, 0]), n })); if (path.length > 1) sweep(s, path, bar(0.011, 0.005), TRIM, { caps: true }); }
      sweep(s, meeting(c, h, [-0.90, -0.84, -0.76, -0.66, -0.52, -0.36, -0.18, 0.02, 0.22, 0.42, 0.62, 0.82, 1.0, 1.2, 1.4, 1.6, 1.72], 0.15, 0.88), rod(0.006, 6), SEAL);
      flagMirror(s, [0.805, 0.752, -0.47], [0.945, 0.852, -0.40], { L: PAINT, arm: TRIM, size: [0.092, 0.052, 0.085] }); return s;
    });
    wiper(body, c.trace('top', flow([[-0.915, -0.20], [-0.93, 0.05], [-0.90, 0.30], [-0.86, 0.50]], { step: 0.07 }).filter((p) => p[1] >= 0)), [0, 0.690, -1.00]);
    count('sides'); hoop(body); aero(body, h); engineBay(body, c); count('engine');
    cabin(body, { x: 0.34, floor: 0.16, eye: [0.885, 0.20], half: spline([[-0.8, 0.66], [-0.3, 0.725], [0, 0.735], [0.56, 0.70]]), front: -0.78, back: 0.54, dash: [0.705, -0.36], belt: 0.700, recline: 0.5 });
    const nose = h.at('top', -2.085, 0.001); sunBadge(body, add(nose.p, [-0.001, 0, 0]), nose.n, 0.030);
    count('cabin'); ctx.farBody = farShell(); count(`far ${ctx.farBody.tris}, shell`); wedge.lods = [Math.ceil(body.tris) + 1, 14500, 4600];
  },
};
