// The road and dirt cars added in update 4: coupe, hatch, desert buggy and monster van.
import { appendPrim, KIND as P, look, Soup, splitBy, splitLoose } from './build-cars-mesh.mjs';
import { ALLOY, BLACK, CHROME, coilover, driver, HEAD, loft, pipe, raceRim, RUBBER, seat, SMOKED, STEEL, steeringWheel, turnedTyre } from './build-cars-kit.mjs';
import { ACCENT, BLACK as INK, WHITE } from './build-cars-livery.mjs';
import { axleWeights } from './build-cars-monster.mjs';
import { box, cylinder, ellipsoid, roundLamp, tube } from './build-cars-parts.mjs';
import { caliper, rimSpan } from './build-cars-caliper.mjs';

const has = (s, ...words) => words.some((w) => s.includes(w));
const SEAT = look(P.interior, [0.03, 0.028, 0.027], 0.7, 0), DASH = look(P.interior, [0.014, 0.014, 0.015], 0.75, 0);
export const beadOf = (rim) => { const b = rim.bounds(); return Math.max(b.hi[1] - b.lo[1], b.hi[2] - b.lo[2]) / 2; };
/** Swaps the source's low-poly tyres for turned ones of the same size. */
export function newTyres(ctx, opts = {}) {
  for (const end of ['F', 'R']) if (ctx.soups[`rim${end}`].tris) ctx.soups[`tyre${end}`] = turnedTyre(ctx.wheel[end].R, ctx.wheel[end].width, beadOf(ctx.soups[`rim${end}`]), opts);
}

// --- Coupe: 1970 grand tourer, "Sanremo '70" by Daniel Zhabotinsky (CC BY). -------------------------
export const coupe = {
  id: 'coupe', file: '101.glb', forward: [-1, 0, 0], up: [0, 1, 0], wheelFront: 'FR', wheelRear: 'RR', curve: 0.8, wheelCurve: 0.8, wheelTris: 5200,
  credit: "Sanremo '70 by Daniel Zhabotinsky, CC BY 4.0", lods: [72000, 16000, 4300], tyre: 'letters', defines: ['CLASSIC'],
  role(it) {
    if (it.mat === 'tire') return 'tyre';
    if (it.mat === 'material') return 'rim';
    return it.mat === 'glass' ? 'glass' : 'body';
  },
  look(it) {
    switch (it.mat) {
      case 'body': return look(P.paint, [1, 1, 1], 0.28, 0.6);
      case 'chrome': return look(P.part, [1, 1, 1], 0.1, 1, { texWeight: 0.7 });
      case 'plastic': return look(P.part, [1, 1, 1], 0.4, 0.2, { texWeight: 1.1 });
      case 'light': return look(P.head, [1, 1, 1], 0.1, 0, { texWeight: 1.5, orm: false });
      case 'void': return DASH;
      case 'Material_1402': return look(P.part, [0.16, 0.16, 0.165], 0.6, 0.3, { bake: true });
      case 'material': return look(P.part, [0.72, 0.73, 0.75], 0.24, 1, { bake: true });
      case 'glass': return look(P.part, [0.02, 0.02, 0.02], 0.05, 0);
      default: return BLACK;
    }
  },
  triLook(p, n, L) { return L.kind === P.head && p[2] > 0 ? { ...L, kind: P.tail } : L; },
  extra(ctx) {
    const { body, wheel, soups } = ctx;
    ctx.caliper = caliper(wheel.F.R, rimSpan(soups.rimF), [0.35, 0.34, 0.33]);
    const bead = beadOf(soups.rimF); soups.rimF = raceRim(bead, wheel.F.width, { spokes: 5, dish: 0.03, face: look(P.part, [0.20, 0.20, 0.21], 0.38, 0.8), lip: ALLOY, spokeW: 0.062, hub: 0.062, taper: 0.8, nut: CHROME }); soups.rimR = soups.rimF.clone();
    newTyres(ctx, { round: 0.2, bulge: 0.07 });
    const eye = [-0.36, 0.985, 0.28];
    seat(body, [-0.36, 0.2, 0.28], SEAT); seat(body, [0.36, 0.2, 0.28], SEAT);
    steeringWheel(body, [-0.36, 0.72, -0.2], 0.18, 0.4, look(P.interior, [0.12, 0.045, 0.015], 0.35, 0), { spokeLook: CHROME });
    driver(body, eye, { recline: 0.32, wheel: [-0.36, 0.72, -0.18], size: 0.94, suit: [0.16, 0.05, 0.03] });
  },
  livery: {
    box: [0.95, 2.35, 0.1, 1.4],
    design(l) {
      l.sides((v) => {
        v.line([[-2.2, 0.345], [2.2, 0.345]], 0.022, ACCENT); v.line([[-2.2, 0.31], [2.2, 0.31]], 0.006, WHITE);
        v.text([0.62, 0.45], 0.07, 'Ginza', WHITE, { font: 'hand', skew: 8 });
      });
      for (const x of [0.26, 0.40]) l.top.line([[-2.35, x], [2.35, x]], x < 0.3 ? 0.09 : 0.02, ACCENT);
      l.rear.text([0.2, 0.86], 0.04, 'GINZA 70', WHITE, { font: 'plain', spacing: 12 });
    },
  },
};

// --- Hatch: 1989 four wheel drive turbo, "Asti Stradale '89" by Daniel Zhabotinsky (CC BY). ----------
export const hatch = {
  id: 'hatch', file: '117.glb', forward: [-1, 0, 0], up: [0, 1, 0], wheelFront: 'RR', wheelRear: 'RR', curve: 0.8, wheelCurve: 0.8, wheelTris: 5200,
  credit: "Asti Stradale '89 by Daniel Zhabotinsky, CC BY 4.0", lods: [72000, 16000, 4300], tyre: 'letters', sampleTex: true,
  role(it) {
    if (has(it.mat, 'BADGES', 'Numberplates')) return 'skip';
    if (it.mat === 'wp_tire_01') return 'tyre';
    if (it.mat === 'RS8_Rally_rim') return 'rim';
    return it.mat === 'UCB_GLASS_CLEAN' ? 'glass' : 'body';
  },
  look(it) {
    const n = it.name;
    switch (it.mat) {
      case 'body': return look(P.paint, [1, 1, 1], 0.28, 0.5);
      case 'krmlgtbdy85_headlights': return look(has(n, 'Brake') ? P.tail : has(n, 'Turn') ? P.signal : has(n, 'Reverse') ? P.part : P.head, [1, 1, 1], 0.12, 0, { texWeight: 1.6, orm: false });
      case 'UCB_BOTTOM': return look(P.part, [1, 1, 1], 0.5, 0.2, { texWeight: has(n, 'Grill', 'bumper', 'Taillights') ? 1.1 : 0.9 });
      case 'UCB_Interior_1Gen_DIf': return look(P.interior, [1, 1, 1], 0.7, 0, { texWeight: 0.7 });
      case 'RS8_Rally_rim': return look(P.part, [0.72, 0.72, 0.70], 0.35, 0.1);
      case 'UCB_GLASS_CLEAN': return look(P.part, [0.02, 0.02, 0.02], 0.05, 0);
      default: return BLACK;
    }
  },
  /** The red frame round the source's grille belongs to a real badge: it turns black. */
  triLook(p, n, L, it, ctx, rgb) {
    if (has(it.name, 'Grill') && rgb && rgb[0] > 0.3 && rgb[0] > rgb[1] * 1.6) return { ...BLACK, tex: false };
    return L;
  },
  extra(ctx) {
    const { body, wheel, soups } = ctx;
    ctx.caliper = caliper(wheel.F.R, rimSpan(soups.rimF), [0.7, 0.5, 0.04]);
    newTyres(ctx, { round: 0.17 });
    // A plain slatted grille in place of the source's divided one, whose outline belongs to a real make.
    const slat = look(P.part, [0.045, 0.045, 0.047], 0.35, 0.4), face = -1.985;
    box(body, [0, 0.705, face + 0.012], [0.345, 0.098, 0.012], look(P.part, [0.008, 0.008, 0.009], 0.6, 0));
    for (let k = -3; k <= 3; k++) box(body, [0, 0.705 + k * 0.026, face - 0.004], [0.335, 0.004, 0.009], slat);
    for (const x of [-0.341, 0.341]) box(body, [x, 0.705, face - 0.004], [0.006, 0.098, 0.012], slat);
    driver(body, [-0.34, 1.04, 0.17], { recline: 0.22, wheel: [-0.34, 0.8, -0.26], size: 0.94, suit: [0.45, 0.45, 0.43] });
  },
  livery: {
    box: [1.0, 2.1, 0.1, 1.45],
    design(l) {
      l.sides((v) => {
        v.poly([[-0.25, 0.1], [0.55, 0.1], [2.1, 1.05], [2.1, 1.45], [1.55, 1.45]], ACCENT);
        v.poly([[-0.42, 0.1], [-0.31, 0.1], [1.50, 1.45], [1.40, 1.45]], WHITE);
        v.poly([[-1.95, 0.1], [2.1, 0.1], [2.1, 0.32], [-1.95, 0.30]], INK);
        v.poly([[-0.52, 0.46], [-0.02, 0.46], [-0.02, 0.82], [-0.52, 0.82]], WHITE); v.text([-0.27, 0.62], 0.21, '89', INK, { font: 'block', skew: 6 }); v.text([-0.27, 0.785], 0.026, 'KOI CLUTCHES', INK, { font: 'plain' });
        v.text([-0.05, 0.215], 0.075, 'RAIJIN BATTERIES', WHITE, { font: 'block', skew: 10 });
        v.text([-1.33, 0.755], 0.055, 'TANUKI', WHITE, { font: 'block', skew: 10, outline: [INK, 14] }); v.text([0.70, 0.42], 0.065, 'KITSUNE', INK, { font: 'poster', skew: 12 });
      });
      l.top.poly([[0.5, -1.0], [1.1, -1.0], [2.1, 0.2], [2.1, 1.0], [1.8, 1.0]], ACCENT); l.top.poly([[0.32, -1.0], [0.42, -1.0], [1.72, 1.0], [1.62, 1.0]], WHITE);
      l.top.poly([[0.05, -0.3], [0.65, -0.3], [0.65, 0.3], [0.05, 0.3]], WHITE); l.top.text([0.35, 0], 0.34, '89', INK, { dir: 'back' });
      l.top.text([0.86, 0], 0.07, 'OKAMI ENERGY', INK, { dir: 'back' });
      l.rear.text([0, 0.62], 0.055, 'KITSUNE TURBO', WHITE, { font: 'block', skew: 10, outline: [INK, 10] });
    },
  },
};

// --- Van: the "Lunchbox Van" monster truck by Jorma Rysky (CC BY). -----------------------------------
const redness = ([r, g, b]) => r - Math.max(g, b);
/** Red paint becomes a light grey that keeps its shading, ready for the player's colour. */
function unred(r, g, b) { const v = Math.max(r, g, b); return redness([r, g, b]) > 0.16 ? [0.45 + 0.62 * v, 0.45 + 0.62 * v, 0.45 + 0.62 * v] : [v * 0.98, v * 0.98, v]; }
/** The purple cast of the hand-painted greys goes. */
function neutral(r, g, b) { const v = 0.3 * r + 0.5 * g + 0.2 * b; return [v, v, v * 1.02]; }
export const van = {
  id: 'van', file: '151.glb', forward: [0, 0, 1], up: [0, 1, 0], wheelFront: 'RR', wheelRear: 'RR', curve: 0.6, wheelCurve: 0.5, sampleTex: true,
  credit: '[Monster Truck Game] Lunchbox Van by Jorma Rysky, CC BY 4.0', lods: [70000, 16000, 4600], aoReach: 0.9, wheelTris: 7000, rim2: 220, tyre2: 300, disc: false, exactRadius: true, atlasScale: 1,
  prepare(items) {
    const out = [];
    for (const it of items) if (has(it.name, 'AxlesOne')) for (const part of splitBy(it, (c) => (c[2] > 0.17 ? 'F' : 'R'))) out.push({ ...part, axle: part.key }); else out.push(it);
    return out;
  },
  role(it) { return has(it.name, 'Tire') ? 'tyre' : it.axle ? 'axle' : 'body'; },
  look(it) {
    if (has(it.name, 'Tire')) return look(P.part, [0.8, 0.8, 0.8], 0.85, 0, { texWeight: 1, orm: false, filter: neutral });
    if (it.axle) return look(P.part, [1, 1, 1], 0.42, 0.5, { texWeight: 0.8, orm: false });
    if (it.mat === 'Interior') return look(P.interior, [0.10, 0.06, 0.03], 0.75, 0, { tex: false });
    return look(P.part, [1, 1, 1], 0.4, 0.4, { texWeight: it.mat === 'Body' ? 1.2 : 0.7, orm: false });
  },
  triLook(p, n, L, it, ctx, rgb) {
    if (!rgb || it.axle || L.kind !== P.part || has(it.name, 'Tire')) return L;
    const red = redness(rgb) > 0.16;
    if (it.mat !== 'Body') return red ? { ...L, kind: P.accent, r: 0.33, m: 0.3, filter: unred } : L;
    // Rear and side glass is painted near black in the source.
    if (Math.max(...rgb) < 0.2 && p[1] > 2.6) return { ...SMOKED, tex: false };
    if (red) return { ...L, kind: P.paint, r: 0.3, m: 0.5, filter: unred };
    return { ...L, filter: neutral, r: 0.2, m: 0.9 };
  },
  splitWheel(it, local, lk, textures, rim, tyre, opts) {
    const all = appendPrim(new Soup(), it, local, lk, textures, opts), b = all.bounds(), R = (b.hi[1] - b.lo[1]) / 2, r = (i) => Math.hypot(all.pos[i * 3 + 1], all.pos[i * 3 + 2]), inner = (a, c, d) => (r(a) + r(c) + r(d)) / 3 < R * 0.5;
    const metal = all.filter(inner); for (let i = 0; i < metal.count; i++) { metal.mat[i * 4 + 1] = 0.22; metal.mat[i * 4 + 2] = 1; }
    rim.append(metal); tyre.append(all.filter((a, c, d) => !inner(a, c, d)));
  },
  custom(it, ctx) {
    if (it.role !== 'axle') return false;
    const key = `axle${it.axle}0`; ctx.parts ??= {}; ctx.parts[key] ??= new Soup();
    appendPrim(ctx.parts[key], it, ctx.xf, van.look(it), ctx.textures, {}); return true;
  },
  extra(ctx) {
    const { shape, wheel, parts, body } = ctx;
    axleWeights(parts.axleF0, wheel.F.R, -shape.frontAxle); axleWeights(parts.axleR0, wheel.R.R, shape.rearAxle); ctx.axles = [parts.axleF0, parts.axleR0];
    driver(body, [-0.5, 3.18, -1.18], { recline: 0.05, wheel: [-0.5, 2.78, -1.62], size: 1.25, suit: [0.5, 0.12, 0.04] });
    steeringWheel(body, [-0.5, 2.78, -1.64], 0.24, 0.9);
    // The source has holes where the front glass goes.
    const pane = look(P.part, [0.02, 0.02, 0.02], 0.05, 0), row = (y, z, w) => Array.from({ length: 13 }, (_, i) => { const t = i / 6 - 1; return [t * w, y, z + 0.05 * t ** 4]; });
    loft(ctx.glass, [row(3.075, -2.025, 0.835), row(3.39, -1.79, 0.77), row(3.71, -1.52, 0.70)], pane, {});
    for (const sg of [-1, 1]) loft(ctx.glass, [[-1.96, -0.80, 3.06], [-1.62, -0.80, 3.36], [-1.24, -0.80, 3.66]].map(([z0, z1, y]) => [z0, z1].map((z) => [sg * (0.972 - (y - 3.06) * 0.12), y, z])), pane, { flip: sg < 0 });
    const bowl = look(P.part, [0.03, 0.03, 0.032], 0.4, 0.4);
    for (const x of [-0.635, 0.635]) roundLamp(body, [x, 2.475, -2.475], [0, 0, -1], 0.125, 0.09, bowl, CHROME, HEAD, 30);
  },
  livery: {
    box: [1.3, 3.1, 1.6, 3.9],
    design(l) {
      l.sides((v) => {
        // A sun with rays behind a big round face: the daruma.
        v.disc([1.62, 3.05], 0.46, WHITE); v.disc([1.62, 3.05], 0.40, ACCENT); v.disc([1.62, 2.99], 0.27, WHITE);
        for (const sg of [-1, 1]) { v.disc([1.62 + sg * 0.12, 3.03], 0.075, INK); v.disc([1.62 + sg * 0.12, 3.03], 0.05, WHITE); v.disc([1.62 + sg * 0.115, 3.03], 0.024, INK); v.line([[1.62 + sg * 0.03, 3.12], [1.62 + sg * 0.12, 3.17], [1.62 + sg * 0.23, 3.13]], 0.03, INK, { curve: true }); }
        v.line([[1.53, 2.86], [1.62, 2.835], [1.71, 2.86]], 0.02, INK, { curve: true });
        v.text([0.33, 3.17], 0.29, 'DARUMA', WHITE, { font: 'poster', skew: 10, outline: [INK, 9] }); v.text([0.33, 2.87], 0.082, 'FALLS SEVEN, STANDS EIGHT', WHITE, { font: 'plain', skew: 8 });
        for (let k = 0; k < 3; k++) v.poly([[1.98 + k * 0.17, 2.72], [2.07 + k * 0.17, 2.72], [2.31 + k * 0.17, 3.5], [2.22 + k * 0.17, 3.5]], k % 2 ? WHITE : ACCENT);
      });
      l.rear.text([0, 2.62], 0.15, 'DARUMA', WHITE, { font: 'poster', skew: 8, outline: [INK, 8] });
      l.top.disc([0.5, 0], 0.7, WHITE); l.top.disc([0.5, 0], 0.62, ACCENT); l.top.text([0.5, 0], 0.5, '8', WHITE, { dir: 'back' });
    },
  },
};

// --- Buggy: 'Dune Buggy "jump"' by XP_Frost (CC BY). One mesh in the source, taken apart here. ---------
export const buggy = {
  id: 'buggy', file: '215.glb', forward: [0, 0, 1], up: [0, 1, 0], wheelFront: 'FR', wheelRear: 'RR', curve: 0.35, sampleTex: true,
  credit: 'Dune Buggy "jump" by XP_Frost, CC BY 4.0', placed: true, lods: [66000, 16000, 4600], wheelTris: 4600, tyre2: 200, aoReach: 0.22, aoColour: 0.3,
  prepare: (items) => items.flatMap((it) => splitLoose(it, 1e3)),
  role(it) {
    const [x, , z] = it.centre, end = z > 0 ? 170 : -159, wheelX = z > 0 ? 160 : 208, out = Math.abs(Math.abs(x + 19.5) - wheelX);
    if (it.tris === 2736) return 'tyre';
    if (Math.abs(z - end) < 70 && out < 14 && it.size[0] < 30 && it.size[1] < 90 && it.size[2] < 90) return 'rim'; // rim and hub
    return Math.abs(z - end) < 24 && Math.abs(it.centre[1] - 5) < 6 && Math.abs(x + 19.5) > 180 && it.size[0] < 24 ? 'rim' : 'body';
  },
  look(it) {
    if (it.role === 'tyre') return look(P.part, [1, 1, 1], 0.88, 0, { texWeight: 1, orm: false, filter: dusty });
    if (it.role === 'rim') return look(P.part, [0.5, 0.5, 0.52], 0.35, 1, { tex: false });
    return look(P.part, [1, 1, 1], 0.45, 0.6, { texWeight: 1 });
  },
  /** Rusty panels become painted ones; tubes stay metal with the wear of the source. */
  triLook(p, n, L, it, ctx, rgb) {
    if (it.role !== 'body' || !rgb) return L;
    if (it.tris === 522 || it.tris === 568) return look(P.paint, [1, 1, 1], 0.32, 0.35, { tex: false });
    if (it.tris === 2032) return { ...POWDER, tex: false };
    return L;
  },
  extra(ctx) {
    const { body, wheel, soups, W, shape } = ctx, mid = (a, b, t) => a + (b - a) * t;
    // The source is as wide as a truck: the cabin is slimmed, and the arms shorten until they meet the wheels again.
    const inner = 0.9, slim = 0.70, reach = (z) => mid((shape.trackFront - inner * slim) / (Math.abs(W.FR.c[0]) - inner), (shape.trackRear - inner * slim) / (Math.abs(W.RR.c[0]) - inner), Math.max(0, Math.min(1, z + 0.5)));
    body.transform(([x, y, z]) => { const a = Math.abs(x); return [Math.sign(x) * (a < inner ? a * slim : inner * slim + (a - inner) * reach(z)), y * 0.80, z]; }, ([x, y, z]) => [x / slim, y / 0.8, z]);
    ctx.caliper = caliper(wheel.F.R, rimSpan(soups.rimF), [0.6, 0.1, 0.02]);
    const eye = [0.29, 1.12, 0.52];
    driver(body, eye, { recline: 0.3, wheel: [0.29, 0.80, 0.02], size: 0.95, suit: [0.5, 0.42, 0.28], legs: true });
    // Round lamps on the nose and a bar of four on the roof, tail lamps, a whip with a flag.
    const shell = look(P.part, [0.02, 0.02, 0.022], 0.4, 0.3);
    for (const x of [-0.36, -0.12, 0.12, 0.36]) roundLamp(body, [x, 1.50, 0.02], [0, 0, -1], 0.075, 0.06, shell, CHROME, HEAD, 24);
    for (const x of [-0.47, 0.47]) box(body, [x, 0.98, 1.72], [0.05, 0.03, 0.012], look(P.tail, [0.35, 0.01, 0.008], 0.15, 0));
    tube(body, [[-0.5, 1.0, 1.55], [-0.52, 1.55, 1.60], [-0.53, 1.86, 1.70]], [0.006, 0.004, 0.003], BLACK, { seg: 6 });
    plateFlag(body);
    for (const x of [-0.19, 0.19]) roundLamp(body, [x, 0.93, -2.035], [0, 0, -1], 0.085, 0.07, shell, CHROME, HEAD, 26);
    pipe(body, [[0.40, 1.47, 1.90], [0.40, 1.50, 2.02], [0.40, 1.52, 2.19]], 0.088, STEEL, { seg: 24 });
    // A folded guard under the engine, held by two rows of bolts.
    const guard = look(P.part, [0.05, 0.05, 0.052], 0.5, 0.7), fold = [[0.86, 1.835], [0.80, 1.845], [0.52, 1.685], [0.47, 1.62]];
    loft(body, fold.map(([y, z]) => [-0.37, -0.355, 0.355, 0.37].map((x) => [x, y, z - (Math.abs(x) > 0.36 ? 0.03 : 0)])), guard, { flip: false });
    for (const x of [-0.31, -0.10, 0.10, 0.31]) for (const [y, z] of [[0.775, 1.835], [0.55, 1.706]]) ellipsoid(body, [x, y, z], [0.013, 0.013, 0.008], CHROME, { seg: 8, rows: 5 });
  },
  livery: {
    box: [0.75, 1.95, 0.25, 1.55],
    design(l) {
      l.sides((v) => {
        v.poly([[-1.95, 0.25], [1.95, 0.25], [1.95, 0.52], [0.2, 0.50], [-1.95, 0.66]], ACCENT); v.poly([[-1.95, 0.66], [0.2, 0.50], [1.95, 0.52], [1.95, 0.545], [0.2, 0.53], [-1.95, 0.70]], WHITE);
        v.poly([[-0.66, 0.56], [-0.26, 0.56], [-0.26, 0.87], [-0.66, 0.87]], WHITE); v.text([-0.46, 0.715], 0.24, '7', INK, { font: 'block' }); v.text([-1.25, 0.80], 0.07, 'STAG BEETLE', WHITE, { font: 'block', skew: 8, outline: [INK, 9] }); v.text([-1.2, 0.46], 0.06, 'SUNA RUNNER', WHITE, { font: 'poster', skew: 8 });
      });
      l.top.poly([[-1.6, -0.2], [-1.12, -0.2], [-1.12, 0.2], [-1.6, 0.2]], WHITE); l.top.text([-1.36, 0], 0.32, '7', INK, { dir: 'back' }); for (const x of [-0.42, 0.42]) l.top.line([[-1.95, x], [1.95, x]], 0.1, ACCENT);
      l.rear.text([0, 0.80], 0.09, 'SUNA', WHITE, { font: 'poster', skew: 8, outline: [INK, 8] }); l.front.text([0, 0.62], 0.11, '7', WHITE, { font: 'block', outline: [INK, 8] });
    },
  },
};
function plateFlag(s) { for (const L of [look(P.accent, [1, 1, 1], 0.8, 0)]) box(s, [-0.53, 1.77, 1.79], [0.002, 0.065, 0.10], L, { pitch: 0.08 }); }
const POWDER = look(P.accent, [1, 1, 1], 0.38, 0.2);
/** Mud and rust in the tyre picture fade to plain worn rubber. */
function dusty(r, g, b) { const v = (r + g + b) / 3; return [v * 0.55 + r * 0.12, v * 0.55 + g * 0.1, v * 0.55 + b * 0.08]; }
export const ROAD = [coupe, hatch, van, buggy];
