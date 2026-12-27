import { expect } from 'vitest';
import type { Difficulty } from '../src/core/types.ts';
import { runRace, track } from './helpers.ts';

/** Expected rival lap time window per difficulty, seconds (flying laps). */
export const LAP_WINDOW: Record<Difficulty, [number, number]> = { easy: [88, 102], medium: [80, 92], hard: [77, 88], extreme: [71, 86] };

export function checkRace(difficulty: Difficulty, seed: number): void {
  const r = runRace(difficulty, seed);
  const cars = r.sim.state.cars;
  // Everyone finishes, in plausible time.
  expect(cars.every((c) => c.finished)).toBe(true);
  expect(r.sim.state.clock).toBeLessThan(330);
  // These races run on the dragon's map, so the last lap had fire in it.
  expect(r.sim.state.fire).not.toBeNull();
  const [lo, hi] = LAP_WINDOW[difficulty];
  for (const c of cars) {
    expect(c.lapTimes).toHaveLength(3);
    for (const t of c.lapTimes.slice(1)) {
      // The player's car is on autopilot here, which has its own pace.
      if (!c.isPlayer) expect(t).toBeGreaterThan(lo);
      expect(t).toBeLessThan(hi);
    }
  }
  // Places are a permutation 1..8 matching finish order.
  const places = cars.map((c) => c.place).sort((a, b) => a - b);
  expect(places).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  const byTime = [...cars].sort((a, b) => a.finishTime - b.finishTime).map((c) => c.place);
  expect(byTime).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  // No AI gets stuck, spins repeatedly or grinds along the walls.
  expect(r.resets).toBe(0);
  for (const s of r.spins) expect(s).toBeLessThanOrEqual(1);
  for (const g of r.grindSteps) expect(g / r.steps).toBeLessThan(0.02);
  expect(r.maxWallOver).toBeLessThanOrEqual(0);
  void track;
}
