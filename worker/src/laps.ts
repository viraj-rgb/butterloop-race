import { checkGhostBytes } from '../../src/core/ghost-check.ts';
import { textToBytes } from '../../src/core/ghost-codec.ts';
import { GHOST_PLACES, ghostSurface, MAX_GHOST_BYTES } from '../../src/core/ghost-format.ts';
import { type Board, BOARD_ROWS, LAP_ID, type LapRow, type Posted, type SharedLap } from '../../src/net/wire.ts';
import { carOf, COURSES, oneOf, surfaceOf } from './courses.ts';
import { ApiError, readBody } from './http.ts';
import { askingPlayer, requireName, requirePlayer, savePlayer } from './player.ts';
import type { Handler } from './router.ts';

const POST_LIMIT = Math.ceil((MAX_GHOST_BYTES * 4) / 3) + 512;
const ID_LETTERS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const newId = (): string => Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => ID_LETTERS[b % 62]!).join('');

/** Laps in front of `l` on the same board. */
const AHEAD = `(SELECT COUNT(*) FROM laps b WHERE b.place = l.place AND b.car = l.car AND b.surface = l.surface AND b.course = l.course
  AND (b.micros < l.micros OR (b.micros = l.micros AND (b.at < l.at OR (b.at = l.at AND b.id < l.id)))))`;
const ON_BOARD = '(SELECT COUNT(*) FROM laps b WHERE b.place = l.place AND b.car = l.car AND b.surface = l.surface AND b.course = l.course)';

export const postLap: Handler = async ({ request, env, now }) => {
  const player = await requirePlayer(request), body = await readBody(request, POST_LIMIT), name = requireName(body.name);
  const bytes = typeof body.ghost === 'string' ? textToBytes(body.ghost) : null; if (!bytes) throw new ApiError('bad_lap', 'unreadable');
  const { ghost, fault } = checkGhostBytes(bytes, COURSES); if (!ghost) throw new ApiError('bad_lap', fault);
  const { place, car, course, colour, time, weather } = ghost.meta, surface = ghostSurface(ghost.meta), { DB } = env;
  // Ghosts can be downloaded, so the same lap to the microsecond is somebody else's.
  const copied = await DB.prepare('SELECT 1 FROM laps WHERE place = ?1 AND car = ?2 AND surface = ?3 AND course = ?4 AND micros = ?5 AND player <> ?6 LIMIT 1').bind(place, car, surface, course, ghost.micros, player).first();
  if (copied) throw new ApiError('bad_lap', 'copy');
  const [, , row] = await DB.batch<{ id: string; micros: number; ahead: number; total: number }>([
    savePlayer(DB, player, name, now) as D1PreparedStatement,
    DB.prepare(`INSERT INTO laps (id, player, place, car, surface, course, micros, colour, time, weather, at, ghost) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)
      ON CONFLICT (player, place, car, surface) DO UPDATE SET course = excluded.course, micros = excluded.micros, colour = excluded.colour, time = excluded.time, weather = excluded.weather, at = excluded.at, ghost = excluded.ghost
      WHERE excluded.micros < laps.micros OR excluded.course <> laps.course`).bind(newId(), player, place, car, surface, course, ghost.micros, colour, time, weather, now, body.ghost as string),
    DB.prepare(`SELECT l.id, l.micros, ${AHEAD} AS ahead, ${ON_BOARD} AS total FROM laps l WHERE l.player = ?1 AND l.place = ?2 AND l.car = ?3 AND l.surface = ?4`).bind(player, place, car, surface),
  ]);
  const mine = row?.results[0]; if (!mine) throw new Error('The lap just stored is missing');
  return { id: mine.id, rank: mine.ahead + 1, total: mine.total, micros: mine.micros, kept: mine.micros === ghost.micros } satisfies Posted;
};

type Row = Omit<LapRow, 'rank'>;
export const lapBoard: Handler = async ({ request, env, url }) => {
  const q = url.searchParams, place = oneOf(q.get('place'), GHOST_PLACES, 'place'), car = carOf(q.get('car')), surface = surfaceOf(q.get('surface')), course = COURSES.places[place]!.hash, player = await askingPlayer(request), { DB } = env;
  const [top, count, me] = await DB.batch<Row & { n: number; ahead: number }>([
    DB.prepare('SELECT l.id, p.name, l.micros, l.colour, l.time, l.weather, l.at FROM laps l JOIN players p ON p.id = l.player WHERE l.place = ?1 AND l.car = ?2 AND l.surface = ?3 AND l.course = ?4 ORDER BY l.micros, l.at, l.id LIMIT ?5').bind(place, car, surface, course, BOARD_ROWS),
    DB.prepare('SELECT COUNT(*) AS n FROM laps WHERE place = ?1 AND car = ?2 AND surface = ?3 AND course = ?4').bind(place, car, surface, course),
    DB.prepare(`SELECT l.id, p.name, l.micros, l.colour, l.time, l.weather, l.at, ${AHEAD} AS ahead FROM laps l JOIN players p ON p.id = l.player WHERE l.player = ?1 AND l.place = ?2 AND l.car = ?3 AND l.surface = ?4 AND l.course = ?5`).bind(player ?? '', place, car, surface, course),
  ]);
  const mine = me!.results[0], row = ({ id, name, micros, colour, time, weather, at }: Row, rank: number): LapRow => ({ id, rank, name, micros, colour, time, weather, at });
  return { rows: top!.results.map((r, i) => row(r, i + 1)), me: mine ? row(mine, mine.ahead + 1) : null, total: count!.results[0]?.n ?? 0 } satisfies Board<LapRow>;
};

export const sharedLap: Handler = async ({ env, parts }) => {
  const id = parts[0]!; if (!LAP_ID.test(id)) throw new ApiError('not_found');
  const l = await env.DB.prepare(`SELECT l.id, p.name, l.place, l.course, l.ghost, ${AHEAD} AS ahead, ${ON_BOARD} AS total FROM laps l JOIN players p ON p.id = l.player WHERE l.id = ?1`).bind(id).first<{ id: string; name: string; place: string; course: number; ghost: string; ahead: number; total: number }>();
  if (!l) throw new ApiError('not_found');
  if (l.course !== COURSES.places[oneOf(l.place, GHOST_PLACES, 'place')]?.hash) throw new ApiError('not_found', 'course');
  return { id: l.id, name: l.name, rank: l.ahead + 1, total: l.total, ghost: l.ghost } satisfies SharedLap;
};
