import { FLAG_BOOST, FLAG_CUT, type Ghost, GHOST_HZ, lapSeconds } from './ghost-format.ts';
import { clamp, lerp } from './math.ts';

/** Where the ghost is at one moment. Reused every frame. */
export interface GhostPose { x: number; y: number; z: number; yaw: number; pitch: number; roll: number; speed: number; steer: number; brake: number; boosting: boolean; /** Metres rolled since the line. */ rolled: number }
export const newGhostPose = (): GhostPose => ({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, speed: 0, steer: 0, brake: 0, boosting: false, rolled: 0 });

export interface Road { readonly length: number; project(x: number, z: number, hint?: number, window?: number): { s: number; d: number } }

/** Reads a recorded lap back at any moment, and says when it passed any point of the road. */
export class GhostPlayer {
  readonly ghost: Ghost; readonly duration: number;
  /** Metres into the lap by sample, never falling, so that it can be searched. */
  private readonly reach: Float32Array;
  private readonly rolled: Float32Array;
  private readonly length: number;
  private mark = 0;

  constructor(ghost: Ghost, road: Road) {
    this.ghost = ghost; this.duration = lapSeconds(ghost); this.length = road.length;
    const t = ghost.trace, n = t.count, reach = this.reach = new Float32Array(n), rolled = this.rolled = new Float32Array(n);
    let s = 0, along = 0, best = 0;
    for (let i = 0; i < n; i++) {
      const p = road.project(t.x[i]!, t.z[i]!, s).s; let ds = p - s; if (ds > road.length / 2) ds -= road.length; else if (ds < -road.length / 2) ds += road.length;
      s = p; along += ds; best = Math.max(best, along); reach[i] = best;
      if (i) rolled[i] = rolled[i - 1]! + (t.speed[i]! + t.speed[i - 1]!) / 2 * this.step(i - 1);
    }
  }

  /** Seconds from sample k to the next. */
  private step(k: number): number { return k >= this.ghost.trace.count - 2 ? Math.max(1e-6, this.duration - k / GHOST_HZ) : 1 / GHOST_HZ; }

  /** The car `time` seconds after the line; held at the ends of the lap. */
  pose(time: number, out: GhostPose): void {
    const t = this.ghost.trace, last = t.count - 1, at = clamp(Number.isFinite(time) ? time : 0, 0, this.duration), k = Math.min(last - 1, Math.floor(at * GHOST_HZ)), h = this.step(k), f = clamp((at - k / GHOST_HZ) / h, 0, 1), j = k + 1;
    const cut = (t.flags[j]! & FLAG_CUT) !== 0;
    if (cut) { const i = f < 0.5 ? k : j; out.x = t.x[i]!; out.y = t.y[i]!; out.z = t.z[i]!; out.yaw = t.yaw[i]!; }
    else {
      const f2 = f * f, f3 = f2 * f, h00 = 2 * f3 - 3 * f2 + 1, h10 = (f3 - 2 * f2 + f) * h, h01 = 3 * f2 - 2 * f3, h11 = (f3 - f2) * h;
      out.x = h00 * t.x[k]! + h10 * this.slope(t.x, k) + h01 * t.x[j]! + h11 * this.slope(t.x, j);
      out.y = h00 * t.y[k]! + h10 * this.slope(t.y, k) + h01 * t.y[j]! + h11 * this.slope(t.y, j);
      out.z = h00 * t.z[k]! + h10 * this.slope(t.z, k) + h01 * t.z[j]! + h11 * this.slope(t.z, j);
      out.yaw = h00 * t.yaw[k]! + h10 * this.slope(t.yaw, k) + h01 * t.yaw[j]! + h11 * this.slope(t.yaw, j);
    }
    out.pitch = lerp(t.pitch[k]!, t.pitch[j]!, f); out.roll = lerp(t.roll[k]!, t.roll[j]!, f); out.speed = lerp(t.speed[k]!, t.speed[j]!, f); out.steer = lerp(t.steer[k]!, t.steer[j]!, f); out.brake = lerp(t.brake[k]!, t.brake[j]!, f);
    out.rolled = lerp(this.rolled[k]!, this.rolled[j]!, f); out.boosting = (t.flags[k]! & FLAG_BOOST) !== 0;
  }

  /** Change per second at sample i, looking only at samples without a jump in between. */
  private slope(a: Float32Array, i: number): number {
    const t = this.ghost.trace, before = i > 0 && !(t.flags[i]! & FLAG_CUT), after = i < t.count - 1 && !(t.flags[i + 1]! & FLAG_CUT);
    if (before && after) {
      // Weighted by the other side's length, because the last piece of a lap is shorter.
      const p = this.step(i - 1), q = this.step(i); return ((a[i]! - a[i - 1]!) / p * q + (a[i + 1]! - a[i]!) / q * p) / (p + q);
    }
    return before ? (a[i]! - a[i - 1]!) / this.step(i - 1) : after ? (a[i + 1]! - a[i]!) / this.step(i) : 0;
  }

  /** When this lap got `metres` past the line. */
  timeAt(metres: number): number {
    const r = this.reach, n = r.length, m = clamp(metres, 0, this.length);
    // Usually the same piece as in the last frame, or the next one.
    let k = this.mark; if (r[k]! > m) k = 0;
    if (r[Math.min(n - 1, k + 40)]! < m) { let lo = k, hi = n - 1; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (r[mid]! <= m) lo = mid; else hi = mid; } k = lo; }
    while (k < n - 2 && r[k + 1]! < m) k++;
    this.mark = k;
    const a = r[k]!, b = r[k + 1]!, f = b - a > 1e-4 ? clamp((m - a) / (b - a), 0, 1) : 1;
    return Math.min(this.duration, k / GHOST_HZ + f * this.step(k));
  }
}
