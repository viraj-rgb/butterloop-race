import { Color, Matrix4 } from 'three';
import { mulberry32 } from '../../core/math.ts';
import type { Terrain } from '../../core/terrain.ts';
import type { Kit } from '../kit.ts';
import { type Chunks, decal, pose, type V3 } from './docks-chunks.ts';
import { type Box, clearance, corner, wallAt, zoneRuns } from './docks-plan.ts';
import { canyonOut, canyonTop } from './mesa-canyon.ts';
import { corners, margin, type Spot } from './mesa-plan.ts';
import { MESA_SIGN, metreCell, signCell } from './mesa-signs.ts';
import { type Fleet, PAINTS, type StillCar } from './ring-cars.ts';
import { Cast, marshalSuit, overalls, TEAMS } from './ring-cast.ts';
import type { FlagSpot } from './ring-flags.ts';
import { domeTent, gazebo, toilets } from './ring-hills.ts';
import type { Pose } from './ring-people.ts';
import { chest, crowdBarrier, tyrePile } from './ring-props.ts';
import { caravan, recovery, transporter, van } from './ring-vehicles.ts';

/** Rally day: spectators behind tape on the banks, their cars and tents, marshals, straw bales, boards that count down to the bends, the service park. */

const YELLOW = 2;
const CASUAL: readonly Pose[] = ['stand', 'cheer', 'wave', 'fold', 'phone', 'hips', 'stand', 'cheer', 'lean', 'wave'];
type Rnd = () => number;
const pick = <T,>(r: Rnd, l: readonly T[]): T => l[Math.floor(r() * l.length)]!;
const TENTS = ['#a3281c', '#24486f', '#2f6148', '#d9a520', '#d65514'] as const;

/** A place beside the course, `out` metres beyond where the bank ends, turned to face the cars. */
interface Stand { x: number; y: number; z: number; /** Turns local +z towards the course. */ yaw: number }

export interface RallyPlan { readonly crowds: readonly { s: number; side: number; half: number }[]; readonly keep: readonly Box[]; readonly camps: readonly (Box & { kind: number; y: number })[] }

export function beside(terrain: Terrain, s: number, side: number, out: number): Stand | null {
  const track = terrain.track, q = track.pointAt(s, side * (wallAt(track, s, side) + margin(track, s) + out)); if (terrain.ground(q.x, q.z).outside < margin(track, s) + Math.min(out, 0.6)) return null;
  return { x: q.x, y: terrain.height(q.x, q.z), z: q.z, yaw: Math.atan2(side * q.tz, -side * q.tx) };
}

/** Where people gather, and the ground their cars and tents take. */
export function planRally(terrain: Terrain, taken: readonly Box[]): RallyPlan {
  const track = terrain.track, r = mulberry32(3108), crowds: { s: number; side: number; half: number }[] = [], keep: Box[] = [], camps: (Box & { kind: number; y: number })[] = [];
  const open = (s: number): boolean => { const z = track.zone[track.index(s)]!; return z !== 'canyon' && z !== 'arch'; };
  const add = (s: number, side: number, half: number): void => { if (open(s - half) && open(s + half) && crowds.every((c) => Math.abs(c.s - s) > c.half + half + 12)) crowds.push({ s, side, half }); };
  for (const c of corners(track)) add(c.s, c.side, 24); for (const [s, side] of [[60, -1], [215, 1], [420, 1], [1205, -1], [1390, -1], [1965, 1], [2180, 1], [2350, -1], [2575, -1], [2730, -1], [2960, 1], [3035, -1]] as const) add(s, side, 13);
  const fits = (b: Box): boolean => clearance(terrain, b) >= 5.2 && [...taken, ...keep].every((o) => Math.hypot(o.x - b.x, o.z - b.z) > Math.hypot(o.hx, o.hz) + Math.hypot(b.hx, b.hz) - 0.8);
  for (const c of crowds) {
    const n = Math.round(c.half / 3.6); for (let i = 0; i < n; i++) { const p = beside(terrain, c.s + (i / (n - 1) - 0.5) * 2 * c.half + (r() - 0.5) * 3, c.side, 9.5 + r() * 6); if (!p) continue; const kind = r(), long = kind > 0.82; const b: Box = { x: p.x, z: p.z, yaw: p.yaw + (r() - 0.5) * 0.7 + (r() < 0.4 ? Math.PI / 2 : 0), hx: long ? 1.5 : 1.3, hz: long ? 3.6 : 2.4 }; if (fits(b)) { keep.push(b); camps.push({ ...b, kind, y: terrain.height(b.x, b.z) }); } }
    // The strip where they stand stays free of plants.
    for (let q = -c.half; q <= c.half; q += 5) { const p = beside(terrain, c.s + q, c.side, 3.2); if (p) keep.push({ x: p.x, z: p.z, yaw: 0, hx: 1.6, hz: 1.6 }); }
  }
  return { crowds, keep, camps };
}

/** Yellow countdown board, or a red warning, facing oncoming cars (local +z). */
function countdown(kit: Kit, i: number): void {
  kit.get('wood').colour('#7a5a3c').box(0, -0.5, -0.05, 0.1, 2.3, 0.1); kit.get('paint').colour('#141416').box(0, 1.35, 0, 1.5, 0.78, 0.05); decal(kit.get('glow').colour('#ffffff'), [-0.71, 1.385, 0.035], [0.71, 1.385, 0.035], [0.71, 2.095, 0.035], [-0.71, 2.095, 0.035], metreCell(i));
}
function bale(kit: Kit, x: number, y: number, z: number, r: Rnd): void { kit.get('wood').colour(pick(r, ['#c2a468', '#b09257', '#cdb27c']), 0.78 + r() * 0.24).box(x, y, z, 1.15, 0.52, 0.56, 0.72, 1.05); kit.get('paint').colour('#8c3a22'); for (const e of [-0.3, 0.3]) kit.get('paint').box(x + e, y - 0.005, z, 0.02, 0.53, 0.575); }
/** Sponsor cloth on short stakes, readable from the road (local +z). */
function cloth(kit: Kit, sign: number): void { for (const x of [-3.3, 0, 3.3]) kit.get('wood').colour('#7a5a3c').box(x, -0.6, -0.03, 0.07, 1.95, 0.07); decal(kit.get('glow').colour('#ffffff'), [-3.3, 0.48, 0.02], [3.3, 0.48, 0.02], [3.3, 1.3, 0.02], [-3.3, 1.3, 0.02], signCell(sign)); }

export interface Stage { readonly cast: Cast; readonly flags: FlagSpot[] }

export function buildStage(chunks: Chunks, terrain: Terrain, plan: RallyPlan, service: Spot | null, fleet: Fleet): Stage {
  const track = terrain.track, r = mulberry32(909), cast = new Cast(), flags: FlagSpot[] = [], at = (p: Stand, turn = 0): Matrix4 => pose(p.x, p.y, p.z, p.yaw + turn);
  const flagAt = (x: number, y: number, z: number, size: number, tone = r()): void => { flags.push({ x, y, z, yaw: r() * 0.8 - 2.2, size, tone }); };
  for (const c of plan.crowds) { tape(chunks, terrain, c, r); crowd(terrain, c, cast, r, flagAt); if (c.half > 20) post(chunks, terrain, c, cast, flagAt); }
  camps(chunks, plan, fleet, cast, r, flagAt);
  // Boards that count down to every real bend, on its outside.
  for (const c of corners(track)) [150, 100, 50].forEach((d, i) => { const s = c.s - 22 - d, p = beside(terrain, s, c.side, 0.5); if (!p) return; const zone = track.zone[track.index(s)]!; if (zone === 'canyon' || zone === 'arch') return; const f = track.pointAt(s); chunks.at(pose(p.x, p.y, p.z, Math.atan2(-f.tx, -f.tz)), (k) => countdown(k, 2 - i)); });
  // Straw bales where a car running wide would meet the bank.
  for (const c of corners(track)) for (let q = -5; q <= 5; q++) { const p = beside(terrain, c.s + q * 1.25, c.side, -0.4 + 0.6); if (!p) continue; chunks.at(at(p, (r() - 0.5) * 0.12), (k) => { bale(k, 0, -0.05, 0, r); if (q % 3) bale(k, 0.3, 0.46, (r() - 0.5) * 0.1, r); if (q % 4 === 0) bale(k, 0.1, 0.97, 0, r); }); }
  // Sponsors along the fast stretches.
  const signs = [MESA_SIGN.sponsorA, MESA_SIGN.sponsorB, MESA_SIGN.sponsorC, MESA_SIGN.sponsorD]; let turn = 0;
  for (const [s0, side, n] of [[18, 1, 4], [96, -1, 3], [1225, 1, 3], [1610, -1, 3], [2010, -1, 3], [2660, 1, 4], [2990, 1, 5]] as const) for (let q = 0; q < n; q++) { const p = beside(terrain, s0 + q * 7.4, side, 0.7); if (p) chunks.at(at(p), (k) => cloth(k, signs[(turn + q) % 4]!)); if (q === n - 1) turn += 1; }
  rims(terrain, cast, flagAt, r); if (service) park(chunks, terrain, service, fleet, cast, flagAt);
  return { cast, flags };
}

/** Red and white tape between stakes. */
function tape(chunks: Chunks, terrain: Terrain, c: RallyPlan['crowds'][number], r: Rnd): void {
  let last: Stand | null = null; for (let q = -c.half; q <= c.half; q += 3.4) {
    const p = beside(terrain, c.s + q, c.side, 1.5 + (r() - 0.5) * 0.4); if (!p) { last = null; continue; } const kit = chunks.kit(p.x, p.z); kit.get('wood').colour('#b98f3a').box(p.x, p.y - 0.3, p.z, 0.05, 1.35, 0.05);
    if (last) for (let k = 0; k < 4; k++) { const f = (t: number): V3 => [last!.x + (p.x - last!.x) * t, last!.y + (p.y - last!.y) * t + 0.92 - 0.28 * t * (1 - t), last!.z + (p.z - last!.z) * t], a = f(k / 4), b = f((k + 1) / 4); kit.get('paint').colour(k % 2 ? '#ece8de' : '#c42a1a'); const up = (v: V3): V3 => [v[0], v[1] + 0.075, v[2]]; kit.get('paint').quad(a, b, up(b), up(a)).quad(b, a, up(a), up(b)); } last = p;
  }
}

/** People stand in knots of friends, thick at the tape and thinner behind. */
function crowd(terrain: Terrain, c: RallyPlan['crowds'][number], cast: Cast, r: Rnd, flagAt: (x: number, y: number, z: number, size: number) => void): void {
  const knots = Math.round(c.half * (0.62 + r() * 0.2)); for (let k = 0; k < knots; k++) {
    const s = c.s + (r() + r() - 1) * c.half, out = 2.2 + r() ** 1.8 * 6, n = 1 + Math.floor(r() * 4.4); for (let i = 0; i < n; i++) { const p = beside(terrain, s + (i - n / 2) * 0.78 + (r() - 0.5) * 0.3, c.side, out + r() * 0.8); if (!p) continue; const sitting = out > 5 && r() < 0.3; cast.add(at0(p), 0, sitting ? -0.4 : -0.03, 0, (r() - 0.5) * 0.7, sitting ? pick(r, ['sit', 'clap', 'sitarms']) : pick(r, CASUAL)); }
    if (r() < 0.22) { const p = beside(terrain, s + 1.2, c.side, out + 0.6); if (p) flagAt(p.x, p.y, p.z, 0.34 + r() * 0.2); }
  }
}
const at0 = (p: Stand): Matrix4 => pose(p.x, p.y, p.z, p.yaw);

/** Marshals' post at a bend: awning, radio table, a waved flag and a recovery lorry behind. */
function post(chunks: Chunks, terrain: Terrain, c: RallyPlan['crowds'][number], cast: Cast, flagAt: (x: number, y: number, z: number, size: number, tone?: number) => void): void {
  const p = beside(terrain, c.s - c.half - 5, c.side, 2.4); if (!p) return; const m = at0(p); chunks.at(m, (k) => { gazebo(k, '#d9641c'); k.get('paint').colour('#e8e4da').box(0, 0.68, -0.5, 1.5, 0.05, 0.7).colour('#c42a1a').box(-1.0, 0, 1.1, 0.24, 0.55, 0.24); for (const x of [-0.6, 0.6]) k.get('metal').colour('#8d949a').box(x, -0.2, -0.5, 0.04, 0.9, 0.5); });
  cast.add(m, -0.7, 0, 0.8, 0.2, 'flag', marshalSuit); cast.add(m, 0.8, 0, 0.6, -0.3, 'hips', marshalSuit); cast.add(m, 0.3, 0, -1.1, 0, 'phone', marshalSuit); flagAt(p.x + Math.sin(p.yaw) * 0.9 - Math.cos(p.yaw) * 0.95, p.y + 0.6, p.z + Math.cos(p.yaw) * 0.9 + Math.sin(p.yaw) * 0.95, 0.24, YELLOW);
  const q = beside(terrain, c.s - c.half - 9, c.side, 9); if (q) chunks.at(pose(q.x, q.y, q.z, q.yaw + 1.2), (k) => recovery(k));
}

/** Cars, campers and tents behind the crowd, with people sitting and standing on roofs for the view. */
function camps(chunks: Chunks, plan: RallyPlan, fleet: Fleet, cast: Cast, r: Rnd, flagAt: (x: number, y: number, z: number, size: number) => void): void {
  const KINDS: readonly StillCar[] = ['hatch', 'hatch', 'coupe', 'vintage', 'rally', 'drift']; for (const b of plan.camps) {
    const m = pose(b.x, b.y, b.z, b.yaw); if (b.kind < 0.5) { fleet.add(pick(r, KINDS), b.x, b.y, b.z, b.yaw, pick(r, PAINTS)); if (r() < 0.6) cast.add(m, 1.3, 0, 0.6, 1.4 * r(), pick(r, CASUAL)); }
    else if (b.kind < 0.66) { chunks.at(m, (k) => domeTent(k, pick(r, TENTS), 1.25)); cast.add(m, 1.5, -0.4, 1.2, 0.4, 'sitphone'); }
    else if (b.kind < 0.82) { chunks.at(m, (k) => { gazebo(k, pick(r, TENTS)); k.get('paint').colour('#3b6ea0').box(0.4, 0, -0.5, 0.7, 0.42, 0.42).colour('#ece8de').box(0.4, 0.42, -0.5, 0.72, 0.06, 0.44); }); cast.add(m, -0.4, 0, 0.7, 0, pick(r, CASUAL)); cast.add(m, 0.6, 0, 0.4, 0.5, 'stand'); flagAt(b.x + 1.7, b.y, b.z, 0.55); }
    else { const camper = r() < 0.6; chunks.at(m, (k) => { if (camper) van(k, { body: pick(r, ['#d8d2c2', '#a3b6b0', '#c77f2a', '#8fa6b8']), stripe: pick(r, TENTS), tall: 2.45, long: 5.4 }); else caravan(k, pick(r, TENTS)); }); if (camper) { for (let i = 0; i < 3; i++) cast.add(m, (i - 1) * 0.62, 2.45, -1.2 + i * 0.7, r() * 6.28, pick(r, ['cheer', 'wave', 'stand', 'phone'])); } }
  }
}

/** A few brave ones look down from the rim of the canyon. */
function rims(terrain: Terrain, cast: Cast, flagAt: (x: number, y: number, z: number, size: number) => void, r: Rnd): void {
  const track = terrain.track; for (const [a, b] of zoneRuns(track, 'canyon')) for (let s = a + 60; s < b - 50; s += 78 + r() * 40) for (const side of r() < 0.5 ? [-1] : [1]) {
    const top = canyonTop(terrain, s, side); if (top < 9 || top > 24) continue; const n = 2 + Math.floor(r() * 4); for (let i = 0; i < n; i++) { const q = s + i * 0.9, t = canyonTop(terrain, q, side), wall = wallAt(track, q, side), p = track.pointAt(q, side * (wall + canyonOut(q, side, t, t) + 1.35)), m = pose(p.x, track.surfaceHeight(q, side * wall) + t + 0.18, p.z, Math.atan2(side * p.tz, -side * p.tx)); cast.add(m, 0, 0, 0, (r() - 0.5) * 0.8, pick(r, ['wave', 'cheer', 'stand', 'phone'])); if (i === 1) flagAt(p.x, m.elements[13]!, p.z, 0.42); }
  }
}

/** The service park: transporters, awnings with a car on stands under each, crews at work. The course is towards local -x. */
function park(chunks: Chunks, terrain: Terrain, sp: Spot, fleet: Fleet, cast: Cast, flagAt: (x: number, y: number, z: number, size: number, tone?: number) => void): void {
  const ground = (x: number, z: number): number => { const [wx, wz] = corner(sp, x, z); return terrain.height(wx, wz) - sp.y; }, base = pose(sp.x, sp.y, sp.z, sp.yaw), local = (x: number, z: number, yaw = 0): Matrix4 => base.clone().multiply(pose(x, ground(x, z), z, yaw));
  for (let i = 0; i < 5; i++) {
    const z = -23 + i * 11.6, team = TEAMS[[0, 1, 3, 6, 9][i]!]!;
    chunks.at(base.clone().multiply(pose(12.5, Math.min(ground(5, z), ground(12.5, z), ground(20, z)) + 0.05, z, Math.PI / 2)), (k) => transporter(k, team.main, team.trim));
    chunks.at(local(-1.5, z), (k) => { gazebo(k, team.main, 2.6); chest(k, 2.0, 0, -1.4, 1.1, team.main, 1); tyrePile(k, 2.1, 0, 1.5, 4); tyrePile(k, 1.4, 0, 2.1, 3); k.get('concrete').colour('#5d6064').box(0, -0.02, 0, 5, 0.05, 5); for (const e of [-0.65, 0.65]) for (const q of [-1.25, 1.25]) k.get('metal').colour('#c9352a').cylinder(e, 0, q, 0.12, 0.06, 0.24, 6); });
    const car = local(-1.5, z).elements; fleet.add(pick2(i), car[12]!, car[13]! + 0.2, car[14]!, sp.yaw + Math.PI, new Color(team.main)); const m = local(-1.5, z), crew = overalls([0, 1, 3, 6, 9][i]!); cast.add(m, -1.35, 0, 0.9, 1.5, 'crouch', crew); cast.add(m, 1.4, 0, -0.3, -1.5, 'lean', crew); cast.add(m, 0.2, 0, 2.5, 3.0, 'hips', crew); cast.add(m, -2.2, 0, -1.9, 0.6, 'hold', crew); if (i % 2) cast.add(m, 0.8, 0, -2.6, 0.2, 'crew', crew);
    const [fx, fz] = corner(sp, -6, z + 5); flagAt(fx, terrain.height(fx, fz), fz, 0.9, i % 2 ? 0.2 : 0.7);
  }
  for (let q = 0; q < 14; q++) { const z = -26 + q * 3.9; chunks.at(local(-8.5, z, Math.PI / 2), (k) => crowdBarrier(k, 0, 0, 0)); if (q % 2) for (let i = 0; i < 3; i++) cast.add(local(-9.4 - i * 0.5, z + i * 0.7), 0, 0, 0, Math.PI / 2 + (i - 1) * 0.4, i === 2 ? 'walk' : pick2pose(q + i)); }
  chunks.at(local(-3, 27.5, Math.PI / 2), (k) => toilets(k, 4)); chunks.at(local(-12, -4, Math.PI / 2 + Math.PI), (k) => { for (const x of [-4.4, 4.4]) k.get('wood').colour('#7a5a3c').box(x, -0.9, 0, 0.18, 5.6, 0.18); decal(k.get('glow').colour('#ffffff'), [-4.4, 3.5, 0.12], [4.4, 3.5, 0.12], [4.4, 4.6, 0.12], [-4.4, 4.6, 0.12], signCell(MESA_SIGN.service)); });
}
const pick2 = (i: number): StillCar => (['rally', 'hatch', 'rally', 'coupe', 'rally'] as const)[i % 5]!;
const pick2pose = (i: number): Pose => (['stand', 'phone', 'fold', 'wave', 'hips'] as const)[i % 5]!;
