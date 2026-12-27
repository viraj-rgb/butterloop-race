import { smoothstep } from '../../core/math.ts';
import type { Span } from './ring-layout.ts';

/**
 * Where everything on the airfield stands. The strip runs due north along x = 0 and lap distance
 * s is -z, so plain coordinates will do. Kept free of three.js so the tests can check it.
 */

/** Metres from the centre line to the barrier's face, and to where the first thing behind it may stand. */
export const WALL = 9.3, BEHIND = WALL + 0.75;
/** Height of the runway. */
export const DECK = 4;

/** A footprint on the ground, in world metres. */
export interface Plot { readonly name: string; readonly x0: number; readonly x1: number; readonly z0: number; readonly z1: number }
const plot = (name: string, x: number, z: number, w: number, d: number): Plot => ({ name, x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2 });

const span = (from: number, to: number, side: 1 | -1, rows: number, roof: boolean): Span => ({ from, to, side, off: 2.4, rows, roof, wall: WALL });
export const MAIN_STAND = span(-28, 124, -1, 18, true);
export const STANDS: readonly Span[] = [span(140, 232, -1, 11, false), span(36, 120, 1, 11, false)];
export const standDepth = (rows: number): number => 1.4 + rows * 0.85 + 2.2;

/** Hangars with their doors towards the strip, and which of them are open. */
export const HANGAR = { width: 32, depth: 38, height: 11.5 } as const;
export const HANGARS: readonly { readonly x: number; readonly z: number; readonly open: boolean }[] = [
  { x: 86, z: -40, open: true }, { x: 86, z: -82, open: true }, { x: 86, z: -124, open: false }, { x: 86, z: -166, open: true }, { x: 86, z: -208, open: true }, { x: 86, z: -250, open: false },
];
export const TOWER = { x: 21, z: 2 } as const;
export const PLANE = { x: 35, z: -274, yaw: 0.9 } as const;
export const WINDSOCK = { x: 17, z: -346 } as const;
export const BEACON = { x: 128, z: -392, height: 27 } as const;
export const WATER_TOWER = { x: 128, z: -96 } as const;

/** Team canopies along the apron and food stalls behind the open stand. */
export interface Pitch { readonly x: number; readonly z: number; readonly kind: 'team' | 'food'; readonly seed: number }
export const PITCHES: readonly Pitch[] = [
  ...Array.from({ length: 9 }, (_, i) => ({ x: 24, z: -134 - i * 14.5, kind: 'team' as const, seed: i })),
  ...Array.from({ length: 6 }, (_, i) => ({ x: -17, z: -243 - i * 7.5, kind: 'food' as const, seed: 20 + i })),
];

/** Floodlight masts. `aim` is how far in from the mast its light lands. */
export interface Mast { readonly x: number; readonly z: number; readonly height: number; readonly aim: number; readonly power: number }
export const MASTS: readonly Mast[] = [
  // Over the start and the crowd, tightly spaced; then further apart down the strip.
  ...[34, -14, -62, -110, -158, -206, -254].map((z) => ({ x: -33, z, height: 24, aim: 26.5, power: 40 })),
  ...[24, -29, -130, -176, -222].map((z) => ({ x: 13.6, z, height: 19, aim: 8.6, power: 27 })),
  ...[-302, -350, -398, -446].flatMap((z, i) => [{ x: i % 2 ? -13.6 : 13.6, z, height: 17, aim: 8.4, power: 25 }, { x: i % 2 ? 13.6 : -13.6, z: z - 24, height: 17, aim: 8.4, power: 25 }]),
  ...[-540, -620, -700, -790, -880].map((z, i) => ({ x: i % 2 ? -13.6 : 13.6, z, height: 14, aim: 8, power: 15 })),
];

/** Things across or beside the road, by distance from the beams. */
export const ARCH = -44, TREE = 8.2, FINISH = 402.336, BOARDS = 486, NET = 1004;
/** Bottom edge of whatever hangs over the lanes, metres above the road. */
export const CLEARANCE = 5.6;
export const MARKS: readonly { readonly s: number; readonly cell: number }[] = [{ s: 18.288, cell: 0 }, { s: 100.584, cell: 1 }, { s: 201.168, cell: 2 }, { s: 304.8, cell: 3 }, { s: 402.336, cell: 4 }];
export const CAR_PARK = { x0: -98, x1: -44, z0: -210, z1: 30 } as const;

/** Every footprint that must keep off the road and off the others. */
export function plots(): Plot[] {
  const stand = (s: Span, i: number): Plot => { const deep = standDepth(s.rows) + 0.6, near = s.wall + s.off - 0.8, far = s.wall + s.off + deep; return { name: `stand ${i}`, x0: s.side < 0 ? -far : near, x1: s.side < 0 ? -near : far, z0: -s.to, z1: -s.from }; };
  return [
    ...[MAIN_STAND, ...STANDS].map(stand), ...HANGARS.map((h, i) => plot(`hangar ${i}`, h.x, h.z, HANGAR.depth, HANGAR.width)),
    plot('tower', TOWER.x, TOWER.z, 13, 13), plot('plane', PLANE.x, PLANE.z, 17, 17), plot('windsock', WINDSOCK.x, WINDSOCK.z, 2, 2), plot('beacon', BEACON.x, BEACON.z, 7, 7), plot('water tower', WATER_TOWER.x, WATER_TOWER.z, 12, 12),
    ...PITCHES.map((p) => (p.kind === 'team' ? plot(`team ${p.seed}`, p.x + 3.4, p.z, 19, 13) : plot(`food ${p.seed}`, p.x, p.z, 6, 5.5))), ...MASTS.map((m, i) => plot(`mast ${i}`, m.x, m.z, 1.6, 1.6)),
    { name: 'car park', ...CAR_PARK },
  ];
}

const rect = (x: number, z: number, x0: number, x1: number, z0: number, z1: number, soft: number): number => 1 - smoothstep(-soft, soft, Math.max(x0 - x, x - x1, z0 - z, z - z1));
/** How much of the ground at a point is concrete, 0..1. */
export const stripApron = (x: number, z: number): number => Math.max(
  rect(x, z, 0, 108, -300, 40, 3), rect(x, z, -30, 0, -300, 70, 3), rect(x, z, 0, 52, -330, 96, 3), rect(x, z, 34, 54, -470, -300, 3), rect(x, z, -13.5, 13.5, -1020, 130, 2.4), rect(x, z, 108, 134, -110, -82, 2), rect(x, z, 100, 134, -402, -384, 2), rect(x, z, 50, 134, -400, -386, 2),
);
