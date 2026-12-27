import { describe, it } from 'vitest';
import { checkRace } from './race-shared.ts';

describe('full 3-lap race, 7 rivals, easy', () => {
  for (const seed of [1, 2, 3]) {
    it(`seed ${seed}: everyone finishes cleanly in plausible time`, () => checkRace('easy', seed), 60000);
  }
});
