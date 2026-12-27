import { BufferAttribute, BufferGeometry, Group, type Material, Mesh } from 'three';
import { BUTTES, type Butte, butteOutline, butteSkirt } from '../../core/lands.ts';
import { fbm, lerp, mulberry32, smoothstep } from '../../core/math.ts';
import type { Terrain } from '../../core/terrain.ts';

/**
 * Table mountains, towers and standing stones. The land itself only carries their long skirts of rubble; the sheer
 * rock above is sculpted here: blocks parted by vertical cracks, ledges where softer beds have worn back, broken rims.
 * Everything is drawn with the material of the land, so sand, haze and weather match.
 */

/** What the third splat number tells the land's shader: carved rock, or rock that water has polished. */
export const CARVED = 0.5, POLISHED = 1;

type P3 = readonly [number, number, number];
const TAU = Math.PI * 2;
/** Repeatable random number for a whole number. */
const rand = (n: number): number => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };

/** Collects rock surfaces that share one mesh. */
export class Rocks {
  private readonly pos: number[] = []; private readonly splat: number[] = []; private readonly idx: number[] = [];
  get empty(): boolean { return this.idx.length === 0; }

  /** A sheet of rock: rows from bottom to top, columns running to the right as seen from outside. */
  sheet(rows: number, cols: number, closed: boolean, at: (row: number, col: number) => P3, kind: (row: number, col: number) => number = () => CARVED): void {
    const base = this.pos.length / 3;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const p = at(r, c); this.pos.push(p[0], p[1], p[2]); this.splat.push(0, 0, kind(r, c), 0); }
    for (let r = 0; r < rows - 1; r++) for (let c = 0; c < (closed ? cols : cols - 1); c++) {
      const a = base + r * cols + c, b = base + r * cols + ((c + 1) % cols), d = a + cols, e = b + cols;
      this.idx.push(a, b, d, b, e, d);
    }
  }

  /** A fallen block: a box with knocked-off edges, tilted, half sunk where it came to rest. */
  block(x: number, y: number, z: number, size: number, seed: number): void {
    const w = size * (0.7 + 0.6 * rand(seed)), h = size * (0.45 + 0.45 * rand(seed + 1)), d = size * (0.6 + 0.5 * rand(seed + 2));
    const yaw = rand(seed + 3) * TAU, tilt = (rand(seed + 4) - 0.5) * 0.9, c = Math.cos(yaw), s = Math.sin(yaw), ct = Math.cos(tilt), st = Math.sin(tilt), n = size < 1.7 ? 1 : 3;
    // Six faces of a grid each; corners pulled in, faces a little hollow or proud.
    const faces: readonly [P3, P3, P3][] = [[[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]], [[0, 1, 0], [1, 0, 0], [0, 0, -1]]];
    faces.forEach(([o, u, v]) => {
      const b0 = this.pos.length / 3;
      for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
        const a = (i / n) * 2 - 1, e = (j / n) * 2 - 1; let px = o[0] + u[0] * a + v[0] * e, py = o[1] + u[1] * a + v[1] * e, pz = o[2] + u[2] * a + v[2] * e;
        const edge = Math.max(0, Math.abs(px) + Math.abs(py) + Math.abs(pz) - 1.9), rough = 1 - edge * 0.13 + (fbm(px * 1.4 + seed, py * 1.4 + pz * 2.1 + seed * 0.7, 2) - 0.5) * 0.34;
        px *= rough * w * 0.5; py *= rough * h * 0.5; pz *= rough * d * 0.5;
        const ty = py * ct - px * st, tx = px * ct + py * st;
        this.pos.push(x + tx * c + pz * s, y + ty + h * 0.26, z - tx * s + pz * c); this.splat.push(0, 0, CARVED, 0);
      }
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const p = b0 + j * (n + 1) + i; this.idx.push(p, p + 1, p + n + 1, p + 1, p + n + 2, p + n + 1); }
    });
  }

  mesh(material: Material): Mesh {
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(Float32Array.from(this.pos), 3)); g.setAttribute('splat', new BufferAttribute(Float32Array.from(this.splat), 4)); g.setIndex(this.pos.length > 196605 ? new BufferAttribute(Uint32Array.from(this.idx), 1) : new BufferAttribute(Uint16Array.from(this.idx), 1));
    g.computeVertexNormals(); g.computeBoundingSphere();
    const m = new Mesh(g, material); m.castShadow = true; m.receiveShadow = true; m.matrixAutoUpdate = false; return m;
  }
}

/** Blocks along a wall: flat faces of uneven length and depth, parted by sudden steps. -1..1, repeats after `n` blocks. */
function facets(u: number, n: number, seed: number): number {
  const k = Math.floor(u), at = (i: number): number => i + (rand((((i % n) + n) % n) * 3.7 + seed) - 0.5) * 0.7;
  let i = k; if (u < at(k)) i = k - 1; else if (u >= at(k + 1)) i = k + 1;
  const a = at(i), b = at(i + 1), t = (u - a) / (b - a), id = (((i % n) + n) % n) * 9.1 + seed;
  return lerp(rand(id + 1), rand(id + 2), t) * 0.7 + rand(id + 3) * 1.3 - 1;
}

interface Body { x: number; z: number; r: number; /** Height above sea level of the foot, on average, and of the rim. */ foot: number; top: number; seed: number; /** Radius as a share of `r` by direction. */ outline: (a: number) => number; /** Lean of the walls, metres in per metre up. */ lean: number; /** How rough for its size. */ gnarl?: number }

/** Heights of the ledges that part a cliff into beds. */
function beds(foot: number, top: number, seed: number): number[] {
  const out = [foot], tall = top - foot; let y = foot, i = 0;
  while (y < top - tall * 0.12) { y += Math.max(3, tall * (0.14 + 0.26 * rand(seed + i++ * 5.3))); out.push(y > top - tall * 0.12 ? top : y); }
  return out;
}

/** Where along the height of one bed the rows lie, and how far the rock stands out there. */
const BED_ROWS: readonly (readonly [number, number])[] = [[0, -0.75], [0.05, -0.35], [0.14, 0.12], [0.34, 0.2], [0.56, 0.12], [0.78, 0.1], [0.92, 0.02], [1, -0.5]];

function carve(rocks: Rocks, b: Body, cell: number, ground: (x: number, z: number) => number, clear: ((x: number, z: number) => number) | null, sink = 3): void {
  const round = TAU * b.r, cols = Math.max(14, Math.min(420, Math.round(round / cell))), k = Math.min(1, Math.max(0.1, (b.r / 62) * (b.gnarl ?? 1))), levels = beds(b.foot, b.top, b.seed), tall = b.top - b.foot;
  const rows: { bed: number; v: number; out: number }[] = [];
  for (let i = 0; i < levels.length - 1; i++) for (const [v, out] of BED_ROWS) { if (cell > 3 && (v === 0.05 || v === 0.56 || v === 0.92)) continue; rows.push({ bed: i, v, out }); }
  const big = Math.max(5, Math.round(round / 34)), mid = Math.max(6, Math.round(round / 11)), small = Math.max(7, Math.round(round / 4.6)), shrink = new Float32Array(cols).fill(1), low = new Float32Array(cols), drop = new Float32Array(cols);
  const radius = (c: number, bed: number, v: number, out: number): number => {
    const a = (c / cols) * TAU, t = c / cols, y = lerp(levels[bed]!, levels[bed + 1]!, v), deep = facets(t * big, big, b.seed), s = b.seed + bed * 17;
    let r = b.r * b.outline(a) + (deep * 5.2 + facets(t * mid, mid, s + 3) * 1.9 + facets(t * small, small, s + 7) * 0.62) * k;
    r += (fbm(t * round / 3.1 + 40, y / 2.3 + b.seed, 2) - 0.5) * 1.1 * k + out * 1.7 * k;
    // Softer beds stand further back; the whole wall leans away with height.
    r += (rand(s + 11) - 0.62) * 3.4 * k - (y - b.foot) * b.lean;
    return Math.max(r, b.r * 0.12) * shrink[c]!;
  };
  for (let c = 0; c < cols; c++) {
    const a = (c / cols) * TAU, ca = Math.cos(a), sa = Math.sin(a);
    // Keep well off the road, whatever the outline says.
    if (clear) for (let i = 0; i < 24; i++) { const r = b.r * b.outline(a) * shrink[c]! + 9 * k; if (clear(b.x + ca * r, b.z + sa * r) > 17) break; shrink[c]! *= 0.95; }
    const r = radius(c, 0, 0, 0); low[c] = Math.min(ground(b.x + ca * r, b.z + sa * r), ground(b.x + ca * r * 1.05, b.z + sa * r * 1.05)) - sink;
    drop[c] = Math.max(0, facets((c / cols) * Math.max(5, Math.round(round / 17)), Math.max(5, Math.round(round / 17)), b.seed + 70)) * tall * 0.13;
  }
  const last = levels.length - 2, flat = [0.93, 0.7, 0.36, 0.001];
  rocks.sheet(rows.length + flat.length, cols, true, (r, i) => {
    const c = cols - 1 - i, a = (c / cols) * TAU, row = rows[Math.min(r, rows.length - 1)]!; // seen from outside, columns run to the right
    const rim = b.top - drop[c]!;
    if (r >= rows.length) { const f = flat[r - rows.length]!, rr = radius(c, last, 1, -0.8) * f, x = b.x + Math.cos(a) * rr, z = b.z + Math.sin(a) * rr; return [x, lerp(b.top + (fbm(x / 23, z / 23, 3) - 0.42) * 7 * k, rim, f ** 6) + 0.3, z]; }
    const rr = radius(c, row.bed, row.v, row.out), lo = row.bed === 0 ? low[c]! : levels[row.bed]!, hi = row.bed === last ? rim : levels[row.bed + 1]!;
    return [b.x + Math.cos(a) * rr, lerp(lo, Math.max(hi, lo + 0.5), row.v), b.z + Math.sin(a) * rr];
  });
}

/** Towers that have come loose from a table mountain, or are all that is left of one: beside which, direction, distance in radii, thickness, height. */
const TOWERS: readonly (readonly [of: number, a: number, out: number, r: number, h: number])[] = [
  [0, 0.4, 1.42, 9, 0.86], [0, 0.72, 1.56, 5, 0.6], [0, 3.5, 1.4, 11, 0.7], [1, 2.2, 1.6, 7, 0.92], [1, 2.6, 1.95, 4, 0.55], [2, 2.75, 1.42, 10, 0.8], [2, 3.2, 1.62, 5, 0.66], [3, 3.6, 1.42, 12, 0.84], [3, 4.1, 1.5, 6, 0.6],
  [4, 0.3, 1.45, 9, 0.9], [4, 5.9, 1.6, 5, 0.6], [5, 5.9, 1.6, 8, 1.0], [6, 4.6, 1.42, 10, 0.75], [6, 5.1, 1.55, 6, 0.95], [7, 1.2, 1.36, 12, 0.7], [8, 2.6, 1.42, 9, 0.88], [8, 1.9, 1.5, 6, 0.7],
];
/** Lone needles and mitten-shaped rocks between the mountains, for a skyline that never repeats: x, z, thickness, height. */
const LONERS: readonly (readonly [number, number, number, number])[] = [[1500, -360, 26, 130], [1560, -330, 9, 105], [1380, 700, 32, 120], [1330, 742, 8, 96], [-640, 240, 30, 118], [-600, 286, 8, 88], [-560, -470, 22, 126], [180, -1080, 34, 138], [232, -1100, 10, 104], [860, 1330, 30, 128], [915, 1345, 9, 98], [-120, 1180, 24, 112]];

/** Everything carved from the mountains. `cell` is the size of a facet in metres. */
export function buildMountains(terrain: Terrain, material: Material, detail: number): Group {
  const group = new Group(), height = (x: number, z: number): number => terrain.height(x, z), near = terrain.bounds, clear = (x: number, z: number): number => terrain.ground(x, z).outside;
  BUTTES.forEach((b: Butte, i) => {
    const inside = b.x > near.x0 && b.x < near.x1 && b.z > near.z0 && b.z < near.z1, rocks = new Rocks(), cell = (inside ? 1.9 : Math.max(5, b.r / 26)) / detail, base = terrain.height(b.x, b.z);
    // The rim stands where the full height of the mountain used to: the skirt under it is already part of the land.
    const foot = base - 1, top = base + b.h * (1 - butteSkirt(1)), rnd = mulberry32(900 + i), body: Body = { x: b.x, z: b.z, r: b.r, foot, top, seed: i * 31 + 5, outline: (a) => butteOutline(b, a), lean: 0.1 };
    carve(rocks, body, cell, height, inside ? clear : null, inside ? 3 : b.h * 0.12);
    // A cap of harder rock, set back, on the big ones.
    if (b.r > 60 && i % 3 !== 1) carve(rocks, { ...body, r: b.r * 0.62, foot: top - 2, top: top + b.h * (0.12 + 0.1 * rnd()), seed: i * 31 + 90, lean: 0.25 }, cell * 1.2, () => top, null);
    if (inside) {
      for (const [of, a, out, r, h] of TOWERS) {
        if (of !== i) continue; const d = b.r * butteOutline(b, a) * out, x = b.x + Math.cos(a) * d, z = b.z + Math.sin(a) * d; if (clear(x, z) < r * 1.6 + 12) continue;
        tower(rocks, terrain, x, z, r, lerp(height(x, z), top, h), i * 77 + r * 3, Math.min(cell, r * 0.2), clear(x, z));
      }
      rubble(rocks, terrain, b, rnd, Math.round((b.r * 3.4 + 70) * detail));
    }
    group.add(rocks.mesh(material));
  });
  LONERS.forEach(([x, z, r, h], i) => {
    const rocks = new Rocks(); tower(rocks, terrain, x, z, r, terrain.height(x, z) + h, 500 + i * 13, Math.max(2.4, r / 7) / detail, 1e3);
    group.add(rocks.mesh(material));
  });
  return group;
}

/** A group of fused columns of uneven height on a cone of their own rubble. */
function tower(rocks: Rocks, terrain: Terrain, x: number, z: number, r: number, top: number, seed: number, cell: number, room: number): void {
  const y = terrain.height(x, z), h = top - y, wide = Math.min(r * 1.3 + h * 0.6, room - 9), up = Math.max(0, wide - r) * 0.55, turn = rand(seed) * TAU, ways = 84, rows = 13;
  // Rain has cut the rubble into gullies that widen downhill, with ribs of the old beds left between.
  const cut = (a: number, t: number): number => { const g = 1 - Math.abs(fbm(Math.cos(a) * 5.5 + seed, Math.sin(a) * 5.5 + t * 0.35, 2) - 0.5) * 5, fine = fbm(Math.cos(a) * 16 + seed, Math.sin(a) * 16 + t * 1.6, 2) - 0.5; return (Math.max(0, g) * -0.17 + fine * 0.13) * Math.sin(Math.PI * Math.min(1, t * 0.86 + 0.1)); };
  const step = (t: number): number => { const k = t * 4.2 + rand(seed + 3), f = k - Math.floor(k); return t + (smoothstep(0.62, 0.95, f) - f) * 0.045 * smoothstep(0.25, 0.6, t); };
  rocks.sheet(rows, ways, true, (row, c) => { const a = -(c / ways) * TAU, t = row / (rows - 1), rr = lerp(wide, r * 0.7, t) * (1 + (fbm(Math.cos(a) * 2 + seed, Math.sin(a) * 2, 2) - 0.5) * 0.5 * (1 - t) + cut(a, t)), px = x + Math.cos(a) * rr, pz = z + Math.sin(a) * rr; return [px, lerp(terrain.height(px, pz) - 0.8, y + up * 1.1, step(t) ** 1.4), pz]; }, () => 0);
  // Blocks from the tower lie where they stopped, thickest at the hem.
  const count = Math.round(10 + wide * 1.1); for (let i = 0; i < count; i++) { const q = rand(seed + 200 + i), a = rand(seed + 300 + i) * TAU, t = q * q * 0.6, rr = lerp(wide * 1.04, r * 0.7, t) * (1 + (fbm(Math.cos(a) * 2 + seed, Math.sin(a) * 2, 2) - 0.5) * 0.5 * (1 - t) + cut(a, t)), px = x + Math.cos(a) * rr, pz = z + Math.sin(a) * rr, size = 0.6 + rand(seed + 400 + i) ** 3 * 4.6; if (room < 900 && terrain.ground(px, pz).outside < size + 6) continue; rocks.block(px, lerp(terrain.height(px, pz) - 0.8, y + up * 1.1, step(t) ** 1.4) - size * 0.22, pz, size, seed + i * 5.3); }
  // A thin wall standing on edge, worn into two or three stumps.
  const parts = rand(seed + 1) < 0.5 ? 2 : 3;
  for (let i = 0; i < parts; i++) {
    const main = i === 0, off = main ? 0 : (i === 1 ? 1 : -1) * r * (0.75 + 0.3 * rand(seed + i)), rr = r * (main ? 0.86 : 0.44 + 0.22 * rand(seed + 4 + i)), px = x + Math.cos(turn) * off, pz = z + Math.sin(turn) * off, s = seed + i * 19;
    carve(rocks, { x: px, z: pz, r: rr, foot: y + up * 0.5, top: main ? top : y + up + (h - up) * (0.4 + 0.45 * rand(s + 9)), seed: s, outline: (q) => (1 + 0.26 * Math.cos(2 * (q - turn))) * (0.8 + 0.42 * fbm(Math.cos(q) * 1.4 + s, Math.sin(q) * 1.4 + s * 0.3, 2)), lean: (0.2 * rr) / h, gnarl: 2.1 }, cell, () => y + up * 0.5, null);
  }
}

/** Blocks that fell from the walls: the biggest rolled furthest. */
function rubble(rocks: Rocks, terrain: Terrain, b: Butte, rnd: () => number, count: number): void {
  for (let i = 0; i < count; i++) {
    // They lie in fans under the places where the wall gave way.
    const fan = Math.floor(rnd() * 9), a = fan * 0.698 + (rnd() + rnd() - 1) * 0.34 + b.seedAngle, t = rnd() ** 1.35, big = rnd() ** 3, d = b.r * butteOutline(b, a) * (1.02 + t * 0.72) + 2, x = b.x + Math.cos(a) * d, z = b.z + Math.sin(a) * d;
    const size = 0.7 + big * 6.8 * (0.5 + t); if (terrain.ground(x, z).outside < size + 6) continue;
    rocks.block(x, terrain.height(x, z), z, size, i * 7.3 + b.x);
  }
}
