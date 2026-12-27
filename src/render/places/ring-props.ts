import { Matrix4 } from 'three';
import type { Kit } from '../kit.ts';
import type { MeshBuilder } from '../mesh-builder.ts';
import type { V3 } from './ring-kit.ts';

/** Small equipment used in more than one part of the circuit. Everything stands on y in the kit's current frame. */

type Axis = 'x' | 'z';
/** A flat round face, facing along +axis or -axis. */
export function disc(b: MeshBuilder, x: number, y: number, z: number, axis: Axis, dir: 1 | -1, r: number, seg = 12, hole = 0): void {
  const n: V3 = axis === 'x' ? [dir, 0, 0] : [0, 0, dir], p = (a: number, q: number): V3 => (axis === 'x' ? [x, y + Math.sin(a) * q, z + Math.cos(a) * q * -dir] : [x + Math.cos(a) * q * dir, y + Math.sin(a) * q, z]);
  let a0 = -1, b0 = -1; const mid = hole > 0 ? -1 : b.vertex([x, y, z], n, 0, 0);
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2, o = b.vertex(p(a, r), n, i, 1), h = hole > 0 ? b.vertex(p(a, hole), n, i, 0) : mid;
    if (i > 0) { b.tri(b0, a0, o); if (hole > 0) b.tri(b0, o, h); } a0 = o; b0 = h;
  }
}

/** A racing wheel lying along `axis`: tread, sidewalls with a coloured band, and a dished rim. */
export function wheel(kit: Kit, x: number, y: number, z: number, axis: Axis = 'x', r = 0.34, w = 0.34, band = '#d9b53a', seg = 14): void {
  const p = kit.get('paint'), h = w / 2, a: V3 = axis === 'x' ? [x - h, y, z] : [x, y, z - h], c: V3 = axis === 'x' ? [x + h, y, z] : [x, y, z + h];
  p.colour('#1b1c1f').bar(a, c, r, seg);
  for (const d of [1, -1] as const) {
    const q: V3 = axis === 'x' ? [x + d * h, y, z] : [x, y, z + d * h];
    p.colour('#141517'); disc(p, q[0], q[1], q[2], axis, d, r, seg, r * 0.62); p.colour(band); const e = 0.004 * d; disc(p, q[0] + (axis === 'x' ? e : 0), q[1], q[2] + (axis === 'z' ? e : 0), axis, d, r * 0.86, seg, r * 0.78);
    kit.get('metal').colour('#7b8086'); const s = -0.05 * d; disc(kit.get('metal'), q[0] + (axis === 'x' ? s : 0), q[1], q[2] + (axis === 'z' ? s : 0), axis, d, r * 0.63, seg);
  }
}

/** Tyres piled flat, as at the back of a garage. */
export function tyrePile(kit: Kit, x: number, y: number, z: number, n: number, cover?: string): void {
  const p = kit.get('paint');
  for (let q = 0; q < n; q++) { const jx = Math.sin(q * 7.1 + x) * 0.02, jz = Math.cos(q * 5.3 + z) * 0.02; p.colour(cover ?? '#1a1b1e').cylinder(x + jx, y + q * 0.36 + 0.03, z + jz, 0.345, 0.345, 0.27, 12, false).colour(cover ?? '#131416').cylinder(x + jx, y + q * 0.36, z + jz, 0.31, 0.345, 0.03, 12, false).cylinder(x + jx, y + q * 0.36 + 0.3, z + jz, 0.345, 0.31, 0.03, 12, q === n - 1); }
  if (!cover) kit.get('metal').colour('#6f747a').cylinder(x, y + n * 0.36 - 0.03, z, 0.2, 0.2, 0.004, 10);
}

/** Red or black tool chest on castors, with drawers and a worktop. */
export function chest(kit: Kit, x: number, y: number, z: number, w: number, colour: string, face: 1 | -1 = 1): void {
  const p = kit.get('paint'), h = 0.92, d = 0.55;
  p.colour('#141518'); for (const e of [-1, 1]) for (const f of [-1, 1]) p.cylinder(x + e * (w / 2 - 0.08), y, z + f * (d / 2 - 0.08), 0.05, 0.05, 0.1, 6);
  p.colour(colour).box(x, y + 0.1, z, w, h - 0.14, d, 0.75, 1); kit.get('metal').colour('#b9bec3').box(x, y + h - 0.04, z, w + 0.05, 0.05, d + 0.05);
  for (let q = 0; q < 5; q++) { const yy = y + 0.17 + q * 0.14; p.colour('#0c0d0f').box(x, yy - 0.01, z + face * (d / 2 + 0.001), w - 0.08, 0.012, 0.01); kit.get('metal').colour('#cfd3d6').box(x, yy + 0.09, z + face * (d / 2 + 0.012), w - 0.16, 0.016, 0.02); }
}

/** A flat monitor facing +z (or -z), its picture made of a few glowing bars. */
export function monitor(kit: Kit, x: number, y: number, z: number, w: number, face: 1 | -1, seed: number): void {
  const h = w * 0.58, g = kit.get('glow'); kit.get('paint').colour('#101114').box(x, y, z, w, h, 0.05);
  const at = (u0: number, v0: number, u1: number, v1: number, c: string, k: number): void => { const s = face, X0 = x - (w / 2 - 0.03) * s + (w - 0.06) * u0 * s, X1 = x - (w / 2 - 0.03) * s + (w - 0.06) * u1 * s, Y0 = y + 0.03 + (h - 0.06) * v0, Y1 = y + 0.03 + (h - 0.06) * v1, Z = z + s * (0.027 + k * 0.002); g.colour(c, 0.85).quad([X0, Y0, Z], [X1, Y0, Z], [X1, Y1, Z], [X0, Y1, Z]); };
  at(0, 0, 1, 1, ['#0d1d33', '#111922', '#1a1424'][seed % 3]!, 0);
  if (seed % 3 === 0) { for (let q = 0; q < 6; q++) at(0.06, 0.08 + q * 0.14, 0.35 + ((q * 37 + seed * 13) % 50) / 100, 0.15 + q * 0.14, q === 5 ? '#f2d64a' : '#7fb2ea', 1); }
  else if (seed % 3 === 1) { for (let q = 0; q < 9; q++) at(0.06 + q * 0.1, 0.1, 0.12 + q * 0.1, 0.25 + ((q * 53 + seed * 29) % 60) / 100, q % 3 ? '#58d08a' : '#ff8a4a', 1); }
  else { at(0, 0, 1, 0.42, '#4a4d50', 1); at(0, 0.42, 1, 0.6, '#3f6b34', 1); at(0, 0.6, 1, 1, '#7fa6d0', 1); at(0.4, 0.2, 0.62, 0.36, '#c23a20', 2); }
}

/** Traffic cone. */
export function cone(kit: Kit, x: number, y: number, z: number): void {
  const p = kit.get('paint'); p.colour('#1b1c20').box(x, y, z, 0.4, 0.035, 0.4).colour('#e2560f').cylinder(x, y + 0.03, z, 0.16, 0.03, 0.7, 9).colour('#ece9e2').cylinder(x, y + 0.32, z, 0.105, 0.08, 0.13, 9, false);
}

/** Steel crowd barrier, 2.3 m long, along x. */
export function crowdBarrier(kit: Kit, x: number, y: number, z: number, yaw = 0): void {
  const m = kit.get('metal'), c = Math.cos(yaw), s = Math.sin(yaw), at = (u: number, h: number, v = 0): V3 => [x + u * c + v * s, y + h, z - u * s + v * c]; m.colour('#b9bfc4');
  m.bar(at(-1.1, 1.08), at(1.1, 1.08), 0.02, 5).bar(at(-1.1, 0.22), at(1.1, 0.22), 0.02, 5); for (const e of [-1.1, 1.1]) m.bar(at(e, 0.05), at(e, 1.08), 0.02, 5).bar(at(e * 0.9, 0.03, -0.3), at(e * 0.9, 0.03, 0.3), 0.02, 4);
  for (let q = 1; q < 12; q++) m.bar(at(-1.1 + q * 0.183, 0.22), at(-1.1 + q * 0.183, 1.08), 0.008, 3);
}

/** Flower tub or planter box with leaves and blooms. */
export function planter(kit: Kit, x: number, y: number, z: number, w: number, d: number, bloom: string, seed: number): void {
  kit.get('concrete').colour('#a19b8f').box(x, y - 0.1, z, w, 0.55, d, 0.6, 1); kit.get('paint').colour('#2a2119').box(x, y + 0.36, z, w - 0.12, 0.06, d - 0.12);
  const p = kit.get('paint'), n = Math.max(4, Math.round(w * d * 14));
  for (let i = 0; i < n; i++) { const h = (k: number): number => { const v = Math.sin((i + seed) * 12.98 + k * 78.2) * 43758.5; return v - Math.floor(v); }, px = x + (h(1) - 0.5) * (w - 0.3), pz = z + (h(2) - 0.5) * (d - 0.3), r = 0.10 + h(3) * 0.12; p.colour(h(4) < 0.45 ? bloom : h(4) < 0.7 ? '#31552a' : '#43702f', 0.8 + h(5) * 0.4).sphere(px, y + 0.42 + r * 0.5, pz, r, 5, 0.8); }
}

/** Runs `fn` with the kit placed at a point and turn inside the frame `m`. */
export function inside(kit: Kit, m: Matrix4, x: number, y: number, z: number, yaw: number, fn: () => void): void { kit.at(new Matrix4().copy(m).multiply(new Matrix4().makeRotationY(yaw).setPosition(x, y, z)), fn); }
