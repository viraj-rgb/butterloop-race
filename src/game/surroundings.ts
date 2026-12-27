import type { Terrain } from '../core/terrain.ts';
import type { Track, ZoneName } from '../core/track.ts';

/** What the sound mix reacts to around the car, each 0..1. */
export interface Surroundings { readonly tunnel: number; readonly village: number; readonly water: number; readonly crowd: number; readonly echo: number }

const QUIET: Surroundings = { tunnel: 0, village: 0, water: 0, crowd: 0, echo: 0 };
/** Metres over which the sound of a zone fades in and out. */
const FADE = 40;

const ZONES: Partial<Record<ZoneName, Partial<Surroundings>>> = {
  lakeside: { water: 1 }, bridge: { water: 0.7, echo: 0.25 }, village: { village: 1, crowd: 0.3, echo: 0.3 }, cliff: { echo: 0.35 },
  quay: { water: 1 }, stacks: { echo: 1 }, flyover: { echo: 0.35 }, yard: { echo: 0.6 }, market: { village: 1, crowd: 0.5, echo: 0.4 },
  grandstand: { crowd: 1, echo: 0.4 }, stadium: { crowd: 0.9, echo: 0.3 }, esses: { crowd: 0.35 }, park: { crowd: 0.12 }, backstraight: { crowd: 0.2 },
  canyon: { echo: 1 }, arch: { echo: 0.5 }, flats: { crowd: 0.12 },
  bowl: { crowd: 1, echo: 0.5 },
};

/** Surroundings at lap distance `s`, blended across zone borders. */
export function surroundings(track: Track, s: number, tunnel: Terrain['tunnel']): Surroundings {
  const at = (x: number): Partial<Surroundings> => ZONES[track.zone[track.index(x)]!] ?? QUIET;
  const parts = [at(s - FADE / 2), at(s - FADE / 6), at(s + FADE / 6), at(s + FADE / 2)];
  const mix = (k: 'village' | 'water' | 'crowd' | 'echo'): number => parts.reduce((sum, p) => sum + (p[k] ?? 0), 0) / parts.length;
  const ramp = (a: number, b: number): number => Math.min(1, Math.max(0, (s - a) / 12)) * Math.min(1, Math.max(0, (b - s) / 12));
  // The grandstands of Dragon Pass stand by the start line only.
  const start = track.def.id === 'dragon' ? Math.max(0, 1 - Math.min(Math.abs(s - 190), Math.abs(s - track.length)) / 190) * 0.8 : 0;
  return { tunnel: ramp(tunnel.from - 4, tunnel.to + 4), village: mix('village'), water: mix('water'), crowd: Math.max(mix('crowd'), start), echo: mix('echo') };
}
