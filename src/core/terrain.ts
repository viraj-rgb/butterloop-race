import { type Bounds, type Land, LANDS } from './lands.ts';
import { clamp, clamp01, fbm, lerp, mod, smoothstep } from './math.ts';
import type { Track, ZoneName } from './track.ts';

/** Shape of the land around the road. Pure functions of position: shared by meshes, scattering and cameras. */

export const WATER_LEVEL = 0;

const LAKE = { cx: -1000, cz: 60, rx: 984, rz: 700 } as const;
const REACH = 96;
const CELL = 4;

export interface Ground { height: number; /** Distance outside the barrier, negative on the track side. */ outside: number; s: number; d: number }

/** A stretch that this place does not have. */
const NOWHERE = { from: -1e6, to: -1e6 } as const;

export class Terrain {
  readonly track: Track; readonly land: Land; readonly bounds: Bounds;
  /** Point on the centreline at the middle of the bridge, and the gorge axis through it. */
  readonly gorge: { x: number; z: number; ax: number; az: number; deck: number };
  readonly tunnel: { from: number; to: number };
  readonly bridge: { from: number; to: number };
  private readonly cols: number; private readonly rows: number;
  private readonly nearest: Int16Array;
  private readonly latCols: number; private readonly latRows: number;
  private readonly lattice: Float32Array;

  constructor(track: Track) {
    this.track = track; this.land = LANDS[track.def.id]; this.bounds = this.land.bounds;
    const range = (name: string) => {
      const first = track.zone.indexOf(name as never); if (first < 0) return NOWHERE;
      const last = track.zone.lastIndexOf(name as never);
      return { from: first * track.step, to: (last + 1) * track.step };
    };
    this.tunnel = range('tunnel'); this.bridge = range('bridge');
    const m = track.pointAt(this.bridge.from < 0 ? 0 : (this.bridge.from + this.bridge.to) / 2);
    this.gorge = { x: m.x, z: m.z, ax: -m.tz, az: m.tx, deck: m.y };
    // Point the axis from the interior (waterfall) to the exterior.
    if (this.gorge.ax < 0) { this.gorge.ax *= -1; this.gorge.az *= -1; }

    this.cols = Math.ceil((this.bounds.x1 - this.bounds.x0) / CELL) + 1;
    this.rows = Math.ceil((this.bounds.z1 - this.bounds.z0) / CELL) + 1;
    this.nearest = this.buildNearest();
    this.latCols = Math.ceil((this.bounds.x1 - this.bounds.x0) / 40) + 2;
    this.latRows = Math.ceil((this.bounds.z1 - this.bounds.z0) / 40) + 2;
    this.lattice = this.buildLattice();
  }

  private buildNearest(): Int16Array {
    const out = new Int16Array(this.cols * this.rows).fill(-1);
    const best = new Float32Array(this.cols * this.rows).fill(REACH * REACH);
    const r = Math.ceil(REACH / CELL);
    for (let i = 0; i < this.track.count; i++) {
      const x = this.track.px[i]!, z = this.track.pz[i]!;
      const c = Math.round((x - this.bounds.x0) / CELL), w = Math.round((z - this.bounds.z0) / CELL);
      for (let b = Math.max(0, w - r); b <= Math.min(this.rows - 1, w + r); b++) {
        const dz = this.bounds.z0 + b * CELL - z;
        for (let a = Math.max(0, c - r); a <= Math.min(this.cols - 1, c + r); a++) {
          const dx = this.bounds.x0 + a * CELL - x, dd = dx * dx + dz * dz, k = b * this.cols + a;
          if (dd < best[k]!) { best[k] = dd; out[k] = i; }
        }
      }
    }
    return out;
  }

  /** Coarse interpolation of road height, so land rises and falls with the circuit. */
  private buildLattice(): Float32Array {
    const out = new Float32Array(this.latCols * this.latRows), t = this.track;
    for (let b = 0; b < this.latRows; b++) for (let a = 0; a < this.latCols; a++) {
      const x = this.bounds.x0 + a * 40, z = this.bounds.z0 + b * 40;
      let sum = 0, w = 0;
      for (let i = 0; i < t.count; i += 6) {
        const dx = t.px[i]! - x, dz = t.pz[i]! - z, k = 1 / (dx * dx + dz * dz + 260) ** 1.6;
        sum += t.py[i]! * k; w += k;
      }
      out[b * this.latCols + a] = sum / w;
    }
    return out;
  }

  roadBase(x: number, z: number): number {
    const fx = clamp((x - this.bounds.x0) / 40, 0, this.latCols - 1.001), fz = clamp((z - this.bounds.z0) / 40, 0, this.latRows - 1.001);
    const a = Math.floor(fx), b = Math.floor(fz), u = fx - a, v = fz - b, L = this.lattice, c = this.latCols;
    return lerp(lerp(L[b * c + a]!, L[b * c + a + 1]!, u), lerp(L[(b + 1) * c + a]!, L[(b + 1) * c + a + 1]!, u), v);
  }

  /** Nearest road position, or null when more than ~90 m away. */
  nearRoad(x: number, z: number): { s: number; d: number } | null {
    const a = Math.round((x - this.bounds.x0) / CELL), b = Math.round((z - this.bounds.z0) / CELL);
    if (a < 0 || b < 0 || a >= this.cols || b >= this.rows) return null;
    const i = this.nearest[b * this.cols + a]!;
    return i < 0 ? null : this.track.project(x, z, i * this.track.step, 14);
  }

  /** Positive inside the lake, in rough metres from the shore. */
  lakeDepth(x: number, z: number): number {
    const u = Math.abs(x - LAKE.cx) / LAKE.rx, v = Math.abs(z - LAKE.cz) / LAKE.rz;
    const e = 1 - Math.pow(u ** 4 + v ** 4, 0.25);
    return e * 800 + (fbm(x * 0.012, z * 0.012, 3) - 0.5) * 26 * smoothstep(-60, -10, -Math.abs(e * 800) + 40) - 2;
  }

  /** Signed distance across the gorge and distance along it (0 at the bridge, negative towards the waterfall). */
  gorgeCoords(x: number, z: number): { across: number; along: number } {
    const g = this.gorge, dx = x - g.x, dz = z - g.z;
    return { along: dx * g.ax + dz * g.az, across: -dx * g.az + dz * g.ax };
  }
  gorgeFloor(along: number): number { return lerp(9, 1.5, clamp01((along + 110) / 420)); }

  /** Land with no road cut into it. */
  natural(x: number, z: number): number { return this.land.natural(this, x, z, this.nearRoad(x, z)); }

  /** 1 well inside a zone, easing to 0 over `ease` metres outside it. */
  zoneWeight(s: number, zone: ZoneName, ease: number): number {
    const t = this.track, i = t.index(s), n = t.count; if (t.zone[i] === zone) return 1;
    // Metres to the zone's very edge, not whole steps: a slope that eases out with it would turn into terraces.
    const past = ((s % t.step) + t.step) % t.step;
    for (let k = 1; k * t.step <= ease + t.step; k++) {
      const ahead = t.zone[(i + k) % n] === zone ? k * t.step - past : ease, behind = t.zone[(i - k + n) % n] === zone ? (k - 1) * t.step + past : ease, m = Math.min(ahead, behind);
      if (m < ease) return 1 - m / ease;
    }
    return 0;
  }

  /** Final ground including the road cutting. */
  ground(x: number, z: number): Ground {
    const near = this.nearRoad(x, z), n = this.land.natural(this, x, z, near);
    if (!near) return { height: n, outside: 999, s: 0, d: 999 };
    const { s, d } = near, t = this.track, a = Math.abs(d);
    const wall = t.sample(d < 0 ? t.wallL : t.wallR, s), outside = a - wall;
    const zone = t.zone[t.index(s)]!;
    let blend: number;
    if (zone === 'tunnel') blend = outside > 3.2 ? 1 : 0;
    else {
      blend = smoothstep(0.6, this.land.span(zone, d), outside);
      // The road becomes a deck near the bridge: hand over to the natural gorge.
      const onDeck = this.bridge.from < 0 ? 0 : smoothstep(this.bridge.from - 5, this.bridge.from + 7, s) * (1 - smoothstep(this.bridge.to - 7, this.bridge.to + 5, s));
      blend = Math.max(blend, onDeck);
    }
    const road = t.surfaceHeight(s, clamp(d, -wall, wall));
    let height = lerp(road, n, blend);
    // Land under and beside the bridge deck stays clear of it.
    const deckness = this.bridge.from < 0 ? 0 : smoothstep(this.bridge.from - 4, this.bridge.from + 1, s) * (1 - smoothstep(this.bridge.to - 1, this.bridge.to + 4, s));
    if (deckness > 0 && outside < 40) height = lerp(height, Math.min(height, road - 0.7 - 1.6 * (1 - smoothstep(1, 5, outside)) + Math.max(0, outside - 4) * 0.55), deckness);
    return { height, outside, s, d };
  }

  height(x: number, z: number): number { return this.ground(x, z).height; }

  normal(x: number, z: number, e = 1.5): [number, number, number] {
    const nx = this.height(x - e, z) - this.height(x + e, z), nz = this.height(x, z - e) - this.height(x, z + e), l = Math.hypot(nx, 2 * e, nz);
    return [nx / l, (2 * e) / l, nz / l];
  }

  inTunnel(s: number, margin = 0): boolean {
    const m = mod(s, this.track.length);
    return m > this.tunnel.from - margin && m < this.tunnel.to + margin;
  }
}
