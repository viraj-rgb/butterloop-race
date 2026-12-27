import { mulberry32 } from '../../core/math.ts';
import { QUAY } from '../../core/lands.ts';
import type { Kit } from '../kit.ts';
import type { LightField } from '../light-field.ts';
import { decal, inside, pose, sag, SLOT, type V3 } from './docks-chunks.ts';
import { shipBox } from './docks-containers.ts';
import { LABEL, labelCell } from './docks-labels.ts';
import { type Beams, type Halos, lamp } from './docks-lights.ts';
import { ladder, put, railing, stairs, type Yard } from './docks-parts.ts';
import { BOX_H, BOX_W } from './docks-plan.ts';
import { face } from './docks-port.ts';
import { QUAY_FACE } from './docks-quay.ts';

/** Everything afloat: the container ship under the cranes, a night ferry on the north quay, a tug, buoys and a pilot boat. Bows point to local -z. */

interface Shape { readonly long: number; readonly beam: number; readonly deck: number; readonly sheer: number; readonly rake: number; readonly red: number }
const smooth = (a: number, b: number, v: number): number => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
/** A point of the hull: `t` from bow 0 to stern 1, `v` from the keel line 0 to the deck 1. */
function skin(h: Shape, t: number, v: number, side: number): V3 {
  const top = h.deck + h.sheer * (1 - Math.min(1, t / 0.16)) ** 2, y = -1.5 + (top + 1.5) * v, flare = 0.55 + 0.45 * v, run = Math.min(1, t / (0.10 + 0.13 * (1 - v)));
  const w = (h.beam / 2) * Math.min(1, Math.sqrt(1 - (1 - run) ** 2) * (run < 1 ? flare + (1 - flare) * run : 1)) * (1 - 0.32 * smooth(0.90, 1, t) * (1 - 0.6 * v));
  // The stem leans forward with height; the stern overhangs a little.
  const z = -h.long / 2 + h.long * t - h.rake * v * (1 - smooth(0, 0.16, t)) + h.rake * (1 - smooth(0, 0.16, t)) + 3 * v * smooth(0.94, 1, t);
  return [side * w, y, z];
}
const deckAt = (h: Shape, t: number): number => skin(h, t, 1, 1)[1];

function hull(k: Kit, h: Shape, colour: string, boot: string): void {
  const b = k.get(SLOT.box), p = k.get('paint'), n = Math.round(h.long / 8), red = (h.red + 1.5) / (h.deck + 1.5), rows = Math.max(2, Math.round(h.deck / 6));
  for (let i = 0; i < n; i++) {
    // Finer at the bow, where the plates curve.
    const T = (q: number) => (q / n) ** 1.35, t0 = T(i), t1 = T(i + 1);
    for (const side of [-1, 1]) {
      const strip = (v0: number, v1: number, paint: string, u0: number, u1: number, w0: number, w1: number, name: 'hull0' | 'hull1') => {
        const A = skin(h, t0, v0, side), B = skin(h, t1, v0, side), C = skin(h, t1, v1, side), D = skin(h, t0, v1, side); b.colour(paint, 1.1);
        if (side > 0) face(b, B, A, D, C, name, 2, 1, 0.85, 1, [u1, w0, u0, w1]); else face(b, A, B, C, D, name, 2, 1, 0.85, 1, [u0, w0, u1, w1]);
      };
      const u0 = (i % 3) / 3, u1 = u0 + 1 / 3; strip(0, red, boot, u0, u1, 0, 0.45, 'hull1');
      for (let r = 0; r < rows; r++) strip(red + ((1 - red) * r) / rows, red + ((1 - red) * (r + 1)) / rows, colour, u0, u1, r === rows - 1 ? 0.1 : 0, r === rows - 1 ? 1 : 0.86, (i + r) % 2 ? 'hull0' : 'hull1');
      // Bulwark cap.
      const D = skin(h, t0, 1, side), C = skin(h, t1, 1, side); p.colour('#d8d4cc').bar([D[0], D[1], D[2]], [C[0], C[1], C[2]], 0.16, 5);
    }
    const a = skin(h, t0, 1, 1), c = skin(h, t1, 1, 1); p.colour('#5a3a2e').quad([-c[0], c[1] - 0.9, c[2]], [c[0], c[1] - 0.9, c[2]], [a[0], a[1] - 0.9, a[2]], [-a[0], a[1] - 0.9, a[2]]);
  }
  for (let r = 0; r < 3; r++) { const v0 = r / 3, v1 = (r + 1) / 3, a = skin(h, 1, v0, 1), c = skin(h, 1, v1, 1); face(b.colour(r ? colour : boot, 1.05), [-a[0], a[1], a[2]], a, c, [-c[0], c[1], c[2]], 'hull1', 3, 1, 0.8, 1, [0, 0, 1, 0.9]); }
}

/** Rows of cabin windows on a white block, with a deck edge and rail for every floor. */
function decks(k: Kit, d: Kit, z: number, y: number, wide: number, long: number, floors: number, r: () => number, share = 0.6): void {
  const w = k.get('paint'), g = k.get('glow'), dark = k.get('glass'); w.colour('#dfdcd3').box(0, y, z, wide, floors * 2.8, long, 0.75, 1);
  for (let f = 0; f < floors; f++) {
    const fy = y + f * 2.8; w.colour('#c3c0b6').box(0, fy + 2.62, z, wide + 1.8, 0.18, long + 1.8); railing(d.get('metal').colour('#d8d6ce'), [[wide / 2 + 0.8, fy + 2.8, z - long / 2 - 0.8], [wide / 2 + 0.8, fy + 2.8, z + long / 2 + 0.8]], 1, 2.4, 0.03); railing(d.get('metal'), [[-wide / 2 - 0.8, fy + 2.8, z - long / 2 - 0.8], [wide / 2 + 0.8, fy + 2.8, z - long / 2 - 0.8]], 1, 2.4, 0.03);
    const row = (n: number, at: (i: number) => [number, number, number, number]) => { for (let i = 0; i < n; i++) { const [x, zz, sx, sz] = at(i), on = r() < share; if (on) g.colour(r() < 0.75 ? '#ffd9a0' : '#cfe0ff', 1.1 + r() * 0.8).box(x, fy + 1.05, zz, sx, 0.95, sz); else dark.colour('#1a242d').box(x, fy + 1.05, zz, sx, 0.95, sz); } };
    const nx = Math.floor((wide - 1.5) / 2.3), nz = Math.floor((long - 1) / 2.3); for (const s of [-1, 1]) { row(nx, (i) => [(i - (nx - 1) / 2) * 2.3, z + s * (long / 2 + 0.02), 1.1, 0.05]); row(nz, (i) => [s * (wide / 2 + 0.02), z + (i - (nz - 1) / 2) * 2.3, 0.05, 1.1]); }
    g.colour('#ffe9c4', 2).box(wide / 2 + 0.5, fy + 2.56, z, 0.16, 0.05, 0.9);
  }
}

const BIG: Shape = { long: 292, beam: 32, deck: 15.5, sheer: 4.2, rake: 13, red: 2.4 };
/** The container ship's middle; its side lies a couple of metres off the fenders. */
const SHIP = { x: QUAY_FACE.x - 18.6, z: -36 } as const;

export function buildShip(yard: Yard, halos: Halos, field: LightField, beams: Beams): void {
  const rnd = mulberry32(5150), h = BIG, half = h.long / 2, house = half - 44; const at = (x: number, y: number, z: number): V3 => [SHIP.x + x, y, SHIP.z + z];
  put(yard, pose(SHIP.x, 0, SHIP.z), (k, d) => {
    hull(k, h, '#33496a', '#8f3324');
    // Name on the bow and amidships, draught marks, the anchor in its pocket.
    const lab = k.get(SLOT.label).colour('#ece9e2'), xs = h.beam / 2 + 0.06, name = (z: number, y: number, wide: number, cell: number) => { decal(lab, [xs, y, z + wide / 2], [xs, y, z - wide / 2], [xs, y + wide / 8, z - wide / 2], [xs, y + wide / 8, z + wide / 2], labelCell(cell)); decal(lab, [-xs, y, z - wide / 2], [-xs, y, z + wide / 2], [-xs, y + wide / 8, z + wide / 2], [-xs, y + wide / 8, z - wide / 2], labelCell(cell)); };
    name(-half + 62, 11.6, 24, LABEL.line + 1); name(18, 6.2, 62, LABEL.line + 1); for (const z of [-60, 70]) for (let i = 0; i < 9; i++) k.get('paint').colour('#ece9e2').box(xs, 2.8 + i * 0.6, z, 0.04, 0.24, 0.5);
    const a = skin(h, 0.045, 0.68, 1); for (const s of [-1, 1]) { k.get('paint').colour('#141618').box(s * (a[0] + 0.1), a[1] - 0.6, a[2], 0.6, 2.2, 1.6).colour('#3b3d40').bar([s * (a[0] + 0.5), a[1] - 1.6, a[2]], [s * (a[0] + 0.5), a[1] + 1.2, a[2]], 0.16, 6).bar([s * (a[0] + 0.55), a[1] - 1.5, a[2] - 1.1], [s * (a[0] + 0.55), a[1] - 1.5, a[2] + 1.1], 0.2, 6); }
    // Forecastle: windlasses, bollards, the foremast with its lamps.
    const y = deckAt(h, 0.05) - 0.9; for (const x of [-4, 4]) { k.get('paint').colour('#3f6a4c').box(x, y, -half + 22, 2.4, 1.5, 3); d.get('metal').colour('#8f9498').bar([x - 1.6, y + 1, -half + 19.5], [x + 1.6, y + 1, -half + 19.5], 0.75, 10, true); } k.get('paint').colour('#dfdcd3').cylinder(0, y, -half + 17, 0.45, 0.25, 13, 8).box(0, y + 9, -half + 17, 4, 0.2, 0.8); k.get('glow').colour('#f4f0e2', 3).box(-1.5, y + 8.8, -half + 17, 0.8, 0.12, 0.5).box(1.5, y + 8.8, -half + 17, 0.8, 0.12, 0.5);
    railing(d.get('metal').colour('#d8d6ce'), Array.from({ length: 14 }, (_, i) => skin(h, 0.02 + i * 0.05, 1, 1)), 1.1, 2.4, 0.035);
  });
  // Bays with lashing bridges between them.
  for (let bay = 0; bay < 19; bay++) {
    const z = -half + 34 + bay * 12.9; if (Math.abs(z - house) < 15 || z > half - 14) continue; const t = (z + half) / h.long, room = skin(h, Math.max(0.001, t - 0.02), 1, 1)[0] * 2 - 1.6, rows = Math.floor(room / (BOX_W + 0.05)), high = 3 + Math.floor(rnd() * 3.4), base = Math.max(h.deck, deckAt(h, t)) + 0.9;
    put(yard, pose(SHIP.x, base, SHIP.z + z), (k) => {
      for (let i = 0; i < rows; i++) { const x = (i - (rows - 1) / 2) * (BOX_W + 0.05), edge = i === 0 || i === rows - 1, tiers = Math.max(1, high + Math.floor(rnd() * 3) - 1 - (edge ? 1 : 0)); for (let q = 0; q < tiers; q++) inside(k, pose(x, q * BOX_H, 0), () => shipBox(k, Math.floor(rnd() * 1e6), q === tiers - 1, i >= rows - 3 || i === 0 || q >= tiers - 2, i % 2 === 0 || edge)); }
      const w = rows * 2.5, m = k.get('paint').colour('#5d6368'); for (let i = 0; i <= rows; i += 2) m.box(-w / 2 + (i / rows) * w, -0.9, 6.45, 0.18, 9.4, 0.18); for (const yy of [1.6, 4.4, 7.2]) m.box(0, yy, 6.45, w, 0.12, 0.42);
    });
    halos.add(...at(h.beam / 2 - 0.4, h.deck + 9, z + 6.5), 1.1, '#ffd9a0', 0.55);
  }
  put(yard, pose(SHIP.x, h.deck - 0.4, SHIP.z + house), (k, d) => {
    decks(k, d, 0, 0, 27, 12, 8, rnd); const w = k.get('paint').colour('#e6e2da'), g = k.get('glow');
    // Wheelhouse with wings over the whole beam, radar mast, funnel with the line's band.
    w.box(0, 22.4, -1, 38, 0.4, 8.5).box(0, 22.8, -0.5, 24, 2.8, 7.2, 0.8, 1).box(0, 25.6, -0.5, 25.4, 0.3, 8.4); for (let i = 0; i < 12; i++) g.colour('#a9ccff', 0.7).box(-10.6 + i * 1.93, 23.7, -4.13, 1.6, 1.3, 0.05); for (const s of [-1, 1]) { for (let i = 0; i < 3; i++) g.colour('#a9ccff', 0.7).box(s * 12.03, 23.7, -3 + i * 2.1, 0.05, 1.3, 1.7); w.box(s * 18, 22.8, -1, 2.2, 2.3, 4.2, 0.8, 1); g.colour('#a9ccff', 0.7).box(s * 19.12, 23.8, -1, 0.05, 0.9, 3.4); }
    railing(d.get('metal').colour('#d8d6ce'), [[19, 22.8, -5.2], [12, 22.8, -5.2]], 1, 1.8); const m = k.get('metal').colour('#d8d6ce'); m.bar([0, 25.9, 0], [0, 38, 0], 0.22, 7).bar([-3.4, 33, 0], [3.4, 33, 0], 0.1, 5).bar([-2, 35.4, 0], [2, 35.4, 0], 0.08, 5).box(0, 30, -0.9, 3.8, 0.35, 0.35).box(0, 31.6, -0.8, 2.4, 0.25, 0.25).sphere(-4.5, 27, 1, 1.0, 10).sphere(5.2, 26.7, 1, 0.7, 10);
    w.colour('#26303b').box(0, 0, 10.5, 8, 28, 6.5, 0.7, 1).colour('#d0502c').box(0, 21, 10.5, 8.08, 3, 6.58).colour('#141618').box(0, 28, 10.5, 8.2, 0.7, 6.7); for (const x of [-2, 0, 2]) k.get('metal').colour('#3b3d40').cylinder(x, 28.6, 10.5, 0.5, 0.45, 1.8, 9);
    // Lifeboats on their davits.
    for (const s of [-1, 1]) for (const z of [-2.8]) { w.colour('#dd5a1c').sphere(s * 15.6, 9.6, z, 1.5, 10, 0.95).bar([s * 15.6, 9.6, z - 2.2], [s * 15.6, 9.6, z + 2.2], 1.42, 10, true).sphere(s * 15.6, 9.6, z + 2.2, 1.42, 9).sphere(s * 15.6, 9.6, z - 2.2, 1.42, 9).colour('#dfdcd3'); for (const e of [-2, 2]) w.bar([s * 13.6, 8.2, z + e], [s * 14.4, 12.6, z + e], 0.14, 5).bar([s * 14.4, 12.6, z + e], [s * 15.8, 12.8, z + e], 0.14, 5); }
  });
  halos.add(...at(0, h.deck + 38, house), 1.6, '#fff0d8', 1.4); halos.add(...at(19, h.deck + 23.6, house - 3), 1.2, '#30ff60', 1.2); halos.add(...at(-19, h.deck + 23.6, house - 3), 1.2, '#ff3020', 1.2);
  lamp(field, ...at(20, h.deck + 14, house - 10), '#ffe0b0', 20, 34); lamp(field, ...at(0, h.deck + 26, house - 24), '#ffe6c0', 26, 44); lamp(field, ...at(0, h.deck + 12, -half + 8), '#eef2ff', 22, 34);
  // Flood lamps under the rail light the plates and the quay edge below.
  for (let z = -half + 40; z < half - 20; z += 24) { const p = at(h.beam / 2 + 0.7, h.deck + 0.4, z); halos.add(...p, 0.9, '#ffcf90', 0.8); lamp(field, p[0] + 2.4, p[1] - 0.6, p[2], '#ffc37c', 11, 22); if (Math.round(z / 24) % 2) beams.add(...p, 12, 4, '#ffc37c', 0.18); }
  // Gangway with a net below it, and the mooring lines with their rat guards.
  put(yard, pose(0, 0, 0), (k, d) => {
    const sx = SHIP.x + h.beam / 2, zg = SHIP.z + house - 14; stairs(k.get('metal').colour('#b9bec1'), d.get('metal').colour('#d8d6ce'), [sx + 0.9, h.deck - 0.6, zg - 17], [sx + 1.5, QUAY.deck + 0.3, zg], [0.5, 0, 0]); lamp(field, sx + 2.4, QUAY.deck + 3, zg, '#ffe0b0', 6, 10);
    const rope = d.get('paint').colour('#c9b98e'), at2 = (z: number): V3 => [QUAY_FACE.x + 1.2, QUAY.deck + 0.7, z], lead = (t: number): V3 => { const q = skin(h, t, 0.97, 1); return [SHIP.x + q[0] * 0.98, q[1], SHIP.z + q[2]]; };
    for (const [t, zq] of [[0.02, SHIP.z - half - 24], [0.03, SHIP.z - half - 6], [0.07, SHIP.z - half + 34], [0.93, SHIP.z + half - 40], [0.985, SHIP.z + half + 8], [0.99, SHIP.z + half + 26]] as const) for (const o of [0, 0.5]) { const a = lead(t), b = at2(zq + o); a[2] += o; sag(rope, a, b, 1.3, 0.055, 9); sag(k.get('paint').colour('#a89a74'), a, b, 1.3, 0.03, 5); d.get('metal').colour('#d99a1e').cylinder(a[0] + (b[0] - a[0]) * 0.12, a[1] + (b[1] - a[1]) * 0.12 - 1.0, a[2] + (b[2] - a[2]) * 0.12, 0.5, 0.05, 0.12, 9); }
  });
}

/** Ferry, tug, pilot boat and buoys around the port. */
export function buildBoats(yard: Yard, halos: Halos, field: LightField): void {
  const r = mulberry32(6161), F: Shape = { long: 128, beam: 19, deck: 7.5, sheer: 3, rake: 9, red: 1.4 }, fm = pose(76, 0, QUAY.z - 3.2 - 11.4, Math.PI / 2);
  put(yard, fm, (k, d, world) => {
    hull(k, F, '#e6e4dc', '#2d5a80'); const p = k.get('paint'); for (const s of [-1, 1]) p.colour('#c43a2a').box(s * 9.55, 5.9, 6, 0.05, 0.7, 100).box(s * 9.55, 4.8, 6, 0.05, 0.35, 100);
    decks(k, d, 4, 6.6, 17.4, 92, 2, r, 0.86); decks(k, d, 0, 12.2, 15, 70, 1, r, 0.8); p.colour('#e6e2da').box(0, 15, -31, 17, 2.6, 7, 0.8, 1); for (let i = 0; i < 8; i++) k.get('glow').colour('#a9ccff', 0.8).box(-7.3 + i * 2.1, 15.9, -34.52, 1.8, 1.2, 0.05);
    p.colour('#c43a2a').box(0, 15, 18, 5, 7.5, 8, 0.8, 1).colour('#141618').box(0, 22.5, 18, 5.2, 0.7, 8.2); for (const s of [-1, 1]) for (const z of [-14, -4, 6]) p.colour('#dd5a1c').bar([s * 9.4, 13.6, z - 2], [s * 9.4, 13.6, z + 2], 0.95, 9).sphere(s * 9.4, 13.6, z - 2, 0.95, 8).sphere(s * 9.4, 13.6, z + 2, 0.95, 8); k.get('metal').colour('#d8d6ce').bar([0, 17.6, -30], [0, 27, -30], 0.18, 6);
    // Strings of bulbs from bow to mast to stern.
    const bulbs = (a: V3, b: V3) => sag(d.get('paint').colour('#1a1b1e'), a, b, 1.6, 0.02, 14, (q) => { k.get('glow').colour('#ffd9a0', 2.4).box(q[0], q[1] - 0.1, q[2], 0.22, 0.22, 0.22); }); bulbs([0, 10.5, -60], [0, 27, -30]); bulbs([0, 27, -30], [0, 22.6, 18]); bulbs([0, 22.6, 18], [0, 13.6, 58]);
    const m = world(0, 27, -30); halos.add(...m, 1.4, '#fff0d8', 1.3); for (let z = -40; z <= 44; z += 21) { const q = world(-11, 11, z); lamp(field, ...q, '#ffdca8', 7, 17); }
  });
  const T: Shape = { long: 26, beam: 9, deck: 2.6, sheer: 1.8, rake: 2.4, red: 0.5 };
  for (const [x, z, yaw] of [[-92, 40, 0.25], [150, -346, 1.4], [-120, -170, 2.6]] as const) put(yard, pose(x, 0, z, yaw), (k, d, world) => {
    hull(k, T, '#7a2f26', '#26282b'); const p = k.get('paint'); p.colour('#dfdcd3').box(0, 1.8, -1.5, 5.6, 2.8, 8, 0.75, 1).box(0, 4.6, -3, 4.2, 2.6, 4.2, 0.8, 1).colour('#c9a227').box(0, 7.2, -3, 4.6, 0.2, 4.8).colour('#26303b').cylinder(1.3, 4.4, 1.4, 0.55, 0.5, 3.6, 10).cylinder(-1.3, 4.4, 1.4, 0.55, 0.5, 3.6, 10); k.get('glow').colour('#ffe2b0', 1.1).box(0, 5.7, -5.12, 3.6, 1.1, 0.05).box(2.12, 5.7, -3, 0.05, 1.1, 3.4).box(-2.12, 5.7, -3, 0.05, 1.1, 3.4).box(2.82, 2.9, -1.5, 0.05, 0.8, 5).box(-2.82, 2.9, -1.5, 0.05, 0.8, 5);
    k.get('metal').colour('#d8d6ce').bar([0, 7.4, -2.4], [0, 13, -2.4], 0.12, 6); for (let i = 0; i < 9; i++) { const q = skin(T, 0.02 + i * 0.12, 0.92, 1); for (const s of [-1, 1]) d.get('paint').colour('#141517').sphere(s * q[0], q[1], q[2], 0.5, 8, 1); } ladder(d.get('metal').colour('#d8d6ce'), [2.3, 4.6, -1], 2.6, [0, 0, 0.22], [1, 0, 0], false);
    halos.add(...world(0, 13, -2.4), 1.3, '#fff0d8', 1.4); halos.add(...world(0, 11.6, -2.4), 1.0, '#ff3020', 1.1); lamp(field, ...world(0, 6, 6), '#ffe2b0', 9, 16); lamp(field, ...world(4, 6, -6), '#ffe2b0', 8, 14);
  });
  for (const [x, z, c] of [[-150, 120, '#ff3020'], [-170, -60, '#30ff60'], [-140, -290, '#ff3020'], [30, -420, '#30ff60'], [260, -400, '#ff3020'], [-60, -400, '#30ff60']] as const) put(yard, pose(x, 0, z, r()), (k) => { const p = k.get('paint').colour(c === '#ff3020' ? '#b8342a' : '#2f7a4a'); p.cylinder(0, -0.6, 0, 1.5, 1.5, 1.4, 12); for (let i = 0; i < 4; i++) p.bar([Math.cos(i * 1.571) * 1.1, 0.8, Math.sin(i * 1.571) * 1.1], [0, 4.6, 0], 0.09, 4); k.get('glow').colour(c, 3).box(0, 4.6, 0, 0.35, 0.4, 0.35); halos.add(x, 4.8, z, 2.4, c, 1.3); });
}
