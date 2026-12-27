import type { CarId } from '../src/core/cars.ts';
import type { WeatherId } from '../src/core/conditions.ts';
import { courseHash, type GhostMeta } from '../src/core/ghost-format.ts';
import { GhostRecorder, type RecordedLap } from '../src/core/ghost-recorder.ts';
import { TRACK_DEFS } from '../src/core/maps/index.ts';
import type { MapId } from '../src/core/modes.ts';
import { Track } from '../src/core/track.ts';
import { type ControlInput, NEUTRAL_INPUT } from '../src/core/types.ts';
import { DEFAULT_CONFIG, FIXED_DT, Simulation } from '../src/sim/simulation.ts';

const tracks = new Map<MapId, Track>();
export const trackOf = (id: MapId): Track => { let t = tracks.get(id); if (!t) tracks.set(id, t = new Track(TRACK_DEFS[id])); return t; };

/** Laps driven by the autopilot in a real time trial, as the game records them. */
export function drive(place: MapId, car: CarId, { laps = 2, weather, seed = 1, watch }: { laps?: number; weather?: WeatherId; seed?: number; watch?: (sim: Simulation, step: number) => void } = {}): { sim: Simulation; laps: RecordedLap[]; meta: GhostMeta; hash: number } {
  const track = trackOf(place), sim = new Simulation(track, seed), out: RecordedLap[] = [], rec = new GhostRecorder((l) => out.push(l)), input: ControlInput = { ...NEUTRAL_INPUT };
  sim.setup({ ...DEFAULT_CONFIG, mode: 'trial', map: place, car, weather, laps, rivals: 0, countdown: 0 });
  sim.setAutopilot(true); sim.start();
  sim.onStep = () => rec.step(sim.state.player, sim.state.clock, FIXED_DT);
  for (let i = 0; i < 120 * 600 && !sim.state.player.finished; i++) { watch?.(sim, i); sim.step(input); }
  sim.drainEvents();
  const c = sim.state.config, hash = courseHash(track);
  return { sim, laps: out, hash, meta: { place, car, time: c.time!, weather: c.weather!, colour: 3, cuts: 0, course: hash } };
}
