import { Matrix4, Vector3 } from 'three';
import { mulberry32 } from '../../core/math.ts';
import type { Kit } from '../kit.ts';
import type { LightField } from '../light-field.ts';
import { type Halos, lamp } from './docks-lights.ts';
import { type Atlas, at, type Chunks, printed, type V3 } from './ring-kit.ts';
import { type ParkedKind, parkedCar } from './strip-cars.ts';
import { DECK, PITCHES, type Pitch, PLANE, TOWER, WATER_TOWER, WINDSOCK } from './strip-plan.ts';
import { slice } from './strip-signs.ts';
import { parkedColour } from './strip-start.ts';

/** The rest of the airfield: control tower, team canopies, food stalls, an old aeroplane, windsock and water tower. */

export interface FieldOut { readonly people: Matrix4[]; /** Where the grills smoke. */ readonly smoke: V3[] }

export function buildField(chunks: Chunks, atlas: Atlas, lamps: LightField, halos: Halos, out: FieldOut): void {
  controlTower(chunks, atlas, lamps, halos, out.people);
  for (const p of PITCHES) if (p.kind === 'team') team(chunks, atlas, lamps, halos, p, out.people); else food(chunks, atlas, lamps, halos, p, out);
  aeroplane(chunks); windsock(chunks, lamps, halos); waterTower(chunks, halos);
}

/** White concrete stairs-and-offices block with a glass cab on top, race control for the night. */
function controlTower(chunks: Chunks, atlas: Atlas, lamps: LightField, halos: Halos, people: Matrix4[]): void {
  const { x, z } = TOWER, k = chunks.kit(x, z), m = at(x, DECK - 0.1, z, -Math.PI / 2), H = 11.4;
  k.at(m, () => { // +z faces the strip
    const c = k.get('concrete'), p = k.get('paint'), g = k.get('glass'), s = k.get('metal'), glow = k.get('glow');
    c.colour('#d9d4c6').box(0, -0.6, 0, 7.6, H + 0.6, 7.6, 0.78, 1).colour('#c3bdae').box(0, -0.6, 0, 9.4, 4.4, 9.4, 0.75, 1);
    p.colour('#b3260f').box(0, 3.55, 0, 9.5, 0.28, 9.5).box(0, H - 0.5, 0, 7.72, 0.5, 7.72);
    for (let f = 0; f < 3; f++) for (let i = -1; i <= 1; i++) { const y = f === 0 ? 1.1 : 1.2 + f * 3.15, w = f === 0 ? 4.72 : 3.82, on = (f * 3 + i + 5) % 4 !== 0; (on ? glow : g).colour(on ? '#ffd79a' : '#1d2831', on ? 1.0 : 1).box(i * 2.15, y + 0.5, w, 1.5, 1.25, 0.05); p.colour('#4b5157').box(i * 2.15, y + 0.42, w + 0.04, 1.7, 0.09, 0.12).box(i * 2.15, y + 1.08, w + 0.04, 0.06, 1.25, 0.05); }
    // Walkway, rail, and the cab leaning out over it.
    c.colour('#cfcabd').box(0, H, 0, 10.6, 0.34, 10.6); for (const [ax, az, bx, bz] of [[-5.2, 5.2, 5.2, 5.2], [5.2, 5.2, 5.2, -5.2], [5.2, -5.2, -5.2, -5.2], [-5.2, -5.2, -5.2, 5.2]] as const) { s.colour('#c9ced3'); for (const y of [0.75, 1.3]) s.bar([ax, H + 0.34 + y, az], [bx, H + 0.34 + y, bz], 0.03, 4); for (let i = 0; i < 6; i++) { const t = i / 6; s.bar([ax + (bx - ax) * t, H + 0.34, az + (bz - az) * t], [ax + (bx - ax) * t, H + 1.64, az + (bz - az) * t], 0.028, 4); } }
    const n = 8, r0 = 3.5, r1 = 4.35, y0 = H + 1.25, y1 = H + 3.75, ring = (r: number, i: number): [number, number] => { const a = (i / n) * Math.PI * 2 + Math.PI / n; return [Math.sin(a) * r, Math.cos(a) * r]; };
    for (let i = 0; i < n; i++) { const [ax, az] = ring(r0, i), [bx, bz] = ring(r0, i + 1), [cx, cz] = ring(r1, i + 1), [dx, dz] = ring(r1, i); p.colour('#e6e1d4').quad([ax, H + 0.34, az], [bx, H + 0.34, bz], [bx, y0, bz], [ax, y0, az]); glow.colour('#8fd0c8', 0.42).quad([ax, y0, az], [bx, y0, bz], [cx, y1, cz], [dx, y1, dz]); p.colour('#33383e').bar([ax, y0, az], [dx, y1, dz], 0.09, 5).bar([ax, y0, az], [bx, y0, bz], 0.07, 5); }
    p.colour('#e6e1d4').cylinder(0, y1, 0, 4.9, 4.9, 0.36, 8).colour('#b3260f').cylinder(0, y1 + 0.36, 0, 4.7, 4.3, 0.22, 8); s.colour('#c9ced3').cylinder(1.2, y1 + 0.5, -1, 0.08, 0.04, 5.6, 6).cylinder(-1.5, y1 + 0.5, 0.6, 0.05, 0.03, 3.6, 5).bar([0.5, y1 + 3.6, -1], [1.9, y1 + 3.6, -1], 0.025, 4).bar([0.7, y1 + 4.4, -1], [1.7, y1 + 4.4, -1], 0.025, 4);
    for (let i = 0; i < 3; i++) p.colour('#d8d3c6').box(-2.6 + i * 2.4, H + 0.34, 4.5, 1.2, 0.75, 0.5); glow.colour('#ff2a12', 4).cylinder(1.2, y1 + 6.1, -1, 0.12, 0.12, 0.2, 8);
  });
  const sign = chunks.screen(x, z); sign.matrix = m; printed(sign, atlas.row('SUZAKU RING'), 0, H - 1.35, 3.86, 7.2, 0.95); sign.matrix = new Matrix4().copy(m).multiply(new Matrix4().makeRotationY(Math.PI / 2)); printed(sign, atlas.row('SUZAKU RING'), 0, H - 1.35, 3.86, 7.2, 0.95); sign.matrix = new Matrix4();
  halos.add(x, DECK + H + 2.6, z, 11, '#9fe0d6', 0.07); halos.add(x + 1, DECK + H + 9.8, z + 1.2, 2.2, '#ff2a1a', 0.9);
  lamp(lamps, x - 6.4, DECK + H - 0.6, z, '#ffe2b8', 5, 20); lamp(lamps, x, DECK + 5, z + 8, '#ffd9a0', 6, 14);
  for (const [dx, dz, yaw] of [[-4.6, -2.4, -1.5], [-4.7, 0.6, -1.7], [-4.6, 2.9, -1.4]] as const) people.push(at(x + dx, DECK + H + 0.24, z + dz, yaw));
}

/** A pop-up canopy with a car under it, tools, chairs, and the trailer it came in. */
function team(chunks: Chunks, atlas: Atlas, lamps: LightField, halos: Halos, { x, z, seed }: Pitch, people: Matrix4[]): void {
  const rnd = mulberry32(60 + seed * 31), k = chunks.kit(x, z), m = at(x, DECK - 0.06, z, -Math.PI / 2 + (rnd() - 0.5) * 0.12), colour = parkedColour(rnd()), w = 3.3, d = 3.1, h = 2.75, v = new Vector3();
  const world = (px: number, py: number, pz: number): V3 => { v.set(px, py, pz).applyMatrix4(m); return [v.x, v.y, v.z]; }, kinds: readonly ParkedKind[] = ['fastback', 'coupe', 'rail', 'pickup'];
  k.at(m, () => {
    const p = k.get('paint'), s = k.get('metal'), g = k.get('glow');
    for (const ex of [-w, w]) for (const ez of [-d, d]) s.colour('#c9ced3').bar([ex, 0, ez], [ex, h, ez], 0.04, 5);
    const top: V3 = [0, h + 1.25, 0], c: V3[] = [[-w, h, d], [w, h, d], [w, h, -d], [-w, h, -d]]; for (let i = 0; i < 4; i++) { const a = c[i]!, b = c[(i + 1) % 4]!; p.colour(colour, i % 2 ? 0.88 : 1).quad(a, b, top, top).colour(colour, 0.5).quad(b, a, top, top); p.colour(colour).quad([a[0], h - 0.32, a[2]], [b[0], h - 0.32, b[2]], b, a).quad([b[0], h - 0.32, b[2]], [a[0], h - 0.32, a[2]], a, b, 0.6, 0.6); }
    for (const e of [-1, 1]) g.colour('#f4f8ff', 3.4).box(e * 1.6, h - 0.1, 0, 0.1, 0.05, 2.4);
    parkedCar(k, kinds[(seed + 1) % 4]!, parkedColour(rnd()), rnd() < 0.55);
    p.colour('#b3260f').box(-2.7, 0, 1.6, 0.6, 0.95, 1.0).colour('#1c1e22').box(-2.7, 0.95, 1.6, 0.64, 0.05, 1.04).colour('#ece9e2').box(2.7, 0.7, -1.9, 0.7, 0.05, 1.5); s.colour('#9aa1a8').box(2.7, 0, -1.9, 0.08, 0.7, 1.2);
    for (let q = 0; q < 4; q++) p.colour('#15171a').cylinder(2.75, q * 0.3, 1.9, 0.36, 0.36, 0.28, 12); for (let q = 0; q < 3; q++) p.colour(q % 2 ? '#24486f' : '#b3260f').cylinder(-2.5 + q * 0.4, 0, -2.5, 0.15, 0.15, 0.42, 8);
    trailer(k, 0, -9.6, colour, rnd() < 0.5);
  });
  const sign = chunks.sign(x, z); sign.matrix = m; printed(sign, slice(atlas, 'teams', seed % 4, 4), 0, 2.35, -7.02, 3.8, 0.95); sign.matrix = new Matrix4();
  const l = world(0, h - 0.2, 0.4); lamp(lamps, l[0], l[1], l[2], '#eef3ff', 4, 11); halos.add(l[0], l[1] - 0.1, l[2], 3.4, '#dfe9ff', 0.18);
  for (let q = 0; q < 4; q++) { const a = world((rnd() < 0.5 ? -1 : 1) * (1.5 + rnd() * 0.9), 0, -2.8 + rnd() * 6.4); people.push(at(a[0], a[1], a[2], rnd() * 6.28)); }
}

/** Box trailer or a flat one with ramps, doors towards the canopy. */
function trailer(k: Kit, x: number, z: number, colour: string, tall: boolean): void {
  const p = k.get('paint'), h = tall ? 3.1 : 2.5; p.colour('#ece9e2').box(x, 0.62, z, 2.45, h, 5.1, 0.85, 1).colour(colour).box(x, 1.35, z, 2.48, 0.62, 5.13).colour('#1b1c20').box(x, 0.42, z, 2.3, 0.22, 5.2).colour('#d8d3c6').box(x, 0.66, z + 2.58, 2.2, h - 0.2, 0.05).colour('#33383e').box(x, 0.66, z + 2.62, 0.05, h - 0.2, 0.03);
  for (const e of [-1, 1]) for (const dz of [-0.5, 0.45]) { p.colour('#121316').bar([x + e * 1.02, 0.36, z + dz], [x + e * 1.28, 0.36, z + dz], 0.36, 12); k.get('metal').colour('#b9bfc5').bar([x + e * 1.27, 0.36, z + dz], [x + e * 1.295, 0.36, z + dz], 0.2, 10); }
  for (const e of [-1, 1]) k.get('glow').colour('#ff3a1e', 1.2).box(x + e * 1.0, 0.5, z + 2.6, 0.24, 0.1, 0.05);
}

/** A stall with a striped awning, a string of bulbs and something on the grill. */
function food(chunks: Chunks, atlas: Atlas, lamps: LightField, halos: Halos, { x, z, seed }: Pitch, out: FieldOut): void {
  const rnd = mulberry32(500 + seed), k = chunks.kit(x, z), m = at(x, DECK - 0.1, z, Math.PI / 2), i = seed % 4, awning = ['#c2271a', '#d98a1c', '#e3c12e', '#1f5a46'][i]!, v = new Vector3();
  const world = (px: number, py: number, pz: number): V3 => { v.set(px, py, pz).applyMatrix4(m); return [v.x, v.y, v.z]; };
  k.at(m, () => { // +z faces the strip and the people in front
    const p = k.get('paint'), g = k.get('glow'); p.colour('#ddd6c4').box(0, 0.3, -0.7, 4.4, 2.5, 2.1, 0.8, 1).colour('#1b1c20').box(0, 0.05, -0.7, 4.2, 0.26, 1.9); g.colour('#ffdba0', 1.5).box(0, 1.35, 0.37, 3.7, 1.15, 0.03); p.colour('#8a6a48').box(0, 1.22, 0.62, 3.9, 0.08, 0.56).colour(awning).box(0, 0.36, 0.38, 4.1, 0.84, 0.03);
    for (let q = 0; q < 8; q++) { p.colour(q % 2 ? '#f1ead9' : awning); const a = -2.2 + q * 0.55, b = a + 0.55; p.quad([a, 2.42, 1.75], [b, 2.42, 1.75], [b, 2.85, 0.35], [a, 2.85, 0.35]).quad([a, 2.18, 1.75], [b, 2.18, 1.75], [b, 2.42, 1.75], [a, 2.42, 1.75]).quad([b, 2.4, 1.74], [a, 2.4, 1.74], [a, 2.83, 0.35], [b, 2.83, 0.35], 0.6, 0.6); }
    for (let q = 0; q < 6; q++) p.colour(['#2f6148', '#c65a11', '#ece9e2'][q % 3]!).cylinder(-1.5 + q * 0.5, 1.3, 0.62, 0.08, 0.08, 0.24, 7); for (const e of [-1, 1]) p.colour('#121316').bar([e * 2.0, 0.3, -0.7], [e * 2.2, 0.3, -0.7], 0.3, 10);
    p.colour('#6d5842').box(-1.2, 0.72, 3.4, 1.5, 0.06, 0.8).box(-1.2, 0, 3.4, 0.12, 0.72, 0.5).box(-1.2, 0.42, 4.05, 1.5, 0.05, 0.28).box(-1.2, 0.42, 2.75, 1.5, 0.05, 0.28);
    for (let q = 0; q <= 8; q++) { const t = q / 8, bx = -2.6 + 5.2 * t, by = 3.35 - 4 * 0.35 * t * (1 - t); g.colour(q % 2 ? '#ffd28a' : '#ff9a5a', 4).sphere(bx, by, 1.9, 0.055, 6); if (q < 8) { const u = (q + 1) / 8; p.colour('#1b1c20').bar([bx, by + 0.06, 1.9], [-2.6 + 5.2 * u, 3.41 - 4 * 0.35 * u * (1 - u), 1.9], 0.012, 3); } }
    for (const e of [-1, 1]) k.get('metal').colour('#8b9298').bar([e * 2.6, 0, 1.9], [e * 2.6, 3.42, 1.9], 0.035, 4);
  });
  const sign = chunks.screen(x, z); sign.matrix = m; printed(sign, slice(atlas, 'food', i, 4), 0, 3.2, 0.42, 3.4, 0.62); sign.matrix = new Matrix4();
  const l = world(0, 2.3, 2.1); lamp(lamps, l[0], l[1], l[2], '#ffcf94', 3, 12); halos.add(l[0], l[1] + 0.6, l[2], 4.5, '#ffb766', 0.14);
  if (i === 1 || i === 0) out.smoke.push(world(0.9, 3.0, -0.6));
  for (let q = 0; q < 5; q++) { const a = world(-1.9 + rnd() * 3.8, 0.05, 1.5 + rnd() * 1.7); out.people.push(at(a[0], a[1], a[2], -Math.PI / 2 + (rnd() - 0.5) * 1.5)); }
}

/** A twin-engined freighter that never left, on flat tyres. */
function aeroplane(chunks: Chunks): void {
  const k = chunks.kit(PLANE.x, PLANE.z), Y = 1.75;
  k.at(at(PLANE.x, DECK - 0.1, PLANE.z, PLANE.yaw), () => { // nose along -z
    const p = k.get('paint'), m = k.get('metal'), g = k.get('glass'), body = '#b9bfc2', n = 14;
    const parts: readonly (readonly [z: number, r: number, y: number])[] = [[-7.4, 0.12, Y - 0.2], [-7.0, 0.55, Y - 0.12], [-6.0, 0.98, Y], [-4.6, 1.18, Y + 0.05], [2, 1.18, Y + 0.05], [4.6, 0.86, Y + 0.25], [7.2, 0.34, Y + 0.6], [7.9, 0.1, Y + 0.72]];
    for (let j = 0; j + 1 < parts.length; j++) for (let i = 0; i < n; i++) { const [z0, r0, y0] = parts[j]!, [z1, r1, y1] = parts[j + 1]!, a = (i / n) * Math.PI * 2, b = ((i + 1) / n) * Math.PI * 2, q = (z: number, r: number, y: number, t: number): V3 => [Math.cos(t) * r, y + Math.sin(t) * r * 1.06, z]; const low = Math.sin(a) < -0.35; p.colour(low ? '#8d9599' : (i * 3 + j) % 9 === 0 ? '#a08f7c' : body).quad(q(z0, r0, y0, b), q(z0, r0, y0, a), q(z1, r1, y1, a), q(z1, r1, y1, b)); }
    p.colour('#b3260f').box(1.19, Y + 0.1, -0.6, 0.02, 0.34, 7.6).box(-1.19, Y + 0.1, -0.6, 0.02, 0.34, 7.6); for (let i = 0; i < 6; i++) for (const e of [-1, 1]) g.colour('#18222b').box(e * 1.17, Y + 0.52, -3.6 + i * 1.1, 0.04, 0.38, 0.42);
    g.colour('#18222b').quad([-0.62, Y + 0.72, -6.22], [0.62, Y + 0.72, -6.22], [0.52, Y + 1.12, -5.5], [-0.52, Y + 1.12, -5.5]);
    // Wings through the belly, tapering; engines with stopped propellers; tail.
    for (const e of [-1, 1]) {
      const wing = (y: number, t: number, flip: boolean): void => { const a: V3 = [e * 0.8, y, -3.2], b: V3 = [e * 9.6, y + 0.62, -2.3], c: V3 = [e * 9.6, y + 0.62, -1.0], d: V3 = [e * 0.8, y, 0.0]; p.colour(body, t); if ((e > 0) === flip) p.quad(a, b, c, d); else p.quad(d, c, b, a); };
      wing(Y - 0.42, 0.55, true); wing(Y - 0.20, 1, false); p.colour(body).quad(e > 0 ? [e * 0.8, Y - 0.42, -3.2] : [e * 9.6, Y + 0.2, -2.3], e > 0 ? [e * 9.6, Y + 0.2, -2.3] : [e * 0.8, Y - 0.42, -3.2], e > 0 ? [e * 9.6, Y + 0.42, -2.3] : [e * 0.8, Y - 0.2, -3.2], e > 0 ? [e * 0.8, Y - 0.2, -3.2] : [e * 9.6, Y + 0.42, -2.3]);
      p.colour('#7f878c').bar([e * 3.3, Y - 0.02, -4.6], [e * 3.3, Y - 0.02, -1.6], 0.52, 12); p.colour('#1c1f23').bar([e * 3.3, Y - 0.02, -4.75], [e * 3.3, Y - 0.02, -4.55], 0.44, 12); m.colour('#c2b06a').bar([e * 3.3, Y - 0.02, -5.05], [e * 3.3, Y - 0.02, -4.7], 0.12, 8);
      for (let q = 0; q < 3; q++) { const a = 0.4 + (q * Math.PI * 2) / 3 + e; m.colour('#34383d').bar([e * 3.3, Y - 0.02, -4.95], [e * 3.3 + Math.cos(a) * 1.35, Y - 0.02 + Math.sin(a) * 1.35, -4.95], 0.07, 4); }
      m.colour('#6e757b').bar([e * 3.3, Y - 0.4, -2.9], [e * 3.3, 0.5, -3.1], 0.09, 5); p.colour('#121316').bar([e * 3.3 - 0.16, 0.42, -3.1], [e * 3.3 + 0.16, 0.42, -3.1], 0.42, 12); p.colour(body).quad([e * 0.2, Y + 0.82, 6.2], [e * 3.1, Y + 0.9, 6.9], [e * 3.1, Y + 0.9, 7.6], [e * 0.2, Y + 0.82, 7.7]).quad([e * 0.2, Y + 0.8, 7.7], [e * 3.1, Y + 0.88, 7.6], [e * 3.1, Y + 0.88, 6.9], [e * 0.2, Y + 0.8, 6.2]);
    }
    for (const s of [0.05, -0.05]) { const a: V3 = [s, Y + 0.95, 5.6], b: V3 = [s, Y + 0.95, 7.8], c: V3 = [s, Y + 3.3, 8.2], d: V3 = [s, Y + 3.3, 7.3]; p.colour('#b3260f'); if (s > 0) p.quad(b, a, d, c); else p.quad(a, b, c, d); }
    m.colour('#6e757b').bar([0, Y + 0.1, 6.6], [0, 0.3, 6.9], 0.06, 5); p.colour('#121316').bar([-0.08, 0.2, 6.9], [0.08, 0.2, 6.9], 0.2, 8);
    for (const e of [-1, 1]) p.colour('#f2b632').box(e * 3.3, 0, -2.4, 0.4, 0.2, 0.3); // chocks
  });
}

function windsock(chunks: Chunks, lamps: LightField, halos: Halos): void {
  const { x, z } = WINDSOCK, k = chunks.kit(x, z); k.at(at(x, DECK - 0.1, z, 0.6), () => {
    k.get('metal').colour('#ece9e2').cylinder(0, 0, 0, 0.10, 0.06, 6.4, 7); const p = k.get('paint'); for (let i = 0; i < 6; i++) { const r0 = 0.46 - i * 0.045, z0 = 0.2 + i * 0.52; p.colour(i % 2 ? '#f1ead9' : '#e4581a').bar([0, 6.3 - i * i * 0.022, z0], [0, 6.3 - (i + 1) * (i + 1) * 0.022, z0 + 0.52], r0, 10); }
    k.get('glow').colour('#fff0d2', 4).box(0, 6.9, 0, 0.16, 0.08, 0.16);
  });
  lamp(lamps, x, DECK + 7.2, z, '#ffe9c8', 6, 10); halos.add(x, DECK + 6.9, z, 1.4, '#ffe9c8', 0.6);
}

function waterTower(chunks: Chunks, halos: Halos): void {
  const { x, z } = WATER_TOWER, k = chunks.kit(x, z), H = 17;
  k.at(at(x, DECK - 0.1, z, 0.3), () => {
    const m = k.get('metal').colour('#7d858b'), p = k.get('paint'); for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2, b = ((i + 1) / 6) * Math.PI * 2; m.bar([Math.cos(a) * 4.4, 0, Math.sin(a) * 4.4], [Math.cos(a) * 3.2, H, Math.sin(a) * 3.2], 0.16, 6); for (const y of [5.5, 11]) { const r = 4.4 - 1.2 * (y / H); m.bar([Math.cos(a) * r, y, Math.sin(a) * r], [Math.cos(b) * r, y, Math.sin(b) * r], 0.07, 4); } m.bar([Math.cos(a) * 4.4, 0.2, Math.sin(a) * 4.4], [Math.cos(b) * 4.0, 5.5, Math.sin(b) * 4.0], 0.04, 4).bar([Math.cos(b) * 4.0, 5.5, Math.sin(b) * 4.0], [Math.cos(a) * 3.6, 11, Math.sin(a) * 3.6], 0.04, 4); }
    p.colour('#a9462c').cylinder(0, H + 1.5, 0, 4.2, 4.2, 5.4, 20).colour('#8c3a25').cylinder(0, H, 0, 1.2, 4.2, 1.5, 20, false).cylinder(0, H + 6.9, 0, 4.4, 0.3, 2.0, 20).colour('#ece9e2').cylinder(0, H + 3.4, 0, 4.23, 4.23, 1.5, 20, false); m.colour('#6e757b').cylinder(0, 0, 0, 0.3, 0.3, H, 8);
  });
  halos.add(x, DECK + H + 9.4, z, 2.4, '#ff2a1a', 0.9);
}
