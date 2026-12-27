import type { Terrain } from '../core/terrain.ts';
import type { Track } from '../core/track.ts';

/** Where the landmarks stand. Shared by the builders and by the planting, which keeps clear of them. */

export interface Spot { x: number; y: number; z: number; /** Heading of the road here; add PI/2 to face across it. */ yaw: number; s: number; d: number }
export interface Circle { x: number; z: number; r: number }

export interface Layout {
  pits: { from: number; to: number; d: number };
  stand: { from: number; to: number; d: number };
  gates: Spot[]; pagoda: Spot; shrineHall: Spot; houses: (Spot & { side: 1 | -1; variant: number })[]; poles: Spot[];
  lanternPosts: Spot[]; waterGate: { x: number; z: number; yaw: number }; pier: { x: number; z: number; yaw: number };
  stalls: Spot[]; keepOut: Circle[];
}

export function roadSpot(track: Track, terrain: Terrain, s: number, d: number, grounded = true): Spot {
  const p = track.pointAt(s, d);
  return { x: p.x, z: p.z, y: grounded ? terrain.height(p.x, p.z) : p.y, yaw: Math.atan2(-p.tx, -p.tz), s, d };
}

export function createLayout(track: Track, terrain: Terrain): Layout {
  const spot = (s: number, d: number, grounded = true) => roadSpot(track, terrain, s, d, grounded);
  const wallL = (s: number) => track.sample(track.wallL, s), wallR = (s: number) => track.sample(track.wallR, s);
  const keepOut: Circle[] = [];
  const clear = (p: { x: number; z: number }, r: number) => keepOut.push({ x: p.x, z: p.z, r });

  const pits = { from: -78, to: 42, d: wallR(0) + 17 }, stand = { from: 66, to: 158, d: wallR(100) + 13 };
  for (let s = pits.from - 10; s <= pits.to + 10; s += 10) { clear(spot(s, pits.d), 24); }
  for (let s = stand.from - 6; s <= stand.to + 6; s += 10) { clear(spot(s, stand.d), 17); }

  const gates: Spot[] = [];
  for (let k = 0; k < 9; k++) gates.push(spot(1205 + k * 13, 0, false));

  // Middle of the hairpin: walk inwards from its tightest point.
  const pagoda = spot(1408, 33); clear(pagoda, 13);
  const shrineHall = spot(1335, 34); clear(shrineHall, 13);
  // Forecourt: small circles, so that the ground keeps its grass but no tree hides the hall.
  for (let out = 3; out < 14; out += 2.6) for (const s of [1327, 1331, 1335, 1339, 1343]) clear(spot(s, wallR(s) + out), 2.9);

  const houses: Layout['houses'] = [];
  const zoneFrom = track.zone.indexOf('village') * track.step, zoneTo = track.zone.lastIndexOf('village') * track.step;
  let v = 0;
  for (const side of [-1, 1] as const) for (let s = zoneFrom + 16; s < zoneTo - 10; s += 15.5 + ((v * 7) % 5)) {
    const wall = side < 0 ? wallL(s) : wallR(s), d = side * (wall + 7.4 + ((v * 3) % 4) * 0.4), p = spot(s, d);
    v++;
    // Skip plots that another stretch of road or a steep bank already uses.
    const g = terrain.ground(p.x, p.z);
    if (Math.abs(Math.abs(g.d) - Math.abs(d)) > 2.5) continue;
    if (v % 9 === 4) continue; // gaps become gardens
    houses.push({ ...p, side, variant: v });
    clear(p, 8.5);
  }

  const poles: Spot[] = [];
  for (let s = zoneFrom - 70; s < zoneTo + 40; s += 34) { const p = spot(s, -(wallL(s) + 1.5)); if (s > terrain.bridge.to + 6) { poles.push(p); clear(p, 1.5); } }

  const lanternPosts: Spot[] = [];
  const maplesFrom = track.zone.indexOf('maples') * track.step;
  for (let s = maplesFrom + 10; s < 1190; s += 24) for (const side of [-1, 1]) lanternPosts.push(spot(s, side * ((side < 0 ? wallL(s) : wallR(s)) + 1.5)));
  for (let s = 1340; s < 1600; s += 20) lanternPosts.push(spot(s, wallR(s) + 1.4));
  for (const p of lanternPosts) clear(p, 1.6);

  const stalls: Spot[] = [];
  const sakuraFrom = track.zone.indexOf('sakura') * track.step;
  for (let k = 0; k < 6; k++) { const s = sakuraFrom + 150 + k * 9; const p = spot(s, -(wallL(s) + 9)); stalls.push(p); clear(p, 4.5); }

  const lake = track.pointAt(322, -78), pierAt = track.pointAt(250, -(wallL(250) + 5));
  return {
    pits, stand, gates, pagoda, shrineHall, houses, poles, lanternPosts, stalls, keepOut,
    waterGate: { x: lake.x, z: lake.z, yaw: Math.atan2(-lake.tx, -lake.tz) + Math.PI / 2 + 0.35 },
    pier: { x: pierAt.x, z: pierAt.z, yaw: Math.atan2(-pierAt.tx, -pierAt.tz) - Math.PI / 2 },
  };
}
