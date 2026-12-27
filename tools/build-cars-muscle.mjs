// Oni 69: a muscle coupe of 1969. A blower through the bonnet, pipes along the sills, tyres too wide for the arches. Made with tools/build-cars-body.mjs.
import { bar, cutter, field, flow, flush, gap, inset, lip, rod, rounded, SEAL, Skin, spline, sweep } from './build-cars-body.mjs';
import { caliper, rimSpan } from './build-cars-caliper.mjs';
import { AMBER, blades, flagMirror, lampUnit, MESH, PANE, RED_HOSE, sunBadge, TINT } from './build-cars-classic.mjs';
import { cabin, DARK, farRim, forgedRim, lettering, meeting, SATIN, webbing, wheelhouse, wiper } from './build-cars-fittings.mjs';
import { ACCENT, ALLOY, BLACK, bothSides, CHROME, DARK_METAL, loft, PAINT, pipe, STEEL, TAIL, turnedTyre } from './build-cars-kit.mjs';
import { add, KIND as K, look, simplify, Soup } from './build-cars-mesh.mjs';
import { ARCH_F, ARCH_R, canopyCage, form, FRONT, hullCage, REAR } from './build-cars-muscle-shape.mjs';
import { box, cylinder, lathe, tube } from './build-cars-parts.mjs';

const PIT = look(K.part, [0.012, 0.012, 0.013], 0.8, 0), GLASS = look(K.head, [0.62, 0.65, 0.70], 0.05, 0), POLISH = look(K.part, [0.74, 0.75, 0.77], 0.16, 1), RUBBER = look(K.part, [0.012, 0.012, 0.012], 0.7, 0);
const BLOWER = { z0: -1.40, z1: -0.99, y0: 0.80, y1: 1.045, x: 0.128 };

/** The outer shell with its openings. */
function hull(body, far = false) {
  const h = form(Skin.of(hullCage(), far ? 2 : 3), far), region = (name, ...rest) => (far && /^(gill|door|handle|bonnet|boot|marker|cap|pin)$/.test(name) ? h : h.region(name, ...rest)), front = (p, n) => p[2] < -2.1 && n[2] < -0.1, rear = (p, n) => p[2] > 2.1 && n[2] > 0.1; if (!far) h.refine(0.046, (p, n) => Math.abs(p[2]) > 2.1 && Math.abs(n[2]) > 0.2 && p[1] < 0.66);
  region('deck', cutter('top', rounded([[-0.60, -0.4], [-0.58, 0.50, 0.08], [-0.46, 0.640, 0.10], [-0.25, 0.700, 0.2], [1.30, 0.705, 0.2], [1.76, 0.60, 0.1], [1.80, -0.4]]), { where: (p, n) => n[1] > 0.3 }));
  region('grille', cutter('front', rounded([[-1, 0.700], [0.800, 0.700, 0.035], [0.815, 0.520, 0.035], [-1, 0.520]]), { where: front }));
  region('slot', cutter('front', rounded([[-1, 0.372], [0.520, 0.372, 0.02], [0.500, 0.312, 0.02], [-1, 0.312]]), { where: front }));
  region('tailhole', cutter('front', rounded([[-1, 0.845], [0.845, 0.845, 0.03], [0.850, 0.665, 0.03], [-1, 0.665]]), { where: rear }));
  region('blowhole', cutter('top', rounded([[-1.555, -0.4], [-1.555, 0.172, 0.05], [-0.945, 0.172, 0.05], [-0.945, -0.4]])));
  for (let k = 0; k < 3; k++) { const z = -0.905 + k * 0.062; region('gill', cutter('side', rounded([[z, 0.640], [z + 0.026, 0.640], [z + 0.044, 0.500], [z + 0.018, 0.500]], 0.010), { where: (p) => p[0] > 0.8 })); }
  region('marker', cutter('side', rounded([[-2.10, 0.560], [-1.98, 0.560], [-1.98, 0.520], [-2.10, 0.520]], 0.010), { where: (p) => p[0] > 0.7 }));
  region('floor', field((p) => p[1] - 0.262 - 0.13 * Math.max(0, (p[2] - 1.5) / 0.8) - 0.03 * Math.max(0, (-1.8 - p[2]) / 0.5), (p, n) => n[1] < -0.2 || p[1] < 0.42), { from: 'body' });
  // Round the bumpers the baked shadow needs points close together, so these parts keep all of theirs.
  if (!far) { region('valance', field((p) => Math.max(p[1] - 0.652, 2.225 - p[2]), (p) => p[2] > 1.8), { from: 'body', h: 0.045 }); region('valance', field((p) => Math.max(p[1] - 0.507, p[2] + 2.225), (p) => p[2] < -1.8), { from: 'body', h: 0.045 }); }
  region('door', cutter('side', rounded([[-0.600, 1.3], [-0.560, 0.80, 0.3], [-0.560, 0.345, 0.06], [0.640, 0.345, 0.10], [0.720, 0.70, 0.3], [0.700, 1.3]]), { where: (p) => p[0] > 0.45 && p[2] > -0.9 && p[2] < 1.0 && p[1] > 0.3 }), { from: 'body' });
  region('handle', cutter('side', rounded([[0.500, 0.800], [0.630, 0.805], [0.630, 0.780], [0.500, 0.775]], 0.008), { where: (p) => p[0] > 0.8 }), { from: 'door' });
  region('bonnet', cutter('top', rounded([[-2.265, -0.4], [-2.250, 0.60, 0.06], [-2.10, 0.672, 0.2], [-0.80, 0.690, 0.06], [-0.720, 0.62, 0.05], [-0.690, -0.4]]), { where: (p, n) => n[1] > 0.2 }), { from: 'body' });
  region('boot', cutter('top', rounded([[1.90, -0.4], [1.90, 0.640, 0.05], [2.235, 0.672, 0.05], [2.250, -0.4]]), { where: (p, n) => n[1] > 0.1 && p[2] > 1.7 }), { from: 'body' });
  if (far) { h.settle({ error: 0.006, turn: 0.16, seam: 0.006, longest: 0.3, bend: 0.8, rough: ['deck', 'arch', 'floor'] }).emit({ body }, { looks: { body: PAINT, arch: null, deck: null, blowhole: BLACK, grille: BLACK, slot: BLACK, floor: BLACK, tailhole: BLACK }, seams: [['*', '*', flush, flush]] }); return h; }
  h.settle({ error: 0.00034, turn: 0.019, bend: 0.996, rough: ['floor', 'arch', 'deck', 'tailhole'], skip: ['valance'] }).lines.clear();
  const hole = (len, dir, r = 0.005, inner = BLACK) => lip({ r, len, dir, inner });
  h.emit({ body }, {
    looks: { body: PAINT, valance: PAINT, arch: null, deck: null, grille: null, slot: null, tailhole: null, blowhole: null, gill: null, marker: AMBER, handle: CHROME, floor: BLACK },
    seams: [
      ['arch', '*', flush, lip({ r: 0.007, len: 0.055, dir: [-1, 0, 0], inner: DARK })], ['deck', '*', flush, flush], ['grille', '*', flush, hole(0.11, [0, 0, 1], 0.007)], ['slot', '*', flush, hole(0.08, [0, 0, 1])], ['tailhole', '*', flush, hole(0.055, [0, 0, -1], 0.007)],
      ['blowhole', '*', flush, hole(0.07, [0, -1, 0], 0.006)], ['gill', '*', flush, hole(0.03, [-1, 0, 0.4], 0.003)], ['marker', '*', inset({ drop: 0.002, w: 0.004 })], ['floor', '*', flush, flush], ['valance', '*', flush, flush], ['*', '*', gap({ w: 0.0042 })],
    ],
  });
  return h;
}

/** Roof, glass and the slope to the tail. */
function canopy(body, glass, far = false) {
  const c = Skin.of(canopyCage(), far ? 2 : 3), side = (p, n) => n[0] > 0.15 && p[0] > 0.4;
  c.region('screen', cutter('top', rounded([[-1.0, -0.4], [-1.0, 0.72], [-0.64, 0.668, 0.03], [-0.40, 0.578, 0.1], [-0.130, 0.530, 0.05], [-0.105, 0.30, 0.3], [-0.095, -0.4]]), { where: (p, n) => p[2] < 0.1 && n[1] > 0.1 }));
  c.region('rear', cutter('top', rounded([[0.860, -0.4], [0.860, 0.430, 0.05], [1.30, 0.468, 0.4], [1.745, 0.500, 0.05], [1.775, -0.4]]), { where: (p, n) => n[1] > 0.1 && p[2] > 0.5 }));
  c.region('window', cutter('side', rounded([[-0.440, 0.962, 0.01], [-0.320, 1.046, 0.05], [-0.040, 1.180, 0.06], [0.250, 1.226, 0.2], [0.590, 1.214, 0.02], [0.570, 0.975, 0.02]]), { where: side }), { from: 'body' });
  c.region('quarter', cutter('side', rounded([[0.640, 0.978, 0.02], [0.660, 1.210, 0.02], [0.92, 1.160, 0.1], [1.170, 1.075, 0.04], [1.080, 0.990, 0.03]]), { where: side }), { from: 'body' });
  c.region('hidden', cutter('side', [[-2, 0.885], [-0.9, 0.900], [-0.6, 0.904], [0, 0.900], [0.8, 0.916], [1.4, 0.922], [2.6, 0.905], [2.6, 0], [-2, 0]], { where: () => true }));
  const looks = { body: PAINT, hidden: null, window: { look: TINT, to: 'glass' }, quarter: { look: TINT, to: 'glass' }, screen: { look: TINT, to: 'glass' }, rear: PANE };
  if (far) { c.settle({ error: 0.006, turn: 0.16, seam: 0.006, longest: 0.3, bend: 0.8, rough: ['hidden'] }).emit({ body }, { looks: { ...looks, window: PANE, quarter: PANE, screen: PANE }, seams: [['*', '*', flush, flush]] }); return c; }
  c.settle({ error: 0.0003, turn: 0.017, bend: 0.996, rough: ['hidden'] });
  c.emit({ body, glass }, { looks, seams: [['hidden', '*', flush, flush], [/window|screen|quarter|rear/, '*', inset({ drop: 0.0025, w: 0.005 }), gap({ w: 0.004, r: 0.002, depth: 0.012 })], ['*', 'open', flush], ['*', '*', gap()]] });
  return c;
}

/** Lamps, bars and bumpers at both ends, with the pipes along the sill, for one side. */
function fittings(s, h, c) {
  const by = (x, y, z) => (p) => add(p, [x, y, z]), nose = (x, y) => h.at('front', x, y)?.p[2] ?? -2.36, stern = (x, y) => h.at('rear', x, y)?.p[2] ?? 2.32;
  s.append(h.copy('grille', by(0, 0, 0.105), PIT)).append(h.copy('slot', by(0, 0, 0.075), PIT)).append(h.copy('tailhole', by(0, 0, -0.050), look(K.part, [0.02, 0.02, 0.021], 0.42, 0.5))).append(h.copy('gill', by(-0.028, 0, 0.010), BLACK));
  webbing(s, h, 'front', 'grille', [0, 0.455, 0.520, 0.700], MESH, { shift: [0, 0, 0.055], pitch: 0.031 });
  const row = (y, d) => Array.from({ length: 8 }, (_, i) => { const x = 0.001 + (i / 7) * 0.455; return { p: [x, y, nose(x, y) + d], n: [0, 0, -1] }; }); sweep(s, row(0.610, 0.030), bar(0.014, 0.010), CHROME, { caps: true });
  tube(s, [[0.462, 0.526, nose(0.462, 0.526) + 0.028], [0.462, 0.694, nose(0.462, 0.694) + 0.028]], 0.006, CHROME, { seg: 8 });
  for (const x of [0.555, 0.718]) { lampUnit(s, [x, 0.612, nose(x, 0.612) + 0.034], 0.066, GLASS, { dir: -1, ring: CHROME }); cylinder(s, [x, 0.612, nose(x, 0.612) + 0.036], [x, 0.612, nose(x, 0.612) + 0.10], 0.076, BLACK, { seg: 24 }); }
  // Tail lamps: three upright bars a side in a chrome frame.
  for (let k = 0; k < 3; k++) { const x = 0.420 + k * 0.150, z = stern(x, 0.755) - 0.040; box(s, [x, 0.755, z], [0.055, 0.066, 0.010], TAIL); for (const [a, b] of [[[-0.058, -0.069], [0.058, -0.069]], [[0.058, -0.069], [0.058, 0.069]], [[0.058, 0.069], [-0.058, 0.069]], [[-0.058, 0.069], [-0.058, -0.069]], [[0, -0.069], [0, 0.069]]]) tube(s, [[x + a[0], 0.755 + a[1], z + 0.011], [x + b[0], 0.755 + b[1], z + 0.011]], 0.0045, CHROME, { seg: 6 }); }
  bumper(s, h); sidePipe(s);
  wheelhouse(s, FRONT, ARCH_F + 0.004, 0.62, 0.90, { skin: h }); wheelhouse(s, REAR, ARCH_R + 0.004, 0.56, 0.925, { skin: h });
  // Bright edges: round the glass, along the gutter, round the arches.
  sweep(s, meeting(c, h, [-0.70, -0.66, -0.60, -0.50, -0.38, -0.2, 0, 0.2, 0.4, 0.6, 0.8, 1.0, 1.2, 1.4, 1.6, 1.75, 1.85], 0.05, 0.85), rod(0.005, 6), SEAL);
  sweep(s, c.trace('side', [[-0.40, 0.949], [-0.2, 0.953], [0.1, 0.958], [0.4, 0.962], [0.7, 0.966], [1.10, 0.972]]), bar(0.011, 0.006, 0.45), CHROME, { caps: true });
  flagMirror(s, [0.800, 0.915, -0.36], [0.905, 1.000, -0.33], { L: CHROME, arm: CHROME, size: [0.066, 0.046, 0.055], power: 2.3, blade: 0.022, thick: 0.008 });
  for (const z of [-2.17]) { const at = h.at('top', z, 0.50); cylinder(s, add(at.p, [0, -0.004, 0]), add(at.p, [0, 0.022, 0]), 0.008, CHROME, { seg: 10 }); cylinder(s, add(at.p, [0, -0.002, 0]), add(at.p, [0, 0.004, 0]), 0.022, CHROME, { seg: 16 }); }
}

/** Chrome blades that wrap round the corners. */
function bumper(s, h) {
  for (const [y, ends, sg, tall] of [[0.452, [[-2.29, 0], [-2.10, 0]], -1, 0.066], [0.560, [[2.29, 0], [2.06, 0]], 1, 0.070]]) {
    const plane = sg < 0 ? 'front' : 'rear', path = []; for (let i = 0; i <= 12; i++) { const x = 0.0005 + (i / 12) * 0.80, a = h.at(plane, x, y); if (a) path.push({ p: add(a.p, [0, 0, sg * 0.020]), n: [0, 0, sg] }); }
    const last = path.at(-1).p; for (const [z, k] of [[last[2] - sg * 0.022, 0.72], [last[2] - sg * 0.07, 0.94], [ends[1][0], 1]]) { const a = h.at('side', z, y); if (a) path.push({ p: add(a.p, [0.018, 0, 0]), n: [k, 0, sg * (1 - k)] }); }
    const t = new Soup(); sweep(t, path, [[-tall / 2, -0.012], [-tall / 2, 0.002], [-tall * 0.42, 0.012], [-tall * 0.18, 0.018], [tall * 0.18, 0.018], [tall * 0.42, 0.012], [tall / 2, 0.002], [tall / 2, -0.012]], CHROME, { caps: true }); s.append(t);
    box(s, [0.36, y, last[2] + sg * 0.025], [0.013, tall * 0.60, 0.008], CHROME);
  }
}
/** Four pipes from the wheel arch into one long barrel under the door. */
function sidePipe(s) {
  const y = 0.232, x = 0.930; for (let k = 0; k < 4; k++) tube(s, [[0.80, 0.33 + k * 0.012, -0.985 + k * 0.055], [0.89, 0.30, -0.93 + k * 0.055], [x + 0.012 * ((k % 2) * 2 - 1), y + 0.012 * (k > 1 ? 1 : -1), -0.80 + k * 0.05], [x, y, -0.60]], 0.020, POLISH, { seg: 10 });
  const barrel = lathe(new Soup(), [[-0.66, 0.030], [-0.63, 0.046], [-0.58, 0.054], [0.50, 0.054], [0.56, 0.046], [0.60, 0.038]].map(([z, r]) => [r, z]), CHROME, 26); barrel.transform(([z, a, b]) => [x + b, y + a, z], ([z, a, b]) => [b, a, z]); barrel.rewind(); s.append(barrel);
  // The perforated shield, and the mouth turned out in front of the rear wheel.
  for (let k = 0; k < 16; k++) box(s, [x + 0.0545, y + 0.004, -0.53 + k * 0.066], [0.002, 0.017, 0.020], BLACK); pipe(s, [[x, y, 0.58], [x + 0.004, y, 0.70], [x + 0.022, y, 0.80], [x + 0.060, y - 0.004, 0.885]], [0.037, 0.037, 0.038, 0.041], CHROME, { seg: 22, deep: 0.12, wall: 0.08 });
  for (const z of [-0.45, 0.42]) box(s, [x - 0.03, y + 0.05, z], [0.05, 0.012, 0.018], DARK_METAL);
}

/** The blower, its belt and the scoop on top. */
function blower(body) {
  const { z0, z1, y0, y1, x } = BLOWER, zm = (z0 + z1) / 2, len = z1 - z0;
  // Ribbed case: half round at the top, straight lower down.
  const ribs = 17, shape = (k) => [[-x * 0.92, y0], [-x * k, y0 + 0.06], [-x * k, y0 + 0.13], [-x * 0.93 * k, y0 + 0.185], [-x * 0.70 * k, y1 - 0.022], [-x * 0.52, y1], [x * 0.52, y1], [x * 0.70 * k, y1 - 0.022], [x * 0.93 * k, y0 + 0.185], [x * k, y0 + 0.13], [x * k, y0 + 0.06], [x * 0.92, y0]], rows = [];
  for (let i = 0; i < ribs; i++) for (const [t, k] of [[0.02, 0.955], [0.30, 1.03], [0.62, 1.03], [0.90, 0.955]]) rows.push(shape(k).map(([a, b]) => [a, b, z0 + ((i + t) / ribs) * len]));
  const t = new Soup(); loft(t, rows, POLISH, { closed: false }); const plate = shape(1.06), end = (z) => [plate.map(([a, b]) => [a, b, z]), plate.map(([a, b]) => [a * 0.02, (y0 + y1) / 2 + (b - (y0 + y1) / 2) * 0.02, z])];
  for (const [a, b] of [[z0 - 0.028, z0 + 0.004], [z1 - 0.004, z1 + 0.026]]) { loft(t, [plate.map(([p, q]) => [p, q, a]), plate.map(([p, q]) => [p, q, b])], ALLOY, {}); loft(t, end(a), ALLOY, {}); loft(t, end(b), ALLOY, {}); }
  body.append(face(t, [0, y0 + 0.10, zm]));
  // Snout, pulleys and the toothed belt between them.
  cylinder(body, [0, 0.945, z0 - 0.025], [0, 0.945, z0 - 0.085], 0.060, ALLOY, { seg: 28 });
  const zb = z0 - 0.112, wheel = (y, r) => { cylinder(body, [0, y, zb - 0.036], [0, y, zb + 0.036], r, POLISH, { seg: 36 }); cylinder(body, [0, y, zb - 0.044], [0, y, zb - 0.030], r * 0.80, DARK_METAL, { seg: 32 }); cylinder(body, [0, y, zb - 0.050], [0, y, zb - 0.030], r * 0.42, POLISH, { seg: 24 }); for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2; cylinder(body, [Math.cos(a) * r * 0.60, y + Math.sin(a) * r * 0.60, zb - 0.049], [Math.cos(a) * r * 0.60, y + Math.sin(a) * r * 0.60, zb - 0.03], 0.0055, STEEL, { seg: 8 }); } };
  wheel(0.955, 0.076); wheel(0.755, 0.066); cylinder(body, [0.093, 0.858, zb - 0.034], [0.093, 0.858, zb + 0.034], 0.028, ALLOY, { seg: 18 });
  const loop = []; for (let i = 0; i <= 14; i++) { const a = (i / 14) * Math.PI; loop.push([Math.cos(a) * 0.080, 0.955 + Math.sin(a) * 0.080]); } for (let i = 0; i <= 10; i++) { const a = Math.PI + (i / 10) * Math.PI; loop.push([Math.cos(a) * 0.070, 0.755 + Math.sin(a) * 0.070]); } loop.push(loop[0]);
  const belt = new Soup(); loft(belt, loop.map(([a, b]) => [[a, b, zb - 0.028], [a, b, zb + 0.028]]), RUBBER, {}); loft(belt, loop.map(([a, b]) => { const k = 0.955; const cy = b > 0.86 ? 0.955 : 0.755; return [[a * k, cy + (b - cy) * k, zb - 0.028], [a * k, cy + (b - cy) * k, zb + 0.028]]; }), RUBBER, { flip: true }); body.append(belt);
  scoop(body, y1);
  // The well: walls, heads with covers in the second colour, plug leads and hoses.
  const w = 0.30, a0 = -1.64, a1 = -0.86, wall = [[-w, 0.86], [-w, 0.58], [w, 0.58], [w, 0.86]]; loft(body, [wall.map(([p, q]) => [p, q, a0]), wall.map(([p, q]) => [p, q, a1])], PIT, {}); for (const z of [a0, a1]) loft(body, [[[-w, 0.86, z], [w, 0.86, z]], [[-w, 0.58, z], [w, 0.58, z]]], PIT, {});
  box(body, [0, 0.775, zm], [0.115, 0.03, len * 0.46], DARK_METAL);
  for (const sg of [-1, 1]) { tube(body, [[sg * 0.150, 0.79, z0 - 0.02], [sg * 0.156, 0.86, z0 + 0.06], [sg * 0.150, 0.98, z0 + 0.12], [sg * 0.10, 1.062, z0 + 0.13]], 0.0085, RED_HOSE, { seg: 8, caps: false }); tube(body, [[sg * 0.145, 0.80, z1 - 0.02], [sg * 0.152, 0.90, z1 - 0.06], [sg * 0.13, 1.01, z1 - 0.09], [sg * 0.09, 1.066, z1 - 0.10]], 0.007, STEEL, { seg: 8, caps: false }); }
}
/** Three round butterflies looking forward out of a polished scoop. */
function scoop(body, y) {
  const zc = -1.21, plate = new Soup(); box(plate, [0, y + 0.010, zc], [0.112, 0.010, 0.165], ALLOY); body.append(plate);
  const sec = (z, w, h, lift = 0) => { const n = 40, out = []; for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2, c = Math.cos(a), q = Math.sin(a); out.push([Math.sign(c) * Math.abs(c) ** 0.55 * w, y + 0.020 + lift + (h / 2) * (1 + Math.sign(q) * Math.abs(q) ** 0.62), z]); } return out; };
  const t = new Soup(); loft(t, [sec(-1.455, 0.178, 0.130, 0.012), sec(-1.462, 0.186, 0.139, 0.008), sec(-1.445, 0.190, 0.143, 0.006), sec(-1.38, 0.184, 0.143, 0.002), sec(-1.26, 0.162, 0.140), sec(-1.14, 0.142, 0.128), sec(-1.07, 0.128, 0.106), sec(-1.042, 0.112, 0.080, 0.004), sec(-1.034, 0.086, 0.050, 0.010), sec(-1.032, 0.002, 0.002, 0.03)], POLISH, {}); body.append(face(t, [0, y + 0.08, -1.24]));
  const inner = new Soup(); loft(inner, [sec(-1.455, 0.178, 0.130, 0.012), sec(-1.40, 0.172, 0.126, 0.013)], POLISH, { flip: true }); body.append(inner); loft(body, [sec(-1.424, 0.176, 0.129, 0.0125), sec(-1.424, 0.002, 0.002, 0.075)], look(K.accent, [0.9, 0.9, 0.9], 0.35, 0.3), {});
  for (const u of [-0.110, 0, 0.110]) { const p = [u, y + 0.097, -1.425]; const ring = lathe(new Soup(), [[0.050, 0.000], [0.051, 0.010], [0.047, 0.012], [0.045, 0.002]].map(([r, z]) => [r, z]), CHROME, 28); ring.transform(([f, a, b]) => [p[0] - b, p[1] + a, p[2] - f], ([f, a, b]) => [-b, a, -f]); ring.rewind(); body.append(ring); cylinder(body, [p[0], p[1], p[2] - 0.0005], [p[0], p[1], p[2] - 0.003], 0.046, DARK_METAL, { seg: 28 }); tube(body, [[u - 0.044, p[1], p[2] - 0.005], [u + 0.044, p[1], p[2] - 0.005]], 0.0035, CHROME, { seg: 6 }); }
}
/** Normals away from `c`, triangle winding to match. */
function face(s, c) { for (let i = 0; i < s.count; i++) { const d = (s.pos[i * 3] - c[0]) * s.nor[i * 3] + (s.pos[i * 3 + 1] - c[1]) * s.nor[i * 3 + 1] + (s.pos[i * 3 + 2] - c[2]) * s.nor[i * 3 + 2]; if (d < -0.012) for (let k = 0; k < 3; k++) s.nor[i * 3 + k] *= -1; } return s.rewind(); }

/** Louvres over the rear glass, badges, plates of the tail. */
function trimmings(body, h, c) {
  const list = []; for (let k = 0; k < 9; k++) { const z = 0.93 + k * 0.095, x = 0.425 + k * 0.0085, y = (u) => (c.at('top', z, u)?.p[1] ?? 1) + 0.022, pts = [-1, -0.65, 0, 0.65, 1].map((t) => [t * x, y(Math.abs(t * x) + 0.001), z]); for (let i = 0; i < pts.length - 1; i++) list.push([pts[i], pts[i + 1]]); }
  blades(body, list, SATIN, { chord: 0.082, thick: 0.006, lean: -0.10 });
  for (const x of [-0.30, 0.30]) tube(body, [0.87, 1.1, 1.3, 1.5, 1.74].map((z) => [x, c.at('top', z, Math.abs(x)).p[1] + 0.012, z]), 0.007, SATIN, { seg: 6 });
  lettering(body, 'ONI', (u, v) => ({ p: [u, 0.755 + v, (h.at('rear', Math.abs(u) + 0.001, 0.755 + v)?.p[2] ?? 2.3) - 0.040], n: [0, 0, 1] }), 0.082, CHROME, { weight: 0.19, slant: 0 });
  const n = h.at('front', 0.001, 0.610); sunBadge(body, add(n.p, [-0.001, 0, 0.010]), [0, 0, -1], 0.040);
  const cap = h.at('front', 0.001, 0.61); void cap; box(body, [0, 0.385, 1.93], [0.42, 0.06, 0.20], DARK); cylinder(body, [0, 0.33, 1.27], [0, 0.33, 1.60], 0.13, DARK_METAL, { seg: 20 }); cylinder(body, [-0.6, 0.355, 1.40], [0.6, 0.355, 1.40], 0.05, DARK_METAL, { seg: 14 });
}

/** The far level from the same lines. */
function farShell() {
  const s = new Soup(), h = hull(s, true); canopy(s, null, true); const { z0, z1, y1 } = BLOWER; box(s, [0, 0.94, (z0 + z1) / 2], [0.128, 0.11, 0.21], POLISH); box(s, [0, y1 + 0.085, -1.25], [0.165, 0.065, 0.20], POLISH); box(s, [0, y1 + 0.085, -1.452], [0.150, 0.050, 0.004], ACCENT); box(s, [0, 0.86, z0 - 0.112], [0.075, 0.15, 0.03], RUBBER);
  bothSides(s, (t) => { for (const [c, r, x0, x1] of [[FRONT, ARCH_F, 0.62, 0.90], [REAR, ARCH_R, 0.56, 0.925]]) wheelhouse(t, c, r, x0, x1, { seg: 8, skin: h }); box(t, [0.930, 0.232, 0.05], [0.05, 0.05, 0.72], CHROME); box(t, [0.57, 0.755, 2.285], [0.205, 0.066, 0.012], TAIL); for (const x of [0.555, 0.718]) box(t, [x, 0.612, -2.345], [0.060, 0.060, 0.010], GLASS); box(t, [0.44, 0.452, -2.33], [0.44, 0.033, 0.02], CHROME); box(t, [0.46, 0.560, 2.31], [0.46, 0.035, 0.02], CHROME); return t; });
  return simplify(s, 5000, { error: 0.05 });
}

export const muscle = {
  id: 'muscle', lods: [76000, 17000, 4800], wheelTris: 100, tyre: 'letters', rim2: 220, curve: 0, defines: ['LINED'], aoRays: 64, colourBits: 8, credit: 'Modelled for this game',
  livery: {
    box: [1.03, 2.44, 0.2, 1.36],
    design(l) {
      for (const v of [l.top, l.rear]) { const e = v === l.top ? [-2.44, 2.44] : null; for (const sg of [-1, 1]) if (e) v.line([[e[0], sg * 0.150], [e[1], sg * 0.150]], 0.190, '#ff0000').line([[e[0], sg * 0.268], [e[1], sg * 0.268]], 0.014, '#ff0000'); }
      l.sides((v) => { v.poly([[-0.93, 0.742], [0.95, 0.795], [1.72, 0.880], [2.36, 0.895], [2.36, 0.868], [1.70, 0.850], [0.95, 0.745], [-0.93, 0.700]], '#ff0000').text([1.98, 0.735], 0.085, 'ONI 69', '#ff0000', { skew: 10 }); });
    },
  },
  model(ctx) {
    const { shape: sh, soups } = ctx;
    for (const [end, R, w, bead, dish] of [['F', sh.radiusFront, sh.tyreFront, 0.212, 0.045], ['R', sh.radiusRear, sh.tyreRear, 0.216, 0.135]]) { soups[`rim${end}`] = forgedRim(bead, w * 0.95, { design: 'star', spokes: 5, dish, width: 0.066, deep: 0.042, face: POLISH, edge: CHROME, barrel: POLISH, nut: CHROME }); ctx.farRim = { ...ctx.farRim, [end]: farRim(bead, w * 0.95, { dish, spokes: 5, width: 0.068, face: POLISH, edge: CHROME }) }; soups[`tyre${end}`] = turnedTyre(R, w, bead, { round: 0.13, bulge: 0.09, seg: 72 }); }
  },
  extra(ctx) {
    const { body, glass, soups, wheel } = ctx; ctx.caliper = caliper(wheel.F.R, rimSpan(soups.rimF), [0.30, 0.31, 0.33]);
    const h = hull(body), c = canopy(body, glass), count = (n) => process.env.KIT_STATS && console.log(n, body.tris); count('skins');
    bothSides(body, (s) => { fittings(s, h, c); return s; }); count('sides');
const swipe = (list, sg) => c.trace('top', list).map(({ p, n }) => ({ p: [p[0] * sg, p[1], p[2]], n: [n[0] * sg, n[1], n[2]] })), row = [[-0.665, 0.08], [-0.655, 0.18], [-0.640, 0.30], [-0.615, 0.44]];
    wiper(body, swipe(row, 1), [0.08, 0.935, -0.745]); wiper(body, swipe([...row].reverse(), -1), [-0.44, 0.935, -0.715]);
    blower(body); trimmings(body, h, c); count('engine');
    cabin(body, { x: 0.36, floor: 0.27, eye: [1.045, 0.32], half: spline([[-0.6, 0.62], [-0.3, 0.68], [0, 0.71], [0.7, 0.70]]), front: -0.56, back: 0.70, dash: [0.865, -0.24], belt: 0.900, recline: 0.38 });
    count('cabin'); ctx.farBody = farShell(); count(`far ${ctx.farBody.tris}, shell`); muscle.lods = [Math.ceil(body.tris) + 1, 14500, 4600]; void flow;
  },
};
