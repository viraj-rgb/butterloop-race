import { Group, type Material } from 'three';
import { fbm, lerp, smoothstep } from '../../core/math.ts';
import type { Terrain } from '../../core/terrain.ts';
import type { Track } from '../../core/track.ts';
import { wallAt } from './docks-plan.ts';
import { CARVED, POLISHED, Rocks } from './mesa-rock.ts';

/**
 * The walls of the slot canyon and the cut at the arch. Floods have worn the lower part into long smooth scoops
 * that lean over the road; above the flood line the rock breaks into blocks and steps back to the plateau.
 */

/** Metres over which a wall comes down to a bank at either end. */
const EASE = 26;
/** Above this height the rock may lean out over the edge of the road. */
export const LEAN_FROM = 7.5;

const rocky = (track: Track, s: number, side: number): boolean => (side < 0 ? track.barrierL : track.barrierR)[track.index(s)] === 'rock';

/** 1 inside a stretch of rock wall, falling to 0 at its ends. */
function firm(track: Track, s: number, side: number): number {
  if (!rocky(track, s, side)) return 0;
  let d = EASE; for (let k = 2; k < EASE; k += 2) if (!rocky(track, s + k, side) || !rocky(track, s - k, side)) { d = k; break; }
  return smoothstep(0, EASE, d);
}

/** Height of the wall above the edge of the road. */
export function canyonTop(terrain: Terrain, s: number, side: number): number {
  const track = terrain.track, wall = wallAt(track, s, side), p = track.pointAt(s, side * (wall + 15)), base = track.surfaceHeight(s, side * wall), land = terrain.height(p.x, p.z) - base, f = firm(track, s, side);
  // Some stretches lost their upper storey: the sun comes in there.
  const worn = 0.72 + 0.42 * smoothstep(0.36, 0.62, fbm(s / 47 + side * 13, 3.1, 2));
  return lerp(1.1, Math.max(5.2 + 4 * fbm(s / 24, side * 5, 2), Math.min(land + 1.2, 30) * worn), f);
}

/** Uneven steps along the wall, eased over a metre or so. -1..1. */
const step = (u: number, seed: number): number => { const k = Math.floor(u), r = (n: number): number => { const v = Math.sin(n * 91.7 + seed * 13.1) * 43758.5; return (v - Math.floor(v)) * 2 - 1; }; return lerp(r(k - 1), r(k), smoothstep(0, 0.16, u - k)); };

/** Metres from the barrier line to the rock at a height above the road's edge. Never less than nothing below LEAN_FROM. */
export function canyonOut(s: number, side: number, y: number, top: number): number {
  const q = side * 37, w = fbm(s / 34 + q, 1.3, 2) * 9;
  // Scoops with sharp fins between them, sheared by the water that spun in them; smaller ones inside.
  const p1 = s / 8.6 + y * 0.13 + w, c1 = Math.abs(Math.sin(p1)) ** 0.72, p2 = s / 3.9 - y * 0.23 + q + w * 0.6, c2 = Math.abs(Math.sin(p2)) ** 0.8, flute = 0.5 + 0.5 * Math.sin(y * 1.25 + Math.sin(p1) * 2.2 + s * 0.12);
  const low = Math.min(y, 11.5), deep = 0.55 + 0.9 * smoothstep(0.3, 0.65, fbm(s / 23 + q, 7.7, 2)), belly = Math.sin(Math.min(1, Math.max(0, low + 0.7) / 12) * Math.PI);
  let flood = (c1 * 2.9 * (0.4 + 0.6 * belly) + c2 * 0.75 + flute * 0.42 * belly) * deep * smoothstep(-0.4, 1.4, y) + 0.05;
  // The lip of the flood channel leans in over the road here and there.
  flood -= 2.9 * smoothstep(7, 11, y) * smoothstep(0.42, 0.6, fbm(s / 26 + q, 4.4, 2));
  const above = smoothstep(11, 12.6, y), shelf = Math.max(0, y - 12), upper = 1.5 + step(s / 11 + q, 3) * 1.1 + step(s / 4.7 + q, 8 + Math.floor(shelf / 6)) * 0.55 + shelf * 0.16 + Math.floor(shelf / 6 + fbm(s / 40, q, 1) * 0.4) * 0.9;
  const out = lerp(flood, upper, above) + smoothstep(top - 1.6, top, y) * 0.8 + (fbm(s / 2.6 + q, y / 1.9, 2) - 0.5) * 0.35 * above;
  return y < LEAN_FROM ? Math.max(0.03, out) : Math.max(-2.6, out);
}

export function buildCanyon(terrain: Terrain, material: Material, detail: number): Group {
  const group = new Group(), track = terrain.track, along = 0.95 / detail, CHUNK = 64;
  for (const side of [-1, 1]) for (let from = 0; from < track.length; from += CHUNK) {
    const to = Math.min(track.length, from + CHUNK); let a = from, b = to; while (a < to && !rocky(track, a, side)) a++; while (b > a && !rocky(track, b, side)) b--;
    if (b - a < 1) continue; if (a > from) a--; if (b < to) b++;
    const cols = Math.max(2, Math.ceil((b - a) / along) + 1), rows = Math.round(34 * Math.sqrt(detail)), rocks = new Rocks(), tops = new Float32Array(cols), S = (c: number): number => { const t = (side < 0 ? c : cols - 1 - c) / (cols - 1); return a + (b - a) * t; };
    for (let c = 0; c < cols; c++) tops[c] = canyonTop(terrain, S(c), side);
    rocks.sheet(rows + 3, cols, false, (r, c) => {
      const s = S(c), top = tops[c]!, wall = wallAt(track, s, side), base = track.surfaceHeight(s, side * wall);
      if (r < rows) { const y = -0.7 + (top + 0.7) * (r / (rows - 1)) ** 1.1, p = track.pointAt(s, side * (wall + canyonOut(s, side, y, top))); return [p.x, base + y, p.z]; }
      // Over the rim and back down into the land behind.
      const f = r - rows + 1, out = canyonOut(s, side, top, top) + [1.2, 4.5, 9][f - 1]!, p = track.pointAt(s, side * (wall + out)), land = terrain.height(p.x, p.z);
      return [p.x, f === 1 ? base + top + 0.25 : f === 2 ? Math.max(land + 0.15, base + top * 0.985 - 0.2) : Math.min(land, base + top) - 2.5, p.z];
    }, (r, c) => (r >= rows ? CARVED : lerp(POLISHED, CARVED, smoothstep(10, 13, tops[c]! * (r / rows) ** 1.1))));
    group.add(rocks.mesh(material));
  }
  return group;
}
