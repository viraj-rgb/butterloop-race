import { mulberry32 } from '../../core/math.ts';
import type { Kit } from '../kit.ts';
import type { LightField } from '../light-field.ts';
import type { AtlasCell } from './docks-atlas.ts';
import { decal, pose, SLOT, type V3 } from './docks-chunks.ts';
import { LABEL, labelCell } from './docks-labels.ts';
import { type Beams, type Halos, lamp } from './docks-lights.ts';
import { camera, cone, ladder, pipe, put, railing, type Wall, wall, type Yard } from './docks-parts.ts';
import type { Shed } from './docks-plan.ts';
import { face } from './docks-port.ts';

/** Warehouses. The long wall is a row of five metre bays: shutters, lit halls you can look into, paintings, windows and pipes. */

const STEEL = ['#7d95a6', '#c9c2b0', '#6f8a70', '#a87c5e', '#b9c0c4'] as const, SHUTTER = ['#d8dad6', '#a9b2b8', '#8fa7b4', '#c9bfa6'] as const;
const DOOR = { wide: 5, high: 5.2 } as const, PAINTINGS: readonly AtlasCell[] = ['koi', 'neko', 'stax'], DEEP = 11;
type Style = 'steel' | 'brick' | 'cast';
type Bay = 'shut' | 'open' | 'plain' | 'door' | 'painting';
interface Lights { readonly field: LightField; readonly halos: Halos; readonly beams: Beams }
type World = (x: number, y: number, z: number) => V3;

/** What each bay of the front holds. A painting takes three bays in a row. */
function layout(n: number, r: () => number, painted: boolean): Bay[] {
  const bays: Bay[] = Array.from({ length: n }, (_, i) => (i % 2 ? 'plain' : r() < 0.62 ? 'open' : 'shut')); const at = Math.max(1, Math.floor(n * (0.25 + r() * 0.3)));
  if (painted) for (let k = 0; k < 3; k++) bays[at + k] = 'painting';
  const free = bays.findIndex((b, i) => b === 'plain' && i > 0); if (free >= 0) bays[free] = 'door';
  if (!bays.includes('open')) { const i = bays.indexOf('shut'); if (i >= 0) bays[i] = 'open'; }
  return bays;
}
const wallCell = (style: Style, i: number, band: boolean): AtlasCell => (style === 'steel' ? (`clad${(i % 2) + (band ? 2 : 0)}` as AtlasCell) : style === 'cast' ? 'cast0' : 'brick0');

/** The hall behind an open door: floor, lit ceiling, racks full of goods. */
function hall(k: Kit, d: Kit, w: Wall, u: number, r: () => number, l: Lights, world: World): void {
  const b = k.get(SLOT.iron), hu = DOOR.wide / 2 + 1.6, top = 5.6, at = w.at;
  k.get('concrete').colour('#a7a297').quad(at(u - hu, 0.05, 0), at(u + hu, 0.05, 0), at(u + hu, 0.05, -DEEP), at(u - hu, 0.05, -DEEP));
  b.colour('#c9c6bd'); face(b, at(u - hu, 0, -DEEP), at(u + hu, 0, -DEEP), at(u + hu, top, -DEEP), at(u - hu, top, -DEEP), 'clad0', 3, 3); face(b, at(u - hu, 0, 0), at(u - hu, 0, -DEEP), at(u - hu, top, -DEEP), at(u - hu, top, 0), 'clad1', 3, 2); face(b, at(u + hu, 0, -DEEP), at(u + hu, 0, 0), at(u + hu, top, 0), at(u + hu, top, -DEEP), 'clad1', 3, 2);
  k.get('paint').colour('#4a4c4e').quad(at(u - hu, top, 0), at(u - hu, top, -DEEP), at(u + hu, top, -DEEP), at(u + hu, top, 0));
  for (const out of [-2.4, -5.6, -8.8]) { w.box(k.get('glow').colour('#fff0d6', 2.4), u - 1.4, top - 0.16, out, 2.0, 0.07, 0.22); w.box(k.get('glow').colour('#fff0d6', 2.4), u + 1.4, top - 0.16, out, 2.0, 0.07, 0.22); }
  const p = world(...at(u, 4.4, -4.5)); lamp(l.field, p[0], p[1], p[2], '#ffdba6', 6.5, 13); const o = world(...at(u, 3.8, 1.8)); lamp(l.field, o[0], o[1], o[2], '#ffcf94', 6, 15);
  const p2 = d.get('paint'), goods = ['#b98f5c', '#a87f4e', '#c9b48c', '#3f6a94', '#b0452e', '#d8d4c8', '#5e7a52'] as const;
  // Racks down both sides, three shelves high.
  for (const s of [-1, 1]) for (const y of [0.1, 1.75, 3.4]) {
    for (let out = -2.2; out > -DEEP + 1; out -= 2.7) {
      if (y === 0.1) for (const e of [-1.3, 1.3]) w.box(k.get('paint').colour('#23508a'), u + s * (hu - 0.35), 0, out + e, 0.09, 4.7, 0.09);
      if (y > 1) w.box(k.get('paint').colour('#d9661f'), u + s * (hu - 0.75), y - 0.12, out - 1.3, 0.9, 0.1, 2.6);
      for (const e of [-0.65, 0.6]) if (r() < 0.85) w.box(k.get('paint').colour(goods[Math.floor(r() * goods.length)]!, 0.8 + r() * 0.3), u + s * (hu - 0.75), y, out + e - 0.5, 0.85, 0.7 + r() * 0.65, 1.0, 0.75, 1);
    }
  }
  if (r() < 0.6) for (let i = 0; i < 3; i++) for (let j = 0; j <= i % 2; j++) w.box(p2.colour(goods[i]!), u - 1 + i * 1.1, j * 0.95 + 0.08, -4 - r() * 3, 0.95, 0.9, 1, 0.75, 1);
}

function shutterDoor(k: Kit, d: Kit, w: Wall, u: number, kind: 'shut' | 'open', r: () => number, l: Lights, world: World, bright: boolean): void {
  const half = DOOR.wide / 2, p = k.get('paint'), b = k.get(SLOT.iron).colour(SHUTTER[Math.floor(r() * SHUTTER.length)]!, 1.15);
  if (kind === 'open') { hall(k, d, w, u, r, l, world); w.cell(b, u - half, u + half, 4.2, DOOR.high, -0.10, 'shut0', 1, 1, 0.8, 0.9, [0, 0, 1, 0.2]); w.box(k.get('paint').colour('#c79a1c'), u, 4.1, -0.14, DOOR.wide, 0.12, 0.1); }
  else { w.cell(b, u - half, u + half, 0.02, DOOR.high, 0.02, (['shut0', 'shut1', 'shut2', 'shut3', 'shut4', 'shut5'] as const)[Math.floor(r() * 6)]!, 3, 3, 0.85, 1); }
  // Frame, housing of the roller, yellow bollards that have been hit before.
  for (const s of [-1, 1]) { w.box(p.colour('#c39a22', 0.9), u + s * (half + 0.14), 0, 0, 0.26, DOOR.high + 0.1, 0.20, 0.6, 1); d.get('paint').colour('#d9b11c').cylinder(...w.at(u + s * (half + 0.55), 0, 0.75), 0.11, 0.11, 1.05, 8).colour('#17181a').cylinder(...w.at(u + s * (half + 0.55), 0.55, 0.75), 0.114, 0.114, 0.16, 8, false); }
  w.box(p.colour('#565b60'), u, DOOR.high + 0.02, 0, DOOR.wide + 0.6, 0.55, 0.55, 0.7, 1);
  // Lamp on a bent arm over the door.
  if (!bright) return; const q = w.at(u, DOOR.high + 1.35, 1.0), a = w.at(u, DOOR.high + 1.1, 0.0), m = d.get('metal').colour('#33363a'); m.bar(a, w.at(u, DOOR.high + 1.65, 0.5), 0.035, 4).bar(w.at(u, DOOR.high + 1.65, 0.5), [q[0], q[1] + 0.25, q[2]], 0.035, 4); k.get('paint').colour('#2f4a3f').cylinder(q[0], q[1] - 0.05, q[2], 0.34, 0.08, 0.3, 10); k.get('glow').colour('#ffcf94', 3).box(q[0], q[1] - 0.07, q[2], 0.34, 0.05, 0.34);
  const g = world(...q); l.halos.add(g[0], g[1] - 0.1, g[2], 1.2, '#ffb868', 0.75); const f = world(...w.at(u, DOOR.high + 0.6, 1.9)); lamp(l.field, f[0], f[1], f[2], '#ffb566', 4, 14); l.beams.add(g[0], g[1], g[2], DOOR.high + 1, 3.2, '#ffb868', 0.30);
}

/** Foot of a plain bay: whatever ended up against the wall over the years. */
function clutter(k: Kit, d: Kit, w: Wall, u: number, r: () => number): void {
  const p = d.get('paint'), kind = Math.floor(r() * 5), b = k.get(SLOT.iron);
  if (kind === 0) for (const e of [-0.9, 0.3]) { w.box(p.colour('#8f9693'), u + e, 0.12, 0.05, 1.1, 1.5, 0.62, 0.7, 1); w.cell(b.colour('#c9d0cc'), u + e - 0.55, u + e + 0.55, 0.12, 1.62, 0.68, 'cabinet'); }
  if (kind === 1) for (let i = 0; i < 4; i++) { const q = w.at(u - 1.2 + i * 0.68, 0, 0.45); p.colour(['#2d4f73', '#a3382a', '#c09a2a', '#4a6350'][(i + kind) % 4]!, 0.9).cylinder(q[0], q[1], q[2], 0.29, 0.29, 0.88, 10); }
  if (kind === 2) { for (let i = 0; i < 6; i++) w.box(p.colour('#8f6c45', 0.75 + (i % 2) * 0.25), u, i * 0.15, 0.15, 1.2, 0.12, 1.0); w.box(p.colour('#b08a58'), u, 0.92, 0.2, 1.0, 0.8, 0.9, 0.75, 1); }
  if (kind === 3) { for (const e of [-1, 0, 1]) { w.box(p.colour('#d8d6cc'), u + e * 1.05, 1.5, 0.12, 0.92, 0.8, 0.36, 0.7, 1); w.cell(b.colour('#ffffff'), u + e * 1.05 - 0.45, u + e * 1.05 + 0.45, 1.5, 2.3, 0.5, 'ac'); w.box(d.get('metal').colour('#55585c'), u + e * 1.05, 1.42, 0, 0.9, 0.06, 0.5); } }
  if (kind === 4) { w.box(p.colour('#37604a'), u, 0.15, 0.2, 2.0, 1.15, 1.1, 0.6, 1); w.box(p.colour('#26463a'), u, 1.3, 0.15, 2.1, 0.08, 1.2); }
}

function roof(k: Kit, d: Kit, s: Shed, n: number, colour: string): void {
  const w = s.hx, l = s.hz, h = s.tall, rise = w * 0.24, b = k.get(SLOT.iron), bay = (l * 2) / n, slope: readonly [number, number, number, number] = [0, 0.13, 1, 0.98];
  for (let i = 0; i < n; i++) { const z0 = l - i * bay, z1 = z0 - bay; for (const f of [1, -1]) { const a: V3 = [f * (w + 0.5), h - 0.12, f > 0 ? z0 : z1], c: V3 = [a[0], a[1], f > 0 ? z1 : z0], top = h + rise; const sky = i % 3 === 1; b.colour(colour, 0.75); face(b, a, c, [0, top, c[2]], [0, top, a[2]], sky ? 'clad3' : 'clad1', 1, 2, 1, 1, slope); } }
  // Ridge vent, spinning ventilators, a gutter along both eaves.
  k.get('metal').colour('#6d7277').box(0, h + rise - 0.1, 0, 1.3, 0.7, l * 1.7, 0.7, 1); for (let z = -l + 6; z < l - 4; z += 9) { const x = w * 0.5, y = h + rise * 0.5; d.get('metal').colour('#a9aeb1').cylinder(x, y - 0.2, z, 0.3, 0.3, 0.6, 10).sphere(x, y + 0.62, z, 0.46, 10, 0.75); }
  for (const f of [1, -1]) k.get('metal').colour('#575c60').box(f * (w + 0.6), h - 0.28, 0, 0.24, 0.2, l * 2);
}

/** Gable end from the wall top to the ridge, with a round vent. */
function gable(k: Kit, w: Wall, half: number, h: number, rise: number, cell: AtlasCell, colour: string): void {
  const b = k.get(SLOT.iron).colour(colour, 1.05), n = Math.max(2, Math.round(half / 2.5)); for (let i = -n; i < n; i++) { const u0 = (i / n) * half, u1 = ((i + 1) / n) * half, y = (u: number) => h + rise * (1 - Math.abs(u) / half); face(b, w.at(u0, h, 0), w.at(u1, h, 0), w.at(u1, y(u1), 0), w.at(u0, y(u0), 0), cell, 1, 1, 0.95, 1, [0, 0.62, 1, 0.98]); }
  w.cell(b.colour('#b9bdbf'), -0.8, 0.8, h + rise * 0.35, h + rise * 0.35 + 1.5, 0.06, 'louvre');
}

/** Two storeys of offices built against one end. */
function office(k: Kit, d: Kit, s: Shed, z: number, r: () => number, l: Lights, world: World): void {
  const hx = s.hx * 0.6, hz = 3.5, b = k.get(SLOT.iron), f = s.front as 1 | -1; k.get('concrete').colour('#a29e96').box(0, 6.8, z, hx * 2 + 0.3, 0.45, hz * 2 + 0.3, 0.8, 1).box(0, -0.4, z, hx * 2 + 0.2, 0.6, hz * 2 + 0.2, 0.6, 0.8);
  for (const [ax, sg, reach, half, cx, cz] of [['x', 1, hx, hz, 0, z], ['x', -1, hx, hz, 0, z], ['z', 1, hz, hx, 0, z], ['z', -1, hz, hx, 0, z]] as const) {
    const w = wall(ax, sg, reach), n = Math.max(1, Math.round(half / 3)), move = (v: V3): V3 => [v[0] + cx, v[1], v[2] + cz]; b.colour('#d9d2c2');
    for (let i = 0; i < n; i++) for (const y of [0, 3.4]) { const u0 = -half + (i * 2 * half) / n, u1 = u0 + (2 * half) / n; face(b, move(w.at(u0, y, 0)), move(w.at(u1, y, 0)), move(w.at(u1, y + 3.4, 0)), move(w.at(u0, y + 3.4, 0)), y === 0 ? (i % 2 ? 'up8' : 'up3') : r() < 0.5 ? 'up8' : 'up3', 1, 2, 0.85, 1); }
  }
  const m = d.get('metal').colour('#9aa0a4'), x = f * hx; for (let i = 0; i < 2; i++) { m.box(x * 0.4 - i * 2.2, 7.25, z, 1.3, 1.0, 1.0); k.get(SLOT.iron).colour('#ffffff'); face(k.get(SLOT.iron), [x * 0.4 - i * 2.2 - 0.6, 7.27, z + 0.52], [x * 0.4 - i * 2.2 + 0.6, 7.27, z + 0.52], [x * 0.4 - i * 2.2 + 0.6, 8.2, z + 0.52], [x * 0.4 - i * 2.2 - 0.6, 8.2, z + 0.52], 'ac'); }
  m.bar([0, 7.2, z], [0, 13, z], 0.05, 5).bar([-0.7, 12, z], [0.7, 12, z], 0.02, 3).bar([-0.5, 11.3, z], [0.5, 11.3, z], 0.02, 3); railing(m, [[-hx, 7.25, z - hz], [-hx, 7.25, z + hz], [hx, 7.25, z + hz], [hx, 7.25, z - hz]], 0.95, 2.4);
  const p = world(x + f * 2, 4, z); lamp(l.field, p[0], p[1], p[2], '#ffe0b0', 4, 12);
}

function shed(k: Kit, d: Kit, s: Shed, index: number, l: Lights, world: World): void {
  const r = mulberry32(s.seed), style = (['brick', 'steel', 'cast', 'steel'] as const)[index % 4]!, h = s.tall, n = Math.round((s.hz * 2) / 5.3), bay = (s.hz * 2) / n, f = s.front as 1 | -1, colour = style === 'steel' ? STEEL[index % STEEL.length]! : style === 'cast' ? '#c9c5ba' : '#ffffff', b = k.get(SLOT.iron), rise = s.hx * 0.24;
  const front = wall('x', f, s.hx), back = wall('x', -f as 1 | -1, s.hx), bays = layout(n, r, style !== 'brick' || index % 8 === 0), band = style === 'steel' && index % 3 !== 0, half = DOOR.wide / 2; let painted = false;
  k.get('concrete').colour('#77746d').box(0, -0.4, 0, s.hx * 2 + 1.6, 0.42, s.hz * 2 + 1.6, 0.6, 0.9);
  for (let i = 0; i < n; i++) {
    const u0 = -s.hz + i * bay, u1 = u0 + bay, u = (u0 + u1) / 2, kind = bays[i]!, cell = wallCell(style, i, band); b.colour(colour, 1.1);
    if (kind === 'open') { const top = DOOR.high; front.cell(b, u0, u1, top, h, 0, cell, 2, 2, 0.95, 1, [0, top / h, 1, 1]); for (const e of [-1, 1]) front.cell(b, e < 0 ? u0 : u + half, e < 0 ? u - half : u1, 0, top, 0, cell, 1, 2, 0.75, 0.95, e < 0 ? [0, 0, (bay / 2 - half) / bay, top / h] : [1 - (bay / 2 - half) / bay, 0, 1, top / h]); }
    else front.cell(b, u0, u1, 0, h, 0, style === 'brick' && kind === 'plain' ? (r() < 0.65 ? 'brick1' : 'brick2') : cell, 2, 4, 0.78, 1);
    if (kind === 'shut' || kind === 'open') shutterDoor(k, d, front, u, kind, r, l, world, i % 2 === 0);
    // A strip of factory glass above everything but brick and paint.
    if (style !== 'brick' && kind !== 'painting' && h > 9) { const lit = r(); front.cell(b.colour('#ffffff'), u - 2.35, u + 2.35, h - 2.75, h - 0.6, 0.05, lit < 0.4 ? 'panes0' : lit < 0.62 ? 'panes2' : 'panes1', 2, 1); if (lit < 0.62 && i % 2) { const g = world(...front.at(u, h - 1.7, 3)); lamp(l.field, g[0], g[1], g[2], '#ffd69a', 1.2, 11); } }
    if (kind === 'painting' && !painted) { painted = true; const wide = Math.min(12, bay * 3 - 0.8), top = Math.min(h - 0.4, 0.9 + wide * 0.5625), name = PAINTINGS[index % 3]!; front.cell(b.colour('#ffffff'), u0 + 0.4, u0 + 0.4 + wide, 0.9, top, 0.035, name, 6, 4); for (const e of [0.2, 0.8]) { const q = front.at(u0 + 0.4 + wide * e, top + 0.35, 1.5); d.get('metal').colour('#2c2e32').bar(front.at(u0 + 0.4 + wide * e, top + 0.3, 0), q, 0.03, 4).box(q[0], q[1] - 0.12, q[2], 0.4, 0.16, 0.4); k.get('glow').colour('#fff1dc', 3).box(q[0], q[1] - 0.15, q[2], 0.3, 0.04, 0.3); const g = world(...front.at(u0 + 0.4 + wide * e, top - 0.6, 3.4)); lamp(l.field, g[0], g[1], g[2], '#fff0dc', 5, 12); } }
    if (kind === 'door') { front.cell(b.colour('#5d7a6a'), u - 0.8, u + 0.8, 0.04, 2.64, 0.04, i % 2 ? 'way0' : 'way1', 1, 2); front.box(k.get('paint').colour('#5a5f64'), u, 2.72, 0, 2.0, 0.08, 0.9); front.box(k.get('glow').colour('#f2f6ff', 2.6), u, 2.66, 0.35, 0.7, 0.05, 0.14); const g = world(...front.at(u, 2.4, 1.0)); lamp(l.field, g[0], g[1], g[2], '#dfe9ff', 3, 8); camera(d.get('paint'), front.at(u + 1.5, 3.6, 0), front.at(0, 0, 1).map((v, j) => v - front.at(0, 0, 0)[j]!) as V3); front.cell(b.colour('#ffffff'), u + 1.2, u + 2.1, 0.7, 2.5, 0.03, i % 2 ? 'bills0' : 'bills1'); }
    if (kind === 'plain' || (kind === 'painting' && r() < 0.3)) clutter(k, d, front, u + 0.2, r);
    // Downpipes at every other joint, and the rear wall, which only the far side of the lap sees.
    if (i % 2 === 0) { const m = d.get('metal').colour('#7f8588'); pipe(m, [front.at(u0, h - 0.2, 0.55), front.at(u0, h - 0.8, 0.12), front.at(u0, 0.35, 0.12), front.at(u0, 0.12, 0.4)], 0.075, 6); }
    back.cell(b.colour(colour, 1.0), u0, u1, 0, h, 0, cell, 1, 2, 0.75, 1); if (i % 3 === 1) back.cell(b.colour('#ffffff'), u - 2.35, u + 2.35, h - 2.75, h - 0.6, 0.05, i % 2 ? 'panes0' : 'panes1');
  }
  for (const e of [1, -1] as const) { const w = wall('z', e, s.hz), m = Math.round((s.hx * 2) / 5.3); for (let i = 0; i < m; i++) { const u0 = -s.hx + (i * s.hx * 2) / m, u1 = u0 + (s.hx * 2) / m; w.cell(b.colour(colour, 1.05), u0, u1, 0, h, 0, style === 'brick' && i % 2 ? 'brick1' : wallCell(style, i, band), 2, 3, 0.78, 1); } gable(k, w, s.hx, h, rise, wallCell(style, 0, false), colour); }
  roof(k, d, s, n, style === 'steel' ? colour : '#8f9290');
  // Pipe run along the front on brackets, a fire ladder at one end, the name of the place, a corrugated canopy over the doors of the steel ones.
  const pm = k.get('metal').colour(index % 2 ? '#a9562c' : '#8b9196'), py = style === 'brick' ? 9.0 : h - 3.3; for (const [dy, rad] of [[0, 0.13], [0.36, 0.08]] as const) pm.bar(front.at(-s.hz + 0.4, py + dy, 0.4), front.at(s.hz - 0.4, py + dy, 0.4), rad, 7); for (let u = -s.hz + 2; u < s.hz; u += 4.2) front.box(d.get('metal').colour('#4a4d50'), u, py - 0.22, 0, 0.08, 0.7, 0.55);
  { const o0 = front.at(0, 0, 0), o1 = front.at(0, 0, 1); ladder(d.get('metal').colour('#c9a227'), front.at(s.hz - 0.8, 0.3, 0.28), h, [0, 0, 0.24], [o1[0] - o0[0], 0, 0]); }
  if (style === 'steel') { const y0 = DOOR.high + 0.9, y1 = y0 + 0.55, len = s.hz - bay * 0.1; for (let i = 0; i < n; i++) { const u0 = -len + (i * len * 2) / n, u1 = u0 + (len * 2) / n; if (bays[i] === 'painting') continue; b.colour(colour, 0.95); face(b, front.at(u0, y0, 3.1), front.at(u1, y0, 3.1), front.at(u1, y1, 0.05), front.at(u0, y1, 0.05), 'clad0', 1, 1, 1, 1, [0, 0.62, 1, 0.98]); k.get('paint').colour('#3d4043').quad(front.at(u0, y1 - 0.06, 0.05), front.at(u1, y1 - 0.06, 0.05), front.at(u1, y0 - 0.06, 3.1), front.at(u0, y0 - 0.06, 3.1)); front.box(k.get('metal').colour('#55595d'), (u0 + u1) / 2, y0 - 0.12, 3.05, u1 - u0, 0.16, 0.08); d.get('metal').colour('#55595d').bar(front.at(u0, y0 + 2.0, 0.05), front.at(u0, y0, 3.0), 0.035, 4); } }
  // The name: painted beside the picture on brick, raised letters on a frame above the eaves elsewhere.
  const lw = style === 'brick' ? 14 : Math.min(s.hz, 20), first = bays.indexOf('painting'), side = first >= 0 && first < n / 2 ? 1 : -1, lu = style === 'brick' ? side * (s.hz - lw / 2 - 2) : 0, ly = style === 'brick' ? h - 2.6 : h + 0.5, lo = style === 'brick' ? 0.13 : 0.75;
  decal(k.get(SLOT.label).colour('#efe9dc', 0.9), front.at(lu - lw / 2, ly, lo), front.at(lu + lw / 2, ly, lo), front.at(lu + lw / 2, ly + lw / 8, lo), front.at(lu - lw / 2, ly + lw / 8, lo), labelCell(LABEL.words + (index % 4)));
  if (style !== 'brick') { const m = k.get('metal').colour('#4a4d50'); for (let u = -lw / 2; u <= lw / 2; u += 2.5) m.bar(front.at(u, h - 0.3, 0.6), front.at(u, h + 0.4 + lw / 8, 0.6), 0.05, 4).bar(front.at(u, h + 0.2 + lw / 8, 0.6), front.at(u, h + 0.2, -1.6), 0.04, 4); m.bar(front.at(-lw / 2, h + 0.5, 0.62), front.at(lw / 2, h + 0.5, 0.62), 0.04, 4).bar(front.at(-lw / 2, h + 0.4 + lw / 8, 0.62), front.at(lw / 2, h + 0.4 + lw / 8, 0.62), 0.04, 4); const g = world(...front.at(0, h + 1.4, 4)); lamp(l.field, g[0], g[1], g[2], '#fff0dc', 4.5, 14); }
  for (let j = 0; j < 5; j++) { const q = front.at(-s.hz + 3 + r() * (s.hz * 2 - 6), 0, 1.6 + r() * 1.6); cone(d.get('paint'), q[0], q[1], q[2]); }
  office(k, d, s, (s.hz + 3.5) * (r() < 0.5 ? 1 : -1), r, l, world);
}

export function buildSheds(yard: Yard, sheds: readonly Shed[], field: LightField, halos: Halos, beams: Beams): void {
  sheds.forEach((s, i) => put(yard, pose(s.x, s.y, s.z, s.yaw), (k, d, world) => shed(k, d, s, i, { field, halos, beams }, world)));
}
