import { describe, expect, test } from 'vitest';
import { CARS, CAR_IDS } from '../src/core/cars.ts';
import type { CarId, EngineVoiceId } from '../src/core/cars.ts';
import { EngineCore } from '../src/audio/engine-core.ts';
import type { EngineVoiceParams } from '../src/audio/engine-core.ts';
import { workletSource } from '../src/audio/engine-voice.ts';
import { VOICES, VOICE_IDS, firingHz, voiceFor } from '../src/audio/voices.ts';
import * as synth from '../src/audio/synth-sfx.ts';
import * as ev from '../src/audio/synth-events.ts';
import * as world from '../src/audio/synth-world.ts';
import * as tunnel from '../src/audio/synth-tunnel.ts';

const SR = 48000;

interface Ctl { rpm: number; load: number; crackle?: number; limiter?: number; speed?: number }

function render(voice: EngineVoiceParams, seconds: number, ctl: Ctl | ((t: number) => Ctl), seed = 7): Float32Array {
  const core = new EngineCore(SR, voice, seed);
  const n = Math.floor(seconds * SR / 128) * 128;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i += 128) {
    const c = typeof ctl === 'function' ? ctl(i / SR) : ctl;
    core.setTargets(c.rpm, c.load, c.load, c.crackle ?? 0, c.limiter ?? 0, c.speed ?? 30);
    core.render(out, i, 128);
  }
  return out.subarray(Math.floor(0.2 * SR));
}

const full = (car: CarId): Ctl => { const v = voiceFor(car); return { rpm: v.idleRpm + 0.85 * (v.redlineRpm - v.idleRpm), load: 1, speed: 50 }; };

function rms(x: Float32Array): number { let s = 0; for (let i = 0; i < x.length; i++) s += x[i]! * x[i]!; return Math.sqrt(s / x.length); }

/** Magnitude at one frequency (Hann-windowed Goertzel). */
function goertzel(x: Float32Array, f: number): number {
  const w = 2 * Math.PI * f / SR, c = 2 * Math.cos(w), n = x.length;
  let s1 = 0, s2 = 0;
  for (let i = 0; i < n; i++) { const s = x[i]! * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / (n - 1))) + c * s1 - s2; s2 = s1; s1 = s; }
  return Math.sqrt(Math.max(0, s1 * s1 + s2 * s2 - c * s1 * s2));
}

/** Coarse spectral shape: level at 24 log-spaced frequencies (each the max over a small neighbourhood), mean removed. */
function shape(x: Float32Array): number[] {
  const out: number[] = [];
  for (let k = 0; k < 24; k++) {
    const fc = 60 * Math.pow(2, k / 3);
    let m = 0;
    for (let j = -3; j <= 3; j++) m = Math.max(m, goertzel(x, fc * Math.pow(2, j / 36)));
    out.push(20 * Math.log10(m + 1e-9));
  }
  const mean = out.reduce((a, b) => a + b, 0) / out.length;
  return out.map((d) => d - mean);
}

function brightness(x: Float32Array): number {
  let a = 0, b = 0;
  for (let i = 1; i < x.length; i++) { a += x[i]! * x[i]!; const d = x[i]! - x[i - 1]!; b += d * d; }
  return Math.sqrt(b / a) * SR / (2 * Math.PI);
}

describe('voice table', () => {
  test('every car has a voice and every voice is consistent', () => {
    for (const car of CAR_IDS) expect(VOICES[CARS[car].voice]).toBeDefined();
    for (const id of VOICE_IDS) {
      const v = VOICES[id];
      expect([4, 6, 8, 10, 12]).toContain(v.cylinders);
      expect(v.firing).toHaveLength(v.cylinders);
      expect(v.banks).toHaveLength(v.cylinders);
      expect(v.banks.every((b) => b === 0 || b === 1)).toBe(true);
      for (let k = 0; k < v.cylinders; k++) {
        expect(v.firing[k]!).toBeGreaterThanOrEqual(0);
        expect(v.firing[k]!).toBeLessThan(1);
        if (k > 0) expect(v.firing[k]!).toBeGreaterThan(v.firing[k - 1]!);
      }
      for (const [key, val] of Object.entries(v)) if (typeof val === 'number') { expect(Number.isFinite(val), `${id}.${key}`).toBe(true); expect(val, `${id}.${key}`).toBeGreaterThanOrEqual(0); }
      expect(v.trim).toBeGreaterThan(0);
      expect(v.shiftCut).toBeLessThanOrEqual(1);
    }
  });

  test('voices take idle and redline from the car', () => {
    for (const car of CAR_IDS) {
      const v = voiceFor(car);
      expect(v.idleRpm).toBe(CARS[car].idleRpm);
      expect(v.redlineRpm).toBe(CARS[car].redlineRpm);
    }
  });

  test('extras belong to the voices that should have them', () => {
    const has = (id: EngineVoiceId, k: 'turbo' | 'blower' | 'gearWhine' | 'electric' | 'antiLag' | 'bov'): boolean => VOICES[id][k] > 0;
    expect(has('turbo4', 'turbo') && has('turbo4', 'bov')).toBe(true);
    expect(has('rallyTurbo', 'antiLag') && has('rallyTurbo', 'gearWhine') && VOICES.rallyTurbo.bovFlutter > 0).toBe(true);
    expect(has('bigV8', 'blower')).toBe(true);
    expect(has('hybridV6', 'electric') && has('hybridV6', 'turbo')).toBe(true);
    expect(VOICES.hybridV6.shiftCut).toBeGreaterThan(0.5);
    expect(VOICES.v8.lope).toBeGreaterThan(0);
    for (const id of ['v10', 'v8'] as const) expect(has(id, 'turbo') || has(id, 'blower') || has(id, 'electric')).toBe(false);
  });
});

describe.each(CAR_IDS)('engine voice for %s', (car) => {
  const v = voiceFor(car);
  const x = render(v, 0.9, full(car));
  test('finite, audible, not clipping', () => {
    let bad = 0, peak = 0;
    for (let i = 0; i < x.length; i++) { if (!Number.isFinite(x[i]!)) bad++; peak = Math.max(peak, Math.abs(x[i]!)); }
    expect(bad).toBe(0);
    expect(20 * Math.log10(rms(x))).toBeGreaterThan(-40);
    expect(peak).toBeLessThan(0.9);
  });
  test('the firing frequency is rpm x cylinders / 120 (within 3%) and is a strong line', () => {
    const f = firingHz(full(car).rpm, v.cylinders);
    let best = 0, bestF = 0, all = 0;
    for (let r = 0.94; r <= 1.06; r += 0.0025) { const m = goertzel(x, f * r); if (m > best) { best = m; bestF = f * r; } }
    for (let r = 0.4; r <= 2.2; r += 0.01) all = Math.max(all, goertzel(x, f * r));
    expect(Math.abs(bestF / f - 1)).toBeLessThan(0.03);
    expect(best / all).toBeGreaterThan(0.5);
  });
});

describe('engine synth', () => {
  test('voices sound different from each other', () => {
    const shapes = CAR_IDS.map((car) => shape(render(voiceFor(car), 0.6, full(car))));
    let closest = Infinity;
    for (let a = 0; a < shapes.length; a++) for (let b = a + 1; b < shapes.length; b++) {
      let s = 0;
      for (let k = 0; k < shapes[a]!.length; k++) s += (shapes[a]![k]! - shapes[b]![k]!) ** 2;
      closest = Math.min(closest, Math.sqrt(s / shapes[a]!.length));
    }
    expect(closest).toBeGreaterThan(2.5);
  });

  test('louder and brighter with load, brighter with rpm', () => {
    const v = voiceFor('sports');
    const off = render(v, 0.7, { rpm: 5000, load: 0 }), on = render(v, 0.7, { rpm: 5000, load: 1 });
    expect(rms(on)).toBeGreaterThan(rms(off) * 2);
    expect(brightness(on)).toBeGreaterThan(brightness(off));
    expect(brightness(render(v, 0.7, { rpm: 8000, load: 1 }))).toBeGreaterThan(brightness(render(v, 0.7, { rpm: 2000, load: 1 })));
  });

  test('NaN and Infinity targets are ignored', () => {
    const core = new EngineCore(SR, voiceFor('rally'), 1);
    const out = new Float32Array(1024);
    core.setTargets(NaN, Infinity, -Infinity, NaN, NaN, NaN);
    core.render(out, 0, 1024);
    core.pop(NaN);
    core.render(out, 0, 1024);
    expect(out.every(Number.isFinite)).toBe(true);
  });

  test('limiter stutter modulates the level', () => {
    const v = voiceFor('sports');
    const x = render(v, 1.2, { rpm: v.redlineRpm - 50, load: 1, limiter: 1 });
    const block = Math.floor(SR / 120), env: number[] = [];
    for (let i = 0; i + block <= x.length; i += block) env.push(rms(x.subarray(i, i + block)));
    expect(Math.max(...env) / Math.min(...env)).toBeGreaterThan(2);
  });

  test('anti-lag bangs off throttle make the rally car spiky', () => {
    const v = voiceFor('rally'), rpm = v.idleRpm + 0.6 * (v.redlineRpm - v.idleRpm);
    // Spread of 10 ms block levels: bangs make some blocks far louder than the rest.
    const spread = (x: Float32Array): number => {
      const lv: number[] = [];
      for (let i = 0; i + 480 <= x.length; i += 480) lv.push(20 * Math.log10(rms(x.subarray(i, i + 480)) + 1e-9));
      return Math.max(...lv) - Math.min(...lv);
    };
    expect(spread(render(v, 1.2, { rpm, load: 0 }))).toBeGreaterThan(spread(render({ ...v, antiLag: 0 }, 1.2, { rpm, load: 0 })) + 6);
  });

  test('a rpm drop at a gear shift produces no click', () => {
    const v = voiceFor('sports');
    const x = render(v, 1, (t) => ({ rpm: t < 0.5 ? 8300 : 6000, load: t < 0.5 || t > 0.58 ? 1 : 0.05 }), 3);
    const at = (s: number): number => Math.floor((s - 0.2) * SR);
    let before = 0, around = 0;
    for (let i = at(0.25); i < at(0.48); i++) before = Math.max(before, Math.abs(x[i]! - x[i - 1]!));
    for (let i = at(0.49); i < at(0.65); i++) around = Math.max(around, Math.abs(x[i]! - x[i - 1]!));
    expect(around).toBeLessThan(before * 1.5);
  });

  test('the worklet source is self-contained, evaluates and swaps voices', () => {
    const src = workletSource();
    expect(src).toContain('registerProcessor');
    const registered: Array<[string, new (o: unknown) => { port: { onmessage: ((e: { data: unknown }) => void) | null }; process(i: unknown, o: Float32Array[][], p: Record<string, Float32Array>): boolean }]> = [];
    const fn = new Function('AudioWorkletProcessor', 'registerProcessor', 'sampleRate', src);
    fn(class { port = { onmessage: null }; }, (name: string, cls: never) => registered.push([name, cls]), 48000);
    expect(registered.map((r) => r[0])).toEqual(['dragon-pass-engine']);
    const Proc = registered[0]![1];
    const p = new Proc({ processorOptions: { voice: voiceFor('formula'), seed: 3 } });
    const out = [[new Float32Array(128)]];
    const params = { rpm: new Float32Array([9000]), throttle: new Float32Array([1]), load: new Float32Array([1]), crackle: new Float32Array([0]), limiter: new Float32Array([0]), speed: new Float32Array([40]) };
    for (let i = 0; i < 20; i++) p.process([], out, params);
    p.port.onmessage?.({ data: { type: 'voice', voice: voiceFor('monster') } });
    let peak = 0;
    for (let i = 0; i < 40; i++) { p.process([], out, params); for (const s of out[0]![0]!) { expect(Number.isFinite(s)).toBe(true); peak = Math.max(peak, Math.abs(s)); } }
    expect(peak).toBeGreaterThan(0.01);
  });
});

describe('generated sounds', () => {
  test('all generated buffers are finite, non-silent and under full scale', () => {
    const all = [
      synth.beep(SR), synth.goTone(SR), synth.lapChime(SR), synth.flourish(SR), synth.placeTick(SR, true), synth.placeTick(SR, false),
      synth.uiSound(SR, 'move'), synth.uiSound(SR, 'select'), synth.uiSound(SR, 'back'), synth.uiSound(SR, 'start'),
      synth.shiftThunk(SR, 1), synth.backfirePop(SR, 2), synth.landThud(SR), synth.noiseLoop(SR, 2, 3), synth.kerbLoop(SR, 4), tunnel.stoneTunnelImpulse(SR, 5),
      ev.smash(SR, 1, 'crunch'), ev.smash(SR, 2, 'glass'), ev.smash(SR, 3, 'burst'), ev.stonePing(SR, 4), ev.creak(SR, 5), ev.boom(SR), ev.starter(SR, 6),
      ev.driftChime(SR, 0), ev.driftChime(SR, 2), ev.driftLost(SR), ev.multTick(SR),
      world.shipHorn(SR, 1), world.stadiumHorn(SR, 2), world.hallImpulse(SR, 3),
    ];
    for (const chs of all) {
      let peak = 0, bad = 0;
      for (const ch of chs) for (const v of ch) { if (!Number.isFinite(v)) bad++; peak = Math.max(peak, Math.abs(v)); }
      expect(bad).toBe(0);
      expect(peak).toBeGreaterThan(0.1);
      expect(peak).toBeLessThanOrEqual(0.9);
    }
  });

  test('smash variants differ', () => {
    const a = ev.smash(SR, 1, 'crunch')[0]!, b = ev.smash(SR, 1, 'glass')[0]!, c = ev.smash(SR, 1, 'burst')[0]!;
    const hi = (x: Float32Array): number => brightness(x);
    expect(hi(b)).toBeGreaterThan(hi(a));
    expect(Math.abs(hi(c) - hi(a)) + Math.abs(hi(c) - hi(b))).toBeGreaterThan(200);
  });

  test('ambience loops are seamless and finite', () => {
    const loops = [world.rainLoop(SR, 1, 2), world.harbourHum(SR, 2, 2), world.paMurmur(SR, 3, 3), world.windLoop(SR, 4, 2, 0.8, 0.5), world.insectsLoop(SR, 5, 2), synth.noiseLoop(SR, 2, 3)];
    for (const chs of loops) for (const x of chs) {
      let maxStep = 0, bad = 0;
      for (let i = 1; i < x.length; i++) { if (!Number.isFinite(x[i]!)) bad++; maxStep = Math.max(maxStep, Math.abs(x[i]! - x[i - 1]!)); }
      expect(bad).toBe(0);
      expect(Math.abs(x[0]! - x[x.length - 1]!)).toBeLessThanOrEqual(maxStep);
      expect(rms(x)).toBeGreaterThan(0.005);
    }
  });
});
