import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { bytesToText, encodeGhost } from '../src/core/ghost-codec.ts';
import { fetchGhost, fetchLaps, sendLap } from '../src/net/boards.ts';
import { ask, isOnlineBuild, serverAddress, troubleText, useServer } from '../src/net/config.ts';
import { GhostStore } from '../src/net/ghost-store.ts';
import { ghostKeyFor, Player, PLAYER_KEY } from '../src/net/player.ts';
import { packedLink, readLink, shortLink } from '../src/net/share.ts';
import { drive } from './ghost-helpers.ts';

const SITE = 'https://race.test';
let bytes: Uint8Array;
beforeAll(() => { const r = drive('arena', 'rally', { laps: 1 }), l = r.laps[0]!; bytes = encodeGhost(r.meta, l.micros, l.trace)!; });
afterEach(() => { useServer(''); vi.unstubAllGlobals(); vi.useRealTimers(); });

const answers = (...list: (unknown | (() => Promise<Response>))[]): ReturnType<typeof vi.fn> => {
  const f = vi.fn(async (_url: string, _init: RequestInit) => { const a = list.length > 1 ? list.shift() : list[0]; if (typeof a === 'function') return (a as () => Promise<Response>)(); return new Response(typeof a === 'string' ? a : JSON.stringify(a)); });
  vi.stubGlobal('fetch', f); return f;
};
const text = (v: unknown): string | null => (typeof v === 'string' ? v : null);
const down = async (): Promise<Response> => { throw new TypeError('Failed to fetch'); };

describe('asking the server', () => {
  it('does nothing without an address', async () => { const f = answers({ ok: true, data: 'x' }); expect(isOnlineBuild()).toBe(false); expect(await ask('/', text)).toEqual({ ok: false, error: 'off' }); expect(f).not.toHaveBeenCalled(); expect(troubleText('off')).toContain('not available'); });
  it('takes only a plain address', () => { useServer('http://localhost:5296/'); expect(serverAddress()).toBe('http://localhost:5296'); for (const bad of ['javascript:alert(1)', 'http://a b', 'https://x.test/path', '//x']) { useServer(bad); expect(serverAddress()).toBe(''); } });
  it('sends the secret as a header, never in the address', async () => { useServer(SITE); const f = answers({ ok: true, data: 'x' }); await ask('/', text, { secret: 'ab'.repeat(16) }); const [url, init] = f.mock.calls[0]!; expect(url).toBe(`${SITE}/`); expect((init.headers as Record<string, string>).authorization).toBe(`Bearer ${'ab'.repeat(16)}`); });
  it('reads again once when the connection drops', async () => { useServer(SITE); const f = answers(down, { ok: true, data: 'hi' }); expect(await ask('/', text)).toEqual({ ok: true, data: 'hi' }); expect(f).toHaveBeenCalledTimes(2); });
  it('gives up after the second time', async () => { useServer(SITE); const f = answers(down); expect(await ask('/', text)).toEqual({ ok: false, error: 'offline' }); expect(f).toHaveBeenCalledTimes(2); });
  it('never sends a change twice, and does not repeat a refusal', async () => { useServer(SITE); let f = answers(down); await ask('/', text, { method: 'POST', body: {} }); expect(f).toHaveBeenCalledTimes(1); f = answers({ ok: false, error: 'too_many' }); expect(await ask('/', text)).toEqual({ ok: false, error: 'too_many' }); expect(f).toHaveBeenCalledTimes(1); });
  it('stops waiting for a slow server', async () => { useServer(SITE); vi.stubGlobal('fetch', (_: string, init: RequestInit) => new Promise((_ok, no) => init.signal!.addEventListener('abort', () => no(new DOMException('stop', 'AbortError'))))); expect(await ask('/', text, { timeout: 20 })).toEqual({ ok: false, error: 'slow' }); });
  it('survives nonsense', async () => { useServer(SITE); for (const bad of ['<html>', 'null', '7', { ok: true, data: 5 }, { ok: false }]) { answers(bad); expect(await ask('/', text)).toEqual({ ok: false, error: 'server' }); } });
});

describe('boards from the server', () => {
  const q = { place: 'arena', car: 'rally', surface: 'dry' } as const, good = { id: 'AAAAAAAAAA', rank: 1, name: 'Sam', micros: 5e7, colour: 1, at: 5, time: 'night', weather: 'clear' };
  it('drops broken rows and cleans names', async () => {
    useServer(SITE); answers({ ok: true, data: { rows: [good, { ...good, micros: 'x' }, { ...good, id: '../..' }, { ...good, name: '\u202e<img>' }, null], me: { rank: -1 }, total: 3 } });
    const r = await fetchLaps(q, null); expect(r.ok && r.data.rows.map((x) => x.name)).toEqual(['Sam', 'img']); expect(r.ok && r.data.me).toBeNull();
  });
  it('refuses a ghost that does not decode', async () => { useServer(SITE); answers({ ok: true, data: { id: 'AAAAAAAAAA', name: 'Sam', rank: 1, total: 1, ghost: 'AAAA' } }); expect(await fetchGhost('AAAAAAAAAA')).toEqual({ ok: false, error: 'server' }); expect(await fetchGhost('../me')).toEqual({ ok: false, error: 'not_found' }); });
  it('reads a ghost', async () => { useServer(SITE); answers({ ok: true, data: { id: 'AAAAAAAAAA', name: 'Sam', rank: 1, total: 4, ghost: bytesToText(bytes) } }); const r = await fetchGhost('AAAAAAAAAA'); expect(r.ok && r.data.ghost.meta.car).toBe('rally'); });
  it('posts a lap', async () => { useServer(SITE); const f = answers({ ok: true, data: { id: 'AAAAAAAAAA', rank: 2, total: 9, micros: 5e7, kept: true } }); expect(await sendLap('Sam', 'g', 'cd'.repeat(16))).toEqual({ ok: true, data: { id: 'AAAAAAAAAA', rank: 2, total: 9, micros: 5e7, kept: true } }); expect(JSON.parse(f.mock.calls[0]![1].body as string)).toEqual({ name: 'Sam', ghost: 'g' }); });
});

const memory = (start?: string): { getItem(k: string): string | null; setItem(k: string, v: string): void; text(): string } => { const m = new Map(start === undefined ? [] : [[PLAYER_KEY, start]]); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, v); }, text: () => m.get(PLAYER_KEY) ?? '' }; };
describe('the player', () => {
  it('has no secret until there is a name, then keeps it', () => {
    const s = memory(), p = new Player(s); expect([p.name, p.secret, p.shouldAsk]).toEqual([null, null, true]); p.setName(' Late  Braker '); expect(p.name).toBe('Late Braker'); expect(p.secret).toMatch(/^[0-9a-f]{32}$/); expect(p.shouldAsk).toBe(false);
    const again = new Player(s); expect(again.secret).toBe(p.secret); again.setName('Other'); expect(again.secret).toBe(p.secret); expect(new Player(memory()).secret).toBeNull();
  });
  it('is asked once', () => { const s = memory(); new Player(s).skip(); expect(new Player(s).shouldAsk).toBe(false); });
  it('becomes somebody new after deleting', () => { const s = memory(), p = new Player(s); p.setName('Sam'); const old = p.secret; p.markPosted('dragon|sports|dry', 5); p.forget(); expect([p.name, p.secret, p.posted('dragon|sports|dry'), p.shouldAsk]).toEqual([null, null, null, false]); p.setName('Sam'); expect(p.secret).not.toBe(old); });
  it('ignores a rude or broken name', () => { const p = new Player(memory()); p.setName('$h1t'); expect(p.name).toBeNull(); });
  it('survives whatever is stored', () => {
    for (const bad of ['', '{', '[]', 'null', '7', '{"secret":5,"name":{}}', '{"name":"Sam"}', '{"posted":{"__proto__":3,"x":-1}}', 'x'.repeat(50_000)]) { const p = new Player(memory(bad)); expect([p.name, p.secret]).toEqual([null, null]); }
    const blocked = { getItem(): string { throw new Error('no'); }, setItem(): void { throw new Error('no'); } }, p = new Player(blocked); p.setName('Sam'); expect(p.name).toBe('Sam');
  });
  it('names boards by surface', () => { expect(ghostKeyFor({ map: 'dragon', car: 'sports', weather: 'fog' })).toBe('dragon|sports|dry'); expect(ghostKeyFor({ map: 'docks', car: 'drift', weather: 'rain' })).toBe('docks|drift|wet'); });
});

describe('ghosts on the device', () => {
  it('works from memory when storage is blocked', async () => {
    for (const factory of [null, { open() { throw new Error('blocked'); } } as unknown as IDBFactory]) {
      const s = new GhostStore(factory), kept = { bytes, name: '', id: '' }; expect(await s.get('best', 'a|b|dry')).toBeNull(); await s.put('best', 'a|b|dry', kept); await s.put('rival', 'a|b|dry', kept); expect(await s.get('best', 'a|b|dry')).toBe(kept);
      expect(await s.keys('best')).toEqual(['a|b|dry']); await s.clearOwn(); expect(await s.get('best', 'a|b|dry')).toBeNull(); expect(await s.get('rival', 'a|b|dry')).toBe(kept);
    }
  });
});

describe('links', () => {
  const open = (url: string): ReturnType<typeof readLink> => { const u = new URL(url); return readLink(u.pathname, u.hash); };
  it('short ones', () => { expect(open(shortLink('a1B2c3D4e5', SITE))).toEqual({ kind: 'id', id: 'a1B2c3D4e5' }); expect(open(`${SITE}/g/a1B2c3D4e5/`)).toEqual({ kind: 'id', id: 'a1B2c3D4e5' }); expect(open(`${SITE}/g/<script>`)).toEqual({ kind: 'broken' }); });
  it('packed ones carry the whole lap and the name', () => { const l = open(packedLink(bytes, 'Zo\u00eb 7', SITE)!); expect(l?.kind).toBe('packed'); if (l?.kind === 'packed') { expect(l.ghost.bytes).toEqual(bytes); expect(l.ghost.name).toBe('Zo\u00eb 7'); } const none = open(packedLink(bytes, null, SITE)!); expect(none?.kind === 'packed' && none.ghost.name).toBe('A friend'); });
  it('are refused when damaged or too long', () => { const url = packedLink(bytes, 'Sam', SITE)!; expect(open(url.replace('#', '#A'))).toEqual({ kind: 'broken' }); expect(open(`${SITE}/g/`)).toEqual({ kind: 'broken' }); expect(open(`${SITE}/g#${'A'.repeat(20_000)}`)).toEqual({ kind: 'broken' }); expect(packedLink(new Uint8Array(20_000), null, SITE)).toBeNull(); });
  it('leave every other address alone', () => { for (const p of ['/', '/garage', '/x/g/abc', '/index.html']) expect(readLink(p, '')).toBeNull(); expect(readLink('/play/g/a1B2c3D4e5', '', '/play/')).toEqual({ kind: 'id', id: 'a1B2c3D4e5' }); });
});
