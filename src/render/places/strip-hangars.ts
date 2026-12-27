import { Matrix4, Vector3 } from 'three';
import { mulberry32 } from '../../core/math.ts';
import type { Kit } from '../kit.ts';
import type { LightField } from '../light-field.ts';
import { inside as placed, panel } from './docks-chunks.ts';
import { type Halos, lamp } from './docks-lights.ts';
import { type Atlas, at, type Chunks, printed, type V3 } from './ring-kit.ts';
import { type ParkedKind, parkedCar } from './strip-cars.ts';
import { DECK, HANGAR, HANGARS } from './strip-plan.ts';
import { parkedColour } from './strip-start.ts';

/** Old arched hangars with their doors towards the strip. Local frame: +z out of the door, x along the front, floor at 0. */

const W = HANGAR.width / 2, D = HANGAR.depth / 2, SIDE = 2.6, RISE = HANGAR.height - SIDE, SEG = 16, DOOR = { w: 11.4, h: 7.4 } as const;
/** The corrugated sheet sits in the kit's roof tile slot. */
const SHEET = 'tile';

/** Outline of the arch, left foot to right foot. */
const outline = (grow = 0): [number, number][] => [[-W - grow, 0], ...Array.from({ length: SEG + 1 }, (_, i): [number, number] => { const a = Math.PI - (i / SEG) * Math.PI; return [Math.cos(a) * (W + grow), SIDE + Math.sin(a) * (RISE + grow)]; }), [W + grow, 0]];

export function buildHangars(chunks: Chunks, atlas: Atlas, lamps: LightField, halos: Halos, people: Matrix4[]): void {
  HANGARS.forEach((h, i) => {
    const m = at(h.x, DECK - 0.08, h.z, -Math.PI / 2), k = chunks.kit(h.x, h.z), rnd = mulberry32(300 + i * 17), world = (x: number, y: number, z: number): V3 => { const v = new Vector3(x, y, z).applyMatrix4(m); return [v.x, v.y, v.z]; };
    k.at(m, () => { shell(k, i, h.open); if (h.open) fittings(k, i, rnd); });
    const sign = chunks.sign(h.x, h.z); sign.matrix = m;
    if (i % 3 === 0) printed(sign, atlas.row('works'), 0, DOOR.h + 1.35, D + 0.30, 17, 1.2);
    for (const e of h.open ? [-1, 1] : [-1]) printed(sign, atlas.cell('marks', 5 + i), e * (h.open ? DOOR.w + 2.2 : DOOR.w - 2.4), 3.6, D + (h.open ? 0.62 : 0.36), 2.6, 2.6);
    sign.matrix = new Matrix4();
    // Lamps over the door, and warm light spilling out over the apron.
    for (const x of [-7.5, 7.5]) { const p = world(x, DOOR.h + 0.55, D + 1.05); lamp(lamps, p[0], p[1], p[2], '#ffd9a0', 5, 20); halos.add(p[0], p[1] - 0.1, p[2], 1.6, '#ffd9a0', 0.5); }
    if (!h.open) return;
    for (const z of [-10, 2, 13]) for (const x of [-7, 7]) { const p = world(x, 7.6, z); lamp(lamps, p[0], p[1], p[2], '#ffdfb0', 4.6, 22); }
    const out = world(0, 5, D + 3); lamp(lamps, out[0], out[1], out[2], '#ffcf94', 9, 27); const g = world(0, 4.4, D - 2); halos.add(g[0], g[1], g[2], 17, '#ffc27a', 0.075);
    for (let q = 0; q < 6; q++) { const p = world(-9 + rnd() * 18, 0.03, -8 + rnd() * 26); people.push(at(p[0], p[1], p[2], rnd() * 6.28)); }
  });
}

/** Ribs, sheets, gable ends and the big sliding doors. */
function shell(k: Kit, index: number, open: boolean): void {
  const out = outline(), sheet = k.get(SHEET), tone = ['#8e9a94', '#a39c8c', '#8b9398', '#9c8f80'][index % 4]!, bays = 7;
  for (let b = 0; b < bays; b++) for (let i = 0; i + 1 < out.length; i++) {
    const [xa, ya] = out[i]!, [xb, yb] = out[i + 1]!, z0 = D - (b * 2 * D) / bays, z1 = D - ((b + 1) * 2 * D) / bays, rust = (i * 7 + b * 13 + index * 5) % 11 === 0;
    sheet.colour(rust ? '#8a6047' : tone, 0.85 + 0.3 * ((i * 5 + b * 3) % 4) / 4).quad([xa, ya, z1], [xa, ya, z0], [xb, yb, z0], [xb, yb, z1]);
    if (open) sheet.colour('#8f8878', 0.8).quad([xa * 0.985, ya * 0.985, z0], [xa * 0.985, ya * 0.985, z1], [xb * 0.985, yb * 0.985, z1], [xb * 0.985, yb * 0.985, z0]);
  }
  const steel = k.get('paint').colour('#3a4046'); if (open) for (let b = 0; b <= bays; b++) { const z = D - 0.3 - (b * (2 * D - 0.6)) / bays; for (let i = 0; i + 1 < out.length; i++) steel.bar([out[i]![0] * 0.965, out[i]![1] * 0.965, z], [out[i + 1]![0] * 0.965, out[i + 1]![1] * 0.965, z], 0.12, 4); }
  // A thick rolled edge round the front, then the gable: posts either side of the door and the sheet above it.
  for (let i = 0; i + 1 < out.length; i++) k.get('paint').colour('#5d655f').bar([out[i]![0], out[i]![1], D + 0.05], [out[i + 1]![0], out[i + 1]![1], D + 0.05], 0.2, 5);
  gable(k, D, 1, tone, true, open); gable(k, -D, -1, tone, false, open);
  if (open) gable(k, -D + 0.12, 1, '#857e70', false, false);
  const p = k.get('paint'), leaf = DOOR.w / 2 + 0.2;
  k.get('metal').colour('#6e757b').box(0, DOOR.h + 0.05, D + 0.42, 2 * W - 4, 0.22, 0.34);
  // Four leaves: pushed out to the sides, or drawn together with a line of light between them.
  const at4 = open ? [-DOOR.w - 0.3, -DOOR.w + 1.6, DOOR.w - 1.6, DOOR.w + 0.3] : [-1.5 * leaf - 0.04, -0.5 * leaf - 0.02, 0.5 * leaf + 0.02, 1.5 * leaf + 0.04];
  at4.forEach((x, i) => { const z = D + 0.22 + (i % 3 === 0 ? 0.24 : 0), w = open ? 4.0 : leaf; sheet.colour('#6f7d78', 0.95).box(x, 0.12, z, w, DOOR.h, 0.10, 0.75, 1); p.colour('#4a524e').box(x, 0.12, z + 0.07, w, 0.22, 0.06).box(x, DOOR.h - 0.1, z + 0.07, w, 0.22, 0.06).box(x - w / 2 + 0.1, 0.12, z + 0.07, 0.2, DOOR.h, 0.06).box(x + w / 2 - 0.1, 0.12, z + 0.07, 0.2, DOOR.h, 0.06); });
  if (!open) k.get('glow').colour('#ffc27a', 1.6).box(0, 0.2, D + 0.16, 0.05, DOOR.h - 0.3, 0.02);
  for (const x of [-7.5, 7.5]) { k.get('metal').colour('#4c5257').bar([x, DOOR.h + 1.0, D + 0.1], [x, DOOR.h + 1.15, D + 0.95], 0.04, 5); p.colour('#23262b').cylinder(x, DOOR.h + 0.62, D + 1.05, 0.34, 0.10, 0.34, 10); k.get('glow').colour('#ffe2b0', 5).cylinder(x, DOOR.h + 0.57, D + 1.05, 0.22, 0.22, 0.05, 10); }
  // A row of high windows in the gable, some panes lit, some boarded.
  for (let i = -4; i <= 4; i++) { const lit = open || (i + index) % 4 === 0; k.get(lit ? 'glow' : 'glass').colour(lit ? '#ffcf8a' : '#1a222a', lit ? 0.9 : 1).box(i * 1.7, DOOR.h + 2.3 - Math.abs(i) * 0.04, D + 0.08, 1.4, 0.7, 0.04); }
}

function gable(k: Kit, z: number, facing: 1 | -1, tone: string, door: boolean, open: boolean): void {
  const b = k.get(SHEET).colour(tone, 0.92), pts = outline().slice(1, -1), quad = (a: V3, c: V3, d: V3, e: V3): void => { if (facing > 0) b.quad(a, c, d, e); else b.quad(c, a, e, d); };
  for (let i = 0; i + 1 < pts.length; i++) {
    const [xa, ya] = pts[i]!, [xb, yb] = pts[i + 1]!, mid = (xa + xb) / 2, base = door && open && Math.abs(mid) < DOOR.w ? DOOR.h : 0;
    if (base > Math.min(ya, yb)) continue;
    const mida = (base + ya) / 2, midb = (base + yb) / 2; quad([xa, base, z], [xb, base, z], [xb, midb, z], [xa, mida, z]); quad([xa, mida, z], [xb, midb, z], [xb, yb, z], [xa, ya, z]);
  }
}

/** Floor, benches, shelves, a lift with a car on it, more cars, strip lights and an oil drum or five. */
function fittings(k: Kit, index: number, rnd: () => number): void {
  const p = k.get('paint'), g = k.get('glow'), m = k.get('metal');
  panel(k.get('concrete').colour('#b7afa0'), [-W + 0.4, 0.02, D + 0.2], [W - 0.4, 0.02, D + 0.2], [W - 0.4, 0.02, -D + 0.2], [-W + 0.4, 0.02, -D + 0.2], 10, 12);
  for (const x of [-7, 0, 7]) for (const z of [-12, -3, 6, 14]) { p.colour('#2a2d33').box(x, 7.95, z, 0.4, 0.12, 2.8); g.colour('#fff0d4', 3.2).box(x, 7.90, z, 0.26, 0.04, 2.6); m.colour('#565c62').bar([x, 8.05, z - 1], [x, 10.3, z - 1], 0.015, 3).bar([x, 8.05, z + 1], [x, 10.3, z + 1], 0.015, 3); }
  // Back wall: benches, tool boards, a flag.
  for (let i = 0; i < 5; i++) { const x = -10 + i * 5; p.colour('#4a3626').box(x, 0.86, -D + 1.1, 4.2, 0.1, 1.1).colour('#6d5842').box(x - 1.9, 0, -D + 1.1, 0.12, 0.86, 1).box(x + 1.9, 0, -D + 1.1, 0.12, 0.86, 1); p.colour('#2b3a42').box(x, 1.5, -D + 0.42, 3.8, 1.7, 0.06); for (let q = 0; q < 7; q++) m.colour('#c9ced3').box(x - 1.6 + q * 0.52, 1.7 + (q % 3) * 0.14, -D + 0.48, 0.07, 0.8 - (q % 3) * 0.18, 0.03); p.colour(['#b3260f', '#1d4f8f', '#d79a34'][i % 3]!).box(x + 0.8, 0.96, -D + 1.1, 0.7, 0.42, 0.5); }
  p.colour('#b3260f').box(0, 4.0, -D + 0.36, 6.4, 1.2, 0.05).colour('#ece9e2').box(0, 5.2, -D + 0.36, 6.4, 1.2, 0.05);
  const kinds: readonly ParkedKind[] = ['coupe', 'fastback', 'rail', 'pickup'], car = (x: number, y: number, z: number, yaw: number, kind: ParkedKind, up = false): void => placed(k, at(x, y, z, yaw), () => parkedCar(k, kind, parkedColour(rnd()), up));
  // On the two-post lift, then nose out on the floor.
  car(-8.4, 1.7, 1, 0, kinds[index % 2]!); for (const e of [-1, 1]) p.colour('#1d4f8f').box(-8.4 + e * 1.55, 0, 1, 0.32, 3.4, 0.42).box(-8.4 + e * 1.0, 1.62, 1, 1.0, 0.12, 0.16);
  car(-0.6, 0.02, 7.4, Math.PI + 0.12, kinds[(index + 1) % 4]!, index % 2 === 0); car(7.4, 0.02, 4.6, Math.PI - 0.22, kinds[(index + 2) % 4]!); car(3.6, 0.02, -7.2, 0.5, kinds[(index + 3) % 2]!, true);
  for (let i = 0; i < 6; i++) { const x = 12.2 + (i % 2) * 0.75, z = -13 + Math.floor(i / 2) * 0.8; p.colour(['#2f6148', '#b3260f', '#24486f'][i % 3]!).cylinder(x, 0.02, z, 0.31, 0.31, 0.92, 12); }
  for (let i = 0; i < 4; i++) for (let q = 0; q < 4; q++) p.colour('#15171a').cylinder(-13.2 + (i % 2) * 0.8, 0.02 + q * 0.27, -9 + Math.floor(i / 2) * 0.85, 0.34, 0.34, 0.25, 12);
  for (let i = 0; i < 3; i++) { m.colour('#b8371c').box(11.6, 0.1, 9 - i * 2.2, 0.75, 1.05, 1.1).colour('#d0d5da').box(11.21, 0.35, 9 - i * 2.2, 0.02, 0.02, 0.9).box(11.21, 0.65, 9 - i * 2.2, 0.02, 0.02, 0.9); }
}
