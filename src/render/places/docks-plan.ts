import { mulberry32, fbm } from '../../core/math.ts';
import type { Terrain } from '../../core/terrain.ts';
import type { Track, ZoneName } from '../../core/track.ts';

/**
 * Where things stand in the docks and the mesa. Pure numbers, no drawing, so the tests can check
 * that nothing reaches the road.
 */

/** A footprint: centre, heading (local -z along the road, +x to its right) and half sizes. */
export interface Box { x: number; z: number; yaw: number; hx: number; hz: number }
/** How far a footprint must stay outside the barrier line. */
export const CLEAR = 0.75;

/** World position of a point given in the footprint's own frame. */
export const corner = (b: Box, lx: number, lz: number): [number, number] => { const c = Math.cos(b.yaw), s = Math.sin(b.yaw); return [b.x + lx * c + lz * s, b.z - lx * s + lz * c]; };

/** Smallest distance outside any barrier along the footprint's outline and through its middle. */
export function clearance(terrain: Terrain, b: Box): number {
  let best = Infinity;
  const nx = Math.max(1, Math.ceil(b.hx)), nz = Math.max(1, Math.ceil(b.hz));
  for (let i = -nx; i <= nx; i++) for (let j = -nz; j <= nz; j++) {
    if (Math.abs(i) !== nx && Math.abs(j) !== nz && (i !== 0 || j !== 0)) continue;
    const [x, z] = corner(b, (i / nx) * b.hx, (j / nz) * b.hz);
    best = Math.min(best, terrain.ground(x, z).outside);
  }
  return best;
}

/** How far two footprints reach into each other, in metres; zero or less when they stand apart. */
export function overlap(a: Box, b: Box): number {
  const reach = Math.hypot(a.hx, a.hz) + Math.hypot(b.hx, b.hz), dx = b.x - a.x, dz = b.z - a.z;
  if (dx * dx + dz * dz > reach * reach) return 0;
  let least = Infinity;
  for (const yaw of [a.yaw, a.yaw + Math.PI / 2, b.yaw, b.yaw + Math.PI / 2]) {
    // Half width of a footprint seen along this axis.
    const ax = Math.cos(yaw), az = -Math.sin(yaw), half = (o: Box) => o.hx * Math.abs(ax * Math.cos(o.yaw) - az * Math.sin(o.yaw)) + o.hz * Math.abs(ax * Math.sin(o.yaw) + az * Math.cos(o.yaw));
    least = Math.min(least, half(a) + half(b) - Math.abs(dx * ax + dz * az));
  }
  return least;
}
const TOUCH = 0.1;
const clashes = (out: readonly Box[], b: Box): boolean => out.some((o) => overlap(o, b) > TOUCH);

/** Pushes a footprint along (dx, dz) until it is clear, or gives up. */
export function settle(terrain: Terrain, b: Box, dx: number, dz: number, need = CLEAR, tries = 16): Box | null {
  for (let k = 0; k <= tries; k++) {
    const t = { ...b, x: b.x + dx * k * 0.35, z: b.z + dz * k * 0.35 };
    if (clearance(terrain, t) >= need) return t;
  }
  return null;
}

/** Lap ranges of a zone, as [from, to] in metres. */
export function zoneRuns(track: Track, zone: ZoneName): [number, number][] {
  const out: [number, number][] = []; let start = -1;
  for (let i = 0; i <= track.count; i++) {
    const inside = i < track.count && track.zone[i] === zone;
    if (inside && start < 0) start = i; else if (!inside && start >= 0) { out.push([start * track.step, (i - 1) * track.step]); start = -1; }
  }
  return out;
}

export const wallAt = (track: Track, s: number, side: number): number => track.sample(side < 0 ? track.wallL : track.wallR, s);
const yawAt = (track: Track, s: number): number => { const p = track.pointAt(s); return Math.atan2(-p.tx, -p.tz); };

// Shipping containers ---------------------------------------------------------

export const BOX_W = 2.44, BOX_H = 2.59, BOX_L = [6.06, 12.19] as const;
export interface Container extends Box { y: number; tiers: number; long: boolean; seed: number; /** Faces the road: worth the detail. */ front: boolean; side: number; /** Door end shows down an aisle, towards +z. */ doors: boolean }

/** Rows of stacked containers behind the barrier from `from` to `to` on one side. */
function stackRow(track: Track, terrain: Terrain, out: Container[], from: number, to: number, side: number, rows: number, gap: number, seed: number): void {
  const rnd = mulberry32(seed);
  let s = from + 4, opened = true;
  while (s < to - 8) {
    const long = rnd() < 0.78, len = BOX_L[long ? 1 : 0], at = track.index(s + len / 2);
    // On the inside of a bend a metre of lap is less than a metre of ground out here, so each box takes up more of the lap.
    const squeeze = Math.max(0.4, 1 - track.curvature[at]! * side * (wallAt(track, s + len / 2, side) + gap + BOX_W)), lap = (len + 0.32) / squeeze;
    const mid = s + lap / 2, yaw = yawAt(track, mid), wall = wallAt(track, mid, side);
    // Aisles every so often, wide enough for a straddle carrier to drive into.
    if (rnd() < 0.1) { s += 7 + rnd() * 6; opened = true; continue; }
    const p0 = track.pointAt(mid, side * (wall + gap + BOX_W / 2));
    // Across the road direction, outward: local +x is the right side, so outward is +x for side > 0.
    const ox = Math.cos(yaw) * side, oz = -Math.sin(yaw) * side;
    const first = settle(terrain, { x: p0.x, z: p0.z, yaw, hx: BOX_W / 2, hz: len / 2 - 0.05 }, ox, oz, CLEAR + gap - 0.75);
    if (!first) { s += lap; continue; }
    const tall = fbm(mid / 90 + seed, side * 3, 2);
    for (let r = 0; r < rows; r++) {
      const shift = r * (BOX_W + 0.3), b = { ...first, x: first.x + ox * shift, z: first.z + oz * shift };
      if ((r > 0 && clearance(terrain, b) < CLEAR) || clashes(out, b)) continue;
      const tiers = Math.max(1, Math.min(5, Math.round(1.6 + tall * 2.6 + r * 0.7 + (rnd() - 0.5) * 1.6)));
      out.push({ ...b, y: terrain.height(b.x, b.z), tiers, long, seed: Math.floor(rnd() * 1e6), front: r === 0, side, doors: opened && r === 0 });
    }
    opened = false;
    s += lap + (rnd() < 0.15 ? 1.2 : 0);
  }
}

/** Container blocks in open yard: rows facing each other across lanes. */
function yardBlock(terrain: Terrain, out: Container[], x0: number, z0: number, yaw: number, cols: number, lanes: number, seed: number): void {
  const rnd = mulberry32(seed), c = Math.cos(yaw), s = Math.sin(yaw);
  for (let lane = 0; lane < lanes; lane++) for (let row = 0; row < 3; row++) for (let i = 0; i < cols; i++) {
    const lx = lane * (3 * (BOX_W + 0.3) + 9) + row * (BOX_W + 0.3), lz = i * 12.6, x = x0 + lx * c + lz * s, z = z0 - lx * s + lz * c;
    const b: Box = { x, z, yaw, hx: BOX_W / 2, hz: 6.05 };
    if (clearance(terrain, b) < 3 || Math.abs(x - EXPRESS_X) < 14 || rnd() < 0.08 || clashes(out, b)) continue;
    out.push({ ...b, y: terrain.height(x, z), tiers: 1 + Math.floor(rnd() * 4.4), long: true, seed: Math.floor(rnd() * 1e6), front: row === 0 || row === 2, side: row === 0 ? 1 : -1, doors: i === cols - 1 });
  }
}

/** Straddle cranes over the open blocks: each spans the three rows of a lane and the lorry track beside them. */
export interface Straddle extends Box { y: number; high: number; seed: number }
export const BLOCKS = [[160, -150, 0, 9, 2, 41], [318, -150, 0, 8, 2, 42], [640, 40, Math.PI / 2, 9, 2, 43], [260, 60, Math.PI / 2, 6, 2, 44]] as const;
const STRADDLE_SPAN = 13;
export function planStraddles(terrain: Terrain): Straddle[] {
  const out: Straddle[] = [];
  for (const [x0, z0, yaw, cols, lanes, seed] of BLOCKS) for (let lane = 0; lane < lanes; lane++) {
    const lx = lane * (3 * (BOX_W + 0.3) + 9) + STRADDLE_SPAN / 2 - 2.6, lz = (1 + ((seed * 7 + lane * 3) % (cols - 2))) * 12.6 - 6.3, c = Math.cos(yaw), s = Math.sin(yaw);
    const b = { x: x0 + lx * c + lz * s, z: z0 - lx * s + lz * c, yaw, hx: STRADDLE_SPAN / 2 + 1.3, hz: 4.6 };
    if (clearance(terrain, b) < 3 || Math.abs(b.x - EXPRESS_X) < 9 + Math.hypot(b.hx, b.hz)) continue;
    out.push({ ...b, y: terrain.height(b.x, b.z), high: 17, seed: seed * 10 + lane });
  }
  return out;
}

/** `keep` are footprints that must stay free. */
export function planContainers(track: Track, terrain: Terrain, keep: readonly Box[] = []): Container[] {
  const out: Container[] = [];
  for (const [a, b] of zoneRuns(track, 'stacks')) for (const side of [-1, 1]) stackRow(track, terrain, out, a, b, side, 3, 2.2, 100 + side);
  for (const [a, b] of zoneRuns(track, 'yard')) stackRow(track, terrain, out, a, b, 1, 3, 2.2, 300);
  // Below the raised road the stacks stand a little further off, behind the retaining walls.
  for (const [a, b] of zoneRuns(track, 'flyover')) for (const side of [-1, 1]) stackRow(track, terrain, out, a + 40, b - 30, side, 2, 3.6, 500 + side);
  // Open stacking blocks fill the land between the laps.
  for (const [x, z, yaw, cols, lanes, seed] of BLOCKS) yardBlock(terrain, out, x, z, yaw, cols, lanes, seed);
  return keep.length ? out.filter((c) => keep.every((k) => overlap(c, k) <= 0.02)) : out;
}

// Bridges over the road ------------------------------------------------------------

/** Something that crosses the road on two legs. `left` and `right` are the legs' distances from the middle, bases are heights relative to the road there. */
export interface Span { s: number; kind: 'sign' | 'foot' | 'pipes'; left: number; right: number; baseL: number; baseR: number; cells?: readonly string[] }
const SPANS: readonly (readonly [number, Span['kind'], (readonly string[])?])[] = [[412, 'sign', ['signB', 'signC']], [618, 'pipes'], [770, 'sign', ['signA', 'signB']], [1012, 'sign', ['signC']], [1430, 'sign', ['signA', 'signB']], [1720, 'foot'], [1912, 'pipes'], [2062, 'sign', ['signA']], [2566, 'sign', ['signB', 'signC']]];
/** Room a leg takes beside the road, across and along it. */
const LEG: Record<Span['kind'], [number, number]> = { sign: [0.65, 0.65], pipes: [1.3, 1.1], foot: [1.75, 3.1] };
export function planSpans(track: Track, terrain: Terrain): { spans: Span[]; legs: Box[] } {
  const spans: Span[] = [], legs: Box[] = [];
  for (const [at, kind, cells] of SPANS) for (const shift of [0, 6, -6, 12, -12]) {
    const s = at + shift, p = track.pointAt(s, 0), yaw = yawAt(track, s), [hx, hz] = LEG[kind], inner = kind === 'foot' ? 0.4 : hx, left = wallAt(track, s, -1) + 0.95 + inner, right = wallAt(track, s, 1) + 0.95 + inner;
    const pair = [-1, 1].map((e): Box => { const o = e * ((e < 0 ? left : right) + hx - inner), q = track.pointAt(s, o); return { x: q.x, z: q.z, yaw, hx, hz }; });
    if (pair.some((b) => clearance(terrain, b) < CLEAR || Math.abs(b.x - EXPRESS_X) < 13)) continue;
    const base = (o: number): number => { const q = track.pointAt(s, o); return terrain.height(q.x, q.z) - p.y; };
    spans.push({ s, kind, left, right, baseL: base(-left), baseR: base(right), ...(cells ? { cells } : {}) }); legs.push(...pair); break;
  }
  return { spans, legs };
}

// Landmarks ----------------------------------------------------------------------

/** Tall things that give each stretch its own outline. Placed first; everything else makes room. */
export interface Landmark extends Box { y: number; kind: 'silos' | 'tanks' | 'crane' | 'tower' | 'board'; seed: number }
const MARK_SIZE: Record<Landmark['kind'], [number, number]> = { silos: [6, 21], tanks: [8.5, 25], crane: [7, 7.5], tower: [5, 5], board: [1.6, 7] };
const MARKS: readonly (readonly [number, number, Landmark['kind']])[] = [[318, 17, 'board'], [356, 48, 'crane'], [520, -36, 'tower'], [1196, 17, 'board'], [1300, 34, 'tower'], [1484, -17, 'board'], [1556, -37, 'tanks'], [1660, 40, 'crane'], [2060, -36, 'silos'], [2512, -30, 'silos'], [2584, -36, 'crane'], [2622, 17, 'board']];
export function planMarks(track: Track, terrain: Terrain, keep: readonly Box[] = []): Landmark[] {
  const out: Landmark[] = [];
  MARKS.forEach(([s, off, kind], seed) => {
    const [hx, hz] = MARK_SIZE[kind], p = track.pointAt(s, off), yaw = yawAt(track, s), side = Math.sign(off);
    // Boards turn their face to oncoming cars; the rest stands along the road.
    const b = settle(terrain, { x: p.x, z: p.z, yaw: kind === 'board' ? yaw + side * 1.05 : yaw, hx, hz }, Math.cos(yaw) * side, -Math.sin(yaw) * side, kind === 'board' ? 1.2 : 4);
    if (!b || Math.abs(b.x - EXPRESS_X) < 12 + Math.hypot(hx, hz) || [...keep, ...out].some((o) => overlap(b, o) > 0)) return;
    out.push({ ...b, y: terrain.height(b.x, b.z), kind, seed });
  });
  return out;
}

// Lamps and things along the road -------------------------------------------------

export interface Post { x: number; y: number; z: number; yaw: number; s: number; side: number; kind: 'sodium' | 'led' | 'neon' }

/** Lamp posts just behind the barrier, alternating sides, staggered by zone. */
export function planPosts(track: Track, terrain: Terrain): Post[] {
  const out: Post[] = [];
  for (let s = 6; s < track.length - 10; s += 30) {
    const zone = track.zone[track.index(s)]!, side = Math.floor(s / 30) % 2 ? 1 : -1, off = zone === 'stacks' || zone === 'yard' ? 1.0 : zone === 'market' ? 1.4 : 0.9;
    // The quay side keeps clear for the cranes, so posts stand on the land side there.
    const sd = zone === 'quay' ? 1 : side, p = track.pointAt(s, sd * (wallAt(track, s, sd) + off));
    if (terrain.ground(p.x, p.z).outside < 0.6) continue;
    out.push({ x: p.x, y: terrain.height(p.x, p.z), z: p.z, yaw: yawAt(track, s), s, side: sd, kind: zone === 'market' ? 'neon' : zone === 'stacks' || zone === 'flyover' ? 'led' : 'sodium' });
  }
  return out;
}

/** Everything that stands on the land, as footprints the tests can check. */
export function footprints(list: readonly (Box & { tiers?: number })[]): Box[] { return list.map(({ x, z, yaw, hx, hz }) => ({ x, z, yaw, hx, hz })); }

// Sheds, machines and masts ----------------------------------------------------

/** The elevated expressway runs north to south along this line; nothing else stands under it. */
export const EXPRESS_X = 300;

/** Circles already taken, so props never sink into each other. */
export class Taken {
  readonly list: { x: number; z: number; r: number }[] = [];
  add(b: Box, pad = 0): void { this.list.push({ x: b.x, z: b.z, r: Math.hypot(b.hx, b.hz) + pad }); }
  free(b: Box, pad = 0): boolean { const r = Math.hypot(b.hx, b.hz) + pad; return Math.abs(b.x - EXPRESS_X) > Math.max(b.hx, b.hz) + 12 && this.list.every((c) => Math.hypot(c.x - b.x, c.z - b.z) > c.r + r * 0.85); }
}

export interface Shed extends Box { y: number; tall: number; seed: number; /** Which local x side faces the road. */ front: number }
export type PropKind = 'forklift' | 'stacker' | 'truck' | 'pallets' | 'drums' | 'mast' | 'reefer' | 'spools' | 'pipes' | 'lightTower' | 'hut' | 'toilets' | 'tanks' | 'office';
export interface Prop extends Box { y: number; kind: PropKind; seed: number }
/** Half sizes with everything they carry: a reach stacker holds its box crosswise. */
const PROP_SIZE: Record<PropKind, [number, number]> = { forklift: [0.7, 1.6], stacker: [6.3, 6.9], truck: [1.4, 8.5], pallets: [0.7, 0.7], drums: [0.9, 0.9], mast: [1.2, 1.2], reefer: [1.3, 6.2], spools: [1.1, 2.4], pipes: [1.5, 4.1], lightTower: [1.2, 1.4], hut: [2.2, 3.0], toilets: [0.7, 2.0], tanks: [1.2, 1.3], office: [1.5, 3.3] };

export function planYard(track: Track, terrain: Terrain, boxes: readonly Container[], others: readonly Box[] = []): { sheds: Shed[]; props: Prop[]; rails: Box[] } {
  const taken = new Taken(), rnd = mulberry32(9091), sheds: Shed[] = [], props: Prop[] = [];
  for (const c of boxes) taken.add(c, 0.3);
  for (const o of others) taken.add(o, 3);
  const shedRow = (zone: ZoneName, side: number) => {
    for (const [a, b] of zoneRuns(track, zone)) for (let s = a + 30; s < b - 30; s += 74) {
      const yaw = yawAt(track, s), wall = wallAt(track, s, side), hz = 26 + rnd() * 8, hx = 11 + rnd() * 4, p = track.pointAt(s, side * (wall + 12 + hx));
      const box = settle(terrain, { x: p.x, z: p.z, yaw, hx, hz }, Math.cos(yaw) * side, -Math.sin(yaw) * side, 10, 10);
      if (!box || !taken.free(box, 2)) continue;
      taken.add(box, 2); sheds.push({ ...box, y: terrain.height(box.x, box.z), tall: 9 + rnd() * 5, seed: Math.floor(rnd() * 1e6), front: -side });
    }
  };
  // A rail siding through the land inside the first hairpin.
  const rails: Box[] = [];
  for (let z = -130; z < 170; z += 12) { const b = { x: 76, z, yaw: 0, hx: 2.2, hz: 6 }; if (clearance(terrain, b) > 2) { rails.push(b); taken.add(b, 1); } }
  shedRow('quay', 1); shedRow('yard', -1); shedRow('flyover', 1);
  const put = (kind: PropKind, x: number, z: number, yaw: number, need = 1.2) => {
    const [hx, hz] = PROP_SIZE[kind], b = { x, z, yaw, hx, hz };
    if (clearance(terrain, b) < need || !taken.free(b, 0.4)) return;
    taken.add(b, 0.4); props.push({ ...b, y: terrain.height(x, z), kind, seed: Math.floor(rnd() * 1e6) });
  };
  // Aprons in front of each shed: trucks backed up to the doors, forklifts, pallets and drums.
  for (const s of sheds) {
    const c = Math.cos(s.yaw), n = Math.sin(s.yaw), toRoad = s.front;
    for (let k = -2; k <= 2; k++) {
      const along = k * (s.hz / 2.6), front = s.hx + 2 + rnd() * 6, x = s.x + c * toRoad * front + n * along, z = s.z - n * toRoad * front + c * along, r = rnd();
      put(r < 0.3 ? 'truck' : r < 0.5 ? 'forklift' : r < 0.75 ? 'pallets' : 'drums', x, z, s.yaw + (r < 0.3 ? Math.PI / 2 : rnd() * 6.28));
    }
  }
  // Machines in the aisles of the stacks, and floodlight masts over the open yards.
  for (let i = 0; i < 260; i++) { const x = -10 + rnd() * 860, z = -280 + rnd() * 820, r = rnd(); put(r < 0.22 ? 'stacker' : r < 0.45 ? 'forklift' : r < 0.6 ? 'reefer' : r < 0.8 ? 'pallets' : 'drums', x, z, rnd() * 6.28, 2.5); }
  for (let x = 40; x < 860; x += 95) for (let z = -260; z < 540; z += 95) put('mast', x + rnd() * 30, z + rnd() * 30, 0, 3);
  // The strip the driver looks across: something every few metres on both sides, denser near the road than behind.
  const near: readonly (readonly [number, PropKind])[] = [[0.16, 'pallets'], [0.24, 'drums'], [0.36, 'truck'], [0.47, 'forklift'], [0.55, 'spools'], [0.62, 'pipes'], [0.67, 'toilets'], [0.73, 'tanks'], [0.79, 'office'], [0.84, 'reefer'], [0.93, 'lightTower'], [1, 'stacker']];
  for (let s = 4; s < track.length - 4; s += 5) for (const side of [-1, 1]) {
    const away = 4 + rnd() * rnd() * 60, r = rnd(), p = track.pointAt(s, side * (wallAt(track, s, side) + away)), kind = near.find(([k]) => r < k)![1];
    put(kind, p.x, p.z, yawAt(track, s) + (rnd() < 0.7 ? (rnd() < 0.5 ? 0 : Math.PI) : rnd() * 6.28), 1.4);
  }
  for (const [s, side] of [[34, 1], [432, 1], [948, -1], [1600, -1], [2100, 1]] as const) { const p = track.pointAt(s, side * (wallAt(track, s, side) + 4.6)); put('hut', p.x, p.z, yawAt(track, s) + (side > 0 ? Math.PI / 2 : -Math.PI / 2), 1); }
  return { sheds, props, rails };
}

/** Fence line along the north apron, inside the quay edge. */
export const QUAY_APRON: readonly (readonly [number, number, number][])[] = [[[-24, 0, -296.5], [880, 0, -296.5]]];
