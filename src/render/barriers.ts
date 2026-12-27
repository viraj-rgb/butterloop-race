import { BufferAttribute, BufferGeometry, Group, InstancedMesh, type Material, Matrix4, MeshStandardMaterial, RepeatWrapping } from 'three';
import type { Terrain } from '../core/terrain.ts';
import { fbm, smoothstep } from '../core/math.ts';
import { type Rail, railMaterials, type RailMaterials } from './barrier-materials.ts';
import type { MapId } from '../core/modes.ts';
import type { Barrier, Track, ZoneName } from '../core/track.ts';
import { INK, type KitMaterials, place, type ScanSet } from './kit.ts';
import { MeshBuilder } from './mesh-builder.ts';
import { BOARD_COUNT, boardTexture, fenceTexture } from './signs.ts';
import { splatAt } from './terrain-mesh.ts';

/** Cross-section point: metres outward from the barrier face, height, and a shade. */
type P = readonly [out: number, y: number, shade?: number];
interface Section { stuff: Rail; colour: string; /** Second colour of a block pattern along the wall. */ stripe?: string; points: readonly P[]; /** How far, in metres, old knocks have pushed it out. */ dents?: number }

/** The W of a guard rail, then its back. */
const ARMCO: readonly P[] = [[0.045, 0.425, 0.75], [0.008, 0.445, 0.95], [0, 0.488], [0.034, 0.535, 0.85], [0.066, 0.575, 0.62], [0.034, 0.615, 0.8], [0, 0.662], [0.008, 0.705], [0.045, 0.728], [0.05, 0.728, 0.6], [0.072, 0.6, 0.35], [0.05, 0.425, 0.3]];
const CONCRETE: Section = { stuff: 'wall', colour: '#c9c5bb', points: [[-0.02, -0.1, 0.5], [0, 0.08, 0.7], [0.16, 0.34], [0.22, 0.95], [0.42, 0.95], [0.48, 0.34, 0.7], [0.6, -0.1, 0.4]] };
/** Rock and berm are earth, built from the ground itself in earthWalls(). */
const SECTIONS: Record<Barrier, readonly Section[]> = {
  rock: [], berm: [], containers: [CONCRETE],
  tyres: [{ stuff: 'belt', colour: '#b3200d', stripe: '#d9d4c8', dents: 0.05, points: [[0.03, 0.17, 0.5], [-0.02, 0.2, 0.75], [-0.04, 0.34], [-0.04, 0.56], [-0.02, 0.69], [0.03, 0.72, 0.7]] }],
  armco: [{ stuff: 'beam', colour: INK.steel, points: ARMCO, dents: 0.07 }],
  concrete: [CONCRETE],
  stone: [{ stuff: 'stone', colour: INK.stone, points: [[0, -0.3, 0.45], [0.03, 0.2, 0.8], [0.08, 0.72]] }, { stuff: 'stone', colour: '#a5a198', points: [[0.02, 0.72, 0.8], [0.02, 0.86], [0.56, 0.86], [0.56, 0.72, 0.6]] }, { stuff: 'stone', colour: INK.stoneDark, points: [[0.5, 0.72], [0.54, -0.6, 0.5]] }],
  timber: [{ stuff: 'wood', colour: '#7a5236', points: [[0, 0.62, 0.7], [0.01, 0.76], [0.13, 0.78], [0.14, 0.62, 0.5], [0, 0.62, 0.4]] }, { stuff: 'wood', colour: '#6f4a31', points: [[0.01, 0.28, 0.6], [0.02, 0.42], [0.13, 0.43], [0.14, 0.28, 0.5], [0.01, 0.28, 0.4]] }],
  bridge: [
    { stuff: 'paint', colour: INK.vermilion, points: [[0, 0.98, 0.8], [0, 1.14], [0.18, 1.14], [0.18, 0.98, 0.5], [0, 0.98, 0.4]] }, { stuff: 'paint', colour: INK.vermilion, points: [[0.04, 0.62, 0.7], [0.04, 0.72], [0.14, 0.72], [0.14, 0.62, 0.5], [0.04, 0.62, 0.4]] },
    { stuff: 'paint', colour: INK.vermilion, points: [[0.04, 0.3, 0.7], [0.04, 0.4], [0.14, 0.4], [0.14, 0.3, 0.5], [0.04, 0.3, 0.4]] }, { stuff: 'concrete', colour: INK.concrete, points: [[-0.04, 0.0, 0.6], [-0.02, 0.18], [0.3, 0.18], [0.3, -0.5, 0.5]] },
  ],
  tunnel: [{ stuff: 'wall', colour: '#8f8c84', points: [[0, -0.05, 0.4], [0.02, 0.5, 0.8], [0.1, 0.62], [0.5, 0.62, 0.7]] }],
};

function extrude(track: Track, b: MeshBuilder, side: number, from: number, to: number, { stuff, points, colour, stripe, dents = 0 }: Section): void {
  if (stripe) { for (let i = from; i < to; i++) { b.colour(i % 2 ? stripe : colour); extrude(track, b, side, i, i + 1, { stuff, colour, points, dents }); } return; }
  const wall = side < 0 ? track.wallL : track.wallR;
  let prev: number[] = [];
  for (let i = from; i <= to; i++) {
    const k = ((i % track.count) + track.count) % track.count, tx = track.tx[k]!, tz = track.tz[k]!, row: number[] = [], along = i * 2; // samples lie two metres apart, give or take a millimetre: joints stay on the posts
    // Rails that were hit stay a little out of line and droop.
    const knock = dents ? dents * smoothstep(0.55, 0.85, fbm(k * 0.21 + side * 31, 2.7, 2)) : 0;
    let girth = 0;
    points.forEach((p, j) => {
      const d = side * (wall[k]! + p[0] + knock), base = track.surfaceHeight(k * track.step, side * wall[k]!) - knock * 0.35;
      const q = points[Math.min(points.length - 1, j + 1)]!, o = points[Math.max(0, j - 1)]!, ex = q[0] - o[0], ey = q[1] - o[1], l = Math.hypot(ex, ey) || 1;
      // Outward face normal of the section, turned into world space.
      const nOut = -ey / l, ny = ex / l, nd = side * nOut;
      if (j > 0) girth += Math.hypot(p[0] - points[j - 1]![0], p[1] - points[j - 1]![1]);
      row.push(b.vertex([track.px[k]! - tz * d, base + p[1], track.pz[k]! + tx * d], [-tz * nd, ny, tx * nd], along, girth, p[2] ?? 1));
    });
    if (prev.length) for (let j = 0; j < points.length - 1; j++) {
      const a = prev[j]!, c = prev[j + 1]!, e = row[j]!, f = row[j + 1]!;
      if (side > 0) { b.tri(a, c, e); b.tri(c, f, e); } else { b.tri(a, e, c); b.tri(c, e, f); }
    }
    prev = row;
  }
}

interface Posts { barrier: Barrier; every: number; build: (b: MeshBuilder) => Rail }
/** One worn tyre lying flat: tread, both shoulders, the hole in the middle. */
function tyre(b: MeshBuilder, x: number, y: number, z: number, r: number, h: number, seg: number): void {
  const ring: readonly (readonly [number, number, number])[] = [[0.88, 0.0, 0.5], [1.0, 0.18, 1], [1.0, 0.82, 1], [0.88, 1.0, 0.95], [0.58, 0.97, 0.7], [0.50, 0.55, 0.08]], rows: number[][] = [];
  ring.forEach(([k, t], j) => { const p = ring[Math.max(0, j - 1)]!, q = ring[Math.min(ring.length - 1, j + 1)]!, dr = (q[0] - p[0]) * r, dy = (q[1] - p[1]) * h, l = Math.hypot(dr, dy) || 1; rows.push(Array.from({ length: seg + 1 }, (_, i) => { const a = (i / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); return b.vertex([x + c * r * k, y + t * h, z + s * r * k], [(c * dy) / l, -dr / l, (s * dy) / l], (i / seg) * r * 6.28, [0, 0.06, 0.24, 0.30, 0.42, 0.55][j]!, ring[j]![2]); })); });
  for (let j = 0; j < ring.length - 1; j++) for (let i = 0; i < seg; i++) { const a = rows[j]![i]!, c = rows[j]![i + 1]!, d = rows[j + 1]![i]!, e = rows[j + 1]![i + 1]!; b.tri(a, d, c); b.tri(c, d, e); }
}
const TYRE_STACK = (b: MeshBuilder): Rail => {
  for (const [n, z] of [-0.67, 0, 0.67].entries()) for (let k = 0; k < 4; k++) {
    const odd = (n * 5 + k * 3) % 7, x = 0.44 + 0.02 * ((odd % 3) - 1), y = 0.01 + k * 0.225, zz = z + 0.015 * ((odd % 4) - 1.5); b.colour(odd === 2 ? '#8f8b81' : odd === 5 ? '#69150d' : '#1b1c1e', odd === 2 || odd === 5 ? 0.6 : 0.85 + 0.12 * (odd % 3));
    if (k === 1 || k === 2) b.cylinder(x, y, zz, 0.325, 0.325, 0.215, 7, false); else tyre(b, x, y, zz, 0.325 + 0.01 * (odd % 2), 0.215, 9); // the belt hides the middle ones
  }
  return 'rubber';
};
const POSTS: readonly Posts[] = [
  { barrier: 'tyres', every: 1, build: TYRE_STACK },
  { barrier: 'armco', every: 2, build: (b) => {
    // Rolled post, spacer block, and a reflector on top.
    b.colour('#7f868c').box(0.205, -0.5, 0, 0.13, 1.21, 0.012, 0.45, 1).box(0.145, -0.5, 0, 0.010, 1.21, 0.075, 0.45, 1).box(0.265, -0.5, 0, 0.010, 1.21, 0.075, 0.45, 1);
    b.colour('#8b9298').box(0.105, 0.44, 0, 0.075, 0.27, 0.11, 0.6, 0.9); b.colour('#2a2c2f').box(0.145, 0.71, 0, 0.03, 0.085, 0.085); b.colour('#ff9a2e', 1.5).box(0.127, 0.722, 0, 0.008, 0.062, 0.062); return 'paint';
  } },
  { barrier: 'timber', every: 3, build: (b) => { b.colour('#5d3d29').cylinder(0.2, -0.5, 0, 0.11, 0.1, 1.45, 8); return 'wood'; } },
  { barrier: 'bridge', every: 2, build: (b) => { b.colour(INK.vermilion).box(0.09, 0.1, 0, 0.17, 1.06, 0.17, 0.7, 1).colour(INK.gold).cylinder(0.09, 1.16, 0, 0.1, 0.12, 0.08, 8, false).sphere(0.09, 1.31, 0, 0.1, 8, 1.3); return 'paint'; } },
];

export function buildBarriers(track: Track, terrain: Terrain, kit: KitMaterials, concrete: ScanSet, ground: Material): Group {
  const mats: RailMaterials = railMaterials(kit, concrete, track.def.id, terrain.tunnel);
  const group = new Group(), CH = 75, m = new Matrix4();
  for (const side of [-1, 1] as const) {
    const types = side < 0 ? track.barrierL : track.barrierR;
    for (let start = 0; start < track.count; start += CH) {
      const end = Math.min(track.count, start + CH), builders = new Map<Rail, MeshBuilder>();
      let i = start;
      while (i < end) {
        const kind = types[i]!; let j = i;
        while (j < end && types[j] === kind) j++;
        for (const s of SECTIONS[kind]) { let b = builders.get(s.stuff); if (!b) { b = new MeshBuilder(); builders.set(s.stuff, b); } b.colour(s.colour); extrude(track, b, side, i, j, s); }
        i = j;
      }
      for (const [stuff, b] of builders) group.add(place(b.build(), mats[stuff]));
    }
    for (const p of POSTS) {
      const b = new MeshBuilder(), stuff = p.build(b), at: number[] = [];
      for (let i = 0; i < track.count; i += p.every) if (types[i] === p.barrier) at.push(i);
      // Split so that whole stretches can be culled.
      for (let o = 0; o < at.length; o += 64) {
        const part = at.slice(o, o + 64), mesh = new InstancedMesh(b.build(), mats[stuff], part.length);
        part.forEach((i, n) => { const s = i * track.step, wall = (side < 0 ? track.wallL : track.wallR)[i]!, q = track.pointAt(s, side * wall); m.makeRotationY(Math.atan2(-q.tx, -q.tz) + (side < 0 ? Math.PI : 0)); m.setPosition(q.x, q.y, q.z); mesh.setMatrixAt(n, m); });
        mesh.computeBoundingSphere(); mesh.castShadow = true; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
        group.add(mesh);
      }
    }
  }
  const dress = DRESS[track.def.id](track);
  if (dress.boards.length) group.add(boards(track, dress.boards));
  if (dress.fences.length) group.add(fence(track, dress.fences));
  for (const side of [-1, 1] as const) group.add(earthWalls(track, terrain, side, ground));
  return group;
}

/** Upright bands that follow the wall, facing the road, `off` metres outside the barrier line. */
export function strip(track: Track, side: number, ranges: readonly [number, number][], y0: number, y1: number, off: number, uv: (n: number, along: number, top: boolean) => [number, number]): BufferGeometry {
  const pos: number[] = [], nor: number[] = [], uvs: number[] = [], idx: number[] = [];
  ranges.forEach(([a, b], n) => {
    const steps = Math.max(1, Math.round((b - a) / 3)); let start = pos.length / 3;
    for (let i = 0; i <= steps; i++) {
      const s = a + ((b - a) * i) / steps, wall = track.sample(side < 0 ? track.wallL : track.wallR, s), p = track.pointAt(s, side * wall), nx = p.tz * side, nz = -p.tx * side;
      for (const top of [false, true]) { pos.push(p.x - nx * off, p.y + (top ? y1 : y0), p.z - nz * off); nor.push(nx, 0, nz); uvs.push(...uv(n, i / steps, top)); }
    }
    for (let i = 0; i < steps; i++) { const q = start + i * 2; if (side > 0) idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); else idx.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); }
    start = 0;
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(Float32Array.from(pos), 3)); g.setAttribute('normal', new BufferAttribute(Float32Array.from(nor), 3)); g.setAttribute('uv', new BufferAttribute(Float32Array.from(uvs), 2)); g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

interface Board { side: -1 | 1; from: number; to: number; y0: number; y1: number; off: number; len: number }
interface Fence { side: -1 | 1; from: number; to: number }
interface Dress { boards: readonly Board[]; fences: readonly Fence[] }

/** Lap ranges where `test` holds, joined across the start line. */
export function runs(track: Track, test: (i: number) => boolean): [number, number][] {
  const out: [number, number][] = []; let first = 0; while (first < track.count && test(first)) first++;
  if (first === track.count) return [[0, track.length]];
  for (let n = 0; n < track.count;) {
    const i = (first + n) % track.count; if (!test(i)) { n++; continue; }
    let m = 0; while (m < track.count && test((i + m) % track.count)) m++;
    out.push([i * track.step, (i + m - 1) * track.step]); n += m;
  }
  return out;
}
const inZones = (track: Track, ...names: ZoneName[]) => runs(track, (i) => names.includes(track.zone[i]!));
const LOW = { y0: 0.36, y1: 0.93, off: 0.13, len: 9 } as const, HIGH = { y0: 0.92, y1: 1.72, off: 0.5, len: 8 } as const;

/** Boards and catch fences of each place. */
export const DRESS: Readonly<Record<MapId, (t: Track) => Dress>> = {
  dragon: () => ({
    boards: [{ side: 1, from: -118, to: 300, ...LOW }, ...([[-1, 1370, 1470], [-1, 2905, 2990], [1, 3000, 3060], [-1, 610, 690]] as const).map(([side, from, to]) => ({ side, from, to, ...HIGH, y0: 0.86, y1: 1.6, off: 0.25 }))],
    fences: [{ side: 1, from: -118, to: 330 }],
  }),
  ring: (t) => ({
    boards: [...inZones(t, 'grandstand').flatMap(([from, to]) => ([-1, 1] as const).map((side) => ({ side, from, to, ...LOW }))), ...inZones(t, 'stadium').flatMap(([from, to]) => ([-1, 1] as const).map((side) => ({ side, from, to, ...HIGH }))), ...inZones(t, 'backstraight').map(([from, to]) => ({ side: 1 as const, from: from + 20, to: to - 20, ...HIGH, off: 0.3 }))],
    fences: inZones(t, 'grandstand', 'stadium').flatMap(([from, to]) => [{ side: -1 as const, from, to }, { side: 1 as const, from, to }]),
  }),
  docks: (t) => ({ boards: inZones(t, 'market').flatMap(([from, to]) => ([-1, 1] as const).map((side) => ({ side, from, to, ...HIGH }))), fences: [] }),
  mesa: () => ({ boards: [], fences: [] }),
  arena: (t) => ({ boards: ([-1, 1] as const).map((side) => ({ side, from: 0, to: t.length, ...LOW })), fences: [] }),
  strip: () => ({ boards: ([-1, 1] as const).map((side) => ({ side, from: -110, to: 470, ...LOW })), fences: ([-1, 1] as const).map((side) => ({ side, from: -110, to: 470 })) }),
};

/** Invented sponsors on walls and above the big corners. */
function boards(track: Track, list: readonly Board[]): Group {
  const group = new Group(), mat = new MeshStandardMaterial({ map: boardTexture(), roughness: 0.5 });
  for (const { side, from, to, y0, y1, off, len } of list) for (let a = from; a < to; a += 120) {
    const ranges: [number, number][] = []; for (let s = a; s + len <= Math.min(to, a + 120); s += len + 0.25) ranges.push([s, s + len]);
    if (!ranges.length) continue;
    const at = Math.round((a + 400) / 10) + (side < 0 ? 3 : 0);
    group.add(place(strip(track, side, ranges, y0, y1, off, (n, f, top) => { const row = (n + at) % BOARD_COUNT; return [side > 0 ? 1 - f : f, 1 - (row + (top ? 0.02 : 0.98)) / BOARD_COUNT]; }), mat));
  }
  return group;
}

function fence(track: Track, list: readonly Fence[]): Group {
  const group = new Group(), tex = fenceTexture(); tex.wrapS = tex.wrapT = RepeatWrapping;
  const mat = new MeshStandardMaterial({ map: tex, alphaTest: 0.35, side: 2, metalness: 0.6, roughness: 0.5, alphaToCoverage: true }), steel = new MeshStandardMaterial({ vertexColors: true, metalness: 0.8, roughness: 0.4 });
  for (const { side, from, to } of list) for (let a = from; a < to; a += 120) {
    const b = Math.min(to, a + 120), ranges: [number, number][] = [], posts = new MeshBuilder().colour('#7d838a');
    for (let s = a; s < b; s += 30) ranges.push([s, Math.min(b, s + 30)]);
    const mesh = place(strip(track, side, ranges, 0.95, 3.3, 0.62, (_n, f, top) => [f * 60, top ? 4.7 : 0]), mat, false); mesh.receiveShadow = false;
    for (let s = a; s <= b; s += 6) { const w = track.sample(side < 0 ? track.wallL : track.wallR, s), p = track.pointAt(s, side * (w + 0.66)), q = track.pointAt(s, side * (w + 0.36)); posts.bar([p.x, p.y - 0.3, p.z], [p.x, p.y + 3.0, p.z], 0.045).bar([p.x, p.y + 3.0, p.z], [q.x, p.y + 3.5, q.z], 0.04); }
    group.add(mesh, place(posts.build(), steel));
  }
  return group;
}

/** Outline of an earth wall: metres outward, height, and how far noise may push it. */
type Earth = readonly (readonly [out: number, y: number, rough: number])[];
const ALL_EARTH: Partial<Record<Barrier, Earth>> = {
  berm: [[-0.25, -0.35, 0], [0.12, 0.2, 0.1], [0.55, 0.62, 0.25], [1.15, 0.92, 0.4], [1.9, 0.86, 0.5], [2.9, 0.4, 0.5], [4.2, -0.6, 0]],
  rock: [[-0.2, -0.5, 0], [0.0, 0.35, 0.15], [0.18, 1.0, 0.45], [0.10, 1.75, 0.6], [0.40, 2.5, 0.8], [0.32, 3.3, 1.0], [0.85, 4.2, 1.2], [1.0, 5.1, 1.4], [2.1, 6.0, 1.6], [3.8, 6.0, 1.4], [6.4, 3.2, 0]],
};
/** Banks a grader pushed up in the desert: longer at the back, slumped here, piled up there. */
const DESERT_BANK: Earth = [[-0.25, -0.35, 0], [0.12, 0.16, 0.1], [0.62, 0.58, 0.35], [1.45, 0.98, 0.7], [2.5, 0.92, 0.9], [3.7, 0.45, 0.8], [5.4, -0.7, 0]];
const bankTall = (s: number, side: number): number => 0.55 + 0.95 * smoothstep(0.32, 0.68, fbm(s / 17 + side * 9, 5, 3));
/** These places carve the walls of their canyons themselves. */
const OWN_ROCK: ReadonlySet<MapId> = new Set<MapId>(['mesa']);
const EARTH_CHUNK = 40;
const rockScale = (s: number, side: number): number => 0.62 + 0.8 * fbm(s / 21 + side * 9, 5, 2);
/** Height of a canyon wall's flat top above the road edge. */
export const rockTop = (s: number, side: number): number => 6 * rockScale(s, side);

/** A point on the pushed-up bank, for things that lie or grow on the desert's banks: metres outside the barrier line and height above the road's edge. `row` 2 is its inner face, 3 its crest, 4 its back. */
export function bermPoint(s: number, side: number, row: 2 | 3 | 4): { out: number; y: number } {
  const q = DESERT_BANK[row]!, n = fbm(s / 5.2 + side * 40, q[1] / 2.2 + 3, 3) - 0.32, tall = bankTall(s, side);
  return { out: q[0] + Math.max(0, n) * q[2] * 2.1, y: q[1] * tall + (n - 0.18) * q[2] * 0.6 };
}

/** Canyon walls and pushed-up banks, shaded as the ground they are made of. */
function earthWalls(track: Track, terrain: Terrain, side: -1 | 1, ground: Material): Group {
  const group = new Group(), types = side < 0 ? track.barrierL : track.barrierR, wall = side < 0 ? track.wallL : track.wallR, EARTH = OWN_ROCK.has(track.def.id) ? { berm: DESERT_BANK } as typeof ALL_EARTH : ALL_EARTH;
  for (let start = 0; start < track.count; start += EARTH_CHUNK) {
    const pos: number[] = [], splat: number[] = [], all: number[] = [], shown: number[] = [], end = Math.min(track.count, start + EARTH_CHUNK), W = ALL_EARTH.rock!.length;
    // One spare row at each end, used for normals only, hides the joins between chunks.
    for (let i = start - 1; i <= end + 1; i++) {
      const k = ((i % track.count) + track.count) % track.count, kind = types[k]!, next = types[(k + 1) % track.count]!, prev = types[(k + track.count - 1) % track.count]!, shape = EARTH[kind] ?? EARTH[next] ?? EARTH[prev], s = k * track.step;
      for (let j = 0; j < W; j++) {
        if (!shape) { pos.push(0, -50, 0); splat.push(0, 0, 0, 0); continue; }
        const q = shape[Math.min(j, shape.length - 1)]!, edge = kind !== next || kind !== prev, n = fbm(s / 5.2 + side * 40, q[1] / 2.2 + 3, 3) - 0.32, big = fbm(s / 21 + side * 9, 5, 2);
        const out = q[0] + Math.max(0, n) * q[2] * 2.1, tall = OWN_ROCK.has(track.def.id) ? bankTall(s, side) : kind === 'rock' ? rockScale(s, side) : 0.72 + 0.6 * big, d = side * (wall[k]! + out), p = track.pointAt(s, d), base = track.surfaceHeight(s, side * wall[k]!);
        const y = q[1] > 0 ? q[1] * tall * (edge ? 0.55 : 1) + (n - 0.18) * q[2] * 0.6 : q[1];
        pos.push(p.x, base + y, p.z); splat.push(...splatAt(terrain, p.x, p.z, base + y, s, out));
      }
      if (i > start - 1) for (let j = 0; j < W - 1; j++) {
        const kPrev = (((i - 1) % track.count) + track.count) % track.count; if (!EARTH[types[kPrev]!]) continue;
        const r = i - start, a = r * W + j, b = a + 1, c = a + W, e = c + 1, tris = side > 0 ? [a, b, c, b, e, c] : [a, c, b, b, c, e];
        all.push(...tris); if (i > start && i <= end) shown.push(...tris);
      }
    }
    if (!shown.length) continue;
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(Float32Array.from(pos), 3)); g.setAttribute('splat', new BufferAttribute(Float32Array.from(splat), 4));
    g.setIndex(all); g.computeVertexNormals(); g.setIndex(shown); g.computeBoundingSphere();
    group.add(place(g, ground));
  }
  return group;
}
