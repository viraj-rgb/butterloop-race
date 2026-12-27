import { describe, expect, it } from 'vitest';
import { MAP_AUDIO } from '../src/audio/map-audio.ts';
import { surfaceMix } from '../src/audio/surface-mix.ts';
import { rainOnCar, thunder } from '../src/audio/synth-weather.ts';
import { weatherAudio, worldFiles } from '../src/audio/weather-audio.ts';
import { NATIVE, TIME_IDS, WEATHER_IDS } from '../src/core/conditions.ts';
import { MAP_IDS } from '../src/core/modes.ts';
import { strikeLevel } from '../src/render/storm.ts';

const wheel = (surface: string, slide = 0) => ({ surface, slide }) as never;
const on = (surface: string, slide = 0, speed = 40) => ({ speed, airborne: false, wheels: [0, 1, 2, 3].map(() => wheel(surface, slide)) }) as never;

describe('weather in the mix', () => {
  it('leaves a place alone in its own conditions, and always under a roof', () => {
    for (const map of MAP_IDS) { const w = weatherAudio(map, NATIVE[map]); expect(w.layers).toBe(MAP_AUDIO[map].layers); expect(w.storm).toBe(false); }
    expect(weatherAudio('arena', { time: 'day', weather: 'rain' }).layers).toBe(MAP_AUDIO.arena.layers);
  });

  it('rains, thunders and drums on the car only when rain falls', () => {
    for (const map of MAP_IDS) for (const time of TIME_IDS) for (const weather of WEATHER_IDS) {
      if (map === 'arena' || (time === NATIVE[map].time && weather === NATIVE[map].weather)) continue;
      const w = weatherAudio(map, { time, weather }), at = `${map} ${time} ${weather}`;
      expect((w.layers.rain ?? 0) > 0 && (w.layers.rainCar ?? 0) > 0, at).toBe(weather === 'rain'); expect(w.storm, at).toBe(weather === 'rain');
      for (const v of Object.values(w.layers)) { expect(v, at).toBeGreaterThan(0); expect(v, at).toBeLessThan(0.5); }
      const files = worldFiles(map, { time, weather }).map((a) => a.id); expect(files.includes('thunder_1'), at).toBe(weather === 'rain');
      if (weather === 'snow') { expect(files).toContain('amb_breeze'); expect(w.echo.level).toBeLessThan(MAP_AUDIO[map].echo.level); }
    }
  });

  it('quietens the birds in bad weather and at night', () => {
    const birds = (weather: 'clear' | 'rain' | 'snow' | 'fog', time: 'day' | 'night' = 'day') => weatherAudio('dragon', { time, weather }).layers.birds ?? 0;
    expect(birds('rain')).toBeLessThan(birds('clear') / 3); expect(birds('snow')).toBeLessThan(birds('rain')); expect(birds('fog')).toBeLessThan(birds('clear')); expect(birds('clear', 'night')).toBe(0);
  });

  it('gives the tyres water, mud or snow', () => {
    const dry = surfaceMix(on('road', 0.9), 'sports', 'ring'), wet = surfaceMix(on('road', 0.9), 'sports', 'ring', 'wet'), snow = surfaceMix(on('road', 0.9), 'sports', 'ring', 'snow');
    expect(dry.hiss).toBe(0); expect(wet.hiss).toBeGreaterThan(0.5); expect(wet.squeal).toBeLessThan(dry.squeal); expect(snow.squeal).toBeLessThan(wet.squeal); expect(snow.hiss).toBe(0); expect(snow.gravel).toBeGreaterThan(0.2); expect(snow.dirtSlide).toBeGreaterThan(0.3);
    expect(surfaceMix(on('road'), 'drift', 'docks').hiss).toBeGreaterThan(0.5); expect(surfaceMix(on('road'), 'drift', 'docks', 'dry').hiss).toBe(0);
    const dirt = surfaceMix(on('dirt', 0.5), 'rally', 'mesa'), mud = surfaceMix(on('dirt', 0.5), 'rally', 'mesa', 'wet');
    expect(mud.gravelCut).toBeLessThan(dirt.gravelCut); expect(mud.pings).toBeLessThan(dirt.pings);
  });
});

describe('lightning', () => {
  it('is dark before and after, never brighter than 1, and pulses at most twice', () => {
    const v = Array.from({ length: 101 }, (_, i) => strikeLevel(i / 100)); expect(strikeLevel(-1)).toBe(0); expect(v[100]).toBe(0); expect(Math.max(...v)).toBeLessThanOrEqual(1); expect(Math.max(...v)).toBeGreaterThan(0.6);
    expect(v.filter((x, i) => i > 0 && i < 100 && x > v[i - 1]! && x >= v[i + 1]! && x > 0.1).length).toBeLessThanOrEqual(2);
  });
});

describe('synthesised weather', () => {
  const peak = (x: Float32Array): number => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0), rms = (x: Float32Array, a = 0, b = x.length): number => Math.sqrt(x.subarray(a, b).reduce((s, v) => s + v * v, 0) / Math.max(1, b - a));
  it('makes finite, level, repeatable sound', () => {
    for (const make of [() => rainOnCar(16000, 5, 2), () => thunder(16000, 11, 4)]) {
      const [l, r] = make() as [Float32Array, Float32Array]; expect(l.every(Number.isFinite) && r.every(Number.isFinite)).toBe(true);
      expect(Math.max(peak(l), peak(r))).toBeLessThan(0.75); expect(rms(l)).toBeGreaterThan(0.02); expect(make()[0]).toEqual(l); expect(r).not.toEqual(l);
    }
  });
  it('lets thunder rise without a crack and fade to nothing', () => {
    const [x] = thunder(16000, 11, 6) as [Float32Array]; expect(rms(x, 0, 400)).toBeLessThan(rms(x) * 0.5); expect(rms(x, x.length - 800)).toBeLessThan(0.02);
  });
});
