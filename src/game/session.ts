import { recordLap, recordRace } from '../core/save.ts';
import type { ResultRow, SaveData, SimEvent } from '../core/types.ts';
import type { Simulation } from '../sim/simulation.ts';

export interface Outcome { save: SaveData; rows: ResultRow[]; newBestLap: boolean; newBestTime: boolean; newBestScore: boolean; place: number }

/** Watches one race for the player's finish and works out what is worth saving. */
export class RaceSession {
  private bestLap: number | null = null; private finishedAt: number | null = null; private done = false;
  private readonly sim: Simulation; private readonly delay: number;
  private readonly records: boolean;
  /** `records` is false for races whose times do not count, such as those with evened-out cars. */
  constructor(sim: Simulation, delay: number, records = true) { this.sim = sim; this.delay = delay; this.records = records; }

  get playerFinished(): boolean { return this.finishedAt !== null; }

  observe(events: readonly SimEvent[]): void {
    const me = this.sim.state.player.id;
    for (const e of events) {
      if (e.type === 'lap' && e.car === me) this.bestLap = this.bestLap === null ? e.time : Math.min(this.bestLap, e.time);
      // A quarter mile counts as the best lap of the strip. Red lights do not count.
      if (e.type === 'dragrun') { const s = e.run.slips.find((x) => x.car === me); if (s && !s.red && s.et !== null) this.bestLap = this.bestLap === null ? s.et : Math.min(this.bestLap, s.et); }
      if (e.type === 'finish' && e.car === me) this.finishedAt = this.sim.state.clock;
    }
  }
  /** Leaving early still keeps a record lap. */
  abandon(save: SaveData): SaveData {
    if (this.done || !this.records || this.bestLap === null) return save;
    const { mode, map, car, weather } = this.sim.state.config;
    this.done = true; return recordLap(save, mode, map, car, this.bestLap, weather);
  }
  /** Returns the outcome exactly once, a moment after the flag. */
  settle(save: SaveData): Outcome | null {
    if (this.done || this.finishedAt === null || this.sim.state.clock < this.finishedAt + this.delay) return null;
    this.done = true;
    const { config, player } = this.sim.state, rows = this.sim.results(), row = rows.find((r) => r.isPlayer), place = row?.place ?? player.place;
    if (!this.records) return { save: { ...save, races: save.races + 1 }, rows, place, newBestLap: false, newBestTime: false, newBestScore: false };
    const { mode, map, car, laps, rivals, weather } = config;
    const r = recordRace(save, { mode, map, car, weather, laps, rivals, place, time: row && !row.estimated ? row.time : null, bestLap: this.bestLap, score: row?.score ?? 0 });
    return { ...r, rows, place };
  }
}
