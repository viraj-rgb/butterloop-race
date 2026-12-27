import { Group } from 'three';
import type { MapId } from '../../core/modes.ts';
import type { Terrain } from '../../core/terrain.ts';
import type { ZoneName } from '../../core/track-def.ts';
import { mood } from '../environment.ts';
import { lampsFromGlow } from '../glow-lamps.ts';
import type { Kit, KitMaterials } from '../kit.ts';
import { INK } from '../kit.ts';
import type { LightField } from '../light-field.ts';
import { roadSpot } from '../layout.ts';
import { Chunks, pose } from './docks-chunks.ts';
import { Beams, Halos, lamp } from './docks-lights.ts';

/** Lamps for places that were built for daylight. Everything they already have that glows lights up too. */

interface Fitting {
  /** Metres between lamps, on alternating sides unless `side` is set. */
  readonly every: number; readonly height: number; /** From the barrier out to the post, and from the post in over the road. */ readonly back: number; readonly reach: number;
  readonly power: number; readonly range: number; readonly colour: string; readonly halo: number; readonly beam: number;
  readonly build: (kit: Kit, side: 1 | -1, f: Fitting) => void;
  /** Zones that go without, and those where bends decide: only corners get a lamp. */
  readonly without: readonly ZoneName[]; readonly bends?: boolean;
}

/** Timber post with a paper box lantern on a short arm. */
function andon(kit: Kit, side: 1 | -1, { height: h, reach }: Fitting): void {
  const x = -side * reach;
  kit.get('wood').colour(INK.timberDark).box(0, -0.6, 0, 0.17, h + 0.9, 0.17).box(x / 2, h + 0.05, 0, Math.abs(reach) + 0.5, 0.12, 0.13).bar([0, h - 0.75, 0], [x * 0.55, h + 0.05, 0], 0.045, 4);
  kit.get('stone').colour(INK.stoneDark).box(0, -0.5, 0, 0.42, 0.75, 0.42);
  kit.get('tile').colour(INK.slate).roof(0, h + 0.28, 0, 0.62, 0.62, 0.22, 0.08, 0.06, 0.05, 3);
  kit.get('glow').colour('#ffb05c', 3.4).box(x, h - 0.86, 0, 0.34, 0.6, 0.34);
  const w = kit.get('wood').colour(INK.timberDark); w.box(x, h - 0.25, 0, 0.46, 0.06, 0.46).box(x, h - 0.92, 0, 0.42, 0.06, 0.42).box(x, h - 0.22, 0, 0.04, 0.3, 0.04);
  for (const a of [-1, 1]) for (const b of [-1, 1]) w.box(x + a * 0.18, h - 0.88, b * 0.18, 0.035, 0.64, 0.035);
}

/** Floodlight mast with a bank of heads, as round a Grand Prix circuit. */
function mast(kit: Kit, side: 1 | -1, { height: h, reach }: Fitting): void {
  const m = kit.get('metal').colour('#8b9298'), x = -side * reach;
  m.cylinder(0, -0.5, 0, 0.30, 0.15, h + 0.6, 8).bar([0, h - 1.4, 0], [x, h + 0.1, 0], 0.09, 5).bar([0, h, 0], [x, h + 0.1, 0], 0.07, 5);
  kit.get('concrete').colour('#9a978f').cylinder(0, -0.5, 0, 0.62, 0.55, 0.8, 10);
  m.box(x, h + 0.02, 0, 0.34, 0.12, 4.6);
  for (let i = 0; i < 6; i++) { const z = -1.95 + i * 0.78; kit.get('paint').colour('#22252a').box(x - side * 0.05, h - 0.3, z, 0.62, 0.3, 0.62); kit.get('glow').colour('#eaf2ff', 5).box(x - side * 0.05, h - 0.35, z, 0.52, 0.05, 0.52); }
}

/** Trailer with a generator and a telescopic mast: what a rally hires for one night. */
function tower(kit: Kit, side: 1 | -1, { height: h, reach }: Fitting): void {
  const x = -side * reach, p = kit.get('paint'), m = kit.get('metal').colour('#a8adb0');
  p.colour('#d8a017').box(0, 0.35, 0, 1.5, 1.05, 2.3).colour('#23262b').box(0, 0.2, 0, 1.6, 0.16, 2.6).box(0, 1.4, 0.5, 1.2, 0.05, 0.9);
  for (const z of [-0.8, 0.8]) for (const e of [-1, 1]) p.colour('#15161a').cylinder(e * 0.85, 0.05, z, 0.34, 0.34, 0.2, 10);
  for (const [a, b] of [[-1.5, -1.2], [1.5, -1.2], [-1.5, 1.2], [1.5, 1.2]] as const) m.bar([a * 0.45, 0.4, b], [a, 0, b * 1.3], 0.04, 4);
  m.cylinder(0, 1.2, -0.7, 0.10, 0.08, h * 0.5, 7).cylinder(0, 1.2 + h * 0.5, -0.7, 0.07, 0.055, h * 0.5 - 1.2, 7).box(x * 0.5, h - 0.1, -0.7, 0.12, 0.1, 2.2);
  for (const z of [-1.55, -0.98, -0.42, 0.15]) { p.colour('#23262b').box(x * 0.5, h - 0.05, z, 0.42, 0.42, 0.46); kit.get('glow').colour('#ffeccd', 5).box(x * 0.5 - side * 0.05, h - 0.09, z, 0.36, 0.05, 0.38); }
}

const FITTINGS: Partial<Record<MapId, Fitting>> = {
  dragon: { every: 27, height: 4.9, back: 1.3, reach: 1.0, power: 8.5, range: 21, colour: '#ffb468', halo: 1.7, beam: 0, build: andon, without: ['tunnel', 'bridge', 'village'] },
  ring: { every: 44, height: 15, back: 3.4, reach: 2.6, power: 21, range: 56, colour: '#e3edff', halo: 4.6, beam: 0.42, build: mast, without: [] },
  mesa: { every: 62, height: 8.5, back: 4.2, reach: 1.6, power: 30, range: 46, colour: '#ffe9c8', halo: 3.4, beam: 0.55, build: tower, without: ['arch'], bends: true },
};
export const hasNightLamps = (map: MapId): boolean => (mood.lamps ?? 0) >= 0.4 && FITTINGS[map] !== undefined;

/** Fits the lamps and lights whatever glows in `built`. Returns the posts (still) and the halos (live). */
export function fitNightLamps(map: MapId, terrain: Terrain, kit: KitMaterials, built: Group, field: LightField): { still: Group; live: Group } | null {
  const f = FITTINGS[map]; if (!f || !hasNightLamps(map)) return null;
  const track = terrain.track, chunks = new Chunks(400), halos = new Halos(), beams = new Beams(), gain = mood.lamps ?? 1, { from, to } = terrain.tunnel, live = new Group();
  lampsFromGlow(built, field, halos, gain * 0.55, (x, _y, z) => { const at = terrain.nearRoad(x, z); return at !== null && at.s > from + 1 && at.s < to - 1; });
  let side: 1 | -1 = 1;
  const n = Math.round(track.length / f.every);
  for (let i = 0; i < n; i++) {
    const s = (i + 0.5) * (track.length / n); side = -side as 1 | -1;
    if (f.without.includes(track.zone[track.index(s)]!)) continue;
    const bend = track.sample(track.curvature, s); if (f.bends && Math.abs(bend) < 1 / 190 && i % 2 !== 0) continue;
    // Lamps stand outside a bend, where they show the way round.
    if (Math.abs(bend) > 1 / 160) side = bend > 0 ? -1 : 1;
    const wall = track.sample(side < 0 ? track.wallL : track.wallR, s), p = roadSpot(track, terrain, s, side * (wall + f.back)), y = Math.max(p.y, 0.4), own = side;
    if (Math.abs(terrain.ground(p.x, p.z).s - s) > 12 && Math.abs(terrain.ground(p.x, p.z).s - s) < track.length - 12) continue; // another stretch of road runs there
    chunks.at(pose(p.x, y, p.z, p.yaw), (k) => f.build(k, own, f));
    const c = Math.cos(p.yaw), q = Math.sin(p.yaw), lx = -own * f.reach, hx = p.x + c * lx, hz = p.z - q * lx, hy = y + f.height - 0.45;
    lamp(field, hx, hy, hz, f.colour, f.power, f.range, map === 'dragon' ? undefined : 0.10); halos.add(hx, hy, hz, f.halo, f.colour, 0.55); if (f.beam > 0) beams.add(hx, hy - 0.1, hz, f.height - 0.3, f.height * 0.7, f.colour, f.beam);
  }
  if (halos.count) live.add(halos.build()); if (f.beam > 0) live.add(beams.build());
  return { still: chunks.build(kit), live };
}
