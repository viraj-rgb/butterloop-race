import type { CarId } from './cars.ts';
import { type SurfaceClass, surfaceClass, TIME_IDS, type TimeId, WEATHER_IDS, type WeatherId } from './conditions.ts';
import type { MapId } from './modes.ts';

/** What a ghost is. Shared by the game and the server, so nothing here may need a browser or three.js. */

/** Samples per second. */
export const GHOST_HZ = 15;
/** Longer laps are not kept. */
export const MAX_LAP_SECONDS = 300;
export const MAX_SAMPLES = MAX_LAP_SECONDS * GHOST_HZ + 1;
export const MAX_GHOST_BYTES = 32 * 1024;

/** Numbers on the wire. Only ever add to the end of these lists. */
export const GHOST_PLACES: readonly MapId[] = ['dragon', 'docks', 'ring', 'mesa', 'arena'];
export const GHOST_CARS: readonly CarId[] = ['sports', 'drift', 'vintage', 'rally', 'monster', 'formula', 'gt3', 'coupe', 'hatch', 'buggy', 'van', 'fv10', 'fv8', 'fground', 'f67', 'hyper', 'trackcar', 'proto', 'electric', 'wedge', 'longtail', 'tuner', 'muscle'];

/** FLAG_CUT: the car was put back on the road between the sample before and this one. */
export const FLAG_BOOST = 1, FLAG_AIR = 2, FLAG_HANDBRAKE = 4, FLAG_CUT = 8;
const FLAG_MASK = 15;
export const validFlags = (v: number): number => v & FLAG_MASK;

export interface GhostMeta {
  readonly place: MapId; readonly car: CarId; readonly time: TimeId; readonly weather: WeatherId;
  /** Index into CARS[car].colours. */
  readonly colour: number;
  /** How often the car was put back on the road during the lap. */
  readonly cuts: number;
  /** courseHash() of the road it was driven on. */
  readonly course: number;
}

/** One value per sample. Sample k was taken k / GHOST_HZ seconds into the lap, the last one exactly on the line. */
export interface GhostTrace {
  readonly count: number;
  readonly x: Float32Array; readonly y: Float32Array; readonly z: Float32Array;
  /** Radians, never wrapped. */
  readonly yaw: Float32Array; readonly pitch: Float32Array; readonly roll: Float32Array;
  /** Along the nose, m/s. */
  readonly speed: Float32Array;
  /** Front wheel angle, radians. */
  readonly steer: Float32Array;
  /** 0..1 */
  readonly brake: Float32Array;
  readonly flags: Uint8Array;
}

export interface Ghost {
  readonly meta: GhostMeta;
  /** Lap time in microseconds, which is what the file holds. */
  readonly micros: number;
  readonly trace: GhostTrace;
}
export const lapSeconds = (g: Pick<Ghost, 'micros'>): number => g.micros / 1e6;
export const ghostSurface = (m: Pick<GhostMeta, 'weather'>): SurfaceClass => surfaceClass(m.weather);

/** How many samples a lap of this length has: one per tick, and one on the line. */
export const samplesFor = (micros: number): number => Math.ceil((micros * GHOST_HZ) / 1e6) + 1;
/** Seconds into the lap of sample k. */
export const sampleTime = (k: number, count: number, micros: number): number => (k >= count - 1 ? micros / 1e6 : k / GHOST_HZ);

export function newTrace(count: number): GhostTrace {
  const f = (): Float32Array => new Float32Array(count);
  return { count, x: f(), y: f(), z: f(), yaw: f(), pitch: f(), roll: f(), speed: f(), steer: f(), brake: f(), flags: new Uint8Array(count) };
}

export const timeIndex = (t: TimeId): number => TIME_IDS.indexOf(t);
export const weatherIndex = (w: WeatherId): number => WEATHER_IDS.indexOf(w);

/** A 32-bit fingerprint of a road, to the centimetre. A ghost from before the road was changed must not be raced. */
export function courseHash(track: { readonly px: Float32Array; readonly py: Float32Array; readonly pz: Float32Array; readonly wallL: Float32Array; readonly wallR: Float32Array }): number {
  let h = 0x811c9dc5;
  for (const a of [track.px, track.py, track.pz, track.wallL, track.wallR]) {
    for (let i = 0; i < a.length; i++) { h ^= Math.round(a[i]! * 100) | 0; h = Math.imul(h, 0x01000193); h ^= h >>> 15; }
  }
  return h >>> 0;
}
