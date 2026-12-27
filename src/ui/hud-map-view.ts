import type { MapTrack } from './gauges.ts';

/**
 * The geometry of the course map, kept apart from the drawing: an even resample of the course, the turn that fills the box best,
 * a tilted view from above and behind, and the ribbon worked out in screen pixels once per size. Pure maths, no DOM.
 */

/** The eye looks down this far from the horizon: depth is shortened by the sine, height by the cosine. */
const ELEVATION = (40 * Math.PI) / 180;
const SIN_E = Math.sin(ELEVATION), COS_E = Math.cos(ELEVATION);
/** Turns tried, every 5 degrees. One within KEEP_UP of the best fill keeps the menu's north-up look. */
const TURNS = 72, KEEP_UP = 0.94;
/** Heights are stretched up to this much, but the tallest hill never stands more than RELIEF of the course's size. */
const EXAGGERATE = 2.4, RELIEF = 0.045;
/** Every course stands on a plinth this thick, as a share of its size, so flat ones still read as solid. */
const PLINTH = 0.014;
/** Overlaps along the road, in pixels, so neighbouring pieces never show a seam: the road reaches a pixel past its casing. */
const CASE_LAP = 0.4, ROAD_LAP = 1.5, TUCK = 0.6;

export interface Course {
  readonly n: number; readonly segs: number; readonly closed: boolean; readonly length: number;
  readonly x: Float32Array; readonly y: Float32Array; readonly z: Float32Array;
  /** Half width against the course's mean, 0.8 to 1.25. */
  readonly width: Float32Array;
  readonly extent: number; readonly low: number; readonly relief: number;
}

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Even samples along the course, about one every 9 metres. */
export function resample(t: MapTrack): Course {
  const count = t.count, step = t.length / count;
  const closed = Math.hypot(t.px[0]! - t.px[count - 1]!, t.pz[0]! - t.pz[count - 1]!) < step * 4;
  const n = Math.max(120, Math.min(400, Math.round(t.length / 9))), span = closed ? count : count - 1;
  const x = new Float32Array(n), y = new Float32Array(n), z = new Float32Array(n), width = new Float32Array(n);
  let mean = 0;
  if (t.half) { for (let i = 0; i < count; i++) mean += t.half[i]!; mean /= count; }
  for (let i = 0; i < n; i++) {
    const f = (i / (closed ? n : n - 1)) * span, j = Math.min(count - 1, Math.floor(f)), k = closed ? (j + 1) % count : Math.min(count - 1, j + 1), a = f - j;
    x[i] = lerp(t.px[j]!, t.px[k]!, a); z[i] = lerp(t.pz[j]!, t.pz[k]!, a); y[i] = t.py ? lerp(t.py[j]!, t.py[k]!, a) : 0;
    width[i] = t.half && mean > 0 ? Math.min(1.25, Math.max(0.8, lerp(t.half[j]!, t.half[k]!, a) / mean)) : 1;
  }
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < n; i++) {
    x0 = Math.min(x0, x[i]!); x1 = Math.max(x1, x[i]!); z0 = Math.min(z0, z[i]!); z1 = Math.max(z1, z[i]!); y0 = Math.min(y0, y[i]!); y1 = Math.max(y1, y[i]!);
  }
  return { n, segs: closed ? n : n - 1, closed, length: t.length, x, y, z, width, extent: Math.max(1, x1 - x0, z1 - z0), low: y0, relief: y1 - y0 };
}

/** The tilted view: course metres in, CSS pixels out. Turned, scaled and placed by `fit`. */
export class View {
  scale = 1;
  private c = 1; private s = 0; private ox = 0; private oy = 0; private exag = 1; private ground = 0;
  private minU = 0; private maxU = 0; private top = 0; private bottom = 0;

  /** Picks the turn that fills the box best and sets the course on its bottom left corner, `pad` in from the edges. */
  fit(k: Course, w: number, h: number, pad: number): void {
    this.exag = k.relief > 1e-3 ? Math.min(EXAGGERATE, (RELIEF * k.extent) / (k.relief * COS_E)) : 1;
    this.ground = k.low - (PLINTH * k.extent) / this.exag;
    const bw = Math.max(1, w - pad * 2), bh = Math.max(1, h - pad * 2), fills = new Float32Array(TURNS);
    let best = 0;
    for (let t = 0; t < TURNS; t++) { this.bounds(k, (t / TURNS) * Math.PI * 2); fills[t] = this.fill(bw, bh); best = Math.max(best, fills[t]!); }
    let pick = 0;
    for (let t = 0, near = Infinity; t < TURNS; t++) {
      const off = Math.min(t, TURNS - t);
      if (fills[t]! >= best * KEEP_UP && off < near) { near = off; pick = t; }
    }
    this.bounds(k, (pick / TURNS) * Math.PI * 2);
    this.scale = this.fill(bw, bh);
    this.ox = pad - this.minU * this.scale;
    this.oy = h - pad + this.bottom * this.scale;
  }

  sx(x: number, z: number): number { return this.ox + (x * this.c - z * this.s) * this.scale; }
  sy(x: number, y: number, z: number): number { return this.oy - (this.v(x, z) * SIN_E + this.lift(y) * COS_E) * this.scale; }
  /** Screen y of the ground plane under a point. */
  groundY(x: number, z: number): number { return this.oy - this.v(x, z) * SIN_E * this.scale; }
  /** Distance from the eye along the view, in metres: larger is further away. */
  depth(x: number, y: number, z: number): number { return this.v(x, z) * COS_E - this.lift(y) * SIN_E; }

  /** Ground depth: larger is further away, so higher on screen. At no turn, north is up as on the menu outline. */
  private v(x: number, z: number): number { return -(x * this.s + z * this.c); }
  private lift(y: number): number { return Math.max(0, (y - this.ground) * this.exag); }
  private fill(bw: number, bh: number): number { return Math.min(bw / Math.max(1e-3, this.maxU - this.minU), bh / Math.max(1e-3, this.top - this.bottom)); }

  private bounds(k: Course, a: number): void {
    this.c = Math.cos(a); this.s = Math.sin(a);
    let u0 = Infinity, u1 = -Infinity, t1 = -Infinity, b0 = Infinity;
    for (let i = 0; i < k.n; i++) {
      const x = k.x[i]!, z = k.z[i]!, u = x * this.c - z * this.s, v = this.v(x, z) * SIN_E;
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); b0 = Math.min(b0, v); t1 = Math.max(t1, v + this.lift(k.y[i]!) * COS_E);
    }
    this.minU = u0; this.maxU = u1; this.top = t1; this.bottom = b0;
  }
}

/** The ribbon in screen pixels, for one size of the map. */
export interface Ribbon {
  readonly segs: number;
  /** Per sample: middle of the road top (2), road edges (4), casing edges at the top (4), middle of the ground under it (2). */
  readonly mid: Float32Array; readonly edge: Float32Array; readonly rim: Float32Array; readonly floor: Float32Array;
  /** Per segment, wound the same way: the road and its casing as quads (8 each), and the solid under them as a convex outline. */
  readonly road: Float32Array; readonly casing: Float32Array;
  readonly solid: Float32Array; readonly solidAt: Int32Array;
  /** Per segment, how much light its near wall catches, 0 to 1. */
  readonly shade: Float32Array;
  /** Segments far to near, and the place of each segment in that order. */
  readonly order: Int32Array; readonly rank: Int32Array;
  /** Segments that hide part of one drawn before them, and the first segment each one hides. */
  readonly over: Int32Array; readonly overFrom: Int32Array;
}

/** Works out the ribbon: a road `roadPx` wide each side of the middle, with a casing `casePx` round it. */
export function buildRibbon(k: Course, v: View, roadPx: number, casePx: number): Ribbon {
  const n = k.n, segs = k.segs, mid = new Float32Array(n * 2), edge = new Float32Array(n * 4), rim = new Float32Array(n * 4), floor = new Float32Array(n * 2);
  const drop = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = k.closed ? (i + n - 1) % n : Math.max(0, i - 1), b = k.closed ? (i + 1) % n : Math.min(n - 1, i + 1);
    let tx = k.x[b]! - k.x[a]!, tz = k.z[b]! - k.z[a]!; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
    const x = k.x[i]!, y = k.y[i]!, z = k.z[i]!, hr = (roadPx * k.width[i]!) / v.scale, hc = hr + casePx / v.scale;
    mid[i * 2] = v.sx(x, z); mid[i * 2 + 1] = v.sy(x, y, z);
    floor[i * 2] = mid[i * 2]!; floor[i * 2 + 1] = v.groundY(x, z); drop[i] = floor[i * 2 + 1]! - mid[i * 2 + 1]!;
    const nx = -tz, nz = tx;
    edge[i * 4] = v.sx(x + nx * hr, z + nz * hr); edge[i * 4 + 1] = v.sy(x + nx * hr, y, z + nz * hr);
    edge[i * 4 + 2] = v.sx(x - nx * hr, z - nz * hr); edge[i * 4 + 3] = v.sy(x - nx * hr, y, z - nz * hr);
    rim[i * 4] = v.sx(x + nx * hc, z + nz * hc); rim[i * 4 + 1] = v.sy(x + nx * hc, y, z + nz * hc);
    rim[i * 4 + 2] = v.sx(x - nx * hc, z - nz * hc); rim[i * 4 + 3] = v.sy(x - nx * hc, y, z - nz * hc);
  }
  const road = new Float32Array(segs * 8), casing = new Float32Array(segs * 8), solid = new Float32Array(segs * 16), solidAt = new Int32Array(segs + 1);
  const shade = new Float32Array(segs), depth = new Float32Array(segs), box = new Float32Array(segs * 8), pts: number[] = [];
  for (let j = 0, at = 0; j < segs; j++) {
    const i0 = j, i1 = (j + 1) % n;
    let dx = mid[i1 * 2]! - mid[i0 * 2]!, dy = mid[i1 * 2 + 1]! - mid[i0 * 2 + 1]!; const l = Math.hypot(dx, dy);
    if (l > 1e-6) { dx /= l; dy /= l; } else { dx = 1; dy = 0; }
    quad(road, j, edge, i0, i1, dx * ROAD_LAP, dy * ROAD_LAP);
    quad(casing, j, rim, i0, i1, dx * CASE_LAP, dy * CASE_LAP);
    // The solid is the casing swept straight down to the ground: the hull of its corners and their copies below. Its sides are
    // tucked a little inside the casing, so the casing drawn over it keeps a clean edge.
    pts.length = 0;
    for (let q = 0; q < 4; q++) {
      const i = q < 2 ? i0 : i1, o = i * 4 + (q % 2) * 2, sign = q < 2 ? -CASE_LAP : CASE_LAP;
      let ix = mid[i * 2]! - rim[o]!, iy = mid[i * 2 + 1]! - rim[o + 1]!; const il = Math.hypot(ix, iy) || 1; ix = (ix / il) * TUCK; iy = (iy / il) * TUCK;
      const px = rim[o]! + dx * sign + ix, py = rim[o + 1]! + dy * sign + iy;
      pts.push(px, py, px, py + drop[i]!);
    }
    const m = hull(pts, solid, at); solidAt[j] = at; at += m * 2; solidAt[j + 1] = at;
    // The near wall faces down the screen; light comes from the upper left.
    const nx = dy > 0 ? dy : -dy, ny = dy > 0 ? -dx : dx, faceX = ny >= 0 ? nx : -nx;
    shade[j] = Math.min(1, Math.max(0, 0.55 - 0.45 * faceX));
    const cx = (k.x[i0]! + k.x[i1]!) / 2, cy = (k.y[i0]! + k.y[i1]!) / 2, cz = (k.z[i0]! + k.z[i1]!) / 2;
    depth[j] = v.depth(cx, cy, cz);
    bbox(box, j, casing, j * 8, 8, solid, solidAt[j]!, solidAt[j + 1]!);
  }
  const order = Int32Array.from({ length: segs }, (_, j) => j).sort((a, b) => depth[b]! - depth[a]!), rank = new Int32Array(segs);
  for (let r = 0; r < segs; r++) rank[order[r]!] = r;
  const over: number[] = [], overFrom: number[] = [];
  for (let b = 0; b < segs; b++) {
    let first = -1;
    for (let a = 0; a < segs; a++) {
      const gap = Math.abs(a - b), ring = k.closed ? Math.min(gap, segs - gap) : gap;
      if (ring <= 3 || rank[b]! < rank[a]!) continue;
      // Casing of a (what the driven part lights) against the solid of b.
      if (box[a * 8]! > box[b * 8 + 6]! || box[a * 8 + 2]! < box[b * 8 + 4]! || box[a * 8 + 1]! > box[b * 8 + 7]! || box[a * 8 + 3]! < box[b * 8 + 5]!) continue;
      if (first < 0 || a < first) first = a;
    }
    if (first >= 0) { over.push(b); overFrom.push(first); }
  }
  return { segs, mid, edge, rim, floor, road, casing, solid, solidAt, shade, order, rank, over: Int32Array.from(over), overFrom: Int32Array.from(overFrom) };
}

/** A quad from sample i0 to i1 out of edge pairs (left x, y, right x, y), stretched along the road by (ex, ey) at both ends, wound one way. */
function quad(out: Float32Array, j: number, src: Float32Array, i0: number, i1: number, ex: number, ey: number): void {
  const o = j * 8;
  out[o] = src[i0 * 4]! - ex; out[o + 1] = src[i0 * 4 + 1]! - ey; out[o + 2] = src[i0 * 4 + 2]! - ex; out[o + 3] = src[i0 * 4 + 3]! - ey;
  out[o + 4] = src[i1 * 4 + 2]! + ex; out[o + 5] = src[i1 * 4 + 3]! + ey; out[o + 6] = src[i1 * 4]! + ex; out[o + 7] = src[i1 * 4 + 1]! + ey;
  if (area(out, o, 4) < 0) {
    const x = out[o + 2]!, y = out[o + 3]!; out[o + 2] = out[o + 6]!; out[o + 3] = out[o + 7]!; out[o + 6] = x; out[o + 7] = y;
  }
}

/** Twice the signed area of a polygon of `m` points. */
export function area(p: Float32Array, o: number, m: number): number {
  let s = 0;
  for (let i = 0; i < m; i++) { const j = (i + 1) % m; s += p[o + i * 2]! * p[o + j * 2 + 1]! - p[o + j * 2]! * p[o + i * 2 + 1]!; }
  return s;
}

/** Convex hull of flat (x, y) pairs, written to `out` at `at`. Returns the number of points. */
function hull(pts: number[], out: Float32Array, at: number): number {
  const m = pts.length / 2, idx = Array.from({ length: m }, (_, i) => i).sort((a, b) => pts[a * 2]! - pts[b * 2]! || pts[a * 2 + 1]! - pts[b * 2 + 1]!);
  const cross = (o: number, a: number, b: number): number =>
    (pts[a * 2]! - pts[o * 2]!) * (pts[b * 2 + 1]! - pts[o * 2 + 1]!) - (pts[a * 2 + 1]! - pts[o * 2 + 1]!) * (pts[b * 2]! - pts[o * 2]!);
  const h: number[] = [];
  for (const i of idx) { while (h.length >= 2 && cross(h[h.length - 2]!, h[h.length - 1]!, i) <= 0) h.pop(); h.push(i); }
  for (let r = idx.length - 2, lo = h.length + 1; r >= 0; r--) {
    const i = idx[r]!; while (h.length >= lo && cross(h[h.length - 2]!, h[h.length - 1]!, i) <= 0) h.pop(); h.push(i);
  }
  h.pop();
  for (let q = 0; q < h.length; q++) { out[at + q * 2] = pts[h[q]! * 2]!; out[at + q * 2 + 1] = pts[h[q]! * 2 + 1]!; }
  // Wound like the quads, so one clip path can hold both without holes.
  if (area(out, at, h.length) < 0) {
    for (let a = 0, b = h.length - 1; a < b; a++, b--) {
      const x = out[at + a * 2]!, y = out[at + a * 2 + 1]!;
      out[at + a * 2] = out[at + b * 2]!; out[at + a * 2 + 1] = out[at + b * 2 + 1]!; out[at + b * 2] = x; out[at + b * 2 + 1] = y;
    }
  }
  return h.length;
}

/** Bounding boxes of segment j: casing (x0, y0, x1, y1) then solid, into `box`. */
function bbox(box: Float32Array, j: number, cas: Float32Array, c0: number, cn: number, sol: Float32Array, s0: number, s1: number): void {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (let i = c0; i < c0 + cn; i += 2) { a = Math.min(a, cas[i]!); b = Math.min(b, cas[i + 1]!); c = Math.max(c, cas[i]!); d = Math.max(d, cas[i + 1]!); }
  box[j * 8] = a; box[j * 8 + 1] = b; box[j * 8 + 2] = c; box[j * 8 + 3] = d;
  a = Infinity; b = Infinity; c = -Infinity; d = -Infinity;
  for (let i = s0; i < s1; i += 2) { a = Math.min(a, sol[i]!); b = Math.min(b, sol[i + 1]!); c = Math.max(c, sol[i]!); d = Math.max(d, sol[i + 1]!); }
  box[j * 8 + 4] = a; box[j * 8 + 5] = b; box[j * 8 + 6] = c; box[j * 8 + 7] = d;
}
