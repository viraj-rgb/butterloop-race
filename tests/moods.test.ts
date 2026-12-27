import { describe, expect, it } from 'vitest';
import { isIndoor, NATIVE, TIME_IDS, WEATHER_IDS } from '../src/core/conditions.ts';
import { MAP_IDS } from '../src/core/modes.ts';
import { conditions, mood, moodFor, setMood, SUN_DIRECTION, weatherDefines } from '../src/render/environment.ts';
import { photoOf } from '../src/render/moods.ts';

const ALL = MAP_IDS.flatMap((map) => TIME_IDS.flatMap((time) => WEATHER_IDS.map((weather) => ({ map, time, weather }))));
const numbers = (v: unknown): number[] => (typeof v === 'number' ? [v] : Array.isArray(v) ? v.flatMap(numbers) : v && typeof v === 'object' ? Object.values(v).flatMap(numbers) : []);

describe('moods', () => {
  it('has finite, sane light for every place, hour and weather', () => {
    for (const { map, time, weather } of ALL) {
      const m = moodFor(map, { time, weather }), at = `${map} ${time} ${weather}`;
      const values = numbers(m);
      expect(values.length, at).toBeGreaterThan(15);
      expect(values.every(Number.isFinite), at).toBe(true);
      expect(m.elevation, at).toBeGreaterThan(5); // shadows stay finite
      expect(m.exposure, at).toBeGreaterThan(0.5); expect(m.exposure, at).toBeLessThan(2);
      expect(m.hazeDensity, at).toBeGreaterThan(0); expect(m.hazeHeight, at).toBeGreaterThan(0);
    }
  });

  it('gives each place its own untouched mood in the conditions it was made for', () => {
    for (const map of MAP_IDS) {
      const own = moodFor(map, NATIVE[map]);
      expect(moodFor(map, { ...NATIVE[map] })).toBe(own);
      expect(own.lamps, map).toBeUndefined(); expect(own.rain ?? 0).toBe(0); expect(own.snow ?? 0).toBe(0);
    }
  });

  it('lets no weather under a roof', () => {
    for (const map of MAP_IDS.filter(isIndoor)) for (const time of TIME_IDS) for (const weather of WEATHER_IDS) expect(moodFor(map, { time, weather })).toBe(moodFor(map, NATIVE[map]));
  });

  it('rains only in rain, snows only in snow, and wets the road only when it rains', () => {
    for (const { map, time, weather } of ALL) {
      if (isIndoor(map) || (time === NATIVE[map].time && weather === NATIVE[map].weather)) continue;
      const m = moodFor(map, { time, weather }), at = `${map} ${time} ${weather}`;
      expect((m.rain ?? 0) > 0, at).toBe(weather === 'rain'); expect((m.snow ?? 0) > 0, at).toBe(weather === 'snow');
      expect(m.wet > 0, at).toBe(weather === 'rain'); expect((m.lamps ?? 0) >= 0.4, at).toBe(time === 'night' || weather !== 'clear');
    }
  });

  it('only asks for photographed skies that already ship with a place', () => {
    const shipped = new Set(MAP_IDS.map((map) => photoOf(moodFor(map, NATIVE[map]))?.file));
    for (const { map, time, weather } of ALL) { const p = photoOf(moodFor(map, { time, weather })); if (p) expect(shipped.has(p.file), p.file).toBe(true); }
  });

  it('switches everything together and back again', () => {
    setMood('ring'); const before = SUN_DIRECTION.toArray(), sun = mood.sunPower;
    expect(weatherDefines).toBe('');
    setMood('ring', { time: 'night', weather: 'snow' });
    expect(conditions).toEqual({ time: 'night', weather: 'snow' }); expect(weatherDefines).toContain('SNOWY');
    setMood('ring', { time: 'dawn', weather: 'rain' }); expect(weatherDefines).toContain('SOAKED');
    setMood('ring'); expect(SUN_DIRECTION.toArray()).toEqual(before); expect(mood.sunPower).toBe(sun); expect(weatherDefines).toBe('');
  });
});
