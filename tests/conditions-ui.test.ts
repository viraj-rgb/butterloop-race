import { describe, expect, it } from 'vitest';
import { NATIVE, TIME_IDS, WEATHER_IDS } from '../src/core/conditions.ts';
import { MAP_IDS, MAPS } from '../src/core/modes.ts';
import { gripLine, gripLoss, groundLabel, hourLabel, offersConditions, weatherOptions } from '../src/ui/conditions-copy.ts';
import { describeConfig, fitConfig, recordRows, withMode, withPlace } from '../src/ui/flow.ts';

describe('time and weather in the setup', () => {
  const night = fitConfig({ mode: 'race', map: 'dragon', time: 'night', weather: 'snow' });

  it('keeps the choice while the place stays', () => {
    expect(night).toMatchObject({ time: 'night', weather: 'snow' });
    expect(withPlace(night, 'dragon')).toMatchObject({ map: 'dragon', time: 'night', weather: 'snow' });
    expect(fitConfig({ ...night, laps: 3 })).toMatchObject({ time: 'night', weather: 'snow' });
    expect(withMode(night, 'trial')).toMatchObject({ map: 'dragon', time: 'night', weather: 'snow' });
  });

  it('starts another place in its own conditions', () => {
    for (const map of ['docks', 'ring'] as const) expect(withPlace(night, map)).toMatchObject({ map, ...NATIVE[map] });
    expect(withMode(night, 'grandprix')).toMatchObject({ map: 'ring', ...NATIVE.ring });
    expect(withMode(night, 'monster')).toMatchObject({ map: 'arena', ...NATIVE.arena });
  });

  it('offers no weather under a roof', () => { expect(MAP_IDS.filter((m) => !offersConditions(m))).toEqual(['arena']); });

  it('names conditions in the summary only when they were changed', () => {
    expect(describeConfig(night)).toContain('Dragon Pass, snowy night,');
    expect(describeConfig(withPlace(night, 'ring'))).not.toMatch(/noon|day|clear/i);
  });
});

describe('what the interface says about the weather', () => {
  it('uses the place\'s own words at home and plain ones elsewhere', () => {
    for (const map of MAP_IDS) { expect(hourLabel(map, NATIVE[map])).toBe(MAPS[map].time); expect(groundLabel(map, NATIVE[map].weather)).toBe(MAPS[map].surface); }
    expect(hourLabel('docks', { time: 'day', weather: 'clear' })).toBe('Clear day');
    expect(groundLabel('docks', 'clear')).toBe('Asphalt'); expect(groundLabel('mesa', 'rain')).toBe('Mud'); expect(groundLabel('ring', 'snow')).toBe('Snow on asphalt');
  });

  it('says how much grip is left, measured against a dry road', () => {
    expect(gripLoss('ring', 'rain')).toBe(12); expect(gripLoss('docks', 'rain')).toBe(12); expect(gripLoss('docks', 'clear')).toBe(0);
    expect(gripLoss('ring', 'snow')).toBe(30); expect(gripLoss('mesa', 'snow')).toBe(18);
    for (const map of MAP_IDS) for (const w of WEATHER_IDS) expect(gripLine(map, w)).toMatch(/grip/);
  });

  it('is honest that nothing falls on the docks\' own night', () => {
    const at = (t: typeof TIME_IDS[number]): string => weatherOptions('docks', t).find((o) => o.value === 'rain')!.label;
    expect(at('night')).toBe('After rain'); expect(at('dawn')).toBe('Rain');
  });
});

describe('records by surface', () => {
  it('lists wet and snow records beside the place\'s own', () => {
    const b = (lap: number) => ({ lap, time: {}, score: {} });
    const rows = recordRows({ 'trial|ring|sports': b(80), 'trial|ring|sports|snow': b(99), 'trial|ring|sports|wet': b(88), 'trial|docks|sports|dry': b(70) }, 'trial');
    expect(rows.map((r) => [r.map, r.surface, r.lap])).toEqual([['docks', 'dry', 70], ['ring', null, 80], ['ring', 'wet', 88], ['ring', 'snow', 99]]);
  });
});
