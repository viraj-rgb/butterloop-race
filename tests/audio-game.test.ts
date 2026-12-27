import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { GameAudio, MAX_ONE_SHOTS } from '../src/audio/audio.ts';
import type { CarState, Settings, SimEvent, WheelState } from '../src/core/types.ts';
import { FakeContext, FakeWorkletNode, fakeFetch, live, resetCounters } from './audio-fake.test.ts';
import { voiceBands } from '../src/audio/manifest.ts';

const settings: Settings = {
  quality: 'auto', camera: 'chase', units: 'kmh', masterVolume: 0.8, musicVolume: 0.7, effectsVolume: 0.9,
  muted: false, motionBlur: true, cameraShake: true, dragonFire: true, dragGears: 'manual', steeringAssist: true, touchSteer: 'buttons', showFps: false,
};
const listener = { x: 0, y: 0, z: 0, rightX: 1, rightZ: 0, vx: 0, vy: 0, vz: 0 };
const env = { tunnel: 0, village: 0, water: 0, crowd: 0, echo: 0 };

function wheel(): WheelState { return { travel: 0, spin: 0, spinSpeed: 0, slide: 0.6, surface: 'road', x: 0, y: 0, z: 0 }; }
function car(id: number, x: number, extra: Partial<CarState> = {}): CarState {
  return {
    id, name: `c${id}`, isPlayer: id === 0, colour: 0, x, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, vx: 0, vy: 0, vz: -30, yawRate: 0,
    speed: 30, lateralSpeed: 0, steerAngle: 0, throttle: 1, brake: 0, handbrake: false, rpm: 6000, gear: 3, shifting: false,
    boost: 0, boosting: false, drifting: false, draft: 0, airborne: false, wheels: [wheel(), wheel(), wheel(), wheel()],
    s: 100, d: 0, lap: 0, progress: 0, place: 1, finished: false, finishTime: 0, lapTimes: [], lapTime: 0, wrongWay: false,
    car: 'sports', score: 0, chain: { points: 0, multiplier: 1, hold: 0, angle: 0 }, smashed: 0, soot: 0, ...extra,
  };
}

/** Wait until the deferred generated sounds exist. */
const settled = async (a: GameAudio): Promise<void> => { for (let i = 0; i < 300 && a.debug.synthPending !== 0; i++) await new Promise((r) => setTimeout(r, 10)); await flush(); };
const flush = async (): Promise<void> => { for (let i = 0; i < 20; i++) await Promise.resolve(); await new Promise((r) => setTimeout(r, 0)); };

function install(withWorklet: boolean): void {
  vi.stubGlobal('AudioContext', class extends FakeContext { constructor() { super(withWorklet); } });
  if (withWorklet) vi.stubGlobal('AudioWorkletNode', FakeWorkletNode);
}

beforeEach(() => { FakeContext.instances.length = 0; resetCounters(); });
afterEach(() => { vi.unstubAllGlobals(); });

describe('without Web Audio', () => {
  test('nothing throws and nothing is created', async () => {
    const a = new GameAudio('/assets/audio/', fakeFetch().fn);
    await a.unlock();
    await a.preload();
    a.applySettings(settings);
    a.setScene('race');
    a.update(0.016, [car(0, 0)], car(0, 0), listener, env);
    a.handleEvents([{ type: 'go' }], [], 0);
    a.ui('select');
    a.suspend(); a.resume(); a.dispose();
    expect(a.debug.contextState).toBe('disposed');
  });
});

describe('with a fake AudioContext', () => {
  test('no context exists before unlock; unlock is idempotent', async () => {
    install(true);
    const a = new GameAudio('/base/assets/audio/', fakeFetch().fn);
    await a.preload();
    expect(FakeContext.instances).toHaveLength(0);
    await Promise.all([a.unlock(), a.unlock()]);
    await a.unlock();
    expect(FakeContext.instances).toHaveLength(1);
    expect(a.debug.contextState).toBe('running');
    expect(a.debug.engineKind).toBe('worklet');
    expect(FakeContext.instances[0]!.workletModules[0]).toMatch(/^blob:/);
    a.dispose();
  });

  test('missing and broken files never reject preload and the fallback engine still starts', async () => {
    install(false);
    const f = fakeFetch(new Set(['tyre_squeal.mp3', 'impact_1.mp3']), new Set(['gravel.mp3']));
    const a = new GameAudio('assets/audio', f.fn);
    const progress: number[] = [];
    await a.preload((p) => progress.push(p));
    expect(progress.at(-1)).toBe(1);
    expect(f.requested.every((u) => u.startsWith('assets/audio/'))).toBe(true);
    await a.unlock();
    await flush();
    expect(a.debug.engineKind).toBe('loops');
    a.dispose();
  });

  test('NaN everywhere never reaches an AudioParam', async () => {
    install(true);
    const a = new GameAudio('/a/', fakeFetch().fn);
    await a.unlock();
    await flush();
    a.applySettings({ ...settings, masterVolume: NaN, musicVolume: Infinity });
    a.setScene('race');
    const bad = car(0, NaN, { rpm: NaN, throttle: NaN, speed: NaN, y: NaN, z: NaN, s: NaN });
    const rival = car(1, NaN, { rpm: NaN, vx: NaN });
    // FakeParam throws on a non-finite value, so any leak fails this test.
    for (let i = 0; i < 30; i++) a.update(NaN, [bad, rival], bad, { ...listener, x: NaN, rightX: NaN }, { tunnel: NaN, village: NaN, water: NaN, crowd: NaN, echo: NaN });
    a.handleEvents([{ type: 'impact', car: 0, other: 1, force: NaN, x: NaN, y: 0, z: 0, scrape: true }, { type: 'land', car: 0, force: NaN }], [bad, rival], 0);
    expect(Number.isFinite(a.debug.engine.rpm)).toBe(true);
    a.dispose();
  });

  test('one-shots are capped and finished ones are disconnected', async () => {
    install(true);
    const a = new GameAudio('/a/', fakeFetch().fn);
    await a.preload();
    await a.unlock();
    await flush();
    a.setScene('race');
    const ctx = FakeContext.instances[0]!;
    const events: SimEvent[] = [];
    for (let i = 0; i < 60; i++) events.push({ type: 'impact', car: 0, other: null, force: 20, x: 0, y: 0, z: 0, scrape: false }, { type: 'backfire', car: 0 });
    for (let i = 0; i < 60; i++) { ctx.currentTime += 0.2; a.handleEvents(events.slice(i * 2, i * 2 + 2), [car(0, 0)], 0); }
    expect(a.debug.activeVoices).toBeLessThanOrEqual(MAX_ONE_SHOTS + 20);
    const before = live.size;
    for (const s of ctx.sources) if (!s.loop) s.end();
    expect(live.size).toBeLessThan(before);
    a.dispose();
  });

  test('at most three rival voices, whatever the field size', async () => {
    install(true);
    const a = new GameAudio('/a/', fakeFetch().fn);
    await a.preload();
    await a.unlock();
    await flush();
    a.setScene('race');
    const cars = [car(0, 0), ...Array.from({ length: 7 }, (_, i) => car(i + 1, 5 + i * 3))];
    const ctx = FakeContext.instances[0]!;
    // First frames ask for the rivals' loops; once decoded, three slots fill and stay put.
    for (let i = 0; i < 5; i++) { ctx.currentTime += 0.016; a.update(0.016, cars, cars[0]!, listener, env); }
    await flush();
    for (let i = 0; i < 20; i++) { ctx.currentTime += 0.016; a.update(0.016, cars, cars[0]!, listener, env); }
    expect(a.debug.rivalVoices.filter((v) => v !== null)).toHaveLength(3);
    const sourcesBefore = ctx.sources.length;
    for (let i = 0; i < 100; i++) { ctx.currentTime += 0.016; a.update(0.016, cars, cars[0]!, listener, env); }
    expect(ctx.sources.length).toBe(sourcesBefore);
    a.dispose();
  });

  test('mute ramps the master to zero; settings before unlock are applied after', async () => {
    install(true);
    const a = new GameAudio('/a/', fakeFetch().fn);
    a.applySettings({ ...settings, muted: true });
    await a.unlock();
    await flush();
    const master = FakeContext.instances[0]!.gains[0]!.gain;
    expect(master.value).toBe(0);
    a.applySettings({ ...settings, muted: false, masterVolume: 1 });
    expect(master.value).toBeCloseTo(0.9);
    expect(master.calls.some(([k]) => k === 'target')).toBe(true);
    a.applySettings({ ...settings, muted: true });
    expect(master.value).toBe(0);
    a.dispose();
  });

  test('hiding silences the game and coming back always restores it', async () => {
    install(true);
    const a = new GameAudio('/a/', fakeFetch().fn);
    await a.unlock();
    a.suspend();
    await new Promise((r) => setTimeout(r, 120));
    expect(a.debug.contextState).toBe('suspended');
    a.resume();
    await flush();
    expect(a.debug.contextState).toBe('running');
    // Hidden again before the first wake-up went through, or a wake-up refused: the sound still comes back.
    const ctx = FakeContext.instances[0]!, master = ctx.gains[0]!.gain;
    await ctx.suspend();
    a.suspend(); a.resume();
    await flush();
    expect(a.debug.contextState).toBe('running');
    expect(master.value).toBeGreaterThan(0);
    a.suspend();
    await new Promise((r) => setTimeout(r, 120));
    const wake = ctx.resume.bind(ctx);
    ctx.resume = () => Promise.reject(new Error('refused'));
    a.resume();
    await flush();
    expect(master.value).toBe(0);
    ctx.resume = wake;
    await a.unlock();
    await flush();
    expect(a.debug.contextState).toBe('running');
    expect(master.value).toBeGreaterThan(0);
    a.dispose();
    expect(ctx.state).toBe('closed');
  });

  test('scenes pick music: menu track, then the map\'s order, a different track each race', async () => {
    install(true);
    const f = fakeFetch();
    const a = new GameAudio('/a/', f.fn);
    await a.unlock();
    a.setScene('menu');
    await flush();
    expect(a.debug.music).toBe('music_menu');
    a.setRace({ car: 'drift', map: 'docks', rivals: [] });
    a.setScene('race');
    await flush();
    const first = a.debug.music;
    expect(first).toBe('music_race_3');
    a.setScene('paused');
    a.setScene('race');
    await flush();
    expect(a.debug.music).toBe(first);
    a.setScene('results');
    a.setScene('race');
    await flush();
    expect(a.debug.music).not.toBe(first);
    a.dispose();
  });

  test('setRace before unlock is safe; failing voice files fall back silently', async () => {
    install(true);
    const missing = new Set(voiceBands('bigV8').map((b) => `${b.id}.mp3`));
    const f = fakeFetch(missing, new Set(voiceBands('turbo4').map((b) => `${b.id}.mp3`)));
    const a = new GameAudio('/a/', f.fn);
    a.setRace({ car: 'formula', map: 'arena', rivals: ['monster', 'drift', 'rally'] });
    a.setRace({ car: 'nope', map: 'nowhere', rivals: 'x' } as never);
    await a.preload();
    expect(f.requested.some((u) => u.includes('eng_rallyTurbo_'))).toBe(true);
    expect(f.requested.some((u) => u.includes('eng_hybridV6_'))).toBe(false);
    await a.unlock();
    await flush();
    expect(a.debug.car).toBe('formula');
    expect(a.debug.map).toBe('arena');
    a.setScene('race');
    const ctx = FakeContext.instances[0]!;
    const cars = [car(0, 0, { car: 'formula' }), car(1, 6, { car: 'monster' }), car(2, 9, { car: 'drift' }), car(3, 12, { car: 'rally' })];
    for (let i = 0; i < 40; i++) { ctx.currentTime += 0.016; a.update(0.016, cars, cars[0]!, listener, { ...env, crowd: 1 }); }
    // The monster's and drift car's loops failed: their slots borrow a voice that did load.
    expect(a.debug.rivalVoices.filter((v) => v !== null)).toHaveLength(3);
    expect(a.debug.rivalVoices).toContain('rallyTurbo');
    expect(a.debug.rivalVoices.every((v) => v === null || v === 'rallyTurbo')).toBe(true);
    a.dispose();
  });

  test('changing car swaps the worklet voice without a new node', async () => {
    install(true);
    const a = new GameAudio('/a/', fakeFetch().fn);
    await a.unlock();
    await flush();
    const node = FakeWorkletNode.last!;
    expect((node.options as { processorOptions: { voice: { cylinders: number } } }).processorOptions.voice.cylinders).toBe(10);
    a.setRace({ car: 'monster', map: 'arena', rivals: [] });
    const msg = node.port.messages.find((m) => (m as { type: string }).type === 'voice') as { voice: { cylinders: number; blower: number } } | undefined;
    expect(msg?.voice.cylinders).toBe(8);
    expect(msg?.voice.blower).toBeGreaterThan(0);
    expect(FakeWorkletNode.last).toBe(node);
    expect(a.debug.car).toBe('monster');
    a.dispose();
  });

  test('every SimEvent is accepted, new ones play sounds, and cues dip the engine', async () => {
    install(true);
    const a = new GameAudio('/a/', fakeFetch().fn);
    a.setRace({ car: 'monster', map: 'arena', rivals: ['monster'] });
    await a.preload();
    await a.unlock();
    await settled(a);
    a.setScene('race');
    const ctx = FakeContext.instances[0]!;
    const before = ctx.sources.length;
    const all: SimEvent[] = [
      { type: 'countdown', value: 3 }, { type: 'go' }, { type: 'impact', car: 0, other: 1, force: 10, x: 0, y: 0, z: 0, scrape: false },
      { type: 'land', car: 0, force: 9 }, { type: 'shift', car: 0, gear: 2, up: true }, { type: 'backfire', car: 0 }, { type: 'boost', car: 0, on: true },
      { type: 'checkpoint', car: 0, index: 1 }, { type: 'lap', car: 0, lap: 1, time: 60, best: true }, { type: 'place', car: 0, from: 2, to: 1 },
      { type: 'reset', car: 0 }, { type: 'finish', car: 1, place: 1, time: 100 }, { type: 'finish', car: 0, place: 2, time: 100.3 },
      { type: 'drift', car: 0, points: 6000, multiplier: 4, lost: false }, { type: 'drift', car: 0, points: 100, multiplier: 1, lost: true },
      { type: 'smash', car: 0, id: 3, x: 2, y: 0, z: 1 }, { type: 'jump', car: 0, seconds: 1.4, metres: 30 },
      { type: 'nonsense' } as never, null as never,
    ];
    expect(() => a.handleEvents(all, [car(0, 0, { car: 'monster' }), car(1, 4, { car: 'monster' })], 0)).not.toThrow();
    expect(ctx.sources.length - before).toBeGreaterThan(12);
    const duck = ctx.gains.find((gn) => gn.gain.calls.some(([k, v]) => k === 'target' && v === 0.42));
    expect(duck).toBeDefined();
    a.dispose();
  });

  test('drift multiplier step-ups tick once each', async () => {
    install(true);
    const a = new GameAudio('/a/', fakeFetch().fn);
    await a.unlock();
    await settled(a);
    a.setScene('race');
    const ctx = FakeContext.instances[0]!;
    const p = car(0, 0, { car: 'drift' });
    const run = (points: number, multiplier: number): number => { const n = ctx.sources.length; p.chain = { points, multiplier, hold: 1, angle: 30 }; a.update(0.016, [p], p, listener, env); return ctx.sources.length - n; };
    expect(run(100, 1)).toBe(0);
    expect(run(400, 2)).toBe(1);
    expect(run(500, 2)).toBe(0);
    expect(run(900, 3)).toBe(1);
    expect(run(0, 1)).toBe(0);
    a.dispose();
  });

  test('env crowd and echo drive the crowd bed and the echo send', async () => {
    install(true);
    const a = new GameAudio('/a/', fakeFetch().fn);
    a.setRace({ car: 'formula', map: 'ring', rivals: [] });
    await a.preload();
    await a.unlock();
    await flush();
    a.setScene('race');
    const ctx = FakeContext.instances[0]!;
    const p = car(0, 0, { car: 'formula' });
    const sends = (): number[] => ctx.gains.map((gn) => gn.gain.value);
    a.update(0.016, [p], p, listener, { ...env, crowd: 0, echo: 0 });
    const quiet = sends();
    a.update(0.016, [p], p, listener, { ...env, crowd: 1, echo: 1 });
    const loud = sends();
    const rose = loud.filter((v, i) => v > quiet[i]! + 0.05).length;
    expect(rose).toBeGreaterThanOrEqual(2);
    a.dispose();
  });

  test('update with no cars while a new place loads is quiet and safe', async () => {
    install(true);
    const a = new GameAudio('/a/', fakeFetch().fn);
    await a.unlock();
    await settled(a);
    a.setScene('race');
    const p = car(0, 0, { car: 'rally' });
    for (let i = 0; i < 5; i++) a.update(0.016, [p, car(1, 5, { car: 'monster' })], p, listener, env);
    a.setRace({ car: 'rally', map: 'mesa', rivals: ['rally', 'monster'] });
    expect(() => { for (let i = 0; i < 30; i++) a.update(0.016, [], p, listener, { ...env, echo: 1 }); }).not.toThrow();
    expect(a.debug.rivalVoices.every((v) => v === null)).toBe(true);
    expect(a.debug.map).toBe('mesa');
    a.dispose();
  });
});
