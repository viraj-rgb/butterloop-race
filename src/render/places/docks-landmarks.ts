import { mulberry32 } from '../../core/math.ts';
import type { Kit } from '../kit.ts';
import type { LightField } from '../light-field.ts';
import { decal, NEON_UV, pose, SLOT, type V3 } from './docks-chunks.ts';
import { container, lookOf } from './docks-containers.ts';
import { SIGNS, TOWER_COUNT } from './docks-labels.ts';
import { type Beams, type Halos, lamp } from './docks-lights.ts';
import { ladder, pipe, put, railing, stairs, wall, wheel, type Yard } from './docks-parts.ts';
import type { Landmark } from './docks-plan.ts';
import { driver } from './docks-vehicles.ts';

/** Tall things that give each stretch of the lap its own outline: grain silos, a tank farm, mobile cranes, a water tower, big boards. */

type World = (x: number, y: number, z: number) => V3;
interface Lights { readonly field: LightField; readonly halos: Halos; readonly beams: Beams }
const ring = (r: number, y: number, x = 0, z = 0, n = 14): V3[] => Array.from({ length: n + 1 }, (_, i): V3 => [x + Math.cos((i / n) * Math.PI * 2) * r, y, z + Math.sin((i / n) * Math.PI * 2) * r]);

/** Four concrete silos in a row under a conveyor house, painted with bands, floodlit from the ground. */
function silos(k: Kit, d: Kit, world: World, l: Lights, seed: number): void {
  const p = k.get('paint'), high = 25, tone = ['#c4552f', '#2f6f8a'][seed % 2]!; k.get('concrete').colour('#86837c').box(0, -0.4, 0, 11.6, 0.8, 41);
  for (let i = 0; i < 4; i++) {
    const z = -14.7 + i * 9.8; for (let j = 0; j < 10; j++) p.colour(j === 6 || j === 7 ? tone : '#c9c5b8', 0.88 + ((i + j) % 3) * 0.05).cylinder(0, 0.4 + j * 2.46, z, 4.75, 4.75, 2.46, 26, false); for (let j = 1; j < 10; j++) d.get('paint').colour('#8f8b80').cylinder(0, 0.36 + j * 2.46, z, 4.8, 4.8, 0.08, 26, false);
    p.colour('#a9a598').cylinder(0, high, z, 4.9, 4.9, 0.3, 26); d.get('metal').colour('#8b9196').cylinder(3.0, high + 0.3, z, 0.4, 0.4, 0.9, 8); railing(d.get('metal').colour('#c9a227'), ring(4.7, high + 0.3, 0, z), 1, 2.2);
    for (const e of [-1, 1]) { const q = world(e * 6.6, 2.4, z); lamp(l.field, ...q, '#ffd9a6', 11, 17, 0.4); const u = world(e * 6.4, 14, z); lamp(l.field, ...u, '#ffd9a6', 5, 15); k.get('paint').colour('#26282c').box(e * 5.9, 0.4, z, 0.4, 0.35, 0.7); k.get('glow').colour('#ffe6c0', 2.4).box(e * 5.9, 0.76, z, 0.34, 0.03, 0.6); }
  }
  // Conveyor house along the top, an inclined gallery down to the ground, a lift tower with stairs.
  const house = k.get(SLOT.iron).colour('#b9bcb4'), y = high + 1.4; for (const f of [1, -1] as const) { const w = wall('x', f, 1.7); for (let i = 0; i < 5; i++) w.cell(house, -18 + i * 7.2, -10.8 + i * 7.2, y, y + 3.1, 0, i % 2 ? 'panes0' : 'clad1', 2, 1, 0.9, 1); wall('z', f, 18).cell(house, -1.7, 1.7, y, y + 3.1, 0, 'clad1', 1, 1, 0.9, 1, [0, 0, 0.5, 1]); }
  p.colour('#5a5f64').box(0, y - 0.2, 0, 3.8, 0.2, 36.4).box(0, y + 3.1, 0, 4.1, 0.2, 36.6); for (let i = 0; i < 4; i++) for (const e of [-1.2, 1.2]) k.get('metal').colour('#5a5f64').box(e, high, -14.7 + i * 9.8, 0.25, 1.3, 0.25);
  p.colour('#8d9295').box(0, 0, 19.2, 2.8, y + 4.6, 2.4, 0.65, 1); const st = k.get('metal').colour('#8b9196'), rl = d.get('metal').colour('#c9a227'); for (let i = 0, h = 0.4; h < y; i++, h += 3.4) { const f = i % 2 ? 1 : -1; stairs(st, rl, [2.0, h, 19.2 - f * 1.3], [2.0, Math.min(y, h + 3.4), 19.2 + f * 1.3], [0.4, 0, 0]); st.box(2.0, Math.min(y, h + 3.4) - 0.06, 19.2 + f * 1.7, 0.9, 0.07, 0.9); }
  const top = world(0, y + 5.4, 19.2); l.halos.add(...top, 3.2, '#ff2a1a', 1.2); for (const x of [-1, 1]) { const cell = SIGNS.tower[(seed + 2) % TOWER_COUNT]!, a = (u: number, v: number): V3 => [x * 4.92, 17 + v * 3.4, -x * u * 4.5 - 4.9]; k.get('paint').colour('#101116').box(x * 4.75, 16.9, -4.9, 0.24, 3.6, 9.3); decal(k.get(SLOT.neon).colour('#ffffff', 2.1), a(-1, 0), a(1, 0), a(1, 1), a(-1, 1), cell, NEON_UV); }
}

/** Three storage tanks in a walled basin, with spiral stairs, pipes and a string of work lamps. */
function tanks(k: Kit, d: Kit, world: World, l: Lights): void {
  const p = k.get('paint'); for (const [x, z, sx, sz] of [[0, 24.6, 17, 0.4], [0, -24.6, 17, 0.4], [8.2, 0, 0.4, 49], [-8.2, 0, 0.4, 49]] as const) k.get('concrete').colour('#8d8a82').box(x, -0.3, z, sx, 1.5, sz);
  for (let i = 0; i < 3; i++) {
    const z = -16 + i * 16, h = 10.5 + (i % 2) * 2.4, r = 6.6; for (let j = 0; j < 5; j++) p.colour(j === 3 ? ['#2c5f86', '#b8542e', '#3f7a58'][i]! : '#d4d2c9', 0.9 + (j % 2) * 0.06).cylinder(0, (j * h) / 5, z, r, r, h / 5, 30, false); p.colour('#bab7ad').cylinder(0, h, z, r + 0.05, 1.2, 1.1, 30).colour('#8b9196').cylinder(0, h + 1.1, z, 0.4, 0.4, 0.7, 8);
    railing(d.get('metal').colour('#c9a227'), ring(r, h, 0, z, 18), 1, 2.4); let was: V3 | null = null; for (let j = 0; j <= 16; j++) { const a = 0.4 + (j / 16) * 2.6, q: V3 = [Math.cos(a) * (r + 0.5), (j / 16) * h, z + Math.sin(a) * (r + 0.5)]; if (was) { k.get('metal').colour('#8b9196').bar(was, q, 0.09, 4); d.get('metal').colour('#c9a227').bar([was[0], was[1] + 1, was[2]], [q[0], q[1] + 1, q[2]], 0.025, 4); } was = q; }
    for (const a of [0, 1.57, 3.14, 4.71]) { const q = world(Math.cos(a) * (r + 0.2), h + 1.3, z + Math.sin(a) * (r + 0.2)); l.halos.add(...q, 1.6, '#ffd9a0', 0.7); const g = world(Math.cos(a) * (r + 2.2), h * 0.75, z + Math.sin(a) * (r + 2.2)); lamp(l.field, ...g, '#ffd9a0', 9, 15); }
    pipe(k.get('metal').colour('#c3c7c9'), [[r, 1.2, z], [7.6, 1.2, z], [7.6, 1.2, -23]], 0.22, 8);
  }
  for (const o of [0.6, 1.8]) pipe(k.get('metal').colour(o > 1 ? '#b8542e' : '#c9a227'), [[7.6, o, 23], [7.6, o, -23]], 0.16, 7); d.get('paint').colour('#a32a1e').box(8.45, 0, 10, 0.4, 1.2, 0.5).box(8.45, 0, -8, 0.4, 1.2, 0.5);
}

/** Mobile harbour crane: outriggers, tower with cabin, a long lattice jib and a box on the hook. */
function crane(k: Kit, d: Kit, world: World, l: Lights, seed: number): void {
  const c = ['#d99a1e', '#3f7a9f', '#c4442a', '#d99a1e'][seed % 4]!, p = k.get('paint'), m = k.get('metal'), r = mulberry32(seed * 91 + 5); p.colour(c).box(0, 1.1, 0, 5.2, 1.3, 13, 0.6, 1); for (const z of [-5, -3.6, -2.2, 2.2, 3.6, 5]) for (const x of [-1, 1]) wheel(k, x * 2.7, z, 0.62, 0.5, x);
  for (const x of [-1, 1]) for (const z of [-5.6, 5.6]) { p.colour(c).box(x * 4.3, 1.2, z, 3.6, 0.6, 0.7); m.colour('#c3c8cb').cylinder(x * 6, 0.2, z, 0.14, 0.14, 1.2, 8); p.colour('#2c2e31').cylinder(x * 6, 0, z, 0.85, 0.85, 0.2, 10); }
  p.colour('#33363a').cylinder(0, 2.4, 0, 1.9, 1.9, 0.6, 18); p.colour(c).box(0, 3.0, 1.6, 4.6, 3.2, 8.4, 0.65, 1).box(0, 6.2, 0, 2.6, 15, 2.6, 0.75, 1).box(0, 21.2, -0.4, 1.6, 4.4, 1.6); const w = wall('x', 1, 2.31), v = wall('x', -1, 2.31); for (const q of [w, v]) q.cell(k.get(SLOT.iron).colour('#ffffff'), -3, 0, 3.5, 5.6, 0.01, 'louvre', 1, 1);
  p.colour('#dcd9cf').box(0, 13.6, -2.4, 2.1, 0.25, 2.2).box(0, 16.0, -2.4, 2.2, 0.2, 2.3); k.get('glow').colour('#ffe2b0', 0.8).box(0, 13.85, -2.4, 1.95, 2.15, 2.0); driver(k, 0, 14.1, -2.6); ladder(d.get('metal').colour('#8b9196'), [1.42, 6.2, 0], 15, [0, 0, 0.24], [1, 0, 0]);
  // Lattice jib: four chords drawn together at the tip.
  const root: V3 = [0, 9, -1.6], tip: V3 = [0, 41 + r() * 5, -24], chord = (t: number, x: number, u: number): V3 => { const s = 1.1 * (1 - t * 0.75), e = 0.9 * (1 - t * 0.6); return [x * s, root[1] + (tip[1] - root[1]) * t + u * e * 0.55, root[2] + (tip[2] - root[2]) * t + u * e * 0.8]; }, n = 15;
  for (const x of [-1, 1]) for (const u of [-1, 1]) k.get('paint').colour(c).bar(chord(0, x, u), chord(1, x, u), 0.13, 5); for (let i = 0; i < n; i++) { const a = i / n, b = (i + 1) / n, s = i % 2 ? 1 : -1, q = k.get('paint').colour(c, 0.9); q.bar(chord(a, -1, s), chord(b, -1, -s), 0.055, 4).bar(chord(a, 1, s), chord(b, 1, -s), 0.055, 4); d.get('paint').colour(c, 0.9).bar(chord(a, -1, 1), chord(b, 1, 1), 0.045, 4).bar(chord(a, 1, -1), chord(b, -1, -1), 0.045, 4); }
  for (const x of [-0.5, 0.5]) { m.colour('#1b1c1f').bar([x, 25.4, -0.6], [x * 0.5, tip[1], tip[2]], 0.045, 4); m.bar([x, 25.4, 0.2], [x * 2, 6.2, 5.4], 0.045, 4); m.bar([x * 0.6, tip[1], tip[2] - 0.4], [x * 1.4, 15.6, tip[2] - 0.4], 0.04, 4); } p.colour('#d9a21e').box(0, 14.9, tip[2] - 0.4, 2.4, 0.6, 5.6).box(0, 14.6, tip[2] - 0.4, 0.7, 0.35, 12.1);
  k.at(k.get('paint').matrix.clone().multiply(pose(0, 12.0, tip[2] - 0.4)), () => container(k, k, 12.19, lookOf(seed * 13 + 3, false), 0, true));
  const t = world(tip[0], tip[1] + 1, tip[2]); l.halos.add(...t, 3.4, '#ff2a1a', 1.3); for (const x of [-1.6, 1.6]) { const q = world(x, 12.4, -2.4); k.get('glow').colour('#f4f0e2', 3).box(x, 12.2, -1.6, 0.6, 0.4, 0.2); l.halos.add(...q, 2.2, '#f4f0e2', 0.6); } lamp(l.field, ...world(0, 11, -6), 'led', 20, 34, 0.2); lamp(l.field, ...world(4.5, 6, 0), '#fff0dc', 6, 18); lamp(l.field, ...world(-4.5, 6, 0), '#fff0dc', 6, 18); l.beams.add(...world(0, 12, -5), 11, 8, '#e8eeff', 0.35);
}

/** Water tower on braced legs with the port's roundel and a ring of lamps. */
function tower(k: Kit, d: Kit, world: World, l: Lights): void {
  const p = k.get('paint'), at = (a: number, t: number): V3 => [Math.cos(a) * (4.4 - 1.3 * t), t * 24, Math.sin(a) * (4.4 - 1.3 * t)]; for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3 + 0.3, b = a + Math.PI / 3; k.get('concrete').colour('#8f8c86').box(at(a, 0)[0], -0.4, at(a, 0)[2], 1, 0.8, 1); p.colour('#aeb6ba').bar(at(a, 0), at(a, 1), 0.24, 7); for (let j = 0; j < 4; j++) { const u = j / 4, v = (j + 1) / 4; k.get('metal').colour('#8b9196').bar(at(a, v), at(b, v), 0.09, 4); d.get('metal').colour('#8b9196').bar(at(a, u), at(b, v), 0.04, 4).bar(at(b, u), at(a, v), 0.04, 4); } }
  p.colour('#aeb6ba').cylinder(0, 0, 0, 0.5, 0.5, 24, 10).colour('#dcdad2').cylinder(0, 23.4, 0, 1.2, 5.0, 2.6, 24).cylinder(0, 26, 0, 5.0, 5.0, 5.4, 24, false).colour('#b8542e').cylinder(0, 28, 0, 5.05, 5.05, 1.3, 24, false).colour('#c9c6bc').cylinder(0, 31.4, 0, 5.3, 0.4, 2.6, 24); k.get('metal').colour('#5a5f64').cylinder(0, 25.9, 0, 6.0, 6.0, 0.12, 24); railing(d.get('metal').colour('#c9a227'), ring(5.95, 26, 0, 0, 18), 1, 2);
  for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3, q = world(Math.cos(a) * 6.8, 27.6, Math.sin(a) * 6.8); lamp(l.field, ...q, '#ffe2b8', 7, 12); k.get('glow').colour('#ffe6c0', 2.2).box(Math.cos(a) * 5.9, 26.1, Math.sin(a) * 5.9, 0.3, 0.12, 0.3); } lamp(l.field, ...world(0, 9, 0), 'led', 14, 22); l.halos.add(...world(0, 34.6, 0), 3.4, '#ff2a1a', 1.3); ladder(d.get('metal').colour('#8b9196'), [0.6, 0.2, 0], 25, [0, 0, 0.24], [1, 0, 0]);
}

/** Lit board on two steel posts, two pictures wide, with a catwalk and floor lamps. Faces local x both ways. */
function board(k: Kit, d: Kit, world: World, l: Lights, seed: number): void {
  const p = k.get('paint'), m = k.get('metal'), low = 7.4, high = 5.0, wide = 13; for (const z of [-4, 4]) { k.get('concrete').colour('#8f8c86').box(0, -0.5, z, 1.6, 1.1, 1.6); m.colour('#5c6268').cylinder(0, 0.5, z, 0.38, 0.34, low + high - 0.7, 12); } p.colour('#101218').box(0, low, 0, 0.7, high, wide); for (const [y, h] of [[low - 0.16, 0.16], [low + high, 0.16]] as const) p.colour('#c4442a').box(0, y, 0, 0.86, h, wide + 0.3);
  for (const f of [1, -1]) { const i = (seed * 2 + (f > 0 ? 0 : 1)) % TOWER_COUNT, a = (u: number, v: number): V3 => [f * 0.37, low + 0.2 + v * (high - 0.4), -f * u * (wide / 2 - 0.2)]; decal(k.get(SLOT.neon).colour('#ffffff', 2.0), a(-1, 0), a(1, 0), a(1, 1), a(-1, 1), SIGNS.tower[i]!, NEON_UV); m.colour('#5a5f64').box(f * 0.95, low - 0.12, 0, 0.8, 0.06, wide); railing(d.get('metal').colour('#8b9196'), [[f * 1.32, low - 0.08, -wide / 2], [f * 1.32, low - 0.08, wide / 2]], 0.9, 2.6, 0.018); lamp(l.field, ...world(f * 4.5, low + 1.5, 0), SIGNS.colours[(seed * 3 + i) % SIGNS.colours.length]!, 8, 19); }
  ladder(d.get('metal').colour('#8b9196'), [0.45, 0.6, 4], low - 0.7, [0, 0, 0.24], [1, 0, 0]);
}

export function buildLandmarks(yard: Yard, marks: readonly Landmark[], field: LightField, halos: Halos, beams: Beams): void {
  const l: Lights = { field, halos, beams };
  for (const m of marks) put(yard, pose(m.x, m.y, m.z, m.yaw), (k, d, world) => { if (m.kind === 'silos') silos(k, d, world, l, m.seed); else if (m.kind === 'tanks') tanks(k, d, world, l); else if (m.kind === 'crane') crane(k, d, world, l, m.seed); else if (m.kind === 'tower') tower(k, d, world, l); else board(k, d, world, l, m.seed); });
}
