import { TRACK_DEFS } from '../core/maps/index.ts';
import type { MapId } from '../core/modes.ts';
import { Track } from '../core/track.ts';
import { Simulation } from '../sim/simulation.ts';

export interface Course { readonly track: Track; readonly sim: Simulation }

/** The course and simulation of every place visited so far. Each is worked out once. */
export class Courses {
  private readonly known = new Map<MapId, Course>(); private readonly seed: number;
  constructor(seed: number) { this.seed = seed; }
  get(map: MapId): Course {
    let c = this.known.get(map);
    if (!c) { const track = new Track(TRACK_DEFS[map]); c = { track, sim: new Simulation(track, this.seed) }; this.known.set(map, c); }
    return c;
  }
}
