import { clamp01, fbm, mulberry32, smoothstep } from '../../core/math.ts';
import type { Terrain } from '../../core/terrain.ts';
import type { Track, ZoneName } from '../../core/track.ts';
import { bermPoint } from '../barriers.ts';
import { type Box, CLEAR, corner, settle, wallAt, zoneRuns } from './docks-plan.ts';

/** Where Red Mesa's plants, rocks and landmarks stand. Numbers only, so the tests can check them. */

export const STRIDE = 8;
export type Species = 'quiver1' | 'quiver2' | 'boulder2' | 'boulder5' | 'bush1' | 'bush2' | 'saguaroA' | 'saguaroB' | 'saguaroC' | 'ocotillo' | 'pear' | 'yucca' | 'snag' | 'tuft';
/** Rough footprint radius at scale 1, for keeping clear of the road. */
export const RADIUS: Record<Species, number> = { quiver1: 1.2, quiver2: 0.9, boulder2: 1.3, boulder5: 1.0, bush1: 0.4, bush2: 0.4, saguaroA: 0.5, saguaroB: 1.3, saguaroC: 1.5, ocotillo: 1.3, pear: 0.9, yucca: 1.5, snag: 1.6, tuft: 0.4 };
/** Earth walls reach this far outside the barrier line, so plants start beyond them. */
const BERM = 4.6, ROCK = 7;

/** Spacing grid so plants never grow through each other. */
export class Spacing {
  private readonly cells = new Map<number, { x: number; z: number; r: number }[]>();
  private key(i: number, j: number): number { return i * 4096 + j; }
  free(x: number, z: number, r: number): boolean {
    const i0 = Math.floor((x - r - 4) / 8), i1 = Math.floor((x + r + 4) / 8), j0 = Math.floor((z - r - 4) / 8), j1 = Math.floor((z + r + 4) / 8);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (const c of this.cells.get(this.key(i, j)) ?? []) if (Math.hypot(c.x - x, c.z - z) < c.r + r) return false;
    return true;
  }
  /** Wide things are entered in every cell they reach into. */
  add(x: number, z: number, r: number): void {
    const o = { x, z, r }; for (let i = Math.floor((x - r) / 8); i <= Math.floor((x + r) / 8); i++) for (let j = Math.floor((z - r) / 8); j <= Math.floor((z + r) / 8); j++) { const k = this.key(i, j), l = this.cells.get(k); if (l) l.push(o); else this.cells.set(k, [o]); }
  }
}

/** How far outside the barrier a point must be: past the berm, or past the canyon rock. */
export function margin(track: Track, s: number): number { const z = track.zone[track.index(s)]!; return z === 'canyon' || z === 'arch' ? ROCK : BERM; }

export interface Planting { lists: Record<Species, Float32Array>; spacing: Spacing; /** Dry grass and stones on the banks themselves, just behind the barrier line. */ bank: { tuft: Float32Array; stone: Float32Array } }

/** Everything that grows or lies about, by species: x, y, z, yaw, scale, tint. */
export function planPlants(terrain: Terrain, keep: readonly Box[], density = 1): Planting {
  const track = terrain.track, b = terrain.bounds, rnd = mulberry32(7171), spacing = new Spacing(), out = {} as Record<Species, number[]>;
  for (const k of Object.keys(RADIUS) as Species[]) out[k] = [];
  for (const k of keep) spacing.add(k.x, k.z, Math.hypot(k.hx, k.hz) + 2);
  const tryPut = (sp: Species, x: number, z: number, scale: number, steep = 0.82): boolean => {
    const r = RADIUS[sp] * scale;
    if (sp !== 'tuft' && !spacing.free(x, z, r * 0.8)) return false;
    const g = terrain.ground(x, z);
    if (g.outside < r + margin(track, g.s) + CLEAR) return false;
    const n = terrain.normal(x, z, 1.4); if (n[1] < steep) return false;
    if (sp === 'tuft' && !spacing.free(x, z, r)) return false;
    const v = (0.85 + rnd() * 0.3) * (sp.startsWith('bush') ? 1.3 : 1), dry = clamp01(fbm(x / 80, z / 80, 2) * 1.4 - 0.2);
    out[sp].push(x, g.height - (sp.startsWith('boulder') ? r * 0.18 : 0.06), z, rnd() * Math.PI * 2, scale, v * (1 + dry * 0.12), v * (1 - dry * 0.05), v * (1 - dry * 0.18));
    if (sp !== 'tuft') spacing.add(x, z, r * 0.8);
    return true;
  };
  const W = b.x1 - b.x0, H = b.z1 - b.z0, area = (W * H) / 10000, count = (perHa: number) => Math.round(perHa * area * density);
  const at = () => [b.x0 + rnd() * W, b.z0 + rnd() * H] as const;
  // Scrub likes the hollows and the wash; every kind of tall plant keeps to its own patches, with bare ground between.
  const patch = (x: number, z: number) => smoothstep(0.38, 0.62, fbm(x / 140 + 3, z / 140, 3)), near = (x: number, z: number, r: number): [number, number] => { const a = rnd() * Math.PI * 2, d = r * Math.sqrt(rnd()); return [x + Math.cos(a) * d, z + Math.sin(a) * d]; };
  const giant = (): Species => { const r = rnd(); return r < 0.4 ? 'saguaroA' : r < 0.78 ? 'saguaroB' : 'saguaroC'; };
  const scrub = (x: number, z: number, r: number, n: number): void => { for (let i = 0; i < n; i++) { const [px, pz] = near(x, z, r), k = rnd(); if (k < 0.36) tryPut(rnd() < 0.5 ? 'bush1' : 'bush2', px, pz, 1.6 + rnd() * 2.4); else if (k < 0.9) tryPut('tuft', px, pz, 0.7 + rnd() * 0.9, 0.75); else tryPut('pear', px, pz, 0.7 + rnd() * 0.7); } };
  /** A stand of plants that belong together, thick in the middle. */
  const stand = (x: number, z: number, kind: number): void => {
    if (kind < 0.36) { const n = 2 + Math.floor(rnd() * 5); for (let i = 0; i < n; i++) { const [px, pz] = near(x, z, 11); tryPut(giant(), px, pz, 0.62 + rnd() * 0.62); } for (let i = 0; i < 3; i++) tryPut('pear', ...near(x, z, 9), 0.8 + rnd() * 0.8); scrub(x, z, 13, 14); }
    else if (kind < 0.58) { const n = 3 + Math.floor(rnd() * 5); for (let i = 0; i < n; i++) tryPut('ocotillo', ...near(x, z, 10), 0.75 + rnd() * 0.6); scrub(x, z, 12, 12); }
    else if (kind < 0.76) { const n = 2 + Math.floor(rnd() * 4); for (let i = 0; i < n; i++) tryPut('yucca', ...near(x, z, 13), 0.8 + rnd() * 0.8); scrub(x, z, 15, 14); }
    else if (kind < 0.86) { tryPut('snag', x, z, 0.9 + rnd() * 0.7); scrub(x, z, 9, 12); }
    else { for (let i = 0; i < 2; i++) tryPut(rnd() < 0.6 ? 'quiver1' : 'quiver2', ...near(x, z, 14), 1.4 + rnd() * 1.2); scrub(x, z, 14, 16); }
    const stones = Math.floor(rnd() * 4); for (let i = 0; i < stones; i++) tryPut(rnd() < 0.5 ? 'boulder2' : 'boulder5', ...near(x, z, 12), 0.5 + rnd() * 1.5, 0.55);
  };
  /** Which plant rules here: changes slowly over the land. */
  const kindAt = (x: number, z: number): number => clamp01((fbm(x / 210 + 11, z / 210, 2) - 0.25) * 2 + (rnd() - 0.5) * 0.3);
  for (let i = 0; i < count(3.4); i++) { const [x, z] = at(); if (rnd() < 0.35 + patch(x, z)) stand(x, z, kindAt(x, z)); }
  for (let i = 0; i < count(96); i++) { const [x, z] = at(); if (rnd() < 0.10 + patch(x, z)) scrub(x, z, 4, 2); }
  for (let i = 0; i < count(9); i++) { const [x, z] = at(); tryPut(rnd() < 0.5 ? 'boulder2' : 'boulder5', x, z, 0.7 + rnd() * rnd() * 3.2, 0.55); }
  // Beside the road, where a driver sees them: stands with gaps, never an even row.
  for (let s = 0; s < track.length; s += 13) for (const side of [-1, 1]) {
    const f = fbm(s / 70 + side * 21, 6.5, 2); if (f < 0.44 && rnd() < 0.7) continue;
    const o = wallAt(track, s, side) + margin(track, s) + 3 + rnd() * rnd() * 26, p = track.pointAt(s + rnd() * 10, side * o); stand(p.x, p.z, kindAt(p.x, p.z));
  }
  for (let s = 0; s < track.length; s += 1.6) for (const side of [-1, 1]) {
    const lush = smoothstep(0.36, 0.62, fbm(s / 26 + side * 9, 2.2, 3)), o = wallAt(track, s, side) + margin(track, s) + 0.6 + rnd() * rnd() * 14, p = track.pointAt(s + rnd() * 2, side * o); if (rnd() > 0.12 + lush) continue;
    const r = rnd(); if (r < 0.34) tryPut(rnd() < 0.5 ? 'bush1' : 'bush2', p.x, p.z, 1.6 + rnd() * 2.2); else if (r < 0.84) { for (let k = 0; k < 4; k++) tryPut('tuft', p.x + rnd() * 3, p.z + rnd() * 3, 0.8 + rnd() * 0.8, 0.7); } else tryPut(rnd() < 0.5 ? 'boulder2' : 'boulder5', p.x, p.z, 0.4 + rnd() * 1.2, 0.5);
  }
  // Grass and stones have taken root on the banks. They stay behind the crest, out of reach of any car.
  const bank = { tuft: [] as number[], stone: [] as number[] };
  for (let s = 0; s < track.length; s += 0.55) for (const side of [-1, 1]) {
    const i = track.index(s); if ((side < 0 ? track.barrierL : track.barrierR)[i] !== 'berm') continue;
    const wild = smoothstep(0.42, 0.62, fbm(s / 15 + side * 30, 8.8, 3)), r = rnd(); if (r > (0.05 + 0.75 * wild) * density) continue;
    const row = rnd() < 0.6 ? 4 : 3, b0 = bermPoint(s, side, row), wall = wallAt(track, s, side), p = track.pointAt(s, side * (wall + b0.out)), y = track.surfaceHeight(s, side * wall) + b0.y - 0.05, stone = rnd() < 0.16, v = 0.8 + rnd() * 0.35; if (b0.out < 1.1) continue;
    (stone ? bank.stone : bank.tuft).push(p.x, y, p.z, rnd() * 6.28, stone ? 0.12 + rnd() * 0.2 : 0.7 + rnd() * 0.7, v, v * 0.96, v * 0.88);
  }
  // Rock fall below the canyon cliffs.
  for (const [a, c] of zoneRuns(track, 'canyon')) for (let s = a; s < c; s += 3) for (const side of [-1, 1]) {
    const p = track.pointAt(s, side * (wallAt(track, s, side) + ROCK + 0.5 + rnd() * 10)); tryPut(rnd() < 0.5 ? 'boulder2' : 'boulder5', p.x, p.z, 0.4 + rnd() * 1.6, 0.4);
  }
  const lists = {} as Record<Species, Float32Array>;
  const sight = boardSight(track);
  for (const k of Object.keys(out) as Species[]) lists[k] = Float32Array.from(LOW.has(k) ? out[k] : out[k].filter((_, i) => { const o = i - (i % 8); return !sight(out[k][o]!, out[k][o + 2]!, RADIUS[k] * out[k][o + 4]!); }));
  return { lists, spacing, bank: { tuft: Float32Array.from(bank.tuft), stone: Float32Array.from(bank.stone) } };
}

/** Plants too low to hide an arrow board. */
const LOW: ReadonlySet<Species> = new Set<Species>(['tuft', 'bush1', 'bush2', 'boulder2', 'boulder5']);
/** Tells whether a plant of radius r stands between an arrow board and a driver 90 to 40 m before it. */
function boardSight(track: Track): (x: number, z: number, r: number) => boolean {
  const lines = signedBends(track).flatMap((c) => [-12, 0, 12].flatMap((k) => [90, 40].map((far) => { const s = c.s + k, a = track.pointAt(s - far, 0), b = track.pointAt(s, c.side * (wallAt(track, s, c.side) + margin(track, s) + 0.6)); return { ax: a.x, az: a.z, dx: b.x - a.x, dz: b.z - a.z }; })));
  return (x, z, r) => lines.some((l) => { const t = clamp01(((x - l.ax) * l.dx + (z - l.az) * l.dz) / (l.dx * l.dx + l.dz * l.dz)); return Math.hypot(x - l.ax - l.dx * t, z - l.az - l.dz * t) < r + 3.4; });
}

// Landmarks ------------------------------------------------------------------

export interface Spot extends Box { y: number }

/** A footprint beside the road at lap distance s, pushed outward until clear. */
export function besideRoad(terrain: Terrain, s: number, side: number, out: number, hx: number, hz: number, turn = 0): Spot | null {
  const track = terrain.track, p = track.pointAt(s, side * (wallAt(track, s, side) + out + hx)), yaw = Math.atan2(-p.tx, -p.tz) + turn;
  const b = settle(terrain, { x: p.x, z: p.z, yaw, hx, hz }, -p.tz * side, p.tx * side, margin(track, s) + 1, 30);
  return b ? { ...b, y: terrain.height(b.x, b.z) } : null;
}

export interface Landmarks { service: Spot | null; windmill: Spot | null; tower: Spot | null; headframe: Spot | null; station: Spot | null; bus: Spot | null; bridge: Spot | null; all: Spot[] }

export function planLandmarks(terrain: Terrain): Landmarks {
  const run = (z: ZoneName) => zoneRuns(terrain.track, z)[0] ?? [0, 0];
  const [wa, wb] = run('wash'), [ca] = run('canyon'), [da] = run('dunes');
  const service = besideRoad(terrain, 150, 1, 14, 22, 30), windmill = besideRoad(terrain, 470, -1, 16, 3, 3), tower = besideRoad(terrain, 2810, 1, 12, 4, 4);
  const headframe = besideRoad(terrain, ca - 60, 1, 18, 6, 6), station = besideRoad(terrain, da + 126, -1, 14, 12, 14), bus = besideRoad(terrain, da + 248, 1, 10, 2, 6.5, 0.6);
  const bridge = besideRoad(terrain, (wa + wb) / 2 + 40, -1, 26, 3, 16, Math.PI / 2);
  const all = [service, windmill, tower, headframe, station, bus, bridge].filter((x): x is Spot => x !== null);
  return { service, windmill, tower, headframe, station, bus, bridge, all };
}

/** How the ground tips under a footprint: height at its middle and the pitch that lays local z along the slope. */
export function lie(terrain: Terrain, b: Box): { y: number; pitch: number } {
  const [bx, bz] = corner(b, 0, b.hz), [fx, fz] = corner(b, 0, -b.hz), back = terrain.height(bx, bz), front = terrain.height(fx, fz);
  return { y: (back + front) / 2, pitch: -Math.atan2(back - front, 2 * b.hz) };
}

/** Points along the outside of every real corner, for arrow boards. */
export function corners(track: Track, tight = 1 / 105): { s: number; side: number }[] {
  const out: { s: number; side: number }[] = [], n = track.count;
  for (let i = 0; i < n;) {
    if (Math.abs(track.curvature[i]!) < tight) { i++; continue; }
    let j = i, best = i; while (j < n && Math.abs(track.curvature[j]!) > tight * 0.84) { if (Math.abs(track.curvature[j]!) > Math.abs(track.curvature[best]!)) best = j; j++; }
    if (j - i > 6) out.push({ s: best * track.step, side: track.curvature[best]! > 0 ? -1 : 1 });
    i = j + 1;
  }
  return out;
}

/** Every bend that gets arrow boards: the tight ones, and long fast ones that hide what comes next. */
export function signedBends(track: Track): { s: number; side: number }[] {
  const tight = corners(track); return [...tight, ...corners(track, 1 / 135).filter((c) => tight.every((t) => Math.abs(t.s - c.s) > 70))];
}

// The arch ----------------------------------------------------------------

export const ARCH = { s: 1772, foot: 26, rise: 19.5, thick: 9.5, wide: 15 } as const;
/** Noise may move the arch surface by at most this much. */
export const ARCH_ROUGH = 0.8;

/** Centre line of the arch in road coordinates (d across, height above the road), u from one foot to the other. */
export function archLine(u: number): { d: number; h: number } {
  const t = u * 2 - 1, d = t * ARCH.foot;
  return { d, h: ARCH.rise * Math.sqrt(Math.max(0, 1 - t * t * t * t)) - 4 * Math.max(0, Math.abs(t) - 0.92) * 10 };
}

/** World positions of the arch's surface: N + 1 rings of M points, and how much pebble shows at the feet. */
export function archVertices(track: Track): { pos: number[]; splat: number[]; N: number; M: number } {
  const N = 72, M = 28, p0 = track.pointAt(ARCH.s), road = p0.y, tx = p0.tx, tz = p0.tz, rx = -tz, rz = tx, pos: number[] = [], splat: number[] = [];
  const sq = (v: number) => Math.sign(v) * Math.abs(v) ** 0.55;
  for (let i = 0; i <= N; i++) {
    const u = i / N, t = u * 2 - 1, c = archLine(u), e = 1 / N, a = archLine(Math.max(0, u - e)), b = archLine(Math.min(1, u + e));
    // Normal of the centre line in the across-and-up plane, pointing out of the curve.
    let nd = -(b.h - a.h), nh = b.d - a.d; const l = Math.hypot(nd, nh) || 1; nd /= l; nh /= l; if (nh < 0) { nd = -nd; nh = -nh; }
    const flare = 1 + 0.85 * smoothstep(0.7, 1, Math.abs(t)) ** 1.5, sag = 1 - 0.18 * (1 - Math.abs(t));
    for (let j = 0; j < M; j++) {
      const ang = (j / M) * Math.PI * 2, ca = Math.cos(ang), sa = Math.sin(ang);
      // A squarish, weathered section: wide along the road, thinner through the span.
      const rough = (fbm(u * 9 + 3, (j / M) * 5, 3) - 0.5) * 1.6 + (fbm(u * 30, (j / M) * 14 + 5, 2) - 0.5) * 0.5;
      const along = sq(ca) * (ARCH.wide / 2) * flare * (1 + 0.06 * Math.sin(u * 17)) + rough * 0.6;
      // The upper side is broken into ledges and knuckles; the underside stays within ARCH_ROUGH so the clearance holds.
      const top = Math.max(0, sa), crest = top * top * ((fbm(u * 14 + 9, ca * 2, 3) - 0.35) * 3.2 + Math.abs(Math.sin(u * 23 + ca * 3)) * 0.8);
      const across = sq(sa) * (ARCH.thick / 2) * flare * sag + Math.max(-ARCH_ROUGH, Math.min(ARCH_ROUGH, rough * 0.7)) + crest;
      const d = c.d + nd * across, h = c.h + nh * across;
      pos.push(p0.x + rx * d + tx * along, road + h, p0.z + rz * d + tz * along);
      splat.push(0, 0.15 * smoothstep(0.85, 1, Math.abs(t)), 0, 0);
    }
  }
  return { pos, splat, N, M };
}
