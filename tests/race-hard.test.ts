import { describe, it } from 'vitest';
import { checkRace } from './race-shared.ts';

describe('full 3-lap race, 7 rivals, hard', () => {
  for (const seed of [1, 2, 3]) {
    it(`seed ${seed}: everyone finishes cleanly in plausible time`, () => checkRace('hard', seed), 60000);
  }
});
