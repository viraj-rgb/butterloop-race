import { clamp, fbm, lerp, mulberry32, noise2, smoothstep } from '../../core/math.ts';
import type { Terrain } from '../../core/terrain.ts';

/** Shape of the rock above the cliff road: beds, blocks and joints. Pure, so the planting can use it too. */
type V3 = [number, number, number];

/** Lap metres of each treatment. */
export const CLIFF = { from: 1585, to: 2006, lattice: [1748, 1786], net: [1842, 1902], fence: [1636, 1712] } as const;
const REACH = 27;

/** Deterministic 0..1 for whole numbers. */
const pick = (a: number, b: number): number => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };

/** Bed the point belongs to: its number, and where in the bed the point is, 0 at the bottom. */
function bed(s: number, y: number): [number, number] {
  const q = (y + s * 0.055 + (fbm(s / 38, 4.2, 2) - 0.5) * 5 + (noise2(s / 7, y / 3) - 0.5) * 0.7) / 2.35, k = Math.floor(q), f = q - k, cut = 0.32 + 0.4 * pick(k, 5);
  return f < cut ? [k * 2, f / cut] : [k * 2 + 1, (f - cut) / (1 - cut)];
}

/** Metres the rock stands out from the land behind it. */
function relief(s: number, y: number): number {
  const [k, f] = bed(s, y), wide = 2.2 + 4.2 * pick(k, 1), q = s / wide + pick(k, 2) * 9, block = Math.floor(q), crack = Math.min(q - block, 1 - (q - block)) * wide;
  const buttress = smoothstep(0.35, 0.75, fbm(s / 21 + 3, y / 60, 3)) * 2.1;
  const out = 0.5 + buttress + pick(k, 3) * 0.95 + pick(block, k + 7) * 0.62 + (fbm(s / 1.9, y / 1.5, 2) - 0.5) * 0.4;
  // Open joints between blocks, and an undercut below each hard bed.
  return out - 0.42 * (1 - smoothstep(0.05, 0.34, crack)) - 0.5 * (1 - smoothstep(0, 0.2, f)) * pick(k, 4);
}

interface Face { /** Foot of the slope outwards: height of the land by metres behind the barrier. */ readonly heights: Float32Array; /** Length of the slope from its foot to each of them. */ readonly run: Float32Array; readonly wall: number }
const FINE = 0.5;

export class CliffShape {
  private readonly faces = new Map<number, Face>();
  private readonly terrain: Terrain;
  constructor(terrain: Terrain) { this.terrain = terrain; }

  private face(s: number): Face {
    const key = Math.round(s * 2); let f = this.faces.get(key); if (f) return f; s = key / 2;
    const t = this.terrain, wall = t.track.sample(t.track.wallR, s), heights = new Float32Array(REACH / FINE + 1);
    for (let i = 0; i < heights.length; i++) { const p = t.track.pointAt(s, wall + 0.6 + i * FINE); heights[i] = t.height(p.x, p.z); }
    const run = new Float32Array(heights.length); for (let i = 1; i < run.length; i++) run[i] = run[i - 1]! + Math.hypot(FINE, heights[i]! - heights[i - 1]!);
    f = { heights, run, wall }; this.faces.set(key, f); return f;
  }

  /** Point `v` (0 foot, 1 behind the crest) up the slope at `s`. `lift` adds metres of clearance over the rock. */
  point(s: number, v: number, lift = 0, smooth = false): { p: V3; out: number; steep: number } {
    const f = this.face(s), h = f.heights, n = h.length, along = clamp(v, 0, 1) * f.run[n - 1]!; let i = 1;
    while (i < n - 1 && along > f.run[i]!) i++;
    const want = along - f.run[i - 1]!;
    const rise = h[i]! - h[i - 1]!, step = Math.hypot(FINE, rise), k = Math.min(1, want / step), out = 0.6 + (i - 1 + k) * FINE, y = lerp(h[i - 1]!, h[i]!, k), steep = Math.abs(rise) / step;
    const ends = smoothstep(CLIFF.from, CLIFF.from + 26, s) * (1 - smoothstep(CLIFF.to - 22, CLIFF.to, s)), edge = smoothstep(-0.02, 0.05, v) * (1 - smoothstep(0.80, 0.97, v));
    const built = smoothstep(CLIFF.lattice[0] - 2, CLIFF.lattice[0], s) * (1 - smoothstep(CLIFF.lattice[1], CLIFF.lattice[1] + 2, s));
    const d = smooth ? 0.7 : lerp(relief(s, y), 0.45, built), push = lerp(-0.5, d, ends * edge) + lift;
    // Out of the slope: mostly towards the road on the steep part, mostly upwards near the crest.
    const nx = steep, ny = Math.sqrt(Math.max(0, 1 - steep * steep)), at = Math.max(1.0, out - push * nx), q = this.terrain.track.pointAt(s, f.wall + at);
    return { p: [q.x, y + push * ny * 0.8, q.z], out: at, steep };
  }

  /** Shelves where a seed could hold: lap position and height up the slope. */
  *ledges(seed: number, count: number): Generator<{ s: number; p: V3 }> {
    const rnd = mulberry32(seed);
    for (let i = 0; i < count; i++) {
      const s = CLIFF.from + 24 + rnd() * (CLIFF.to - CLIFF.from - 50); if (s > CLIFF.lattice[0] - 3 && s < CLIFF.lattice[1] + 3 || s > CLIFF.net[0] - 3 && s < CLIFF.net[1] + 3) continue;
      let best = 0, v0 = 0; for (let v = 0.22; v < 0.8; v += 0.02) { const a = this.point(s, v), b = this.point(s, v + 0.02), over = (b.out - a.out) / Math.max(0.05, b.p[1] - a.p[1]) + rnd() * 0.8; if (over > best) { best = over; v0 = v + 0.012; } }
      yield { s, p: this.point(s, v0).p };
    }
  }
}
