import { describe, expect, it } from 'vitest';
import { CARS } from '../src/core/cars.ts';
import { DRIFT_MEDALS, driftMedal, MAPS, MODE_IDS, MODES } from '../src/core/modes.ts';
import { defaultSave } from '../src/core/save.ts';
import type { Best } from '../src/core/types.ts';
import {
  describeConfig, fitConfig, lapLines, medalProgress, nextStep, offersDifficulty, positionGaps, prevStep,
  quickRace, raceConfig, RACE_COUNTDOWN, recordCount, recordRows, setupSteps, withMode,
} from '../src/ui/flow.ts';

describe('setup steps', () => {
  it('skips the place step when a mode has one place', () => {
    expect(setupSteps('race')).toEqual(['mode', 'place', 'car', 'race']);
    expect(setupSteps('monster')).toEqual(['mode', 'car', 'race']);
    expect(setupSteps('grandprix')).toEqual(['mode', 'car', 'race']);
    expect(setupSteps('rally')).toEqual(['mode', 'car', 'race']);
  });

  it('walks forward and back through the steps', () => {
    expect(nextStep('race', 'mode')).toBe('place');
    expect(nextStep('monster', 'mode')).toBe('car');
    expect(nextStep('race', 'race')).toBeNull();
    expect(prevStep('monster', 'car')).toBe('mode');
    expect(prevStep('race', 'mode')).toBeNull();
  });

  it('offers difficulty only where there are rivals', () => {
    expect(offersDifficulty('race')).toBe(true);
    expect(offersDifficulty('drift')).toBe(false);
    expect(offersDifficulty('trial')).toBe(false);
  });
});

describe('allowed options per mode', () => {
  it('repairs every combination into one the mode allows', () => {
    for (const mode of MODE_IDS) {
      const m = MODES[mode];
      for (const map of Object.keys(MAPS) as (keyof typeof MAPS)[]) {
        for (const car of Object.keys(CARS) as (keyof typeof CARS)[]) {
          const c = fitConfig({ mode, map, car, laps: 99, rivals: 99, difficulty: 'hard' });
          expect(m.maps).toContain(c.map);
          expect(m.cars).toContain(c.car);
          expect(m.laps).toContain(c.laps);
          expect(m.rivals).toContain(c.rivals);
          expect(c.difficulty).toBe('hard');
        }
      }
    }
  });

  it('keeps choices that still fit when the mode changes', () => {
    const base = fitConfig({ mode: 'race', map: 'docks', car: 'drift', laps: 3, rivals: 7, difficulty: 'easy' });
    const drift = withMode(base, 'drift');
    expect(drift).toMatchObject({ mode: 'drift', map: 'docks', car: 'drift', laps: 3, rivals: 0, difficulty: 'easy' });
    const monster = withMode(base, 'monster');
    // Three laps is still allowed in the arena, so it is kept; rivals reset to the mode's default.
    expect(monster).toMatchObject({ mode: 'monster', map: 'arena', car: 'monster', laps: 3, rivals: MODES.monster.defaultRivals });
    expect(withMode({ ...base, laps: 1 }, 'monster').laps).toBe(MODES.monster.defaultLaps);
    expect(withMode(base, 'race')).toBe(base);
  });

  it('falls back to defaults for unknown values', () => {
    const c = fitConfig({ mode: 'nope' as never, difficulty: 'insane' as never });
    expect(c.mode).toBe('race');
    expect(c.difficulty).toBe('medium');
  });
});

describe('quick race', () => {
  it('repeats the last setup with the saved finish and the standard countdown', () => {
    const save = { ...defaultSave(), config: { mode: 'drift' as const, map: 'dragon' as const, car: 'vintage' as const, laps: 3, rivals: 0, difficulty: 'medium' as const, time: 'night' as const, weather: 'rain' as const } };
    save.colours = { ...save.colours, vintage: 5 };
    expect(quickRace(save)).toEqual({ mode: 'drift', map: 'dragon', car: 'vintage', laps: 3, rivals: 0, difficulty: 'medium', time: 'night', weather: 'rain', playerColour: 5, countdown: RACE_COUNTDOWN });
  });

  it('repairs a stale setup and a bad colour', () => {
    const save = { ...defaultSave(), config: { mode: 'grandprix' as const, map: 'dragon' as const, car: 'sports' as const, laps: 7, rivals: 2, difficulty: 'easy' as const, time: 'day' as const, weather: 'clear' as const } };
    const c = raceConfig(save.config, { ...save.colours, formula: 42 });
    expect(c).toMatchObject({ map: 'ring', car: 'formula', laps: MODES.grandprix.defaultLaps, rivals: MODES.grandprix.defaultRivals, playerColour: 0 });
  });

  it('describes the setup in plain words', () => {
    expect(describeConfig(fitConfig({ mode: 'race', map: 'dragon', car: 'sports', laps: 2, rivals: 5 }))).toBe('Street race, Dragon Pass, Ryu GT, 2 laps, 5 rivals');
    expect(describeConfig(fitConfig({ mode: 'trial', map: 'mesa', car: 'rally', laps: 3 }))).toBe('Time trial, Red Mesa, Yama B4, 3 laps');
  });
});

describe('medal progress', () => {
  it('has no medals where the map has none', () => {
    expect(medalProgress('ring', 2, 50000)).toBeNull();
  });

  // Targets come from the game rules, which are still being tuned.
  const d = DRIFT_MEDALS.docks!, g = DRIFT_MEDALS.dragon!;

  it('counts towards bronze, then silver, then gold, scaled by laps', () => {
    const none = medalProgress('docks', 2, 1000)!;
    expect(none).toMatchObject({ medal: null, next: 'bronze', need: d.bronze * 2 - 1000 });
    expect(none.fraction).toBeCloseTo(1000 / (d.gold * 2));
    expect(none.bronzeAt).toBeCloseTo(d.bronze / d.gold);
    expect(none.silverAt).toBeCloseTo(d.silver / d.gold);
    expect(medalProgress('docks', 2, d.bronze * 2)).toMatchObject({ medal: 'bronze', next: 'silver', need: (d.silver - d.bronze) * 2 });
    expect(medalProgress('docks', 2, d.gold * 2 - 0.8)).toMatchObject({ medal: 'silver', next: 'gold', need: 1 });
    expect(medalProgress('docks', 2, d.gold * 4)).toMatchObject({ medal: 'gold', next: null, need: 0, fraction: 1 });
  });

  it('agrees with the game rules on which medal is held', () => {
    for (const s of [0, g.bronze, g.silver - 1, g.silver, g.gold * 3, g.gold * 3 + 1]) expect(medalProgress('dragon', 3, s)!.medal).toBe(driftMedal('dragon', 3, s));
  });

  it('treats bad scores as zero', () => {
    expect(medalProgress('dragon', 1, Number.NaN)).toMatchObject({ medal: null, need: g.bronze, fraction: 0 });
    expect(medalProgress('dragon', 0, -10)).toMatchObject({ medal: null, need: g.bronze });
  });
});

describe('records', () => {
  const best: Record<string, Best> = {
    'race|ring|formula': { lap: 64.9, time: { '3': 200.1, '1': 66 }, score: {} },
    'race|dragon|sports': { lap: 83.4, time: {}, score: {} },
    'race|docks|drift': { lap: null, time: {}, score: {} },
    'drift|docks|drift': { lap: null, time: {}, score: { '2': 31840 } },
  };

  it('lists records in menu order and skips empty entries', () => {
    const rows = recordRows(best, 'race');
    expect(rows.map((r) => `${r.map}|${r.car}`)).toEqual(['dragon|sports', 'ring|formula']);
    expect(rows[1]!.times).toEqual([[1, 66], [3, 200.1]]);
    expect(recordCount(best, 'drift')).toBe(1);
    expect(recordRows(best, 'trial')).toEqual([]);
  });
});

describe('results', () => {
  it('compares each lap with the best lap of the race', () => {
    const lines = lapLines([84.2, 82.9, 83.5]);
    expect(lines.map((l) => l.best)).toEqual([false, true, false]);
    expect(lines[0]!.delta).toBeCloseTo(1.3);
    expect(lapLines([])).toEqual([]);
  });

  it('gives gaps to the winner', () => {
    const g = positionGaps([250, 251.2, 255]);
    expect(g[0]).toBeNull();
    expect(g[1]).toBeCloseTo(1.2);
    expect(g[2]).toBeCloseTo(5);
  });
});
