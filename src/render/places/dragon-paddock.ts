import { Group, Matrix4, Mesh, MeshStandardMaterial, PlaneGeometry } from 'three';
import { lerp, mulberry32, smoothstep } from '../../core/math.ts';
import type { Terrain } from '../../core/terrain.ts';
import { INK, Kit, type KitMaterials, place } from '../kit.ts';
import { type Layout, roadSpot } from '../layout.ts';
import type { QualityProfile } from '../quality.ts';
import { BOARD_COUNT, boardTexture } from '../signs.ts';
import { type CardRow, crowdCards } from './arena-crowd.ts';
import { faceOut, inside, pose, type V3 } from './docks-chunks.ts';
import { ExtraParts, flag } from './dragon-cloth.ts';
import { signQuad } from './dragon-house.ts';
import { onlookers } from './dragon-people.ts';
import { bench, choose, disc, pots, type Rnd } from './dragon-props.ts';
import { SIGN_CELLS } from './dragon-signs.ts';

/** Pit building, control tower, paddock and grandstand of Dragon Pass. Local axes: +z towards the track, x along it. */

const TEAM = ['#a3261a', '#1f4d6b', '#c98f2e', '#2f6148', '#6a3a5a', '#d9d5ca'] as const;

/** A car under its dust sheet, nose towards +z. */
function sheetedCar(kit: Kit, hue: string): void {
  const b = kit.get('plaster').colour(hue), rows = 14, cols = 8, top = (t: number) => 0.62 + 0.62 * smoothstep(0.24, 0.44, t) * (1 - smoothstep(0.66, 0.86, t)) + 0.06 * Math.sin(t * 9), id: number[] = [];
  const at = (i: number, j: number): V3 => { const t = i / rows, q = (j / cols) * 2 - 1, e = Math.abs(q), h = top(t) * smoothstep(0, 0.07, t) * (1 - smoothstep(0.94, 1, t)); return [q * (0.95 - 0.10 * smoothstep(0.8, 0.2, e)) + 0.02 * Math.sin(i * 2.2), h * (1 - e ** 5) + 0.04 + 0.02 * Math.sin(i * 1.7 + j), (t - 0.5) * 4.6]; };
  for (let i = 0; i <= rows; i++) for (let j = 0; j <= cols; j++) { const p = at(i, j), a = at(Math.min(rows, i + 1), j), c = at(Math.max(0, i - 1), j), e = at(i, Math.min(cols, j + 1)), f = at(i, Math.max(0, j - 1)), u = [a[0] - c[0], a[1] - c[1], a[2] - c[2]] as const, v = [e[0] - f[0], e[1] - f[1], e[2] - f[2]] as const, n: V3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) || 1; id.push(b.vertex(p, [n[0] / l, n[1] / l, n[2] / l], p[0], p[2], 0.8 + 0.2 * p[1])); }
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) { const k = i * (cols + 1) + j; b.tri(id[k]!, id[k + cols + 1]!, id[k + 1]!); b.tri(id[k + 1]!, id[k + cols + 1]!, id[k + cols + 2]!); }
}

function tyreStack(kit: Kit, n: number): void { for (let q = 0; q < n; q++) { kit.get('paint').colour('#191a1c').cylinder(0, q * 0.27, 0, 0.33, 0.35, 0.09, 14, false).cylinder(0, q * 0.27 + 0.09, 0, 0.35, 0.33, 0.13, 14); kit.get('metal').colour('#8b9096').cylinder(0, q * 0.27 + 0.20, 0, 0.2, 0.2, 0.025, 10); } }

/** Tool chest on castors, drawers in two colours. */
function chest(kit: Kit, hue: string): void {
  const p = kit.get('paint').colour(hue).box(0, 0.12, 0, 0.9, 0.86, 0.5, 0.85, 1); p.colour('#1d1f22').box(0, 0.98, 0, 0.94, 0.05, 0.54); for (let i = 0; i < 5; i++) { p.colour('#24272b').box(0, 0.2 + i * 0.155, 0.255, 0.84, 0.012, 0.01); kit.get('metal').colour('#c4c9ce').box(0, 0.29 + i * 0.155, 0.265, 0.5, 0.018, 0.02); }
  for (const x of [-0.36, 0.36]) for (const z of [-0.18, 0.18]) p.colour('#17181a').cylinder(x, 0, z, 0.05, 0.05, 0.12, 6);
}

function garage(kit: Kit, i: number, x: number, bay: number, r: Rnd, crew: Matrix4[], base: Matrix4): void {
  const clear = bay - 1.1, h = 3.35, x0 = x - clear / 2, x1 = x + clear / 2, g = kit.get('glow'), p = kit.get('paint'), m = kit.get('metal'), team = TEAM[i % TEAM.length]!, shut = i % 4 === 3 ? 1 : i % 4 === 1 ? 0.35 : 0.08;
  // Room behind the door: pale floor, team colour along the walls, strip lamps.
  const zb = -6.6, zf = 1.0, lit = 0.62; faceOut(g.colour('#c9ccd0', lit * 0.62), [x0, 0.03, zb], [x1 - x0, 0, 0], [0, h, 0], [0, 0, 1], 0.7, 1.1); for (const s of [-1, 1]) { faceOut(g.colour('#c9ccd0', lit * 0.45), [s < 0 ? x0 : x1, 0.03, zb], [0, 0, zf - zb], [0, h, 0], [-s, 0, 0], 0.7, 1); faceOut(g.colour(team, lit), [s < 0 ? x0 + 0.02 : x1 - 0.02, 1.1, zb], [0, 0, zf - zb], [0, 0.5, 0], [-s, 0, 0]); }
  faceOut(g.colour('#9a9da2', lit * 0.5), [x0, 0.035, zb], [x1 - x0, 0, 0], [0, 0, zf - zb], [0, 1, 0]); faceOut(g.colour('#5d6166', lit * 0.5), [x0, h, zb], [x1 - x0, 0, 0], [0, 0, zf - zb], [0, -1, 0]); faceOut(g.colour(team, lit), [x0, 1.1, zb + 0.02], [x1 - x0, 0, 0], [0, 0.5, 0], [0, 0, 1]);
  for (const q of [-0.27, 0.27]) g.colour('#eef4ff', 2.4).box(x + q * clear, h - 0.12, -2.4, 0.14, 0.05, 4.4);
  if (shut < 1) {
    inside(kit, pose(x + 0.2 * (r() - 0.5), 0.04, -2.9, r() < 0.5 ? 0 : Math.PI), () => sheetedCar(kit, choose(['#8f9aa6', '#7d2a22', '#3d4f63', '#c7c2b4'], r))); inside(kit, pose(x1 - 0.6, 0.03, -4.6, -Math.PI / 2), () => chest(kit, team)); inside(kit, pose(x1 - 0.6, 0.03, -3.4, -Math.PI / 2), () => chest(kit, team));
    for (let k = 0; k < 3; k++) inside(kit, pose(x0 + 0.5, 0.03, -5.6 + k * 0.85), () => tyreStack(kit, 2 + Math.floor(r() * 3)));
    g.colour('#cfe4ff', 0.9).box(x - clear * 0.28, 1.75, zb + 0.06, 1.0, 0.6, 0.03); g.colour('#7fe0a0', 0.8).box(x - clear * 0.28 - 0.2, 1.95, zb + 0.08, 0.4, 0.08, 0.01);
  }
  // Roller door in its rails, partly down; the box above it and the number.
  const low = h * (1 - shut) + 0.03, n = Math.ceil((h - low) / 0.2); for (let q = 0; q < n; q++) m.colour('#b7bcc1', 0.86 + 0.14 * (q % 2)).box(x, low + q * 0.2, 1.02, clear, Math.min(0.19, h - low - q * 0.2 + 0.03), 0.05); p.colour('#d9a21c').box(x, low - 0.03, 1.03, clear, 0.06, 0.07);
  for (const s of [-1, 1]) m.colour('#73797f').box(x + s * (clear / 2 + 0.05), 0, 1.06, 0.12, h, 0.14); p.colour(team).box(x, h + 0.02, 1.32, clear + 0.5, 0.62, 0.14).colour('#1a1b1e').box(x, h + 0.02, 1.3, 1.05, 0.62, 0.22); g.colour('#ffe9c2', 1.3); const d = String(i + 1); [...d].forEach((ch, k) => digit(kit, Number(ch), x + (k - (d.length - 1) / 2) * 0.3, h + 0.1, 1.42, 0.2, 0.42));
  // Box in front: painted bay, wheels, jack, air hose on a boom, crew.
  p.colour(team).box(x, 0.026, 4.0, clear, 0.012, 0.1).box(x - clear / 2, 0.026, 6.0, 0.1, 0.012, 4.0).box(x + clear / 2, 0.026, 6.0, 0.1, 0.012, 4.0); p.colour('#ece9e2').box(x - 1.5, 0.027, 7.9, 0.12, 0.012, 1.2).box(x + 1.5, 0.027, 7.9, 0.12, 0.012, 1.2);
  if (shut < 1) {
    for (const s of [-1, 1]) if (r() < 0.8) inside(kit, pose(x + s * (clear * 0.40), 0.03, 2.4 + r() * 0.7), () => tyreStack(kit, 2 + Math.floor(r() * 3)));
    m.colour('#9aa1a7').bar([x - clear * 0.42, 3.95, 1.3], [x - clear * 0.42, 3.95, 5.6], 0.06, 6).bar([x - clear * 0.42, 4.6, 1.3], [x - clear * 0.42, 4.0, 4.6], 0.025, 4); for (let q = 0; q < 5; q++) p.colour(q % 2 ? '#c8281c' : '#1b1c1e').bar([x - clear * 0.42, 3.93 - q * 0.52, 5.5 + 0.1 * Math.sin(q)], [x - clear * 0.42, 3.41 - q * 0.52, 5.5 + 0.1 * Math.sin(q + 1)], 0.022, 5);
    p.colour('#c8281c').box(x + 1.7, 0.06, 3.1, 0.28, 0.12, 0.9); m.colour('#b6bbc0').bar([x + 1.7, 0.15, 3.5], [x + 1.7, 0.95, 4.2], 0.025, 5); for (let k = 0; k < 2 + Math.floor(r() * 3); k++) crew.push(base.clone().multiply(pose(x + (r() - 0.5) * clear * 0.8, 0.02, 1.9 + r() * 1.4, (r() - 0.5) * 2.4)));
  } else inside(kit, pose(x, 0.02, 1.7), () => bench(kit, 2));
}

/** Seven bars, enough for a lit number. */
const SEGMENTS = [0b1110111, 0b0100100, 0b1011101, 0b1101101, 0b0101110, 0b1101011, 0b1111011, 0b0100101, 0b1111111, 0b1101111];
function digit(kit: Kit, n: number, x: number, y: number, z: number, w: number, h: number): void {
  const g = kit.get('glow'), on = SEGMENTS[n]!, t = 0.045, has = (k: number) => (on >> k) & 1, H = h / 2;
  if (has(0)) g.box(x, y + h - t, z, w, t, 0.02); if (has(1)) g.box(x - w / 2, y + H, z, t, H, 0.02); if (has(2)) g.box(x + w / 2, y + H, z, t, H, 0.02); if (has(3)) g.box(x, y + H - t / 2, z, w, t, 0.02); if (has(4)) g.box(x - w / 2, y, z, t, H, 0.02); if (has(5)) g.box(x + w / 2, y, z, t, H, 0.02); if (has(6)) g.box(x, y, z, w, t, 0.02);
}

function lounge(kit: Kit, len: number, bays: number, r: Rnd, fine: boolean, guests: Matrix4[], base: Matrix4): void {
  const y0 = 4.55, y1 = 7.35, zg = 0.0, g = kit.get('glow'), m = kit.get('metal'), glass = kit.get('glass'), wood = kit.get('wood'), p = kit.get('paint'), n = bays * 3, step = (len - 3) / n;
  p.colour('#d9d4c8').box(0, y0, -5.4, len - 3, y1 - y0, 6.4, 0.85, 1);
  for (let i = 0; i < n; i++) {
    const x = -(len - 3) / 2 + (i + 0.5) * step, dark = r() < 0.3;
    // Pane: dark glass with a lit ceiling and the backs of chairs behind it.
    if (dark) faceOut(glass.colour('#2b363f'), [x - step / 2 + 0.05, y0 + 0.12, zg], [step - 0.1, 0, 0], [0, y1 - y0 - 0.2, 0], [0, 0, 1]);
    else { faceOut(g.colour('#7a5c3c', 0.42), [x - step / 2 + 0.05, y0 + 0.12, zg - 1.9], [step - 0.1, 0, 0], [0, y1 - y0 - 0.2, 0], [0, 0, 1], 0.8, 1.2); faceOut(g.colour('#c79a62', 0.5), [x - step / 2 + 0.05, y1 - 0.1, zg - 1.9], [step - 0.1, 0, 0], [0, 0, 1.9], [0, -1, 0]); faceOut(g.colour('#4a3626', 0.4), [x - step / 2 + 0.05, y0 + 0.12, zg - 1.9], [step - 0.1, 0, 0], [0, 0, 1.9], [0, 1, 0]); g.colour('#ffdca6', 2.2).sphere(x, y1 - 0.5, zg - 1.0, 0.09, 6); if (i % 2) g.colour('#2a2018', 0.5).box(x, y0 + 0.12, zg - 0.9, 1.1, 0.75, 0.6).box(x - 0.8, y0 + 0.12, zg - 0.9, 0.4, 0.95, 0.4); }
    m.colour('#4c5157').box(x - step / 2, y0, zg + 0.02, 0.07, y1 - y0, 0.12); m.box(x, y0 + 0.98, zg + 0.02, step, 0.04, 0.07);
  }
  m.colour('#4c5157').box(0, y0, zg + 0.02, len - 3, 0.14, 0.14).box(0, y1 - 0.08, zg + 0.02, len - 3, 0.12, 0.14);
  // Balcony with timber deck, steel rail and wires; people leaning on it.
  wood.colour('#8a6a4c').box(0, 4.5, 1.55, len + 2, 0.07, 2.9); m.colour('#c2c7cb').bar([-len / 2, 5.62, 2.9], [len / 2, 5.62, 2.9], 0.035, 6); for (let k = 0; k < 4; k++) m.colour('#9aa0a6').bar([-len / 2, 4.78 + k * 0.2, 2.9], [len / 2, 4.78 + k * 0.2, 2.9], 0.009, 3); for (let i = 0; i <= bays * 4; i++) m.colour('#7b8187').box(-len / 2 + (len * i) / (bays * 4), 4.55, 2.9, 0.05, 1.05, 0.05);
  for (let i = 0; i < bays * 5; i++) { const x = (r() - 0.5) * (len - 6); guests.push(base.clone().multiply(pose(x, 4.57, 2.35 - r() * 0.5, (r() - 0.5) * 0.8))); }
  // Deep eaves in the old manner: rafters, purlins, a tiled skirt and a flat roof with plant on it.
  const ye = 7.42, out = 4.1; wood.colour(INK.timber).box(0, ye, -2.4, len + 3.4, 0.16, 12.8, 0.7, 0.8); const every = fine ? 0.9 : 2.7; for (let x = -len / 2 - 1.4; x <= len / 2 + 1.4; x += every) wood.colour('#7a4c2c').bar([x, ye - 0.05, out], [x, ye + 0.0, -0.2], 0.065, 4); wood.colour(INK.vermilionDark).box(0, ye - 0.32, 2.85, len + 2.6, 0.24, 0.24); for (let i = 0; i <= bays; i++) wood.colour(INK.vermilionDark).box(-len / 2 + (len * i) / bays, 4.5, 2.85, 0.2, 2.7, 0.2);
  p.colour(INK.vermilion).box(0, ye - 0.02, out + 0.05, len + 3.6, 0.26, 0.1); kit.get('tile').colour(INK.slate).quad([-len / 2 - 1.8, ye + 0.16, out + 0.15], [len / 2 + 1.8, ye + 0.16, out + 0.15], [len / 2 + 1.0, ye + 1.05, 1.3], [-len / 2 - 1.0, ye + 1.05, 1.3]).box(0, ye + 0.16, -3.4, len + 2.0, 0.9, 9.4, 0.8, 1); for (let i = 0; i < 6; i++) { const x = (i - 2.5) * len * 0.15; p.colour('#b8bab6').box(x, ye + 1.05, -4.5, 2.2, 1.2, 1.6, 0.8, 1); kit.get('metal').colour('#6f757b').cylinder(x - 0.5, ye + 2.25, -4.5, 0.42, 0.42, 0.12, 12).cylinder(x + 0.5, ye + 2.25, -4.5, 0.42, 0.42, 0.12, 12); }
}

function tower(kit: Kit, x: number): void {
  const c = kit.get('concrete'), g = kit.get('glass'), p = kit.get('paint'), w = kit.get('wood'), m = kit.get('metal'); c.colour('#cfcabd').box(x, 7.4, -3.5, 6.4, 5.4, 6.4, 0.85, 1); for (let i = 0; i < 9; i++) w.colour('#7a5236').box(x - 2.9 + i * 0.72, 7.6, -0.24, 0.12, 5.0, 0.12);
  const y = 12.8; p.colour('#e8e4da').box(x, y, -3.3, 8.4, 0.35, 8.4); g.colour('#26313a'); for (const [dx, dz, yaw] of [[0, 4.0, 0], [0, -4.0, Math.PI], [4.0, 0, Math.PI / 2], [-4.0, 0, -Math.PI / 2]] as const) inside(kit, pose(x + dx, y + 0.35, -3.3 + dz, yaw), () => { faceOut(kit.get('glass').colour('#26313a'), [-4.0, 0.8, 0], [8.0, 0, 0], [0, 1.7, 0.42], [0, 0, 1]); kit.get('paint').colour('#ddd8cc').box(0, 0, -0.05, 8.0, 0.8, 0.1); for (let i = 0; i <= 6; i++) kit.get('metal').colour('#4c5157').bar([-4 + i * 1.333, 0.8, 0.02], [-4 + i * 1.333, 2.5, 0.44], 0.05, 4); });
  kit.get('wood').colour(INK.timber).box(x, y + 2.85, -3.3, 10.6, 0.14, 10.6, 0.7, 0.8); kit.get('tile').colour(INK.slate).roof(x, y + 3.0, -3.3, 11.2, 11.2, 2.3, 2.2, 0.5, 0.16, 8); p.colour(INK.gold).cylinder(x, y + 5.2, -3.3, 0.16, 0.04, 0.8, 8); m.colour('#8d949a').bar([x + 3, y + 4, -5], [x + 3, y + 8.5, -5], 0.05, 6); for (let i = 0; i < 4; i++) m.bar([x + 2.5, y + 6 + i * 0.6, -5], [x + 3.5, y + 6 + i * 0.6, -5], 0.015, 4); kit.get('glow').colour('#ff5a3c', 5).sphere(x + 3, y + 8.55, -5, 0.09, 6);
  // Clock and timing face towards the track.
  p.colour('#15171a').box(x, 9.0, -0.16, 3.4, 2.4, 0.16); [0, 0, 2, 4].forEach((d, i) => { kit.get('glow').colour('#ffb04a', 2.6); digit(kit, d, x - 1.05 + i * 0.6 + (i > 1 ? 0.3 : 0), 10.0, -0.06, 0.4, 0.9); }); [1, 7].forEach((d, i) => { kit.get('glow').colour('#6fd0ff', 1.8); digit(kit, d, x - 0.3 + i * 0.5, 9.2, -0.06, 0.28, 0.6); });
}

function transporter(kit: Kit, hue: string, r: Rnd): void {
  const p = kit.get('paint'), m = kit.get('metal'); p.colour(hue).box(0, 1.0, 0, 11, 2.75, 2.6, 0.86, 1); p.colour('#e9e6dd').box(0, 1.5, 1.305, 10.6, 0.5, 0.012).box(0, 1.5, -1.305, 10.6, 0.5, 0.012); m.colour('#a9aeb3').box(0, 3.75, 0, 11.05, 0.05, 2.64); p.colour('#1b1c1f').box(0, 0.6, 0, 10.6, 0.4, 2.0);
  for (let i = 0; i < 4; i++) for (const s of [-1, 1]) m.colour('#4d5257').box(-3.2 + i * 1.7, 0.45, s * 1.24, 1.6, 0.55, 0.05); inside(kit, pose(7.2, 0, 0), () => { const c = kit.get('paint').colour('#e6e2d8'); c.box(0, 0.55, 0, 2.3, 1.2, 2.5, 0.85, 1); c.box(-0.2, 1.75, 0, 1.9, 1.3, 2.4); faceOut(kit.get('glass').colour('#1b242b'), [1.16, 1.75, -1.15], [0, 0, 2.3], [-0.35, 1.05, 0], [1, 0.3, 0]); kit.get('paint').colour('#24272a').box(1.16, 0.62, 0, 0.06, 0.55, 1.6).colour(hue).box(0, 3.05, 0, 1.6, 0.35, 2.3); for (const s of [-1, 1]) { faceOut(kit.get('glass').colour('#1b242b'), [-0.4, 1.85, s * 1.206], [1.1, 0, 0], [0, 0.85, 0], [0, 0, s]); kit.get('glass').colour('#dfe6ea').box(1.17, 0.78, s * 0.95, 0.05, 0.22, 0.4); kit.get('paint').colour('#1a1b1e').box(1.1, 1.9, s * 1.42, 0.12, 0.5, 0.18); } });
  for (const x of [-4.2, -3.05, 6.4, 8.0]) for (const s of [-1, 1]) inside(kit, new Matrix4().makeRotationY(Math.PI / 2).setPosition(x, 0.5, s * 1.08), () => { disc(kit.get('paint').colour('#141517'), 0, 0, 0, 0.5, 0.3, 14, 0.03); disc(kit.get('metal').colour('#a6abb0'), 0, 0, 0, 0.27, 0.32, 10); }); void r;
}

export function buildPits(terrain: Terrain, layout: Layout, mats: KitMaterials, quality: QualityProfile): Group {
  const group = new Group(), P = layout.pits, track = terrain.track, mid = (P.from + P.to) / 2, c = roadSpot(track, terrain, mid, P.d), len = P.to - P.from - 8, y = track.pointAt(mid, 0).y + 0.05, base = pose(c.x, y, c.z, c.yaw - Math.PI / 2), r = mulberry32(2024), fine = quality.lod >= 0.7, n = 12, bay = len / n, crew: Matrix4[] = [];
  const kit = new Kit(), ex = new ExtraParts();
  ex.at(base, () => kit.at(base, () => {
    const conc = kit.get('concrete'), paint = kit.get('paint'), metal = kit.get('metal');
    conc.colour('#a5a29a').box(0, -1.5, -1, len + 14, 1.52, 26); for (let i = 0; i <= 14; i++) conc.colour('#77746d').box(-len / 2 - 6 + i * ((len + 12) / 14), 0.021, 5.6, 0.03, 0.004, 12.6); conc.box(0, 0.021, 6.6, len + 13, 0.004, 0.03); metal.colour('#53575b').box(0, 0.022, 3.75, len, 0.008, 0.22);
    // Structure: piers, beam, and the back of the building.
    conc.colour('#d3cec1').box(0, 3.85, -2.6, len, 0.72, 8.8, 0.9, 1).box(0, 0, -7.4, len, 3.9, 1.4, 0.8, 1); for (let i = 0; i <= n; i++) { const x = -len / 2 + i * bay; conc.colour('#c6c2b7').box(x, 0, -2.6, 1.05, 3.9, 8.8, 0.75, 1); paint.colour('#d9a21c').box(x, 0.0, 1.83, 1.07, 0.9, 0.03).colour('#1c1d1f'); for (let q = 0; q < 3; q++) paint.box(x, 0.12 + q * 0.3, 1.848, 1.06, 0.13, 0.006); metal.colour('#6f757b').bar([x + 0.4, 0, 1.92], [x + 0.4, 4.5, 1.92], 0.05, 6); if (i % 3 === 1) { paint.colour('#b3221a').box(x, 1.25, 1.9, 0.34, 0.6, 0.16); } }
    for (let i = 0; i < n; i++) garage(kit, i, -len / 2 + (i + 0.5) * bay, bay, r, crew, base);
    lounge(kit, len, n, r, fine, crew, base); tower(kit, -len / 2 + 4);
    paint.colour('#d8d5cc').box(0, 0.025, 10.2, len, 0.012, 0.14); for (let i = 0; i < 5; i++) inside(kit, pose(-len / 2 + 12 + i * 20, 0.02, -11.2, i % 2 ? Math.PI : 0), () => transporter(kit, TEAM[i]!, r));
    for (const s of [-1, 1]) { inside(kit, pose(s * (len / 2 + 3.2), 0.02, 1.4), () => pots(kit, r, 5, 3)); signQuad(ex, s * (len / 2 + 0.55), 1.2, -1.2, 3.2, 1.9, (s * Math.PI) / 2, SIGN_CELLS.board[3]!); }
    for (let i = 0; i < 7; i++) { const x = -len / 2 + 12 + i * ((len - 14) / 6); metal.colour('#c5cace').bar([x, 8.4, 0.6], [x, 13.2, 0.6], 0.045, 6); flag(ex, [x, 13.1, 0.6], 2.3, 1.35, TEAM[(i * 5) % TEAM.length]!, i); }
  }));
  group.add(kit.build(mats), ex.build(), onlookers(crew)); return group;
}

/** Roofed grandstand: stepped terraces with single seats, stairs, trusses, a planked back and a full house. */
export function buildStand(terrain: Terrain, layout: Layout, mats: KitMaterials, quality: QualityProfile): Group {
  const S = layout.stand, track = terrain.track, mid = (S.from + S.to) / 2, len = S.to - S.from, spot = roadSpot(track, terrain, mid, S.d), base = pose(spot.x, track.pointAt(mid, 0).y, spot.z, spot.yaw - Math.PI / 2), fine = quality.lod >= 0.7, r = mulberry32(88), kit = new Kit(), ex = new ExtraParts(), rows = 11, bays = 8, bay = len / bays, rise = 0.47, tread = 0.82, z0 = 5.0, y0 = 1.55;
  const near: Matrix4[] = [], cards: CardRow[] = [], group = new Group(), front = fine ? 2 : 0;
  ex.at(base, () => kit.at(base, () => {
    const c = kit.get('concrete'), m = kit.get('metal'), p = kit.get('paint'), w = kit.get('wood'), glow = kit.get('glow');
    c.colour('#b5b1a6').box(0, -1.4, z0 + 0.95, len + 0.6, y0 + 1.35, 0.35, 0.65, 1); c.colour('#c9c5ba').box(0, y0 - 0.05, z0 + 0.95, len + 0.7, 0.12, 0.5); for (let i = 0; i <= bays * 4; i++) { const x = -len / 2 + (len * i) / (bays * 4); m.colour('#8f959b').box(x, y0 + 0.05, z0 + 0.95, 0.05, 0.95, 0.05); if (i % 4 === 0) c.colour('#8f8b81').box(x, -1.4, z0 + 1.14, 0.45, y0 + 1.3, 0.1, 0.6, 1); } m.colour('#c5cacf').bar([-len / 2, y0 + 1.0, z0 + 0.95], [len / 2, y0 + 1.0, z0 + 0.95], 0.035, 6).bar([-len / 2, y0 + 0.55, z0 + 0.95], [len / 2, y0 + 0.55, z0 + 0.95], 0.02, 4);
    for (let q = 0; q < rows; q++) {
      const y = y0 + q * rise, z = z0 - q * tread; c.colour('#aaa69b').box(0, y - 0.62, z, len, 0.62, tread + 0.02, 0.5, 1); p.colour('#8c887d').box(0, y + 0.001, z + tread / 2 - 0.02, len, 0.004, 0.035);
      for (let b = 0; b < bays; b++) {
        const a = -len / 2 + b * bay + 0.75, e = a + bay - 1.5, seats = Math.floor((e - a) / 0.56), points: V3[] = [], hue = (b + (q > 6 ? 1 : 0)) % 2 ? '#a3261a' : '#e2ddd0';
        // Half steps with yellow noses in the aisles.
        if (q < rows - 1) { c.colour('#b9b5aa').box(a - 0.75, y, z - tread * 0.27, 1.25, rise * 0.5, tread * 0.5, 0.8, 1); p.colour('#d9a21c').box(a - 0.75, y + rise * 0.5, z - tread * 0.05, 1.25, 0.012, 0.05); }
        if (q % 3 === 1) m.colour('#b5babf').bar([a - 0.75, y + 0.9, z], [a - 0.75, y + 0.9 - rise * 1.9, z + tread * 1.9], 0.022, 5).bar([a - 0.75, y, z], [a - 0.75, y + 0.9, z], 0.022, 5);
        for (let i = 0; i < seats; i++) { const x = a + 0.28 + i * 0.56; if (fine) { p.colour(hue, 0.94 + 0.1 * r()).box(x, y + 0.37, z - 0.08, 0.44, 0.045, 0.40).box(x, y + 0.42, z - 0.29, 0.44, 0.34, 0.04); } if (q < front) { if (r() < 0.86) near.push(base.clone().multiply(pose(x + (r() - 0.5) * 0.1, y, z - 0.1, (r() - 0.5) * 0.7, 0.95 + r() * 0.1))); } }
        if (!fine) p.colour(hue).box((a + e) / 2, y + 0.37, z - 0.08, e - a, 0.05, 0.4).box((a + e) / 2, y + 0.42, z - 0.29, e - a, 0.32, 0.04); else m.colour('#5d6267').box((a + e) / 2, y + 0.2, z - 0.24, e - a, 0.05, 0.05);
        if (q >= front) { for (let k = 0; k <= 2; k++) points.push([lerp(a, e, k / 2), y + 0.30, z - 0.02]); cards.push({ points, facing: 1, empty: 0.14 + 0.16 * r(), shade: 0.9 - 0.035 * q }); }
      }
    }
    // Back wall in boards between concrete piers, with a band of light below the roof.
    const zb = z0 - rows * tread - 0.35, yt = y0 + rows * rise, H = 11.4; c.colour('#bdb9ae').box(0, -1.4, zb, len, yt + 1.4, 0.3, 0.6, 1); w.colour('#7a5438').box(0, yt, zb, len, 2.5, 0.12, 0.8, 1); for (let i = 0; i < len / (fine ? 0.5 : 1.5); i++) w.colour('#5f412b').box(-len / 2 + 0.25 + i * (fine ? 0.5 : 1.5), yt, zb + 0.09, 0.05, 2.5, 0.06); glow.colour('#ffd9a0', 0.9).box(0, yt + 2.62, zb, len - 2, 0.35, 0.06);
    // Trusses leaning out over the seats, purlins, sheet and gutter.
    const yb = H - 0.2, tip: [number, number] = [z0 + 1.9, H - 1.15], root: [number, number] = [zb - 0.1, H + 0.55]; const lineY = (z: number, k: number) => lerp(root[1] - k * 1.55, tip[1] - k * 0.12, (z - root[0]) / (tip[0] - root[0]));
    for (let i = 0; i <= bays; i++) { const x = -len / 2 + i * bay; c.colour('#a9a59b').box(x, -1.4, zb - 0.45, 0.8, H - 1.0, 0.8, 0.6, 1); m.colour('#e3dfd6').bar([x, lineY(root[0], 0), root[0]], [x, lineY(tip[0], 0), tip[0]], 0.09, 7).bar([x, lineY(root[0], 1), root[0]], [x, lineY(tip[0], 1), tip[0]], 0.085, 7).bar([x, yt + 1.2, zb - 0.4], [x, lineY(root[0], 0), root[0]], 0.13, 7); const w0 = 9; for (let k = 0; k < w0; k++) { const za = lerp(root[0], tip[0], k / w0), zc = lerp(root[0], tip[0], (k + 1) / w0); m.colour('#cfcbc2').bar([x, lineY(za, k % 2), za], [x, lineY(zc, (k + 1) % 2), zc], 0.045, 5); } m.bar([x, yb + 1.6, zb - 1.4], [x, lineY(lerp(root[0], tip[0], 0.55), 0), lerp(root[0], tip[0], 0.55)], 0.03, 5).bar([x, H - 1.2, zb - 0.6], [x, yb + 1.6, zb - 1.4], 0.06, 6); }
    for (let k = 0; k <= 7; k++) { const z = lerp(root[0], tip[0], k / 7), y = lineY(z, 0) + 0.12; m.colour('#8f959b').box(0, y, z, len + 1.6, 0.12, 0.08); } const A: V3 = [-len / 2 - 0.9, lineY(tip[0], 0) + 0.24, tip[0] + 0.1], D: V3 = [-len / 2 - 0.9, lineY(root[0], 0) + 0.24, root[0] - 0.7], L = len + 1.8;
    faceOut(p.colour('#b8bdb9'), A, [L, 0, 0], [0, D[1] - A[1], D[2] - A[2]], [0, 1, 0]); faceOut(p.colour('#6d6a63'), [A[0], A[1] - 0.03, A[2]], [L, 0, 0], [0, D[1] - A[1], D[2] - A[2]], [0, -1, 0]); if (fine) for (let i = 0; i <= L / 0.9; i++) p.colour('#a3a8a4').bar([A[0] + i * 0.9, A[1] + 0.03, A[2]], [A[0] + i * 0.9, D[1] + 0.03, D[2]], 0.03, 3);
    p.colour(INK.vermilion).box(0, A[1] - 0.52, A[2] + 0.02, L, 0.6, 0.12).colour(INK.gold).box(0, A[1] - 0.50, A[2] + 0.09, L, 0.05, 0.02); m.colour('#6f757b').bar([-L / 2, A[1] + 0.06, A[2] + 0.14], [L / 2, A[1] + 0.06, A[2] + 0.14], 0.07, 6);
    for (let i = 0; i < 16; i++) { const x = -len / 2 + 3 + (i * (len - 6)) / 15; p.colour('#26282b').box(x, lineY(3, 1) - 0.18, 3, 0.5, 0.14, 0.35); glow.colour('#ffe6bf', 2.4).box(x, lineY(3, 1) - 0.20, 3, 0.42, 0.03, 0.28); if (i % 4 === 2) { p.colour('#1c1d20').box(x, lineY(4.6, 1) - 0.8, 4.6, 0.45, 0.7, 0.4); } }
    for (let i = 0; i <= bays; i++) { const x = -len / 2 + i * bay, y = H + 0.7; m.colour('#c5cace').bar([x, y, zb], [x, y + 4.4, zb], 0.045, 6); flag(ex, [x, y + 4.3, zb], 2.4, 1.4, TEAM[(i * 5 + 2) % TEAM.length]!, i + 9); }
    // Closed ends with stairs up the side.
    for (const s of [-1, 1]) { const x = s * (len / 2 + 0.12); for (let q = 0; q < rows; q++) c.colour('#b5b1a6').box(x, -1.4, z0 - q * tread, 0.24, y0 + q * rise + 2.2, tread + 0.01, 0.55, 1); m.colour('#c5cacf').bar([x, y0 + 0.95, z0 + 0.4], [x, y0 + rows * rise + 0.95, z0 - rows * tread + 0.4], 0.03, 5); }
  }));
  const crowd = crowdCards(cards); crowd.matrix.copy(base); group.add(kit.build(mats), ex.build(), crowd); if (near.length) group.add(onlookers(near, 'sit'));
  const mat = new MeshStandardMaterial({ map: boardTexture(), roughness: 0.5 }), strip = new PlaneGeometry(9.6, 1.1);
  for (let i = 0; i < 9; i++) { const q = strip.clone(), uv = q.attributes.uv!, row = (i * 5) % BOARD_COUNT; for (let k = 0; k < 4; k++) uv.setY(k, 1 - (row + (uv.getY(k) > 0.5 ? 0.02 : 0.98)) / BOARD_COUNT); const b: Mesh = place(q, mat, false); b.matrix.copy(base).multiply(pose(-len / 2 + 6 + i * 10, 0.72, z0 + 1.24)); group.add(b); }
  return group;
}
