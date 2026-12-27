import { Color, Matrix4, Quaternion, Vector3 } from 'three';
import { mulberry32 } from '../../core/math.ts';
import type { Kit } from '../kit.ts';
import { face } from './ring-grandstand.ts';
import type { Pose } from './ring-people.ts';
import { at, SPONSORS, printed, type V3 } from './ring-kit.ts';
import type { Camp } from './ring-layout.ts';
import { crowdBarrier, inside } from './ring-props.ts';
import { flagAt, postFrame, type Scene } from './ring-trackside.ts';
import { caravan, van } from './ring-vehicles.ts';
import { parasol } from './ring-village.ts';

/** Race weekend on the banks: fans on rugs and folding chairs, camp sites, food stalls, flower gardens and strings of bunting. */

const BRIGHT = ['#b3260f', '#24486f', '#d9b53a', '#2f6148', '#d65514', '#e9e5da', '#5a2a7a', '#2f7f86'] as const;
type Rnd = () => number;
const pick = <T,>(r: Rnd, list: readonly T[]): T => list[Math.floor(r() * list.length)]!;

export function domeTent(kit: Kit, colour: string, r: number): void {
  const p = kit.get('paint'), n = 6, m = 4, pt = (i: number, j: number): V3 => { const a = (i / n) * 6.2832 + 0.5, e = (j / m) * 1.5708; return [Math.cos(a) * Math.cos(e) * r, Math.sin(e) * r * 0.78 - 0.04, Math.sin(a) * Math.cos(e) * r * 1.15]; };
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { p.colour(i % 2 ? colour : '#cfcabd', i % 2 ? 1 : 0.9); if (i === 1 && j < 2) p.colour('#2b2c30'); p.quad(pt(i + 1, j), pt(i, j), pt(i, j + 1), pt(i + 1, j + 1), 0.8, 1); }
  for (let i = 0; i < n; i += 2) for (const e of [1.35]) kit.get('metal').colour('#d8d5cc').bar(pt(i, 2), [Math.cos((i / n) * 6.2832 + 0.5) * r * e, 0, Math.sin((i / n) * 6.2832 + 0.5) * r * e * 1.15], 0.01, 3);
}
/** Pop-up gazebo with a valance; the open sides show what stands inside. */
export function gazebo(kit: Kit, colour: string, w = 1.5): void {
  const paint = kit.get('paint').colour(colour), h = 2.25, ped: V3 = [0, h + 1.05, 0];
  for (const x of [-w, w]) for (const z of [-w, w]) kit.get('metal').colour('#c9ced3').bar([x, -0.3, z], [x, h, z], 0.025, 4);
  const c: readonly V3[] = [[-w, h, w], [w, h, w], [w, h, -w], [-w, h, -w]];
  for (let q = 0; q < 4; q++) { const a = c[q]!, b = c[(q + 1) % 4]!, m1: V3 = [a[0] * 0.5, h + 0.42, a[2] * 0.5], m2: V3 = [b[0] * 0.5, h + 0.42, b[2] * 0.5]; paint.colour(colour, q % 2 ? 0.92 : 1).quad(a, b, m2, m1).quad(m1, m2, ped, ped).colour(colour, 0.5).quad(b, a, m1, m2).quad(m2, m1, ped, ped); }
  paint.colour(colour, 0.95).box(0, h - 0.24, w, 2 * w, 0.24, 0.02).box(0, h - 0.24, -w, 2 * w, 0.24, 0.02).box(w, h - 0.24, 0, 0.02, 0.24, 2 * w).box(-w, h - 0.24, 0, 0.02, 0.24, 2 * w);
}
function chair(kit: Kit, colour: string): void {
  const p = kit.get('paint').colour(colour), t = kit.get('metal').colour('#6d7378'); p.quad([-0.26, 0.45, 0.24], [0.26, 0.45, 0.24], [0.26, 0.42, -0.2], [-0.26, 0.42, -0.2]).quad([-0.26, 0.42, -0.2], [0.26, 0.42, -0.2], [0.26, 0.95, -0.34], [-0.26, 0.95, -0.34]).quad([0.26, 0.42, -0.21], [-0.26, 0.42, -0.21], [-0.26, 0.95, -0.35], [0.26, 0.95, -0.35]); for (const x of [-0.27, 0.27]) t.bar([x, 0, 0.28], [x, 0.95, -0.36], 0.012, 4).bar([x, 0, -0.3], [x, 0.66, 0.24], 0.012, 4);
}
/** A lit hut selling food, its counter under a striped awning. */
export function stall(kit: Kit, colour: string, k: number): void {
  const p = kit.get('paint'), m = kit.get('metal'); p.colour('#e3dfd4').box(0, 0.25, -0.5, 3.8, 0.85, 2.2, 0.8, 1).box(0, 0.25, -1.55, 3.8, 2.4, 0.1).box(-1.85, 0.25, -0.5, 0.1, 2.4, 2.2).box(1.85, 0.25, -0.5, 0.1, 2.4, 2.2).colour(colour).box(0, 2.62, -0.5, 4.0, 0.14, 2.4).box(0, 0.55, 0.61, 3.8, 0.3, 0.02).colour('#1c1d20').box(0, 0, -0.5, 3.4, 0.26, 1.9); m.colour('#c5cacd').box(0, 1.1, 0.42, 3.8, 0.05, 0.6);
  for (let q = 0; q < 10; q++) { const x = -1.9 + q * 0.38; p.colour(q % 2 ? '#ece8dd' : colour).quad([x, 2.18, 1.7], [x + 0.38, 2.18, 1.7], [x + 0.38, 2.66, 0.62], [x, 2.66, 0.62]).colour(colour, 0.45).quad([x + 0.38, 2.16, 1.7], [x, 2.16, 1.7], [x, 2.64, 0.62], [x + 0.38, 2.64, 0.62]); }
  kit.get('glow').colour('#ffd9a0', 1.1).box(0, 2.5, -0.5, 3.2, 0.05, 0.2); m.colour('#7d8489').box(-0.9, 1.15, -1.1, 1.2, 0.35, 0.6).box(0.9, 1.15, -1.2, 0.8, 0.7, 0.5); for (let q = 0; q < 6; q++) p.colour(pick(() => ((q * 0.37 + k * 0.21) % 1), ['#c8341c', '#d9b53a', '#e9e5da', '#6e8f3a'])).cylinder(-1.5 + q * 0.2, 1.15, 0.45, 0.05, 0.05, 0.2, 6);
  p.colour('#2b2e33').cylinder(2.4, 0, 0.8, 0.24, 0.27, 0.85, 9);
}
export function toilets(kit: Kit, n: number): void { const p = kit.get('paint'); for (let q = 0; q < n; q++) { const x = q * 1.25; p.colour(q % 4 === 2 ? '#2f6148' : '#2b5a86').box(x, 0.05, 0, 1.12, 2.15, 1.15, 0.8, 1).colour('#d4d6d4').box(x, 2.2, 0, 1.16, 0.16, 1.2).colour('#3f73a3').box(x, 0.2, 0.585, 0.82, 1.85, 0.02).colour('#e9e6df').box(x, 1.5, 0.6, 0.22, 0.22, 0.01).colour('#1b1c1f').box(x + 0.32, 1.1, 0.6, 0.06, 0.12, 0.03); } }

/** Little pennants on a sagging cord between two points. */
export function bunting(kit: Kit, a: V3, b: V3, sag: number, seed: number): void {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = Math.max(4, Math.round(len / 0.55)), p = kit.get('paint'), q = (t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - Math.sin(t * Math.PI) * sag, a[2] + (b[2] - a[2]) * t];
  for (let i = 0; i < n; i++) { const c = q(i / n), d = q((i + 0.82) / n), low: V3 = [(c[0] + d[0]) / 2, (c[1] + d[1]) / 2 - 0.36, (c[2] + d[2]) / 2]; p.colour(BRIGHT[(i + seed) % 7]!).quad(d, c, low, low).quad(c, d, low, low); }
  for (let i = 0; i < 8; i++) kit.get('metal').colour('#c9c5b9').bar(q(i / 8), q((i + 1) / 8), 0.008, 3);
}

/** A clipped hedge along a line on the ground: straight sides, rounded shoulders, leaves standing out unevenly. */
function hedge(kit: Kit, line: readonly V3[], w: number, h: number, rnd: Rnd): void {
  const b = kit.get('stone'), shape: readonly (readonly [number, number])[] = [[-0.5, -0.1], [-0.52, 0.3], [-0.5, 0.65], [-0.44, 0.93], [-0.2, 1], [0.05, 1.01], [0.25, 1], [0.45, 0.93], [0.5, 0.65], [0.52, 0.3], [0.5, -0.1]]; let last: number[] | null = null;
  line.forEach((p, i) => {
    const q = line[Math.min(i + 1, line.length - 1)]!, o = line[Math.max(0, i - 1)]!, l = Math.hypot(q[0] - o[0], q[2] - o[2]) || 1, nx = (q[2] - o[2]) / l, nz = -(q[0] - o[0]) / l;
    const row = shape.map(([u, y]) => { const j = (rnd() - 0.5) * 0.14, k = u * w + Math.sign(u) * j, up = Math.max(0, y - 0.6) * 2; b.colour(rnd() < 0.2 ? '#54792f' : '#33552a', 0.55 + y * 0.35 + rnd() * 0.4); const n = new Vector3(nx * u * 2 + (rnd() - 0.5) * 0.9, up + (rnd() - 0.5) * 0.8, nz * u * 2 + (rnd() - 0.5) * 0.9).normalize(); return b.vertex([p[0] + nx * k, p[1] + y * h + j * 0.7, p[2] + nz * k], [n.x, n.y, n.z], i, y); });
    if (last) for (let q2 = 0; q2 < row.length - 1; q2++) { const A = last[q2]!, B = last[q2 + 1]!, C = row[q2 + 1]!, D = row[q2]!; b.tri(A, C, B); b.tri(A, D, C); } last = row;
  });
}

export function buildHills(scene: Scene): void {
  const { track, terrain, layout, cast } = scene, rnd = mulberry32(905), v = new Vector3(), id = new Matrix4();
  // Standing fans right behind the fence, three deep.
  for (const b of layout.banks) for (let s = b.from; s < b.to; s += 0.8) for (let row = 0; row < 3; row++) {
    if (rnd() < 0.4 + row * 0.14 || Math.sin(s * 0.21 + b.from) < -0.55) continue;
    const m = spot(b.side, s + rnd() * 0.6, 3.6 + row * 1.0 + rnd() * 0.5); cast.add(m, 0, 0, 0, (rnd() - 0.5) * 0.9, pick(rnd, row ? ['cheer', 'wave', 'stand', 'phone', 'clap', 'hold'] as const : ['lean', 'lean', 'stand', 'phone', 'wave'] as const), { shirt: rnd() < 0.5 ? new Color(BRIGHT[Math.floor(b.from / 150) % 5]!) : undefined });
    if (row === 2 && rnd() < 0.05) flagAt(scene.flags, m, 0.25, 1.0, 0, (rnd() - 0.5), 0.32, rnd() * 0.99);
  }
  for (const c of layout.camps) { if (c.kind === 'fans') fans(c); else if (c.kind === 'camp') camp(c); else if (c.kind === 'stalls') stalls(c); else garden(c); }

  function spot(side: 1 | -1, s: number, off: number): Matrix4 { return postFrame(track, terrain, { s, side, off }); }
  function place(m: Matrix4, big: boolean, fn: (kit: Kit) => void, yaw = 0): void { v.setFromMatrixPosition(m); const kit = (big ? scene.major : scene.detail).kit(v.x, v.z); inside(kit, m, 0, 0, 0, yaw, () => fn(kit)); }

  /** The same spot, leaning with the slope, for things that lie flat on the grass. */
  function settled(m: Matrix4): Matrix4 { v.setFromMatrixPosition(m); const n = terrain.normal(v.x, v.z, 0.8), lean = new Matrix4().makeRotationFromQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), new Vector3(n[0], n[1], n[2]).normalize())), at0 = new Matrix4().makeTranslation(v.x, v.y, v.z), turn = new Matrix4().extractRotation(m); return at0.multiply(lean).multiply(turn); }
  function party(m: Matrix4): void { // a family or a group of friends on their patch of grass
    const n = 2 + Math.floor(rnd() * 5), c = pick(rnd, BRIGHT), kind = rnd();
    if (kind > 0.8) place(m, false, (kit) => gazebo(kit, c)); else if (kind > 0.62) place(m, false, (kit) => parasol(kit, 0.9, 0, -0.6, c, rnd() * 3));
    place(settled(m), false, (kit) => {
      if (kind < 0.55) kit.get('paint').colour(c, 0.8).box(0, 0.02, 0, 2.0, 0.03, 1.5).colour('#e4dfd2').box(0, 0.052, 0, 2.0, 0.002, 0.16).box(0.5, 0.052, 0, 0.14, 0.002, 1.5);
      if (rnd() < 0.6) kit.get('paint').colour(pick(rnd, ['#2b5a86', '#b3260f', '#e4e1d8'])).box(-1.0, 0, -0.95, 0.5, 0.36, 0.34).colour('#e4e1d8').box(-1.0, 0.36, -0.95, 0.52, 0.06, 0.36);
    });
    for (let q = 0; q < n; q++) { const x = (q - (n - 1) / 2) * 0.85 + rnd() * 0.2, z = -0.2 + rnd() * 0.7, sit = rnd() < 0.5, q2 = new Matrix4().copy(m).multiply(at(x, 0, z, (rnd() - 0.5) * 0.5)); v.setFromMatrixPosition(q2); q2.setPosition(v.x, terrain.height(v.x, v.z), v.z); if (sit) place(q2, false, (kit) => chair(kit, c)); cast.add(q2, 0, 0, sit ? 0.05 : 0, 0, sit ? pick(rnd, ['sit', 'sitarms', 'sitphone', 'clap'] as const) : pick(rnd, ['stand', 'cheer', 'wave', 'phone', 'hips', 'fold'] as readonly Pose[]), rnd() < 0.45 ? { shirt: new Color(c) } : {}); }
  }
  function fans(c: Camp): void {
    const busy = 0.5 + rnd() * 0.4; for (let s = c.from + 2; s < c.to; s += 3.7) for (let off = 9.5; off < 24; off += 3.2) if (rnd() < busy * (0.45 + 0.55 * Math.sin(s * 0.13 + off * 0.2 + c.from) ** 2)) party(spot(c.side, s + rnd() * 1.6, off + rnd() * 1.4));
    for (let q = 0; q < 5; q++) { const m = spot(c.side, c.from + 4 + q * 11.5, 26 + rnd() * 2); flagAt(scene.flags, m, 0, -0.2, 0, 0.5 + (rnd() - 0.5) * 0.4, 0.8 + rnd() * 0.25, rnd() * 0.99); } for (let q = 0; q < 9; q++) walker(c, 25 + rnd() * 3);
  }
  function walker(c: Camp, off: number): void { const m = spot(c.side, c.from + rnd() * (c.to - c.from), off); cast.add(m, 0, 0, 0, rnd() < 0.5 ? 1.57 : -1.57, 'walk'); }
  function camp(c: Camp): void {
    for (let s = c.from + 4; s < c.to - 2; s += 8.6) {
      const k = rnd(), m = spot(c.side, s + rnd() * 2, 28 + rnd() * 2.4), col = pick(rnd, BRIGHT);
      if (k < 0.32) place(m, true, (kit) => caravan(kit, col), 1.57 + (rnd() - 0.5) * 0.3); else if (k < 0.68) place(m, true, (kit) => van(kit, { body: pick(rnd, ['#e6e2d6', '#d6ccb4', '#9db4bd', '#c8553a', '#6d8b74']), stripe: col, tall: rnd() < 0.5 ? 2.7 : 2.2, long: 5.4, awning: col }), 1.57 + (rnd() < 0.5 ? 0 : Math.PI)); else place(m, true, (kit) => { gazebo(kit, col, 1.7); });
      for (let q = 0; q < 3; q++) if (rnd() < 0.75) place(spot(c.side, s + (q - 1) * 3 + rnd(), 20 + rnd() * 4.5), true, (kit) => domeTent(kit, pick(rnd, BRIGHT), 1.15 + rnd() * 0.6), rnd() * 6.3);
      if (rnd() < 0.75) party(spot(c.side, s + 2, 14.5 + rnd() * 3)); if (rnd() < 0.55) party(spot(c.side, s + 3, 9.5 + rnd() * 2.5)); if (rnd() < 0.4) flagAt(scene.flags, m, 2.2, -0.2, 2, rnd(), 0.62 + rnd() * 0.3, rnd() * 0.99);
    }
    for (let q = 0; q < 6; q++) walker(c, 17 + rnd() * 10); if (rnd() < 0.6) place(spot(c.side, c.from + 3, 31), true, (kit) => toilets(kit, 5), 0.2);
  }
  function stalls(c: Camp): void {
    let last: V3 | null = null; for (let s = c.from + 5, k = 0; s < c.to - 2; s += 7.4, k++) {
      const m = spot(c.side, s, 24), col = BRIGHT[k % 5]!; place(m, true, (kit) => stall(kit, col, k)); for (let q = 0; q < 3 + rnd() * 5; q++) { const w = spot(c.side, s + (rnd() - 0.5) * 1.4, 24 - 1.9 - q * 0.8); cast.add(w, 0, 0, 0, Math.PI + (rnd() - 0.5) * 0.7, q ? pick(rnd, ['stand', 'phone', 'fold', 'hips'] as const) : 'hold'); } cast.add(m, 0.4, 0.25, -0.35, 0, 'crew', { shirt: new Color('#e9e5da'), dark: 8 });
      const pole = spot(c.side, s + 3.6, 21.6); v.set(0, 3.1, 0).applyMatrix4(pole); const top: V3 = [v.x, v.y, v.z]; place(pole, false, (kit) => kit.get('metal').colour('#d3cfc4').bar([0, -0.4, 0], [0, 3.15, 0], 0.035, 5)); if (last) { const kit = scene.detail.kit(v.x, v.z); kit.at(id, () => bunting(kit, last!, top, 0.55, k)); } last = top;
      place(spot(c.side, s + 1, 15.5), false, (kit) => parasol(kit, 0, 0, 0, col, k)); cast.add(spot(c.side, s + 1.9, 15.5), 0, 0, 0, 1.4, 'stand'); party(spot(c.side, s + 2, 10.5));
    }
    for (let q = 0; q < 12; q++) walker(c, 18 + rnd() * 3); place(spot(c.side, c.to - 6, 30), true, (kit) => toilets(kit, 4));
  }
  /** Beds of flowers in bands of colour, clipped hedge behind, and a club name board. */
  function garden(c: Camp): void {
    const mid = (c.from + c.to) / 2, tones = [['#c8341c', '#e0b322', '#e9e4d8'], ['#7a3f8f', '#e07a9a', '#ece8dd'], ['#d65514', '#e9c53a', '#8f2333']][Math.floor(rnd() * 3)]!;
    // Turned soil, then plants in drifts: a tuft of leaves with a few open flowers standing over it.
    const wave = (q: number): number => 12 + Math.sin(q * 0.18) * 1.2, edge = (q: number): number => Math.sqrt(Math.max(0, 1 - ((q - mid) / 21) ** 2));
    v.setFromMatrixPosition(spot(c.side, mid, 14)); const bed = scene.detail.kit(v.x, v.z), corner = (q: number, off: number): V3 => { v.setFromMatrixPosition(spot(c.side, q, off)); return [v.x, v.y + 0.05, v.z]; };
    bed.at(id, () => {
      const p = bed.get('paint'), leaf = bed.get('stone'), up: V3 = [0, 1, 0];
      for (let q = mid - 21; q < mid + 21; q += 1.5) { const e = Math.min(q + 1.5, mid + 21), mq = wave(q) + 2.4, me = wave(e) + 2.4, hq = 2.7 * edge(q), he = 2.7 * edge(e); for (const [f0, f1] of [[-1, -0.33], [-0.33, 0.33], [0.33, 1]] as const) face(leaf.colour('#4a3626', 0.9 + rnd() * 0.2), corner(q, mq + hq * f0), corner(e, me + he * f0), corner(e, me + he * f1), corner(q, mq + hq * f1), up); }
      const blooms = Math.round(6 * scene.lod), nq = 72, nr = 12, rowTone = (r: number): string => tones[Math.min(2, Math.max(0, Math.floor(((r + 1) / 2) * 3 + (rnd() - 0.5) * 0.35)))] ?? tones[0]!; let last: number[] | null = null;
      for (let i = 0; i <= nq; i++) {
        const q = mid - 20.7 + (i / nq) * 41.4, half = 2.45 * edge(q), row: number[] = [];
        for (let j = 0; j <= nr; j++) {
          const r = (j / nr) * 2 - 1, rim = Math.min(1, (1 - Math.abs(r)) * 5) * Math.min(1, edge(q) * 3), h = rim * (0.2 + rnd() * 0.12), [x, y, z] = corner(q + (rnd() - 0.5) * 0.3, wave(q) + 2.4 + r * half); leaf.colour(rnd() < 0.3 ? '#5b7f3a' : '#35562a', 0.55 + (h + rnd() * 0.1) * 1.6);
          const n = new Vector3(rnd() - 0.5, 1.1, rnd() - 0.5).normalize(); row.push(leaf.vertex([x, y + h, z], [n.x, n.y, n.z], i, j));
          if (rim > 0.6) for (let k = 0; k < blooms; k++) { // a bloom: a small open cup, tipped a little to one side
            const [fx, gy, fz] = corner(q + (rnd() - 0.5) * 0.6, wave(q) + 2.4 + r * half + (rnd() - 0.5) * 0.44), fy = gy + h + 0.03 + rnd() * 0.06, w = (0.045 + rnd() * 0.035) / Math.sqrt(Math.min(1, scene.lod)), tx = (rnd() - 0.5) * 0.05, tz = (rnd() - 0.5) * 0.05; p.colour(rowTone(r), 0.75 + rnd() * 0.45);
            face(p, [fx - w, fy + tx, fz], [fx, fy + tz, fz + w], [fx + w, fy - tx, fz], [fx, fy - tz, fz - w], up);
          }
        }
        if (last) for (let j = 0; j < nr; j++) { const A = last[j]!, B = last[j + 1]!, C = row[j + 1]!, D = row[j]!; if (c.side < 0) { leaf.tri(A, C, B); leaf.tri(A, D, C); } else { leaf.tri(A, B, C); leaf.tri(A, C, D); } } last = row;
      }
    });
    v.setFromMatrixPosition(spot(c.side, mid, 19.4)); { const kit = scene.major.kit(v.x, v.z), line: V3[] = []; for (let s = mid - 19; s <= mid + 19; s += 0.4) { v.setFromMatrixPosition(spot(c.side, s, 19.4)); line.push([v.x, v.y, v.z]); } kit.at(id, () => hedge(kit, line, 1.0, 1.25, rnd)); }
    const m = spot(c.side, mid, 21.6), spon = SPONSORS[0]!; place(m, true, (kit) => { kit.get('concrete').colour('#b5b0a4').box(0, -0.8, 0, 13.4, 1.4, 0.7, 0.6, 1); kit.get('paint').colour(spon.bg).box(0, 0.6, 0, 13, 1.7, 0.34, 0.85, 1); }); v.setFromMatrixPosition(m); const sign = scene.major.sign(v.x, v.z); sign.matrix = m; printed(sign, scene.atlas.row('fascia'), 0, 1.45, 0.18, 12.6, 1.5); sign.matrix = new Matrix4();
    for (const e of [-9, -4.5, 4.5, 9]) flagAt(scene.flags, m, e, -0.3, -1.5, 0.5, 1, ((e + 9) * 0.061) % 0.99); for (let q = 0; q < 7; q++) { walker(c, 10 + rnd() * 1.2); if (q < 5) place(spot(c.side, c.from + 5 + q * 10, 9.2), false, (kit) => crowdBarrier(kit, 0, 0, 0)); }
  }
}
