import { Group, Matrix4 } from 'three';
import { mulberry32 } from '../../core/math.ts';
import type { Terrain } from '../../core/terrain.ts';
import { INK, Kit, type KitMaterials } from '../kit.ts';
import { type Layout, roadSpot, type Spot } from '../layout.ts';
import type { QualityProfile } from '../quality.ts';
import { inside, pose } from './docks-chunks.ts';
import { banner, ExtraParts } from './dragon-cloth.ts';
import { signQuad } from './dragon-house.ts';
import { paperLantern } from './dragon-lantern.ts';
import { onlookers } from './dragon-people.ts';
import { bench, choose, cloth, type Rnd } from './dragon-props.ts';
import { SIGN_CELLS } from './dragon-signs.ts';

/** Race day: food stalls under the cherry trees, picnics, and people along the fences where the view is good and the bank is safe. */

const HUES = ['#a3200f', '#24486f', '#b87a26', '#2f6148'] as const, FOOD = [1, 5, 0, 6] as const;

/** Festival stall, front along +z: pipe frame, sagging striped cover, printed skirt, hot plate and goods. */
function stall(kit: Kit, ex: ExtraParts, v: number, r: Rnd): void {
  const hue = HUES[v % 4]!, m = kit.get('metal'), w = kit.get('wood'), g = kit.get('glow'), pl = kit.get('plaster'), p = kit.get('paint');
  for (const x of [-1.6, 1.6]) for (const z of [-1.1, 1.1]) { m.colour('#aab0b5').cylinder(x, -0.5, z, 0.028, 0.028, z > 0 ? 2.75 : 3.05, 7); pl.colour('#8f8a7e').box(x, -0.05, z, 0.28, 0.16, 0.28); } m.bar([-1.6, 2.24, 1.1], [1.6, 2.24, 1.1], 0.024, 5).bar([-1.6, 2.54, -1.1], [1.6, 2.54, -1.1], 0.024, 5);
  // Cover in strips, bellying between the poles; scalloped edge.
  for (let i = 0; i < 9; i++) { const x0 = -1.95 + i * 0.433, x1 = x0 + 0.433, dip = (x: number) => -0.10 * (1 - (x / 1.95) ** 2); for (let k = 0; k < 4; k++) { const z = (t: number) => 1.75 - 3.1 * t, y = (t: number, x: number) => 2.26 + 0.42 * t + dip(x) * Math.sin(Math.PI * t); pl.colour(i % 2 ? '#efe7d5' : hue).quad([x0, y(k / 4, x0), z(k / 4)], [x1, y(k / 4, x1), z(k / 4)], [x1, y((k + 1) / 4, x1), z((k + 1) / 4)], [x0, y((k + 1) / 4, x0), z((k + 1) / 4)]).quad([x1, y(k / 4, x1) - 0.012, z(k / 4)], [x0, y(k / 4, x0) - 0.012, z(k / 4)], [x0, y((k + 1) / 4, x0) - 0.012, z((k + 1) / 4)], [x1, y((k + 1) / 4, x1) - 0.012, z((k + 1) / 4)], 0.55, 0.55); } }
  ex.cloth.colour(hue, 0.85); cloth(ex.cloth, [-1.95, 2.26, 1.76], [1.95, 2.26, 1.76], 0.42, 12, 3, 0.03); signQuad(ex, 0, 1.90, 1.82, 2.5, 0.3, 0, SIGN_CELLS.wide[FOOD[v % FOOD.length]!]!);
  // Counter with a printed skirt.
  w.colour('#9a7650').box(0, 0.82, 0.85, 3.3, 0.05, 0.75).colour('#6d5038').box(0, 0, 0.6, 3.1, 0.8, 0.05, 0.6, 0.9); ex.cloth.colour(HUES[(v + 1) % 4]!, 0.8); cloth(ex.cloth, [-1.64, 0.83, 1.24], [1.64, 0.83, 1.24], 0.78, 12, 3, 0.03);
  p.colour('#26282b').box(-0.75, 0.87, 0.85, 1.2, 0.14, 0.55).colour('#3b3d40').box(-0.75, 1.01, 0.85, 1.16, 0.02, 0.5); g.colour('#ff7a2c', 1.6).box(-0.75, 0.9, 1.13, 1.0, 0.03, 0.01);
  for (let i = 0; i < 12; i++) pl.colour(choose(['#b9743a', '#d59a52', '#8f4d22'], r)).sphere(-1.2 + (i % 6) * 0.18, 1.06, 0.72 + Math.floor(i / 6) * 0.22, 0.06, 6, 0.8);
  for (let i = 0; i < 3; i++) { pl.colour('#d9cfb9').box(0.3 + i * 0.45, 0.87, 0.85, 0.4, 0.05, 0.55); for (let k = 0; k < 6; k++) pl.colour(choose([['#c8281c', '#e06a5a'], ['#d9a21c', '#f0d070'], ['#6f9a3a', '#e8e4da']][(i + v) % 3]!, r)).sphere(0.18 + i * 0.45 + (k % 2) * 0.17, 0.95, 0.68 + Math.floor(k / 2) * 0.17, 0.065, 6); }
  w.colour('#b08a5c'); for (let i = 0; i < 4; i++) w.box(-1.1 + i * 0.7, 0, -0.75, 0.55, 0.32 * (1 + (i % 2)), 0.45, 0.6, 1); p.colour('#c9ccd0').cylinder(1.35, 0, -0.5, 0.17, 0.17, 0.75, 10);
  for (let i = 0; i < 4; i++) paperLantern(kit, -1.5 + i, 2.12, 1.5, 0.16, '#ff7a3c', 1.8); g.colour('#ffe2b0', 2.6).sphere(0, 2.02, 0.2, 0.07, 7); inside(kit, pose(2.5, 0, 1.2, 0.3), () => bench(kit, 1.2));
}

/** Blue sheet on the grass with boxes and bottles on it. */
function picnic(kit: Kit, r: Rnd): void {
  kit.get('plaster').colour(choose(['#2f5f9a', '#a3323a', '#d8cdb4'], r)).box(0, 0.02, 0, 2.6, 0.03, 2.1); for (let i = 0; i < 5; i++) kit.get('paint').colour(choose(['#1c1614', '#a3200f', '#d9a21c', '#e8e4da'], r)).box((r() - 0.5) * 1.3, 0.05, (r() - 0.5) * 0.9, 0.2, 0.1, 0.2); for (let i = 0; i < 4; i++) kit.get('glass').colour('#3b5a3c').cylinder((r() - 0.5) * 1.5, 0.05, (r() - 0.5) * 1.1, 0.035, 0.03, 0.24, 6);
}

/** Where people stand: lap position, side, how many, metres behind the barrier. All on straights or on the inside of slow bends. */
const WATCHERS: readonly (readonly [number, number, number, number])[] = [[196, 1, 16, 2.6], [236, -1, 8, 1.6], [330, 1, 12, 2.8], [560, 1, 14, 2.6], [700, 1, 7, 2.4], [880, -1, 9, 2.4], [1010, 1, 8, 2.4], [1150, -1, 12, 2.2], [1182, 1, 10, 2.2], [1372, 1, 12, 2.4], [1450, 1, 14, 2.4], [1548, -1, 9, 2.4], [2480, -1, 8, 1.4], [2905, 1, 10, 2.4], [2960, -1, 9, 2.6], [3120, 1, 12, 2.4], [3165, -1, 14, 2.6], [3240, 1, 10, 2.8]];

export function buildFestival(terrain: Terrain, layout: Layout, mats: KitMaterials, quality: QualityProfile): Group {
  const group = new Group(), track = terrain.track, r = mulberry32(3007), kit = new Kit(), ex = new ExtraParts(), stand: Matrix4[] = [], sit: Matrix4[] = [], share = quality.lod >= 0.7 ? 1 : 0.6;
  const face = (s: Spot) => s.yaw + (s.d > 0 ? -Math.PI / 2 : Math.PI / 2), wall = (s: number, side: number) => track.sample(side < 0 ? track.wallL : track.wallR, s), spot = (s: number, side: number, out: number) => roadSpot(track, terrain, s, side * (wall(s, side) + out)), steep = (p: Spot) => Math.hypot(terrain.height(p.x + 1, p.z) - terrain.height(p.x - 1, p.z), terrain.height(p.x, p.z + 1) - terrain.height(p.x, p.z - 1)) / 2;
  const on = (p: Spot, turn: number, fn: () => void) => { const m = pose(p.x, p.y, p.z, face(p) + turn); ex.at(m, () => kit.at(m, fn)); }, person = (p: Spot, yaw: number, sink = 0): Matrix4 => new Matrix4().makeRotationY(yaw).scale({ x: 1, y: 0.88 + r() * 0.18, z: 1 } as never).setPosition(p.x, p.y - sink, p.z);
  layout.stalls.forEach((s, i) => { on(s, 0, () => stall(kit, ex, i, r)); const side = Math.sign(s.d), out = Math.abs(s.d) - wall(s.s, side); for (let k = 0; k < 4; k++) stand.push(person(spot(s.s + (r() - 0.5) * 3.4, side, out - 2.6 - r() * 1.8), face(s) + (k < 3 ? Math.PI : 0) + (r() - 0.5) * 0.8)); stand.push(person(spot(s.s + 0.3, side, out + 0.3), face(s))); });
  for (const [s, side, n, back] of WATCHERS) for (let i = 0; i < n * share; i++) { const p = spot(s + (i - n / 2) * 0.62 + (r() - 0.5) * 0.4, side, back + (r() < 0.35 ? 0.9 : 0) + r() * 0.35); if (steep(p) < 0.6 && p.y > 0.4) stand.push(person(p, face(p) + (r() - 0.5) * 1.1)); }
  for (const [s, side] of [[196, 1], [560, 1], [1182, 1], [1450, 1], [2905, 1], [3120, 1], [3165, -1]] as const) for (let i = 0; i < 4; i++) { const p = spot(s - 9 + i * 6, side, 3.9); if (steep(p) < 0.6) on(p, Math.PI / 2 * 0, () => banner(ex, kit.get('metal'), SIGN_CELLS.tall[(i * 3 + Math.floor(s)) % SIGN_CELLS.tall.length]!)); }
  // Families under the cherry trees.
  for (let i = 0; i < 7; i++) { const p = spot(2900 + i * 41, i % 2 ? -1 : 1, 6.5 + r() * 3); if (steep(p) > 0.3) continue; on(p, r() - 0.5, () => picnic(kit, r)); for (let k = 0; k < 4; k++) { const a = (k / 4) * 6.28 + 0.6, q = { ...p, x: p.x + Math.cos(a) * 0.95, z: p.z + Math.sin(a) * 0.95 }; sit.push(person(q, Math.atan2(-Math.cos(a), -Math.sin(a)) + (r() - 0.5), 0.36)); } }
  kit.get('wood').colour(INK.timber); group.add(kit.build(mats, { shadow: true }), ex.build(), onlookers(stand)); if (sit.length) group.add(onlookers(sit, 'sit')); return group;
}
