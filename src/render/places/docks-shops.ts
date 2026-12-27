import { mulberry32 } from '../../core/math.ts';
import type { Kit } from '../kit.ts';
import type { LightField } from '../light-field.ts';
import { decal, NEON_UV, SLOT, type V3 } from './docks-chunks.ts';
import type { AtlasCell } from './docks-atlas.ts';
import { SHOP_COUNT, SIGNS, TOWER_COUNT, UPRIGHT_COUNT } from './docks-labels.ts';
import { type Halos, lamp } from './docks-lights.ts';
import { lantern, pipe, railing, type Wall, wall } from './docks-parts.ts';

/** The houses of the night market: a painted shop you can see into, awning and lanterns, a lit board, and lived-in floors above. */

export interface Shop { readonly x: number; readonly y: number; readonly z: number; readonly yaw: number; readonly hx: number; readonly hz: number; readonly front: number; readonly tall: number; readonly seed: number }
const FACADE = ['#c9b79c', '#93a3a8', '#c49a7c', '#8a9d8f', '#ab9aae', '#d8cdb8', '#a8705a', '#7c8794'] as const, FRONTS: readonly AtlasCell[] = ['noodle', 'pub', 'arcade', 'store', 'karaoke', 'grill', 'cafe', 'shut'];
const GLOW: Partial<Record<AtlasCell, string>> = { noodle: '#ffb870', pub: '#ffa050', arcade: '#c070ff', store: '#e4f4ff', karaoke: '#ff60d0', grill: '#ffc080', cafe: '#ffc890' };
/** Board that goes with each kind of shop (index into the neon boards). */
const BOARD: Partial<Record<AtlasCell, readonly number[]>> = { noodle: [0, 10], pub: [2, 3], arcade: [7], store: [11, 6], karaoke: [9, 7], grill: [5, 1], cafe: [4], shut: [8] };
const AWNING = ['#a8322a', '#2c5078', '#b9792c', '#35684e', '#76405f'] as const, SILL = 5.1, FLOOR = 3.4;
export const floorsOf = (s: Shop): number => s.tall - 1 + (s.seed % 3 === 0 ? 1 : 0);
export const roofOf = (s: Shop): number => SILL + floorsOf(s) * FLOOR;
const hang = (b: Parameters<typeof decal>[0], w: Wall, u: number, y: number, out: number, wide: number, high: number, cell: readonly [number, number, number, number]) => decal(b, w.at(u - wide / 2, y, out), w.at(u + wide / 2, y, out), w.at(u + wide / 2, y + high, out), w.at(u - wide / 2, y + high, out), cell, NEON_UV);

/** Upright blade that sticks out over the pavement and is lit on both faces. */
function blade(k: Kit, d: Kit, w: Wall, u: number, y: number, high: number, which: number): void {
  const wide = high / 4, out = 0.5, across = (a: number, b: number, o: number) => decal(k.get(SLOT.neon).colour('#ffffff', 2.3), w.at(u + o, y, a), w.at(u + o, y, b), w.at(u + o, y + high, b), w.at(u + o, y + high, a), SIGNS.upright[which]!, NEON_UV);
  w.box(k.get('paint').colour('#15161a'), u, y - 0.08, out - 0.05, 0.22, high + 0.16, wide + 0.1);
  // The first edge given is the left one as read: the outer edge on the near face, the inner one on the far face.
  across(out + wide, out, 0.13); across(out, out + wide, -0.13); for (const e of [0.12, 0.88]) w.box(d.get('metal').colour('#3a3d42'), u, y + high * e, 0, 0.07, 0.07, out);
}

function groundFloor(k: Kit, d: Kit, w: Wall, half: number, kind: AtlasCell, r: () => number): void {
  const b = k.get(SLOT.iron), wide = Math.min(half * 2 - 0.5, 9.2), side = half - wide / 2, off = side > 0.7 ? (r() < 0.5 ? -1 : 1) * (side - 0.25) : 0;
  k.get('concrete').colour('#8d877c'); w.box(k.get('concrete'), 0, 0, -0.3, half * 2, SILL, 0.3, 0.6, 0.9); w.cell(b.colour('#ffffff'), off - wide / 2, off + wide / 2, 0.02, 4.02, 0.03, kind, 4, 3, 0.95, 1);
  // Whatever wall is left over carries drink machines or bills.
  const gap = half * 2 - wide - 0.4; if (gap > 1.1) { const u = -Math.sign(off) * (half - gap / 2 - 0.1), n = Math.max(1, Math.floor(gap / 1.05)); for (let i = 0; i < n; i++) { const x = u + (i - (n - 1) / 2) * 1.04; if (r() < 0.7) { const v = `vend${Math.floor(r() * 4)}` as AtlasCell; w.box(k.get('paint').colour(['#d9dbd8', '#c3281f', '#1f5aa8', '#e9e2cf'][Number(v[4])]!), x, 0.06, 0.04, 0.98, 1.86, 0.72, 0.7, 1); w.cell(b.colour('#ffffff'), x - 0.49, x + 0.49, 0.06, 1.92, 0.77, v); } else w.cell(b.colour('#ffffff'), x - 0.5, x + 0.5, 0.5, 2.5, 0.03, r() < 0.5 ? 'bills0' : 'bills1'); } }
  if (kind === 'shut') { for (const e of [0, 1.1]) w.box(d.get('paint').colour(e ? '#3f6a94' : '#a97b48'), -1.5 + e, 0, 0.2, 0.9, 0.35 + e * 0.3, 0.6, 0.7, 1); return; }
  // Awning of striped cloth with a scalloped edge, lanterns below it, crates and plants by the door.
  const cloth = AWNING[Math.floor(r() * AWNING.length)]!, n = Math.round(wide / 0.62), p = k.get('paint'), deep = 1.5 + r() * 0.8;
  if (kind !== 'arcade' && kind !== 'karaoke') for (let i = 0; i < n; i++) { const u0 = off - wide / 2 + (i * wide) / n, u1 = u0 + wide / n; p.colour(i % 2 ? '#e6dfcf' : cloth, 0.95); p.quad(w.at(u0, 2.72, deep), w.at(u1, 2.72, deep), w.at(u1, 3.18, 0.06), w.at(u0, 3.18, 0.06)).quad(w.at(u0, 2.46 + (i % 2) * 0.05, deep + 0.01), w.at(u1, 2.46 + (i % 2) * 0.05, deep + 0.01), w.at(u1, 2.72, deep), w.at(u0, 2.72, deep), 0.85, 1); p.colour('#5a3a30', 0.8).quad(w.at(u0, 3.15, 0.06), w.at(u1, 3.15, 0.06), w.at(u1, 2.70, deep), w.at(u0, 2.70, deep)); }
  const lights = kind === 'noodle' || kind === 'pub' || kind === 'grill'; if (lights) for (let u = off - wide / 2 + 0.5; u < off + wide / 2; u += 0.95) { const q = w.at(u, 2.18, deep - 0.15); lantern(k.get('glow'), q[0], q[1], q[2], 0.2, kind === 'grill' ? '#ffd9a0' : '#ff5530', 1.4); }
  for (let i = 0; i < 4; i++) { const u = off - wide / 2 + 0.6 + r() * (wide - 1.2), q = w.at(u, 0, 0.45 + r() * 0.5), what = r(); if (what < 0.4) w.box(d.get('paint').colour(['#c9a227', '#a33a2c', '#3f6a94'][i % 3]!), u, 0, q ? 0.35 : 0, 0.5, 0.32 * (1 + Math.floor(r() * 3)), 0.4, 0.7, 1); else if (what < 0.75) { d.get('paint').colour('#8a5236').cylinder(q[0], 0, q[2], 0.16, 0.22, 0.36, 8); for (let j = 0; j < 9; j++) { const t = j * 2.4, o = 0.1 + (j % 3) * 0.07, y = 0.36, tip: V3 = [q[0] + Math.cos(t) * (0.16 + o), y + 0.95 - (j % 3) * 0.2, q[2] + Math.sin(t) * (0.16 + o)]; d.get('paint').colour(['#33582c', '#4a7038', '#27471f'][j % 3]!).bar([q[0], y, q[2]], tip, 0.035, 3).sphere(tip[0], tip[1], tip[2], 0.11 + (j % 2) * 0.04, 5, 1.5); } } }
}

function upper(k: Kit, d: Kit, w: Wall, half: number, floors: number, colour: string, r: () => number): void {
  const b = k.get(SLOT.iron), n = Math.max(1, Math.round((half * 2) / 6)), wide = (half * 2) / n, kind = Math.floor(r() * 10), p = k.get('paint');
  for (let f = 0; f < floors; f++) {
    const y = SILL + f * FLOOR;
    for (let i = 0; i < n; i++) {
      const u0 = -half + i * wide, cell = `up${(kind + (r() < 0.4 ? 5 : 0)) % 10}` as AtlasCell; w.cell(b.colour(colour, 1.2), u0, u0 + wide, y, y + FLOOR, 0, cell, 2, 2, 0.95, 1);
      if (cell === 'up2' || cell === 'up6') { w.box(p.colour('#8b867b'), u0 + wide / 2, y - 0.02, 0, wide - 0.3, 0.14, 0.95); railing(d.get('metal').colour('#3f4448'), [w.at(u0 + 0.2, y + 0.12, 0.02), w.at(u0 + 0.2, y + 0.12, 0.9), w.at(u0 + wide - 0.2, y + 0.12, 0.9), w.at(u0 + wide - 0.2, y + 0.12, 0.02)], 1, 0.6, 0.016); }
      else if (r() < 0.55) { const u = u0 + wide * (0.3 + r() * 0.5); w.box(p.colour('#cfcdc3'), u, y + 0.12, 0.08, 0.86, 0.62, 0.34, 0.7, 1); w.cell(b.colour('#ffffff'), u - 0.42, u + 0.42, y + 0.12, y + 0.74, 0.43, 'ac'); pipe(d.get('metal').colour('#c9c5b8'), [w.at(u + 0.45, y + 0.4, 0.2), w.at(u + 0.7, y + 0.4, 0.08), w.at(u + 0.7, y - 1.6, 0.08)], 0.035, 5); }
    }
    w.box(p.colour(colour, 0.55), 0, y - 0.07, 0, half * 2 + 0.1, 0.14, 0.12);
  }
}

function roofs(k: Kit, d: Kit, s: Shop, h: number, w: Wall, r: () => number): void {
  const m = k.get('metal'), p = k.get('paint'), f = s.front, x = (v: number) => -f * v; for (const [cx, cz, sx, sz] of [[0, s.hz, s.hx * 2, 0.25], [0, -s.hz, s.hx * 2, 0.25], [s.hx, 0, 0.25, s.hz * 2], [-s.hx, 0, 0.25, s.hz * 2]] as const) k.get('concrete').colour('#9a958a').box(cx, h - 0.05, cz, sx, 0.75, sz);
  for (const e of [-1, 1]) m.colour('#5a5f64').bar([x(1.5) - 0.7, h, s.hz * 0.4 + e * 0.7], [x(1.5) - 0.7, h + 1.5, s.hz * 0.4 + e * 0.7], 0.05, 4).bar([x(1.5) + 0.7, h, s.hz * 0.4 + e * 0.7], [x(1.5) + 0.7, h + 1.5, s.hz * 0.4 + e * 0.7], 0.05, 4); p.colour(r() < 0.5 ? '#7a6a55' : '#7f9aa8').cylinder(x(1.5), h + 1.5, s.hz * 0.4, 1.05, 1.05, 1.7, 12).cylinder(x(1.5), h + 3.2, s.hz * 0.4, 1.12, 0.1, 0.4, 12, false);
  p.colour('#c9c5b8').box(x(-1), h, -s.hz * 0.35, 1.8, 1.1, 1.2, 0.7, 1).colour('#8b8f92').box(x(2.6), h, -s.hz * 0.3, 2.2, 2.3, 2.4, 0.7, 1); d.get('metal').colour('#8b9196').bar([x(0), h, 0], [x(0), h + 3.6, 0], 0.03, 4); for (let i = 0; i < 5; i++) d.get('metal').bar([x(0) - 0.6 + i * 0.06, h + 2.2 + i * 0.3, 0], [x(0) + 0.6 - i * 0.06, h + 2.2 + i * 0.3, 0], 0.012, 3);
  // Now and then a big board on a frame above the street.
  if (r() < 0.38) { const wide = Math.min(s.hz * 1.6, 8), high = wide * 0.375, i = Math.floor(r() * TOWER_COUNT); w.box(p.colour('#101116'), 0, h + 0.9, -0.55, wide + 0.3, high + 0.3, 0.3); hang(k.get(SLOT.neon).colour('#ffffff', 2.1), w, 0, h + 1.05, -0.24, wide, high, SIGNS.tower[i]!); for (const e of [-0.4, 0, 0.4]) m.colour('#3a3d42').bar(w.at(e * wide, h, -0.4), w.at(e * wide, h + 1, -0.4), 0.06, 4).bar(w.at(e * wide, h + high, -0.6), w.at(e * wide, h, -2.4), 0.05, 4); }
}

export function shopHouse(k: Kit, d: Kit, s: Shop, index: number, field: LightField, halos: Halos, world: (x: number, y: number, z: number) => V3): void {
  const r = mulberry32(s.seed), half = s.hz, floors = floorsOf(s), h = roofOf(s), colour = FACADE[Math.floor(r() * FACADE.length)]!, f = s.front as 1 | -1, w = wall('x', f, s.hx), kind = FRONTS[(index * 3 + (r() < 0.3 ? 1 : 0)) % FRONTS.length]!, b = k.get(SLOT.iron);
  k.get('concrete').colour('#6f6b63').box(0, -0.4, 0, s.hx * 2, 0.42, half * 2); groundFloor(k, d, w, half, kind, r); upper(k, d, w, half, floors, colour, r); k.get('paint').colour('#3a3b3e').quad([-s.hx, h, half], [s.hx, h, half], [s.hx, h, -half], [-s.hx, h, -half]);
  // Side and rear walls show in the gaps between houses and from the far side of the lap.
  for (const e of [1, -1] as const) { const g = wall('z', e, half); for (let y = 0, i = 0; y < h - 0.1; y += FLOOR, i++) for (const o of [-1, 0]) g.cell(b.colour(colour, 0.95), o * s.hx, (o + 1) * s.hx, y, Math.min(h, y + FLOOR), 0, i === 0 ? 'cast0' : (index + i + o) % 3 === 0 ? 'up0' : 'cast0', 1, 1, 0.85, 1, i === 0 || (index + i + o) % 3 ? [0, 0.3, 1, 0.64] : [0, 0, 1, Math.min(1, (h - y) / FLOOR)]); pipe(d.get('metal').colour('#7a7f82'), [g.at(e * f * (s.hx - 0.8), 0, 0.14), g.at(e * f * (s.hx - 0.8), h, 0.14)], 0.07, 6); }
  { const g = wall('x', -f as 1 | -1, s.hx); for (let i = 0; i < floors + 1; i++) g.cell(b.colour(colour, 0.9), -half, half, i ? SILL + (i - 1) * FLOOR : 0, i ? SILL + i * FLOOR : SILL, 0, i ? 'up4' : 'cast0'); }
  // The board over the shop, in a deep case so its edge shows.
  const boards = BOARD[kind]!, bi = boards[s.seed % boards.length]!, sl = Math.min(half * 2 - 1, 6.0), sh = sl * 0.3125, tone = SIGNS.colours[UPRIGHT_COUNT + bi]!; w.box(k.get('paint').colour('#15161a'), 0, 3.24, 0, sl + 0.2, sh + 0.16, 0.42); hang(k.get(SLOT.neon).colour('#ffffff', 2.0), w, 0, 3.32, 0.44, sl, sh, SIGNS.shop[bi % SHOP_COUNT]!);
  const q = world(...w.at(0, 3.6, 2.6)); lamp(field, ...q, tone, 2.2, 13); const g = GLOW[kind]; if (g) { const e = world(...w.at(0, 1.7, 2.2)); lamp(field, ...e, g, 2.0, 10); }
  // One or two blades, and on some houses a tube run round the whole front.
  const side = r() < 0.5 ? -1 : 1, first = Math.floor(r() * UPRIGHT_COUNT), bh = Math.min(h - 3.6, 6.4); blade(k, d, w, side * (half - 0.5), 3.7, bh, first); const bl = world(...w.at(side * (half - 0.5), 3.7 + bh / 2, 2.4)); lamp(field, ...bl, SIGNS.colours[first]!, 2.6, 13); halos.add(...bl, 2.8, SIGNS.colours[first]!, 0.22);
  if (floors > 2 && r() < 0.7) { const i = (first + 3) % UPRIGHT_COUNT; blade(k, d, w, -side * (half - 1.2), SILL + 1.6, 4.4, i); const p = world(...w.at(-side * (half - 1.2), SILL + 3.6, 2.2)); lamp(field, ...p, SIGNS.colours[i]!, 2.4, 11); }
  if (r() < 0.45) { const t = k.get('glow').colour(['#38e0ff', '#ff3d8e', '#ffb03a', '#a070ff'][Math.floor(r() * 4)]!, 1.7), top = h - 0.25; t.bar(w.at(-half + 0.2, SILL + 0.2, 0.16), w.at(-half + 0.2, top, 0.16), 0.035, 5).bar(w.at(half - 0.2, SILL + 0.2, 0.16), w.at(half - 0.2, top, 0.16), 0.035, 5).bar(w.at(-half + 0.2, top, 0.16), w.at(half - 0.2, top, 0.16), 0.035, 5); }
  roofs(k, d, s, h, w, r);
}
