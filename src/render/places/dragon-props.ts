import { Matrix4 } from 'three';
import type { Kit } from '../kit.ts';
import { INK } from '../kit.ts';
import type { MeshBuilder } from '../mesh-builder.ts';
import { faceOut, inside, pose, sag, type V3 } from './docks-chunks.ts';

/** Things that stand about in the village, at the shrine and in the paddock. All sit on y = 0 and face +z. */

export type Rnd = () => number;
export const choose = <T,>(list: readonly T[], r: Rnd): T => list[Math.floor(r() * list.length)]!;

/** Cloth is gathered apart from the rest: it moves in the wind. */
export interface Extras { readonly cloth: MeshBuilder; readonly sign: MeshBuilder }

/** A wheel, coin or drum: round, lying across x. */
export function disc(b: MeshBuilder, x: number, y: number, z: number, r: number, thick: number, seg = 12, dome = 0): void {
  const old = b.matrix; b.matrix = old.clone().multiply(new Matrix4().makeRotationZ(-Math.PI / 2).setPosition(x - thick / 2, y, z)); b.cylinder(0, 0, 0, r, r - dome, thick, seg);
  b.matrix = old.clone().multiply(new Matrix4().makeRotationZ(Math.PI / 2).setPosition(x + thick / 2, y, z)); b.cylinder(0, 0, 0, r, r - dome, thick, seg); b.matrix = old;
}

/** Hanging cloth with a slack grid; `weight` in uv.y keeps the top still. */
export function cloth(b: MeshBuilder, a: V3, c: V3, drop: number, nu: number, nv: number, belly = 0.06): void {
  const lx = c[0] - a[0], ly = c[1] - a[1], lz = c[2] - a[2], l = Math.hypot(lx, lz) || 1, nx = -lz / l, nz = lx / l, id: number[] = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const u = i / nu, v = j / nv, fold = Math.sin(u * nu * 2.1 + a[0]) * belly * v; id.push(b.vertex([a[0] + lx * u + nx * fold, a[1] + ly * u - drop * v, a[2] + lz * u + nz * fold], [nx, 0, nz], u, v, 0.9 + 0.1 * Math.cos(u * nu * 2.1 + a[0]))); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const k = j * (nu + 1) + i; b.tri(id[k]!, id[k + nu + 1]!, id[k + 1]!); b.tri(id[k + 1]!, id[k + nu + 1]!, id[k + nu + 2]!); }
}

export function pots(kit: Kit, r: Rnd, n: number, wide: number): void {
  for (let i = 0; i < n; i++) {
    const x = (i / Math.max(1, n - 1) - 0.5) * wide + (r() - 0.5) * 0.12, z = r() * 0.3, s = 0.13 + r() * 0.13, h = 0.16 + r() * 0.18, c = choose(['#8a4d33', '#a5653f', '#5b6d74', '#d8d2c2', '#4b4a48'], r);
    kit.get('paint').colour(c).cylinder(x, 0, z, s * 0.72, s, h, 8, false).colour('#2b2019').cylinder(x, h - 0.04, z, s * 0.9, s * 0.88, 0.02, 7);
    const leaf = choose(['#3f5a2a', '#55702f', '#2f4a2c', '#6c7a3a'], r), kind = r(), b = kit.get('plaster').colour(leaf);
    if (kind < 0.4) for (let k = 0; k < 7; k++) { const a = r() * 6.28, t = 0.22 + r() * 0.3; b.bar([x, h, z], [x + Math.cos(a) * t * 0.55, h + t, z + Math.sin(a) * t * 0.55], 0.018, 3); }
    else { for (let k = 0; k < 4; k++) b.colour(leaf, 0.75 + r() * 0.5).sphere(x + (r() - 0.5) * s, h + s * (0.5 + r()), z + (r() - 0.5) * s, s * (0.55 + r() * 0.35), 5, 0.9); if (kind > 0.7) for (let k = 0; k < 6; k++) kit.get('paint').colour(choose(['#d8557a', '#ece9e2', '#e0a22c', '#8c5aa8'], r)).sphere(x + (r() - 0.5) * s * 2, h + s * (1 + r() * 0.9), z + (r() - 0.3) * s * 1.8, 0.035, 4); }
  }
}

/** Drinks machine: lit rows of cans behind a window, no names on it. */
export function vending(kit: Kit, r: Rnd, hue: string): void {
  const p = kit.get('paint'), g = kit.get('glow');
  p.colour('#3a3c40').box(0, 0, 0, 0.98, 0.09, 0.68).colour(hue).box(0, 0.09, -0.02, 1.0, 1.76, 0.66, 0.85, 1).colour('#d9d6cc').box(0, 1.85, -0.02, 1.02, 0.04, 0.7);
  p.colour('#e9e6dd').box(0, 0.86, 0.315, 0.9, 0.93, 0.03); g.colour('#f4f6ff', 1.5).box(0, 1.74, 0.335, 0.84, 0.03, 0.02);
  for (let row = 0; row < 3; row++) { g.colour('#e9eefc', 0.75).box(0, 0.93 + row * 0.27, 0.332, 0.82, 0.22, 0.012); for (let i = 0; i < 9; i++) g.colour(choose(['#b3261a', '#2a6a44', '#24528a', '#d9a21c', '#f1ece0', '#6a3520', '#d8557a'], r), 0.8).box(-0.36 + i * 0.09, 0.95 + row * 0.27, 0.35, 0.055, 0.15, 0.03); p.colour('#c9ced4').box(0, 0.915 + row * 0.27, 0.352, 0.84, 0.018, 0.04); }
  p.colour('#1a1c1f').box(0, 0.24, 0.32, 0.66, 0.24, 0.02).colour('#24282c').box(0.3, 0.6, 0.325, 0.2, 0.2, 0.02); g.colour('#54e08a', 1.6).box(0.3, 0.72, 0.34, 0.08, 0.03, 0.01);
  // Bin beside it.
  p.colour('#4f6a78').cylinder(0.78, 0, 0.05, 0.17, 0.19, 0.78, 9, false).colour('#dcd8ce').cylinder(0.78, 0.78, 0.05, 0.2, 0.15, 0.1, 9);
}

/** Town bicycle on its stand, along x. */
export function bicycle(kit: Kit, hue: string): void {
  const m = kit.get('metal'), p = kit.get('paint'), wheel = (x: number) => { const n = 14, q = (i: number, r: number, z: number): V3 => [x + Math.cos((i / n) * 6.2832) * r, 0.33 + Math.sin((i / n) * 6.2832) * r, z]; for (let i = 0; i < n; i++) { p.colour('#17181a').bar(q(i, 0.32, 0), q(i + 1, 0.32, 0), 0.018, 4); if (i % 2 === 0) m.colour('#b9bec4').bar([x, 0.33, 0], q(i, 0.31, 0), 0.004, 3); } };
  wheel(-0.52); wheel(0.52); p.colour(hue);
  const bb: V3 = [-0.06, 0.3, 0], seat: V3 = [-0.2, 0.78, 0], head: V3 = [0.36, 0.8, 0];
  p.bar(bb, seat, 0.017, 5).bar(bb, head, 0.02, 5).bar([-0.52, 0.33, 0], seat, 0.012, 4).bar([-0.52, 0.33, 0], bb, 0.012, 4).bar([0.52, 0.33, 0], [0.34, 0.92, 0], 0.016, 5).colour('#1b1c1e').box(-0.23, 0.84, 0, 0.24, 0.06, 0.15).box(-0.05, 0.42, 0, 0.42, 0.1, 0.02);
  m.colour('#c3c8cd').bar([0.34, 0.9, 0], [0.31, 1.0, 0], 0.012, 4).bar([0.31, 1.0, -0.25], [0.31, 1.0, 0.25], 0.012, 4).bar([-0.52, 0.33, 0.06], [-0.62, 0.0, 0.1], 0.012, 4);
  const b = kit.get('wood').colour('#a58a66'); b.box(0.56, 0.72, 0, 0.26, 0.2, 0.32, 0.6, 1); m.box(-0.55, 0.7, 0, 0.34, 0.015, 0.16);
}

/** Small delivery truck, 3.3 m long, nose towards +x. */
export function miniTruck(kit: Kit, r: Rnd, hue: string): void {
  const p = kit.get('paint'), g = kit.get('glass'), white = hue;
  p.colour('#1a1b1d').box(0, 0.3, 0, 3.0, 0.16, 1.2); for (const x of [-1.02, 0.98]) for (const z of [-0.58, 0.58]) { disc(p.colour('#141517'), 0, 0, 0, 0, 0); inside(kit, new Matrix4().makeRotationY(Math.PI / 2).setPosition(x, 0.27, z), () => { disc(kit.get('paint').colour('#141517'), 0, 0, 0, 0.27, 0.16, 14, 0.02); disc(kit.get('metal').colour('#a6abb0'), 0, 0, 0, 0.16, 0.17, 10); }); }
  // Cab: sloping screen, side windows, bumper, lamps.
  const h0 = 0.4, h1 = 1.0, h2 = 1.76, z0 = 0.7; p.colour(white).box(1.0, h0, 0, 1.26, h1 - h0, z0 * 2, 0.8, 1);
  for (const s of [-1, 1]) { faceOut(p, [0.42, h1, s * z0], [1.2, 0, 0], [0.0, h2 - h1, -s * 0.06], [0, 0, s], 1, 1); faceOut(g.colour('#1b242b'), [0.56, h1 + 0.06, s * (z0 + 0.004)], [0.78, 0, 0], [-0.08, h2 - h1 - 0.16, -s * 0.05], [0, 0, s]); g.colour('#22292f').box(1.42, 1.12, s * 0.84, 0.05, 0.22, 0.14); }
  faceOut(p.colour(white), [1.63, h1, -z0], [0, 0, z0 * 2], [-0.18, h2 - h1, 0], [1, 0.2, 0]); faceOut(g.colour('#1b242b'), [1.632, h1 + 0.05, -0.62], [0, 0, 1.24], [-0.155, h2 - h1 - 0.13, 0], [1, 0.2, 0]);
  p.colour(white).box(0.94, h2 - 0.01, 0, 1.06, 0.05, 1.32).box(0.40, h1, 0, 0.05, h2 - h1, 1.36).colour('#d9d6cd').box(1.66, 0.36, 0, 0.1, 0.18, 1.4); for (const s of [-1, 1]) { kit.get('glass').colour('#dfe6ea').box(1.64, 0.68, s * 0.52, 0.03, 0.15, 0.2); p.colour('#c96a1a').box(1.64, 0.68, s * 0.66, 0.03, 0.12, 0.06).colour('#8a1812').box(-1.66, 0.5, s * 0.6, 0.03, 0.1, 0.16); }
  // Bed with a load under rope.
  p.colour(white).box(-0.66, 0.56, 0, 1.96, 0.05, 1.42); for (const s of [-1, 1]) p.box(-0.66, 0.6, s * 0.7, 1.96, 0.28, 0.03, 0.85, 1); p.box(-1.63, 0.6, 0, 0.03, 0.28, 1.4);
  if (r() < 0.5) for (let i = 0; i < 6; i++) kit.get('wood').colour('#a07a4e', 0.8 + r() * 0.4).box(-1.2 + (i % 3) * 0.52, 0.61 + Math.floor(i / 3) * 0.3, (r() - 0.5) * 0.3, 0.48, 0.28, 0.9); else for (let i = 0; i < 9; i++) kit.get('plaster').colour(choose(['#6f8a3a', '#c98a2e', '#8f3a22'], r)).sphere(-1.3 + (i % 5) * 0.32, 0.74, (Math.floor(i / 5) - 0.5) * 0.5, 0.2, 6, 0.8);
}

/** Round traffic mirror on an orange post. */
export function cornerMirror(kit: Kit): void {
  kit.get('paint').colour('#d9661c').cylinder(0, -0.4, 0, 0.045, 0.045, 3.0, 8); inside(kit, new Matrix4().makeRotationX(-0.12).setPosition(0, 2.5, 0.08), () => { inside(kit, new Matrix4().makeRotationY(Math.PI / 2), () => { disc(kit.get('paint').colour('#d9661c'), 0.03, 0, 0, 0.38, 0.07, 18); disc(kit.get('glass').colour('#aebac4'), 0, 0, 0, 0.33, 0.12, 18, 0.03); }); });
}

export function bench(kit: Kit, long = 1.5): void {
  const w = kit.get('wood').colour('#7c5a3c'); for (let i = 0; i < 3; i++) w.box(0, 0.4, -0.13 + i * 0.13, long, 0.035, 0.11); for (const x of [-1, 1]) w.colour('#5a4230').box(x * long * 0.4, 0, 0, 0.06, 0.4, 0.34);
}

export function barrels(kit: Kit, r: Rnd): void {
  for (const [x, y] of [[-0.42, 0], [0, 0], [0.42, 0], [-0.21, 0.42], [0.21, 0.42], [0, 0.84]] as const) {
    kit.get('plaster').colour('#e6dcc3', 0.9 + r() * 0.15).cylinder(x, y, 0, 0.185, 0.2, 0.41, 9); const w = kit.get('wood').colour('#a5834f'); w.cylinder(x, y + 0.05, 0, 0.2, 0.2, 0.03, 9, false).cylinder(x, y + 0.33, 0, 0.21, 0.21, 0.03, 9, false);
    kit.get('paint').colour(choose(['#a3200f', '#1f3f63', '#1c1c1e'], r)).box(x, y + 0.13, 0.19, 0.17, 0.17, 0.03);
  }
}

/** Little wayside saint under a roof, with a red bib. */
export function waysideShrine(kit: Kit): void {
  const s = kit.get('stone').colour('#98948a'), w = kit.get('wood').colour(INK.timber);
  s.box(0, -0.3, 0, 1.3, 0.55, 1.0, 0.7, 1); for (const x of [-0.5, 0.5]) for (const z of [-0.34, 0.34]) w.box(x, 0.25, z, 0.08, 1.2, 0.08); w.box(0, 0.25, -0.36, 1.0, 1.2, 0.04, 0.6, 0.8); kit.get('tile').colour(INK.slate).gable(0, 1.45, 0, 1.6, 1.4, 0.45, 0.07);
  for (const x of [-0.24, 0.2]) { s.colour('#a5a197').cylinder(x, 0.25, 0, 0.13, 0.09, 0.42, 8).sphere(x, 0.78, 0, 0.1, 8, 1.15); kit.get('plaster').colour('#a81d12').cylinder(x, 0.5, 0.01, 0.15, 0.09, 0.16, 8, false); }
  kit.get('paint').colour('#7a8f86').cylinder(0.42, 0.25, 0.2, 0.04, 0.05, 0.13, 6); kit.get('plaster').colour('#cf6a86').sphere(0.42, 0.46, 0.2, 0.07, 5);
}

/** Rope of twisted straw with paper zigzags, between two points. */
export function sacredRope(kit: Kit, ex: Extras, a: V3, c: V3, drop: number, r: number, tags = 5): void {
  const b = kit.get('plaster').colour('#cdb67c'); sag(b, a, c, drop, r, 10); const at = (t: number): V3 => [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t - drop * 4 * t * (1 - t), a[2] + (c[2] - a[2]) * t];
  for (let i = 0; i < tags; i++) { const p = at((i + 0.5) / tags); ex.cloth.colour('#f2efe6'); let x = -0.05; for (let k = 0; k < 3; k++) { cloth(ex.cloth, [p[0] + x - 0.07, p[1] - r - k * 0.17, p[2] + 0.02], [p[0] + x + 0.07, p[1] - r - k * 0.17, p[2] + 0.02], 0.19, 1, 1, 0); x += 0.07; } b.colour('#cdb67c').cylinder(p[0] + 0.28, p[1] - r - 0.34, p[2], 0.07, 0.02, 0.34, 6); }
}
export { pose };
