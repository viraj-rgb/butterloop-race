// Ryu GT Works: the race version of the sports car, from "Car Concept" by Eric Chadwick (Darmstadt Graphics Group, CC BY).
// The shell is lowered over smaller centre-lock wheels and gets a splitter, dive planes, skirts, a diffuser, a roof scoop,
// a cage, side exhausts and a swan-neck wing.
import { caliper, rimSpan } from './build-cars-caliper.mjs';
import { ACCENT, BLACK, bothSides, CARBON, DARK_METAL, driver, foil, loft, PAINT, pipe, plate, raceRim, seat, sheet, STEEL, steeringWheel, turnedTyre, wing } from './build-cars-kit.mjs';
import { ACCENT as RED, BLACK as INK, smooth, WHITE } from './build-cars-livery.mjs';
import { KIND as P, look } from './build-cars-mesh.mjs';
import { box, cylinder, tube } from './build-cars-parts.mjs';

const has = (s, ...w) => w.some((x) => s.includes(x));
const INSIDE = look(P.interior, [0.018, 0.018, 0.019], 0.7, 0), CAGE = look(P.interior, [0.42, 0.42, 0.43], 0.4, 0.1);
/** The shell sits this much lower than on the road car, whose lamps the shader paints at fixed heights. */
const DROP = 0.045;

export const gt3 = {
  id: 'gt3', file: 'CarConcept.glb', dir: 'raw/car', forward: [0, 0, 1], up: [0, 1, 0], wheelFront: 'FR', wheelRear: 'RR', scale: 1, fitWidth: true, lods: [80000, 17000, 4800], wheelTris: 7600, tyre: 'slick', band: '#e8b400', defines: ['SPORTS_DETAIL', 'LOWERED', 'CARBON_PARTS'],
  credit: 'Car Concept by Eric Chadwick, Darmstadt Graphics Group, CC BY 4.0', rim2: 220,
  role(it) {
    if (/^Tire/.test(it.mat)) return 'tyre';
    if (['Rim1', 'Rim2', 'Brake', 'Disc'].includes(it.mat)) return 'skip';
    if (/License|Pedal|Engine|Steering|Seats|Floormats|InteriorRear|InteriorDoor|HoodInterior|WipersBase|Handle|Hatch/.test(it.name) || it.mat === 'License') return 'skip';
    return it.mat === 'Glass' ? 'glass' : 'body';
  },
  ratio(it) { return has(it.name, 'Wipers') ? 0.05 : has(it.name, 'InteriorMid', 'Pillar', 'InteriorDash') ? 0.4 : it.mat.startsWith('Tire') ? 0.9 : 1; },
  look(it) {
    const m = it.mat;
    if (m.startsWith('Paint 1')) return PAINT;
    if (m.startsWith('Paint 2')) return has(it.name, 'Mirror') ? ACCENT : CARBON;
    if (m === 'Headlight') return look(P.head, [0.02, 0.02, 0.02], 0.3, 0);
    if (m === 'Brakelight') return look(P.tail, [0.05, 0.002, 0.002], 0.3, 0);
    if (m === 'Signallight') return look(P.signal, [0.06, 0.02, 0.002], 0.3, 0);
    if (m === 'Glass') return look(P.part, [0.02, 0.02, 0.02], 0.05, 0);
    if (m === 'Mirror' || m === 'Hardware') return look(P.part, [0.6, 0.6, 0.6], 0.08, 1);
    if (has(it.name, 'Interior') || /Panel|Dashboard/.test(m)) return INSIDE;
    return BLACK;
  },
  extra(ctx) {
    const { body, glass, wheel, soups } = ctx;
    for (const sp of [body, glass]) sp.transform((p) => [p[0], p[1] - DROP, p[2]]);
    for (const end of ['F', 'R']) {
      const bead = wheel[end].R * 0.70; soups[`rim${end}`] = raceRim(bead, wheel[end].width, { spokes: 10, split: 0.13, dish: end === 'F' ? 0.035 : 0.075, face: look(P.part, [0.045, 0.045, 0.05], 0.3, 0.9), lip: look(P.part, [0.5, 0.36, 0.12], 0.25, 1), spokeW: 0.026 });
      soups[`tyre${end}`] = turnedTyre(wheel[end].R, wheel[end].width, bead, { round: 0.10, bulge: 0.03, seg: 84 });
    }
    ctx.caliper = caliper(wheel.F.R, rimSpan(soups.rimF), [0.75, 0.52, 0.02]);
    aero(body); cabin(body); exhausts(body);
  },
  livery: {
    box: [1.12, 2.42, 0.05, 1.3],
    design(l) {
      l.sides((v) => {
        // Dragon claws: three slashes torn through the flank, on a dark tail.
        v.poly(smooth([[2.42, 0], [2.42, 1.3], [1.55, 1.3], [1.05, 0.72], [0.82, 0.3], [0.6, 0]], false), INK);
        for (let k = 0; k < 3; k++) v.poly([[-0.20 + k * 0.30, 0.10], [-0.06 + k * 0.31, 0.10], [0.86 + k * 0.32, 0.98 - k * 0.02], [0.98 + k * 0.33, 1.16], [0.62 + k * 0.32, 0.86]], RED);
        for (let k = 0; k < 3; k++) v.line([[-0.24 + k * 0.30, 0.10], [0.64 + k * 0.32, 0.90]], 0.014, WHITE);
        v.poly([[-0.50, 0.40], [0.02, 0.40], [0.02, 0.76], [-0.50, 0.76]], WHITE); v.text([-0.24, 0.555], 0.20, '64', INK, { font: 'block', skew: 6 }); v.poly([[-0.50, 0.695], [0.02, 0.695], [0.02, 0.76], [-0.50, 0.76]], RED); v.text([-0.24, 0.727], 0.032, 'BUTTERLOOP GT', WHITE, { font: 'plain' });
        v.text([-0.1, 0.205], 0.085, 'TANUKI TYRES', WHITE, { font: 'block', skew: 10 });
       
        v.text([2.09, 1.23], 0.085, 'YUZU FIZZ', WHITE, { font: 'block', skew: 8, stretch: 0.62 });
      });
      l.top.poly([[-2.42, -0.30], [-1.25, -0.42], [-1.25, -0.30], [-2.42, -0.20]], RED); l.top.poly([[-2.42, 0.30], [-1.25, 0.42], [-1.25, 0.30], [-2.42, 0.20]], RED);
      l.halves((v, sg) => v.poly([[-2.3, sg * 0.34], [-1.25, sg * 0.45], [-1.25, sg * 0.472], [-2.3, sg * 0.36]], WHITE));
      l.top.poly([[0.02, -0.26], [0.5, -0.26], [0.5, 0.26], [0.02, 0.26]], WHITE); l.top.text([0.27, 0], 0.30, '64', INK, { dir: 'back' });
      l.top.poly([[1.0, -1.2], [2.42, -1.2], [2.42, 1.2], [1.0, 1.2]], INK); l.top.text([2.12, 0], 0.12, 'OKAMI ENERGY', WHITE, { dir: 'back', skew: 10, stretch: 1.5 });
      l.rear.poly([[-1.12, 1.12], [1.12, 1.12], [1.12, 1.3], [-1.12, 1.3]], INK); l.rear.text([0, 0.52], 0.075, 'TANUKI TYRES', WHITE, { font: 'block', skew: 10 });
      l.front.text([0, 0.33], 0.045, 'RYU GT', WHITE, { font: 'block', skew: 10 });
    },
  },
};

function aero(body) {
  // Splitter: follows the nose in plan and sticks out in front of it.
  const lip = smooth([[-1.05, 1.10], [-1.75, 1.115], [-2.12, 1.05], [-2.33, 0.84], [-2.42, 0.45], [-2.44, 0]], false, 5), outline = [...lip, ...[...lip].reverse().slice(1).map(([z, x]) => [z, -x])];
  sheet(body, outline, 0.058, 0.016, CARBON);
  bothSides(body, (s) => {
    cylinder(s, [0.42, 0.07, -2.39], [0.42, 0.29, -2.27], 0.006, STEEL, { seg: 6 });
    plate(s, [[-2.18, 0.07], [-1.72, 0.07], [-1.76, 0.21], [-2.10, 0.17]], 1.10, 0.008, CARBON);
    // Dive planes.
    for (const [y, z, w] of [[0.33, -2.02, 0.13], [0.47, -1.93, 0.10]]) {
      const rows = []; for (let i = 0; i <= 5; i++) { const t = i / 5; rows.push([[0.93 + 0.04 * t, y + 0.13 * t * t, z + 0.34 * t], [1.045 + w * 0.35 * t + 0.035, y + 0.13 * t * t + 0.004, z + 0.34 * t], [1.05 + w * 0.35 * t + 0.038, y + 0.13 * t * t + 0.03, z + 0.34 * t]]); }
      loft(s, rows, CARBON); 
    }
    // Skirt with a turned-up edge.
    sheet(s, [[-1.0, 0.90], [-1.0, 1.02], [-0.8, 1.125], [0.86, 1.135], [0.98, 0.98], [0.98, 0.90]], 0.075, 0.014, CARBON);
    plate(s, [[0.45, 0.085], [0.93, 0.085], [0.95, 0.20], [0.72, 0.19]], 1.128, 0.008, CARBON);
    // Diffuser fins under a rising floor.
    for (const x of [0.16, 0.36, 0.56, 0.74]) plate(s, [[1.62, 0.075], [2.16, 0.12], [2.17, 0.27], [1.62, 0.17]], x, 0.007, CARBON);
    // Bonnet pins and louvres over the front wheels.
    cylinder(s, [0.52, 0.70, -1.98], [0.52, 0.735, -1.98], 0.012, STEEL, { seg: 10 });
    return s;
  });
  loft(body, Array.from({ length: 8 }, (_, i) => { const t = i / 7; return [[-0.80, 0.075 + 0.19 * t ** 1.4, 1.55 + 0.62 * t], [0, 0.075 + 0.19 * t ** 1.4, 1.55 + 0.62 * t], [0.80, 0.075 + 0.19 * t ** 1.4, 1.55 + 0.62 * t]]; }), CARBON);
  rearWing(body); scoop(body);
}

/** A deep plane hung from above by two swan necks, with a flap and large end plates. */
function rearWing(body) {
  const main = (t) => ({ x: t * 0.94, y: 1.235 + 0.018 * (1 - t * t), z: 1.90 - 0.02 * (1 - t * t), chord: 0.30, angle: 0.10 });
  wing(body, main, CARBON, { steps: 26, shape: foil(12, 0.10, -0.10) });
  wing(body, (t) => ({ x: t * 0.94, y: 1.30 + 0.016 * (1 - t * t), z: 2.19, chord: 0.12, angle: 0.52 }), ACCENT, { steps: 26, shape: foil(9, 0.09, -0.08) });
  bothSides(body, (s) => {
    plate(s, [[1.84, 1.05], [2.34, 1.05], [2.37, 1.16], [2.34, 1.40], [2.18, 1.42], [1.86, 1.33]], 0.945, 0.009, PAINT);
    for (const x of [0.36]) plate(s, [[1.52, 0.84], [1.72, 0.82], [1.70, 1.05], [1.76, 1.26], [1.90, 1.335], [2.06, 1.325], [2.07, 1.285], [1.98, 1.27], [1.96, 1.335], [1.93, 1.37], [1.80, 1.37], [1.64, 1.27], [1.58, 1.08]], x, 0.014, CARBON);
    return s;
  });
}

/** Air box on the roof: a carbon mouth that fades back into a spine. */
function scoop(body) {
  const rows = []; for (let i = 0; i <= 14; i++) { const t = i / 14, w = 0.165 - 0.05 * t, h = 0.115 * (1 - t ** 2.2) + 0.004, z = -0.10 + 0.80 * t, base = 1.092 - 0.05 * Math.max(0, t - 0.3) ** 1.4; rows.push(Array.from({ length: 13 }, (_, j) => { const a = Math.PI * (j / 12), c = Math.cos(a), s = Math.sin(a); return [-Math.sign(c) * Math.abs(c) ** 0.55 * w, base - 0.012 + s ** 0.55 * h, z]; })); }
  loft(body, rows, (i) => (i < 1 ? CARBON : PAINT), {});
  const mouth = rows[0], back = mouth.map(([x, y, z]) => [x * 0.86, 1.08 + (y - 1.08) * 0.84, z + 0.16]); loft(body, [mouth, mouth.map(([x, y, z]) => [x * 0.92, 1.08 + (y - 1.08) * 0.92, z + 0.004]), back, back.map(([, , z]) => [0, 1.11, z])], (i) => (i ? BLACK : CARBON), { flip: true });
  tube(body, [[-0.36, 1.06, 0.42], [-0.36, 1.16, 0.47]], 0.004, BLACK, { seg: 5 }); // aerial
}

function cabin(body) {
  const r = 0.019, y = 1.035;
  bothSides(body, (s) => {
    tube(s, [[0.70, 0.18, 0.62], [0.72, 0.62, 0.62], [0.615, 0.96, 0.52], [0.50, y, 0.46], [0, y + 0.02, 0.45]], r, CAGE, { seg: 10 });
    tube(s, [[0.52, y - 0.005, 0.44], [0.55, y - 0.01, 0.0], [0.59, 0.96, -0.30], [0.80, 0.72, -0.92], [0.82, 0.30, -0.98]], r, CAGE, { seg: 10 });
    tube(s, [[0.56, 0.98, 0.50], [0.50, 0.62, 1.22]], r, CAGE, { seg: 8 });
    tube(s, [[0.74, 0.30, 0.60], [0.80, 0.55, -0.80]], r, CAGE, { seg: 8 }); tube(s, [[0.74, 0.60, 0.60], [0.80, 0.25, -0.80]], r, CAGE, { seg: 8 });
    return s;
  });
  tube(body, [[-0.70, 0.30, 0.61], [0.56, 0.98, 0.51]], r, CAGE, { seg: 8 }); tube(body, [[-0.57, 0.985, -0.18], [0, 1.02, -0.16], [0.57, 0.985, -0.18]], r, CAGE, { seg: 8 });
  tube(body, [[-0.72, 0.66, 0.61], [0.72, 0.66, 0.61]], r, CAGE, { seg: 8 });
  seat(body, [-0.36, 0.08, 0.16], look(P.interior, [0.03, 0.03, 0.032], 0.5, 0), { w: 0.25, h: 0.72, recline: 0.35 });
  steeringWheel(body, [-0.36, 0.63, -0.33], 0.145, 0.3); box(body, [-0.36, 0.76, -0.60], [0.13, 0.05, 0.02], look(P.interior, [0.01, 0.01, 0.012], 0.3, 0));
  driver(body, [-0.36, 0.835, 0.17], { recline: 0.42, wheel: [-0.36, 0.63, -0.31], size: 0.95, suit: [0.62, 0.62, 0.6] });
}

/** Twin oval pipes leaving through each skirt. */
function exhausts(body) {
  bothSides(body, (s) => { for (const z of [0.58, 0.68]) pipe(s, [[0.80, 0.17, z - 0.10], [0.98, 0.175, z - 0.02], [1.125, 0.18, z]], 0.036, look(P.part, [0.42, 0.36, 0.33], 0.3, 1), { seg: 14, deep: 0.1 }); return s; });
}
