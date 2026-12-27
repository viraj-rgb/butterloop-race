import { DRAGON } from './maps/dragon.ts';
import { clamp, fbm, lerp, mod, smoothstep } from './math.ts';
import type { SurfaceKind } from './types.ts';
import type { Barrier, ControlPoint, Crushable, Feature, TrackDef, ZoneName } from './track-def.ts';

export type { Barrier, ZoneName } from './track-def.ts';

/**
 * A closed clockwise course. World axes: +x east, +y up, +z south. Everything that needs
 * the road (physics, drivers, scenery, minimap) reads the uniformly resampled arrays on
 * `Track`; nothing else defines road geometry. The courses themselves are in ./maps.
 */

export type Surface = Exclude<SurfaceKind, 'air'>;

export const SAMPLE_STEP = 2;
export const KERB_WIDTH = 1.1;
const KERB_CURVATURE = 1 / 150;
/** Gravel starts this far from the road, where there is at least this much room. */
export const TRAP_START = 4.5;
const TRAP_ROOM = 9;
/** Ramps and rows slope down to the ground over this width at their sides. */
const FEATURE_SIDE = 1.1;
const CRUSHABLE_SPACING = 2.4;
/** Share of its height a parked car loses when flattened. */
export const CRUSH_DEPTH = 0.55;

export interface TrackPoint { x: number; y: number; z: number; tx: number; tz: number }
export interface Projection {
  /** Distance along the lap in metres, 0..length. */
  s: number;
  /** Signed lateral offset in metres, positive to the driver's right. */
  d: number;
}

function catmull(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (3 * p1 - p0 - 3 * p2 + p3) * t3);
}

function smoothLoop(src: Float32Array, radius: number, passes: number): Float32Array {
  let cur = src;
  const n = src.length;
  for (let p = 0; p < passes; p++) {
    const out = new Float32Array(n);
    let sum = 0;
    for (let k = -radius; k <= radius; k++) sum += cur[mod(k, n)]!;
    for (let i = 0; i < n; i++) {
      out[i] = sum / (radius * 2 + 1);
      sum += cur[mod(i + radius + 1, n)]! - cur[mod(i - radius, n)]!;
    }
    cur = out;
  }
  return cur;
}

export class Track {
  readonly def: TrackDef;
  readonly surface: 'road' | 'dirt';
  /** Scales all grip, for rain or loose ground. */
  grip: number;
  /** Ramps, whoops and rows of cars, in lap order. */
  readonly features: readonly Feature[];
  readonly crushables: readonly Crushable[];
  /** How flat each crushable is, 0 whole to 1 crushed. The race rules change it; physics and picture read it. */
  readonly crushed: Float32Array;
  /** Rows of parked cars are only there for monster trucks. */
  parkedCars = true;
  /** Per sample, features that may reach it. Most samples have none. */
  private readonly nearFeatures: (readonly Feature[] | null)[];
  readonly length: number;
  readonly count: number;
  readonly step: number;
  /** Centreline position, per sample. */
  readonly px: Float32Array; readonly py: Float32Array; readonly pz: Float32Array;
  /** Unit tangent in the ground plane (direction of travel). */
  readonly tx: Float32Array; readonly tz: Float32Array;
  /** Signed curvature in 1/m, positive when the road bends right. */
  readonly curvature: Float32Array;
  /** Road surface half width. */
  readonly half: Float32Array;
  /** Cross slope: height gained per metre to the right. Negative in right-hand bends. */
  readonly bank: Float32Array;
  /** Distance from centreline to the barrier face on each side (both positive). */
  readonly wallL: Float32Array; readonly wallR: Float32Array;
  /** 1 where a kerb exists on that side. */
  readonly kerbL: Float32Array; readonly kerbR: Float32Array;
  readonly zone: ZoneName[];
  readonly barrierL: Barrier[]; readonly barrierR: Barrier[];
  /** Lap distance of the start/finish line. Always 0. */
  readonly startLine = 0;
  readonly checkpoints: readonly number[];

  constructor(def: TrackDef = DRAGON) {
    this.def = def; this.surface = def.surface; this.grip = def.grip;
    const dense = Track.sampleSpline(def.layout);
    const n = Math.round(dense.length / SAMPLE_STEP);
    this.count = n;
    this.length = dense.length;
    this.step = dense.length / n;

    let px = new Float32Array(n), pz = new Float32Array(n), py = new Float32Array(n), half = new Float32Array(n);
    const u = new Float32Array(n);
    let j = 0;
    for (let i = 0; i < n; i++) {
      const target = i * this.step;
      while (j < dense.d.length - 2 && dense.d[j + 1]! < target) j++;
      const f = (target - dense.d[j]!) / Math.max(1e-6, dense.d[j + 1]! - dense.d[j]!);
      px[i] = lerp(dense.x[j]!, dense.x[j + 1]!, f);
      pz[i] = lerp(dense.z[j]!, dense.z[j + 1]!, f);
      py[i] = lerp(dense.y[j]!, dense.y[j + 1]!, f);
      half[i] = lerp(dense.h[j]!, dense.h[j + 1]!, f);
      u[i] = lerp(dense.u[j]!, dense.u[j + 1]!, f);
    }
    px = smoothLoop(px, 4, 2) as Float32Array<ArrayBuffer>;
    pz = smoothLoop(pz, 4, 2) as Float32Array<ArrayBuffer>;
    py = smoothLoop(py, 12, 3) as Float32Array<ArrayBuffer>;
    half = smoothLoop(half, 8, 2) as Float32Array<ArrayBuffer>;
    this.px = px; this.py = py; this.pz = pz; this.half = half;

    const tx = new Float32Array(n), tz = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const a = mod(i - 1, n), b = mod(i + 1, n);
      const dx = px[b]! - px[a]!, dz = pz[b]! - pz[a]!, l = Math.hypot(dx, dz) || 1;
      tx[i] = dx / l; tz[i] = dz / l;
    }
    this.tx = tx; this.tz = tz;

    const curv = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const a = mod(i - 1, n), b = mod(i + 1, n);
      const cross = tx[a]! * tz[b]! - tz[a]! * tx[b]!;
      curv[i] = Math.asin(clamp(cross, -1, 1)) / (2 * this.step);
    }
    this.curvature = smoothLoop(curv, 3, 2);
    const wide = smoothLoop(this.curvature, 8, 2);
    const [gain, limit] = def.bank;
    this.bank = wide.map((k) => -clamp(k * gain, -limit, limit));

    this.zone = Array.from(u, (v) => this.zoneAt(v));
    this.kerbL = new Float32Array(n); this.kerbR = new Float32Array(n);
    const wl = new Float32Array(n), wr = new Float32Array(n);
    const bl: Barrier[] = [], br: Barrier[] = [];
    for (let i = 0; i < n; i++) {
      const z = this.zone[i]!, k = wide[i]!, h = half[i]!;
      if (def.kerbs && z !== 'tunnel' && z !== 'bridge' && Math.abs(k) > KERB_CURVATURE) {
        // Inside kerb through the bend, plus an outside kerb on the tighter ones.
        if (k > 0) this.kerbR[i] = 1; else this.kerbL[i] = 1;
        if (Math.abs(k) > KERB_CURVATURE * 1.8) { this.kerbL[i] = 1; this.kerbR[i] = 1; }
      }
      const bend = smoothstep(1 / 160, 1 / 45, Math.abs(k)), noise = fbm(i * 0.03, 4.2, 2);
      wl[i] = h + def.margin(z, -1, noise, k > 0 ? bend : 0);
      wr[i] = h + def.margin(z, 1, noise, k < 0 ? bend : 0);
      bl.push(def.barrier(z, -1)); br.push(def.barrier(z, 1));
    }
    this.wallL = smoothLoop(wl, 6, 2); this.wallR = smoothLoop(wr, 6, 2);
    this.barrierL = bl; this.barrierR = br;
    this.checkpoints = Array.from({ length: 12 }, (_, i) => (i * this.length) / 12);

    // Control point index to lap distance, for things placed by hand.
    const lapAt = (at: number): number => dense.d[Math.round(at * dense.perPoint)]!;
    const features: Feature[] = [], crushables: Crushable[] = [];
    for (const f of def.features) {
      const s = lapAt(f.at), h = this.sample(half, s), lo = f.lo ?? -h - 40, hi = f.hi ?? h + 40, firstCar = crushables.length;
      features.push({ ...f, s, lo, hi, ...(f.kind === 'cars' ? { firstCar } : {}) });
      if (f.kind !== 'cars') continue;
      const cars = Math.max(1, Math.round((hi - lo) / CRUSHABLE_SPACING));
      for (let i = 0; i < cars; i++) crushables.push({ id: crushables.length, s: s + f.up + f.flat / 2, d: lo + ((i + 0.5) * (hi - lo)) / cars });
    }
    this.features = features; this.crushables = crushables;
    this.crushed = new Float32Array(this.crushables.length);
    this.nearFeatures = Array.from({ length: n }, () => null);
    for (const f of this.features) for (let i = Math.floor(f.s / this.step) - 1; i <= Math.ceil((f.s + f.up + f.flat + f.down) / this.step) + 1; i++) { const k = mod(i, n); this.nearFeatures[k] = [...(this.nearFeatures[k] ?? []), f]; }
  }

  private zoneAt(u: number): ZoneName {
    for (const z of this.def.zones) if (u >= z.from && u < z.to) return z.name;
    return this.def.zones[0]!.name;
  }

  private static sampleSpline(LAYOUT: readonly ControlPoint[]) {
    const n = LAYOUT.length, sub = 60;
    const x: number[] = [], y: number[] = [], z: number[] = [], h: number[] = [], u: number[] = [], d: number[] = [];
    let total = 0;
    for (let i = 0; i <= n * sub; i++) {
      const k = Math.floor(i / sub), t = (i % sub) / sub;
      const p = [LAYOUT[mod(k - 1, n)]!, LAYOUT[mod(k, n)]!, LAYOUT[mod(k + 1, n)]!, LAYOUT[mod(k + 2, n)]!] as const;
      const xi = catmull(p[0].x, p[1].x, p[2].x, p[3].x, t);
      const zi = catmull(p[0].z, p[1].z, p[2].z, p[3].z, t);
      if (i > 0) total += Math.hypot(xi - x[i - 1]!, zi - z[i - 1]!);
      x.push(xi); z.push(zi);
      y.push(catmull(p[0].y, p[1].y, p[2].y, p[3].y, t));
      h.push(lerp(p[1].half, p[2].half, t));
      u.push(i / sub); d.push(total);
    }
    return { x, y, z, h, u, d, length: total, perPoint: sub };
  }

  index(s: number): number { return Math.floor(mod(s, this.length) / this.step) % this.count; }

  /** Linear interpolation of any per-sample array at lap distance s. */
  sample(arr: Float32Array, s: number): number {
    const f = mod(s, this.length) / this.step;
    const i = Math.floor(f) % this.count;
    return lerp(arr[i]!, arr[(i + 1) % this.count]!, f - Math.floor(f));
  }

  /** World point at lap distance s and lateral offset d, on the road surface. */
  pointAt(s: number, d = 0): TrackPoint {
    let tx = this.sample(this.tx, s), tz = this.sample(this.tz, s);
    const l = Math.hypot(tx, tz) || 1;
    tx /= l; tz /= l;
    return {
      x: this.sample(this.px, s) - tz * d,
      y: this.surfaceHeight(s, d),
      z: this.sample(this.pz, s) + tx * d,
      tx, tz,
    };
  }

  /**
   * Nearest lap position to a world point. Pass the previous `s` as a hint while
   * tracking a moving car: only nearby road is searched, so sections that pass
   * close to each other can never be confused. Omit it for a full search.
   */
  project(x: number, z: number, hint?: number, window = 40): Projection {
    const n = this.count;
    let lo = 0, hi = n - 1;
    if (hint !== undefined) {
      const c = this.index(hint), w = Math.ceil(window / this.step);
      lo = c - w; hi = c + w;
    }
    let best = 0, bestD = Infinity;
    for (let k = lo; k <= hi; k++) {
      const i = mod(k, n);
      const dx = x - this.px[i]!, dz = z - this.pz[i]!, dd = dx * dx + dz * dz;
      if (dd < bestD) { bestD = dd; best = i; }
    }
    let out: Projection = { s: 0, d: 0 }, outD = Infinity;
    for (const a of [mod(best - 1, n), best]) {
      const b = (a + 1) % n;
      const ex = this.px[b]! - this.px[a]!, ez = this.pz[b]! - this.pz[a]!, len2 = ex * ex + ez * ez;
      const f = clamp(((x - this.px[a]!) * ex + (z - this.pz[a]!) * ez) / len2, 0, 1);
      const qx = x - (this.px[a]! + ex * f), qz = z - (this.pz[a]! + ez * f), dd = qx * qx + qz * qz;
      if (dd < outD) {
        outD = dd;
        const l = Math.sqrt(len2);
        out = { s: mod((a + f) * this.step, this.length), d: Math.sign(ex * qz - ez * qx || 1) * Math.sqrt(dd) + 0 * l };
      }
    }
    return out;
  }

  hasKerb(s: number, side: number): boolean {
    return (side < 0 ? this.kerbL : this.kerbR)[this.index(s)]! > 0.5;
  }

  surfaceAt(s: number, d: number): Surface {
    const h = this.sample(this.half, s), a = Math.abs(d);
    if (a <= h) return this.surface;
    if (a <= h + KERB_WIDTH && this.hasKerb(s, d)) return 'kerb';
    const z = this.zone[this.index(s)]!;
    if (this.def.paved.has(z)) return 'road';
    return this.inTrap(s, d) ? 'gravel' : this.def.beside;
  }

  /** Gravel lies outside the tighter bends, beyond a strip of grass. */
  inTrap(s: number, d: number): boolean {
    const i = this.index(s), h = this.half[i]!, traps = this.def.traps;
    return !!traps?.has(this.zone[i]!) && Math.abs(d) > h + TRAP_START && (d < 0 ? this.wallL : this.wallR)[i]! > h + TRAP_ROOM;
  }

  /** Extra height of ramps, whoops and parked cars. */
  featureHeight(s: number, d: number): number {
    const m = mod(s, this.length), near = this.nearFeatures[Math.floor(m / this.step) % this.count];
    if (!near) return 0;
    let y = 0;
    for (const f of near) {
      const x = mod(m - f.s + 50, this.length) - 50, end = f.up + f.flat + f.down;
      if (x <= 0 || x >= end || d < f.lo || d > f.hi || (f.kind === 'cars' && !this.parkedCars)) continue;
      let h: number;
      if (f.kind === 'whoop') h = Math.sin((x / end) * Math.PI) ** 2;
      // A curved run-up and a crisp lip, so speed turns into air.
      else if (x < f.up) { const t = x / f.up; h = f.kind === 'cars' ? smoothstep(0, 1, t) : t * (0.45 + 0.55 * t); }
      else if (x <= f.up + f.flat) h = 1;
      else { const t = (end - x) / f.down; h = f.kind === 'cars' ? smoothstep(0, 1, t) : t; }
      const side = Math.min(1, (d - f.lo) / FEATURE_SIDE, (f.hi - d) / FEATURE_SIDE);
      y = Math.max(y, f.height * h * side * (f.kind === 'cars' ? 1 - CRUSH_DEPTH * this.crushedAt(f, d) : 1));
    }
    return y;
  }

  private crushedAt(f: Feature, d: number): number {
    const first = f.firstCar ?? 0, cars = Math.max(1, Math.round((f.hi - f.lo) / CRUSHABLE_SPACING));
    return this.crushed[first + clamp(Math.floor(((d - f.lo) / (f.hi - f.lo)) * cars), 0, cars - 1)] ?? 0;
  }

  /** Drivable height at (s, d): crossfall, raised rumble kerbs, uneven ground, ramps. */
  surfaceHeight(s: number, d: number): number {
    const h = this.sample(this.half, s), a = Math.abs(d);
    const flat = clamp(d, -h - 3, h + 3);
    let y = this.sample(this.py, s) + flat * this.sample(this.bank, s);
    if (a > h) {
      if (a <= h + KERB_WIDTH && this.hasKerb(s, d)) {
        const f = (a - h) / KERB_WIDTH;
        y += 0.05 * Math.sin(f * Math.PI) + 0.012 * Math.sin(s * 9);
      } else if (!this.def.paved.has(this.zone[this.index(s)]!)) {
        const f = smoothstep(h, h + 1.5, a);
        y += f * (-0.06 + 0.05 * Math.sin(s * 0.9 + d) * Math.sin(d * 1.3 + s * 0.31));
      }
    }
    if (this.def.rough > 0) y += this.def.rough * (0.6 * Math.sin(s * 0.83 + 1.7 * Math.sin(d * 0.4)) * Math.sin(d * 0.9 + s * 0.11) + 0.4 * Math.sin(s * 2.1 + d * 0.3));
    return y + this.featureHeight(s, d);
  }
}
