import { BufferAttribute, BufferGeometry, DoubleSide, Group, InstancedBufferAttribute, InstancedMesh, type Material, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, type BufferAttribute as Attr } from 'three';
import type { Terrain } from '../../core/terrain.ts';
import type { MeshAsset } from '../assets.ts';
import { crowdTime } from '../buildings.ts';
import { mood } from '../environment.ts';
import type { Kit } from '../kit.ts';
import { MeshBuilder } from '../mesh-builder.ts';
import { patchMaterial } from '../shader-chunks.ts';
import { carPaint } from './ring-cars.ts';
import { face } from './ring-grandstand.ts';
import { at, type Atlas, type Printed, type V3 } from './ring-kit.ts';

/** Overhead: the television helicopter following the race, a small airship, and birds turning over the infield. */

/** Cross-section radius of the airship along its length, t from tail 0 to nose 1. */
const hull = (t: number): number => 5.4 * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(t - 0.58) / (t > 0.58 ? 0.42 : 0.58), 2.1)), 0.62);

function airship(atlas: Atlas): { body: BufferGeometry; print: BufferGeometry } {
  const b = new MeshBuilder(), L = 44, seg = 24, rings = 26, p = (i: number, j: number, grow = 0): V3 => { const t = i / rings, a = (j / seg) * 6.28319, r = Math.max(0.02, hull(t) + grow); return [Math.cos(a) * r, Math.sin(a) * r, (t - 0.5) * L]; };
  const nor = (i: number, j: number): V3 => { const a = (j / seg) * 6.28319, k = (hull(Math.min(1, (i + 0.6) / rings)) - hull(Math.max(0, (i - 0.6) / rings))) / ((1.2 / rings) * L), l = Math.hypot(1, k); return [Math.cos(a) / l, Math.sin(a) / l, -k / l]; };
  const ids: number[][] = []; for (let i = 0; i <= rings; i++) { const row: number[] = []; for (let j = 0; j <= seg; j++) { const low = Math.sin((j / seg) * 6.28319) < -0.35, nose = i > rings - 3; b.colour(nose ? '#c9ced2' : low ? '#a3240f' : '#ece9e1', j % 2 ? 1 : 0.955); row.push(b.vertex(p(i, j), nor(i, j), i, j)); } ids.push(row); }
  for (let i = 0; i < rings; i++) for (let j = 0; j < seg; j++) { const a = ids[i]![j]!, c = ids[i]![j + 1]!, d = ids[i + 1]![j + 1]!, e = ids[i + 1]![j]!; b.tri(a, c, d); b.tri(a, d, e); }
  for (let q = 0; q < 4; q++) { const a = q * 1.5708 + 0.7854, c = Math.cos(a), s = Math.sin(a), pt = (r: number, z: number): V3 => [c * r, s * r, z], n: V3 = [-s, c, 0], m: V3 = [s, -c, 0]; for (const [w, k] of [[n, 0.14], [m, -0.14]] as const) { const o = (v: V3): V3 => [v[0] + n[0] * k, v[1] + n[1] * k, v[2]]; b.colour('#a3240f'); face(b, o(pt(2.6, -14)), o(pt(6.6, -19)), o(pt(6.6, -21.8)), o(pt(1.6, -20.4)), w); b.colour('#ece9e1'); face(b, o(pt(3.2, -20.5)), o(pt(6.5, -21.9)), o(pt(6.4, -23.4)), o(pt(3.0, -22.4)), w); } }
  b.colour('#d8d5cb').box(0, -7.0, 2.6, 1.9, 1.7, 6.4, 0.8, 1).colour('#1f2a33').box(0, -6.35, 2.8, 1.94, 0.75, 5.6).colour('#d8d5cb'); for (let q = 0; q < 6; q++) b.box(0, -6.4, 0.2 + q * 1.04, 1.97, 0.85, 0.07); b.colour('#3b4046').box(0, -7.1, 2.6, 1.2, 0.12, 5); for (const e of [-1, 1]) { b.colour('#d8d5cb').bar([e * 0.9, -6.2, 0.6], [e * 2.4, -6.0, 0.4], 0.09, 5).colour('#3b4046').bar([e * 2.4, -6.0, -0.6], [e * 2.4, -6.0, 1.1], 0.36, 9); }
  // Lettering follows the curve of the envelope on both sides.
  const k = new MeshBuilder(), [u0, v0, u1, v1] = atlas.row('KAMOME AIR'); k.colour('#ffffff');
  for (const e of [1, -1]) { const nu = 14, nv = 3, grid: number[][] = []; for (let j = 0; j <= nv; j++) { const row: number[] = []; for (let i = 0; i <= nu; i++) { const t = 0.36 + (i / nu) * 0.46, up = -0.24 + (j / nv) * 0.48, r = hull(t) + 0.05, u = (e > 0 ? 1 - i / nu : i / nu) * 0.62 + 0.19; row.push(k.vertex([e * Math.cos(up) * r, Math.sin(up) * r, (t - 0.5) * L], [e * Math.cos(up), Math.sin(up), 0], u0 + (u1 - u0) * u, v0 + (v1 - v0) * (j / nv))); } grid.push(row); } for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = grid[j]![i]!, c = grid[j]![i + 1]!, d = grid[j + 1]![i + 1]!, f = grid[j + 1]![i]!; if (e > 0) { k.tri(a, d, c); k.tri(a, f, d); } else { k.tri(a, c, d); k.tri(a, d, f); } } }
  return { body: b.build(), print: k.build() };
}

function birds(cx: number, cy: number, cz: number, n: number): InstancedMesh {
  const g = new BufferGeometry(), v = [0, 0, 0.32, -0.62, 0.02, -0.02, 0, 0, -0.2, 0, 0, 0.32, 0, 0, -0.2, 0.62, 0.02, -0.02, 0, 0.01, -0.2, -0.09, 0, -0.42, 0.09, 0, -0.42]; g.setAttribute('position', new BufferAttribute(Float32Array.from(v), 3)); g.setAttribute('normal', new BufferAttribute(Float32Array.from(v.map((_, i) => (i % 3 === 1 ? 1 : 0))), 3));
  const mat = patchMaterial(new MeshStandardMaterial({ color: '#25262a', roughness: 1, side: DoubleSide }), {
    sheltered: true, key: 'ring-birds', uniforms: { uT: crowdTime }, vertexPars: 'uniform float uT; attribute vec4 aBird;',
    vertex: [['begin_vertex', `#self
      { float a = uT * (0.10 + 0.05 * aBird.y) + aBird.x * 6.2832, r = 26.0 + 60.0 * aBird.y + 9.0 * sin(uT * 0.21 + aBird.z * 12.0), glide = smoothstep(-0.2, 0.5, sin(uT * 0.6 + aBird.w * 20.0));
        transformed.y += abs(transformed.x) * (0.12 + sin(uT * (9.0 + 3.0 * aBird.z) + aBird.w * 30.0) * 0.75 * glide); transformed.xy = mat2(0.92, -0.38, 0.38, 0.92) * transformed.xy;
        float c = cos(-a), s = sin(-a); transformed.xz = vec2(c * transformed.x + s * transformed.z, -s * transformed.x + c * transformed.z);
        transformed += vec3(cos(a) * r, 14.0 * aBird.z + 3.0 * sin(uT * 0.3 + aBird.w * 9.0), sin(a) * r); }`]],
  });
  const m = new InstancedMesh(g, mat, n), info = new Float32Array(n * 4); for (let i = 0; i < n; i++) { m.setMatrixAt(i, at(cx, cy, cz, 0)); info.set([(i * 0.618) % 1, (i * 0.414) % 1, (i * 0.732) % 1, (i * 0.236) % 1], i * 4); }
  g.setAttribute('aBird', new InstancedBufferAttribute(info, 4)); m.frustumCulled = false; m.matrixAutoUpdate = false; return m;
}

export class RingSky {
  readonly group = new Group();
  private readonly heli = new Group(); private readonly rotor: Mesh; private readonly tail: Mesh; private readonly ship = new Group();
  constructor(models: Map<string, MeshAsset>, printed: Printed, paint: Material) {
    const src = models.get('heli_0')!.geometry.clone(), look = src.getAttribute('_look') as Attr | undefined; if (look) { src.setAttribute('aLook', look); src.deleteAttribute('_look'); }
    const body = new Mesh(src, carPaint()), blade = new MeshBuilder(); blade.colour('#17181b'); for (let q = 0; q < 4; q++) { const a = q * 1.5708, c = Math.cos(a), s = Math.sin(a); blade.bar([c * 0.3, 0, s * 0.3], [c * 5.0, 0.06, s * 5.0], 0.07, 4); } blade.colour('#8d949a').cylinder(0, -0.35, 0, 0.12, 0.12, 0.5, 8);
    const small = new MeshBuilder(); small.colour('#17181b'); for (let q = 0; q < 3; q++) { const a = q * 2.0944; small.bar([0, 0, 0], [0, Math.cos(a) * 0.85, Math.sin(a) * 0.85], 0.045, 4); }
    this.rotor = new Mesh(blade.build(), paint); this.tail = new Mesh(small.build(), paint);
    src.computeBoundingBox(); const box = src.boundingBox!; this.rotor.position.set(0, box.max.y + 0.08, 0.2); this.tail.position.set(0.24, box.max.y - 0.85, box.min.z + 0.55);
    // What the eye sees of the spinning blades: a faint disc.
    const disc = new MeshBuilder(); disc.colour('#ffffff').cylinder(0, 0.02, 0, 5.0, 5.0, 0.01, 32); const blur = new Mesh(disc.build(), new MeshBasicMaterial({ color: '#20242a', transparent: true, opacity: 0.13, depthWrite: false, side: DoubleSide })); this.rotor.add(blur);
    this.heli.add(body, this.rotor, this.tail);
    const craft = airship(printed.atlas); this.ship.add(new Mesh(craft.body, paint), new Mesh(craft.print, printed.sign)); if ((mood.lamps ?? 0) >= 0.4) { const lamp = new MeshBuilder(); lamp.colour('#ff3a20').sphere(0, -7.3, 5, 0.25, 6).colour('#fff2da').sphere(0, 5.8, -4, 0.25, 6); this.ship.add(new Mesh(lamp.build(), new MeshBasicMaterial({ vertexColors: true }))); }
    this.group.add(this.heli, this.ship, birds(300, 46, 120, 46), birds(-30, 60, -330, 30)); for (const o of [this.heli, this.ship]) o.traverse((x) => { x.frustumCulled = false; });
    this.update(0);
  }
  update(time: number): void {
    // The helicopter sweeps round the infield, leaning into its turn; the airship wanders.
    const a = time * 0.055, x = 420 + Math.cos(a) * 400, z = 40 + Math.sin(a) * 440, dx = -Math.sin(a) * 400, dz = Math.cos(a) * 440; this.heli.position.set(x, 92 + Math.sin(time * 0.17) * 9, z); this.heli.rotation.set(0.12, Math.atan2(dx, dz), -0.16, 'YXZ'); this.rotor.rotation.y = (time * 31) % 6.28319; this.tail.rotation.x = (time * 53) % 6.28319;
    const b = time * 0.006 + 2.2; this.ship.position.set(330 + Math.cos(b) * 430, 150 + Math.sin(time * 0.05) * 4, -60 + Math.sin(b) * 420); this.ship.rotation.set(Math.sin(time * 0.11) * 0.02 - 0.03, Math.atan2(-Math.sin(b) * 430, Math.cos(b) * 420), Math.sin(time * 0.09) * 0.02, 'YXZ');
  }
}

/** A town climbing the hill beyond the first corner, a white castle keep above it, and wind turbines along the western ridge. */
export function buildTown(terrain: Terrain, kit: Kit): void {
  let seed = 11; const rnd = (): number => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }, ground = (x: number, z: number): number => terrain.natural(x, z);
  const dark = (mood.lamps ?? 0) >= 0.4, gain = dark ? 3.2 : 0.35, big = dark ? 1.5 : 1;
  const walls = ['#d8d2c4', '#c9bfa9', '#e2ddd0', '#b9b3a6', '#cdbb9c', '#a9b0b2'], roofs = ['#4b4f57', '#6d4334', '#3f4a55', '#5b5f63', '#7c4a36'];
  const plots: [number, number, number][] = [];
  for (let i = 0; i < 330; i++) {
    const u = rnd(), w = rnd(), x = -190 + u * 620, z = -712 - w * w * 330 - rnd() * 14, h = ground(x, z), tall = rnd() < 0.2, W = tall ? 13 + rnd() * 8 : 7 + rnd() * 4, D = tall ? 11 + rnd() * 4 : 6.5 + rnd() * 3, floors = tall ? 4 + Math.floor(rnd() * 5) : 2, H = floors * 3, size = Math.hypot(W, D) / 2 + 1;
    if (plots.some(([px, pz, r]) => Math.hypot(px - x, pz - z) < r + size) || Math.hypot(x - 40, z + 1085) < 62) continue; plots.push([x, z, size]);
    kit.at(at(x, h, z, (Math.floor(rnd() * 4) * Math.PI) / 2 + 0.12 + x * 0.0006), () => {
      kit.get('plaster').colour(walls[Math.floor(rnd() * 6)]!, 0.9).box(0, -7, 0, W, H + 7, D, 0.8, 1); const g = kit.get('glass').colour('#27323b'), lit = kit.get('glow');
      for (let f = 0; f < floors; f++) for (const e of [-1, 1]) if (tall) { g.box(0, f * 3 + 0.9, (e * D) / 2, W - 1.6, 1.3, 0.08); if (rnd() < 0.5) lit.colour(rnd() < 0.7 ? '#ffcf8a' : '#dfe9ff', gain).box((rnd() - 0.5) * (W - 5), f * 3 + 1.0, e * (D / 2 + 0.05), 1.8 * big, 1.1 * big, 0.03); } else { for (const o of [-0.28, 0.22]) g.box(o * W, f * 3 + 0.9, (e * D) / 2, 1.7, 1.2, 0.08); if (rnd() < 0.4) lit.colour(rnd() < 0.7 ? '#ffcf8a' : '#dfe9ff', gain).box(-0.28 * W, f * 3 + 1.0, e * (D / 2 + 0.05), 1.3 * big, 1.0 * big, 0.03); }
      if (tall) { kit.get('concrete').colour('#a6a197').box(0, H, 0, W + 0.3, 0.7, D + 0.3); kit.get('metal').colour('#9aa1a6').box(W * 0.2, H + 0.7, 0, 2.4, 1.6, 2).cylinder(-W * 0.25, H + 0.7, 0, 0.9, 0.9, 1.6, 9); } else kit.get('tile').colour(roofs[Math.floor(rnd() * 5)]!).gable(0, H, 0, W + 1.2, D + 1.2, 2.2 + rnd());
    });
  }
  const cx = 40, cz = -1085, base = ground(cx, cz); kit.at(at(cx, base, cz, 0.25), () => { // the keep: battered stone base, white storeys, dark curved roofs
    const pl = kit.get('plaster'), st = kit.get('stone'), wood = kit.get('wood'), tile = kit.get('tile'); st.colour('#8f8a7e').cylinder(0, -14, 0, 34, 25, 22, 4); pl.colour('#efece4');
    let y = 8, w = 30, d = 25; for (let f = 0; f < 5; f++) { const h = f === 0 ? 7 : 5.6; pl.colour('#efece4').box(0, y, 0, w, h, d, 0.85, 1); wood.colour('#33291f').box(0, y, 0, w + 0.15, 0.6, d + 0.15); for (const e of [-1, 1]) for (let q = 0; q < Math.floor(w / 4); q++) kit.get('glass').colour('#20262b').box(-w / 2 + 2.4 + q * 4, y + 2.2, (e * d) / 2, 1.3, 1.9, 0.1); tile.colour('#444b54').roof(0, y + h, 0, w + 5.5, d + 5.5, f === 4 ? 6 : 2.6, f === 4 ? w * 0.5 : w * 0.8, 0.9); y += h + 1.6; w *= 0.8; d *= 0.8; }
    pl.colour('#efece4'); for (const [px, pz, r] of [[-46, 10, 7], [44, 14, 8]] as const) { st.colour('#8f8a7e').box(px, -16, pz, r + 5, 20, r + 5, 0.7, 1); pl.colour('#efece4').box(px, 4, pz, r + 2, 6, r + 2, 0.85, 1); tile.colour('#444b54').roof(px, 10, pz, r + 5.5, r + 5.5, 3.6, r * 0.6, 0.7); } st.colour('#8f8a7e').box(0, -34, 22, 93, 32.2, 3, 0.55, 1); pl.colour('#efece4').box(0, -2, 22, 92, 5.5, 1.6, 0.8, 1); tile.colour('#444b54').gable(0, 3.5, 22, 93, 3, 1.1);
  });
  if (dark) kit.at(at(cx, base, cz, 0.25), () => { const g = kit.get('glow').colour('#ffd9a0', 0.55); for (const [y, w, d] of [[9, 30, 25], [17.6, 24, 20], [24.8, 19.2, 16], [32, 15.4, 12.8], [39.2, 12.3, 10.2]] as const) for (const e of [-1, 1]) g.box(0, y, e * (d / 2 + 0.12), w * 0.94, 1.7, 0.05); });
}

const TURBINES: readonly V3[] = [[-560, 0, -420], [-650, 0, -170], [-720, 0, 90], [-690, 0, 350], [-560, 0, 640]];
export function buildTurbines(terrain: Terrain, kit: Kit): Group {
  const g = new Group(), blades = new MeshBuilder(), m = new Matrix4(); blades.colour('#e6e6e2'); for (let q = 0; q < 3; q++) { const a = q * 2.0944, c = Math.cos(a), s = Math.sin(a), pt = (r: number, w: number, z: number): V3 => [c * r - s * w, s * r + c * w, z]; for (const e of [1, -1]) { face(blades, pt(1, -0.7, e * 0.18), pt(8, -1.6, e * 0.2), pt(8, 0.8, e * 0.2), pt(1, 0.7, e * 0.18), [0, 0, e]); face(blades, pt(8, -1.6, e * 0.2), pt(34, -0.35, e * 0.04), pt(34, 0.1, e * 0.04), pt(8, 0.8, e * 0.2), [0, 0, e]); } } blades.sphere(0, 0, 0, 1.4, 10);
  const mat = patchMaterial(new MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }), { sheltered: true, key: 'ring-turbine', uniforms: { uT: crowdTime }, vertexPars: 'uniform float uT;', vertex: [['begin_vertex', '#self\n { float a = -uT * 1.1 + instanceMatrix[3].x, c = cos(a), s = sin(a); transformed.xy = vec2(c * transformed.x - s * transformed.y, s * transformed.x + c * transformed.y); }']] }), rot = new InstancedMesh(blades.build(), mat, TURBINES.length);
  TURBINES.forEach(([x, , z], i) => { const y = terrain.natural(x, z), yaw = Math.atan2(300 - x, -z) * 0.6 + 0.5; kit.at(at(x, y, z, yaw), () => { kit.get('paint').colour('#e6e6e2').cylinder(0, -4, 0, 2.2, 1.2, 72, 14).box(0, 67, -1.4, 2.8, 3.0, 8); kit.get('glow').colour('#ff3a20', 0.9).box(0, 70, -3, 0.5, 0.5, 0.5); }); rot.setMatrixAt(i, m.copy(at(x, y, z, yaw)).multiply(new Matrix4().makeTranslation(0, 68.5, 3.4))); });
  rot.frustumCulled = false; rot.matrixAutoUpdate = false; g.add(rot); return g;
}
