import type { CarState, RaceState } from '../core/types.ts';
import { LapTrace } from './format.ts';

/**
 * How quick everybody is: sectors, laps and the live difference to the player's best lap.
 * Worked out from where the cars are, so it needs nothing from the simulation. No DOM.
 */

/** Fastest of the race, own best, slower than that, or nothing to compare with yet. */
export type Pace = 'best' | 'own' | 'slow' | 'none';
export interface Split { /** Seconds, NaN until driven. */ time: number; pace: Pace; /** Against the player's best before it, NaN when there was none. */ delta: number }
export const SECTORS = 3;

const blank = (): Split => ({ time: Number.NaN, pace: 'none', delta: Number.NaN });
interface Running { laps: number; sector: number; splitAt: number; /** False until the car has been seen near the line, so a lap joined halfway is not timed in parts. */ whole: boolean }

export class PaceBook {
  /** The player's sectors of the lap under way, and those of the lap before. */
  now: Split[] = [blank(), blank(), blank()]; before: Split[] = [blank(), blank(), blank()];
  /** Sector the player is in, 0 to 2, and how far through it, 0 to 1. */
  sector = 0; through = 0;
  /** The player's newest full lap. */
  lap: Split = blank();
  /** Quickest lap of the player and of anybody in this race, seconds. */
  own = Infinity; best = Infinity;
  /** Live seconds against the best lap of this race: negative is ahead. NaN without one to compare with. */
  delta = Number.NaN;
  /** Goes up by one whenever the player ends a sector or a lap. */
  sectorCount = 0; lapCount = 0;

  private length = 0; private trace: LapTrace | null = null;
  private readonly running: Running[] = [];
  private readonly ownSector = [Infinity, Infinity, Infinity]; private readonly bestSector = [Infinity, Infinity, Infinity];

  setTrack(length: number): void { this.length = length; this.trace = length > 0 ? new LapTrace(length) : null; this.reset(); }

  reset(): void {
    this.now = [blank(), blank(), blank()]; this.before = [blank(), blank(), blank()]; this.lap = blank();
    this.sector = 0; this.through = 0; this.own = Infinity; this.best = Infinity; this.delta = Number.NaN; this.sectorCount = 0; this.lapCount = 0;
    this.running.length = 0; this.ownSector.fill(Infinity); this.bestSector.fill(Infinity); this.trace?.clear();
  }

  /** @param record the best lap saved from earlier races, seconds */
  update(state: RaceState, record: number | null = null): void {
    if (!(this.length > 0)) return;
    for (let i = 0; i < state.cars.length; i++) this.follow(state.cars[i]!, state.cars.length > 1, record);
    const p = state.player, part = (p.s / this.length) * SECTORS;
    this.sector = Math.min(SECTORS - 1, Math.max(0, Math.floor(part))); this.through = Math.min(1, Math.max(0, part - this.sector));
    if (state.phase !== 'racing' || p.finished || !(p.lapTime > 0)) { this.delta = Number.NaN; return; }
    this.trace?.record(p.s, p.lapTime);
    this.delta = this.trace?.delta(p.s, p.lapTime) ?? Number.NaN;
  }

  private follow(c: CarState, crowd: boolean, record: number | null): void {
    const r = (this.running[c.id] ??= { laps: c.lapTimes.length, sector: 0, splitAt: 0, whole: false });
    while (r.laps < c.lapTimes.length) { // laps first: the last sector ends where the lap does
      const time = c.lapTimes[r.laps]!;
      if (r.whole && r.sector === SECTORS - 1) this.sectorDone(c, r.sector, time - r.splitAt, crowd);
      this.lapDone(c, time, crowd, record);
      r.laps++; r.sector = 0; r.splitAt = 0; r.whole = true;
    }
    if (c.finished || !(c.lapTime > 0)) return;
    if (!r.whole) { if (c.s < this.length / SECTORS) r.whole = true; else return; }
    // One sector at a time, forwards only: a reset or a spin back over the mark counts nothing twice.
    const at = Math.floor((c.s / this.length) * SECTORS);
    if (at !== r.sector + 1 || at >= SECTORS) return;
    const past = c.s - (at * this.length) / SECTORS, when = c.lapTime - Math.min(0.1, past / Math.max(10, Math.abs(c.speed)));
    this.sectorDone(c, r.sector, when - r.splitAt, crowd); r.sector = at; r.splitAt = when;
  }

  private sectorDone(c: CarState, k: number, time: number, crowd: boolean): void {
    if (!(time > 0)) return;
    const first = time < this.bestSector[k]!; if (first) this.bestSector[k] = time;
    if (!c.isPlayer) return;
    const old = this.ownSector[k]!; if (time < old) this.ownSector[k] = time;
    this.now[k] = { time, delta: old === Infinity ? Number.NaN : time - old, pace: judge(time, old, first && crowd) };
    this.sectorCount++;
  }

  private lapDone(c: CarState, time: number, crowd: boolean, record: number | null): void {
    const first = time < this.best; if (first) this.best = time;
    if (!c.isPlayer) return;
    // Alone on the road the fastest of all is the saved record.
    const old = this.own; if (time < old) this.own = time;
    this.lap = { time, delta: old === Infinity ? Number.NaN : time - old, pace: judge(time, old, crowd ? first : record !== null && time < record && time < old) };
    this.before = this.now; this.now = [blank(), blank(), blank()]; this.lapCount++; this.trace?.finishLap(time);
  }
}

const judge = (time: number, old: number, fastest: boolean): Pace => (fastest ? 'best' : old === Infinity ? 'none' : time < old ? 'own' : 'slow');
