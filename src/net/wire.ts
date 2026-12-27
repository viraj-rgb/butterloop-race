import type { CarId } from '../core/cars.ts';
import type { SurfaceClass, TimeId, WeatherId } from '../core/conditions.ts';
import type { MapId } from '../core/modes.ts';

/** What the game and its server say to each other. Both sides import this file. */

/** Every answer. `error` is a short code from ErrorCode; `detail` says which check failed. */
export type Answer<T> = { readonly ok: true; readonly data: T } | { readonly ok: false; readonly error: string; readonly detail?: string };

export type ErrorCode = 'bad_request' | 'bad_name' | 'bad_lap' | 'no_player' | 'not_found' | 'too_large' | 'too_many' | 'origin' | 'method' | 'server';

/** 128 random bits, written as 32 lower-case hex digits. Sent as "Authorization: Bearer ..."; only a hash of it is stored. */
export const SECRET = /^[0-9a-f]{32}$/;
/** The id of a lap in a share link. */
export const LAP_ID = /^[0-9A-Za-z]{10}$/;
export const BOARD_ROWS = 50;

export interface LapRow {
  readonly id: string; readonly rank: number; readonly name: string;
  /** Lap time in microseconds. */
  readonly micros: number;
  readonly colour: number; readonly time: TimeId; readonly weather: WeatherId;
  /** When it was driven, in seconds since 1970. */
  readonly at: number;
}
/** `me` is the asking player's own row, wherever it stands; null when there is none. */
export interface Board<Row> { readonly rows: readonly Row[]; readonly me: Row | null; readonly total: number }

export interface LapPost { readonly name: string; /** The ghost file as text; place, car, surface and time are read from it. */ readonly ghost: string }
/** `kept` is false when an earlier lap of the same player is faster; id, rank and micros are then the earlier lap's. */
export interface Posted { readonly id: string; readonly rank: number; readonly total: number; readonly micros: number; readonly kept: boolean }

export interface SharedLap { readonly id: string; readonly name: string; readonly rank: number; readonly total: number; readonly ghost: string }

export interface LapBoardQuery { readonly place: MapId; readonly car: CarId; readonly surface: SurfaceClass }
