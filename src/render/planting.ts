import { clamp, clamp01, fbm, mulberry32, smoothstep } from '../core/math.ts';
import type { Terrain } from '../core/terrain.ts';
import type { ZoneName } from '../core/track.ts';
import type { Circle } from './layout.ts';
import { CLIFF, CliffShape } from './places/dragon-rock.ts';

/** Decides what grows where. Deterministic, so every visit sees the same valley. */

export const TREES = ['mapleA', 'mapleB', 'sakura', 'zelkova', 'cedar', 'cedarB', 'pine', 'bamboo', 'bush'] as const;
export type Tree = (typeof TREES)[number];
const RADIUS: Record<Tree, number> = { mapleA: 4.1, mapleB: 4.5, sakura: 4.9, zelkova: 5.2, cedar: 2.9, cedarB: 2.5, pine: 3.6, bamboo: 3.1, bush: 1 };
/** Far woods are drawn as pictures of whole groves: closed canopy for a fraction of the cards. */
export const GROVES = ['dark', 'green', 'autumn', 'flame'] as const;
export type Grove = (typeof GROVES)[number];
type Tint = [number, number, number];
/** Leaves are painted golden; these turn a maple anywhere from crimson to a green that has not turned yet. */
const AUTUMN: readonly Tint[] = [[0.80, 0.24, 0.20], [1.0, 0.42, 0.26], [1.06, 0.74, 0.42], [1.10, 1.12, 0.62], [0.92, 1.42, 0.60], [0.42, 0.98, 0.42]];

class Occupancy {
  private readonly cells = new Map<number, { x: number; z: number; r: number }[]>();
  private key(x: number, z: number): number { return Math.floor(x / 12) * 100003 + Math.floor(z / 12); }
  add(x: number, z: number, r: number): void { const k = this.key(x, z), c = this.cells.get(k); if (c) c.push({ x, z, r }); else this.cells.set(k, [{ x, z, r }]); }
  free(x: number, z: number, r: number): boolean {
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) for (const c of this.cells.get(this.key(x + i * 12, z + j * 12)) ?? []) if ((c.x - x) ** 2 + (c.z - z) ** 2 < (c.r + r) ** 2) return false;
    return true;
  }
}

/** Widest mossy rock at scale 1, and how far a barrier reaches behind its face, in metres. */
export const MOSS_ROCK_RADIUS = 1.95, BARRIER_DEPTH = 0.65;

export interface Planting { trees: Record<Tree, Float32Array>; shrubs: Float32Array[]; ferns: Float32Array[]; mossRocks: Float32Array[]; boulders: Float32Array[]; cliffs: Float32Array; groves: Record<Grove, Float32Array> }

type Mix = readonly (readonly [Tree, number])[];
// High summer: mostly green zelkova and cedar, a few late cherries, hardly any red maple.
const PARK: Mix = [['zelkova', 0.5], ['cedar', 0.3], ['cedarB', 0.09], ['sakura', 0.1], ['mapleA', 0.01]];
const MIX: Partial<Record<ZoneName, Mix>> & { far: Mix } = {
  grandstand: PARK, esses: PARK, park: PARK, stadium: PARK, backstraight: PARK,
  lakeside: [['zelkova', 0.34], ['pine', 0.24], ['cedar', 0.16], ['mapleA', 0.16], ['cedarB', 0.10]],
  maples: [['mapleA', 0.48], ['mapleB', 0.30], ['cedar', 0.12], ['zelkova', 0.06], ['cedarB', 0.04]],
  shrine: [['cedar', 0.52], ['mapleB', 0.18], ['cedarB', 0.14], ['mapleA', 0.10], ['bamboo', 0.06]],
  cliff: [['pine', 0.34], ['cedar', 0.28], ['zelkova', 0.16], ['mapleA', 0.12], ['cedarB', 0.10]],
  tunnel: [['cedar', 0.5], ['cedarB', 0.2], ['pine', 0.14], ['mapleA', 0.16]],
  bridge: [['mapleA', 0.32], ['mapleB', 0.2], ['cedar', 0.32], ['pine', 0.16]],
  village: [['zelkova', 0.26], ['mapleB', 0.18], ['cedar', 0.18], ['bamboo', 0.22], ['pine', 0.10], ['sakura', 0.06]],
  sakura: [['sakura', 0.56], ['zelkova', 0.22], ['cedar', 0.14], ['pine', 0.08]],
  far: [['cedar', 0.44], ['zelkova', 0.26], ['mapleA', 0.12], ['cedarB', 0.12], ['pine', 0.06]],
};

const REACH_NEAR = 60;

export function plant(terrain: Terrain, keepOut: readonly Circle[], density: number): Planting {
  const NEAR_BOUNDS = terrain.bounds, rnd = mulberry32(20417), track = terrain.track, taken = new Occupancy(), parkland = track.def.id === 'ring';
  const distant = parkland ? PARK : MIX.far;
  for (const c of keepOut) taken.add(c.x, c.z, c.r);
  const trees = Object.fromEntries(TREES.map((t) => [t, [] as number[]])) as Record<Tree, number[]>;

  const push = (list: number[], x: number, y: number, z: number, scale: number, tint: Tint) => list.push(x, y, z, rnd() * Math.PI * 2, scale, ...tint);
  const leafTint = (kind: Tree, x: number, z: number): Tint => {
    const v = 0.82 + rnd() * 0.36, patch = fbm(x / 70 + 4, z / 70, 2);
    if (kind === 'mapleA' || kind === 'mapleB') {
      // Neighbours turn at about the same time; one in a while is early or late.
      const at2 = clamp((patch - 0.28) * 7.5 + (rnd() - 0.5) * 2.4, 0, AUTUMN.length - 1.001), k = Math.floor(at2), f = at2 - k, a = AUTUMN[k]!, b = AUTUMN[k + 1]!;
      return [0, 1, 2].map((c) => (a[c]! + (b[c]! - a[c]!) * f) * v) as Tint;
    }
    if (kind === 'sakura') return [v * 1.02, v * (0.93 + rnd() * 0.08), v * (0.97 + rnd() * 0.06)];
    if (kind === 'zelkova') { const turn = clamp01((rnd() - 0.55) * 2.2) * (parkland ? 0.15 : 1); // autumn has not reached the ring
      return [v * (1 + turn * 1.5), v * (1 + turn * 0.35), v * (1 - turn * 0.3)]; }
    if (kind === 'pine') return [v * 1.02, v * 1.06, v * 0.96];
    if (kind === 'bush') { const red = !parkland && rnd() < 0.3 ? 1 : 0; return [v * (1 + red * 1.1), v * (1 - red * 0.35), v * (1 - red * 0.2)]; }
    return [v * (0.92 + rnd() * 0.16), v, v * (0.9 + rnd() * 0.2)];
  };
  const tryTree = (kind: Tree, x: number, z: number, scale: number, spacing = 1, overhang = 0.72): boolean => {
    const r = RADIUS[kind] * scale * spacing * 0.62;
    if (!taken.free(x, z, r)) return false;
    const g = terrain.ground(x, z);
    // Crowns may lean over the verge, but not through a barrier, and nowhere near the bridge, whose deck stands among them.
    const byBridge = !parkland && g.s > terrain.bridge.from - 18 && g.s < terrain.bridge.to + 18;
    if (g.outside < (parkland ? 17 : byBridge ? RADIUS[kind] * scale + 1.6 : 0.9 + RADIUS[kind] * scale * overhang) || g.height < 1.3) return false;
    if (terrain.inTunnel(g.s, 14) && g.outside < 11) return false; // keep the portals clear
    // The gorge stays open below the bridge, so that river and waterfall can be seen from it.
    if (!parkland) { const c = terrain.gorgeCoords(x, z), w = Math.abs(c.across); if (c.along > -150 && c.along < 190 && w < (kind === 'mapleA' || kind === 'mapleB' ? 15 : 34)) return false; }
    const n = terrain.normal(x, z, 1.2);
    if (n[1] < 0.72) return false;
    push(trees[kind], x, g.height - 0.12 - (1 - n[1]) * 0.8, z, scale, leafTint(kind, x, z));
    taken.add(x, z, r);
    return true;
  };

  // The cherry avenue: evenly spaced, both sides, branches meeting over the road.
  const zoneRange = (z: ZoneName) => (track.zone.includes(z) ? [track.zone.indexOf(z) * track.step, track.zone.lastIndexOf(z) * track.step] : [0, -1e3]) as readonly [number, number];
  const [sa, sb] = zoneRange('sakura');
  for (let s = sa - 6; s < sb + 60; s += 8.6) for (const side of [-1, 1]) {
    const wall = track.sample(side < 0 ? track.wallL : track.wallR, s), p = track.pointAt(s + (side > 0 ? 4.3 : 0), side * (wall + 3.4));
    tryTree('sakura', p.x, p.z, 1.08 + rnd() * 0.26, 0.5, 0.42);
    const q = track.pointAt(s + 3, side * (wall + 12.5)); if (rnd() < 0.62) tryTree('sakura', q.x + rnd() * 3, q.z + rnd() * 3, 0.95 + rnd() * 0.3, 0.75);
  }
  // Maples lean over the climbing esses.
  const [ma, mb] = zoneRange('maples');
  for (let s = ma; s < mb + 40; s += 8.2) for (const side of [-1, 1]) {
    const wall = track.sample(side < 0 ? track.wallL : track.wallR, s), p = track.pointAt(s + rnd() * 4, side * (wall + 3.6 + rnd() * 3.5));
    tryTree(rnd() < 0.6 ? 'mapleA' : 'mapleB', p.x, p.z, 0.82 + rnd() * 0.46, 0.55, 0.55);
  }

  // Everything else grows from a jittered grid thinned by noise.
  const step = 6.4 / Math.sqrt(density);
  for (let gz = NEAR_BOUNDS.z0 + 4; gz < NEAR_BOUNDS.z1 - 4; gz += step) for (let gx = NEAR_BOUNDS.x0 + 4; gx < NEAR_BOUNDS.x1 - 4; gx += step) {
    const x = gx + (rnd() - 0.5) * step * 0.95, z = gz + (rnd() - 0.5) * step * 0.95, near = terrain.nearRoad(x, z);
    const zone = near && Math.abs(near.d) < REACH_NEAR ? track.zone[track.index(near.s)]! : 'far';
    const grove = fbm(x / 95 + 9, z / 95, 3);
    let want = smoothstep(0.36, 0.56, grove);
    if (zone === 'maples' || zone === 'shrine' || zone === 'tunnel' || zone === 'bridge') want = Math.max(want, 0.72);
    if (parkland) want = zone === 'far' ? want * 0.8 : want * 0.42; // open lawns with clumps of trees
    if (zone === 'village') want *= 0.6;
    if (zone === 'lakeside' && near && near.d < 0) want *= 0.35; // keep the lake in view
    if (zone === 'lakeside' && near && near.d > 0) want = near.d < 34 ? want * 0.4 : Math.max(want, 0.5);
    if (zone === 'cliff' && near && near.d < 0) want = near.d > -26 ? 0.12 : want; // keep the valley in view
    if (rnd() > want) continue;
    // Kinds keep company: a slow noise leans the dice, so there are stands of cedar and stands of broad leaves.
    const mix = MIX[zone] ?? distant; let pick = parkland ? rnd() : clamp(fbm(x / 46 + 31, z / 46 + 7, 2) * 1.9 - 0.45 + (rnd() - 0.5) * 0.62, 0, 0.999), kind = mix[0]![0];
    for (const [k, w] of mix) { if (pick < w) { kind = k; break; } pick -= w; }
    tryTree(kind, x, z, 0.72 + rnd() * 0.56);
  }
  // Closed forest over the hills outside the detailed area. Broad leaves turn in drifts, cedars stand in blocks between them.
  const groves = Object.fromEntries(GROVES.map((g) => [g, [] as number[]])) as Record<Grove, number[]>, farStep = 25 / Math.sqrt(0.55 + 0.45 * density), reach = 1100;
  for (let gz = NEAR_BOUNDS.z0 - reach; gz < NEAR_BOUNDS.z1 + reach; gz += farStep) for (let gx = NEAR_BOUNDS.x0 - reach * 0.5; gx < NEAR_BOUNDS.x1 + reach; gx += farStep) {
    if (gx > NEAR_BOUNDS.x0 && gx < NEAR_BOUNDS.x1 && gz > NEAR_BOUNDS.z0 && gz < NEAR_BOUNDS.z1) continue;
    const x = gx + (rnd() - 0.5) * farStep, z = gz + (rnd() - 0.5) * farStep, y = terrain.natural(x, z);
    if (fbm(x / 160, z / 160, 2) < (parkland ? 0.4 : 0.3) || y < 2.5) continue;
    const steep = Math.hypot(terrain.natural(x + 8, z) - y, terrain.natural(x, z + 8) - y) / 8; if (steep > 1.15) continue; // rock stays bare
    const turn = fbm(x / 210 + 17, z / 210 + 3, 3) + (rnd() - 0.5) * 0.10, kind: Grove = parkland ? (turn > 0.5 ? 'dark' : 'green') : turn < 0.44 ? 'dark' : turn < 0.51 ? 'green' : turn < 0.60 ? 'autumn' : 'flame', v = 0.8 + rnd() * 0.36;
    push(groves[kind], x, y - 1 - steep * 7, z, 0.9 + rnd() * 0.45, [v, v * (0.96 + rnd() * 0.08), v]);
  }

  // Undergrowth and stones along the road.
  const shrubs = [0, 1, 2, 3].map(() => [] as number[]), ferns = [0, 1, 2, 3].map(() => [] as number[]), moss = [0, 1, 2, 3, 4, 5].map(() => [] as number[]), boulders = [0, 1].map(() => [] as number[]), cliffs: number[] = [];
  const at = <T,>(list: T[]): T => list[Math.floor(rnd() * list.length)]!;
  const grey = (): [number, number, number] => { const v = 0.8 + rnd() * 0.3; return [v, v, v * (0.96 + rnd() * 0.06)]; };
  if (!parkland) for (let s = 0; s < track.length; s += 1.5 / density) for (const side of [-1, 1]) {
    const zone = track.zone[track.index(s)]!, wall = track.sample(side < 0 ? track.wallL : track.wallR, s);
    if (zone === 'tunnel') continue;
    const out = wall + 0.9 + rnd() ** 1.7 * 17, p = track.pointAt(s + rnd(), side * out), g = terrain.ground(p.x, p.z);
    if (terrain.inTunnel(s, 22) && s < terrain.tunnel.from + 30 || g.outside < 0.7 || g.height < 0.35 || !taken.free(p.x, p.z, 0.5)) continue;
    const n = terrain.normal(p.x, p.z, 0.8), slope = 1 - n[1], roll = rnd(); if (slope > 0.4) continue;
    const wet = zone === 'maples' || zone === 'shrine' || zone === 'bridge';
    const put = (list: number[], scale: number, sink: number, tint: [number, number, number] = grey()) => push(list, p.x, g.height - sink - slope * 0.7, p.z, scale, tint);
    if (zone === 'village' && g.outside < 14 && roll > 0.2) continue;
    if (slope < 0.42 && roll < (wet ? 0.34 : 0.16)) put(at(ferns), 1.0 + rnd() * 0.9, 0.03);
    else if (slope < 0.42 && roll < (wet ? 0.56 : 0.44)) put(at(shrubs), 1.0 + rnd() * 1.1, 0.05);
    else if (roll < 0.70) {
      const stone = at(moss), scale = Math.min(0.7 + rnd() * 1.3, (g.outside - BARRIER_DEPTH) / MOSS_ROCK_RADIUS);
      if (scale > 0.3) put(stone, scale, 0.12);
    }
    else if (roll < 0.712 && g.outside > 6) { put(at(boulders), 0.28 + rnd() * 0.3, 0.3); taken.add(p.x, p.z, 1.6); }
  }
  // Boulders on the lake shore.
  if (!parkland) for (let k = 0; k < 900; k++) {
    const x = NEAR_BOUNDS.x0 + rnd() * 330, z = NEAR_BOUNDS.z0 + 80 + rnd() * 1300, y = terrain.height(x, z);
    if (y > 0.9 || y < -0.9 || !taken.free(x, z, 1)) continue;
    const { outside } = terrain.ground(x, z), big = rnd() < 0.18;
    if (outside < (big ? 9 : BARRIER_DEPTH + 2.8 * MOSS_ROCK_RADIUS)) continue; // nothing pokes through the guard rail
    if (big) push(at(boulders), x, y - 0.3, z, 0.25 + rnd() * 0.45, grey()); else push(at(moss), x, y - 0.1, z, 1 + rnd() * 1.8, grey());
  }
  // Boulders in the river and along its banks, thickest where the fall throws them.
  if (!parkland) for (let k = 0; k < 260; k++) {
    const { x: ox, z: oz, ax, az } = terrain.gorge, along = -106 + rnd() ** 1.5 * 330, across = (rnd() - 0.5) * 30, x = ox + ax * along - az * across, z = oz + az * along + ax * across;
    if (!taken.free(x, z, 0.8) || terrain.ground(x, z).outside < BARRIER_DEPTH + 3.8 * MOSS_ROCK_RADIUS) continue; const big = rnd() < 0.3; push(at(big ? boulders : moss), x, terrain.height(x, z) - 0.2, z, big ? 0.22 + rnd() * 0.4 : 1.2 + rnd() * 2.6, grey()); taken.add(x, z, 0.8);
  }
  // Bushes: wild ones in drifts along the road, and a ragged hedge at the foot of the cutting.
  if (!parkland) {
    const bush = (x: number, y: number, z: number, scale: number) => { push(trees.bush, x, y - 0.06 * scale, z, scale, leafTint('bush', x, z)); taken.add(x, z, scale * 0.6); };
    for (let s = 0; s < track.length; s += 1.7 / density) for (const side of [-1, 1]) {
      const zone = track.zone[track.index(s)]!; if (zone === 'tunnel' || zone === 'bridge' || zone === 'lakeside' && side < 0) continue;
      const wall = track.sample(side < 0 ? track.wallL : track.wallR, s), thick = zone === 'shrine' || zone === 'maples' || zone === 'village' ? 0.47 : 0.54, scale = 0.45 + rnd() * 0.85, p = track.pointAt(s + rnd(), side * (wall + BARRIER_DEPTH + scale * 1.05 + rnd() ** 1.5 * 9));
      if (fbm(s / 14, side * 5 + 40, 2) < thick || zone === 'cliff' && side > 0) continue;
      const g = terrain.ground(p.x, p.z); if (g.outside < BARRIER_DEPTH + scale || g.height < 0.8 || !taken.free(p.x, p.z, scale * 0.6) || terrain.inTunnel(g.s, 16) || terrain.normal(p.x, p.z)[1] < 0.72) continue;
      bush(p.x, g.height, p.z, scale);
    }
    for (let s: number = CLIFF.from + 8; s < CLIFF.to - 6; s += 0.8 / Math.min(1, density)) {
      const scale = 0.32 + rnd() * 0.5; if (fbm(s / 9, 60, 2) < 0.40) continue;
      const p = track.pointAt(s + rnd() * 0.5, track.sample(track.wallR, s) + Math.max(1.05, BARRIER_DEPTH + scale) + rnd() * 0.5), y = terrain.height(p.x, p.z); bush(p.x, y, p.z, scale);
    }
  }
  // Pines that found a crack in the cutting: short, wide and leaning out over the road's far edge.
  if (!parkland) for (const { p } of new CliffShape(terrain).ledges(77, Math.round(46 * Math.min(1, density)))) { const v = 0.85 + rnd() * 0.3; push(trees.pine, p[0], p[1] - 0.15, p[2], 0.24 + rnd() * 0.26, [v, v, v]); }
  const f = (l: number[]) => Float32Array.from(l);
  return { groves: Object.fromEntries(GROVES.map((g) => [g, f(groves[g])])) as Record<Grove, Float32Array>, trees: Object.fromEntries(TREES.map((t) => [t, f(trees[t])])) as Record<Tree, Float32Array>, shrubs: shrubs.map(f), ferns: ferns.map(f), mossRocks: moss.map(f), boulders: boulders.map(f), cliffs: f(cliffs) };
}
