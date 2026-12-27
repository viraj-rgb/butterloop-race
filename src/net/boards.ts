import { CARS, type CarId } from '../core/cars.ts';
import { TIME_IDS, type TimeId, WEATHER_IDS, type WeatherId } from '../core/conditions.ts';
import { decodeGhost, textToBytes } from '../core/ghost-codec.ts';
import type { Ghost } from '../core/ghost-format.ts';
import { type Ask, ask, type Reply } from './config.ts';
import { cleanName } from './names.ts';
import { type Board, BOARD_ROWS, LAP_ID, type LapBoardQuery, type LapRow, type Posted } from './wire.ts';

/** The leaderboard calls. Every answer is checked before anything else sees it. */

type Raw = Record<string, unknown>;
const dict = (v: unknown): Raw | null => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Raw) : null);
const num = (v: unknown, lo: number, hi: number): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : null);
const nameOf = (v: unknown): string => cleanName(v).name ?? 'Driver';
const MAX_MICROS = 24 * 3600 * 1e6, MAX_RANK = 1e9;

function lapRow(v: unknown): LapRow | null {
  const o = dict(v); if (!o || typeof o.id !== 'string' || !LAP_ID.test(o.id)) return null;
  const rank = num(o.rank, 1, MAX_RANK), micros = num(o.micros, 1, MAX_MICROS), colour = num(o.colour, 0, 7), at = num(o.at, 0, 1e11);
  if (rank === null || micros === null || colour === null || at === null || !TIME_IDS.includes(o.time as TimeId) || !WEATHER_IDS.includes(o.weather as WeatherId)) return null;
  return { id: o.id, rank, name: nameOf(o.name), micros, colour, at, time: o.time as TimeId, weather: o.weather as WeatherId };
}
const board = <Row>(row: (v: unknown) => Row | null) => (v: unknown): Board<Row> | null => {
  const o = dict(v), total = num(o?.total, 0, MAX_RANK); if (!o || !Array.isArray(o.rows) || total === null) return null;
  return { rows: o.rows.slice(0, BOARD_ROWS).map(row).filter((r): r is NonNullable<typeof r> => r !== null), me: o.me == null ? null : row(o.me), total };
};
function posted(v: unknown): Posted | null {
  const o = dict(v); if (!o) return null; const rank = num(o.rank, 1, MAX_RANK), total = num(o.total, 1, MAX_RANK), micros = num(o.micros, 1, MAX_MICROS);
  return rank === null || total === null || micros === null || typeof o.id !== 'string' ? null : { id: LAP_ID.test(o.id) ? o.id : '', rank, total, micros, kept: o.kept === true };
}

/** A ghost somebody shared, already decoded. */
export interface FoundGhost { readonly id: string; readonly name: string; readonly ghost: Ghost; readonly bytes: Uint8Array; /** Null for ghosts that came inside the link. */ readonly rank: number | null; readonly total: number | null }
function found(v: unknown): FoundGhost | null {
  const o = dict(v); if (!o || typeof o.ghost !== 'string' || typeof o.id !== 'string') return null;
  const bytes = textToBytes(o.ghost), ghost = bytes && decodeGhost(bytes);
  return bytes && ghost ? { id: o.id, name: nameOf(o.name), ghost, bytes, rank: num(o.rank, 1, MAX_RANK), total: num(o.total, 1, MAX_RANK) } : null;
}

const query = (o: Readonly<Record<string, string>>): string => new URLSearchParams(o).toString();
export const fetchLaps = (q: LapBoardQuery, secret: string | null, options: Ask = {}): Promise<Reply<Board<LapRow>>> => ask(`/boards/laps?${query({ place: q.place, car: q.car, surface: q.surface })}`, board(lapRow), { ...options, secret });
export const fetchGhost = (id: string, options: Ask = {}): Promise<Reply<FoundGhost>> => (LAP_ID.test(id) ? ask(`/laps/${id}`, found, options) : Promise.resolve({ ok: false, error: 'not_found' }));
export const sendLap = (name: string, ghost: string, secret: string): Promise<Reply<Posted>> => ask('/laps', posted, { method: 'POST', body: { name, ghost }, secret, timeout: 15_000 });
export const sendName = (name: string, secret: string): Promise<Reply<{ name: string }>> => ask('/me', (v) => { const n = cleanName(dict(v)?.name).name; return n ? { name: n } : null; }, { method: 'POST', body: { name }, secret });
export const deleteMe = (secret: string): Promise<Reply<true>> => ask('/me', () => true as const, { method: 'DELETE', secret });

export const carColour = (car: CarId, colour: number): string => CARS[car].colours[colour]?.body ?? CARS[car].colours[0]!.body;
