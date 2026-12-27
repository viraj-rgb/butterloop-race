import { mulberry32 } from '../../core/math.ts';
import type { Terrain } from '../../core/terrain.ts';
import type { Track, ZoneName } from '../../core/track.ts';
import type { Circle } from '../layout.ts';

/**
 * Where everything at Suzaku Ring stands. Pure arithmetic on the track, so the tests can check
 * that nothing ends up on the road, between the barriers, or on another part of the lap that
 * folds back close by.
 */

/** Keep this far behind a barrier face: the barrier itself is about 0.65 m deep. */
export const BARRIER_CLEAR = 0.75;

/** A stand built along the track: from s to s on one side, its front `off` metres behind the wall. */
export interface Span { readonly from: number; readonly to: number; readonly side: 1 | -1; readonly off: number; readonly rows: number; readonly roof: boolean; readonly wall: number }
export interface Corner { readonly s: number; readonly start: number; readonly side: 1 | -1; readonly radius: number }
export interface Post { readonly s: number; readonly side: 1 | -1; readonly off: number }
export type CampKind = 'fans' | 'camp' | 'stalls' | 'garden';
/** What happens on a stretch of the spectator bank, 9 to 34 metres behind the barrier. */
export interface Camp { readonly from: number; readonly to: number; readonly side: 1 | -1; readonly kind: CampKind }
export interface Point { readonly x: number; readonly z: number }

export interface RingLayout {
  readonly main: Span; readonly stands: readonly Span[];
  readonly pits: { readonly from: number; readonly to: number; readonly wall: number };
  readonly corners: readonly Corner[];
  readonly posts: readonly Post[]; readonly cameras: readonly Post[]; readonly brakes: readonly (Post & { readonly dist: number })[];
  readonly boards: readonly (Post & { readonly length: number; readonly sponsor: number })[];
  readonly paint: readonly (Post & { readonly length: number; readonly word: number })[];
  readonly banks: readonly Span[]; readonly camps: readonly Camp[];
  /** Lap distances of things that span the road. */
  readonly arches: readonly number[]; readonly footbridge: number; readonly gantry: number;
  readonly wheel: Point; readonly carPark: { readonly x0: number; readonly z0: number; readonly x1: number; readonly z1: number };
  readonly lightTowers: readonly Point[];
  /** Where neither trees nor grass grow, and where only trees keep away. */
  readonly keepOut: readonly Circle[]; readonly treeless: readonly Circle[];
}

/** Metres from a world point to the nearest barrier face, negative when on the track side of it. Searches the whole lap. */
export function clearance(track: Track, x: number, z: number, terrain?: Terrain): number {
  // The terrain keeps a grid of nearest road samples, which is much quicker than searching the lap.
  const p = terrain ? terrain.nearRoad(x, z) : track.project(x, z);
  if (!p) return 999;
  const wall = track.sample(p.d < 0 ? track.wallL : track.wallR, p.s);
  return Math.abs(p.d) - wall;
}

const wallAt = (track: Track, s: number, side: number): number => track.sample(side < 0 ? track.wallL : track.wallR, s);
const maxWall = (track: Track, from: number, to: number, side: number): number => { let w = 0; for (let s = from; s <= to; s += 4) w = Math.max(w, wallAt(track, s, side)); return w; };
const zoneOf = (track: Track, s: number): ZoneName => track.zone[track.index(s)]!;

/** Tight bends, with the side their outside lies on. */
export function findCorners(track: Track, tight = 1 / 125): Corner[] {
  const out: Corner[] = [], n = track.count, k = track.curvature;
  let i = 0;
  while (i < n) {
    if (Math.abs(k[i]!) <= tight) { i++; continue; }
    let j = i, best = i; while (j < n && Math.abs(k[j]!) > tight * 0.8) { if (Math.abs(k[j]!) > Math.abs(k[best]!)) best = j; j++; }
    if (j - i > 4) out.push({ s: best * track.step, start: i * track.step, side: k[best]! > 0 ? -1 : 1, radius: 1 / Math.abs(k[best]!) });
    i = j + 1;
  }
  return out;
}

/** True when a circle at (x, z) keeps clear of every barrier on the lap. */
export function isClear(track: Track, x: number, z: number, r: number, terrain?: Terrain): boolean { return clearance(track, x, z, terrain) - r > BARRIER_CLEAR; }

/** Whether a stand's whole footprint, from its front row to its back wall, is clear of the lap. */
export function spanClear(track: Track, span: Span, depth: number, terrain?: Terrain): boolean {
  for (let s = span.from; s <= span.to; s += 3) for (const o of [0, depth * 0.5, depth]) {
    const p = track.pointAt(s, span.side * (span.wall + span.off + o));
    if (!isClear(track, p.x, p.z, 0.4, terrain)) return false;
  }
  return true;
}

export const standDepth = (rows: number): number => 1.4 + rows * 0.85 + 2.2;

export function ringLayout(track: Track, terrain: Terrain): RingLayout {
  const rnd = mulberry32(4139), keepOut: Circle[] = [], treeless: Circle[] = [], L = track.length;
  // The planter looks 24 m round a tree at most, so a large clearing is also covered with small circles on one shared grid.
  const GRID = 16, tiles = new Map<string, Circle>(), clear = (x: number, z: number, r: number): void => {
    keepOut.push({ x, z, r }); if (r <= 20) return;
    const i0 = Math.floor((x - r) / GRID), i1 = Math.ceil((x + r) / GRID), j0 = Math.floor((z - r) / GRID), j1 = Math.ceil((z + r) / GRID);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) if (Math.hypot(i * GRID - x, j * GRID - z) < r - 9) tiles.set(`${i},${j}`, { x: i * GRID, z: j * GRID, r: 11.5 });
  };
  const keepSpan = (sp: Span, depth: number) => { for (let s = sp.from; s <= sp.to; s += 8) { const p = track.pointAt(s, sp.side * (sp.wall + sp.off + depth / 2)); clear(p.x, p.z, depth / 2 + 5); } };

  // The start straight: main grandstand opposite the pits, which face it across the road.
  const main: Span = { from: -96, to: 336, side: -1, off: 3.0, rows: 18, roof: true, wall: maxWall(track, -96, 336, -1) };
  keepSpan(main, standDepth(main.rows) + 10);
  // The pits start past the last bend, whose exit would otherwise run through the end of the slab.
  const pits = { from: 14, to: 262, wall: maxWall(track, 14, 262, 1) };
  for (let s = pits.from - 10; s <= pits.to + 10; s += 10) { const p = track.pointAt(s, pits.wall + 30); clear(p.x, p.z, 38); }

  // Stands round the outside of the tight bends in stadium sections, and on the inside where the outside is crowded.
  const corners = findCorners(track);
  const stands: Span[] = [];
  for (const c of corners) {
    const zone = zoneOf(track, c.s);
    if (zone !== 'stadium' && zone !== 'esses') continue;
    const half = Math.min(70, 28 + c.radius * 0.35), rows = zone === 'stadium' ? 10 : 7;
    for (const side of [c.side, -c.side as 1 | -1]) {
      const from = c.s - half, to = c.s + half, wall = maxWall(track, from, to, side), span: Span = { from, to, side, off: 3.5, rows, roof: zone === 'stadium' && side === c.side, wall };
      if (from < main.to + 40 && to > main.from - 40) continue;
      if (stands.some((o) => o.side === side && Math.min(o.to, to) - Math.max(o.from, from) > -30)) continue;
      if (!spanClear(track, span, standDepth(rows), terrain)) continue;
      stands.push(span); keepSpan(span, standDepth(rows)); break;
    }
  }

  // Grass banks with standing fans and tents, in the open parkland and esses.
  const banks: Span[] = [];
  for (let s = 900; s < L - 250; s += 150) {
    const zone = zoneOf(track, s); if (zone !== 'park' && zone !== 'esses') continue;
    const side: 1 | -1 = rnd() < 0.5 ? 1 : -1, span: Span = { from: s, to: s + 60, side, off: 4, rows: 0, roof: false, wall: maxWall(track, s, s + 60, side) };
    if (stands.some((o) => Math.min(o.to, span.to) - Math.max(o.from, span.from) > -20)) continue;
    if (!spanClear(track, span, 14, terrain)) continue;
    banks.push(span); keepSpan(span, 12);
  }

  // The rest of the bank: people where the view is good, camp sites behind them, gardens and food by the entrances.
  const camps: Camp[] = [], near = (o: Span, from: number, to: number, side: number, gap: number): boolean => o.side === side && Math.min(o.to, to) - Math.max(o.from, from) > -gap;
  for (const side of [1, -1] as const) for (let s = side > 0 ? 330 : 370, k = side > 0 ? 0 : 2; s < L - 130; s += 62, k++) {
    const to = s + 54; if (stands.some((o) => near(o, s, to, side, 6)) || Math.abs(s + 27 - 404) < 34) continue;
    if (![0, 0.5, 1].every((t) => [9, 21, 33].every((off) => { const c = track.pointAt(s + (to - s) * t, side * (wallAt(track, s, side) + off)); return isClear(track, c.x, c.z, 6, terrain); }))) continue;
    const bank = banks.some((o) => near(o, s, to, side, 6)), kind: CampKind = s < 460 ? 'garden' : bank ? 'camp' : (['fans', 'camp', 'fans', 'stalls', 'fans', 'camp', 'garden'] as const)[(k * 3 + (side > 0 ? 1 : 0)) % 7]!;
    camps.push({ from: s, to, side, kind });
    for (let a = s; a <= to; a += 9) for (const off of [12, 21, 30]) { const c = track.pointAt(a, side * (wallAt(track, a, side) + off)); const r = off > 25 && kind !== 'camp' ? 2 : 6; if (kind === 'garden' || kind === 'stalls') clear(c.x, c.z, r); else treeless.push({ x: c.x, z: c.z, r }); }
  }

  // Marshal posts every few hundred metres, on whichever side has room.
  const posts: Post[] = [];
  for (let s = 80; s < L - 40; s += 260) for (const side of [1, -1] as const) {
    const off = 3.2, p = track.pointAt(s, side * (wallAt(track, s, side) + off));
    if (!isClear(track, p.x, p.z, 1.4, terrain)) continue;
    posts.push({ s, side, off }); clear(p.x, p.z, 3); break;
  }

  // Braking boards before the heavy stops: 150, 100, 50 m to go, beside the outside barrier.
  const brakes: (Post & { dist: number })[] = [];
  corners.forEach((c, i) => {
    // Only real stops: a tight bend at the end of a run, not one that follows another bend.
    const before = corners[i - 1];
    if (c.radius > 110 || (before && c.start - before.s < 220)) return;
    for (const dist of [150, 100, 50]) {
      const s = c.start - dist, side = c.side, p = track.pointAt(s, side * (wallAt(track, s, side) + 1.1));
      if (isClear(track, p.x, p.z, 0.3, terrain)) brakes.push({ s, side, off: 1.1, dist });
    }
  });

  // Camera scaffolds at the outside of the bigger bends.
  const cameras: Post[] = [];
  for (const c of corners) {
    const s = c.s + 12, side = c.side, off = 5, p = track.pointAt(s, side * (wallAt(track, s, side) + off));
    if (!isClear(track, p.x, p.z, 2.2, terrain) || cameras.some((o) => Math.abs(o.s - s) < 300)) continue;
    cameras.push({ s, side, off }); clear(p.x, p.z, 3.5);
  }

  // Advertising boards on the barriers wherever spectators look.
  const boards: (Post & { length: number; sponsor: number })[] = [];
  let k = 0;
  for (let s = 0; s < L; s += 34) {
    const zone = zoneOf(track, s); if (zone === 'stadium' || (zone === 'park' && rnd() < 0.6)) continue; // stadium walls carry their own boards
    for (const side of [1, -1] as const) {
      if (zone === 'grandstand' && side < 0 && s > main.from - 4 && s < main.to + 4) continue; // the stand has its own
      if (zone === 'grandstand' && side > 0 && s < pits.to + 4) continue;
      const off = 1.0, p = track.pointAt(s, side * (wallAt(track, s, side) + off));
      if (!isClear(track, p.x, p.z, 0.1, terrain) || rnd() < 0.35) continue;
      boards.push({ s, side, off, length: 11, sponsor: k++ % 14 });
    }
  }

  // Words mown and painted into the banks opposite the stands.
  const paint: (Post & { length: number; word: number })[] = [];
  stands.forEach((sp, i) => {
    const side = -sp.side as 1 | -1, s = (sp.from + sp.to) / 2, wall = wallAt(track, s, side), off = 10;
    const ok = [-22, 0, 22].every((ds) => { const p = track.pointAt(s + ds, side * (wall + off + 4)); return isClear(track, p.x, p.z, 4, terrain); });
    if (ok) paint.push({ s, side, off, length: 46, word: i % 3 });
  });

  const arches = [1270, 2930, 3640].filter((s) => [1, -1].every((side) => { const p = track.pointAt(s, side * (Math.max(wallAt(track, s, 1), wallAt(track, s, -1)) + 1.6)); return isClear(track, p.x, p.z, 0.6, terrain); }));
  const footbridge = 404;

  // Big things off the lap: the wheel in the middle of the infield, cars parked behind the main stand.
  const wheel = { x: 205, z: 262 }; clear(wheel.x, wheel.z, 62);
  const carPark = { x0: -205, z0: 40, x1: -80, z1: 330 }; for (let z = carPark.z0; z <= carPark.z1; z += 30) clear((carPark.x0 + carPark.x1) / 2, z, 66);
  const lightTowers = [{ x: -70, z: 50 }, { x: -70, z: 330 }, { x: 98, z: 20 }, { x: 98, z: 300 }, { x: wheel.x + 66, z: wheel.z + 30 }];
  for (const p of lightTowers) clear(p.x, p.z, 4);
  for (const c of tiles.values()) if (!keepOut.some((o) => o.r <= 20 && Math.hypot(o.x - c.x, o.z - c.z) < o.r - c.r)) treeless.push(c);
  return { main, stands, pits, corners, posts, cameras, brakes, boards, paint, banks, camps, arches, footbridge, gantry: 0, wheel, carPark, lightTowers, keepOut, treeless };
}
