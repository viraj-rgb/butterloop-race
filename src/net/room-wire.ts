import { CARS, type CarId } from '../core/cars.ts';
import { fitConditions, type TimeId, type WeatherId } from '../core/conditions.ts';
import { fitMode, type MapId, MODES, type ModeId } from '../core/modes.ts';

/** What the game and a live room say to each other. Used on both sides, so it holds no DOM and no server types. */

export const ROOM_VERSION = 2;
export const ROOM_PLAYERS = 6;
/** No I, O, 0 or 1: people read these aloud. */
export const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
export const CODE_LENGTH = 5;
export const ROOM_CODE = new RegExp(`^[${CODE_LETTERS}]{${CODE_LENGTH}}$`);
export const SEAT_TOKEN = /^[0-9a-f]{32}$/;
/** The code as typed: small letters and stray signs are forgiven. */
export const tidyCode = (typed: string): string => typed.toUpperCase().replace(/[^A-Z]/g, '').slice(0, CODE_LENGTH);

/** Modes with other people on the road. */
export const ROOM_MODES: readonly ModeId[] = ['race', 'driftrace', 'monster', 'rally', 'grandprix'];
/** Formula cars outrun everything in a street race, so online they keep to their own event. Hyper cars may come: everybody has one pace, see leadCar in src/sim/rivals.ts. */
export const roomCars = (mode: ModeId): readonly CarId[] => (mode === 'race' ? MODES.race.cars.filter((c) => CARS[c].class !== 'Formula') : MODES[mode].cars);

export interface RoomSettings {
  readonly mode: ModeId; readonly map: MapId; readonly time: TimeId; readonly weather: WeatherId; readonly laps: number;
  /** Everybody drives the host's model. */
  readonly sameCar: boolean;
  readonly dragonFire: boolean;
}
export interface Finish { readonly time: number; readonly best: number | null; readonly score: number }
export type RoomPhase = 'lobby' | 'loading' | 'racing';

export interface RoomPlayer {
  readonly id: number; readonly name: string; readonly car: CarId; readonly colour: number;
  readonly host: boolean; readonly ready: boolean; readonly online: boolean;
  /** Grid slot in the current or last race, -1 for somebody who was not in it. */
  readonly slot: number;
  readonly loaded: boolean;
  /** Left the race or never made it to the grid. */
  readonly out: boolean;
  readonly finish: Finish | null;
}
export interface RoomView {
  readonly code: string; readonly phase: RoomPhase; readonly settings: RoomSettings; readonly players: readonly RoomPlayer[];
  /** Counts the races of this room. */
  readonly race: number; readonly seed: number;
  /** Server time of the green light in milliseconds, once it is known. */
  readonly startAt: number | null;
}

export interface FireCueWire { readonly lastLapStartClock: number; readonly seed: number; readonly lapTime: number }

export type ToRoom =
  | { t: 'hello'; v: number; token: string; name: string; car: CarId; colour: number }
  | { t: 'set'; settings: RoomSettings }
  | { t: 'car'; car: CarId; colour: number }
  | { t: 'ready'; on: boolean }
  | { t: 'go' } | { t: 'loaded'; race: number } | { t: 'quit' } | { t: 'leave' }
  | { t: 'finish'; race: number; finish: Finish }
  | { t: 'fire'; race: number; cue: FireCueWire }
  | { t: 'ping'; c: number };

export type RoomFault = 'not_found' | 'full' | 'version' | 'bad_name' | 'elsewhere' | 'bad_request';
export type FromRoom =
  | { t: 'room'; you: number; now: number; room: RoomView }
  | { t: 'fire'; race: number; cue: FireCueWire }
  | { t: 'pong'; c: number; s: number }
  | { t: 'no'; error: RoomFault };

/** The nearest settings the rules allow. Never trust the other side. */
export function fitSettings(raw: unknown): RoomSettings {
  const o = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const mode = ROOM_MODES.includes(o.mode as ModeId) ? o.mode as ModeId : 'race', m = MODES[mode];
  const { map } = fitMode(mode, o.map as MapId, m.cars[0]!);
  return { mode, map, ...fitConditions(map, o.time, o.weather), laps: m.laps.includes(o.laps as number) ? o.laps as number : m.defaultLaps, sameCar: o.sameCar === true, dragonFire: o.dragonFire !== false };
}
export function fitRoomCar(mode: ModeId, car: unknown): CarId { const all = roomCars(mode); return all.includes(car as CarId) ? car as CarId : all[0]!; }
export const fitColour = (car: CarId, colour: unknown): number => (Number.isInteger(colour) && (colour as number) >= 0 && (colour as number) < CARS[car].colours.length ? colour as number : 0);
