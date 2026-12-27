import { BufferAttribute, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, type Texture } from 'three';
import { fbm, mulberry32, smoothstep } from '../core/math.ts';
import type { Terrain } from '../core/terrain.ts';
import { KERB_WIDTH } from '../core/track.ts';
import { warming } from './early-shaders.ts';
import { mood } from './environment.ts';
import type { Circle } from './layout.ts';
import { turfMaterial } from './grass-material.ts';

const CELL = 5, BUDGET_MS = 1.6;
/** Tufts to a square metre beside the road. Further off there are fewer. */
const PER_METRE = 11;
/** Cells kept in memory. Past this, only the ones out of reach are dropped. */
const CACHE_LIMIT = 9000;

/** Grass near the camera, generated cell by cell as the car moves and kept in a cache. */
export class Grass {
  readonly mesh: Mesh;
  private readonly terrain: Terrain; private readonly keepOut: readonly Circle[]; private readonly mown: boolean;
  private readonly density: number; private readonly reach: number; private readonly cap: number;
  private readonly cache = new Map<number, Float32Array>();
  private readonly pos: InstancedBufferAttribute; private readonly info: InstancedBufferAttribute;
  private readonly geometry: InstancedBufferGeometry;
  private cx = 1e9; private cz = 1e9; private pending = true;

  constructor(terrain: Terrain, keepOut: readonly Circle[], map: Texture, density: number, reach: number, a2c: boolean) {
    this.terrain = terrain; this.keepOut = keepOut; this.mown = terrain.track.def.id === 'ring'; this.density = density; this.reach = reach;
    this.cap = Math.ceil(Math.PI * reach * reach * PER_METRE * 0.72 * density);
    const g = new InstancedBufferGeometry(), pos: number[] = [], uv: number[] = [], idx: number[] = [];
    // Two crossed blades, each two segments tall so they can bend.
    for (const a of [0.2, 0.2 + Math.PI / 2]) {
      const b = pos.length / 3, c = Math.cos(a) * 0.5, s = Math.sin(a) * 0.5;
      for (const y of [0, 0.5, 1]) for (const k of [-1, 1]) { pos.push(c * k, y, s * k); uv.push(k * 0.485 + 0.5, y * 0.985 + 0.005); }
      idx.push(b, b + 1, b + 3, b, b + 3, b + 2, b + 2, b + 3, b + 5, b + 2, b + 5, b + 4);
    }
    g.setAttribute('position', new BufferAttribute(Float32Array.from(pos), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    g.setAttribute('uv', new BufferAttribute(Float32Array.from(uv), 2));
    g.setIndex(idx);
    this.pos = new InstancedBufferAttribute(new Float32Array(this.cap * 4), 4).setUsage(DynamicDrawUsage);
    this.info = new InstancedBufferAttribute(new Float32Array(this.cap * 4), 4).setUsage(DynamicDrawUsage);
    g.setAttribute('aPos', this.pos); g.setAttribute('aInfo', this.info);
    g.instanceCount = 0;
    this.geometry = g;
    this.mesh = new Mesh(g, turfMaterial(map, reach, a2c, this.mown));
    this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.mesh.matrixAutoUpdate = false;
  }

  private static key(i: number, j: number): number { return (i + 5000) * 10007 + j + 5000; }

  private makeCell(i: number, j: number): Float32Array {
    const x0 = i * CELL, z0 = j * CELL, t = this.terrain, track = t.track, mid = t.ground(x0 + CELL / 2, z0 + CELL / 2);
    if (mid.outside > 46 || mid.height < 0.6 || (t.inTunnel(mid.s, 3) && mid.outside < 5)) return new Float32Array(0);
    const zone = track.zone[track.index(mid.s)]!;
    if (zone === 'bridge' && mid.outside < 6 && mid.s > t.bridge.from + 2 && mid.s < t.bridge.to - 2) return new Float32Array(0);
    const h00 = t.height(x0, z0), h10 = t.height(x0 + CELL, z0), h01 = t.height(x0, z0 + CELL), h11 = t.height(x0 + CELL, z0 + CELL), hm = mid.height;
    if (Math.max(h00, h10, h01, h11) - Math.min(h00, h10, h01, h11) > 4.6) return new Float32Array(0); // bare rock
    const rnd = mulberry32(Grass.key(i, j)), out: number[] = [], n = Math.round(CELL * CELL * PER_METRE * this.density);
    const mx = x0 + CELL / 2, mz = z0 + CELL / 2, clear = this.keepOut.filter((c) => c.r > 3 && Math.hypot(c.x - mx, c.z - mz) < c.r * 0.78 + CELL);
    const litter = zone === 'maples' || zone === 'shrine';
    for (let k = 0; k < n; k++) {
      const u = rnd(), v = rnd(), x = x0 + u * CELL, z = z0 + v * CELL, a = rnd(), b = rnd(), c = rnd();
      const near = track.project(x, z, mid.s, 12), wall = track.sample(near.d < 0 ? track.wallL : track.wallR, near.s), off = Math.abs(near.d) - wall, out1 = Math.abs(near.d) - track.sample(track.half, near.s);
      const kerb = (near.d < 0 ? track.kerbL : track.kerbR)[track.index(near.s)]! > 0.4, patch = fbm(x / 13, z / 13, 2), bald = fbm(x / 2.3 + 40, z / 2.3, 2);
      // Thin at the road's edge, where wheels run wide, and thinner again far from it.
      const start = kerb ? 1.25 : 0.62, wear = smoothstep(start, start + (this.mown ? 1.3 : 2.1), out1 + (bald - 0.5) * 2.2);
      if (out1 < start || a > wear || c > 1 - 0.62 * smoothstep(7, 26, off) || (zone === 'village' && off < 0.4)) continue;
      if (litter && off > 0 && patch < 0.56) continue;
      // On the drivable verge the turf is kept short.
      const verge = off < 0.25;
      let y: number;
      if (off < 0 && out1 > KERB_WIDTH) {
        // As the road ribbon lies there: straight from kerb to middle to barrier.
        const inner = Math.abs(near.d) - out1 + KERB_WIDTH, half = (wall - inner) / 2, first = Math.abs(near.d) < inner + half, from = first ? inner : inner + half, side = near.d < 0 ? -1 : 1, f = (Math.abs(near.d) - from) / half;
        y = track.surfaceHeight(near.s, side * from) * (1 - f) + track.surfaceHeight(near.s, side * (from + half)) * f;
      } else if (off < 1.2) y = t.height(x, z);
      else { const w = [Math.hypot(u, v), Math.hypot(1 - u, v), Math.hypot(u, 1 - v), Math.hypot(1 - u, 1 - v), Math.hypot(u - 0.5, v - 0.5)].map((d) => 1 / (d * d + 0.02)); y = (h00 * w[0]! + h10 * w[1]! + h01 * w[2]! + h11 * w[3]! + hm * w[4]!) / (w[0]! + w[1]! + w[2]! + w[3]! + w[4]!); if (off < 9) y = t.height(x, z); }
      const lush = 0.65 + 0.7 * bald, turn = rnd(), e = rnd();
      if (off < 1.5 && (mood.snow ?? 0) > 0 && e < 0.8) continue; // buried
      let kind = 0, h = (0.085 + 0.10 * b) * lush, wide = 0.24 + 0.16 * e;
      if (this.mown && off < 40) { if (off < 0 && track.inTrap(near.s, near.d)) continue; h = (off < -0.35 ? 0.062 + 0.05 * b : 0.10 + 0.12 * b) * lush; wide = 0.22 + 0.14 * e; }
      else if (!verge) {
        const tall = smoothstep(0.42, 0.62, patch);
        h *= 1.5; wide *= 1.25;
        if (b < 0.25 + tall * 0.55) { kind = 1; h = 0.26 + 0.36 * e * (0.5 + tall); wide = 0.30 + 0.24 * c; }
        if ((zone === 'lakeside' || zone === 'cliff') && off > 0.8 && patch > 0.54 && e < 0.26) { kind = 2; h = 1.15 + 0.75 * b; wide = h * 0.62; }
        else if (e > 0.965 - (zone === 'sakura' || zone === 'village' ? 0.05 : 0)) { kind = 3; h = 0.24 + 0.16 * b; wide = 0.32 + 0.12 * c; }
      }
      if (y < 0.7 || clear.some((c) => (c.x - x) ** 2 + (c.z - z) ** 2 < (c.r * 0.78) ** 2)) continue;
      out.push(x, y - 0.02, z, turn * 6.283, h, kind, b, wide);
    }
    return Float32Array.from(out);
  }

  /** Call every frame. Work is capped so a fast car never causes a hitch. */
  update(x: number, z: number, everything = false): void {
    const moved = Math.hypot(x - this.cx, z - this.cz) > 3.2;
    if (!moved && !this.pending) return;
    const t0 = performance.now(), r = Math.ceil(this.reach / CELL), ci = Math.floor(x / CELL), cj = Math.floor(z / CELL), found: { cell: Float32Array; d: number }[] = [];
    this.pending = false;
    for (let ring = 0; ring <= r; ring++) for (let j = -ring; j <= ring; j++) for (let i = -ring; i <= ring; i += Math.abs(j) === ring ? 1 : Math.max(1, ring * 2)) {
      const d = Math.hypot(i, j); if (d > r + 0.5) continue;
      const k = Grass.key(ci + i, cj + j); let cell = this.cache.get(k);
      if (!cell) {
        if ((!everything || warming.now) && performance.now() - t0 > BUDGET_MS) { this.pending = true; continue; }
        cell = this.makeCell(ci + i, cj + j); this.cache.set(k, cell);
      }
      if (cell.length) found.push({ cell, d });
    }
    let n = 0;
    for (const { cell } of found) for (let o = 0; o < cell.length && n < this.cap; o += 8, n++) {
      const a = this.pos.array as Float32Array, b = this.info.array as Float32Array, q = n * 4;
      a[q] = cell[o]!; a[q + 1] = cell[o + 1]!; a[q + 2] = cell[o + 2]!; a[q + 3] = cell[o + 3]!; b[q] = cell[o + 4]!; b[q + 1] = cell[o + 5]!; b[q + 2] = cell[o + 6]!; b[q + 3] = cell[o + 7]!;
    }
    this.geometry.instanceCount = n;
    for (const at of [this.pos, this.info]) { at.clearUpdateRanges(); at.addUpdateRange(0, n * 4); at.needsUpdate = true; }
    this.cx = warming.now ? 1e9 : x; this.cz = z;
    if (this.cache.size > CACHE_LIMIT) for (const k of this.cache.keys()) {
      const i = Math.floor(k / 10007) - 5000, j = (k % 10007) - 5000;
      if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) > r + 2) this.cache.delete(k);
    }
  }
  dispose(): void { this.mesh.removeFromParent(); this.geometry.dispose(); }
}
