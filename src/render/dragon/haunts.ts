import type { Terrain } from '../../core/terrain.ts';
import type { FireVisit } from '../../sim/dragon-fire.ts';
import { Route } from './flight.ts';
import { type Vec, vec } from './spine.ts';

/** The places the dragon knows: its bed above the tunnel, where it circles, and where it stops to breathe fire. */

/** Middle of the coil, on the flat top of the hill over the tunnel, and where the head lies: down the slope, just above the carved mouth. */
const BED_S = 2086, BED_D = 3, COIL = 9.6;
const NECK_WAY: readonly (readonly [number, number, number])[] = [[2076, -7.5, 2.5], [2067, -4.5, 2.3], [2060, 2.5, 2.2], [2054.5, 5, 2.3], [2051, 3.6, 2.7]];

/** A coil, and the neck stretched out down the hill towards the cars. Tail first. */
export function bed(terrain: Terrain): { body: Vec[]; look: Vec } {
  const { track } = terrain, p = track.pointAt(BED_S, BED_D), out: Vec[] = [], ground = (x: number, z: number): number => Math.max(terrain.natural(x, z), terrain.height(x, z)), steps = 40;
  // Angles are measured from the way the cars come from; the ring closes over its own tail.
  const back = Math.atan2(-p.tx, -p.tz);
  for (let i = 0; i <= steps; i++) { const f = i / steps, a = back + 0.75 - Math.PI * 2 * (1 - f) * 1.02, r = COIL * (0.80 + 0.2 * f), x = p.x + Math.sin(a) * r, z = p.z + Math.cos(a) * r; out.push(vec(x, ground(x, z) + 0.7 + Math.min(1, f / 0.4) * 1.5 + Math.max(0, f - 0.86) * 9, z)); }
  for (const [s, d, up] of NECK_WAY) { const q = track.pointAt(s, d); out.push(vec(q.x, ground(q.x, q.z) + up, q.z)); }
  const route = new Route(out); return { body: route.points(), look: vec(-p.tx * 0.93, -0.36, -p.tz * 0.93) };
}

/** Top of the land, counting the hill over the tunnel. */
export function landAt(terrain: Terrain, x: number, z: number): number { const near = terrain.nearRoad(x, z); return near && terrain.inTunnel(near.s, 4) ? Math.max(terrain.natural(x, z), terrain.height(x, z)) : terrain.height(x, z); }
/** Keeps the body off the land and above anything built beside the road. */
const over = (terrain: Terrain, p: Vec, room: number): Vec => vec(p.x, Math.max(p.y, landAt(terrain, p.x, p.z) + room), p.z);

/** Beside the road, in front of the cars: metres past the burning stretch, metres out from the road's edge, metres up. From far away to the neck. */
const PERCH: readonly (readonly [number, number, number])[] = [[150, 58, 46], [118, 40, 33], [92, 24, 17], [76, 13, 13.5], [60, 7, 17.5], [47, 4, 15], [36, 4.5, 11.8], [26, 3.8, 14], [17, 2.2, 18.4]];
export interface Perch { readonly way: readonly Vec[]; /** Where the flames start from, roughly. */ readonly mouth: Vec }
export function perch(terrain: Terrain, visit: FireVisit): Perch {
  const { track } = terrain, edge = track.sample(track.half, visit.s1), way = PERCH.map(([ds, out, h]) => { const p = track.pointAt(visit.s1 + ds, visit.side * (edge + out)); return over(terrain, vec(p.x, p.y + h, p.z), out > 9 ? 9 : 5); });
  return { way, mouth: way[way.length - 1]! };
}

/** A wide ring in the air, with a gentle swell. */
export function ring(terrain: Terrain, x: number, z: number, radius: number, height: number, swell = 7): Route {
  const pts: Vec[] = [];
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2, r = radius * (1 + 0.16 * Math.sin(a * 2 + 0.6)), px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r; pts.push(over(terrain, vec(px, height + Math.sin(a * 2) * swell, pz), 26)); }
  return new Route(pts, true);
}

/** Between two places: up over whatever is in the way, then along the points given. */
export function wayTo(terrain: Terrain, from: Vec, heading: Vec, speed: number, target: readonly Vec[], clearance = 24): Route {
  const first = target[0]!, dist = Math.hypot(first.x - from.x, first.z - from.z), pts: Vec[] = [vec(from.x, from.y, from.z)], lead = Math.min(dist * 0.3, 6 + speed * 0.55);
  pts.push(over(terrain, vec(from.x + heading.x * lead, from.y + Math.max(heading.y, 0.12) * lead, from.z + heading.z * lead), Math.min(clearance, 6)));
  const a = pts[1]!, n = Math.floor(dist / 110);
  for (let i = 1; i <= n; i++) { const f = i / (n + 1), hop = Math.sin(f * Math.PI) * Math.min(34, dist * 0.09); pts.push(over(terrain, vec(a.x + (first.x - a.x) * f, a.y + (first.y - a.y) * f + hop, a.z + (first.z - a.z) * f), clearance)); }
  pts.push(...target); return new Route(pts);
}
