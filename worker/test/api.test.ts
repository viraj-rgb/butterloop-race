import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { getPlatformProxy } from 'wrangler';
import type { CarId } from '../../src/core/cars.ts';
import { bytesToText, encodeGhost } from '../../src/core/ghost-codec.ts';
import type { MapId } from '../../src/core/modes.ts';
import type { Board, LapRow, Posted, SharedLap } from '../../src/net/wire.ts';
import { drive } from '../../tests/ghost-helpers.ts';
import { handle } from '../src/api.ts';
import type { Env } from '../src/router.ts';

const SITE = 'https://race.butterloop.com', NOW = 1_800_000_000;
let proxy: Awaited<ReturnType<typeof getPlatformProxy<Env>>>, env: Env, allowed = true, keys: string[] = [];
const secret = (n: number): string => n.toString(16).padStart(32, '0');

interface Call { as?: number; body?: unknown; raw?: string; origin?: string | null; now?: number }
const call = async (method: string, path: string, { as, body, raw, origin = SITE, now = NOW }: Call = {}): Promise<Response> => {
  const headers = new Headers(); if (as !== undefined) headers.set('authorization', `Bearer ${secret(as)}`); if (origin) headers.set('origin', origin);
  return handle(new Request(`https://api.test${path}`, { method, headers, ...(raw !== undefined || body !== undefined ? { body: raw ?? JSON.stringify(body) } : {}) }), env, now);
};
const data = async <T>(r: Promise<Response>): Promise<T> => { const res = await r, j = await res.json() as { ok: boolean; data: T; error?: string; detail?: string }; if (!j.ok) throw new Error(`${res.status} ${j.error} ${j.detail}`); return j.data; };
const refusal = async (r: Promise<Response>): Promise<[number, string, string?]> => { const res = await r, j = await res.json() as { ok: boolean; error: string; detail?: string }; expect(j.ok).toBe(false); return j.detail ? [res.status, j.error, j.detail] : [res.status, j.error]; };

const cache = new Map<string, { text: string; micros: number }[]>();
/** Two real laps per car, the second one faster. `nudge` makes the time unlike any other. */
function lap(place: MapId, car: CarId, i: number, nudge = 0): { text: string; micros: number } {
  const key = `${place} ${car} ${nudge}`; let laps = cache.get(key);
  if (!laps) { const r = drive(place, car); cache.set(key, laps = r.laps.map((l) => ({ text: bytesToText(encodeGhost(r.meta, l.micros + nudge, l.trace)!), micros: l.micros + nudge }))); }
  return laps[i]!;
}
const post = (as: number, name: string, ghost: string, now = NOW): Promise<Response> => call('POST', '/laps', { as, body: { name, ghost }, now });
const board = (as?: number, q = 'place=arena&car=sports&surface=dry'): Promise<Board<LapRow>> => data(call('GET', `/boards/laps?${q}`, as === undefined ? {} : { as }));

beforeAll(async () => {
  proxy = await getPlatformProxy<Env>({ persist: false });
  for (const s of readFileSync(new URL('../migrations/0001_init.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '').split(';').map((x) => x.trim()).filter(Boolean)) await proxy.env.DB.prepare(s).run();
  const limiter = { limit: async ({ key }: { key: string }) => { keys.push(key); return { success: allowed }; } } as RateLimit;
  // Rooms have their own tests.
  env = { ROOMS: undefined as never, DB: proxy.env.DB, ALLOWED_ORIGINS: `${SITE}, http://localhost:5295`, READ_LIMIT: limiter, WRITE_LIMIT: limiter };
});
afterAll(() => proxy.dispose());
beforeEach(async () => { allowed = true; keys = []; await env.DB.batch(['laps', 'players'].map((t) => env.DB.prepare(`DELETE FROM ${t}`))); });

describe('posting a lap', () => {
  it('puts it on the board and gives it an id', async () => {
    const { text, micros } = lap('arena', 'sports', 1), p = await data<Posted>(post(1, '  Sam ', text));
    expect(p).toMatchObject({ rank: 1, total: 1, micros, kept: true }); expect(p.id).toMatch(/^[0-9A-Za-z]{10}$/);
    const b = await board(1); expect(b.rows).toEqual([{ id: p.id, rank: 1, name: 'Sam', micros, colour: 3, time: 'night', weather: 'clear', at: NOW }]); expect(b.me).toEqual(b.rows[0]); expect(b.total).toBe(1);
    expect((await board()).me).toBeNull();
  });
  it('keeps only the best, under the same id', async () => {
    const slow = lap('arena', 'sports', 0), fast = lap('arena', 'sports', 1), a = await data<Posted>(post(1, 'Sam', slow.text)), b = await data<Posted>(post(1, 'Sam', fast.text, NOW + 5)), c = await data<Posted>(post(1, 'Sam', slow.text, NOW + 9));
    expect(b).toEqual({ ...a, micros: fast.micros }); expect(c).toEqual({ ...b, kept: false }); expect((await board()).rows).toHaveLength(1);
  });
  it('ranks players and shows your own place below the top 50', async () => {
    const { text } = lap('arena', 'sports', 0); await data(post(1, 'Slow', text));
    const add = Array.from({ length: 60 }, (_, i) => [env.DB.prepare('INSERT INTO players VALUES (?1, ?2, 1)').bind(`p${i}`, `P${i}`), env.DB.prepare('INSERT INTO laps SELECT ?1, ?2, place, car, surface, course, ?3, 0, time, weather, 5, ghost FROM laps WHERE player NOT LIKE \'p%\'').bind(`id${i}`, `p${i}`, 40_000_000 + i)]).flat(); await env.DB.batch(add);
    const b = await board(1); expect(b.rows).toHaveLength(50); expect(b.rows.map((r) => r.rank)).toEqual(Array.from({ length: 50 }, (_, i) => i + 1)); expect(b.rows[0]!.name).toBe('P0'); expect(b.me).toMatchObject({ rank: 61, name: 'Slow' }); expect(b.total).toBe(61);
  });
  it.each(['gt3', 'coupe', 'hatch', 'buggy', 'van', 'fv10', 'fv8', 'fground', 'f67'] as const)('takes a lap in the %s onto its own board', async (car) => {
    const { text, micros } = lap('arena', car, 1), p = await data<Posted>(post(1, 'Sam', text)); expect(p).toMatchObject({ rank: 1, total: 1, micros });
    expect((await board(undefined, `place=arena&car=${car}&surface=dry`)).rows).toHaveLength(1); expect((await board()).rows).toHaveLength(0);
  });
  it('keeps places, cars and surfaces apart', async () => {
    await data(post(1, 'Sam', lap('arena', 'sports', 1).text)); await data(post(1, 'Sam', lap('arena', 'rally', 1).text));
    expect((await board()).total).toBe(1); expect((await board(undefined, 'place=arena&car=rally&surface=dry')).total).toBe(1); expect((await board(undefined, 'place=arena&car=rally&surface=wet')).total).toBe(0);
  });
  it('refuses somebody else\'s lap, also after a download', async () => { const { text } = lap('arena', 'sports', 1); await data(post(1, 'Sam', text)); expect(await refusal(post(2, 'Thief', text))).toEqual([422, 'bad_lap', 'copy']); });
  it('refuses laps that were not driven', async () => {
    const { text } = lap('arena', 'sports', 1), r = drive('arena', 'sports', { laps: 1 }), l = r.laps[0]!;
    expect(await refusal(post(1, 'Sam', text.slice(0, -8)))).toEqual([422, 'bad_lap', 'unreadable']); expect(await refusal(post(1, 'Sam', '!!!'))).toEqual([422, 'bad_lap', 'unreadable']); expect(await refusal(call('POST', '/laps', { as: 1, body: { name: 'Sam' } }))).toEqual([422, 'bad_lap', 'unreadable']);
    expect(await refusal(post(1, 'Sam', bytesToText(encodeGhost({ ...r.meta, course: 7 }, l.micros, l.trace)!)))).toEqual([422, 'bad_lap', 'course']);
    expect(await refusal(post(1, 'Sam', bytesToText(encodeGhost({ ...r.meta, cuts: 1 }, l.micros, l.trace)!)))).toEqual([422, 'bad_lap', 'reset']);
    l.trace.y.fill(500); expect(await refusal(post(1, 'Sam', bytesToText(encodeGhost(r.meta, l.micros, l.trace)!)))).toEqual([422, 'bad_lap', 'height']);
    expect((await board()).total).toBe(0);
  });
  it('refuses bad names, bad secrets, big bodies and things that are not JSON', async () => {
    const { text } = lap('arena', 'sports', 1);
    expect(await refusal(post(1, 'x', text))).toEqual([422, 'bad_name', 'short']); expect(await refusal(post(1, '$h1t', text))).toEqual([422, 'bad_name', 'rude']);
    expect(await refusal(call('POST', '/laps', { body: { name: 'Sam', ghost: text } }))).toEqual([401, 'no_player']);
    const odd = await handle(new Request('https://api.test/laps', { method: 'POST', headers: { origin: SITE, authorization: 'Bearer ABC' }, body: '{}' }), env, NOW); expect(odd.status).toBe(401);
    expect((await refusal(call('POST', '/laps', { as: 1, raw: `{"a":"${'x'.repeat(60_000)}"}` })))[1]).toBe('too_large');
    for (const raw of ['', '[]', 'null', '{', '7']) expect((await refusal(call('POST', '/laps', { as: 1, raw })))[1]).toBe('bad_request');
  });
});

describe('sharing', () => {
  it('gives the ghost back with who drove it', async () => { const { text } = lap('arena', 'sports', 1), p = await data<Posted>(post(1, 'Sam', text)); expect(await data<SharedLap>(call('GET', `/laps/${p.id}`))).toEqual({ id: p.id, name: 'Sam', rank: 1, total: 1, ghost: text }); });
  it('does not know other ids', async () => { for (const id of ['AAAAAAAAAA', 'x', "'%20OR%201=1", '..%2F..']) expect((await refusal(call('GET', `/laps/${id}`)))[1]).toBe('not_found'); });
  it('laps from before a road was changed are gone from board and links', async () => { const p = await data<Posted>(post(1, 'Sam', lap('arena', 'sports', 0).text)); await env.DB.prepare('UPDATE laps SET course = 5').run(); expect((await board(1)).total).toBe(0); expect((await board(1)).me).toBeNull(); expect(await refusal(call('GET', `/laps/${p.id}`))).toEqual([404, 'not_found', 'course']); expect((await data<Posted>(post(1, 'Sam', lap('arena', 'sports', 0).text))).kept).toBe(true); expect((await board(1)).total).toBe(1); });
});

describe('the player', () => {
  it('can change the name everywhere', async () => { await data(post(1, 'Sam', lap('arena', 'sports', 0).text)); await data(call('POST', '/me', { as: 1, body: { name: 'Late Braker' } })); expect((await board()).rows[0]!.name).toBe('Late Braker'); expect(await refusal(call('POST', '/me', { as: 9, body: { name: 'Nobody' } }))).toEqual([404, 'not_found']); });
  it('can delete everything, and only their own', async () => {
    await data(post(1, 'Sam', lap('arena', 'sports', 0).text)); await data(post(2, 'Ann', lap('arena', 'sports', 1).text));
    expect(await data(call('DELETE', '/me', { as: 1 }))).toEqual({ laps: 1 }); expect((await board()).rows.map((r) => r.name)).toEqual(['Ann']);
    expect(await env.DB.prepare('SELECT COUNT(*) AS n FROM players').first('n')).toBe(1); expect(await data(call('DELETE', '/me', { as: 1 }))).toEqual({ laps: 0 });
  });
  it('is stored only as a hash', async () => { await data(post(77, 'Sam', lap('arena', 'sports', 0).text)); const all = JSON.stringify((await env.DB.batch(['laps', 'players'].map((t) => env.DB.prepare(`SELECT * FROM ${t}`)))).map((r) => r.results)); expect(all).not.toContain(secret(77)); });
});

describe('the door', () => {
  it('lets in only the game\'s own pages', async () => {
    const ok = await call('GET', '/', { origin: 'http://localhost:5295' }); expect(ok.headers.get('access-control-allow-origin')).toBe('http://localhost:5295'); expect(ok.headers.get('vary')).toBe('origin');
    const no = await call('GET', '/', { origin: 'https://evil.test' }); expect(no.status).toBe(403); expect(no.headers.get('access-control-allow-origin')).toBeNull();
    expect((await call('GET', '/', { origin: null })).status).toBe(200); expect((await call('DELETE', '/me', { as: 1, origin: null })).status).toBe(403); expect((await call('GET', '/', { origin: 'null' })).status).toBe(403);
  });
  it('answers preflights', async () => { const r = await call('OPTIONS', '/laps'); expect(r.status).toBe(204); expect(r.headers.get('access-control-allow-headers')).toContain('authorization'); expect(r.headers.get('access-control-allow-origin')).toBe(SITE); });
  it('says which way in does not exist', async () => { expect(await refusal(call('GET', '/nothing'))).toEqual([404, 'not_found']); expect(await refusal(call('DELETE', '/laps', { as: 1 }))).toEqual([405, 'method']); expect((await refusal(call('GET', '/boards/laps?place=moon&car=sports&surface=dry')))[0]).toBe(400); });
  it('slows down a rush', async () => { allowed = false; expect(await refusal(call('GET', '/'))).toEqual([429, 'too_many']); });
  it('keeps its troubles to itself', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {}), broken = { ...env, DB: { prepare() { throw new Error('secret table detail'); } } } as unknown as Env;
    const r = await handle(new Request('https://api.test/boards/laps?place=arena&car=sports&surface=dry', { headers: { origin: SITE, authorization: `Bearer ${secret(5)}` } }), broken, NOW), text = await r.text();
    expect(r.status).toBe(500); expect(JSON.parse(text)).toEqual({ ok: false, error: 'server' }); expect(r.headers.get('access-control-allow-origin')).toBe(SITE); expect(JSON.stringify(quiet.mock.calls)).not.toContain(secret(5)); quiet.mockRestore();
  });
});
