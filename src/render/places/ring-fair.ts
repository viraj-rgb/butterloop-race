import { Color, DynamicDrawUsage, Group, InstancedMesh, Matrix4 } from 'three';
import { mulberry32 } from '../../core/math.ts';
import type { Terrain } from '../../core/terrain.ts';
import { mood } from '../environment.ts';
import { Kit, type KitMaterials } from '../kit.ts';
import { MeshBuilder } from '../mesh-builder.ts';
import type { Cast } from './ring-cast.ts';
import { bunting, stall, toilets } from './ring-hills.ts';
import { at, type Chunks, type V3 } from './ring-kit.ts';
import { inside } from './ring-props.ts';

/** The fun fair in the infield: a big wheel that turns, a carousel, a swing tower, a slide and stalls between them. */

const GAY = ['#b3260f', '#e9e5da', '#d9b53a', '#24486f', '#2f6148', '#d65514'] as const;
const R = 30, N = 28, HUB = R + 5.5, YAW = 0.55;

/** The legs stay put, the wheel turns and its cabins hang level. */
export class BigWheel {
  readonly live = new Group();
  private readonly wheel: Group; private readonly cabins: InstancedMesh; private readonly m = new Matrix4(); private readonly hub: V3;
  constructor(terrain: Terrain, x: number, z: number, mats: KitMaterials, still: Kit) {
    const y = terrain.height(x, z), spin = new Kit(), dark = (mood.lamps ?? 0) >= 0.4, bulbs = dark ? 4.5 : 0.5, bulb = dark ? 0.34 : 0.16; this.hub = [x, y + HUB, z];
    still.at(at(x, y, z, YAW), () => {
      const t = still.get('metal'), con = still.get('concrete'), p = still.get('paint');
      for (const e of [-1, 1]) { t.colour('#e2e5e7'); for (const f of [-1, 1]) t.bar([f * 15, -0.2, e * 7.5], [f * 0.6, HUB, e * 2.9], 0.46, 12); t.bar([-7.6, HUB * 0.5, e * 5.2], [7.6, HUB * 0.5, e * 5.2], 0.2, 8).bar([0, -0.2, e * 13], [0, HUB, e * 3], 0.3, 10); for (const f of [-15, 15]) { con.colour('#b2ada2').cylinder(f, -1, e * 7.5, 1.7, 1.6, 1.5, 14); p.colour('#5a5f65').cylinder(f, 0.5, e * 7.5, 0.8, 0.7, 0.2, 14); } }
      t.colour('#c4c9cd').bar([0, HUB, -3.4], [0, HUB, 3.4], 0.75, 16);
      con.colour('#b2ada2').box(0, -0.8, 0, 22, 1.2, 10, 0.6, 1); p.colour('#8d7a63').box(0, 0.4, 0, 20, 0.5, 5.4); for (const f of [-1, 1]) for (let q = 0; q <= 14; q++) if (Math.abs(q - 7) > 1) t.colour('#d5d9dc').box(-10 + (q * 20) / 14, 0.9, f * 2.7, 0.06, 1.1, 0.06); for (const f of [-1, 1]) t.bar([-10, 2.0, f * 2.7], [-1.8, 2.0, f * 2.7], 0.04, 5).bar([1.8, 2.0, f * 2.7], [10, 2.0, f * 2.7], 0.04, 5);
      p.colour('#a3240f').box(8.4, 0.9, 4.4, 3, 2.5, 2.4, 0.8, 1).colour('#e9e5da').gable(8.4, 3.4, 4.4, 3.6, 3.0, 0.9, 0.1); still.get('glass').colour('#33414d').box(8.4, 1.9, 5.62, 2.2, 0.9, 0.03);
    });
    spin.at(new Matrix4(), () => {
      const t = spin.get('metal').colour('#eceeef'), p = spin.get('paint'), g = spin.get('glow'), on = (a: number, r: number, z: number): V3 => [Math.cos(a) * r, Math.sin(a) * r, z];
      const ring = (r: number, z: number, w: number, seg: number): void => { for (let i = 0; i < 56; i++) t.bar(on((i / 56) * 6.28319, r, z), on(((i + 1) / 56) * 6.28319, r, z), w, seg); };
      for (const z of [-1.7, 1.7]) { ring(R, z, 0.17, 7); ring(R - 1.9, z, 0.11, 5); for (let i = 0; i < N; i++) { const a = (i / N) * 6.28319, b = ((i + 0.5) / N) * 6.28319, c = ((i + 1) / N) * 6.28319; t.bar(on(a + 0.05, 1.5, z * 1.5), on(a, R, z), 0.045, 4).bar(on(a, R - 1.9, z), on(b, R, z), 0.05, 4).bar(on(b, R, z), on(c, R - 1.9, z), 0.05, 4); for (let q = 0; q < 3; q++) g.colour(GAY[(i + q) % 3]!, bulbs).box(...on(a + (q * 0.3333 * 6.28319) / N, R + 0.2, z * 1.12), bulb, bulb, 0.08); if (dark) for (let q = 1; q < 9; q++) g.colour(i % 2 ? '#ffb469' : '#7fc4ff', 3).box(...on(a, q * 3.2, z), 0.2, 0.2, 0.1); } }
      for (let i = 0; i < N; i++) { const a = (i / N) * 6.28319; t.bar(on(a, R, -1.7), on(a, R, 1.7), 0.08, 5).bar(on(a, R - 1.9, -1.7), on(a, R - 1.9, 1.7), 0.05, 4); }
      for (const z of [-2.75, 2.75]) p.colour('#a3240f').bar([0, 0, z - 0.2], [0, 0, z + 0.2], 2.0, 24); p.colour('#e9e5da').bar([0, 0, -3], [0, 0, 3], 1.25, 20);
    });
    this.wheel = spin.build(mats, { shadow: true }); this.wheel.position.set(...this.hub); this.wheel.rotation.y = YAW;
    // One drawing for a cabin: the white parts take its own colour, glass and hanger stay dark.
    const cab = new MeshBuilder(); cab.colour('#ffffff'); for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.28319 + 0.39, b = ((i + 1) / 8) * 6.28319 + 0.39, q = (t: number, r: number, h: number): V3 => [Math.cos(t) * r, h, Math.sin(t) * r]; const band = (r0: number, h0: number, r1: number, h1: number, c: string): void => { cab.colour(c).quad(q(b, r0, h0), q(a, r0, h0), q(a, r1, h1), q(b, r1, h1)); }; band(0.75, -3.5, 1.2, -3.15, '#ffffff'); band(1.2, -3.15, 1.24, -2.45, '#ffffff'); band(1.24, -2.45, 1.16, -1.45, '#1f2a33'); band(1.25, -1.45, 1.1, -1.2, '#ffffff'); band(1.1, -1.2, 0.05, -0.95, '#ffffff'); cab.colour('#d9dcdd').bar(q(a, 1.24, -2.45), q(a, 1.17, -1.45), 0.04, 4); }
    cab.colour('#9aa0a6').bar([0, -1.0, 0], [0, 0, 0], 0.07, 6).bar([0, 0, -1.7], [0, 0, 1.7], 0.06, 5);
    this.cabins = new InstancedMesh(cab.build(), mats.paint, N); this.cabins.instanceMatrix.setUsage(DynamicDrawUsage); for (let i = 0; i < N; i++) this.cabins.setColorAt(i, new Color(GAY[i % 6]!)); this.cabins.frustumCulled = false; this.cabins.castShadow = true; this.live.add(this.wheel, this.cabins); this.update(0);
  }
  update(time: number): void {
    const a = (time * 0.035) % 6.28319, c = Math.cos(YAW), s = Math.sin(YAW), { hub, m } = this; this.wheel.rotation.z = a;
    for (let i = 0; i < N; i++) { const t = a + (i / N) * 6.28319, u = Math.cos(t) * R; m.makeRotationY(YAW).setPosition(hub[0] + u * c, hub[1] + Math.sin(t) * R, hub[2] - u * s); this.cabins.setMatrixAt(i, m); }
    this.cabins.instanceMatrix.needsUpdate = true;
  }
}

/** Everything round the wheel, on trodden ground. */
export function buildFair(terrain: Terrain, x: number, z: number, chunks: Chunks, cast: Cast): void {
  const kit = chunks.kit(x, z), rnd = mulberry32(6), id = new Matrix4(), put = (dx: number, dz: number, yaw: number, fn: () => void): void => inside(kit, id, x + dx, terrain.height(x + dx, z + dz), z + dz, yaw, fn), p = kit.get('paint'), t = kit.get('metal'), g = kit.get('glow');
  put(-34, 14, 0, () => { // carousel
    const n = 16; p.colour('#8d7a63').cylinder(0, -0.6, 0, 6.6, 6.6, 1.2, 24).colour('#e9e5da').cylinder(0, 0.6, 0, 1.6, 1.6, 4.2, 16); t.colour('#d9b53a').cylinder(0, 7.4, 0, 0.25, 0.02, 1.2, 8);
    for (let i = 0; i < n; i++) { const a = (i / n) * 6.28319, b = ((i + 1) / n) * 6.28319, q = (u: number, r: number, h: number): V3 => [Math.cos(u) * r, h, Math.sin(u) * r]; p.colour(i % 2 ? '#a3240f' : '#e9e5da').quad(q(b, 6.8, 4.7), q(a, 6.8, 4.7), q(a, 0.2, 7.5), q(b, 0.2, 7.5)).quad(q(b, 6.85, 4.0), q(a, 6.85, 4.0), q(a, 6.85, 4.72), q(b, 6.85, 4.72)).colour('#c9b98f').quad(q(a, 6.8, 4.65), q(b, 6.8, 4.65), q(b, 1.5, 4.8), q(a, 1.5, 4.8)); t.colour('#d9b53a').bar(q(a, 4.9, 0.6), q(a, 4.9, 4.7), 0.04, 5); g.colour('#ffd9a0', 1).box(...q(a, 6.92, 4.3), 0.16, 0.16, 0.16);
      const h = 1.3 + Math.sin(i * 2.2) * 0.35, c = q(a, 4.9, h), f: V3 = [-Math.sin(a), 0, Math.cos(a)]; p.colour(['#e9e5da', '#6d4a30', '#1f2125'][i % 3]!).bar([c[0] - f[0] * 0.5, c[1], c[2] - f[2] * 0.5], [c[0] + f[0] * 0.5, c[1] + 0.05, c[2] + f[2] * 0.5], 0.23, 7).bar([c[0] + f[0] * 0.45, c[1] + 0.05, c[2] + f[2] * 0.45], [c[0] + f[0] * 0.85, c[1] + 0.65, c[2] + f[2] * 0.85], 0.13, 6).bar([c[0] + f[0] * 0.8, c[1] + 0.65, c[2] + f[2] * 0.8], [c[0] + f[0] * 1.15, c[1] + 0.5, c[2] + f[2] * 1.15], 0.1, 6); for (const e of [-0.4, 0.42]) p.bar([c[0] + f[0] * e, c[1], c[2] + f[2] * e], [c[0] + f[0] * (e + 0.25), c[1] - 0.6, c[2] + f[2] * (e + 0.25)], 0.06, 4); }
  });
  put(30, -26, 0, () => { // tower with chairs flying out on chains
    p.colour('#24486f').cylinder(0, -0.5, 0, 3.4, 3.2, 1.2, 18); for (let q = 0; q < 14; q++) p.colour(q % 2 ? '#e9e5da' : '#a3240f').cylinder(0, 0.7 + q * 1.6, 0, 0.8, 0.8, 1.6, 12, false); p.colour('#d9b53a').cylinder(0, 20.5, 0, 1.2, 4.4, 1.6, 20).colour('#a3240f').cylinder(0, 22.1, 0, 4.4, 0.3, 2.0, 20);
    for (let i = 0; i < 20; i++) { const a = (i / 20) * 6.28319, u: V3 = [Math.cos(a) * 4.2, 21.6, Math.sin(a) * 4.2], w: V3 = [Math.cos(a) * 8.0, 16.4, Math.sin(a) * 8.0]; t.colour('#b9bec3').bar(u, w, 0.02, 3); p.colour(GAY[i % 6]!).box(w[0], w[1] - 0.3, w[2], 0.5, 0.5, 0.5).colour('#2c3a55').box(w[0], w[1] + 0.15, w[2], 0.36, 0.6, 0.3).colour('#b98a6a').sphere(w[0], w[1] + 0.88, w[2], 0.13, 6); g.colour('#ffd9a0', 0.9).box(...([Math.cos(a) * 4.45, 21.9, Math.sin(a) * 4.45] as V3), 0.18, 0.18, 0.18); }
  });
  put(-30, -24, 0.5, () => { // helter skelter
    for (let q = 0; q < 10; q++) p.colour(q % 2 ? '#d9b53a' : '#24486f').cylinder(0, -0.3 + q * 1.25, 0, 2.6 - q * 0.11, 2.49 - q * 0.11, 1.25, 16, false); p.colour('#a3240f').cylinder(0, 14.0, 0, 2.2, 0.05, 2.6, 16); for (let q = 0; q < 6; q++) t.colour('#e9e5da').cylinder(Math.cos(q * 1.047) * 1.4, 12.2, Math.sin(q * 1.047) * 1.4, 0.07, 0.07, 1.8, 5);
    let a0: V3 | null = null, b0: V3 | null = null; for (let q = 0; q <= 60; q++) { const a = q * 0.36, h = 11.6 * (1 - q / 60) + 0.35, r = 2.75 - (h / 12.5) * 1.05, c: V3 = [Math.cos(a) * r, h, Math.sin(a) * r], d: V3 = [Math.cos(a) * (r + 1.0), h + 0.12, Math.sin(a) * (r + 1.0)]; if (a0 && b0) { p.colour('#c8341c').quad(a0, c, d, b0).quad(b0, d, c, a0); const e: V3 = [d[0] * 1.02, d[1] + 0.4, d[2] * 1.02], f: V3 = [b0[0] * 1.02, b0[1] + 0.4, b0[2] * 1.02]; p.colour('#e9e5da').quad(b0, d, e, f).quad(d, b0, f, e); } a0 = c; b0 = d; }
  });
  const corners: readonly (readonly [number, number])[] = [[-46, -4], [-22, 32], [4, 34], [26, 26], [44, 2], [14, -36], [-12, -40]]; let last: V3 | null = null;
  corners.forEach(([dx, dz], i) => { const yaw = Math.atan2(-dx, -dz); put(dx, dz, yaw, () => stall(kit, GAY[(i * 2) % 6]!, i)); put(dx * 0.86 + 5, dz * 0.86, yaw + 0.3, () => stall(kit, GAY[(i * 2 + 3) % 6]!, i + 3)); const h = terrain.height(x + dx * 0.72, z + dz * 0.72), top: V3 = [x + dx * 0.72, h + 5, z + dz * 0.72]; kit.at(id, () => { t.colour('#d3cfc4').bar([top[0], h - 0.5, top[2]], top, 0.06, 6); g.colour('#ffe0b0', 1.1).sphere(top[0], top[1] + 0.12, top[2], 0.16, 6); if (last) bunting(kit, last, top, 1.4, i); }); last = top; });
  put(50, 24, -1.2, () => toilets(kit, 6));
  for (let q = 0; q < 170; q++) { const a = rnd() * 6.28, r = 9 + rnd() * 36, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r; if (Math.hypot(px - x + 34, pz - z - 14) < 8 || Math.hypot(px - x - 30, pz - z + 26) < 5) continue; cast.add(id, px, terrain.height(px, pz), pz, rnd() * 6.28, rnd() < 0.55 ? 'walk' : (['stand', 'phone', 'hips', 'fold', 'wave'] as const)[Math.floor(rnd() * 5)]!); }
}
