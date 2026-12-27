import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { bytesToText, encodeGhost, readGhostHeader } from '../src/core/ghost-codec.ts';
import type { RaceConfig } from '../src/core/types.ts';
import { GhostRun } from '../src/game/ghost-run.ts';
import { useServer } from '../src/net/config.ts';
import { GhostStore } from '../src/net/ghost-store.ts';
import { Player } from '../src/net/player.ts';
import { type PostState, Times } from '../src/net/times.ts';
import { DEFAULT_CONFIG, FIXED_DT, Simulation } from '../src/sim/simulation.ts';
import { drive, trackOf } from './ghost-helpers.ts';

const KEY = 'arena|rally|dry', CONFIG: RaceConfig = { ...DEFAULT_CONFIG, mode: 'trial', map: 'arena', car: 'rally', laps: 2, rivals: 0, countdown: 0.5, playerColour: 2 };
const memory = (): { getItem(k: string): string | null; setItem(k: string, v: string): void } => { const m = new Map<string, string>(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, v); } }; };
const times = (name?: string): Times => { const p = new Player(memory()); if (name) p.setName(name); return new Times(p, new GhostStore(null)); };
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const until = async (ok: () => boolean): Promise<void> => { for (let i = 0; i < 300 && !ok(); i++) await wait(10); expect(ok()).toBe(true); };
const ID = 'a1B2c3D4e5';
let honest: ReturnType<typeof drive>, bytes: Uint8Array;
beforeAll(() => { honest = drive('arena', 'rally', { laps: 1, seed: 5 }); const l = honest.laps[0]!; bytes = encodeGhost(honest.meta, l.micros, l.trace)!; });
afterEach(() => { useServer(''); vi.unstubAllGlobals(); });

/** A trial driven by the autopilot with the run watching, a picture every other step. */
async function race(t: Times, look?: (run: GhostRun, sim: Simulation, view: ReturnType<GhostRun['view']>) => void, config = CONFIG): Promise<{ run: GhostRun; sim: Simulation; note: string | null }> {
  const sim = new Simulation(trackOf(config.map), 1), run = new GhostRun(t); sim.setup(config); sim.setAutopilot(true);
  const note = await run.prepare(config, sim); sim.start(); run.start();
  for (let i = 0; i < 120 * 300 && !sim.state.player.finished; i++) {
    sim.advance(FIXED_DT * 1.0001, { ...sim.state.player, steer: 0, throttle: 0, brake: 0, handbrake: false, boost: false } as never);
    if (i % 2) look?.(run, sim, run.view(sim.state, 1, FIXED_DT * 2));
    if (i % 2400 === 0) await wait(1);
  }
  run.observe(sim.drainEvents()); return { run, sim, note };
}

describe('a ghost beside the player', () => {
  it('is not there on the first lap of a first trial, and the lap is kept', async () => {
    const t = times(); let before = 0;
    const { sim } = await race(t, (_r, s, v) => { if (v && s.state.player.lap === 0) before++; });
    expect(before).toBe(0); await until(() => t.state.kind === 'off');
    const best = await t.own('best', KEY); expect(best!.micros / 1e6).toBeCloseTo(Math.min(...sim.state.player.lapTimes), 5); expect(readGhostHeader(best!.kept.bytes)!.meta.colour).toBe(2);
  });
  it('drives with the player, and the gap says who is ahead', async () => {
    const t = times(); await t.store.put('rival', KEY, { bytes, name: 'Sam', id: ID }); t.player.ghost = 'rival';
    let shown = 0, worst = 0; const gaps: number[] = [];
    const { run } = await race(t, (r, s, v) => {
      if (!v) return; shown++; const p = s.state.player, i = r.status(s.state)!; expect(i.name).toBe('Sam'); if (!Number.isNaN(i.gap)) gaps.push(i.gap);
      // The other lap was driven by the same autopilot from the same grid, so on the first lap they stay close.
      if (p.lap === 0) worst = Math.max(worst, Math.hypot(v.pose.x - p.x, v.pose.z - p.z)); expect(v.show).toBeGreaterThanOrEqual(0); expect(v.show).toBeLessThanOrEqual(1);
    });
    expect(run.car).toEqual({ car: 'rally', colour: 3 }); expect(shown).toBeGreaterThan(1000); expect(worst).toBeLessThan(12); expect(Math.max(...gaps.map(Math.abs))).toBeLessThan(6);
  });
  it('is not there when switched off, or in other modes', async () => {
    const t = times(); await t.store.put('best', KEY, { bytes, name: '', id: '' }); t.player.ghost = 'none';
    const run = new GhostRun(t), sim = new Simulation(trackOf('arena'), 1); await run.prepare(CONFIG, sim); expect(run.car).toBeNull();
    t.player.ghost = 'mine'; await run.prepare(CONFIG, sim); expect(run.car).toEqual({ car: 'rally', colour: 3 });
    await run.prepare({ ...CONFIG, mode: 'race' }, sim); expect(run.car).toBeNull(); expect(sim.onStep).toBeNull();
  });
  it('is not raced on a road that has changed since', async () => {
    const t = times(), l = honest.laps[0]!; await t.store.put('rival', KEY, { bytes: encodeGhost({ ...honest.meta, course: 7 }, l.micros, l.trace)!, name: 'Sam', id: '' }); t.player.ghost = 'rival';
    const run = new GhostRun(t); expect(await run.prepare(CONFIG, new Simulation(trackOf('arena'), 1))).toContain('road has changed'); expect(run.status).toBeTypeOf('function'); expect(run.car!.colour).toBe(2);
  });
  it('falls back to the own lap when the leaderboard is silent', async () => {
    const t = times(); t.player.ghost = 'top'; const run = new GhostRun(t), sim = new Simulation(trackOf('arena'), 1); expect(await run.prepare(CONFIG, sim)).toContain('not available');
    useServer('https://race.test'); vi.stubGlobal('fetch', async () => { throw new TypeError('down'); }); expect(await run.prepare(CONFIG, sim)).toContain('did not answer');
    vi.stubGlobal('fetch', async (u: string) => new Response(JSON.stringify({ ok: true, data: u.includes('/boards/') ? { rows: [{ id: ID, rank: 1, name: 'Top', micros: 1e7, colour: 3, at: 1, time: 'night', weather: 'clear' }], me: null, total: 1 } : { id: ID, name: 'Top', rank: 1, total: 1, ghost: bytesToText(bytes) } })));
    expect(await run.prepare(CONFIG, sim)).toBeNull(); expect(run.car!.colour).toBe(3);
  });
});

describe('sending records', () => {
  const server = (reply: () => unknown): { url: string; body: Record<string, unknown> }[] => { const got: { url: string; body: Record<string, unknown> }[] = []; useServer('https://race.test'); vi.stubGlobal('fetch', async (url: string, init: RequestInit) => { got.push({ url, body: JSON.parse((init.body as string) ?? 'null') }); return new Response(JSON.stringify(reply())); }); return got; };
  const lap = (): Parameters<Times['keepLap']>[1] => honest.laps[0]!;
  it('asks for a name first, then sends, and does not send twice', async () => {
    const micros = lap().micros, got = server(() => ({ ok: true, data: { id: ID, rank: 3, total: 9, micros, kept: true } })), t = times(), seen: string[] = []; t.onState = (s: PostState) => seen.push(s.kind);
    await t.keepLap(honest.meta, lap()); await t.finishLap(KEY, false); expect(t.state.kind).toBe('name'); expect(got).toHaveLength(0);
    await t.rename('Sam'); expect(t.state).toEqual({ kind: 'posted', rank: 3, total: 9, id: ID }); expect(got.map((g) => g.url)).toEqual(['https://race.test/laps']); expect(got[0]!.body.name).toBe('Sam'); expect(seen).toEqual(['name', 'sending', 'posted']);
    await t.finishLap(KEY, false); expect(got).toHaveLength(1); expect(await t.linkFor(KEY, 'https://x.test', '/')).toBe(`https://x.test/g/${ID}`);
  });
  it('keeps the lap for later when the connection fails, but not when it was refused', async () => {
    let answer: unknown = { ok: false, error: 'server' }; const got = server(() => answer), t = times('Sam'); await t.keepLap(honest.meta, lap()); await t.finishLap(KEY, false); expect(t.state).toEqual({ kind: 'failed', error: 'server' });
    answer = { ok: false, error: 'bad_lap' }; await t.retry(); expect(t.state).toEqual({ kind: 'failed', error: 'bad_lap' }); await t.sendAll(); expect(got).toHaveLength(2);
  });
  it('never sends a lap with a reset', async () => { const got = server(() => null), t = times('Sam'); await t.keepLap(honest.meta, { ...lap(), cuts: 1 }); await t.finishLap(KEY, true); expect(t.state.kind).toBe('reset'); expect(got).toHaveLength(0); });
  it('makes a link with the lap inside without a server', async () => { const t = times(); await t.keepLap(honest.meta, lap()); expect(await t.linkFor(KEY, 'https://x.test', '/')).toMatch(/^https:\/\/x\.test\/g\/#[\w-]+$/); expect(await t.linkFor('ring|rally|dry', 'https://x.test', '/')).toBeNull(); });
  it('keeps only faster laps', async () => { const t = times(), l = lap(); expect(await t.keepLap(honest.meta, l)).toBe(true); expect(await t.keepLap(honest.meta, l)).toBe(false); expect(await t.keepLap({ ...honest.meta, course: 1 }, l)).toBe(true); });
  it('forgets everything online but keeps the laps', async () => {
    server(() => ({ ok: true, data: { id: ID, rank: 1, total: 1, micros: lap().micros, kept: true } })); const t = times('Sam'); await t.keepLap(honest.meta, lap()); await t.finishLap(KEY, false); expect(await t.deleteOnline()).toBeNull();
    expect(t.player.name).toBeNull(); expect((await t.own('clean', KEY))!.kept.id).toBe(''); await t.clearOwn(); expect(await t.own('best', KEY)).toBeNull();
  });
});
