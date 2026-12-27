import { describe, expect, it } from 'vitest';
import { loadSave } from '../src/core/save.ts';
import { Track } from '../src/core/track.ts';
import type { SimEvent } from '../src/core/types.ts';
import { RaceSession } from '../src/game/session.ts';
import { surroundings } from '../src/game/surroundings.ts';
import { TRACK_DEFS } from '../src/core/maps/index.ts';
import { MAP_IDS } from '../src/core/modes.ts';
import { DEFAULT_CONFIG, Simulation } from '../src/sim/simulation.ts';

const KEY = 'race|dragon|sports';
const store = { getItem: () => null, setItem: () => {}, removeItem: () => {} } as unknown as Storage;

describe('race session', () => {
  it('saves one finished race once, with its best lap, after the victory pause', () => {
    const track = new Track(), sim = new Simulation(track, 5); sim.setup({ ...DEFAULT_CONFIG, laps: 1, rivals: 0, difficulty: 'easy', playerColour: 0, countdown: 1 }); sim.setAutopilot(true); sim.start();
    const session = new RaceSession(sim, 2), save = loadSave(store), seen: SimEvent[] = []; let first = 0, count = 0, out = null;
    for (let i = 0; i < 60 * 150; i++) {
      sim.advance(1 / 60, { steer: 0, throttle: 0, brake: 0, handbrake: false, boost: false }); const e = sim.drainEvents(); seen.push(...e); session.observe(e);
      if (session.playerFinished && !first) first = sim.state.clock;
      const o = session.settle(save); if (o) { count++; out = o; expect(sim.state.clock).toBeGreaterThanOrEqual(first + 2); }
      if (count && sim.state.clock > first + 4) break;
    }
    expect(count).toBe(1); expect(out!.place).toBe(1); expect(out!.newBestLap).toBe(true); expect(out!.newBestTime).toBe(true); expect(out!.newBestScore).toBe(false);
    const lap = seen.find((e) => e.type === 'lap'); expect(out!.save.best[KEY]!.lap).toBeCloseTo((lap as { time: number }).time, 6); expect(save.best).toEqual({});
  });
  it('keeps a record lap when the player quits early', () => {
    const sim = new Simulation(new Track(), 1); sim.setup({ ...DEFAULT_CONFIG, laps: 3, rivals: 0, difficulty: 'easy', playerColour: 0, countdown: 1 }); const s = new RaceSession(sim, 2), save = loadSave(store);
    expect(s.abandon(save)).toBe(save);
    s.observe([{ type: 'lap', car: sim.state.player.id, time: 91.5, lap: 1 } as unknown as SimEvent]); const kept = s.abandon(save); expect(kept.best[KEY]!.lap).toBe(91.5); expect(s.abandon(kept)).toBe(kept);
  });
  it('blends into the tunnel and out again', () => {
    const track = new Track(), t = { from: 2040, to: 2245 }, at = (s: number) => surroundings(track, s, t).tunnel;
    expect(at(1900)).toBe(0); expect(at(2140)).toBe(1); expect(at(2042)).toBeGreaterThan(0); expect(at(2042)).toBeLessThan(1); expect(at(2300)).toBe(0);
  });
  it('gives sensible values everywhere on every course', () => {
    for (const id of MAP_IDS) {
      const track = new Track(TRACK_DEFS[id]);
      for (let s = 0; s < track.length; s += 25) for (const v of Object.values(surroundings(track, s, { from: -1e6, to: -1e6 }))) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); }
    }
  });
});
