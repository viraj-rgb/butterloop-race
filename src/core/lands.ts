import type { MapId } from './modes.ts';
import { clamp01, fbm, lerp, ridged, smoothstep } from './math.ts';
import type { Terrain } from './terrain.ts';
import type { ZoneName } from './track-def.ts';

/** Shape of the land in each place, before the road is cut into it. */

export interface Bounds { readonly x0: number; readonly z0: number; readonly x1: number; readonly z1: number }
export interface Near { readonly s: number; readonly d: number }
export interface Land {
  /** Rectangle covered by the detailed tiles; sides are whole multiples of 80 m. */
  readonly bounds: Bounds;
  /** Radius of the coarse mesh beyond it, 0 for none. */
  readonly far: number;
  readonly natural: (t: Terrain, x: number, z: number, near: Near | null) => number;
  /** Metres over which the road's edge meets the land on that side. */
  readonly span: (zone: ZoneName, d: number) => number;
}

export const VOLCANO = { x: -2300, z: -5600, height: 1720, radius: 5200 } as const;

const beyondBounds = (b: Bounds, x: number, z: number): number => Math.hypot(Math.max(b.x0 - x, x - b.x1, 0), Math.max(b.z0 - z, z - b.z1, 0));

// Dragon Pass ----------------------------------------------------------------

const DRAGON_BOUNDS: Bounds = { x0: -240, z0: -800, x1: 1200, z1: 960 };
const dragon: Land = {
  bounds: DRAGON_BOUNDS, far: 13500,
  span: (zone, d) => (zone === 'cliff' ? (d > 0 ? 6 : 12) : zone === 'village' ? 13 : zone === 'lakeside' && d < 0 ? 7 : 20),
  natural: (t, x, z, near) => {
    const away = near ? smoothstep(12, 95, Math.abs(near.d)) : 1, beyond = beyondBounds(DRAGON_BOUNDS, x, z);
    let h = t.roadBase(x, z);
    // Bumps finer than the far mesh would turn into corrugations on it.
    const coarse = beyond > 0 ? smoothstep(0, 420, beyond) : 0, rolling = fbm(x / 210 + 3, z / 210 - 7, 4);
    h += ((coarse > 0 ? lerp(rolling, fbm(x / 210 + 3, z / 210 - 7, 2), coarse) : rolling) - 0.44) * 74 * away;
    if (coarse < 1) h += (fbm(x / 34, z / 34, 3) - 0.5) * 5.5 * (0.25 + 0.75 * away) * (1 - coarse);
    // Hills ring the circuit, then real mountains further out.
    const ring = smoothstep(150, 520, Math.hypot((x - 380) * 0.82, z - 80) - 420);
    h += ring * (40 + 110 * ridged(x / 620, z / 620, 4));
    if (beyond > 0) {
      const far = smoothstep(0, 2600, beyond);
      const open = smoothstep(0.55, 1.15, Math.abs(Math.atan2(x - 200, -(z - 100)) + 0.5)); // keep the view to the volcano low
      h = lerp(h, 60, smoothstep(0, 900, beyond));
      h += far * (260 + 620 * ridged(x / 2100 + 5, z / 2100, 5)) * (0.22 + 0.78 * open);
      h += (fbm(x / 420, z / 420, 4) - 0.4) * 130 * smoothstep(0, 700, beyond);
    }
    h += volcano(x, z);

    if (near) {
      const s = near.s, side = near.d, fade = 1 - smoothstep(46, 88, Math.abs(side));
      // Ridge the tunnel passes through.
      const mid = (t.tunnel.from + t.tunnel.to) / 2, ds = Math.abs(s - mid), half = (t.tunnel.to - t.tunnel.from) / 2;
      h += fade * 42 * (1 - smoothstep(half - 42, half + 16, ds)) * (0.82 + 0.18 * fbm(x / 26, z / 26, 2));
      // Rock wall on the inside of the cliff road, open drop on the outside.
      const c0 = t.track.length * 0.482, c1 = t.tunnel.from - 40;
      const cliff = smoothstep(c0 - 30, c0 + 60, s) * (1 - smoothstep(c1 - 10, c1 + 60, s));
      if (side > 0) h += fade * cliff * 27 * smoothstep(4, 20, side); else h -= fade * cliff * 26 * smoothstep(8, 44, -side);
    }
    // No accidental ponds: dry land stays above the lake.
    if (h < 6) h = 1.6 + 4.4 * Math.exp((h - 6) / 4.4);
    // Gorge.
    const g = t.gorgeCoords(x, z);
    if (g.along > -150 && g.along < 620) {
      const w = Math.abs(g.across + (fbm(g.along * 0.02, 1.5, 2) - 0.5) * 34 * smoothstep(10, 70, Math.abs(g.along)));
      const head = smoothstep(-118, -100, g.along), wall = 1 - smoothstep(12, 46 + fbm(x / 18, z / 18, 2) * 16, w);
      const tail = 1 - smoothstep(420, 620, g.along);
      h = lerp(h, t.gorgeFloor(g.along) - 1.2 + w * 0.05, wall * head * tail);
    }
    // The river leaves the hill through a notch and drops sheer into the head of the gorge.
    if (g.along > -168 && g.along < -98) {
      const notch = 1 - smoothstep(7, 17, Math.abs(g.across + (fbm(g.along * 0.05, h * 0.03, 2) - 0.5) * 5)), floor = t.gorgeFloor(g.along) - 1.2, lip = t.gorgeFloor(-104) + 21;
      if (notch > 0) h = lerp(h, lerp(Math.min(h, lip), floor, smoothstep(-123.5, -120.5, g.along)), notch * smoothstep(-168, -140, g.along));
    }
    // Lake basin and a gentle beach.
    const lake = t.lakeDepth(x, z);
    // Across the water the mountains come down in long wooded slopes: the far mesh is too coarse for a sheer drop.
    const slope = 70 + 520 * smoothstep(0, 700, beyond);
    if (lake > -slope) {
      const shore = smoothstep(-slope, 0, lake);
      h = lerp(h, Math.min(h, 1.5 + (fbm(x / 9, z / 9, 2) - 0.5) * 0.8), shore);
      if (lake > -9) h = lerp(h, -7, smoothstep(-9, 34, lake));
    }
    // Paddock and grandstand stand on levelled ground.
    if (near && near.d > 0) {
      const { track } = t, s = near.s > track.length / 2 ? near.s - track.length : near.s, deep = near.d - track.sample(track.wallR, near.s);
      const pad = smoothstep(-118, -94, s) * (1 - smoothstep(170, 196, s)) * (1 - smoothstep(35, 62, deep));
      if (pad > 0) h = lerp(h, track.surfaceHeight(near.s, 0) - 0.12, pad);
    }
    return h;
  },
};
function volcano(x: number, z: number): number {
  const dx = x - VOLCANO.x, dz = z - VOLCANO.z, r = Math.hypot(dx, dz) / VOLCANO.radius;
  if (r >= 1) return 0;
  const a = Math.atan2(dz, dx);
  const gully = (fbm(Math.cos(a) * 7 + 20, Math.sin(a) * 7 + r * 1.5, 4) - 0.5) * smoothstep(0.02, 0.2, r) * (1 - r);
  // Ravines run straight down the upper slopes, sharp at the bottom; the rim is broken and lower on one side.
  const ravine = r < 0.62 ? (1 - Math.abs(fbm(a * 9 + 60, r * 3 + 4, 3) - 0.5) * 4.4) * smoothstep(0.03, 0.14, r) * (1 - smoothstep(0.36, 0.62, r)) : 0;
  const cone = Math.pow(1 - r, 3.1) * (1 + gully * 0.34 - Math.max(0, ravine) * 0.085);
  const crater = 1 - (0.07 + 0.03 * Math.cos(a - 0.9)) * (1 - smoothstep(0.012, 0.034, r)) + (r < 0.07 ? 0.022 * (fbm(a * 3 + 9, 2, 2) - 0.5) : 0);
  return VOLCANO.height * Math.min(cone, 0.9) * crater / 0.9;
}

// Neon Docks -----------------------------------------------------------------

/** Quay edge: water lies west of it, and north of the second line. */
export const QUAY = { x: -30, z: -300, deck: 2.95, bed: -6 } as const;
const docks: Land = {
  bounds: { x0: -240, z0: -480, x1: 880, z1: 560 }, far: 0,
  span: (zone) => (zone === 'flyover' ? 1.6 : 6),
  natural: (_t, x, z) => (x < QUAY.x || z < QUAY.z ? QUAY.bed : QUAY.deck),
};

// Suzaku Ring ----------------------------------------------------------------

const RING_BOUNDS: Bounds = { x0: -240, z0: -800, x1: 1200, z1: 880 };
/** 1 on the levelled ground of the circuit's paddock, pits, main stand and car park, easing to 0 round it. */
function levelled(x: number, z: number): number {
  const box = (x0: number, x1: number, z0: number, z1: number, ease: number): number => smoothstep(x0 - ease, x0, x) * (1 - smoothstep(x1, x1 + ease, x)) * smoothstep(z0 - ease, z0, z) * (1 - smoothstep(z1, z1 + ease, z));
  return Math.max(box(-4, 98, 138, 432, 34), box(-222, 4, 30, 540, 40));
}
const ring: Land = {
  bounds: RING_BOUNDS, far: 9000,
  span: (zone) => (zone === 'grandstand' ? 26 : 34),
  natural: (t, x, z, near) => {
    const away = near ? smoothstep(24, 95, Math.abs(near.d)) : 1, beyond = beyondBounds(RING_BOUNDS, x, z);
    let h = t.roadBase(x, z);
    h += (fbm(x / 240 + 11, z / 240 + 2, 3) - 0.46) * 22 * away + (fbm(x / 46, z / 46, 2) - 0.5) * 1.6 * away;
    // Spectator banks hug the outside of the course, then wooded hills.
    if (near) h += 3.4 * smoothstep(26, 44, Math.abs(near.d)) * (1 - smoothstep(58, 88, Math.abs(near.d)));
    const hills = smoothstep(560, 980, Math.hypot((x - 480) * 0.9, z - 40));
    h += hills * (22 + 60 * ridged(x / 760 + 2, z / 760, 4));
    if (beyond > 0) h += smoothstep(0, 2600, beyond) * (90 + 420 * ridged(x / 1900 + 1, z / 1900 + 8, 5)) + (fbm(x / 420, z / 420, 4) - 0.45) * 70 * smoothstep(0, 700, beyond);
    const level = levelled(x, z); if (level > 0) h = lerp(h, Math.min(h, t.roadBase(x, z)), level);
    return Math.max(2, h);
  },
};

// Red Mesa -------------------------------------------------------------------

/** Table mountains: centre, radius at the foot of the cliffs, height, how ragged the outline is, and how long and turned. */
export interface Butte { readonly x: number; readonly z: number; readonly r: number; readonly h: number; readonly rough: number; /** Turns outline and rubble, so no two show the same side. */ readonly seedAngle: number }
export const BUTTES: readonly Butte[] = [
  { x: 330, z: 130, r: 92, h: 88, rough: 0.34 }, { x: 260, z: 330, r: 46, h: 62, rough: 0.3 }, { x: 960, z: 60, r: 78, h: 104, rough: 0.35 }, { x: 930, z: 560, r: 96, h: 92, rough: 0.3 },
  { x: -210, z: -120, r: 70, h: 96, rough: 0.35 }, { x: -230, z: 420, r: 54, h: 78, rough: 0.3 }, { x: 470, z: 660, r: 88, h: 84, rough: 0.32 }, { x: 330, z: -500, r: 120, h: 118, rough: 0.36 }, { x: 960, z: -480, r: 84, h: 96, rough: 0.3 },
  { x: -900, z: -900, r: 260, h: 250, rough: 0.35 }, { x: -1500, z: 300, r: 330, h: 300, rough: 0.34 }, { x: -700, z: 1500, r: 210, h: 230, rough: 0.36 }, { x: 900, z: -1900, r: 340, h: 330, rough: 0.35 }, { x: 2100, z: -700, r: 280, h: 260, rough: 0.33 },
  { x: 2300, z: 900, r: 360, h: 320, rough: 0.35 }, { x: 900, z: 2100, r: 300, h: 270, rough: 0.34 }, { x: -200, z: -2300, r: 190, h: 280, rough: 0.35 }, { x: -2600, z: -1200, r: 420, h: 400, rough: 0.34 }, { x: 3600, z: 100, r: 520, h: 430, rough: 0.36 }, { x: 400, z: 3900, r: 560, h: 420, rough: 0.35 }, { x: -2900, z: 2100, r: 500, h: 380, rough: 0.35 },
].map((b, i) => ({ ...b, seedAngle: i * 1.7 }));
/** Radius of a mountain's foot by direction, as a share of its own: bays, capes, some longer than wide. */
export function butteOutline(b: Butte, a: number): number {
  const t = a + b.seedAngle, long = 1 + 0.2 * Math.cos(2 * t);
  return long * (1 + b.rough * ((fbm(Math.cos(a) * 1.7 + b.x, Math.sin(a) * 1.7 + b.z, 3) - 0.5) * 2 + (fbm(Math.cos(a) * 4.6 + b.z, Math.sin(a) * 4.6 + b.x, 2) - 0.5) * 0.7));
}
/** Share of the height that the skirt of rubble reaches, `t` from 0 at its hem to 1 at the foot of the cliff. */
export const butteSkirt = (t: number): number => 0.38 * (0.35 * t + 0.65 * t * t);
/** Only the skirt is land: the cliffs above it are carved in render/places/mesa-rock.ts. */
function butte(b: Butte, x: number, z: number): number {
  const dx = x - b.x, dz = z - b.z, r = Math.hypot(dx, dz), out = b.r * 1.06, hem = b.h * 0.82;
  if (r > b.r * 1.9 + hem) return 0;
  const a = Math.atan2(dz, dx), d = r - out * butteOutline(b, a);
  if (d >= hem) return 0;
  // Rubble slides down in fans, with gullies between them.
  const t = 1 - clamp01(d / hem), fan = fbm(Math.cos(a) * 7 + b.z, Math.sin(a) * 7 + b.x, 2);
  return b.h * butteSkirt(clamp01(t * (0.84 + 0.32 * fan)));
}
/** Height a stepped cliff adds, from 0 well outside to 1 on top. `t` runs 0..1 across the slope. */
const terraces = (t: number): number => 0.30 * smoothstep(0, 0.42, t) ** 1.4 + 0.42 * smoothstep(0.42, 0.52, t) + 0.05 * smoothstep(0.52, 0.72, t) + 0.23 * smoothstep(0.72, 0.8, t);
const MESA_BOUNDS: Bounds = { x0: -320, z0: -640, x1: 1120, z1: 800 };
const mesa: Land = {
  bounds: MESA_BOUNDS, far: 9500,
  span: (zone, d) => (zone === 'canyon' ? 2.4 : zone === 'arch' ? 9 : zone === 'wash' ? 12 : 16 + 0 * d),
  natural: (t, x, z, near) => {
    const away = near ? smoothstep(16, 90, Math.abs(near.d)) : 1, beyond = beyondBounds(MESA_BOUNDS, x, z);
    let h = lerp(t.roadBase(x, z), 14, smoothstep(0, 1200, beyond));
    // Long dunes across the wind, small hummocks between.
    const warp = fbm(x / 130, z / 130, 2) * 2.6, crest = Math.sin((x * 0.72 + z * 0.69) / 27 + warp * 2.2);
    h += (0.5 + 0.5 * crest) ** 2 * 5.2 * away * smoothstep(0.38, 0.6, fbm(x / 260 + 4, z / 260, 2));
    h += (fbm(x / 190 + 1, z / 190, 3) - 0.46) * 24 * away + (fbm(x / 22, z / 22, 2) - 0.5) * 1.5 * (0.3 + 0.7 * away);
    let rise = 0;
    for (const b of BUTTES) rise = Math.max(rise, butte(b, x, z));
    if (near) {
      const zone = t.track.zone[t.track.index(near.s)]!, wall = t.track.sample(near.d < 0 ? t.track.wallL : t.track.wallR, near.s), out = Math.abs(near.d) - wall;
      // The road never climbs a table mountain.
      rise *= smoothstep(8, 46, out);
      const inside = t.zoneWeight(near.s, 'canyon', 46), fade = 1 - smoothstep(38, 84, out);
      if (inside > 0) rise = Math.max(rise, inside * fade * (24 + 14 * fbm(near.s / 60, near.d > 0 ? 3 : 9, 2)) * terraces(clamp01((out - 7 + (fbm(near.s / 9, near.d > 0 ? 1 : 5, 2) - 0.5) * 5) / 15)));
      // Behind the banks the ground lies higher than the course, so whoever stands there can see it. Divided by how far the land has taken over from the verge.
      const stand = Math.min(1, t.zoneWeight(near.s, 'flats', 14) + t.zoneWeight(near.s, 'dunes', 14));
      if (stand > 0) h += (stand * 1.15 / Math.max(0.3, smoothstep(0.6, 16, out))) * smoothstep(3.4, 6.5, out) * (1 - smoothstep(20, 80, out));
      if (zone === 'wash') h -= 1.6 * smoothstep(2, 14, out) * (1 - smoothstep(20, 46, out));
    }
    h += rise;
    if (beyond > 0) h += (fbm(x / 500, z / 500, 3) - 0.4) * 60 * smoothstep(0, 900, beyond) + smoothstep(3500, 7500, beyond) * (180 + 420 * ridged(x / 2600 + 3, z / 2600, 4));
    return Math.max(1, h);
  },
};

// Oni Dome -------------------------------------------------------------------

const arena: Land = { bounds: { x0: -80, z0: -240, x1: 400, z1: 240 }, far: 0, span: () => 3, natural: () => 0 };

// The strip ------------------------------------------------------------------

const STRIP_BOUNDS: Bounds = { x0: -240, z0: -1360, x1: 400, z1: 480 };
/** A flat airfield in a wide valley: level out to the fence, then farmland, then hills. */
const strip: Land = {
  bounds: STRIP_BOUNDS, far: 8000, span: () => 5,
  natural: (_t, x, z) => {
    const beyond = beyondBounds(STRIP_BOUNDS, x, z);
    let h = 3.9;
    if (beyond > 0) h += smoothstep(60, 700, beyond) * (fbm(x / 420 + 7, z / 420, 4) - 0.3) * 34 + smoothstep(1300, 4200, beyond) * (70 + 420 * ridged(x / 1900 + 6, z / 1900 + 3, 5));
    return Math.max(2, h);
  },
};

export const LANDS: Readonly<Record<MapId, Land>> = { dragon, docks, ring, mesa, arena, strip };
