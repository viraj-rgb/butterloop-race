import { Matrix4, Quaternion, Vector3 } from 'three';
import { mulberry32 } from '../../core/math.ts';
import type { Terrain } from '../../core/terrain.ts';
import type { Kit } from '../kit.ts';
import { type Chunks, decal, inside, pose, type V3 } from './docks-chunks.ts';
import { type Box, corner, wallAt, zoneRuns } from './docks-plan.ts';
import { besideRoad, margin, type Spot } from './mesa-plan.ts';
import { MESA_SIGN, signCell } from './mesa-signs.ts';
import { profile } from './ring-vehicles.ts';

/** What people left behind: a ghost town, a mining railway on its last trestle, wrecks, bones and faded boards. */

type Rnd = () => number;
const GREY = ['#a18d73', '#8f7c64', '#ab987d', '#84715b', '#97836a'] as const;
const pick = <T,>(r: Rnd, l: readonly T[]): T => l[Math.floor(r() * l.length)]!;

/** A wall of weathered boards in the plane through `a` and `c` (bottom corners, left to right seen from outside). Some boards are gone. */
function boards(kit: Kit, a: V3, c: V3, y0: number, y1: number, r: Rnd, gone = 0.03, tone = 1): void {
  const w = kit.get('wood'), n = Math.max(1, Math.round((y1 - y0) / 0.32)), h = (y1 - y0) / n, dx = c[0] - a[0], dz = c[2] - a[2], l = Math.hypot(dx, dz) || 1, nx = -dz / l, nz = dx / l;
  for (let i = 0; i < n; i++) {
    if (r() < gone && i > 1) continue; const y = y0 + i * h, p = -0.012 - 0.02 * r(), q = 0.03, slip = r() < 0.05 ? (r() - 0.5) * 0.14 : 0;
    // Each board leans out a little over the one below.
    w.colour(pick(r, GREY), tone * (0.72 + r() * 0.4)).quad([a[0] - nx * q, y, a[2] - nz * q], [c[0] - nx * q, y + slip, c[2] - nz * q], [c[0] - nx * p, y + h * 0.97 + slip, c[2] - nz * p], [a[0] - nx * p, y + h * 0.97, a[2] - nz * p], 0.74, 1.04);
  }
}
const frame = (kit: Kit, x: number, y: number, z: number, w: number, h: number, r: Rnd, shut: boolean): void => {
  kit.get('paint').colour('#14110f').box(x + 0.03, y, z, 0.03, h, w); const t = kit.get('wood').colour('#6e5b47', 0.9); t.box(x + 0.07, y - 0.1, z, 0.09, 0.1, w + 0.24).box(x + 0.07, y + h, z, 0.09, 0.12, w + 0.24).box(x + 0.07, y, z - w / 2 - 0.05, 0.08, h, 0.1).box(x + 0.07, y, z + w / 2 + 0.05, 0.08, h, 0.1);
  if (shut) for (let i = 0; i < 3; i++) { const q = y + h * (0.2 + i * 0.3); t.colour(pick(r, GREY), 0.9).bar([x + 0.12, q + (r() - 0.5) * 0.4, z - w / 2 - 0.1], [x + 0.12, q + (r() - 0.5) * 0.4, z + w / 2 + 0.1], 0.07, 4); } else t.colour('#6e5b47').box(x + 0.06, y, z, 0.05, h, 0.05).box(x + 0.06, y + h * 0.5, z, 0.05, 0.05, w);
};
export interface HouseLook { readonly wide: number; readonly deep: number; readonly high: number; readonly storeys: 1 | 2; readonly front: number; readonly sign?: number; readonly steeple?: boolean; readonly wreck?: boolean }
/** One house of the main street. Its front faces local +x. */
function house(kit: Kit, look: HouseLook, r: Rnd): void {
  const W = look.wide / 2, D = look.deep / 2, H = look.high, f = -1.1, t = kit.get('wood');
  const hole = look.wreck ? 0.34 : 0.04; boards(kit, [D, 0, W], [D, 0, -W], f, H + look.front, r, hole * 0.5); boards(kit, [-D, 0, -W], [-D, 0, W], f, H, r, hole); boards(kit, [D, 0, -W], [-D, 0, -W], f, H, r, hole, 0.94); boards(kit, [-D, 0, W], [D, 0, W], f, H, r, hole, 0.94);
  // The dark inside shows through every gap.
  kit.get('paint').colour('#1b1612').box(0, f, 0, look.deep - 0.16, H - f - 0.05, look.wide - 0.16); if (look.front > 0) { t.colour('#6d5a45').box(D - 0.14, H - 0.1, 0, 0.1, look.front, look.wide - 0.1, 0.6, 0.8).box(D + 0.06, H + look.front, 0, 0.36, 0.12, look.wide + 0.36); for (const z of [-W * 0.7, W * 0.7]) t.bar([D - 0.2, H + look.front * 0.8, z], [D - 1.8, H + 0.2, z], 0.05, 4); }
  for (const x of [-D, D]) for (const z of [-W, W]) t.colour('#77634d').box(x, f, z, 0.16, H - f, 0.16);
  // Roof of rusted sheets, some missing, over rafters.
  const m = kit.get('metal'), rise = look.deep * 0.2, sheets = Math.round(look.wide / 0.9); for (let i = 0; i < sheets; i++) for (const e of [-1, 1]) { const z0 = -W - 0.25 + (i / sheets) * (look.wide + 0.5), z1 = z0 + (look.wide + 0.5) / sheets, edge = D + 0.35, gone = r() < (look.wreck ? 0.5 : 0.08), up = r() < 0.12 ? 0.16 : 0.02; if (gone) continue; m.colour(pick(r, ['#8a5a3c', '#7c4b32', '#96806a', '#6f4a36']), 0.8 + r() * 0.4); const lo = H - 0.08 + up, hi = H + rise + up * 0.4, a: V3 = [e * edge, lo, z0], b: V3 = [e * edge, lo, z1], c: V3 = [0, hi, z1], d: V3 = [0, hi, z0]; if (e > 0) m.quad(b, a, d, c).quad(a, b, c, d, 0.35, 0.35); else m.quad(a, b, c, d).quad(b, a, d, c, 0.35, 0.35); }
  for (const z of [-W, W]) { const s = z > 0 ? 1 : -1, w = t.colour('#8a775f', 0.9), p: V3 = [D, H, z], q: V3 = [-D, H, z], k: V3 = [0, H + rise - 0.05, z]; if (s > 0) w.quad(q, p, k, k); else w.quad(p, q, k, k); }
  // Door, windows, porch.
  const door = look.wide > 7 ? 0 : W * 0.35; frame(kit, D, 0, door, 1.15, 2.15, r, false); for (const z of look.wide > 7 ? [-W * 0.62, W * 0.62] : [-W * 0.42]) frame(kit, D, 0.95, z, 1.2, 1.25, r, r() < 0.6);
  if (look.storeys === 2) for (const z of [-W * 0.62, 0, W * 0.62]) frame(kit, D, 3.7, z, 1.0, 1.35, r, r() < 0.4); for (const e of [-1, 1]) for (const y of look.storeys === 2 ? [1, 3.8] : [1]) { const g = kit.get('paint').colour('#14110f'); g.box(0, y, e * (W + 0.02), 1.0, 1.2, 0.03); t.colour('#6e5b47').box(0, y - 0.08, e * (W + 0.05), 1.2, 0.08, 0.06).box(0, y + 1.2, e * (W + 0.05), 1.2, 0.1, 0.06).box(0, y, e * (W + 0.05), 0.05, 1.2, 0.05); }
  const P = 2.1; for (let i = 0; i < 7; i++) t.colour(pick(r, GREY), 0.8 + r() * 0.3).box(D + 0.16 + i * 0.3, -0.1, 0, 0.27, 0.09, look.wide - 0.1); t.colour('#5f4d3b').box(D + P, f, 0, 0.1, 0.95 - f - 0.95, look.wide);
  const drop = look.wreck ? 1.1 : 0.12; for (let i = 0; i <= 3; i++) { const z = -W + 0.15 + (i / 3) * (look.wide - 0.3); if (!(look.wreck && i === 1)) t.colour('#7a6650').box(D + P - 0.1, f, z, 0.13, 2.7 - f - (i / 3) * drop, 0.13); }
  const lo0 = 2.7, lo1 = 2.7 - drop; t.colour('#87745c').quad([D + P + 0.25, lo1, W], [D + P + 0.25, lo0, -W], [D, 3.15, -W], [D, 3.15, W], 0.95, 0.8).quad([D + P + 0.25, lo0, -W], [D + P + 0.25, lo1, W], [D, 3.13, W], [D, 3.13, -W], 0.35, 0.3);
  if (look.storeys === 2) { for (let i = 0; i <= 9; i++) t.colour('#85725a').box(D + P - 0.05, 2.75, -W + 0.1 + (i / 9) * (look.wide - 0.2), 0.05, 0.95, 0.05); t.box(D + P - 0.05, 3.7, 0, 0.08, 0.08, look.wide); }
  if (look.sign !== undefined) { const w = Math.min(look.wide - 0.6, 7.4), h = w / 8, y = look.front > 0.8 ? H + look.front * 0.5 - h / 2 : 2.95; decal(kit.get('glow').colour('#ffffff', 0.9), [D + 0.12, y, w / 2], [D + 0.12, y, -w / 2], [D + 0.12, y + h, -w / 2], [D + 0.12, y + h, w / 2], signCell(look.sign)); }
  if (look.steeple) { const x = D - 1.3; for (const [a, c] of [[[x + 1, 0, 1], [x + 1, 0, -1]], [[x - 1, 0, -1], [x - 1, 0, 1]], [[x + 1, 0, -1], [x - 1, 0, -1]], [[x - 1, 0, 1], [x + 1, 0, 1]]] as [V3, V3][]) boards(kit, a, c, H - 0.4, H + 3.2, r, 0.05); kit.get('paint').colour('#14110f').box(x, H + 1.7, 0, 2.06, 1.1, 0.8).box(x, H + 1.7, 0, 0.8, 1.1, 2.06); t.colour('#6f5c48').cylinder(x, H + 3.2, 0, 1.6, 0.02, 3.0, 4); t.colour('#5b4a39').bar([x, H + 6, 0], [x + 0.1, H + 7.3, 0], 0.05, 4).bar([x, H + 6.8, -0.35], [x, H + 6.8, 0.35], 0.05, 4); }
}

const RUST = ['#7a3b22', '#8a4a2a', '#6b3823', '#94603c', '#5a6b66', '#8c8266'] as const;
/** An old pickup left where it stopped: no wheels here, a door gone there, sand up to the sills. Nose along +z. */
export function pickup(kit: Kit, r: Rnd): void {
  const m = kit.get('metal'), p = kit.get('paint'), body = pick(r, RUST), W = 1.75; m.colour(body, 0.9 + r() * 0.2);
  profile(m, [[-2.35, 0.42], [-2.35, 1.02], [-0.35, 1.02], [-0.35, 0.42]], W, 0.05); profile(m, [[-0.35, 0.42], [-0.35, 1.72], [-0.22, 1.82], [0.55, 1.8], [0.95, 1.18], [2.1, 1.06], [2.3, 0.9], [2.3, 0.42]], W, 0.09);
  m.colour('#3a2a20').box(0, 1.03, -1.35, W - 0.2, 0.012, 1.85).colour(body, 0.7); for (const e of [-1, 1]) m.box(e * (W / 2 - 0.05), 1.0, -1.35, 0.07, 0.2, 2.0);
  for (const e of [-1, 1]) for (const z of [1.5, -1.42]) { p.colour('#0f0d0c').bar([e * (W / 2 - 0.02), 0.5, z], [e * (W / 2 + 0.008), 0.5, z], 0.42, 14, true); m.colour(body, 0.86); for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI, b = ((i + 1) / 8) * Math.PI, x0 = e * (W / 2 - 0.1), x1 = e * (W / 2 + 0.13), at = (x: number, t: number, q: number): V3 => [x, 0.47 + Math.sin(t) * q, z - Math.cos(t) * q * 1.06]; m.quad(at(x0, a, 0.48), at(x1, a, 0.48), at(x1, b, 0.48), at(x0, b, 0.48)).quad(at(x1, a, 0.48), at(x0, a, 0.48), at(x0, b, 0.48), at(x1, b, 0.48)).quad(at(x1, a, 0.41), at(x1, b, 0.41), at(x1, b, 0.48), at(x1, a, 0.48)).quad(at(x1, b, 0.41), at(x1, a, 0.41), at(x1, a, 0.48), at(x1, b, 0.48)); } }
  p.colour('#12110f'); for (const e of [-1, 1]) p.box(e * (W / 2 + 0.004), 1.22, 0.14, 0.01, 0.42, 0.72); p.quad([-0.7, 1.2, 0.965], [0.7, 1.2, 0.965], [0.66, 1.74, 0.62], [-0.66, 1.74, 0.62]).box(0, 0.62, 2.305, 1.2, 0.34, 0.02).box(0, 1.2, -0.36, 1.3, 0.42, 0.012);
  for (const e of [-1, 1]) { p.colour('#d6d2c4').sphere(e * 0.68, 0.82, 2.24, 0.12, 7); for (const z of [1.5, -1.42]) if (r() < 0.55) p.colour('#1b1a19').bar([e * 0.72, 0.32, z], [e * 0.94, 0.32, z], 0.34, 10, true); else m.colour('#4b3627').bar([e * 0.7, 0.3, z], [e * 0.92, 0.3, z], 0.17, 8, true); }
  m.colour('#8b8172').box(0, 0.36, 2.42, W + 0.05, 0.14, 0.08); if (r() < 0.5) m.colour(body, 0.8).quad([-0.8, 1.12, 1.2], [0.8, 1.12, 1.2], [0.8, 1.95, 1.05], [-0.8, 1.95, 1.05]).quad([0.8, 1.12, 1.19], [-0.8, 1.12, 1.19], [-0.8, 1.95, 1.04], [0.8, 1.95, 1.04]);
}
/** The bleached frame of a steer lying on its belly: long skull with horns, knobbed spine, ribs that sink into the sand. */
function bones(kit: Kit): void {
  const p = kit.get('plaster').colour('#d9cdb4'), chain = (pts: readonly (readonly [number, number, number, number])[], seg = 7): void => { for (let i = 0; i < pts.length; i++) { const [x, y, z, r] = pts[i]!; p.sphere(x, y, z, r, seg); const q = pts[i + 1]; if (q) p.bar([x, y, z], [q[0], q[1], q[2]], Math.min(r, q[3]) * 0.92, seg); } };
  // Spine: vertebrae with a spur on each, sagging between shoulder and hip.
  for (let i = 0; i < 15; i++) { const z = -1.0 + i * 0.14, y = 0.40 + 0.07 * Math.cos((i - 7) * 0.32), r = 0.05 + 0.012 * Math.sin(i * 0.45); p.sphere(0, y, z, r, 6).bar([0, y, z], [0, y + 0.13 - Math.abs(i - 9) * 0.008, z - 0.05], 0.016, 4); }
  for (let i = 0; i < 9; i++) for (const e of [-1, 1]) { if ((i === 2 && e > 0) || (i === 6 && e < 0)) continue; const z = -0.5 + i * 0.125, k = 1 - Math.abs(i - 4.4) * 0.07, y = 0.42; let a: V3 = [0, y, z]; for (let j = 1; j <= 7; j++) { const t = (j / 7) * 2.3, q: V3 = [e * Math.sin(t) * 0.42 * k, y - (1 - Math.cos(t)) * 0.34 * k, z + 0.022 * j]; p.bar(a, q, 0.021 - j * 0.0012, 5); a = q; } }
  // Skull: broad brow, narrow muzzle, dark sockets, horns that sweep out and up.
  p.colour('#e6dcc6'); chain([[0, 0.27, 1.24, 0.115], [0, 0.25, 1.36, 0.125], [0, 0.20, 1.50, 0.095], [0, 0.15, 1.64, 0.072], [0, 0.10, 1.77, 0.066]], 9);
  for (const e of [-1, 1]) { p.sphere(e * 0.095, 0.275, 1.37, 0.055, 7); kit.get('paint').colour('#1c1512').sphere(e * 0.128, 0.255, 1.415, 0.031, 7); p.colour('#a8977c'); chain([[e * 0.10, 0.34, 1.25, 0.040], [e * 0.25, 0.37, 1.23, 0.036], [e * 0.40, 0.42, 1.25, 0.029], [e * 0.50, 0.53, 1.29, 0.020], [e * 0.53, 0.66, 1.33, 0.009]], 6); p.colour('#d9cdb4'); }
  // Leg bones have dropped where they stood, knuckles at both ends; one hip still props up the spine.
  for (const [x0, z0, x1, z1] of [[0.36, -0.95, 0.80, -1.22], [-0.42, -0.86, -0.92, -0.70], [0.46, 0.86, 0.92, 1.12], [-0.40, 0.98, -0.72, 1.36]] as const) chain([[x0, 0.10, z0, 0.045], [(x0 + x1) / 2, 0.09, (z0 + z1) / 2, 0.026], [x1, 0.07, z1, 0.042]], 6);
  chain([[-0.2, 0.30, -0.98, 0.06], [0, 0.40, -0.94, 0.07], [0.2, 0.30, -0.98, 0.06]], 6);
}
/** Advertising board on a timber frame, both faces painted. */
function hoarding(kit: Kit, sign: number, w: number): void {
  const t = kit.get('wood'), h = w / 8, y = 2.6, hw = w / 2; for (const x of [-hw * 0.75, 0, hw * 0.75]) t.colour('#6f5c48').box(x, -1.4, 0, 0.18, y + h * 2 + 1.4, 0.18).bar([x, y + h, -0.1], [x, -0.5, -2.1], 0.08, 4);
  for (let i = 0; i < 7; i++) t.colour(pick(() => (i * 0.37) % 1, GREY), 0.9).box(0, y - 0.3 + i * ((h + 0.6) / 7), 0.12, w + 0.4, (h + 0.6) / 7 - 0.03, 0.05); decal(kit.get('glow').colour('#ffffff'), [-hw, y, 0.16], [hw, y, 0.16], [hw, y + h, 0.16], [-hw, y + h, 0.16], signCell(sign));
}

/** An old saddle-tank engine, rusted through, nose along +z, wheels on y = 0. */
function engine(kit: Kit): void {
  const m = kit.get('metal'), p = kit.get('paint'); m.colour('#4a372b').box(0, 0.75, 0, 1.7, 0.35, 7.0); m.colour('#6b3f2a').bar([0, 1.95, -0.6], [0, 1.95, 3.4], 0.78, 14, true).colour('#4f3022').bar([0, 1.95, 3.35], [0, 1.95, 3.6], 0.66, 14, true); for (const z of [0.1, 1.2, 2.3]) m.colour('#7d5237').bar([0, 1.95, z], [0, 1.95, z + 0.09], 0.80, 14, true);
  m.colour('#3c2b22').cylinder(0, 2.6, 2.9, 0.2, 0.2, 1.1, 10).cylinder(0, 3.6, 2.9, 0.22, 0.46, 0.5, 10).colour('#8a5f3a').cylinder(0, 2.65, 1.5, 0.34, 0.3, 0.5, 10).sphere(0, 3.15, 1.5, 0.3, 8, 0.7).cylinder(0, 2.65, 0.3, 0.26, 0.24, 0.35, 8); p.colour('#d8cfb8').cylinder(0, 2.62, 3.3, 0.02, 0.02, 0.1, 4).bar([0, 2.95, 3.35], [0, 2.95, 3.62], 0.17, 9, true);
  m.colour('#6f452f'); for (const e of [-1, 1]) m.box(e * 0.95, 1.1, -2.0, 0.07, 1.15, 2.4).box(e * 0.95, 2.25, -3.1, 0.07, 1.0, 0.16).box(e * 0.95, 2.25, -0.9, 0.07, 1.0, 0.16); m.box(0, 1.1, -0.8, 1.9, 1.2, 0.07).box(0, 1.1, -3.2, 1.9, 1.1, 0.07).colour('#5a3726').box(0, 3.25, -2.0, 2.3, 0.1, 3.0);
  for (const e of [-1, 1]) { for (const z of [-2.2, -0.7, 0.8]) m.colour('#3a2a21').bar([e * 0.66, 0.56, z], [e * 0.8, 0.56, z], 0.55, 14, true).colour('#6d5038').bar([e * 0.8, 0.56, z], [e * 0.83, 0.56, z], 0.16, 8, true); m.colour('#80654a').bar([e * 0.86, 0.4, -2.2], [e * 0.86, 0.4, 2.4], 0.06, 4).box(e * 0.85, 0.3, 2.75, 0.4, 0.45, 0.9); for (const z of [2.2, 3.1]) m.colour('#3a2a21').bar([e * 0.62, 0.32, z], [e * 0.74, 0.32, z], 0.31, 10, true); }
  for (let i = 0; i < 7; i++) m.colour('#5a3c2a').bar([-0.8 + i * 0.267, 0.85, 3.6], [(-0.8 + i * 0.267) * 0.35, 0.18, 4.4], 0.04, 4);
}
/** Ore wagon, its tub loaded or empty. */
function wagon(kit: Kit, r: Rnd): void {
  const m = kit.get('metal').colour(pick(r, RUST), 0.9), a: V3[] = [[-0.95, 2.0, -1.7], [0.95, 2.0, -1.7], [0.95, 2.0, 1.7], [-0.95, 2.0, 1.7]], b: V3[] = [[-0.55, 0.85, -1.3], [0.55, 0.85, -1.3], [0.55, 0.85, 1.3], [-0.55, 0.85, 1.3]];
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; m.quad(b[j]!, b[i]!, a[i]!, a[j]!, 0.7, 1).quad(b[i]!, b[j]!, a[j]!, a[i]!, 0.3, 0.6); m.bar(a[i]!, a[j]!, 0.05, 4); } if (r() < 0.6) { const o = kit.get('plaster').colour('#7a4530'); for (let i = 0; i < 12; i++) o.sphere((r() - 0.5) * 1.1, 1.85 + r() * 0.25, (r() - 0.5) * 2.5, 0.28 + r() * 0.2, 5, 0.8); }
  m.colour('#4a372b').box(0, 0.62, 0, 1.1, 0.2, 3.4); for (const e of [-1, 1]) for (const z of [-0.95, 0.95]) m.colour('#3a2a21').bar([e * 0.62, 0.36, z], [e * 0.76, 0.36, z], 0.35, 10, true);
}

export interface TownPlan { readonly houses: readonly (Spot & { look: HouseLook })[]; readonly wrecks: readonly Spot[]; readonly rail: readonly { x: number; y: number; z: number; s: number }[]; readonly boards: readonly (Spot & { sign: number; w: number; side: number })[]; readonly bones: readonly Spot[]; readonly keep: readonly Box[] }

const STREET: readonly HouseLook[] = [
  { wide: 6.4, deep: 6.5, high: 3.3, storeys: 1, front: 0, wreck: true }, { wide: 9.6, deep: 8.5, high: 5.9, storeys: 2, front: 1.5, sign: MESA_SIGN.hotel }, { wide: 8.4, deep: 8, high: 3.6, storeys: 1, front: 1.6, sign: MESA_SIGN.store }, { wide: 10.4, deep: 9, high: 5.8, storeys: 2, front: 1.7, sign: MESA_SIGN.saloon }, { wide: 5.8, deep: 6, high: 3.2, storeys: 1, front: 1.1 }, { wide: 6.8, deep: 10, high: 4.2, storeys: 1, front: 0, steeple: true }, { wide: 5.6, deep: 5.4, high: 3.0, storeys: 1, front: 0, wreck: true },
];

/** Where all of it stands. Numbers only, so the tests can look. `taken` are the footprints of the other landmarks. */
export function planTown(terrain: Terrain, taken: readonly Box[]): TownPlan {
  const r = mulberry32(1887), keep: Box[] = [], apart = (b: Box): boolean => [...taken, ...keep].every((o) => Math.hypot(o.x - b.x, o.z - b.z) > Math.hypot(o.hx, o.hz) + Math.hypot(b.hx, b.hz) - 1.5), hold = (b: Spot | null): Spot | null => { if (!b || !apart(b)) return null; keep.push(b); return b; };
  // Main street runs beside the course on the way to the windmill.
  const houses: (Spot & { look: HouseLook })[] = []; let s = 268;
  for (const look of STREET) { s += look.wide / 2 + 1.6 + r() * 2.6; const b = hold(besideRoad(terrain, s, -1, 9 + r() * 3.5, look.deep / 2 + 1.2, look.wide / 2, (r() - 0.5) * 0.12)); if (b) houses.push({ ...b, look }); s += look.wide / 2; }
  const wrecks: Spot[] = []; for (const [q, side, out, turn] of [[262, -1, 7, 0.5], [352, -1, 5.5, 2.7], [505, 1, 9, 1.9], [1262, -1, 8, 0.3], [1330, 1, 5, 2.2], [1505, -1, 7, 1.1], [2080, 1, 6, 0.4], [2290, -1, 9, 2.5], [2690, 1, 6, 1.4], [2905, -1, 8, 0.2]] as const) { const b = hold(besideRoad(terrain, q, side, out, 1.4, 2.6, turn)); if (b) wrecks.push(b); }
  const hoardings: (Spot & { sign: number; w: number; side: number })[] = []; for (const [q, side, sign, w] of [[236, -1, MESA_SIGN.town, 8], [1215, 1, MESA_SIGN.cafe, 9], [1268, 1, MESA_SIGN.fuel, 9], [2030, -1, MESA_SIGN.railway, 10], [2640, 1, MESA_SIGN.danger, 7]] as const) { const b = hold(besideRoad(terrain, q, side, 6, w / 2, 1.2, 0)); if (b) hoardings.push({ ...b, sign, w, side }); }
  const dead: Spot[] = []; for (const [q, side] of [[142, 1], [1345, -1], [1475, 1], [2262, -1], [2475, 1], [2660, -1]] as const) { const b = hold(besideRoad(terrain, q, side, 1.2, 1.2, 1.6, r() * 6)); if (b) dead.push(b); }
  return { houses, wrecks, rail: planRail(terrain, keep), boards: hoardings, bones: dead, keep };
}

/** The railway crosses the wash on a trestle to the right of the course, well clear of it. */
function planRail(terrain: Terrain, keep: Box[]): { x: number; y: number; z: number; s: number }[] {
  const track = terrain.track, [wa, wb] = zoneRuns(track, 'wash')[0] ?? [2260, 2600], out: { x: number; y: number; z: number; s: number }[] = [], step = 4;
  for (let s = wa - 40; s <= wb + 10; s += step) { const d = wallAt(track, s, 1) + margin(track, s) + 30 + 9 * Math.sin((s - wa) / 90), p = track.pointAt(s, d); if (terrain.ground(p.x, p.z).outside < margin(track, s) + 12) { if (out.length > 24) break; out.length = 0; continue; } out.push({ x: p.x, y: terrain.height(p.x, p.z), z: p.z, s }); }
  if (out.length < 12) return [];
  // One even grade, high enough for a trestle all the way.
  const top = Math.max(...out.map((p) => p.y)) + 3.2; out.forEach((p, i) => { p.y = top + i * 0.012; keep.push({ x: p.x, z: p.z, yaw: 0, hx: 1.2, hz: 1.2 }); });
  return out;
}

export function buildTown(chunks: Chunks, terrain: Terrain, plan: TownPlan): void {
  const r = mulberry32(77);
  for (const h of plan.houses) {
    // The floor lies at the highest corner; footings reach down to the lowest.
    const y = Math.max(...[[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]].map(([a, b]) => { const [x, z] = corner(h, a! * h.hx * 0.8, b! * h.hz * 0.9); return terrain.height(x, z); }));
    chunks.at(pose(h.x, y + 0.15, h.z, h.yaw), (k) => { inside(k, pose(-1.1, 0, 0), () => house(k, h.look, r)); });
  }
  // Street furniture: rail for horses, barrels, a wheel against the wall, a fallen fence.
  plan.houses.forEach((h, i) => { const [x, z] = corner(h, h.hx + 1.6, (i % 2 ? 1 : -1) * h.hz * 0.4); if (terrain.ground(x, z).outside < margin(terrain.track, 300) + 0.6) return; chunks.at(pose(x, terrain.height(x, z), z, h.yaw), (k) => { const t = k.get('wood').colour('#7d6a53'); if (i % 3 === 0) t.bar([0, 0.95, -1.6], [0, 0.9, 1.6], 0.05, 5).bar([0, -0.4, -1.4], [0, 1.0, -1.4], 0.06, 5).bar([0, -0.4, 1.4], [0, 1.0, 1.4], 0.06, 5); else for (let q = 0; q < 3; q++) { t.colour('#7a5c40', 0.8 + q * 0.12).cylinder(0, -0.1, q * 0.75 - 0.6, 0.27, 0.32, 0.45, 9, false).cylinder(0, 0.35, q * 0.75 - 0.6, 0.32, 0.27, 0.45, 9); k.get('metal').colour('#4b3627').cylinder(0, 0.3, q * 0.75 - 0.6, 0.325, 0.325, 0.06, 9, false); } }); });
  for (const w of plan.wrecks) chunks.at(pose(w.x, w.y - 0.14, w.z, w.yaw).multiply(new Matrix4().makeRotationX((r() - 0.5) * 0.12)).multiply(new Matrix4().makeRotationZ((r() - 0.5) * 0.16)), (k) => pickup(k, r));
  for (const b of plan.boards) chunks.at(pose(b.x, b.y, b.z, b.yaw + b.side * -0.32), (k) => hoarding(k, b.sign, b.w));
  // They lie on the slope, a little sunk where the sand has drifted over them.
  for (const b of plan.bones) { const n = terrain.normal(b.x, b.z, 1.4), tip = new Matrix4().makeRotationFromQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), new Vector3(n[0], n[1], n[2]).normalize())); chunks.at(tip.setPosition(b.x, terrain.height(b.x, b.z) - 0.19, b.z).multiply(pose(0, 0, 0, b.yaw, 1.2)), bones); }
  buildRail(chunks, terrain, plan.rail, r);
}

/** Timber trestle, broken off at both ends, with the last train still standing on it. */
function buildRail(chunks: Chunks, terrain: Terrain, rail: TownPlan['rail'], r: Rnd): void {
  if (!rail.length) return; const n = rail.length;
  const dir = (i: number): { yaw: number; len: number } => { const a = rail[Math.max(0, i - 1)]!, b = rail[Math.min(n - 1, i + 1)]!; return { yaw: Math.atan2(b.x - a.x, b.z - a.z), len: Math.hypot(b.x - a.x, b.z - a.z) / (Math.min(n - 1, i + 1) - Math.max(0, i - 1)) }; };
  rail.forEach((p, i) => {
    const { yaw, len } = dir(i), wreck = i < 2 || i > n - 3, half = len / 2;
    chunks.at(pose(p.x, p.y, p.z, yaw), (k) => {
      const t = k.get('wood'), foot = (x: number): number => { const [wx, wz] = corner({ x: p.x, z: p.z, yaw, hx: 0, hz: 0 }, x, 0); return terrain.height(wx, wz) - p.y - 0.8; };
      // Raked legs with cross braces, a cap beam, stringers, then sleepers and rails.
      const h = -Math.min(foot(-2), foot(2)), spread = 1.1 + h * 0.19; for (const x of [-1, -0.36, 0.36, 1]) t.colour(pick(r, ['#6b5641', '#7a644c', '#5c4936']), 0.8 + r() * 0.3).bar([x * 1.1, -0.75, 0], [x * spread, -h, 0], 0.15, 5);
      t.colour('#6b5641').box(0, -0.95, 0, 3.1, 0.3, 0.32); for (let y = 2.4; y < h - 1.4; y += 2.6) { const w0 = 1.1 + y * 0.19, w1 = 1.1 + Math.min(h, y + 2.6) * 0.19; t.colour('#756049').bar([-w0, -y, 0.12], [w1, -Math.min(h - 0.6, y + 2.6), 0.12], 0.07, 4).bar([w0, -y, -0.12], [-w1, -Math.min(h - 0.6, y + 2.6), -0.12], 0.07, 4).box(0, -y - 0.1, 0, w0 * 2 + 0.3, 0.16, 0.18); }
      if (i < n - 1 && h > 3.5) for (const x of [-1, 1]) t.colour('#6b5641').bar([x * 1.1, -1.1, 0], [x * (1.1 + 2.4 * 0.19), -3.4, len], 0.06, 4);
      if (!wreck) for (const x of [-0.7, 0.7]) t.colour('#6b5641').box(x, -0.62, 0, 0.26, 0.42, len + 0.1);
      const beds = Math.round(len / 0.68); for (let q = 0; q < beds; q++) { if (r() < (wreck ? 0.6 : 0.06)) continue; const z = -half + (q + 0.5) * (len / beds); t.colour(pick(r, ['#6e5a45', '#80694f', '#594735']), 0.8 + r() * 0.35).box((r() - 0.5) * 0.16, -0.2, z, 2.5 + (r() < 0.12 ? 0.8 : 0), 0.18, 0.24); }
      const bend = wreck ? (i < 2 ? -1 : 1) : 0; for (const x of [-0.6, 0.6]) k.get('metal').colour('#6f4e38').bar([x, 0.03 - (bend < 0 ? 0.5 : 0), -half], [x, 0.03 - (bend > 0 ? 0.6 : 0), half], 0.05, 4);
    });
  });
  // The train: engine and wagons with gaps between them, all stood on the rails.
  const place = (d: number, fn: (k: Kit) => void): void => { const f = d / 4, i = Math.floor(f); if (i >= n - 3) return; const a = rail[i]!, b = rail[i + 1]!, u = f - i; chunks.at(pose(a.x + (b.x - a.x) * u, a.y + 0.1 + (b.y - a.y) * u, a.z + (b.z - a.z) * u, Math.atan2(b.x - a.x, b.z - a.z)), fn); };
  const mid = (n * 4) * 0.5; place(mid + 9, engine); for (let q = 0; q < 6; q++) place(mid + 2.6 - q * 4.5 - (q > 3 ? 7 : 0), (k) => wagon(k, r));
}
