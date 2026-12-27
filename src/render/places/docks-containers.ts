import { mulberry32 } from '../../core/math.ts';
import type { Kit } from '../kit.ts';
import type { LightField } from '../light-field.ts';
import type { AtlasCell } from './docks-atlas.ts';
import { decal, pose, SLOT, type V3 } from './docks-chunks.ts';
import { LABEL, labelCell, LINES } from './docks-labels.ts';
import { type Halos, lamp } from './docks-lights.ts';
import { ladder, put, type Yard } from './docks-parts.ts';
import { BOX_H, BOX_W, type Container } from './docks-plan.ts';
import { type Crop, face } from './docks-port.ts';

/** Shipping containers: folded steel boxes, reefers with a running cooler, laced tarpaulins and tanks in a frame. */

const PLAIN = ['#cfccc4', '#7a7f84', '#a8452c', '#56633f', '#33536f', '#7f3a2c', '#bda981', '#5b5148'] as const;
const TARPS = ['#2f5d86', '#3d6b4c', '#8a8f92', '#a9562c'] as const;
export type BoxKind = 'dry' | 'reefer' | 'tarp' | 'tank';
export interface BoxLook { readonly colour: string; readonly line: number; readonly number: number; readonly door: 1 | -1; readonly worn: number; readonly kind: BoxKind; readonly sheet: number }

export function lookOf(seed: number, kinds = true): BoxLook {
  const r = mulberry32(seed), plain = r() < 0.26, line = Math.floor(r() * LINES.length), k = r(), kind: BoxKind = !kinds || k < 0.84 ? 'dry' : k < 0.93 ? 'reefer' : k < 0.97 ? 'tarp' : 'tank';
  const colour = kind === 'reefer' ? '#dedcd5' : kind === 'tarp' ? TARPS[Math.floor(r() * TARPS.length)]! : plain ? PLAIN[Math.floor(r() * PLAIN.length)]! : LINES[line]!.colour;
  return { colour, line: plain || kind === 'tarp' ? -1 : line, number: Math.floor(r() * 12), door: r() < 0.5 ? 1 : -1, worn: 1.05 + r() * 0.45, kind, sheet: Math.floor(r() * 4) };
}

const W = BOX_W / 2 - 0.02, H = BOX_H - 0.05;
/** The long side facing `s`, from the door end to the blind end, as corners seen from outside. */
const flank = (s: number, l: number): [V3, V3, V3, V3] => { const x = s * W; return [[x, 0, s * l], [x, 0, -s * l], [x, H, -s * l], [x, H, s * l]]; };
const end = (s: number, l: number): [V3, V3, V3, V3] => { const z = s * l; return [[-s * W, 0, z], [s * W, 0, z], [s * W, H, z], [-s * W, H, z]]; };

/** The eight cast corners that cranes hold on to. */
function castings(k: Kit, l: number, shade: number): void {
  const m = k.get('metal').colour('#6d6a66', shade);
  for (const x of [-1, 1]) for (const z of [-1, 1]) for (const y of [0, H - 0.115]) m.box(x * (W - 0.065), y - 0.005, z * (l - 0.07), 0.18, 0.125, 0.19);
}

/** Locking bars standing free of the doors, so they catch light of their own. */
function gear(k: Kit, l: number, s: number): void {
  const m = k.get('metal').colour('#9a9fa3'), z = s * (l + 0.05);
  for (const x of [-0.86, -0.30, 0.30, 0.86]) { m.bar([x, 0.05, z], [x, H - 0.05, z], 0.021, 4); for (const y of [0.32, 0.94, 1.64, 2.24]) m.box(x, y, s * (l + 0.02), 0.11, 0.05, 0.07); }
  for (const x of [-0.30, 0.30]) for (const y of [1.13, 1.31]) m.box(x + Math.sign(x) * 0.19, y, z + s * 0.03, 0.40, 0.035, 0.025);
}

function letters(k: Kit, look: BoxLook, l: number, s: number, onDoor: boolean): void {
  const ink = look.line >= 0 && look.kind !== 'reefer' ? LINES[look.line]!.ink : look.kind === 'reefer' ? LINES[Math.max(0, look.line)]!.colour : '#e4e1d8', b = k.get(SLOT.label).colour(ink, 0.82);
  if (onDoor) { const z = look.door * (l + 0.012), d = look.door; decal(b, [0.10 * d, H - 0.47, z], [0.98 * d, H - 0.47, z], [0.98 * d, H - 0.36, z], [0.10 * d, H - 0.36, z], labelCell(LABEL.number + look.number)); return; }
  const x = s * (W + 0.012), dir = -s, len = l * 2, cell = (z0: number, y0: number, wide: number, high: number, i: number) => decal(b, [x, y0, z0], [x, y0, z0 + dir * wide], [x, y0 + high, z0 + dir * wide], [x, y0 + high, z0], labelCell(i));
  if (look.line >= 0) { const wide = Math.min(len - 1.3, 8.6), y = look.number % 3 === 0 ? H * 0.52 : H * 0.36; cell(-dir * (look.number % 2 ? wide / 2 : l - 0.7), y, wide, wide / 8, LABEL.line + look.line); }
  cell(dir * (l - 2.3), H - 0.42, 1.9, 0.235, LABEL.number + look.number);
}

function tank(k: Kit, l: number, look: BoxLook): void {
  const m = k.get('metal').colour(look.colour, 0.9), r = 1.08;
  for (const x of [-1, 1]) { for (const y of [0.07, H - 0.07]) m.box(x * (W - 0.06), y - 0.06, 0, 0.12, 0.12, l * 2); for (const z of [-1, 1]) { m.box(x * (W - 0.06), 0, z * (l - 0.06), 0.14, H, 0.14); m.bar([x * (W - 0.06), 0.1, z * l * 0.98], [x * (W - 0.06), H - 0.1, z * l * 0.62], 0.05, 4); } }
  for (const z of [-1, 1]) { m.box(0, 0, z * (l - 0.06), W * 2, 0.12, 0.12).box(0, H - 0.12, z * (l - 0.06), W * 2, 0.12, 0.12).bar([-W, 0.1, z * (l - 0.06)], [W, H - 0.1, z * (l - 0.06)], 0.045, 4); }
  const b = k.get('metal').colour('#c3c7c9').bar([0, 1.28, -l + 0.5], [0, 1.28, l - 0.5], r, 18); for (const z of [-1, 1]) b.sphere(0, 1.28, z * (l - 0.52), r * 0.985, 14, 1); b.colour('#8d9295'); for (let i = -2; i <= 2; i++) b.bar([0, 1.28, i * l * 0.33 - 0.05], [0, 1.28, i * l * 0.33 + 0.05], r + 0.025, 18); b.box(0, H - 0.22, 0, 0.7, 0.2, 2.2).cylinder(0, H - 0.1, 0.4, 0.24, 0.24, 0.12, 10);
}

/**
 * One container, length along local z, standing on y = 0. `show` says which long side faces the road (0: both alike);
 * `near` adds what can only be seen from close by, to `d`.
 */
export function container(k: Kit, d: Kit, len: number, look: BoxLook, show: -1 | 0 | 1, near: boolean, top = true): void {
  const l = len / 2 - 0.03;
  if (look.kind === 'tank') { tank(near ? k : d, l, look); return; }
  const b = k.get(SLOT.box).colour(look.colour, look.worn), long = len > 8, dry = look.kind === 'dry';
  const side = (long ? (look.kind === 'reefer' ? 'reefer' : look.kind === 'tarp' ? 'tarp' : `long${look.sheet}`) : `short${look.sheet}`) as AtlasCell;
  for (const s of [1, -1]) { const q = flank(s, l), grid = s === show; face(b, ...q, side, grid ? Math.round(len / 2) : 2, grid ? 2 : 1, 0.72, 1); }
  const back = look.kind === 'reefer' ? (`unit${look.sheet % 2}` as AtlasCell) : (`blind${look.sheet % 2}` as AtlasCell);
  face(b, ...end(look.door, l), `doors${look.sheet}` as AtlasCell, 1, 1, 0.72, 1); face(b, ...end(-look.door, l), back, 1, 1, 0.72, 1);
  if (top) {
    b.colour(look.colour, look.worn * 0.78); const y = H;
    if (look.kind === 'tarp') { for (const s of [1, -1]) face(b, [s * W, y, s * l], [s * W, y, -s * l], [0, y + 0.22, -s * l], [0, y + 0.22, s * l], 'tarp', 2, 1, 1, 1, [0, 0.2, 1, 0.9]); } else face(b, [-W, y, l], [W, y, l], [W, y, -l], [-W, y, -l], 'long0', 1, 2, 1, 1, [0.05, 0.12, 0.24, 0.9]);
  }
  if (!near) return;
  castings(d, l, 0.9); if (dry || look.kind === 'reefer') { gear(d, l, look.door); letters(d, look, l, 1, true); }
  if (look.kind === 'tarp') return;
  for (const s of show === 0 ? [1, -1] : [show]) letters(k, look, l, s, false);
}

/** Every stack. Rows behind the first show only their tops and ends, so they stay plain. */
export function buildContainers(yard: Yard, list: readonly Container[], field: LightField, halos: Halos): void {
  for (const c of list) {
    const len = c.hz * 2 + 0.1, show: -1 | 1 = c.side > 0 ? -1 : 1, r = mulberry32(c.seed ^ 0x5a5a);
    for (let t = 0; t < c.tiers; t++) {
      const top = t === c.tiers - 1, seen = lookOf(c.seed + t * 7919), look: BoxLook = { ...seen, ...(seen.kind === 'tarp' || seen.kind === 'tank' ? { kind: top && c.front ? seen.kind : 'dry' as const } : {}), ...(c.doors ? { door: 1 as const } : {}) };
      // Nobody lands a box to the centimetre.
      const slack = t === 0 ? 0 : 0.035, m = pose(c.x + (r() - 0.5) * slack, c.y + t * BOX_H, c.z + (r() - 0.5) * slack, c.yaw + (t ? (r() - 0.5) * 0.006 : 0));
      put(yard, m, (k, d, world) => {
        container(k, d, len, look, c.front ? show : 0, c.front, top);
        // Reefers run day and night: a green lamp and the light of their display.
        if (look.kind === 'reefer' && c.front) { const p = world(0.6, 1.2, -look.door * (len / 2 + 0.3)); halos.add(p[0], p[1], p[2], 0.5, '#40ff90', 0.5); if (t === 0) lamp(field, p[0], p[1] + 0.4, p[2], '#8affc0', 0.8, 4); }
      });
    }
    // Lashing ladders lean against a few of the tall stacks.
    if (c.front && c.tiers > 2 && r() < 0.10) put(yard, pose(c.x, c.y, c.z, c.yaw), (_, d) => ladder(d.get('metal').colour('#c9a227'), [show * (W + 0.35), 0, 1.5], BOX_H * c.tiers - 0.4, [0, 0, 0.22], [show, 0, 0], false));
  }
}

/** A container in a ship's bay, seen from the quay: two sides, the end and the top. */
export function shipBox(k: Kit, seed: number, top: boolean, outer: boolean, ends: boolean): void {
  const look = lookOf(seed, false), b = k.get(SLOT.box).colour(look.colour, look.worn), l = 6.06;
  if (outer) for (const s of [1, -1]) face(b, ...flank(s, l), `long${look.sheet}` as AtlasCell, 2, 1, 0.8, 1);
  if (ends) { face(b, ...end(1, l), `doors${look.sheet}` as AtlasCell); face(b, ...end(-1, l), `blind${look.sheet % 2}` as AtlasCell); }
  if (top) face(b.colour(look.colour, look.worn * 0.8), [-W, H, l], [W, H, l], [W, H, -l], [-W, H, -l], 'long1', 1, 1, 1, 1, [0.1, 0.12, 0.3, 0.9] as Crop);
}
