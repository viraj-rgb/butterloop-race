import type { CarId } from './cars.ts';
import type { SurfaceClass } from './conditions.ts';
import { decodeGhost } from './ghost-codec.ts';
import { FLAG_CUT, type Ghost, GHOST_HZ, ghostSurface, lapSeconds } from './ghost-format.ts';
import type { MapId } from './modes.ts';

/**
 * Decides whether a lap can have been driven. The server runs this on every time it is sent,
 * so it works from a small table (tools/build-course-table.mts) instead of building a course.
 * It cannot prove that a human held the wheel: a lap that a real car could drive, passes.
 */

export interface CourseShape {
  /** courseHash() of the road the table was made from. */
  readonly hash: number; readonly length: number;
  /** Metres between points; the last one closes the loop. */
  readonly step: number;
  /** Decimetres, each the change from the point before. */
  readonly x: readonly number[]; readonly y: readonly number[]; readonly z: readonly number[];
  /** Decimetres from the middle to each barrier. */
  readonly left: readonly number[]; readonly right: readonly number[];
  /** Seconds nobody can beat, by car and surface. */
  readonly floor: Readonly<Record<CarId, Readonly<Record<SurfaceClass, number>>>>;
}
/** Top speed (m/s), and the most a car can gain or turn (m/s2) on the best surface. */
export interface CarLimit { readonly speed: number; readonly gain: number; readonly side: number }
export interface CourseTable { readonly places: Readonly<Partial<Record<MapId, CourseShape>>>; readonly cars: Readonly<Record<CarId, CarLimit>> }

export type Fault = 'unreadable' | 'place' | 'course' | 'reset' | 'time' | 'line' | 'gap' | 'walls' | 'height' | 'speed' | 'gain' | 'side';

/** Metres past a barrier before a lap is refused: the table is coarser than the road. */
const WALL_SLACK = 0.8, LINE_SLACK = 1.5;
const BELOW = 5, ABOVE = 12;
/** Metres per sample on top of what the car drove, for the inside of bends and the table's straight pieces. */
const STEP_SLACK = 2.5, INSIDE = 2.2;
/** Samples on each side used to measure acceleration. */
const SPAN = 3;
/** Hitting barriers beats any tyre for a moment. This much change of speed (m/s) in a lap may come from that. */
const BUMPS_SIDE = 60, BUMPS_GAIN = 18;

interface Shape { n: number; step: number; length: number; x: Float32Array; y: Float32Array; z: Float32Array; left: Float32Array; right: Float32Array }
const shapes = new WeakMap<CourseShape, Shape>();
function shapeOf(c: CourseShape): Shape {
  let s = shapes.get(c); if (s) return s;
  const sum = (a: readonly number[]): Float32Array => { let v = 0; return Float32Array.from(a, (d) => (v += d) / 10); }, plain = (a: readonly number[]): Float32Array => Float32Array.from(a, (v) => v / 10);
  shapes.set(c, s = { n: c.x.length, step: c.step, length: c.length, x: sum(c.x), y: sum(c.y), z: sum(c.z), left: plain(c.left), right: plain(c.right) });
  return s;
}

/** Math.hypot is many times slower, and the server has 10 ms for everything. */
const length = (x: number, z: number): number => Math.sqrt(x * x + z * z);
const apart = (c: Shape, j: number, x: number, z: number): number => { const dx = x - c.x[j]!, dz = z - c.z[j]!; return dx * dx + dz * dz; };
/** The nearest point of the course, walking from the last one. Two steps ahead are tried before giving up on a direction. */
function nearest(c: Shape, x: number, z: number, from: number): number {
  let best = from, d = apart(c, from, x, z);
  for (const way of [1, c.n - 1]) for (let j = from, misses = 0; misses < 2;) { j = (j + way) % c.n; const e = apart(c, j, x, z); if (e < d) { d = e; best = j; misses = 0; } else misses++; }
  return best;
}

export interface Figures { readonly offLeft: number; readonly offRight: number; readonly low: number; readonly high: number; readonly slip: number; readonly speed: number; readonly side: number; readonly gain: number; readonly bumpsSide: number; readonly bumpsGain: number; readonly start: number; readonly travelled: number }

/** Walks a lap along the course and reports the extremes. Exported for the tool that sets the limits. */
export function measure(g: Ghost, course: CourseShape, limit: CarLimit): Figures {
  const c = shapeOf(course), t = g.trace, n = c.n, total = lapSeconds(g);
  let near = 0, s = 0, start = 0, travelled = 0, offLeft = -Infinity, offRight = -Infinity, low = Infinity, high = -Infinity, slip = -Infinity, speed = 0, side = 0, gain = 0, bumpsSide = 0, bumpsGain = 0;
  for (let i = 0; i < t.count; i++) {
    const x = t.x[i]!, z = t.z[i]!, best = near = nearest(c, x, z, near);
    // The nearer of the two pieces that meet at that point.
    let at = 0, off = 0, node = best, offD = Infinity;
    for (const a of [(best + n - 1) % n, best]) {
      const b = (a + 1) % n, ex = c.x[b]! - c.x[a]!, ez = c.z[b]! - c.z[a]!, len = length(ex, ez), f = Math.max(0, Math.min(1, ((x - c.x[a]!) * ex + (z - c.z[a]!) * ez) / (len * len)));
      const qx = x - c.x[a]! - ex * f, qz = z - c.z[a]! - ez * f, d = length(qx, qz);
      if (d < offD) { offD = d; node = f > 0.5 ? b : a; at = a * c.step + f * (b === 0 ? c.length - a * c.step : c.step); off = ex * qz - ez * qx < 0 ? -d : d; }
    }
    offRight = Math.max(offRight, off - c.right[node]!); offLeft = Math.max(offLeft, -off - c.left[node]!);
    const lift = t.y[i]! - c.y[node]!; low = Math.min(low, lift); high = Math.max(high, lift);
    if (i === 0) { s = at; start = at > c.length / 2 ? at - c.length : at; travelled = start; continue; }
    let ds = at - s; if (ds > c.length / 2) ds -= c.length; else if (ds < -c.length / 2) ds += c.length;
    s = at; travelled += ds;
    const moved = length(x - t.x[i - 1]!, z - t.z[i - 1]!), dt = i === t.count - 1 ? total - (i - 1) / GHOST_HZ : 1 / GHOST_HZ;
    slip = Math.max(slip, Math.abs(ds) - moved * INSIDE);
    if (i < t.count - 1) speed = Math.max(speed, moved / dt); else speed = Math.max(speed, (moved - 0.05) / Math.max(dt, 1 / 120));
    if (i >= SPAN && i < t.count - 1 - SPAN) {
      const h = SPAN / GHOST_HZ, ax = (x - t.x[i - SPAN]!) / h, az = (z - t.z[i - SPAN]!) / h, bx = (t.x[i + SPAN]! - x) / h, bz = (t.z[i + SPAN]! - z) / h, va = length(ax, az), vb = length(bx, bz);
      if (va > 3) { const a = Math.abs(ax * bz - az * bx) / va / h; side = Math.max(side, a); bumpsSide += Math.max(0, a - limit.side) / GHOST_HZ; }
      const a = (vb - va) / h; gain = Math.max(gain, a); bumpsGain += Math.max(0, a - limit.gain) / GHOST_HZ;
    }
  }
  return { offLeft, offRight, low, high, slip, speed, side, gain, bumpsSide, bumpsGain, start, travelled };
}

/** What is wrong with a lap, or null when a real car could have driven it. */
export function checkGhost(g: Ghost, table: CourseTable): Fault | null {
  const { place, car, course: hash, cuts } = g.meta, course = table.places[place], limit = table.cars[car]; if (!course) return 'place';
  if (hash !== course.hash) return 'course';
  if (cuts > 0 || g.trace.flags.some((f) => f & FLAG_CUT)) return 'reset';
  if (lapSeconds(g) < course.floor[car][ghostSurface(g.meta)]) return 'time';
  const m = measure(g, course, limit);
  if (m.slip > STEP_SLACK) return 'gap';
  if (Math.abs(m.start) > LINE_SLACK || Math.abs(m.travelled - course.length) > LINE_SLACK) return 'line';
  if (m.offLeft > WALL_SLACK || m.offRight > WALL_SLACK) return 'walls';
  if (m.low < -BELOW || m.high > ABOVE) return 'height';
  if (m.speed > limit.speed) return 'speed';
  if (m.bumpsGain > BUMPS_GAIN) return 'gain';
  return m.bumpsSide > BUMPS_SIDE ? 'side' : null;
}

export function checkGhostBytes(b: Uint8Array, table: CourseTable): { ghost: Ghost; fault: null } | { ghost: null; fault: Fault } {
  const ghost = decodeGhost(b); if (!ghost) return { ghost: null, fault: 'unreadable' };
  const fault = checkGhost(ghost, table); return fault ? { ghost: null, fault } : { ghost, fault };
}
