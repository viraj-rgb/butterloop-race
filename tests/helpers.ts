import { Track } from '../src/core/track.ts';
import { NEUTRAL_INPUT, type Difficulty, type SimEvent } from '../src/core/types.ts';
import { DEFAULT_CONFIG, Simulation } from '../src/sim/simulation.ts';
import type { SimCar } from '../src/sim/sim-car.ts';

/** One shared track per test file: building it is the slowest part of setup. */
export const track = new Track();

/** Internal cars of a simulation, for white-box checks. */
export const carsOf = (sim: Simulation): SimCar[] => (sim as unknown as { cars: SimCar[] }).cars;

export interface RaceStats {
  sim: Simulation;
  steps: number;
  spins: number[];
  grindSteps: number[];
  resets: number;
  carHits: number;
  wallHits: number;
  events: SimEvent[];
  maxWallOver: number;
}

/** Run a full race with the player on autopilot until every car finishes (or a time limit). */
export function runRace(difficulty: Difficulty, seed: number, laps = 3, rivals = 7, limitSeconds = 400): RaceStats {
  const sim = new Simulation(track, seed);
  sim.setup({ ...DEFAULT_CONFIG, laps, rivals, difficulty, playerColour: 0, countdown: 0.5 });
  sim.setAutopilot(true);
  sim.start();
  const cars = carsOf(sim);
  const n = cars.length;
  const spinning = new Array<boolean>(n).fill(false);
  const stats: RaceStats = {
    sim, steps: 0, spins: new Array<number>(n).fill(0), grindSteps: new Array<number>(n).fill(0),
    resets: 0, carHits: 0, wallHits: 0, events: [], maxWallOver: 0,
  };
  const limit = Math.round(limitSeconds * 120);
  for (; stats.steps < limit; stats.steps++) {
    sim.step(NEUTRAL_INPUT);
    for (let k = 0; k < n; k++) {
      const c = cars[k]!, st = c.state;
      const spin = Math.abs(c.phys.bodySlip) > 1.0 && Math.abs(st.speed) > 3;
      if (spin && !spinning[k]) stats.spins[k]!++;
      spinning[k] = spin;
      const wr = track.sample(track.wallR, st.s), wl = track.sample(track.wallL, st.s);
      if (st.d > wr - 1.3 || st.d < -wl + 1.3) stats.grindSteps[k]!++;
      stats.maxWallOver = Math.max(stats.maxWallOver, st.d - wr, -wl - st.d);
    }
    for (const e of sim.drainEvents()) {
      if (e.type === 'reset') stats.resets++;
      if (e.type === 'impact' && !e.scrape) { if (e.other === null) stats.wallHits++; else stats.carHits++; }
      if (e.type === 'finish' || e.type === 'lap' || e.type === 'countdown' || e.type === 'go') stats.events.push(e);
    }
    if (sim.state.cars.every((c) => c.finished)) break;
  }
  return stats;
}

export { NEUTRAL_INPUT };
