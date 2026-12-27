import type { Terrain } from '../../core/terrain.ts';
import type { Track } from '../../core/track.ts';
import { mulberry32 } from '../../core/math.ts';
import type { Kit } from '../kit.ts';
import type { LightField } from '../light-field.ts';
import { decal, NEON_UV, pose, sag, SLOT, type V3 } from './docks-chunks.ts';
import type { AtlasCell } from './docks-atlas.ts';
import { SIGNS } from './docks-labels.ts';
import { type Halos, lamp } from './docks-lights.ts';
import { camera, put, railing, stairs, wall, type Yard } from './docks-parts.ts';
import type { People } from './docks-people.ts';
import { type Box, clearance, type Prop, type Span, wallAt } from './docks-plan.ts';
import { face } from './docks-port.ts';

/** What stands along and over the road: sign gantries, a footbridge full of people, a pipe bridge, flags, cameras, drains that steam, marshals. */

/** Lattice mast from the ground to `top` at local x, standing on its own block. */
function latticeLeg(k: Kit, d: Kit, x: number, base: number, top: number, colour: string): void {
  const m = k.get('metal').colour(colour), r = 0.38; k.get('concrete').colour('#8f8c86').box(x, base - 0.5, 0, 1.2, 1.2, 1.2);
  for (const a of [-r, r]) for (const b of [-r, r]) m.box(x + a, base + 0.6, b, 0.13, top - base - 0.6, 0.13);
  const w = d.get('metal').colour(colour, 0.85); for (let y = base + 0.7, i = 0; y < top - 0.8; y += 0.85, i++) { const e = i % 2 ? r : -r; for (const o of [-r, r]) w.bar([x - e, y, o], [x + e, y + 0.85, o], 0.03, 4).bar([x + o, y, -e], [x + o, y + 0.85, e], 0.03, 4); }
  d.get('paint').colour('#d9b11c').box(x, base + 0.7, 0, 0.9, 0.5, 0.9).colour('#17181a').box(x, base + 1.2, 0, 0.9, 0.3, 0.9);
}

function signGantry(k: Kit, d: Kit, s: Span, world: (x: number, y: number, z: number) => V3, field: LightField): void {
  const m = k.get('metal').colour('#8b9196'), top = 9.4, low = 7.1, n = Math.round((s.right + s.left) / 1.4);
  latticeLeg(k, d, -s.left, s.baseL, top + 0.2, '#8b9196'); latticeLeg(k, d, s.right, s.baseR, top + 0.2, '#8b9196');
  for (const y of [low, top]) for (const z of [-0.4, 0.4]) m.box((s.right - s.left) / 2, y, z, s.left + s.right, 0.15, 0.15); for (let i = 0; i < n; i++) { const x0 = -s.left + (i * (s.left + s.right)) / n, x1 = -s.left + ((i + 1) * (s.left + s.right)) / n; for (const z of [-0.4, 0.4]) d.get('metal').colour('#7d8388').bar([x0, i % 2 ? top : low, z], [x1, i % 2 ? low : top, z], 0.045, 4); }
  // Walkway for whoever has to clean the signs, with lamps on arms in front of them.
  k.get('metal').colour('#5a5f64').box((s.right - s.left) / 2, low - 0.06, 0.75, s.left + s.right, 0.05, 0.6); railing(d.get('metal').colour('#8b9196'), [[-s.left, low, 1.05], [s.right, low, 1.05]], 0.9, 2.2, 0.018);
  const boards = s.cells ?? ['signA', 'signB'], wide = 7.2, high = 2.7; boards.forEach((c, i) => {
    const x = (i - (boards.length - 1) / 2) * (wide + 0.7), y = low + 0.28; k.get('paint').colour('#5d6468').box(x, y - 0.05, 0.5, wide + 0.1, high + 0.1, 0.1); face(k.get(SLOT.iron).colour('#ffffff', 1.3), [x - wide / 2, y, 0.57], [x + wide / 2, y, 0.57], [x + wide / 2, y + high, 0.57], [x - wide / 2, y + high, 0.57], c as AtlasCell, 4, 2);
    for (const e of [-2.2, 0, 2.2]) { d.get('metal').colour('#3a3d42').bar([x + e, low, 1.0], [x + e, low + 0.05, 1.9], 0.03, 4); k.get('paint').colour('#26282c').box(x + e, low - 0.02, 1.95, 0.7, 0.14, 0.22); k.get('glow').colour('#eef4ff', 2.4).box(x + e, low + 0.13, 1.93, 0.6, 0.03, 0.16); } const q = world(x, low + 1.1, 3.6); lamp(field, ...q, '#eef4ff', 9, 9);
  });
  camera(d.get('paint'), [-s.left + 0.5, low - 0.1, 0.4], [0, 0, 1]); camera(d.get('paint'), [s.right - 0.5, low - 0.1, 0.4], [0, 0, 1]);
}

/** Roofed walkway with stair towers; the watchers lean on its rails. */
function footbridge(k: Kit, d: Kit, s: Span, world: (x: number, y: number, z: number) => V3, yaw: number, people: People, field: LightField, halos: Halos): void {
  const p = k.get('paint'), deck = 7.4, mid = (s.right - s.left) / 2, wide = s.left + s.right, roof = deck + 3.1, red = '#b23a2a', r = mulberry32(515);
  p.colour('#cfd2cf').box(mid, deck - 0.75, 0, wide + 2.4, 0.75, 3.1, 0.6, 1).colour(red).box(mid, deck - 0.42, 1.58, wide + 2.4, 0.14, 0.05).box(mid, deck - 0.42, -1.58, wide + 2.4, 0.14, 0.05).colour('#aeb4b6').box(mid, roof, 0, wide + 2.8, 0.16, 3.9).colour('#4a4f54').box(mid, roof - 0.14, 0, wide + 2.4, 0.14, 0.2);
  for (let x = -s.left - 1; x <= s.right + 1.01; x += (wide + 2) / 9) for (const z of [-1.45, 1.45]) p.colour('#cfd2cf').box(x, deck, z, 0.13, 3.1, 0.13); for (const z of [-1.45, 1.45]) railing(d.get('metal').colour('#8b9196'), [[-s.left - 1, deck, z], [s.right + 1, deck, z]], 1.1, 0.5, 0.016);
  k.get('glow').colour('#ffe9c8', 1.7).box(mid, roof - 0.2, 0, wide * 0.94, 0.05, 0.12); for (const x of [-0.6, 0, 0.6]) { lamp(field, ...world(mid + (x * wide) / 2, roof - 0.5, 0), '#ffe2b8', 7, 11); lamp(field, ...world(mid + (x * wide) / 2, deck - 1.8, 0), '#ffe2b8', 5, 13); }
  const sw = 12, sh = sw / 4; for (const f of [1, -1]) { const a = (u: number, v: number): V3 => [mid + f * u * sw / 2, deck - 0.55 + v * sh * 0.5, f * 1.66]; p.colour('#101116').box(mid, deck - 0.6, f * 1.6, sw + 0.2, sh * 0.5 + 0.1, 0.05); decal(k.get(SLOT.neon).colour('#ffffff', 2.1), a(-1, 0), a(1, 0), a(1, 1), a(-1, 1), SIGNS.gantry, NEON_UV); }
  for (const [x, base, e] of [[-s.left, s.baseL, -1], [s.right, s.baseR, 1]] as const) {
    for (const z of [-1.3, 1.3]) p.colour('#b9bcb8').box(x + e * 0.2, base - 0.4, z, 0.45, deck - base - 0.3, 0.45, 0.6, 1); for (let i = 0, y: number = base, dir = 1; y < deck - 0.1; i++) { const y1 = Math.min(deck, y + (deck - base) / 2), z0 = -dir * 1.9, z1 = dir * 1.9, X = x + e * (i % 2 ? 2.1 : 1.0); stairs(k.get('metal').colour('#8b9196'), d.get('metal').colour('#c9a227'), [X, y, z0], [X, y1, z1], [0.45, 0, 0]); k.get('metal').box(x + e * 1.55, y1 - 0.07, z1 + dir * 0.55, 2.2, 0.08, 1.1); y = y1; dir = -dir; }
    halos.add(...world(x, roof + 0.4, 0), 1.6, '#ff2a1a', 0.8);
  }
  for (const f of [1, -1]) for (let x = -s.left + 1.4; x < s.right - 1; x += 0.75 + r() * 1.3) people.add(world(x, deck, f * 1.02), yaw + (f > 0 ? Math.PI : 0) + (r() - 0.5) * 0.7, r() < 0.18 ? 'work' : 'stand', 'market', 0.9 + r() * 0.14);
}

/** Pipes from the tank farm step over the road on two trestles; a joint leaks. */
function pipeBridge(k: Kit, d: Kit, s: Span, world: (x: number, y: number, z: number) => V3, steam: V3[], field: LightField, halos: Halos): void {
  const m = k.get('metal'), wide = s.left + s.right, mid = (s.right - s.left) / 2, low = 7.2; latticeLeg(k, d, -s.left, s.baseL, low + 2.6, '#4f6a5c'); latticeLeg(k, d, s.right, s.baseR, low + 2.6, '#4f6a5c');
  for (const y of [low, low + 2.5]) for (const z of [-0.95, 0.95]) m.colour('#4f6a5c').box(mid, y, z, wide + 2, 0.2, 0.18); const n = Math.round(wide / 2); for (let i = 0; i <= n; i++) { const x = -s.left + (i * wide) / n; for (const z of [-0.95, 0.95]) { m.colour('#4f6a5c').box(x, low, z, 0.12, 2.5, 0.12); if (i < n) d.get('metal').colour('#4f6a5c', 0.9).bar([x, low + (i % 2) * 2.4, z], [x + wide / n, low + ((i + 1) % 2) * 2.4, z], 0.05, 4); } m.box(x, low, 0, 0.12, 0.14, 1.9); }
  for (const [y, z, r, c] of [[low + 0.62, -0.42, 0.42, '#c3c7c9'], [low + 0.52, 0.5, 0.32, '#a8552f'], [low + 1.62, -0.45, 0.3, '#c9a227'], [low + 1.55, 0.3, 0.24, '#3f6a94'], [low + 1.55, 0.72, 0.12, '#8f969c']] as const) { m.colour(c).bar([-s.left - 1.4, y, z], [s.right + 1.4, y, z], r, 10); for (const [x, base] of [[-s.left - 1.4, s.baseL], [s.right + 1.4, s.baseR]] as const) m.sphere(x, y, z, r * 1.08, 8).bar([x, y, z], [x, base, z], r, 10); for (let x = -s.left + 2; x < s.right; x += 4.6) d.get('metal').colour(c, 0.75).bar([x, y, z], [x + 0.14, y, z], r * 1.25, 10); }
  // Height bar in hazard stripes, lit from below.
  for (let i = 0; i < 24; i++) k.get('paint').colour(i % 2 ? '#17181a' : '#d9b11c').box(-s.left + 0.7 + ((i + 0.5) * (wide - 1.4)) / 24, low - 0.42, 1.02, (wide - 1.4) / 24, 0.36, 0.08); for (const x of [-7, -2.5, 2.5, 7]) { k.get('glow').colour('#ffb060', 2.6).box(x, low - 0.5, 0, 0.6, 0.06, 0.25); halos.add(...world(x, low - 0.55, 0), 1.5, '#ffb060', 0.6); lamp(field, ...world(x, low - 0.7, 0), 'sodium', 8, 15, 0.2); } halos.add(...world(-s.left, low + 3, 0), 1.6, '#ff2a1a', 1); halos.add(...world(s.right, low + 3, 0), 1.6, '#ff2a1a', 1);
  const j = (x: number, y: number, z: number) => { const q = world(x, y, z); steam.push(q); }; j(-s.left + 1.5, low + 0.4, -0.4); j(s.right - 3, low + 1.6, -0.4);
}

export function buildSpans(yard: Yard, track: Track, spans: readonly Span[], people: People, steam: V3[], field: LightField, halos: Halos): void {
  for (const s of spans) { const p = track.pointAt(s.s, 0), yaw = Math.atan2(-p.tx, -p.tz); put(yard, pose(p.x, p.y, p.z, yaw), (k, d, world) => { if (s.kind === 'sign') signGantry(k, d, s, world, field); else if (s.kind === 'foot') footbridge(k, d, s, world, yaw, people, field, halos); else pipeBridge(k, d, s, world, steam, field, halos); }); }
}

const CLOTH = ['#b8332a', '#24518a', '#e6dfcf', '#c98a1e', '#2f6b52'] as const;
/** Tall cloth banner on a pole, bellied by the wind, a sun and waves down its length. */
function banner(k: Kit, d: Kit, n: number): void {
  const p = k.get('paint'), c = CLOTH[n % CLOTH.length]!, bend = (v: number): number => Math.sin(v * 2.6 + n) * 0.10; d.get('metal').colour('#b9bec2').bar([0, 0, 0], [0, 4.7, 0], 0.028, 5).bar([0, 4.6, 0], [0.86, 4.6, 0], 0.018, 4); k.get('concrete').colour('#8f8c86').box(0, 0, 0, 0.5, 0.16, 0.5);
  for (let i = 0; i < 6; i++) { const y0 = 1.0 + i * 0.6, y1 = y0 + 0.6, z0 = bend(i / 6), z1 = bend((i + 1) / 6); p.colour(c, 0.86 + (i % 2) * 0.1); p.quad([0.03, y0, 0], [0.84, y0, z0], [0.84, y1, z1], [0.03, y1, 0]).quad([0.84, y0, z0 - 0.01], [0.03, y0, -0.01], [0.03, y1, -0.01], [0.84, y1, z1 - 0.01]); }
  p.colour(n % CLOTH.length === 2 ? '#b8332a' : '#efe9dc'); for (const f of [1, -1]) { const at = (y: number): number => f * 0.05 + bend((y - 1) / 3.6) * 0.5; p.bar([0.43, 3.75, at(3.75) - 0.02], [0.43, 3.75, at(3.75) + 0.02], 0.27, 16, true); for (let i = 0; i < 3; i++) { const y = 2.95 - i * 0.42; p.bar([0.12, y, at(y)], [0.32, y + 0.17, at(y)], 0.04, 4).bar([0.32, y + 0.17, at(y)], [0.54, y, at(y)], 0.04, 4).bar([0.54, y, at(y)], [0.74, y + 0.17, at(y)], 0.04, 4); } }
}

/** Camera pole with a cabinet at its foot. */
function lookout(k: Kit, d: Kit, n: number): void {
  k.get('metal').colour('#7d848a').cylinder(0, 0, 0, 0.09, 0.07, 5.6, 7); camera(d.get('paint'), [0, 5.4, 0], [1, 0, 0]); camera(d.get('paint'), [0, 5.2, 0], [-1, 0, 0]); k.get('paint').colour('#9aa3a0').box(0, 0.12, 0.55, 0.62, 1.4, 0.5, 0.7, 1); const w = wall('x', 1, 0.31), v = wall('x', -1, 0.31); for (const q of [w, v]) q.cell(k.get(SLOT.iron).colour('#ffffff'), -0.55 * (q === w ? 1 : -1) - 0.24, -0.55 * (q === w ? 1 : -1) + 0.24, 0.16, 1.48, 0.012, 'cabinet');
  k.get('glow').colour(n % 2 ? '#40ff80' : '#ff3a2a', 2).box(0, 5.62, 0, 0.1, 0.1, 0.1);
}

/** Whether a straight wire between two points stays outside the barriers: inside a bend it would cut across the road. */
function free(terrain: Terrain, a: V3, b: V3): boolean { for (let i = 1; i < 16; i++) if (terrain.ground(a[0] + ((b[0] - a[0]) * i) / 16, a[2] + ((b[2] - a[2]) * i) / 16).outside < 0.4) return false; return true; }

/** Along the whole lap outside the market: marshals in twos, flags near the start, camera poles, drains under a wisp of steam, a wire from pole to pole. */
export function buildVerge(yard: Yard, track: Track, terrain: Terrain, props: readonly Prop[], blocked: readonly Box[], people: People, steam: V3[], field: LightField): void {
  const r = mulberry32(8123), taken = props.map((p) => ({ x: p.x, z: p.z, r: Math.hypot(p.hx, p.hz) })), clear = (x: number, z: number, pad: number): boolean => taken.every((t) => Math.hypot(t.x - x, t.z - z) > t.r + pad) && blocked.every((b) => { const dx = x - b.x, dz = z - b.z, c = Math.cos(b.yaw), q = Math.sin(b.yaw); return Math.abs(dx * c - dz * q) > b.hx + pad || Math.abs(dx * q + dz * c) > b.hz + pad; });
  const last: Record<number, V3 | null> = { [-1]: null, 1: null };
  for (let s = 12, n = 0; s < track.length - 10; s += 6, n++) {
    if (track.zone[track.index(s)] === 'market') { last[-1] = last[1] = null; continue; }
    for (const side of [-1, 1]) {
      const off = wallAt(track, s, side) + 1.75, p = track.pointAt(s, side * off), yaw = Math.atan2(-p.tx, -p.tz), y = terrain.height(p.x, p.z); if (clearance(terrain, { x: p.x, z: p.z, yaw, hx: 0.6, hz: 0.6 }) < 0.75 || !clear(p.x, p.z, 0.7)) continue;
      const at = (dx: number, dz: number): V3 => { const c = Math.cos(yaw), q = Math.sin(yaw); return [p.x + dx * c + dz * q, y, p.z - dx * q + dz * c]; }, face = yaw + (side > 0 ? Math.PI / 2 : -Math.PI / 2), deep = y < p.y - 1.2, k = n + (side > 0 ? 0 : 3);
      if (!deep && k % 7 === 1) { const two = 1 + Math.floor(r() * 2.6); for (let i = 0; i < two; i++) people.add(at((r() - 0.3) * 0.5 * side, i * 0.85 - 0.6), face + (r() - 0.5) * 0.9, r() < 0.2 ? 'work' : 'stand', 'dock', 0.95 + r() * 0.1); }
      else if (!deep && (s < 190 || s > track.length - 110) && side > 0 && k % 2 === 0) put(yard, pose(p.x, y, p.z, yaw), (b, d) => banner(b, d, k >> 1));
      else if (k % 9 === 4) { put(yard, pose(p.x, y, p.z, yaw), (b, d) => lookout(b, d, k)); const now: V3 = [p.x, y + 5.0, p.z], was = last[side]; if (was && Math.hypot(was[0] - now[0], was[2] - now[2]) < 62 && free(terrain, was, now)) sag(yard.big.kit(now[0], now[2]).get('paint').colour('#121316'), was, now, 0.7, 0.014, 8); last[side] = now; }
      else if (!deep && k % 9 === 7) { put(yard, pose(p.x, y, p.z, yaw), (b, d) => { b.get('metal').colour('#33363a').box(0, 0.0, 0, 0.9, 0.05, 0.9); for (let i = 0; i < 6; i++) d.get('metal').colour('#6d7276').box(-0.35 + i * 0.14, 0.04, 0, 0.05, 0.03, 0.8); }); steam.push([p.x, y + 0.1, p.z]); lamp(field, p.x, y + 1.2, p.z, '#cfe0ff', 1.2, 5); }
    }
  }

}
