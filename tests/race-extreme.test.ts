import { describe, expect, it } from 'vitest';
import { sanitizeSave } from '../src/core/save.ts';
import { DIFFICULTY_PACE } from '../src/sim/drivers.ts';
import { DEFAULT_CONFIG, Simulation } from '../src/sim/simulation.ts';
import { fitConfig } from '../src/ui/flow.ts';
import { runRace, track } from './helpers.ts';
import { checkRace } from './race-shared.ts';

describe('extreme', () => {
  for (const seed of [1, 2, 3]) {
    it(`seed ${seed}: everyone finishes cleanly in plausible time`, () => checkRace('extreme', seed), 60000);
  }

  it('beats hard by several seconds a lap', () => {
    const run = (difficulty: 'hard' | 'extreme'): number => {
      const { sim } = runRace(difficulty, 4, 1, 5);
      return Math.min(...sim.state.cars.slice(1).map((c) => c.finishTime));
    };
    expect(run('hard') - run('extreme')).toBeGreaterThan(3);
  }, 60000);

  it('never waits for the player', () => {
    expect(DIFFICULTY_PACE.extreme.ease).toBe(0);
    expect(DIFFICULTY_PACE.hard.ease).toBeGreaterThan(0);
  });

  it('survives the menu, the saved game and the start of a race', () => {
    expect(fitConfig({ mode: 'race', difficulty: 'extreme' }).difficulty).toBe('extreme');
    expect(sanitizeSave({ version: 2, config: { mode: 'race', map: 'dragon', car: 'sports', laps: 3, rivals: 7, difficulty: 'extreme' } }).config.difficulty).toBe('extreme');
    const sim = new Simulation(track, 1); sim.setup({ ...DEFAULT_CONFIG, difficulty: 'extreme' });
    expect(sim.state.config.difficulty).toBe('extreme');
  });
});
