// Per-car choices: which source parts to keep, how each looks, and what is added.
import { electric } from './build-cars-electric.mjs';
import { hyper } from './build-cars-hyper.mjs';
import { longtail } from './build-cars-longtail.mjs';
import { muscle } from './build-cars-muscle.mjs';
import { wedge } from './build-cars-wedge.mjs';
import { proto } from './build-cars-proto.mjs';
import { tuner } from './build-cars-tuner.mjs';
import { trackcar } from './build-cars-trackcar.mjs';
import { caliper, rimSpan } from './build-cars-caliper.mjs';
import { monster } from './build-cars-monster.mjs';
import { buildCar } from './build-cars-pipeline.mjs';
import { KIND, look, Soup } from './build-cars-mesh.mjs';
import { f67 } from './build-cars-f67.mjs';
import { gt3 } from './build-cars-gt3.mjs';
import { fground, fv10, fv8 } from './build-cars-formula.mjs';
import { newTyres, ROAD } from './build-cars-recipes-road.mjs';
import { driver, turnedTyre } from './build-cars-kit.mjs';
import { BLACK as INK, WHITE } from './build-cars-livery.mjs';
import { box, cylinder, ellipsoid, lathe, roundLamp } from './build-cars-parts.mjs';

const has = (s, ...words) => words.some((w) => s.includes(w));
const P = KIND;
// Shared looks. Colours are linear.
const BLACK = look(P.part, [0.012, 0.012, 0.013], 0.55, 0);
const TRIM = look(P.part, [0.02, 0.02, 0.022], 0.4, 0);
const CHROME = look(P.part, [0.92, 0.92, 0.94], 0.06, 1);
const GLASS = look(P.part, [0.02, 0.02, 0.02], 0.05, 0);
const DARK_GLASS = look(P.part, [0.004, 0.005, 0.006], 0.04, 0.0);

// --- Drift: 1980s hatch coupe, "Tiara GT '83 Tuned" by Daniel Zhabotinsky (CC BY). -----------------
const drift = {
  id: 'drift', file: '38.glb', forward: [-1, 0, 0], up: [0, 1, 0], wheelFront: 'FR', wheelRear: 'RR',
  credit: 'Tiara GT 83 Tuned by Daniel Zhabotinsky, CC BY 4.0',
  role(it) {
    const n = it.name, m = it.mat;
    if (has(m, 'Material_2061') || (has(m, 'Material_2062') && has(n, 'trunk'))) return 'skip'; // number plates, badge
    if (has(n, 'brakedisk')) return 'skip';
    if (m === 'ae_tier') return 'tyre';
    if (m === 'ae_rim_colour') return 'rim';
    if (m === 'ae_glass') return has(n, 'headlight') ? 'skip' : 'glass';
    return 'body';
  },
  look(it) {
    const n = it.name, m = it.mat;
    if (m === 'ae_body') return look(P.paint, [1, 1, 1], 0.3, 0.6);
    if (m === 'ae_body_secondary') return look(P.accent, [1, 1, 1], 0.32, 0.4);
    if (m === 'ae_doorshut' || m === 'Material_1595' || m === '11_-_Default') return BLACK;
    if (m === 'ae_coil') return { ...look(P.part, [0.55, 0.06, 0.03], 0.4, 0.5), tex: false };
    if (m === 'ae_interior') return look(P.interior, [1, 1, 1], 0.7, 0, { texWeight: 0.7 });
    if (m === 'ae_headlights') return look(has(n, 'backlight') ? P.tail : has(n, 'fender') || has(n, 'bumper') ? P.signal : P.head, [1, 1, 1], 0.2, 0, { texWeight: 1.3 });
    if (m === 'ae_tier') return look(P.part, [1, 1, 1], 0.85, 0, { orm: false });
    if (m === 'ae_rim_colour') return look(P.part, [0.05, 0.05, 0.055], 0.25, 0.9, { bake: true });
    if (m === 'ae_glass') return GLASS;
    if (m === 'ae_bottom') return look(P.part, [1, 1, 1], 0.55, 0.2, { texWeight: 0.8 });
    if (m === 'Material_2062') return BLACK;
    return look(P.part, it.material?.getBaseColorFactor().slice(0, 3) ?? [0.5, 0.5, 0.5], 0.5, 0);
  },
  extra(ctx) {
    ctx.caliper = caliper(ctx.wheel.F.R, rimSpan(ctx.soups.rimF), [0.6, 0.02, 0.01]); newTyres(ctx, { round: 0.16 });
    driver(ctx.body, [0.34, ctx.shape.height - 0.30, 0.22], { recline: 0.26, wheel: [0.34, ctx.shape.height - 0.55, -0.22], size: 0.93, suit: [0.05, 0.05, 0.06] });
  },
  defines: [], tyre: 'letters', lods: [66000, 15500, 4200], wheelTris: 4800, wheelCurve: 0.6,
};


// --- Rally: group-B hatch, "Placeholder MV6 '83" by Daniel Zhabotinsky (CC BY). ---------------------
const rally = {
  id: 'rally', file: '154.glb', forward: [-1, 0, 0], up: [0, 1, 0], wheelFront: 'FR', wheelRear: 'RR',
  credit: 'Placeholder MV6 83 by Daniel Zhabotinsky, CC BY 4.0', tyre: 'letters', lods: [66000, 15500, 4200], wheelTris: 4800, wheelCurve: 0.6,
  livery: {
    box: [1.0, 2.15, 0.1, 1.7],
    design(l) {
      l.sides((v) => {
        v.poly([[-0.62, 0.42], [-0.04, 0.42], [-0.04, 0.88], [-0.62, 0.88]], WHITE); v.text([-0.33, 0.635], 0.27, '4', INK, { font: 'block', skew: 6 }); v.poly([[-0.62, 0.81], [-0.04, 0.81], [-0.04, 0.88], [-0.62, 0.88]], INK); v.text([-0.33, 0.845], 0.036, 'SUNA RALLY', WHITE, { font: 'plain' });
        v.text([0.12, 0.31], 0.045, 'HAYATE MOTOR OIL', WHITE, { font: 'block', skew: 8 }); v.text([0.98, 0.915], 0.07, 'YAMA', INK, { font: 'poster', skew: 12 }); v.text([-1.30, 0.885], 0.04, 'TANUKI', INK, { font: 'block', skew: 10 });
      });
      l.top.poly([[0.1, -0.28], [0.7, -0.28], [0.7, 0.28], [0.1, 0.28]], INK); l.top.text([0.4, 0], 0.4, '4', WHITE, { dir: 'back' });
      l.rear.text([0, 0.99], 0.06, 'YAMA B4', INK, { font: 'poster', skew: 10 });
    },
  },
  /** The blank number plate on the tail becomes plain black trim. */
  triLook(c, n, L) {
    if (L.kind !== P.tail && c[2] > 1.85 && Math.abs(c[0]) < 0.3 && c[1] > 0.58 && c[1] < 0.85 && n[2] > 0.6) return { ...BLACK, tex: false };
    // The painted-over rear side windows become tinted glass.
    if (L.kind === P.paint && Math.abs(n[0]) > 0.75 && c[1] > 1.0 && c[1] < 1.42 && c[2] > 0.72 && c[2] < 1.47 - (c[1] - 1.0) * 0.6) return DARK_GLASS;
    return L;
  },
  role(it) {
    const n = it.name, m = it.mat;
    if (has(n, 'brake_0')) return 'skip';
    if (m === 'Material_679') return 'tyre';
    if (m === 'Material_691') return 'rim';
    if (m === 'glass') return 'glass';
    if (n.startsWith('stoplights_headlights_0')) return 'skip'; // hidden behind its textured lens
    return 'body';
  },
  look(it) {
    const n = it.name, m = it.mat;
    if (m === 'body') return look(P.paint, [1, 1, 1], 0.3, 0.5);
    if (m === 'body_secondary') return look(P.accent, [1, 1, 1], 0.32, 0.4);
    if (m === 'void') return look(P.interior, [0.01, 0.01, 0.011], 0.8, 0);
    if (m === 'plastic') return TRIM;
    if (m === 'headlights' || m === 'headlights_glass') return look(n.startsWith('stoplights') ? P.tail : P.signal, [1, 1, 1], 0.2, 0, { texWeight: 1.2, orm: false });
    if (m === 'Material_1309') return look(P.head, [1, 1, 1], 0.15, 0, { texWeight: 1.3 });
    if (m === 'ucb_grill') return look(P.part, [1, 1, 1], 0.5, 0.3, { texWeight: 0.6 });
    if (m === 'bottom') return look(P.part, [1, 1, 1], 0.55, 0.2, { texWeight: 0.6 });
    if (m === 'Material_679') return look(P.part, [1, 1, 1], 0.85, 0);
    if (m === 'Material_691') return look(P.part, [0.75, 0.75, 0.76], 0.25, 0.9, { bake: true });
    return BLACK;
  },
  extra(ctx) {
    const { body, shape, W } = ctx, R = ctx.wheel.F.R;
    ctx.caliper = caliper(R, rimSpan(ctx.soups.rimF), [0.75, 0.55, 0.05]); newTyres(ctx, { round: 0.18 });
    driver(body, [-0.33, shape.height - 0.31, 0.24], { recline: 0.2, wheel: [-0.33, shape.height - 0.57, -0.2], size: 0.93, suit: [0.42, 0.42, 0.45] });
    // Mud flaps behind every wheel.
    const flap = look(P.part, [0.025, 0.025, 0.027], 0.75, 0);
    for (const [k, w] of Object.entries(W)) {
      const x = w.c[0], z = w.c[2] + R + 0.06, half = (k[0] === 'F' ? shape.tyreFront : shape.tyreRear) * 0.55;
      box(body, [x, 0.17, z], [half, 0.11, 0.006], flap);
      box(body, [x, 0.30, z - 0.01], [half * 0.9, 0.025, 0.02], look(P.accent, [1, 1, 1], 0.4, 0.2));
    }
    // A bank of four round lamps on the nose, on a black bar.
    const b = ctx.body.bounds(), zf = b.lo[2] - 0.035, y = 0.58;
    box(body, [0, y - 0.1, zf + 0.06], [0.62, 0.014, 0.012], BLACK);
    for (const x of [-0.48, -0.16, 0.16, 0.48]) {
      roundLamp(body, [x, y, zf], [0, 0.05, -1], 0.085, 0.07, look(P.part, [0.015, 0.015, 0.016], 0.4, 0.2), CHROME, look(P.head, [0.9, 0.9, 0.85], 0.05, 0), 22);
      cylinder(body, [x, y - 0.03, zf + 0.06], [x, y - 0.1, zf + 0.06], 0.012, BLACK, { seg: 6 });
    }
  },
};

// --- Vintage: 1933 hot rod coupe, "Coupe '33 Hot Rod #2" by Daniel Zhabotinsky (CC BY). -------------
const vintage = {
  id: 'vintage', file: '47.glb', forward: [-1, 0, 0], up: [0, 1, 0], wheelFront: 'FR', wheelRear: 'RR',
  credit: 'Coupe 33 Hot Rod #2 by Daniel Zhabotinsky, CC BY 4.0', disc: false, lods: [52000, 15000, 4500],
  role(it) {
    const m = it.mat;
    if (m === 'wp_tire_01') return 'tyre';
    if (m === 'RM5_Tourqe5sp_rim') return 'rim';
    if (m === 'UCB_GLASS_CLEAN') return 'glass';
    return 'body';
  },
  look(it) {
    const n = it.name, m = it.mat;
    if (m === 'body') return has(n, 'frame') ? look(P.part, [0.02, 0.02, 0.021], 0.45, 0.3) : look(P.paint, [1, 1, 1], 0.28, 0.6);
    if (m === 'GENERIC_LIGHT_GLASS') return look(has(n, 'Brake') ? P.tail : P.head, [1, 1, 1], 0.1, 0, { texWeight: 1.4, orm: false });
    if (m === 'GEN4DR_INTERIOR') return look(P.interior, [1, 1, 1], 0.7, 0, { texWeight: 0.55 });
    if (m === 'ucb_grill') return look(P.part, [1, 1, 1], 0.2, 1, { texWeight: 0.6 });
    if (m === 'UCB_BOTTOM_DIF') return look(P.part, [1, 1, 1], 0.5, 0.5, { texWeight: has(n, 'Engine', 'headlights', 'Taillights') ? 0.9 : 0.6 });
    if (m === 'wp_tire_01') return look(P.part, [1, 1, 1], 0.85, 0, { texWeight: 0.8 });
    if (m === 'RM5_Tourqe5sp_rim') return look(P.part, [1, 1, 1], 0.2, 1, { texWeight: 0.8 });
    return BLACK;
  },
};

// --- Formula: modern halo car, "Formula 1 Car" by Steven Samuel (CC BY). ---------------------------
const TYRES_240 = ['Object_4', 'Object_7', 'Object_9', 'Object_11'], RIMS_240 = ['Object_5', 'Object_8', 'Object_10', 'Object_12'];
const formula = {
  id: 'formula', file: '240.glb', forward: [0, 0, 1], up: [0, 1, 0], wheelFront: 'FR', wheelRear: 'RR',
  credit: 'Formula 1 Car by Steven Samuel, CC BY 4.0', defines: ['STRIPES'], fitWidth: true, lods: [66000, 16000, 4800], wheelTris: 4600, tyre: 'slick', band: '#c41414',
  /** Sponsors and a number over the painted stripes. */
  livery: {
    box: [1.05, 2.85, 0, 1.2],
    design(l) {
      l.sides((v) => {
        v.text([0.10, 0.50], 0.105, 'HAYATE', WHITE, { font: 'block', skew: 14, stretch: 1.2 }); v.text([-1.28, 0.60], 0.055, 'TANUKI', WHITE, { font: 'block', skew: 10 });
        v.text([0.72, 0.78], 0.12, '01', WHITE, { font: 'block', skew: 12, outline: [INK, 8] }); v.text([2.12, 0.74], 0.075, 'RAIJIN', WHITE, { font: 'block', skew: 10, stretch: 0.8 }); v.text([0.75, 0.30], 0.05, 'BLUE KITE RADIO', WHITE, { font: 'plain', skew: 8 });
      });
      l.top.text([-2.05, 0], 0.15, '01', WHITE, { dir: 'back', skew: 8, outline: [INK, 8] }); l.rear.text([0, 0.92], 0.085, 'HAYATE', WHITE, { font: 'block', skew: 12, stretch: 1.3 });
    },
  },
  role(it) { return TYRES_240.includes(it.name) ? 'tyre' : RIMS_240.includes(it.name) ? 'rim' : 'body'; },
  ratio(it) { return it.name === 'Object_2' ? 0.52 : it.name === 'Object_6' ? 0.3 : TYRES_240.includes(it.name) ? 0.09 : RIMS_240.includes(it.name) ? 0.1 : 1; },
  look(it) {
    if (TYRES_240.includes(it.name)) return look(P.part, [0.022, 0.022, 0.023], 0.8, 0);
    if (RIMS_240.includes(it.name)) return look(P.part, [0.04, 0.04, 0.045], 0.3, 0.9);
    return look(P.paint, [1, 1, 1], 0.3, 0.5);
  },
  /** One shell in the source: the floor, wings, halo, suspension and diffuser are picked out by place. */
  triLook(p, n, L, it, ctx) {
    if (L.kind !== P.paint) return L;
    const [x, y, z] = p, ax = Math.abs(x), s = ctx.shape, CARBON = look(P.carbon, [1, 1, 1], 0.35, 0), ACC = look(P.accent, [1, 1, 1], 0.32, 0.3);
    if (y < 0.19) return CARBON; // floor and plank
    if (z < -2.2 && y < 0.36) return ax > 0.86 ? CARBON : ACC; // front wing, carbon end plates
    if (z > 1.85 && y > 0.4) return ax > 0.42 ? CARBON : ACC; // rear wing
    if (z > 1.55 && y < 0.36 && ax < 0.62) return CARBON; // diffuser
    if (y > 0.83 && z > -0.9 && z < 0.12 && ax < 0.5) return CARBON; // halo
    if (ax < 0.3 && z > -0.8 && z < 0.12 && y > 0.48 && y < 0.775) return CARBON; // cockpit
    const nearAxle = Math.min(Math.abs(z + s.frontAxle), Math.abs(z - s.rearAxle)) < 0.36;
    if (nearAxle && ax > 0.36 && y > 0.12 && y < 0.62) return CARBON; // wishbones and push rods
    return L;
  },
  extra(ctx) {
    const { body, wheel } = ctx;
    ctx.caliper = caliper(wheel.F.R, rimSpan(ctx.soups.rimF), [0.05, 0.05, 0.055]);
    // Clean slicks turned from a profile; the scanned ones are lumpy once reduced.
    for (const end of ['F', 'R']) { const b = ctx.soups[`rim${end}`].bounds(); ctx.soups[`tyre${end}`] = turnedTyre(wheel[end].R, wheel[end].width, (Math.max(b.hi[1] - b.lo[1], b.hi[2] - b.lo[2]) / 2) * 0.97, { round: 0.15, bulge: 0.06, seg: 84 }); }
    // Helmeted driver under the halo.
    const c = [0, 0.75, -0.1];
    ellipsoid(body, c, [0.118, 0.13, 0.142], look(P.accent, [1, 1, 1], 0.25, 0.2), { seg: 24, rows: 14 });
    ellipsoid(body, [c[0], c[1] + 0.008, c[2] - 0.004], [0.122, 0.135, 0.146], look(P.part, [0.004, 0.004, 0.005], 0.04, 0.6), { seg: 14, rows: 6, from: 0.36, to: 0.6, around: [0.6, 0.9] });
    box(body, [0, 0.64, -0.06], [0.16, 0.05, 0.11], look(P.part, [0.015, 0.015, 0.017], 0.8, 0));
    // Rain light at the back of the crash structure.
    box(body, [0, 0.47, 2.27], [0.05, 0.022, 0.012], look(P.tail, [0.06, 0.002, 0.002], 0.25, 0));
  },
};

export const RECIPES = Object.fromEntries([drift, rally, vintage, formula, monster, ...ROAD, fv10, fv8, fground, gt3, f67, hyper, trackcar, proto, electric, wedge, longtail, muscle, tuner].map((r) => [r.id, { ...r, build: (dir) => buildCar(r, dir) }]));
