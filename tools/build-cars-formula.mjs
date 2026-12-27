// Single-seaters: two from around 2000 and 2008 (sources by Dahie, CC BY) and the newest car, rebuilt from the shell of
// "Formula 1 Car" by Steven Samuel (CC BY) with its own nose, wings, floor, sidepods and wheel covers.
import { caliper, rimSpan } from './build-cars-caliper.mjs';
import { ACCENT, BLACK, bothSides, CARBON, DARK_METAL, driver, foil, loft, PAINT, pipe, plate, raceRim, sheet, STEEL, sweptFoil, TAIL, turnedTyre, wheelCover, wing } from './build-cars-kit.mjs';
import { ACCENT as RED, BLACK as INK, smooth, WHITE } from './build-cars-livery.mjs';
import { appendPrim, KIND as P, look, Soup, splitBy } from './build-cars-mesh.mjs';
import { box, cylinder } from './build-cars-parts.mjs';

const has = (s, ...w) => w.some((x) => s.includes(x));
const beadOf = (rim) => { const b = rim.bounds(); return Math.max(b.hi[1] - b.lo[1], b.hi[2] - b.lo[2]) / 2; };
const MAGNESIUM = look(P.part, [0.30, 0.29, 0.27], 0.34, 0.95), SUIT = [0.62, 0.62, 0.6];

/** Where the printed sidewall starts, as a share of the tyre's radius. */
const RIM_SHARE = 0.60;
/** Inside the rim's lip is metal; the printed sidewall outside it is dropped for a turned tyre. */
function splitFormulaWheel(it, local, lk, textures, rim, tyre, opts) {
  const all = appendPrim(new Soup(), it, local, { ...lk, tex: false }, textures, opts); if (!all.tris) return;
  const b = all.bounds(), R = (b.hi[1] - b.lo[1]) / 2, r = (i) => Math.hypot(all.pos[i * 3 + 1], all.pos[i * 3 + 2]);
  if (it.mat.startsWith('tyre_tread')) { tyre.append(all); return; }
  const metal = all.filter((a, c, d) => Math.max(r(a), r(c), r(d)) < R * RIM_SHARE);
  const L = MAGNESIUM; for (let i = 0; i < metal.count; i++) { metal.col.splice(i * 3, 3, ...L.c); metal.mat.splice(i * 4, 4, 0, L.r, L.m, 1); }
  rim.append(metal);
}

/** Tyres with four grooves, a driver, a camera pod mark and the rain light, shared by both older cars. */
function dress(ctx, { eye, wheelAt, size = 0.9, recline = 0.85 }) {
  const { body, wheel, soups } = ctx;
  ctx.caliper = caliper(wheel.F.R, rimSpan(soups.rimF), [0.55, 0.42, 0.05]);
  for (const end of ['F', 'R']) soups[`tyre${end}`] = turnedTyre(wheel[end].R, wheel[end].width, beadOf(soups[`rim${end}`]), { round: 0.16, bulge: 0.08, seg: 80 });
  driver(body, eye, { recline, wheel: wheelAt, size, suit: SUIT });
}

// --- Raijin V10: about 2000, "RaceCar RC-10 (Re-imagined model)" by Dahie. ---------------------------
export const fv10 = {
  id: 'fv10', file: '183.glb', forward: [0, 0, 1], up: [0, 1, 0], wheelFront: 'FR', wheelRear: 'RR', curve: 0.75, clearance: 0.034, fitWidth: true, lods: [76000, 17000, 4800], wheelTris: 6500, tyre: 'groove',
  credit: 'RaceCar RC-10 (Re-imagined model) by Dahie, CC BY 4.0', rim2: 200,
  prepare: (items) => items.flatMap((it) => (has(it.name, 'Object_40', 'Object_41', 'Object_42') ? splitBy(it, (c) => (c[0] > 0 ? 'L' : 'R')) : [it])),
  role(it) {
    if (it.mat.startsWith('tyre')) return 'tyre';
    if (it.mat.startsWith('cockpit.')) return 'rim';
    if (has(it.name, 'Object_48', 'Object_70', 'Object_74', 'Object_80')) return 'skip'; // loose panels and a steering wheel with 22,000 triangles
    return 'body';
  },
  ratio: (it) => (it.mat.startsWith('tyre.') || it.mat === 'tyre' ? 0.55 : has(it.name, 'Object_13', 'Object_14') ? 0.25 : 1),
  splitWheel: splitFormulaWheel,
  look(it) {
    const m = it.mat;
    if (m.startsWith('tyre') || m.startsWith('cockpit.')) return { ...MAGNESIUM, tex: false };
    if (m.startsWith('carbody')) return { ...PAINT, tex: false };
    if (m.startsWith('carbfbd') || m === 'suspension') return { ...CARBON, tex: false };
    if (m === 'plank') return look(P.part, [0.09, 0.05, 0.025], 0.7, 0, { tex: false });
    if (m === 'glass' || m === 'material') return { ...TAIL, tex: false };
    if (m === 'brakes') return { ...DARK_METAL, tex: false };
    if (m === 'cushion' || m === 'cockpit') return look(P.interior, [0.015, 0.015, 0.016], 0.7, 0, { tex: false });
    if (m === 'technicals') return look(P.part, [0.05, 0.05, 0.052], 0.4, 0.6, { tex: false });
    if (m === 'window') return look(P.part, [0.01, 0.012, 0.014], 0.05, 0.1, { tex: false });
    return { ...BLACK, tex: false };
  },
  extra(ctx) { dress(ctx, { eye: [0, 0.71, 0.1], wheelAt: [0, 0.56, -0.42] }); },
  livery: {
    box: [1.0, 2.7, 0, 1.15],
    design(l) {
      l.sides((v) => {
        // Lightning along the flank: two teeth in the accent colour with a white edge.
        v.poly([[-2.7, 0], [1.2, 0], [1.2, 0.17], [0.65, 0.30], [0.72, 0.24], [-0.2, 0.40], [-0.12, 0.31], [-1.2, 0.44], [-2.7, 0.20]], WHITE);
        v.poly([[-2.7, 0], [1.2, 0], [1.2, 0.12], [0.55, 0.265], [0.63, 0.205], [-0.32, 0.365], [-0.24, 0.275], [-1.25, 0.40], [-2.7, 0.16]], RED);
        v.poly([[1.5, 0.5], [2.7, 0.5], [2.7, 1.15], [1.5, 1.15]], INK);
        v.text([0.42, 0.44], 0.10, 'OKAMI', RED, { font: 'block', skew: 12, stretch: 1.1, outline: [WHITE, 12] });
        v.text([-0.86, 0.555], 0.045, 'KOI CLUTCHES', INK, { font: 'plain', skew: 8 });
        v.text([0.86, 0.70], 0.065, 'RAIJIN BATTERIES', INK, { font: 'poster', skew: 10, spacing: 4 });
        v.text([1.93, 0.80], 0.17, '10', WHITE, { font: 'block', skew: 8 }); v.text([-2.05, 0.115], 0.05, 'TANUKI', WHITE, { font: 'block' });
      });
      l.top.poly([[-2.7, -1], [-2.22, -1], [-2.22, 1], [-2.7, 1]], RED); l.top.poly([[-2.45, -0.14], [-1.2, -0.03], [-1.2, 0.03], [-2.45, 0.14]], WHITE);
      l.top.text([-2.02, 0], 0.17, '10', INK, { dir: 'back' }); l.halves((v, sg) => v.text([-2.37, sg * 0.55], 0.06, 'TANUKI TYRES', WHITE, { dir: 'back', font: 'plain' }));
      l.halves((v, sg) => v.blob([[-0.4, sg * 0.42], [0.6, sg * 0.75], [1.2, sg * 0.4], [0.5, sg * 0.36]], RED)); l.top.text([1.98, 0], 0.1, 'OKAMI ENERGY', WHITE, { dir: 'back', skew: 10 });
      l.rear.poly([[-1, 0.62], [1, 0.62], [1, 1.15], [-1, 1.15]], INK); l.rear.text([0, 0.845], 0.10, 'RAIJIN', WHITE, { font: 'block', skew: 12, stretch: 1.25 });
      l.front.text([0, 0.86], 0.07, 'RAIJIN', WHITE, { font: 'block', skew: 10 });
    },
  },
};

// --- Suzume V8: about 2008, "SI RaceCar RC-12" by Dahie, with that year's crowd of winglets. ----------
export const fv8 = {
  id: 'fv8', file: '204.glb', forward: [0, 0, 1], up: [0, 1, 0], wheelFront: 'FR', wheelRear: 'RR', curve: 0.75, fitWidth: true, lods: [76000, 17000, 4800], wheelTris: 6500, tyre: 'groove',
  credit: 'SI RaceCar RC-12 by Dahie, CC BY 4.0', rim2: 200,
  prepare: (items) => items.flatMap((it) => (has(it.name, 'Object_11', 'Object_12', 'Object_13') ? splitBy(it, (c) => (c[0] > 0 ? 'L' : 'R')) : [it])),
  role(it) {
    if (it.mat.startsWith('tyre')) return 'tyre';
    if (it.mat.startsWith('cockpit.')) return 'rim';
    return has(it.mat, 'Default') ? 'skip' : 'body';
  },
  ratio: (it) => (it.mat.startsWith('tyre.') ? 0.55 : 1),
  splitWheel: splitFormulaWheel,
  look(it) {
    const m = it.mat;
    if (m.startsWith('tyre') || m.startsWith('cockpit.')) return { ...MAGNESIUM, tex: false };
    if (m.startsWith('racecar_carb')) return { ...CARBON, tex: false };
    if (m.startsWith('racecar')) return { ...PAINT, tex: false };
    return look(P.interior, [0.02, 0.02, 0.021], 0.6, 0.1, { tex: false });
  },
  extra(ctx) {
    dress(ctx, { eye: [0, 0.70, 0.02], wheelAt: [0, 0.55, -0.48] });
    const { body, wheel, soups, shape: sh } = ctx, F = sh.frontAxle, R = sh.rearAxle;
    // A plane bridging the nose, horns beside the airbox, a mid wing, flick-ups before the rear wheels.
    wing(body, (t) => ({ x: t * 0.55, y: 0.44 + 0.03 * (1 - t * t) - 0.05 * Math.abs(t) ** 3, z: -F - 0.52 + 0.06 * Math.abs(t), chord: 0.13, angle: 0.2 }), PAINT, { steps: 20 });
    bothSides(body, (s) => {
      wing(s, (t) => ({ x: 0.13 + (t + 1) * 0.12, y: 0.80 + (t + 1) * 0.035, z: 0.30, chord: 0.10, angle: 0.22 }), ACCENT, { steps: 6 });
      wing(s, (t) => ({ x: 0.03 + (t + 1) * 0.13, y: 0.71, z: 1.02, chord: 0.16, angle: 0.18 }), PAINT, { steps: 6 });
      plate(s, [[1.0, 0.66], [1.2, 0.66], [1.22, 0.78], [1.04, 0.76]], 0.295, 0.006, CARBON);
      wing(s, (t) => ({ x: 0.60 + (t + 1) * 0.13, y: 0.30 + (t + 1) * 0.02, z: R - 0.72, chord: 0.34, angle: 0.55 }), ACCENT, { steps: 6 });
      plate(s, [[R - 0.74, 0.12], [R - 0.38, 0.14], [R - 0.36, 0.56], [R - 0.5, 0.52]], 0.865, 0.007, CARBON);
      // Tall turning vanes beside the cockpit.
      for (const [x, z, h] of [[0.52, -0.86, 0.34], [0.60, -0.72, 0.28]]) plate(s, [[z, 0.07], [z + 0.34, 0.07], [z + 0.30, 0.1 + h], [z + 0.06, 0.06 + h]], x, 0.006, CARBON, { bow: ([zz]) => (zz - z) * 0.34 });
      return s;
    });
    for (const [end, r] of [['F', soups.rimF]]) wheelCover(r, beadOf(r), rimSpan(r).hi + 0.004, look(P.part, [0.03, 0.03, 0.032], 0.32, 0.6), look(P.part, [0.5, 0.5, 0.5], 0.4, 0)), void end;
    void wheel;
  },
  livery: {
    box: [1.0, 2.6, 0, 1.15],
    design(l) {
      l.sides((v) => {
        // A sparrow's wing: feathers fanning back over the sidepod.
        for (let k = 0; k < 6; k++) v.poly(smooth([[-0.75 + k * 0.05, 0.08 + k * 0.012], [0.35 + k * 0.2, 0.19 + k * 0.06], [1.55 + k * 0.05, 0.34 + k * 0.11], [1.42 + k * 0.05, 0.28 + k * 0.10], [0.45 + k * 0.16, 0.12 + k * 0.045]], true), RED);
        v.poly([[-2.6, 0], [2.6, 0], [2.6, 0.13], [-0.9, 0.13], [-2.6, 0.22]], INK);
        v.text([0.16, 0.455], 0.062, 'MOCHI TELECOM', RED, { font: 'plain', skew: 8, outline: [WHITE, 14] }); v.text([-0.94, 0.50], 0.045, 'BLUE KITE', RED, { font: 'plain', skew: 8, outline: [WHITE, 14] });
        v.text([0.62, 0.72], 0.07, 'SUZUME', RED, { font: 'block', skew: 10, outline: [WHITE, 14] }); v.poly([[1.58, 0.5], [2.6, 0.5], [2.6, 1.15], [1.58, 1.15]], INK); v.text([1.86, 0.80], 0.16, '8', WHITE, { font: 'block', skew: 8 });
      });
      l.top.poly([[-2.6, -1], [-2.2, -1], [-2.2, 1], [-2.6, 1]], RED); l.halves((v, sg) => { v.text([-2.33, sg * 0.56], 0.06, 'YUZU FIZZ', WHITE, { dir: 'back', font: 'block' }); for (let k = 0; k < 4; k++) v.poly([[-1.9 + k * 0.24, sg * (0.05 + k * 0.01)], [-1.78 + k * 0.24, sg * (0.05 + k * 0.01)], [-1.4 + k * 0.24, sg * 0.3], [-1.52 + k * 0.24, sg * 0.3]], RED); });
      l.top.text([-1.98, 0], 0.14, '8', INK, { dir: 'back' }); l.top.text([1.86, 0], 0.10, 'MOCHI TELECOM', INK, { dir: 'back', font: 'plain' });
      l.rear.poly([[-1, 0.6], [1, 0.6], [1, 1.15], [-1, 1.15]], RED); l.rear.text([0, 0.84], 0.095, 'SUZUME', WHITE, { font: 'block', skew: 12, stretch: 1.25 });
    },
  },
};

// --- Hayate 02: the newest rules. --------------------------------------------------------------------
const TYRES = ['Object_4', 'Object_7', 'Object_9', 'Object_11'], RIMS = ['Object_5', 'Object_8', 'Object_10', 'Object_12'];
/** Half width, bottom and top of the new nose along z. */
const NOSE = [[-1.24, 0.268, 0.226, 0.80], [-1.40, 0.261, 0.23, 0.752], [-1.52, 0.249, 0.235, 0.685], [-1.75, 0.233, 0.215, 0.618], [-2.0, 0.215, 0.19, 0.545], [-2.25, 0.196, 0.165, 0.455], [-2.46, 0.176, 0.145, 0.362], [-2.62, 0.152, 0.135, 0.285], [-2.71, 0.118, 0.14, 0.235], [-2.745, 0.06, 0.158, 0.20]];
/** The sidepod's outer edge, bottom, shoulder and top along z: a square mouth, then a long ramp down to the floor. */
const POD = [[-0.62, 0.70, 0.36, 0.58, 0.625], [-0.50, 0.745, 0.33, 0.59, 0.638], [-0.25, 0.765, 0.27, 0.575, 0.632], [0.05, 0.765, 0.215, 0.535, 0.605], [0.40, 0.745, 0.165, 0.46, 0.555], [0.75, 0.70, 0.13, 0.36, 0.48], [1.08, 0.61, 0.11, 0.255, 0.40], [1.38, 0.46, 0.10, 0.18, 0.33], [1.62, 0.30, 0.10, 0.15, 0.28]];
const squash = (a, n) => { const c = Math.cos(a), s = Math.sin(a); return [Math.sign(c) * Math.abs(c) ** (2 / n), Math.sign(s) * Math.abs(s) ** (2 / n)]; };

export const fground = {
  id: 'fground', file: '240.glb', forward: [0, 0, 1], up: [0, 1, 0], wheelFront: 'FR', wheelRear: 'RR', fitWidth: true, lods: [80000, 18000, 5000], wheelTris: 4200, tyre: 'slick', band: '#d8d6cf', placed: true,
  credit: 'Formula 1 Car by Steven Samuel, CC BY 4.0', rim2: 200,
  role(it) { return TYRES.includes(it.name) ? 'tyre' : RIMS.includes(it.name) ? 'rim' : 'body'; },
  ratio(it) { return it.name === 'Object_2' ? 0.62 : it.name === 'Object_6' ? 0.02 : TYRES.includes(it.name) ? 0.05 : RIMS.includes(it.name) ? 0.05 : 1; },
  look(it) { return TYRES.includes(it.name) || RIMS.includes(it.name) ? DARK_METAL : PAINT; },
  keep(it) {
    if (it.name === 'Object_6' || it.name === 'Object_3') return () => false; // front wing, rear wing pylon
    if (it.name !== 'Object_2') return null;
    // Only the tub, halo, airbox, engine cover and suspension stay.
    return (pts) => {
      const x = Math.max(...pts.map((p) => Math.abs(p[0]))), y = (pts[0][1] + pts[1][1] + pts[2][1]) / 3, z = (pts[0][2] + pts[1][2] + pts[2][2]) / 3;
      if (y < 0.17 || Math.min(...pts.map((p) => p[2])) < -1.36 && x < 0.32) return false; // floor, old nose
      if (z < -2.12) return false; // old front wing
      if ((z > 1.72 && y > 0.36) || (z > 0.95 && y > 0.74 && x > 0.20)) return false; // old rear wing and winglets
      if (z > 1.3 && y < 0.34 && x < 0.62) return false; // old diffuser
      return !(x > 0.33 && z > -0.95 && z < 1.35 && y < 0.72); // old sidepods
    };
  },
  triLook(p, n, L) {
    if (L.kind !== P.paint) return L;
    const [x, y, z] = p, ax = Math.abs(x);
    if (y > 0.83 && z > -0.9 && z < 0.12 && ax < 0.5) return CARBON;
    if (ax < 0.3 && z > -0.8 && z < 0.12 && y > 0.48 && y < 0.775) return look(P.interior, [0.02, 0.02, 0.021], 0.6, 0);
    if (Math.min(Math.abs(z + 1.76), Math.abs(z - 1.76)) < 0.4 && ax > 0.22 && y < 0.62) return CARBON;
    return L;
  },
  extra(ctx) {
    const { body, wheel, soups } = ctx;
    for (const end of ['F', 'R']) {
      const bead = wheel[end].R * 0.665; soups[`rim${end}`] = raceRim(bead, wheel[end].width, { spokes: 9, dish: 0.05, face: DARK_METAL, lip: DARK_METAL, spokeW: 0.04 });
      wheelCover(soups[`rim${end}`], bead, wheel[end].width * 0.45 + 0.002, look(P.part, [0.022, 0.022, 0.024], 0.3, 0.4), look(P.part, [0.72, 0.71, 0.68], 0.45, 0));
      soups[`tyre${end}`] = turnedTyre(wheel[end].R, wheel[end].width, bead, { round: 0.13, bulge: 0.05, seg: 84 });
    }
    ctx.caliper = caliper(wheel.F.R, rimSpan(soups.rimF), [0.05, 0.05, 0.055]);
    groundNose(body); groundFloor(body); groundPods(body); groundRear(body);
    driver(body, [0, 0.765, -0.08], { recline: 0.9, wheel: [0, 0.60, -0.56], size: 0.92, suit: SUIT });
  },
  livery: {
    box: [1.05, 2.85, 0, 1.2],
    design(l) {
      l.sides((v) => {
        // A gust: thin lines that swell into one broad stroke across the ramped sidepod.
        for (let k = 0; k < 5; k++) v.line([[-2.3, 0.30 + k * 0.028], [-1.1, 0.36 + k * 0.04], [-0.1, 0.33 + k * 0.05], [0.8, 0.22 + k * 0.05], [1.6, 0.12 + k * 0.05]], [0.004, 0.030], k === 2 ? WHITE : RED, { curve: true });
        v.poly(smooth([[0.45, 0.66], [1.1, 0.60], [1.8, 0.62], [1.75, 0.95], [1.0, 1.0], [0.55, 0.85]], true), RED);
        v.text([-0.21, 0.50], 0.075, 'HAYATE', WHITE, { font: 'block', skew: 14, stretch: 1.15, outline: [INK, 7] }); v.text([-1.22, 0.60], 0.05, 'TSUBAME BANK', WHITE, { font: 'plain', skew: 8 });
        v.text([0.52, 0.855], 0.10, '02', WHITE, { font: 'block', skew: 12 }); v.text([2.07, 0.64], 0.05, 'KAMOME', WHITE, { font: 'plain', skew: 8 }); v.text([-2.42, 0.16], 0.05, 'HAYATE OIL', WHITE, { font: 'plain' });
      });
      l.top.poly(smooth([[-2.85, -0.13], [-2.3, -0.1], [-1.6, -0.02], [-1.6, 0.02], [-2.3, 0.1], [-2.85, 0.13]], true), RED); l.top.text([-2.12, 0], 0.13, '02', WHITE, { dir: 'back', skew: 8, outline: [INK, 8] });
      l.halves((v, sg) => { v.text([-2.44, sg * 0.62], 0.07, 'MOCHI', WHITE, { dir: 'back' }); v.poly(smooth([[-0.55, sg * 0.52], [0.3, sg * 0.75], [1.3, sg * 0.5], [0.5, sg * 0.46]], true), RED); });
      l.top.text([2.18, 0], 0.13, 'HAYATE', WHITE, { dir: 'back', skew: 12, stretch: 1.2 });
      l.rear.text([0, 0.965], 0.085, 'HAYATE', WHITE, { font: 'block', skew: 12, stretch: 1.3 }); l.rear.text([0, 0.80], 0.035, 'HAYATE MOTOR OIL', WHITE, { font: 'plain', spacing: 10 });
    },
  },
};

/** The nose, ending on the front wing, and that wing: four planes that sweep up into curved end plates. */
function groundNose(body) {
  const N = 32, rows = NOSE.map(([z, w, lo, hi]) => Array.from({ length: N + 1 }, (_, j) => { const [c, s] = squash((j / N) * Math.PI * 2, 3.1); return [c * w * (s > 0 ? 1 - 0.16 * s : 1), (lo + hi) / 2 + (s * (hi - lo)) / 2, z]; }));
  loft(body, rows, (i, j) => (j > N * 0.55 && j < N * 0.95 ? CARBON : PAINT), { closed: true, flip: true });
  const tip = rows.at(-1), c = [0, 0.18, -2.75], v = body.vert(c, [0, 0, -1], PAINT.c, [PAINT.kind / 8, PAINT.r, PAINT.m, 1]), ring = tip.map((p) => body.vert(p, [0, 0, -1], PAINT.c, [PAINT.kind / 8, PAINT.r, PAINT.m, 1]));
  for (let j = 0; j < N; j++) body.idx.push(v, ring[j + 1], ring[j]);
  const slim = foil(9, 0.07, -0.07);
  [[0, 0.30, 0.02, CARBON], [1, 0.17, 0.16, PAINT], [2, 0.15, 0.32, PAINT], [3, 0.12, 0.46, ACCENT]].forEach(([k, chord, angle, L]) => {
    wing(body, (t) => {
      const a = Math.abs(t), out = Math.max(0, a - 0.2) / 0.8, sweep = 0.34 * a ** 1.5, rise = 0.02 * a + 0.10 * out ** 5;
      const back = [0, 0.235, 0.36, 0.465][k] * (0.70 + 0.3 * Math.min(1, a * 1.6)), up = [0, 0.028, 0.072, 0.125][k] * (0.42 + 0.58 * Math.sin(Math.min(1, a * 1.15) * Math.PI) ** 0.6);
      return { x: t * 0.955, y: 0.088 + (k ? 0 : 0.012 * (1 - a)) + rise + up, z: -2.755 + sweep + back, chord: chord * (1 - 0.22 * out), angle };
    }, L, { steps: 40, shape: slim });
  });
  bothSides(body, (s) => {
    const rows2 = []; for (let i = 0; i <= 10; i++) { const t = i / 10, z = -2.46 + t * 0.62; rows2.push(Array.from({ length: 9 }, (_, j) => { const u = j / 8, h = (0.12 + 0.20 * Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.5)) * u; return [0.955 + 0.045 * Math.sin(u * Math.PI * 0.5) + 0.02 * t + 0.03 * t * t * (1 - u), 0.062 + h, z + 0.10 * u]; })); }
    loft(s, rows2, (i, j) => (j > 5 ? ACCENT : CARBON), {});
    for (const x of [0.32, 0.64]) plate(s, [[-2.42, 0.10], [-2.16, 0.13], [-2.02, 0.20], [-2.30, 0.17]], x, 0.005, CARBON);
    return s;
  });
}

/** Floor: wide, with fences at its mouth, a raised edge wing and tunnels that open behind the rear axle. */
function groundFloor(body) {
  const edge = [[-1.02, 0.30], [-1.0, 0.58], [-0.78, 0.76], [-0.4, 0.80], [0.6, 0.80], [1.15, 0.72], [1.35, 0.53], [1.4, 0.30]];
  const outline = [...edge, ...[...edge].reverse().map(([z, x]) => [z, -x])];
  sheet(body, outline, (z) => 0.052 + 0.045 * Math.max(0, (-0.7 - z) / 0.32) ** 1.5 + 0.02 * Math.max(0, z - 0.6), 0.016, CARBON);
  sheet(body, [[-1.1, 0.12], [1.35, 0.15], [1.35, -0.15], [-1.1, -0.12]], 0.038, 0.012, look(P.part, [0.10, 0.06, 0.03], 0.75, 0));
  bothSides(body, (s) => {
    for (const [x, turn] of [[0.36, 0.10], [0.46, 0.17], [0.56, 0.25], [0.66, 0.34]]) plate(s, [[-1.12, 0.07], [-0.66, 0.066], [-0.70, 0.17], [-1.04, 0.235]], x, 0.006, CARBON, { bow: ([z]) => (z + 1.12) * turn * 0.7 });
    // Edge wing: a long blade standing off the floor.
    wing(s, (t) => ({ x: 0.735 + (t + 1) * 0.035, y: 0.088 + (t + 1) * 0.018, z: -0.38, chord: 1.15, angle: 0.012 }), CARBON, { steps: 3, shape: foil(8, 0.016, 0) });
    for (const z of [-0.2, 0.15, 0.5]) box(s, [0.765, 0.085, z], [0.003, 0.022, 0.05], CARBON);
    // Tunnel: roof curving up, side wall and strakes.
    const rows = []; for (let i = 0; i <= 14; i++) { const t = i / 14, z = 1.18 + t * 1.12, y = 0.07 + 0.36 * t ** 1.7; rows.push(Array.from({ length: 9 }, (_, j) => { const u = j / 8, x = 0.13 + (0.37 + 0.02 * t) * u; return [x, y - (0.06 * t) * u ** 4, z]; })); }
    loft(s, rows, CARBON, { flip: true });
    plate(s, [[1.18, 0.05], [2.16, 0.075], [2.32, 0.30], [2.31, 0.40], [1.9, 0.27], [1.5, 0.14]], 0.515, 0.008, CARBON);
    for (const x of [0.24, 0.38]) plate(s, [[1.7, 0.07], [2.2, 0.10], [2.3, 0.36], [2.0, 0.27]], x, 0.005, CARBON);
    return s;
  });
}

/** Sidepods with an overbite mouth and a long downwash ramp, joined to a tight engine cover. */
function groundPods(body) {
  bothSides(body, (s) => {
    const N = 18, rows = POD.map(([z, w, lo, sh, hi]) => Array.from({ length: N + 1 }, (_, j) => {
      const u = j / N, inner = z > 0.9 ? 0.10 : 0.26; // from the tub over the top, round the shoulder and back in underneath
      if (u < 0.42) { const t = u / 0.42; return [inner + (w * 0.93 - inner) * t, hi + 0.012 * Math.sin(t * Math.PI) - (hi - sh) * t ** 4, z]; }
      if (u < 0.62) { const a = ((u - 0.42) / 0.2) * Math.PI * 0.5, r = Math.min(0.055, (sh - lo) * 0.45); return [w * 0.93 + Math.sin(a) * w * 0.07, sh - (1 - Math.cos(a)) * r, z]; }
      const t = (u - 0.62) / 0.38, top = sh - Math.min(0.055, (sh - lo) * 0.45); return [w - (w - 0.30) * t ** 1.25 * 0.92, top - (top - lo * 0.82) * Math.min(1, t * 1.15), z];
    }));
    loft(s, rows, (i, j) => (j >= N * 0.8 ? CARBON : PAINT), { flip: false });
    // Mouth: a dark duct set back from a thin lip.
    const lip = rows[0].filter((_, j) => j <= N), back = lip.map((p) => [0.30 + (p[0] - 0.30) * 0.9, 0.5 + (p[1] - 0.5) * 0.9, p[2] + 0.22]);
    loft(s, [lip, lip.map((p) => [0.30 + (p[0] - 0.30) * 0.965, 0.5 + (p[1] - 0.5) * 0.93, p[2] + 0.012]), back], (i) => (i === 0 ? CARBON : BLACK), { flip: true });
    loft(s, [back, back.map((p) => [0.30, 0.5, p[2]])], BLACK, { flip: true });
    // Louvres on the ramp.
    for (let k = 0; k < 7; k++) { const z = 0.12 + k * 0.085, t = (z - 0.05) / 0.7, y = 0.608 - 0.128 * t - 0.01 * t * t; box(s, [0.46 - 0.004 * k, y + 0.004, z], [0.105, 0.0035, 0.014], BLACK, { pitch: -0.32 }); }
    // Mirror on two stalks.
    box(s, [0.565, 0.80, -0.62], [0.085, 0.032, 0.02], ACCENT); box(s, [0.565, 0.80, -0.598], [0.078, 0.026, 0.002], look(P.part, [0.8, 0.8, 0.82], 0.03, 1));
    cylinder(s, [0.50, 0.77, -0.61], [0.42, 0.63, -0.55], 0.008, CARBON, { seg: 6 }); cylinder(s, [0.62, 0.77, -0.61], [0.58, 0.63, -0.50], 0.008, CARBON, { seg: 6 });
    return s;
  });
  // Shark fin and the centre exhaust.
  plate(body, [[0.62, 0.86], [1.70, 0.52], [1.86, 0.60], [1.80, 0.90], [1.30, 0.98], [0.8, 0.99]], 0, 0.010, CARBON);
  pipe(body, [[0, 0.50, 1.7], [0, 0.515, 2.02], [0, 0.53, 2.22]], 0.062, STEEL, { seg: 20 });
}

/** Rear wing whose tips curl down into the end plates, two beam wings and the crash structure with its light. */
function groundRear(body) {
  const path = (y0, w, drop, r) => { const half = []; for (let i = 0; i <= 8; i++) half.push([w - r + 0, 0]); const pts = [[w, y0 - drop], [w, y0 - drop * 0.55]]; for (let i = 0; i <= 8; i++) { const a = (i / 8) * (Math.PI / 2); pts.push([w - r + Math.cos(a) * r, y0 - r + Math.sin(a) * r]); } pts.push([w * 0.55, y0 + 0.004], [w * 0.28, y0 + 0.008]); return [...pts, [0, y0 + 0.01], ...[...pts].reverse().map(([x, y]) => [-x, y])]; };
  const fat = foil(10, 0.09, -0.09), tip = (t, mid, end) => mid + (end - mid) * Math.max(0, Math.abs(t * 2 - 1) - 0.72) / 0.28;
  sweptFoil(body, path(0.90, 0.60, 0.40, 0.13), { z: 1.86, chord: (t) => tip(t, 0.33, 0.40), angle: (t) => tip(t, 0.17, 0.0), shape: fat }, (i, j) => { void j; return PAINT; });
  wing(body, (t) => ({ x: t * 0.592, y: 0.965 - 0.03 * t ** 6, z: 2.10, chord: 0.20 - 0.03 * t ** 6, angle: 0.62 }), ACCENT, { steps: 24, shape: foil(9, 0.07, -0.08) });
  bothSides(body, (s) => {
    const rows = []; for (let i = 0; i <= 8; i++) { const t = i / 8; rows.push(Array.from({ length: 6 }, (_, j) => { const u = j / 5; return [0.60 - 0.07 * t ** 2 + 0.004, 0.56 - 0.40 * t, 1.90 + 0.36 * u - 0.02 * t + 0.10 * t * u]; })); }
    loft(s, rows, CARBON, { flip: true });
    plate(s, [[1.72, 0.44], [1.9, 0.44], [2.03, 0.80], [2.16, 0.955], [2.06, 0.99], [1.95, 0.93], [1.80, 0.66]], 0.10, 0.010, CARBON);
    return s;
  });
  for (const [y, z, a] of [[0.40, 1.98, 0.35], [0.455, 2.10, 0.62]]) wing(body, (t) => ({ x: t * 0.55, y: y + 0.02 * (1 - t * t), z, chord: 0.17, angle: a }), CARBON, { steps: 14 });
  box(body, [0, 0.345, 2.14], [0.06, 0.05, 0.14], CARBON); box(body, [0, 0.36, 2.287], [0.045, 0.034, 0.008], TAIL);
  bothSides(body, (s) => { box(s, [0.606, 0.62, 2.27], [0.006, 0.12, 0.012], TAIL); return s; });
}
