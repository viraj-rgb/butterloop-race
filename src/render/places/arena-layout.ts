import { mulberry32 } from '../../core/math.ts';
import type { Terrain } from '../../core/terrain.ts';
import type { Track } from '../../core/track.ts';

/**
 * The shape of Oni Dome: a rounded oval (a superellipse) round the whole course, with the
 * stands built outwards from it, and where the loose props on the clay go. Pure arithmetic,
 * checked by the tests.
 */

export const OVAL = { x: 161, z: 8, a: 200, b: 152, p: 4 } as const;
/** Points round the oval. A multiple of 8 so the tunnel and the quarters land on samples. */
export const OVAL_SAMPLES = 288;
/** The tunnel cuts through the stands at the west end, behind the start. */
export const TUNNEL = { index: OVAL_SAMPLES / 2, half: 2 } as const;

export interface OvalPoint { readonly x: number; readonly z: number; /** Outward unit normal. */ readonly nx: number; readonly nz: number }

const curve = (t: number): [number, number] => {
  const c = Math.cos(t), s = Math.sin(t), e = 2 / OVAL.p;
  return [OVAL.x + OVAL.a * Math.sign(c) * Math.abs(c) ** e, OVAL.z + OVAL.b * Math.sign(s) * Math.abs(s) ** e];
};

/** The oval's edge (the face of the stadium wall), sampled at even spacing along it. */
export function ovalPoints(n = OVAL_SAMPLES): OvalPoint[] {
  // Even angles bunch up near the ends of the axes, so walk a dense curve and pick by length.
  const dense: [number, number][] = [], m = 4096, len: number[] = [0];
  for (let i = 0; i <= m; i++) { dense.push(curve((i / m) * Math.PI * 2)); if (i) len.push(len[i - 1]! + Math.hypot(dense[i]![0] - dense[i - 1]![0], dense[i]![1] - dense[i - 1]![1])); }
  const total = len[m]!, out: OvalPoint[] = [];
  let j = 0;
  for (let i = 0; i < n; i++) {
    const want = (i / n) * total; while (len[j + 1]! < want) j++;
    const f = (want - len[j]!) / (len[j + 1]! - len[j]!), a = dense[j]!, b = dense[j + 1]!, x = a[0] + (b[0] - a[0]) * f, z = a[1] + (b[1] - a[1]) * f;
    const tx = b[0] - a[0], tz = b[1] - a[1], l = Math.hypot(tx, tz) || 1;
    out.push({ x, z, nx: tz / l, nz: -tx / l });
  }
  return out;
}

/** Below 1 inside the oval, 1 on the wall, above outside. */
export const ovalValue = (x: number, z: number): number => Math.abs((x - OVAL.x) / OVAL.a) ** OVAL.p + Math.abs((z - OVAL.z) / OVAL.b) ** OVAL.p;

/** Distance outside the course barriers, from the whole-lap search when no terrain is given. */
export function outsideBarrier(track: Track, x: number, z: number, terrain?: Terrain): number {
  const p = terrain ? terrain.nearRoad(x, z) : track.project(x, z);
  if (!p) return 999;
  return Math.abs(p.d) - track.sample(p.d < 0 ? track.wallL : track.wallR, p.s);
}

export interface Prop { readonly x: number; readonly z: number; readonly r: number; readonly yaw: number; readonly kind: 'mound' | 'tyres' | 'loader' | 'crew' | 'flame' | 'pile' }

/** Clay mounds, tyre stacks, the loader and crew on the strip between the barriers and the stands. */
export function arenaProps(track: Track, terrain: Terrain): Prop[] {
  const rnd = mulberry32(1165), out: Prop[] = [], pts = ovalPoints();
  const free = (x: number, z: number, r: number) => outsideBarrier(track, x, z, terrain) - r > 1.2 && ovalValue(x, z) < 0.93 && out.every((p) => Math.hypot(p.x - x, p.z - z) > p.r + r + 0.6);
  // Fire cannons either side of the start ramp.
  const ramp = track.features.find((f) => f.kind === 'ramp')!, rs = ramp.s + ramp.up * 0.7;
  for (const side of [-1, 1]) for (const ds of [0, ramp.up * 0.6]) {
    const s = rs + ds, p = track.pointAt(s, side * (track.sample(side < 0 ? track.wallL : track.wallR, s) + 1.6));
    out.push({ x: p.x, z: p.z, r: 0.8, yaw: 0, kind: 'flame' });
  }
  // The loader waits by the tunnel, crew nearby.
  const tp = pts[TUNNEL.index]!;
  for (const [g, kind, r] of [[-10, 'loader', 4.5], [-6, 'crew', 0.5], [-7, 'crew', 0.5], [-16, 'crew', 0.5]] as const) {
    for (let k = 0; k < 20; k++) {
      const x = tp.x + tp.nx * g + (rnd() - 0.5) * 18, z = tp.z + tp.nz * g + (rnd() - 0.5) * 26;
      if (free(x, z, r)) { out.push({ x, z, r, yaw: rnd() * Math.PI * 2, kind }); break; }
    }
  }
  // Mounds and tyre stacks scattered round the edge.
  for (let i = 0; i < pts.length; i += 2) {
    const p = pts[i]!; if (Math.abs(i - TUNNEL.index) < TUNNEL.half + 6) continue;
    const roll = rnd(), g = 4 + rnd() * 16, x = p.x - p.nx * g, z = p.z - p.nz * g;
    if (roll < 0.22) { const r = 3 + rnd() * 5; if (free(x, z, r)) out.push({ x, z, r, yaw: rnd() * 6.28, kind: 'mound' }); }
    else if (roll < 0.5) { const r = 0.7; if (free(x, z, r)) out.push({ x, z, r, yaw: 0, kind: 'tyres' }); }
    else if (roll < 0.6) { const r = 3.2; if (free(x, z, r)) out.push({ x, z, r, yaw: Math.atan2(p.nx, p.nz) + (rnd() - 0.5) * 0.5, kind: 'pile' }); }
  }
  // Tyres lined up along the barriers, where crews would keep spares.
  for (let s = 6; s < track.length; s += 23) for (const side of [-1, 1]) {
    const w = track.sample(side < 0 ? track.wallL : track.wallR, s), p = track.pointAt(s, side * (w + 2.2));
    if (rnd() < 0.5 && free(p.x, p.z, 0.7)) out.push({ x: p.x, z: p.z, r: 0.7, yaw: 0, kind: 'tyres' });
  }
  return out;
}
