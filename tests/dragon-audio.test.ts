import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { DRAGON_SYNTH, type DragonHeard, DragonSounds, type DragonKit, carry, place } from '../src/audio/dragon-sounds.ts';
import { buildGraph } from '../src/audio/graph.ts';
import { OneShots } from '../src/audio/one-shots.ts';
import { LAYER_SYNTH } from '../src/audio/synth-keys.ts';
import { WORLD_ASSETS } from '../src/audio/manifest.ts';
import { FakeContext, resetCounters } from './audio-fake.test.ts';

const ear = { x: 0, y: 0, z: 0, rightX: 1, rightZ: 0, vx: 0, vy: 0, vz: 0 };
const calm: DragonHeard = { mouth: { x: 20, y: 0, z: 0 }, aim: { x: 0, y: 0, z: 0 }, breath: Math.PI, asleep: 1, speed: 0, flame: 0, roars: 0, roarPower: 1, wing: 0 };
/** The files, which a browser would have fetched. */
const FILES = WORLD_ASSETS.filter((a) => a.id.startsWith('dragon_')).map((a) => a.id);

describe('sounds of the dragon', () => {
  test('every buffer is finite, loud enough, never clips and starts and ends quietly or loops without a step', () => {
    for (const key of DRAGON_SYNTH) {
      const channels = LAYER_SYNTH[key]!(12000); let peak = 0;
      for (const c of channels) for (const v of c) { if (!Number.isFinite(v)) throw new Error(`${key} is not finite`); peak = Math.max(peak, Math.abs(v)); }
      expect(peak, key).toBeGreaterThan(0.6); expect(peak, key).toBeLessThanOrEqual(1);
      for (const c of channels) expect(Math.abs(c[0]! - c[c.length - 1]!), key).toBeLessThan(0.6);
    }
  });
  test('the same seed gives the same crackle', () => { const [a] = LAYER_SYNTH.dragonEmbers!(8000), [b] = LAYER_SYNTH.dragonEmbers!(8000); expect(a).toEqual(b); });
  test('loudness falls with distance and pan follows the side', () => {
    expect(carry(5, 26, 190)).toBe(1); expect(carry(80, 26, 190)).toBeLessThan(carry(40, 26, 190)); expect(carry(200, 26, 190)).toBe(0); expect(carry(Number.NaN, 26, 190)).toBe(0);
    expect(place(ear, { x: 50, y: 0, z: 0 }).pan).toBeGreaterThan(0.5); expect(place(ear, { x: -50, y: 0, z: 0 }).pan).toBeLessThan(-0.5);
  });
});

describe('the player of those sounds', () => {
  beforeEach(() => { vi.useFakeTimers(); resetCounters(); }); afterEach(() => { vi.useRealTimers(); });
  const setup = (): { ctx: FakeContext; sounds: DragonSounds; made: string[] } => {
    const ctx = new FakeContext(), made: string[] = [], bank = new Map<string, AudioBuffer>(FILES.map((k) => [k, ctx.createBuffer(1, 480, 48000) as unknown as AudioBuffer])), audio = ctx as unknown as AudioContext, g = buildGraph(audio);
    const kit: DragonKit = { ctx: audio, g, shots: new OneShots(audio, 16), get: (k) => bank.get(k), make: (k) => { made.push(k); bank.set(k, ctx.createBuffer(1, 480, 48000) as unknown as AudioBuffer); }, put: () => undefined, busy: () => false, rand: () => 0.5 };
    const sounds = new DragonSounds(kit); vi.runAllTimers(); return { ctx, sounds, made };
  };
  test('makes each sound once and four voices at most', () => {
    const { sounds, made } = setup(); for (let i = 0; i < 30; i++) sounds.update(calm, ear, 0.016, i * 0.016);
    expect(made).toEqual([...DRAGON_SYNTH]); expect(sounds.count).toBe(4);
  });
  test('a roar plays once per roar, and nothing non-finite reaches the audio engine', () => {
    const { ctx, sounds } = setup(); sounds.update(calm, ear, 0.016, 0); const before = ctx.sources.length;
    sounds.update({ ...calm, roars: 1 }, ear, 0.016, 0.1); sounds.update({ ...calm, roars: 1 }, ear, 0.016, 0.2); expect(ctx.sources.length).toBe(before + 1);
    expect(() => sounds.update({ ...calm, mouth: { x: Number.NaN, y: 0, z: 0 }, breath: Number.NaN, speed: Number.NaN, flame: Number.NaN }, ear, 0.016, 0.3)).not.toThrow();
  });
  test('each wing stroke is heard once, and none while it sleeps', () => {
    const { ctx, sounds } = setup(), awake = { ...calm, asleep: 0, mouth: { x: 300, y: 0, z: 0 } }; sounds.update(awake, ear, 0.016, 0); const before = ctx.sources.length, near = { ...awake, mouth: { x: 200, y: 0, z: 0 } };
    const beats = 5, step = 0.016 * 3.4; for (let i = 1; i * step < beats * Math.PI * 2; i++) sounds.update({ ...near, wing: (i * step) % (Math.PI * 2) }, ear, 0.016, i * 0.016); expect(ctx.sources.length - before).toBe(beats);
    const still = ctx.sources.length; for (let i = 1; i < 400; i++) sounds.update({ ...near, asleep: 1, wing: (i * step) % (Math.PI * 2) }, ear, 0.016, 20 + i * 0.016); expect(ctx.sources.length).toBe(still);
  });
  test('awake and close it growls now and then, never on top of a roar', () => {
    const { ctx, sounds } = setup(), awake = { ...calm, asleep: 0 }; sounds.update(awake, ear, 0.016, 0); sounds.update({ ...awake, roars: 1 }, ear, 0.016, 0.02); const before = ctx.sources.length;
    for (let i = 0; i < 300; i++) sounds.update({ ...awake, roars: 1 }, ear, 0.016, i * 0.016); expect(ctx.sources.length).toBe(before);
    for (let i = 0; i < 1500; i++) sounds.update({ ...awake, roars: 1 }, ear, 0.016, 5 + i * 0.016); expect(ctx.sources.length - before).toBeGreaterThanOrEqual(2); expect(ctx.sources.length - before).toBeLessThanOrEqual(4);
  });
  test('fire opens with a whump, and disposing stops everything', () => {
    const { ctx, sounds } = setup(); sounds.update(calm, ear, 0.016, 0); const before = ctx.sources.length; sounds.update({ ...calm, flame: 0.4 }, ear, 0.016, 0.1); sounds.update({ ...calm, flame: 1 }, ear, 0.016, 0.2);
    expect(ctx.sources.length).toBe(before + 1); sounds.quiet(1); sounds.dispose(); expect(sounds.count).toBe(0); expect(ctx.sources.filter((s) => s.loop).every((s) => s.stopped)).toBe(true);
  });
});
