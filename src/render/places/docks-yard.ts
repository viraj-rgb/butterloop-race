import { BufferAttribute, BufferGeometry, type Material, Mesh, MeshStandardMaterial, RepeatWrapping } from 'three';
import { mulberry32 } from '../../core/math.ts';
import type { Terrain } from '../../core/terrain.ts';
import type { Kit } from '../kit.ts';
import type { LightField } from '../light-field.ts';
import { fenceTexture } from '../signs.ts';
import { inside, pose, sag, type V3 } from './docks-chunks.ts';
import { container, lookOf } from './docks-containers.ts';
import { type Beams, type Halos, lamp } from './docks-lights.ts';
import { cone, ladder, put, railing, type Yard } from './docks-parts.ts';
import type { Box, Prop, Straddle } from './docks-plan.ts';
import { MAKERS, straddleCrane } from './docks-vehicles.ts';

/** Machines standing in the yard, floodlight masts, the rail siding and the fences of the docks. */

function mast(k: Kit, d: Kit): void {
  const m = k.get('metal').colour('#7d848a'), top = 29.6;
  k.get('concrete').colour('#86837c').cylinder(0, -0.5, 0, 1.0, 0.85, 1.1, 10); m.cylinder(0, 0, 0, 0.48, 0.2, 31, 10);
  // Crown: a railed platform with lamps looking both ways.
  m.cylinder(0, top - 0.6, 0, 1.5, 1.7, 0.16, 12); railing(d.get('metal').colour('#7d848a'), Array.from({ length: 9 }, (_, i): V3 => [Math.cos(i * 0.785) * 1.65, top - 0.44, Math.sin(i * 0.785) * 1.65]), 1, 2);
  for (const s of [-1, 1]) { m.box(0, top + 0.5, s * 0.55, 4.6, 0.14, 0.14).box(0, top - 0.2, s * 0.55, 4.6, 0.14, 0.14); for (let i = 0; i < 8; i++) { const x = -1.95 + (i % 4) * 1.3, y = i < 4 ? top - 0.1 : top + 0.6; k.get('paint').colour('#2a2c30').box(x, y, s * 0.8, 0.95, 0.56, 0.36); k.get('glow').colour('#f4f0e2', 3).box(x, y + 0.06, s * 0.99, 0.82, 0.44, 0.02); } }
  ladder(d.get('metal').colour('#6d7378'), [0.5, 0.4, 0], 28.4, [0, 0, 0.2], [1, 0, 0]); d.get('paint').colour('#c9a227').box(0, 0, 0.72, 0.6, 1.25, 0.35);
}

export function buildYard(yard: Yard, terrain: Terrain, props: readonly Prop[], rails: readonly Box[], cranes: readonly Straddle[], field: LightField, halos: Halos, beams: Beams): void {
  for (const p of props) put(yard, pose(p.x, p.y, p.z, p.yaw), (k, d, world) => {
    const r = mulberry32(p.seed);
    if (p.kind === 'mast') { mast(k, d); lamp(field, p.x, p.y + 30, p.z, 'led', 80, 78, 0.32); halos.add(p.x, p.y + 30, p.z, 4.5, '#f4f0e2', 0.6); beams.add(p.x, p.y + 29, p.z, 28, 22, '#e8eeff', 0.35); return; }
    MAKERS[p.kind](k, d, r);
    if (p.kind === 'lightTower') { const q = world(0, 6.9, -0.8), g = world(0, 6, -6); lamp(field, g[0], g[1], g[2], '#eef2ff', 16, 24, 0.1); halos.add(q[0], q[1], q[2], 2.6, '#f4f0e2', 0.7); beams.add(q[0], q[1], q[2], 6.6, 7, '#e8eeff', 0.35); }
    if (p.kind === 'hut') { const q = world(0, 2.2, -2.4); lamp(field, q[0], q[1], q[2], '#ffdca8', 7, 12); }
    if (p.kind === 'office') for (const x of [-2.4, 2.4]) { const q = world(x, 1.9, 1.4); lamp(field, q[0], q[1], q[2], '#ffd9a0', 4, 9); }
    if (p.kind === 'truck' && r() < 0.5) { const q = world(0, 0.9, -11); lamp(field, q[0], q[1], q[2], '#fff0d2', 6, 12); for (const x of [-0.95, 0.95]) { const h = world(x, 0.85, -8); halos.add(h[0], h[1], h[2], 0.9, '#fff0d2', 0.7); } }
    if (p.kind === 'forklift' || p.kind === 'stacker') { const q = world(p.kind === 'stacker' ? -0.55 : 0, p.kind === 'stacker' ? 4.3 : 2.2, 0.6); halos.add(q[0], q[1], q[2], 1.0, '#ff8a2a', 0.7); lamp(field, q[0], q[1] + 0.3, q[2], '#ff9a3a', 2.5, 7); }
    if (r() < 0.4) for (let i = 0; i < 3; i++) cone(d.get('paint'), (i - 1) * 1.1, 0, -p.hz - 0.5 - r());
  });
  for (const c of cranes) put(yard, pose(c.x, c.y, c.z, c.yaw), (k, d, world) => {
    straddleCrane(k, d, c.hx * 2 - 2.6, c.high, mulberry32(c.seed * 77));
    for (const x of [-3.2, 3.2]) { const q = world(x, c.high - 0.3, 0); lamp(field, q[0], q[1], q[2], '#eef2ff', 34, 34, 0.25); halos.add(q[0], q[1], q[2], 1.8, '#f4f0e2', 0.55); beams.add(q[0], q[1], q[2], c.high - 1, 7, '#e8eeff', 0.35); }
    const w = world(0, c.high + 3, 0); halos.add(w[0], w[1], w[2], 1.4, '#ff2a1a', 1.2);
  });
  // Rails on concrete sleepers in ballast, with a line of flat wagons on them.
  rails.forEach((b, i) => put(yard, pose(b.x, terrain.height(b.x, b.z), b.z, b.yaw), (k, d) => {
    k.get('concrete').colour('#4f4b45').box(0, -0.1, 0, 3.6, 0.15, 12); for (let j = 0; j < 20; j++) d.get('concrete').colour('#7b7770').box(0, 0.02, -5.7 + j * 0.6, 2.4, 0.1, 0.24);
    for (const x of [-0.72, 0.72]) k.get('metal').colour('#8f969c').box(x, 0.12, 0, 0.07, 0.15, 12).colour('#5a3c2a').box(x, 0.1, 0, 0.14, 0.04, 12);
    if (i % 7 === 6) { k.get('paint').colour('#c9a227').box(0, 0.7, 5, 2.4, 0.4, 0.3).colour('#1b1c1f').box(-0.8, 0.75, 4.75, 0.4, 0.3, 0.3).box(0.8, 0.75, 4.75, 0.4, 0.3, 0.3); return; }
    const p = k.get('paint'); p.colour('#5a3428').box(0, 0.92, 0, 0.5, 0.34, 11.6).colour('#4a3a33'); for (const x of [-1.15, 1.15]) p.box(x, 0.92, 0, 0.16, 0.34, 11.6); for (let z = -5; z <= 5; z += 2) p.box(0, 1.0, z, 2.4, 0.14, 0.2); for (const z of [-4.8, -3.4, 3.4, 4.8]) for (const x of [-0.72, 0.72]) k.get('metal').colour('#3a3633').bar([x - 0.06, 0.62, z], [x + 0.06, 0.62, z], 0.42, 12, true);
    for (const z of [-4.1, 4.1]) k.get('metal').colour('#2b2826').box(-1.0, 0.45, z, 0.14, 0.42, 2.0).box(1.0, 0.45, z, 0.14, 0.42, 2.0); for (const z of [-6, 6]) for (const x of [-0.85, 0.85]) d.get('metal').colour('#55514c').bar([x, 1.05, z - Math.sign(z) * 0.2], [x, 1.05, z + Math.sign(z) * 0.02], 0.13, 8);
    if (i % 5 !== 3) inside(k, pose(0, 1.27, 0), () => inside(d, pose(0, 1.27, 0), () => container(k, d, 12.19 - 0.6, lookOf(i * 31 + 7), 0, true)));
  }));
}

/** Chain-link with sagging mesh, leaning posts and barbed wire on top. One draw for the mesh. */
export function buildFence(yard: Yard, terrain: Terrain, runs: readonly (readonly V3[])[], tall = 2.4): Mesh {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [], r = mulberry32(6060), wide = 3, cut = 4;
  for (const line of runs) for (let j = 0; j + 1 < line.length; j++) {
    const a = line[j]!, b = line[j + 1]!, len = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(1, Math.ceil(len / wide));
    for (let i = 0; i < n; i++) {
      const at = (t: number): [number, number] => [a[0] + (b[0] - a[0]) * t, a[2] + (b[2] - a[2]) * t], [x0, z0] = at(i / n), [x1, z1] = at((i + 1) / n);
      if (terrain.ground(x0, z0).outside < 1 || terrain.ground(x1, z1).outside < 1) continue;
      const y0 = terrain.height(x0, z0), y1 = terrain.height(x1, z1), droop = 0.05 + r() * r() * 0.4, belly = (r() - 0.5) * 0.35, nx = -(z1 - z0) / (len / n), nz = (x1 - x0) / (len / n), o = pos.length / 3;
      for (let q = 0; q <= cut; q++) { const t = q / cut, s = 4 * t * (1 - t), x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t, y = y0 + (y1 - y0) * t; pos.push(x + nx * belly * s * 0.6, y + 0.04, z + nz * belly * s * 0.6, x + nx * belly * s, y + tall * 0.5, z + nz * belly * s, x, y + tall - droop * s, z); const u = (t * len) / n / 2; uv.push(u, 0, u, tall / 4, u, tall / 2); }
      for (let q = 0; q < cut; q++) for (const v of [0, 1]) { const p = o + q * 3 + v; idx.push(p, p + 3, p + 4, p, p + 4, p + 1); }
      const m = yard.big.kit(x0, z0).get('metal').colour('#8b9196'), lean = (r() - 0.5) * 0.12, f = yard.fine.kit(x0, z0).get('metal').colour('#8b9196'); m.bar([x0, y0, z0], [x0 + lean, y0 + tall + 0.05, z0], 0.04, 5).bar([x0 + lean, y0 + tall, z0], [x0 + lean + nx * 0.3, y0 + tall + 0.35, z0 + nz * 0.3], 0.03, 4);
      for (const h of [0.06, 0.2, 0.34]) sag(f, [x0 + nx * h * 0.85, y0 + tall + h, z0 + nz * h * 0.85], [x1 + nx * h * 0.85, y1 + tall + h, z1 + nz * h * 0.85], droop * 0.4, 0.009, 3); sag(f, [x0, y0 + tall, z0], [x1, y1 + tall, z1], droop, 0.012, 4);
    }
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(Float32Array.from(pos), 3)); g.setAttribute('uv', new BufferAttribute(Float32Array.from(uv), 2)); g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere();
  const tex = fenceTexture(); tex.wrapS = tex.wrapT = RepeatWrapping;
  const mat: Material = new MeshStandardMaterial({ map: tex, alphaTest: 0.35, side: 2, metalness: 0.6, roughness: 0.5 });
  const m = new Mesh(g, mat); m.matrixAutoUpdate = false; return m;
}
