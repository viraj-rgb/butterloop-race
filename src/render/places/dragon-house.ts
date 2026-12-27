import { Matrix4 } from 'three';
import { mulberry32 } from '../../core/math.ts';
import { INK, type Kit } from '../kit.ts';
import { faceOut, inside, pose, type V3 } from './docks-chunks.ts';
import { choose, cloth, type Extras, type Rnd } from './dragon-props.ts';
import { SIGN_CELLS } from './dragon-signs.ts';

/**
 * Village house facing +z. The ground floor is hollow in front: behind the sliding screens there is a lit room.
 * Walls are boards below and plaster above, with windows set into them, pipes, meters and rafters under the eaves.
 */

const WARM = '#ffbf78', TIMBERS = [INK.timber, INK.timberDark, '#5d4029', '#3a2a20'], PLASTERS = ['#e6dcc8', '#d3bd97', '#c3ab84', '#dfd8ca', '#b9b2a4'];

export interface HouseSize { readonly w: number; readonly d: number; readonly h: number; readonly two: boolean; readonly shop: boolean }
export function houseSize(v: number): HouseSize { const r = mulberry32(v * 977 + 5), w = 8.4 + r() * 2.8, d = 7.4 + r() * 1.2, two = r() < 0.62; return { w, d, h: two ? 5.5 : 3.2, two, shop: r() < 0.55 }; }

/** A lit room seen from the street: warm walls, a lamp, and shelves or a low table. */
function room(kit: Kit, r: Rnd, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, shop: boolean, lit: number, tone: string): void {
  const g = kit.get('glow'), mid = (x0 + x1) / 2, w = x1 - x0, h = y1 - y0, dz = z1 - z0;
  faceOut(g.colour(tone, 0.52 * lit), [x0, y0, z0], [w, 0, 0], [0, h, 0], [0, 0, 1], 0.75, 1.1); for (const s of [-1, 1]) faceOut(g.colour(tone, 0.4 * lit), [s < 0 ? x0 : x1, y0, z0], [0, 0, dz], [0, h, 0], [-s, 0, 0], 0.7, 1);
  faceOut(g.colour(shop ? '#8a8172' : '#b59a5c', 0.42 * lit), [x0, y0, z0], [w, 0, 0], [0, 0, dz], [0, 1, 0]); faceOut(g.colour('#7a4c28', 0.34 * lit), [x0, y1, z0], [w, 0, 0], [0, 0, dz], [0, -1, 0]);
  if (shop) {
    for (let s = 0; s < 3; s++) { g.colour('#4a2e1a', 0.5 * lit).box(mid, y0 + 0.5 + s * 0.52, z0 + 0.18, w * 0.94, 0.04, 0.34); for (let i = 0; i < Math.floor(w * 3); i++) if (r() < 0.85) g.colour(choose(['#a3321c', '#d9b04a', '#e9dfc8', '#3f6a4c', '#2f4f7a', '#8a5a34', '#c77a3a', '#6f8a3a'], r), (0.45 + r() * 0.35) * lit).box(x0 + 0.2 + i * 0.32 + r() * 0.08, y0 + 0.54 + s * 0.52, z0 + 0.2, 0.14 + r() * 0.12, 0.12 + r() * 0.24, 0.18); }
    g.colour('#5a3820', 0.55 * lit).box(mid + w * 0.12, y0, z0 + 1.3, w * 0.5, 0.86, 0.5).colour('#8a5a34', 0.7 * lit).box(mid + w * 0.12, y0 + 0.86, z0 + 1.3, w * 0.54, 0.05, 0.6);
  } else {
    g.colour('#4a2a16', 0.5 * lit).box(mid, y0 + 0.28, z0 + 1.2, 1.3, 0.06, 0.8).box(mid - 0.5, y0, z0 + 1.2, 0.08, 0.28, 0.6).box(mid + 0.5, y0, z0 + 1.2, 0.08, 0.28, 0.6); g.colour('#6a4a8a', 0.5 * lit).box(mid - 0.95, y0, z0 + 1.2, 0.5, 0.09, 0.5).colour('#9a3a2a', 0.5 * lit).box(mid + 0.95, y0, z0 + 1.2, 0.5, 0.09, 0.5);
    // Alcove with a scroll, and a chest.
    g.colour('#e9dcc0', 0.7 * lit).box(x0 + w * 0.22, y0 + 0.7, z0 + 0.03, 0.5, 1.3, 0.02).colour('#39322c', 0.6 * lit).box(x0 + w * 0.22, y0 + 1.05, z0 + 0.045, 0.2, 0.6, 0.01).colour('#5a3218', 0.55 * lit).box(x0 + w * 0.72, y0, z0 + 0.3, 1.1, 0.85, 0.45);
  }
  g.colour('#fff0cf', 2.6 * lit).sphere(mid, y1 - 0.42, z0 + 1.2, 0.17, 8, 0.8); kit.get('paint').colour(INK.dark).bar([mid, y1, z0 + 1.2], [mid, y1 - 0.3, z0 + 1.2], 0.01, 3);
}

/** Sliding screen: paper behind a lattice, lit from inside. */
function screen(kit: Kit, x: number, y: number, z: number, w: number, h: number, timber: string, lit: number, r: Rnd, kick = 0.42): void {
  const f = kit.get('wood').colour(timber); f.box(x, y, z, w, kick, 0.035); faceOut(kit.get('glow').colour('#ffd7a0', lit), [x - w / 2 + 0.03, y + kick, z], [w - 0.06, 0, 0], [0, h - kick, 0], [0, 0, 1], 0.72, 1.12);
  for (const s of [-1, 1]) f.box(x + s * (w / 2 - 0.025), y, z + 0.015, 0.05, h, 0.045); f.box(x, y + h - 0.05, z + 0.015, w, 0.05, 0.045).box(x, y + kick, z + 0.015, w, 0.045, 0.045);
  for (let i = 1; i < 4; i++) f.box(x - w / 2 + (w * i) / 4, y + kick, z + 0.012, 0.016, h - kick, 0.02); for (let i = 1; i < 5; i++) f.box(x, y + kick + ((h - kick) * i) / 5, z + 0.012, w, 0.016, 0.02); void r;
}

/** Framed window in a wall that faces `yaw` from (x, y, z). */
function window_(kit: Kit, x: number, y: number, z: number, yaw: number, w: number, h: number, timber: string, lit: number, bars: boolean): void {
  inside(kit, pose(x, y, z, yaw), () => {
    const f = kit.get('wood').colour(timber); faceOut(kit.get('glow').colour(WARM, lit), [-w / 2, 0, 0.02], [w, 0, 0], [0, h, 0], [0, 0, 1], 0.6, 1);
    f.box(0, -0.07, 0.07, w + 0.24, 0.07, 0.18).box(0, h, 0.07, w + 0.2, 0.08, 0.16); for (const s of [-1, 0, 1]) f.box((s * w) / 2, 0, 0.05, s ? 0.08 : 0.05, h, 0.1); f.box(0, h * 0.5, 0.045, w, 0.03, 0.05);
    if (bars) for (let i = 1; i < 8; i++) f.box(-w / 2 + (w * i) / 8, -0.02, 0.13, 0.03, h + 0.04, 0.03);
  });
}

function sideWall(kit: Kit, s: 1 | -1, size: HouseSize, timber: string, wall: string, board: string, r: Rnd, fine: boolean): void {
  const { w, d, h, two } = size, x = (s * w) / 2, wood = kit.get('wood'), yaw = (s * Math.PI) / 2, low = 1.35;
  // Boards with battens below, a beam, plaster above with a rain-darkened foot.
  wood.colour(board).box(x + s * 0.02, 0.3, 0, 0.05, low, d, 0.7, 1); if (fine) for (let i = 0; i <= d / 0.42; i++) wood.colour(board, 0.8).box(x + s * 0.055, 0.3, -d / 2 + i * 0.42, 0.03, low, 0.04, 0.7, 1);
  wood.colour(timber).box(x + s * 0.04, 0.3 + low, 0, 0.12, 0.1, d + 0.06); if (two) wood.box(x + s * 0.04, 3.15, 0, 0.1, 0.18, d + 0.04);
  for (const q of [-0.5, -0.17, 0.17, 0.5]) wood.box(x + s * 0.03, 0.3, q * (d - 0.16), 0.09, h, 0.16);
  kit.get('stone').colour('#827e74').box(x + s * 0.16, -0.6, 0, 0.16, 0.9, d + 0.2, 0.7, 1);
  if (r() < 0.8) window_(kit, x, 1.85, -d * 0.18 + r() * 0.6, yaw, 1.2, 0.85, timber, r() < 0.5 ? 0.7 : 0.14, r() < 0.5); if (two && r() < 0.85) window_(kit, x, 3.85, d * 0.1 - r() * 0.8, yaw, 1.3, 1.0, timber, r() < 0.45 ? 0.75 : 0.12, false); if (two && r() < 0.5) window_(kit, x, 3.95, -d * 0.36, yaw, 0.8, 0.7, timber, 0.1, true);
  void wall;
  // Heat pump on brackets, with its hose; meter and mast cable.
  if (r() < 0.75) inside(kit, pose(x + s * 0.32, two && r() < 0.5 ? 2.0 : 0.25, d * 0.28, yaw), () => { const p = kit.get('paint').colour('#d9d6cc'); p.box(0, 0, 0, 0.82, 0.58, 0.3, 0.85, 1); p.colour('#3b3e42').cylinder(-0.12, 0, 0.16, 0, 0, 0.01, 3); inside(kit, new Matrix4().makeRotationX(Math.PI / 2).setPosition(-0.12, 0.29, 0.15), () => { kit.get('paint').colour('#2a2d31').cylinder(0, 0, 0, 0.23, 0.23, 0.02, 14); for (let i = 0; i < 3; i++) kit.get('metal').colour('#8d9298').cylinder(0, 0.022, 0, 0.21 - i * 0.07, 0.20 - i * 0.07, 0.008, 12, false); }); p.colour('#c9c3b2').bar([0.41, 0.4, 0], [0.55, 0.4, -0.12], 0.035, 5).bar([0.55, 0.4, -0.12], [0.55, 2.0, -0.12], 0.035, 5); });
  if (r() < 0.6) { kit.get('paint').colour('#9aa09f').box(x + s * 0.12, 1.75, d * 0.40, 0.14, 0.34, 0.24).colour('#4a4d50').bar([x + s * 0.1, 2.1, d * 0.4], [x + s * 0.1, h + 0.2, d * 0.4], 0.018, 4); }
  // Gutter pipe down the front corner.
  kit.get('metal').colour('#6f5a48').bar([x + s * 0.12, h + 0.1, d / 2 - 0.05], [x + s * 0.12, 0.05, d / 2 - 0.05], 0.045, 6);
}

function upperFront(kit: Kit, ex: Extras, size: HouseSize, timber: string, r: Rnd, fine: boolean): void {
  const { w, d } = size, z = d / 2, wood = kit.get('wood').colour(timber), y = 3.95, kind = r();
  if (kind < 0.4) { // full lattice front
    faceOut(kit.get('glow').colour(WARM, 0.55), [-w * 0.42, y - 0.1, z + 0.02], [w * 0.84, 0, 0], [0, 1.35, 0], [0, 0, 1], 0.5, 1); const n = Math.round(w * (fine ? 7 : 3.5)); for (let i = 0; i <= n; i++) wood.box(-w * 0.42 + (w * 0.84 * i) / n, y - 0.1, z + 0.09, 0.05, 1.35, 0.06); wood.box(0, y - 0.2, z + 0.08, w * 0.87, 0.1, 0.14).box(0, y + 1.25, z + 0.08, w * 0.87, 0.1, 0.14).box(0, y + 0.55, z + 0.1, w * 0.85, 0.05, 0.07);
    return;
  }
  for (const k of [-1, 0, 1]) { if (k === 0 && kind > 0.8) continue; window_(kit, k * w * 0.3, y, z, 0, w * 0.21, 1.15, timber, r() < 0.6 ? 0.8 : 0.12, false); }
  if (kind < 0.8) { // rail with the washing out
    wood.colour(timber).box(0, 3.42, z + 0.42, w * 0.9, 0.06, 0.86); for (const yy of [3.75, 4.2]) wood.box(0, yy, z + 0.82, w * 0.9, 0.05, 0.06); for (let i = 0; i <= 10; i++) wood.box(-w * 0.45 + (w * 0.9 * i) / 10, 3.42, z + 0.82, 0.05, 0.8, 0.05);
    for (const s of [-1, 1]) wood.bar([s * w * 0.4, 3.3, z + 0.7], [s * w * 0.4, 2.9, z], 0.04, 4);
    if (r() < 0.6) { kit.get('metal').colour('#b9bec4').bar([-w * 0.3, 5.0, z + 0.7], [w * 0.3, 5.0, z + 0.7], 0.015, 4); let x = -w * 0.27; while (x < w * 0.2) { const wide = 0.35 + r() * 0.6; ex.cloth.colour(choose(['#e8e4da', '#dfe6ea', '#c9d6de', '#b8534a', '#4f6f94', '#e2d3a6', '#7a9a86'], r)); cloth(ex.cloth, [x, 4.99, z + 0.7], [x + wide, 4.99, z + 0.7], 0.45 + r() * 0.5, 3, 3); x += wide + 0.08 + r() * 0.25; } }
    else for (let i = 0; i < 2; i++) { ex.cloth.colour(choose(['#e9e4d6', '#8fa6b8', '#c98b84'], r)); const x = (i - 0.5) * w * 0.4; cloth(ex.cloth, [x - 0.65, 4.27, z + 0.88], [x + 0.65, 4.27, z + 0.88], 0.8, 3, 2, 0.02); }
  }
}

function roof(kit: Kit, size: HouseSize, timber: string, slate: string, r: Rnd, fine: boolean, wall: string): void {
  const { w, d, h } = size, tile = kit.get('tile').colour(slate), wood = kit.get('wood'), y = h + 0.3, gable = r() < 0.6, W = w + (gable ? 1.5 : 1.9), D = d + 2.1, rise = 2.35 + r() * 0.4;
  if (gable) {
    tile.gable(0, y, 0, W, D, rise, 0.16); const ridge = y + rise; tile.colour(slate, 0.8).box(0, ridge - 0.06, 0, W + 0.1, 0.26, 0.34); kit.get('paint').colour(slate, 0.75); inside(kit, new Matrix4().makeRotationZ(-Math.PI / 2).setPosition(-W / 2 - 0.05, ridge + 0.2, 0), () => { kit.get('paint').cylinder(0, 0, 0, 0.13, 0.13, W + 0.1, 7); });
    for (const s of [-1, 1]) {
      tile.colour(slate, 0.7).box((s * W) / 2, ridge - 0.12, 0, 0.14, 0.62, 0.52).box((s * W) / 2, ridge + 0.4, 0, 0.1, 0.18, 0.2);
      // Gable wall, barge boards, purlin ends and a vent.
      const gx = (s * w) / 2, k = rise / (D / 2), half = d / 2, top = y + rise - 0.16 - 0.03; const p = kit.get('plaster').colour(wall, 0.92), low = y - 0.32, a: V3 = [gx, low, half], b: V3 = [gx, low, -half], c: V3 = [gx, top, 0]; if (s > 0) p.quad(a, b, c, c, 0.95, 0.8); else p.quad(b, a, c, c, 0.95, 0.8);
      for (const q of [-1, 1]) { wood.colour(timber, 0.9).bar([(s * W) / 2 - s * 0.04, y - 0.12, (q * D) / 2], [(s * W) / 2 - s * 0.04, ridge - 0.14, 0], 0.11, 4); for (const t of [0.25, 0.62]) wood.box(gx + s * 0.36, y + rise - k * t * (D / 2) - 0.36, q * t * (D / 2), 0.8, 0.17, 0.15); }
      wood.colour(timber).box(gx + s * 0.03, y + rise * 0.42, 0, 0.06, 0.42, 0.6); for (let i = 0; i < 5; i++) wood.colour(INK.timberDark).box(gx + s * 0.06, y + rise * 0.42 + 0.04 + i * 0.075, 0, 0.05, 0.03, 0.54);
      wood.colour(timber).box(gx + s * 0.03, y - 0.06, 0, 0.08, 0.16, d);
    }
  } else { wood.colour(timber, 0.7).box(0, y - 0.13, 0, w + 1.5, 0.05, d + 1.7, 0.6, 0.6); tile.roof(0, y, 0, W, D, 2.5, w * 0.55, 0.16, 0.18, 8); tile.colour(slate, 0.8).box(0, y + 2.42, 0, w * 0.55 + 0.3, 0.3, 0.34); for (const s of [-1, 1]) tile.box(s * (w * 0.275 + 0.15), y + 2.4, 0, 0.14, 0.5, 0.46); }
  // Rafters under the eaves, round tile ends and a copper gutter along the front.
  if (fine) { const n = Math.round(W / 0.46), slope = gable ? rise / (D / 2) : 0.16; for (let i = 0; i <= n; i++) { const x = -W / 2 + 0.12 + ((W - 0.24) * i) / n; if (!gable && Math.abs(x) > w / 2 + 0.2) continue; wood.colour(timber, 0.85).bar([x, y - 0.22, D / 2 - 0.08], [x, y - 0.22 + slope * 1.0, D / 2 - 1.08], 0.045, 4); } if (gable) for (let i = 0; i < W / 0.3; i++) { const x = -W / 2 + 0.15 + i * 0.3; kit.get('paint').colour(slate, 0.85).bar([x, y + 0.01, D / 2 + 0.03], [x, y + 0.05, D / 2 - 0.08], 0.075, 6); } }
  kit.get('metal').colour('#7a5a42').bar([-W / 2 + 0.05, y - 0.14, D / 2 + 0.1], [W / 2 - 0.05, y - 0.18, D / 2 + 0.1], 0.06, 6); for (const s of [-1, 1]) kit.get('metal').bar([s * (w / 2 + 0.12), y - 0.2, D / 2 + 0.08], [s * (w / 2 + 0.12), h + 0.05, d / 2 - 0.05], 0.045, 5);
  if (r() < 0.4) { const x = (r() - 0.5) * w * 0.5; kit.get('metal').colour('#a7acb0').bar([x, y + 1.6, -0.8], [x, y + 3.9, -0.8], 0.02, 4); for (let i = 0; i < 5; i++) kit.get('metal').bar([x - 0.4 + i * 0.03, y + 3.6, -1.1 + i * 0.16], [x + 0.4 - i * 0.03, y + 3.6, -1.1 + i * 0.16], 0.008, 3); kit.get('metal').bar([x, y + 3.6, -1.15], [x, y + 3.6, -0.4], 0.01, 3); }
}

export function house(kit: Kit, ex: Extras, v: number, fine: boolean): void {
  const size = houseSize(v), { w, d, h, two, shop } = size, r = mulberry32(v * 613 + 11), wood = kit.get('wood'), plaster = kit.get('plaster'), front = d / 2;
  const timber = choose(TIMBERS, r), wall = choose(PLASTERS, r), board = r() < 0.45 ? '#33291f' : choose(['#6a4a31', '#7a5a3e', '#54402f'], r), slate = choose([INK.slate, INK.slateBlue, '#5a5750', '#46505a'], r), cloths = ['#27406b', '#8f1c12', '#2f5a45', '#5b2a55', '#c9b48a'];
  const back = 2.9, h1 = 2.9, zi = front - 0.32;
  kit.get('stone').colour('#827e74').box(0, -2.4, 0, w + 0.5, 2.68, d + 0.5, 0.6, 1);
  // Body: the back part and the upper floor are solid, the front of the ground floor is a room.
  plaster.colour(wall).box(0, 0.3, -back / 2, w, h, d - back, 0.7, 1); if (two) plaster.box(0, h1 + 0.2, front - back / 2, w, h - h1 + 0.1, back, 0.85, 1); else plaster.box(0, 2.95, front - back / 2, w, h - 2.65, back, 0.9, 1);
  for (const s of [-1, 1]) plaster.box((s * (w - 0.16)) / 2, 0.3, front - back / 2, 0.16, h1, back, 0.72, 1);
  room(kit, r, -w / 2 + 0.16, w / 2 - 0.16, 0.42, h1 + 0.02, front - back + 0.02, zi, shop, 0.75 + r() * 0.4, choose(['#ffb970', '#ffc68a', '#ffad5e', '#ffd3a2'], r));
  for (const s of [-1, 1] as const) sideWall(kit, s, size, timber, wall, board, r, fine);
  // Posts, sill and head beam of the front, and the bays between them.
  const n = Math.max(4, Math.round(w / 1.75)), bay = (w - 0.2) / n; wood.colour(timber); for (let i = 0; i <= n; i++) wood.box(-w / 2 + 0.1 + i * bay, 0.3, front - 0.04, i % n ? 0.13 : 0.2, h1, 0.16); wood.box(0, h1 - 0.12, front - 0.04, w, 0.3, 0.18).box(0, 0.3, front - 0.02, w, 0.14, 0.2);
  const open = shop ? 1 + Math.floor(r() * 2) : Math.floor(r() * n);
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + 0.1 + (i + 0.5) * bay, b = bay - 0.14, lit = 0.4 + r() * 0.45, y = 0.44, tall = h1 - 0.56;
    if (shop ? i === open || i === open + 1 || (i === open + 2 && n > 5) : false) continue;
    if (!shop && i === open) { screen(kit, x - b * 0.24, y, front - 0.13, b * 0.52, tall, timber, lit, r); continue; } // slid half open
    if (shop && i === 0) { wood.colour(board).box(x, y, front - 0.06, b, tall, 0.05, 0.75, 1); for (let q = 0; q < 6; q++) wood.colour(board, 0.75).box(x - b / 2 + 0.1 + (q * (b - 0.2)) / 5, y, front - 0.025, 0.03, tall, 0.02); continue; }
    screen(kit, x - b * 0.25, y, front - 0.1, b * 0.52, tall, timber, lit, r); screen(kit, x + b * 0.25, y, front - 0.05, b * 0.52, tall, timber, lit * (0.8 + r() * 0.3), r);
  }
  if (!shop) { wood.colour('#8a6748').box(0, 0.28, front + 0.42, w * 0.94, 0.07, 0.82); for (let i = 0; i <= 5; i++) wood.colour(timber).box(-w * 0.46 + (w * 0.92 * i) / 5, -0.3, front + 0.78, 0.09, 0.6, 0.09); kit.get('stone').colour('#9a958a').box(w * 0.1, -0.2, front + 1.15, 1.1, 0.33, 0.42); }
  // Canopy: tiles on rafters, on posts.
  const cy = h1 + 0.18, out = 1.5; kit.get('tile').colour(slate).quad([-w / 2 - 0.4, cy, front + out], [w / 2 + 0.4, cy, front + out], [w / 2 + 0.4, cy + 0.6, front], [-w / 2 - 0.4, cy + 0.6, front]).quad([-w / 2 - 0.4, cy - 0.09, front + out], [w / 2 + 0.4, cy - 0.09, front + out], [w / 2 + 0.4, cy, front + out], [-w / 2 - 0.4, cy, front + out], 0.6, 0.8);
  wood.colour(timber).quad([w / 2 + 0.4, cy - 0.08, front + out], [-w / 2 - 0.4, cy - 0.08, front + out], [-w / 2 - 0.4, cy + 0.52, front], [w / 2 + 0.4, cy + 0.52, front], 0.5, 0.35).box(0, cy - 0.22, front + out - 0.16, w + 0.7, 0.13, 0.11);
  if (fine) for (let i = 0; i <= w / 0.6; i++) { const x = -w / 2 - 0.25 + i * 0.62; if (x < w / 2 + 0.3) wood.colour(timber, 0.8).bar([x, cy - 0.12, front + out - 0.04], [x, cy + 0.44, front + 0.02], 0.035, 4); }
  for (const s of [-1, 1]) { wood.colour(timber).box((s * (w - 0.3)) / 2, 0.02, front + out - 0.18, 0.14, cy - 0.2, 0.14); kit.get('stone').colour('#928d82').box((s * (w - 0.3)) / 2, -0.3, front + out - 0.18, 0.3, 0.34, 0.3); }
  if (two) { wood.colour(timber).box(0, h1 + 0.66, front + 0.02, w, 0.16, 0.12).box(0, h + 0.08, front, w, 0.2, 0.16); for (const x of [-0.5, -0.17, 0.17, 0.5]) wood.box(x * (w - 0.14), h1 + 0.7, front + 0.01, 0.15, h - h1 - 0.45, 0.1); upperFront(kit, ex, size, timber, r, fine); }
  roof(kit, size, timber, slate, r, fine, wall);
  if (shop) {
    // Split curtain over the opening, a hanging board and a name over the canopy.
    const x0 = -w / 2 + 0.1 + open * bay, hue = choose(cloths, r); wood.colour(timber).bar([x0, 2.62, front + 0.12], [x0 + bay * 2, 2.62, front + 0.12], 0.02, 5); for (let i = 0; i < 5; i++) { ex.cloth.colour(hue, 0.9 + r() * 0.2); cloth(ex.cloth, [x0 + 0.05 + (i * (bay * 2 - 0.1)) / 5, 2.62, front + 0.13], [x0 + 0.02 + ((i + 0.95) * (bay * 2 - 0.1)) / 5, 2.62, front + 0.13], 0.72, 2, 3, 0.03); }
    const cell = SIGN_CELLS.wide[v % SIGN_CELLS.wide.length]!, sy = cy + 0.46; wood.colour(INK.timberDark).box(0, sy - 0.05, front + 0.62, 3.0, 0.78, 0.08); signQuad(ex, 0, sy, front + 0.665, 2.88, 0.68, 0, cell);
    const tall = SIGN_CELLS.tall[(v * 3) % SIGN_CELLS.tall.length]!, sx = w / 2 + 0.05; inside(kit, pose(sx, 3.55, front + 0.5), () => { kit.get('wood').colour(INK.timberDark).box(0, 0, 0, 0.1, 1.62, 0.5); }); for (const s of [-1, 1]) signQuad(ex, sx + s * 0.056, 3.59, front + 0.5, 0.44, 1.54, (s * Math.PI) / 2, tall);
    kit.get('metal').colour('#3a3c40').bar([sx, 5.1, front], [sx, 5.1, front + 0.75], 0.02, 4);
  }
}

/** Board from the sign sheet, standing at (x, y, z) and facing `yaw`. */
export function signQuad(ex: Extras, x: number, y: number, z: number, w: number, h: number, yaw: number, cell: readonly [number, number, number, number]): void {
  const c = Math.cos(yaw), s = Math.sin(yaw), n: V3 = [s, 0, c], b = ex.sign, P = (u: number): V3 => [x + c * u, y, z - s * u], a = P(-w / 2), e = P(w / 2);
  const i0 = b.vertex(a, n, cell[0], cell[1]), i1 = b.vertex(e, n, cell[2], cell[1]), i2 = b.vertex([e[0], y + h, e[2]], n, cell[2], cell[3]), i3 = b.vertex([a[0], y + h, a[2]], n, cell[0], cell[3]); b.tri(i0, i1, i2); b.tri(i0, i2, i3);
}
