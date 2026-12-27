import { Group, Matrix4 } from 'three';
import { mulberry32 } from '../../core/math.ts';
import type { Terrain } from '../../core/terrain.ts';
import { INK, Kit, type KitMaterials } from '../kit.ts';
import { type Layout, roadSpot, type Spot } from '../layout.ts';
import type { QualityProfile } from '../quality.ts';
import { inside, pose, type V3 } from './docks-chunks.ts';
import { onlookers } from './dragon-people.ts';
import { ExtraParts } from './dragon-cloth.ts';
import { house, houseSize, signQuad } from './dragon-house.ts';
import { barrels, bench, bicycle, choose, cloth, cornerMirror, miniTruck, pots, type Rnd, vending, waysideShrine } from './dragon-props.ts';
import { SIGN_CELLS } from './dragon-signs.ts';

/** The village street: houses, what stands between them, and the people who came out to watch. */

/** Garden wall with a tiled cap, w metres long along x. */
function gardenWall(kit: Kit, w: number, gate: boolean, r: Rnd): void {
  const half = w / 2, run = (x0: number, x1: number): void => {
    const c = (x0 + x1) / 2, l = x1 - x0; if (l < 0.3) return; kit.get('stone').colour('#87837a').box(c, -1.2, 0, l, 1.6, 0.42, 0.7, 1); kit.get('plaster').colour('#ddd2bb').box(c, 0.4, 0, l, 1.15, 0.26, 0.72, 1); kit.get('wood').colour(INK.timberDark).box(c, 1.52, 0, l, 0.09, 0.34);
    kit.get('tile').colour(INK.slate).gable(c, 1.62, 0, l + 0.14, 0.86, 0.26, 0.07); kit.get('paint').colour(INK.slate, 0.8).bar([x0 - 0.06, 1.92, 0], [x1 + 0.06, 1.92, 0], 0.075, 6);
  };
  if (!gate) { run(-half, half); return; }
  run(-half, -0.95); run(0.95, half); const wood = kit.get('wood').colour(choose([INK.timber, INK.timberDark], r));
  for (const s of [-1, 1]) wood.box(s * 0.85, -0.4, 0, 0.18, 2.75, 0.18); wood.box(0, 2.2, 0, 2.3, 0.18, 0.16); for (let i = 0; i < 7; i++) wood.box(-0.68 + i * 0.227, 0.1, -0.05, 0.05, 2.0, 0.05); wood.box(0, 1.1, -0.05, 1.5, 0.08, 0.06); kit.get('tile').colour(INK.slate).gable(0, 2.42, 0, 2.9, 1.5, 0.5, 0.09);
}

function bambooFence(kit: Kit, w: number): void {
  const b = kit.get('wood'); for (let i = 0; i <= w / 0.085; i++) b.colour('#b09a5c', 0.75 + 0.3 * Math.abs(Math.sin(i * 7.3))).bar([-w / 2 + i * 0.085, -0.3, 0], [-w / 2 + i * 0.085, 1.42 + 0.05 * Math.sin(i * 3.7), 0], 0.036, 4);
  b.colour('#7a6a3c'); for (const y of [0.3, 0.85, 1.25]) for (const z of [-0.05, 0.05]) b.bar([-w / 2, y, z], [w / 2, y, z], 0.03, 4); for (let i = 0; i <= w / 1.7; i++) b.colour(INK.timberDark).cylinder(-w / 2 + (i * w) / Math.floor(w / 1.7 + 1e-6 || 1), -0.5, -0.12, 0.06, 0.055, 2.05, 6);
}

/** Washing on two poles in a yard. */
function washing(kit: Kit, ex: ExtraParts, r: Rnd): void {
  for (const x of [-1.6, 1.6]) kit.get('metal').colour('#a9afb4').cylinder(x, -0.3, 0, 0.03, 0.03, 2.3, 6).bar([x, 1.95, -0.3], [x, 1.95, 0.3], 0.018, 4);
  for (const z of [-0.28, 0.28]) { kit.get('metal').colour('#c5cace').bar([-1.8, 1.97, z], [1.8, 1.97, z], 0.016, 4); let x = -1.45; while (x < 1.1) { const w = 0.35 + r() * 0.75; ex.cloth.colour(choose(['#ece8de', '#d6e0e6', '#9fb8cc', '#c9605a', '#e3cf94', '#5a7a9a', '#e2b7b0'], r)); cloth(ex.cloth, [x, 1.96, z], [x + w, 1.96, z], 0.5 + r() * 0.65, 3, 3); x += w + 0.06; } }
}

function sandwichBoard(kit: Kit, ex: ExtraParts, cell: number): void {
  for (const s of [-1, 1]) inside(kit, new Matrix4().makeRotationX(-s * 0.2).setPosition(0, 0, s * 0.16), () => { kit.get('wood').colour(INK.timber).box(0, 0, 0, 0.6, 0.98, 0.03); });
  signQuad(ex, 0, 0.1, 0.27, 0.5, 0.8, 0, SIGN_CELLS.board[cell]!);
}

/** What a house keeps in front of its door. */
function doorstep(kit: Kit, ex: ExtraParts, v: number, r: Rnd): void {
  const { w, d, shop } = houseSize(v), z = d / 2 + 1.9, x = (r() < 0.5 ? -1 : 1) * w * 0.34;
  inside(kit, pose(x, 0, z - 0.4), () => pots(kit, r, 3 + Math.floor(r() * 4), 1.7));
  if (shop) { const k = r(), m = pose(-x, 0, z - 0.35); if (k < 0.35) inside(kit, m, () => vending(kit, r, choose(['#a8281c', '#e8e4da', '#24568a', '#2f6b52'], r))); else if (k < 0.6) inside(kit, m, () => bench(kit)); else if (k < 0.8) inside(kit, m, () => barrels(kit, r)); const old = ex.sign.matrix; ex.sign.matrix = old.clone().multiply(pose(-x * 0.35, 0, z + 0.15, 0.2)); inside(kit, pose(-x * 0.35, 0, z + 0.15, 0.2), () => sandwichBoard(kit, ex, v % 2)); ex.sign.matrix = old; }
  else { if (r() < 0.65) inside(kit, pose(-x * 0.8, 0, z - 0.25, (r() - 0.5) * 0.4), () => bicycle(kit, choose(['#8f2a1e', '#d9d5cb', '#2f5a7a', '#3a5a44', '#c98a2e'], r))); if (r() < 0.5) inside(kit, pose(0.2, 0, z), () => { const p = kit.get('paint').colour('#3d6b8a'); p.cylinder(0, 0, 0, 0.13, 0.17, 0.26, 9, false); kit.get('wood').colour('#b59a6a').bar([0.3, 0, -0.3], [0.42, 1.3, -0.42], 0.014, 4); }); }
}

export function buildVillage(terrain: Terrain, layout: Layout, mats: KitMaterials, quality: QualityProfile): Group {
  const group = new Group(), track = terrain.track, fine = quality.lod >= 0.7, face = (s: { yaw: number; d: number }) => s.yaw + (s.d > 0 ? -Math.PI / 2 : Math.PI / 2), wall = (s: number, side: number) => track.sample(side < 0 ? track.wallL : track.wallR, s);
  const spot = (s: number, side: number, out: number): Spot => roadSpot(track, terrain, s, side * (wall(s, side) + out)), crowd: Matrix4[] = [], shadows = { shadow: true };
  const stretches = new Map<string, { kit: Kit; ex: ExtraParts }>(), part = (s: number, side: number) => { const key = `${side}:${Math.floor(s / 75)}`; let p = stretches.get(key); if (!p) { p = { kit: new Kit(), ex: new ExtraParts() }; stretches.set(key, p); } return p; };
  const put = (p: Spot, side: number, fn: (kit: Kit, ex: ExtraParts) => void, turn = 0): void => { const { kit, ex } = part(p.s, side), m = pose(p.x, p.y, p.z, face(p) + turn); ex.at(m, () => kit.at(m, () => fn(kit, ex))); };
  const people = (s: number, side: number, out: number, n: number, r: Rnd): void => { for (let i = 0; i < n; i++) { const p = spot(s + (i - n / 2) * 0.72 + r() * 0.3, side, out + r() * 0.6); crowd.push(new Matrix4().makeRotationY(face(p) + (r() - 0.5) * 0.9).scale({ x: 1, y: 0.9 + r() * 0.16, z: 1 } as never).setPosition(p.x, p.y, p.z)); } };

  for (const h of layout.houses) {
    const r = mulberry32(h.variant * 331 + 7), base = { ...h, y: h.y + 0.05 };
    put(base, h.side, (kit, ex) => { house(kit, ex, h.variant, fine); doorstep(kit, ex, h.variant, r); });
    if (r() < 0.6) people(h.s + (r() - 0.5) * 6, h.side, 1.25, 1 + Math.floor(r() * 4), r);
  }
  // Between the houses: walls, fences, yards, a truck in the alley.
  for (const side of [-1, 1]) {
    const row = layout.houses.filter((h) => h.side === side).sort((a, b) => a.s - b.s);
    row.forEach((h, i) => {
      const next = row[i + 1]; if (!next || next.s - h.s > 48) return;
      const r = mulberry32(i * 71 + side * 5 + 900), a = h.s + houseSize(h.variant).w / 2 + 0.7, b = next.s - houseSize(next.variant).w / 2 - 0.7, w = Math.min(14, b - a - 0.6), mid = (a + b) / 2, out = 3.4, kind = (i + (side > 0 ? 2 : 0)) % 5; if (w < 2) return;
      const p = spot(mid, side, out);
      if (kind === 0 || kind === 3) { put(p, side, (kit) => gardenWall(kit, w, w > 3.6, r)); put(spot(mid, side, out + 3.2), side, (kit, ex) => washing(kit, ex, r)); }
      else if (kind === 1) { put(spot(mid, side, out + 2.4), side, (kit) => miniTruck(kit, r, choose(['#e6e3da', '#d7dcd6', '#c3cdd4'], r)), Math.PI / 2 * (r() < 0.5 ? 1 : -1)); put(spot(mid + w * 0.42, side, 1.5), side, (kit) => cornerMirror(kit)); }
      else if (kind === 2) { put(p, side, (kit) => bambooFence(kit, w)); put(spot(mid - w * 0.2, side, out - 0.8), side, (kit) => bicycle(kit, choose(['#8f2a1e', '#2f5a7a', '#d9d5cb'], r)), 0.1); put(spot(mid + w * 0.25, side, out - 0.6), side, (kit) => pots(kit, r, 4, 1.6)); }
      else { put(spot(mid, side, out + 0.8), side, (kit) => waysideShrine(kit)); put(spot(mid + 1.4, side, out + 0.4), side, (kit) => pots(kit, r, 3, 0.9)); put(spot(mid - 1.9, side, out + 0.9), side, (kit) => vending(kit, r, '#a8281c')); }
    });
  }
  for (const { kit, ex } of stretches.values()) group.add(kit.build(mats, shadows), ex.build());
  if (crowd.length) group.add(onlookers(crowd));
  return group;
}
export type { V3 };
