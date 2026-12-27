import type { Matrix4 } from 'three';
import type { Kit } from '../kit.ts';
import type { MeshBuilder } from '../mesh-builder.ts';
import type { AtlasCell } from './docks-atlas.ts';
import type { Chunks, V3 } from './docks-chunks.ts';
import { type Crop, face } from './docks-port.ts';

/** Small ironwork that turns up all over the harbour, and a way to hang things on walls. */

/** Big shapes go to `k`, which is always drawn; what only matters from close by goes to `d`. */
export type Build = (k: Kit, d: Kit, world: (x: number, y: number, z: number) => V3) => void;
export interface Yard { readonly big: Chunks; readonly fine: Chunks }
export function put(yard: Yard, m: Matrix4, fn: Build): void {
  const e = m.elements, world = (x: number, y: number, z: number): V3 => [e[0]! * x + e[4]! * y + e[8]! * z + e[12]!, e[1]! * x + e[5]! * y + e[9]! * z + e[13]!, e[2]! * x + e[6]! * y + e[10]! * z + e[14]!];
  yard.big.at(m, (k) => yard.fine.at(m, (d) => fn(k, d, world)));
}

/** One side of a building: `u` runs left to right as seen from outside, `out` away from the wall. */
export interface Wall {
  at(u: number, y: number, out: number): V3;
  box(b: MeshBuilder, u: number, y: number, out: number, wide: number, high: number, deep: number, lo?: number, hi?: number): void;
  cell(b: MeshBuilder, u0: number, u1: number, y0: number, y1: number, out: number, name: AtlasCell, nu?: number, nv?: number, lo?: number, hi?: number, crop?: Crop): void;
}
/** The wall at distance `reach` from the middle, facing +x, -x, +z or -z. */
export function wall(axis: 'x' | 'z', sign: 1 | -1, reach: number): Wall {
  const at = (u: number, y: number, out: number): V3 => (axis === 'x' ? [sign * (reach + out), y, -sign * u] : [sign * u, y, sign * (reach + out)]);
  return {
    at,
    box(b, u, y, out, wide, high, deep, lo = 1, hi = 1) { const p = at(u, y, out + deep / 2); if (axis === 'x') b.box(p[0], y, p[2], deep, high, wide, lo, hi); else b.box(p[0], y, p[2], wide, high, deep, lo, hi); },
    cell(b, u0, u1, y0, y1, out, name, nu = 1, nv = 1, lo = 1, hi = 1, crop) { face(b, at(u0, y0, out), at(u1, y0, out), at(u1, y1, out), at(u0, y1, out), name, nu, nv, lo, hi, crop); },
  };
}

const mix = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const up = (a: V3, h: number): V3 => [a[0], a[1] + h, a[2]];

/** Posts with two rails along a line of points. */
export function railing(b: MeshBuilder, points: readonly V3[], high = 1.05, gap = 1.8, r = 0.025): void {
  for (let i = 0; i + 1 < points.length; i++) {
    const p = points[i]!, q = points[i + 1]!, n = Math.max(1, Math.round(Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) / gap));
    b.bar(up(p, high), up(q, high), r * 1.2, 4).bar(up(p, high * 0.52), up(q, high * 0.52), r, 4);
    for (let k = i === 0 ? 0 : 1; k <= n; k++) { const s = mix(p, q, k / n); b.bar(s, up(s, high), r, 4); }
  }
}

/** Ladder against a wall; tall ones get a safety cage. `side` is half the width along the wall, `out` points away from it. */
export function ladder(b: MeshBuilder, foot: V3, high: number, side: V3, out: V3, cage = high > 5): void {
  const o = (y: number, s: number, k: number): V3 => [foot[0] + side[0] * s + out[0] * k, foot[1] + y, foot[2] + side[2] * s + out[2] * k];
  for (const s of [-1, 1]) b.bar(o(0, s, 0), o(high + 1, s, 0), 0.028, 4);
  for (let y = 0.3; y < high; y += 0.42) b.bar(o(y, -1, 0), o(y, 1, 0), 0.016, 3);
  if (!cage) return;
  const hoop: [number, number][] = [[-1.15, 0], [-1.4, 0.45], [0, 0.78], [1.4, 0.45], [1.15, 0]];
  for (let y = 2.4; y < high + 0.9; y += 1.15) for (let i = 0; i < 4; i++) b.bar(o(y, hoop[i]![0], hoop[i]![1]), o(y, hoop[i + 1]![0], hoop[i + 1]![1]), 0.018, 3);
  for (const [s, k] of [hoop[1]!, hoop[2]!, hoop[3]!]) b.bar(o(2.4, s, k), o(high + 0.9, s, k), 0.016, 3);
}

/** Open flight of steps between two landings, with stringers and a rail on each side. `across` is half the width. */
export function stairs(steps: MeshBuilder, rails: MeshBuilder, a: V3, b: V3, across: V3): void {
  const n = Math.max(2, Math.round(Math.abs(b[1] - a[1]) / 0.24)), w = Math.hypot(across[0], across[2]) * 2, alongX = Math.abs(b[0] - a[0]) > Math.abs(b[2] - a[2]);
  for (let i = 1; i <= n; i++) { const p = mix(a, b, i / n); steps.box(p[0], p[1] - 0.04, p[2], alongX ? 0.28 : w, 0.05, alongX ? w : 0.28, 0.7, 1); }
  for (const s of [-1, 1]) { const o = (p: V3): V3 => [p[0] + across[0] * s, p[1], p[2] + across[2] * s]; steps.bar(o(a), o(b), 0.07, 4); railing(rails, [o(a), o(b)], 1, 2.2); }
}

/** Pipe through a line of points, a flange at every bend. */
export function pipe(b: MeshBuilder, points: readonly V3[], r: number, seg = 7): void {
  for (let i = 0; i + 1 < points.length; i++) { b.bar(points[i]!, points[i + 1]!, r, seg); if (i > 0) b.sphere(points[i]![0], points[i]![1], points[i]![2], r * 1.25, 6); }
}

/** Wooden drum with cable on it, lying on its side: axis along local x. */
export function spool(k: Kit, x: number, y: number, z: number, r: number, wide: number, cable: string): void {
  const p = k.get('paint'), disc = (X: number, R: number, t: number, colour: string, shade: number) => { p.colour(colour, shade).bar([X - t / 2, y + r, z], [X + t / 2, y + r, z], R, 14); for (const s of [-1, 1]) cap(p, [X + (s * t) / 2, y + r, z], R, s); };
  disc(x - wide / 2, r, 0.09, '#8a6a44', 1); disc(x + wide / 2, r, 0.09, '#8a6a44', 1); disc(x, r * 0.74, wide, cable, 1);
}
function cap(b: MeshBuilder, c: V3, r: number, s: number, seg = 14): void {
  const m = b.vertex(c, [s, 0, 0], 0, 0); let prev = -1;
  for (let i = 0; i <= seg; i++) { const a = (i / seg) * Math.PI * 2, v = b.vertex([c[0], c[1] + Math.cos(a) * r, c[2] + Math.sin(a) * r], [s, 0, 0], 0, 0, 0.8); if (prev >= 0) { if (s > 0) b.tri(m, prev, v); else b.tri(m, v, prev); } prev = v; }
}

/** Wheel on an axle along local x: tyre, sunk rim and hub, on the outer face `s`. */
export function wheel(k: Kit, x: number, z: number, r: number, wide: number, s: number, rim = '#8f969c', y = r): void {
  const p = k.get('paint'); p.colour('#101113').bar([x - wide / 2, y, z], [x + wide / 2, y, z], r, 14); cap(p, [x + (s * wide) / 2, y, z], r, s);
  p.colour(rim); cap(p, [x + s * (wide / 2 + 0.012), y, z], r * 0.6, s, 10); p.colour('#2a2c30'); cap(p, [x + s * (wide / 2 + 0.02), y, z], r * 0.24, s, 6);
}

/** Traffic cone. */
export function cone(b: MeshBuilder, x: number, y: number, z: number): void { b.colour('#17181a').box(x, y, z, 0.38, 0.04, 0.38).colour('#e2521a').cylinder(x, y + 0.04, z, 0.14, 0.09, 0.24, 8, false).colour('#efece4').cylinder(x, y + 0.28, z, 0.09, 0.065, 0.14, 8, false).colour('#e2521a').cylinder(x, y + 0.42, z, 0.065, 0.03, 0.26, 8); }

/** Dome camera or a bullet camera on a bracket. */
export function camera(b: MeshBuilder, p: V3, out: V3): void { const q: V3 = [p[0] + out[0] * 0.35, p[1], p[2] + out[2] * 0.35]; b.colour('#c9ccca').bar(p, q, 0.025, 4).box(q[0], q[1] - 0.2, q[2], 0.16 + Math.abs(out[0]) * 0.22, 0.15, 0.16 + Math.abs(out[2]) * 0.22).colour('#0b0c0e').box(q[0] + out[0] * 0.2, q[1] - 0.17, q[2] + out[2] * 0.2, 0.09, 0.09, 0.09); }

const RIBS = [[-1, 0.42, 0.5], [-0.72, 0.80, 0.8], [-0.36, 0.98, 1.25], [0, 1, 1.35], [0.36, 0.98, 1.1], [0.72, 0.80, 0.7], [1, 0.42, 0.4]] as const;
/** Paper lantern lit from inside: brightest round the middle, a dark ring at each end. `b` must glow. */
export function lantern(b: MeshBuilder, x: number, y: number, z: number, r: number, colour: string, power = 1.6, tall = 1.25): void {
  for (let i = 0; i + 1 < RIBS.length; i++) { const p = RIBS[i]!, q = RIBS[i + 1]!; b.colour(colour, power * p[2]).cylinder(x, y + p[0] * r * tall, z, p[1] * r, q[1] * r, (q[0] - p[0]) * r * tall, 10, false); }
  b.colour('#2a120c', 1); for (const e of [-1, 1]) b.cylinder(x, y + e * r * tall - 0.03, z, r * 0.45, r * 0.45, 0.06, 8);
}
