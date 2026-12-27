import type { BufferGeometry } from 'three';
import { MeshBuilder } from '../mesh-builder.ts';

/**
 * Plain old cars, invented shapes, about 80 triangles each. Origin on the ground under the
 * middle of the car, length along z, roof at `CAR_TOP`. Body vertices are white so an instance
 * colour paints them; glass, tyres and trim are dark and only take a tint.
 */

export const CAR_TOP = 1.0;
export const CAR_KINDS = 3;

/** 0 a boxy saloon, 1 a short hatchback, 2 a pickup with a cab and a bed. */
export function carGeometry(kind: number, length = 4.4): BufferGeometry {
  const b = new MeshBuilder(), L = length, W = 1.72, T = CAR_TOP;
  const body = () => b.colour('#ffffff'), dark = () => b.colour('#1a1c1f'), glass = () => b.colour('#5d717e');
  dark();
  // One box per axle pokes out either side and reads as a pair of wheels.
  for (const z of [-L * 0.33, L * 0.33]) b.box(0, 0, z, W + 0.06, 0.56, 0.6);
  body();
  if (kind === 0) {
    b.box(0, 0.22, 0, W, 0.46, L);
    glass(); b.quad([-W / 2 + 0.08, 0.68, 0.75], [W / 2 - 0.08, 0.68, 0.75], [W / 2 - 0.14, T, 0.1], [-W / 2 + 0.14, T, 0.1]);
    b.quad([W / 2 - 0.08, 0.68, -1.05], [-W / 2 + 0.08, 0.68, -1.05], [-W / 2 + 0.14, T, -0.6], [W / 2 - 0.14, T, -0.6]);
    for (const s of [-1, 1]) { const x0 = s * (W / 2 - 0.08), x1 = s * (W / 2 - 0.14); if (s > 0) b.quad([x0, 0.68, 0.75], [x0, 0.68, -1.05], [x1, T, -0.6], [x1, T, 0.1]); else b.quad([x0, 0.68, -1.05], [x0, 0.68, 0.75], [x1, T, 0.1], [x1, T, -0.6]); }
    body(); b.box(0, T - 0.02, -0.25, W - 0.28, 0.04, 0.7);
  } else if (kind === 1) {
    b.box(0, 0.22, 0.15, W, 0.46, L * 0.86);
    glass(); b.box(0, 0.68, -0.35, W - 0.16, T - 0.7, 1.9);
    body(); b.box(0, T - 0.02, -0.35, W - 0.12, 0.05, 1.95);
  } else {
    b.box(0, 0.22, 0, W, 0.5, L);
    glass(); b.box(0, 0.72, 0.55, W - 0.14, T - 0.74, 1.2);
    body(); b.box(0, T - 0.04, 0.55, W - 0.1, 0.06, 1.25);
    b.box(-W / 2 + 0.05, 0.72, -1.15, 0.1, 0.22, 1.9).box(W / 2 - 0.05, 0.72, -1.15, 0.1, 0.22, 1.9).box(0, 0.72, -L / 2 + 0.05, W, 0.22, 0.1);
  }
  // Lamps, flat on the ends.
  const lamp = (x: number, z: number, s: number) => b.quad([x - 0.15 * s, 0.36, z], [x + 0.15 * s, 0.36, z], [x + 0.15 * s, 0.5, z], [x - 0.15 * s, 0.5, z]);
  b.colour('#f2efe6', 1.2); for (const x of [-W / 2 + 0.3, W / 2 - 0.3]) lamp(x, (kind === 1 ? 0.15 + L * 0.43 : L / 2) + 0.01, 1);
  b.colour('#8a1810'); const rear = kind === 1 ? -L * 0.43 + 0.15 - 0.01 : -L / 2 - 0.01; for (const x of [-W / 2 + 0.3, W / 2 - 0.3]) lamp(x, rear, -1);
  return b.build();
}

/** Faded, rusty colours for scrap cars; brighter ones for the car park. */
export const SCRAP_COLOURS = ['#7c2a1e', '#43566b', '#6d6a4a', '#8c7a5e', '#3f4a3a', '#9a9387', '#5a3a2e', '#2f3a48', '#a0622e', '#55524c'];
export const PARKED_COLOURS = ['#e9e7e1', '#1b1c20', '#9aa0a6', '#b3260f', '#24486f', '#c9c4b6', '#3f4a3a', '#5a86a8', '#d79a34', '#ffffff', '#4a4d52', '#7c1a0c'];
