import { describe, expect, it } from 'vitest';
import { CAR_IDS, type CarId } from '../src/core/cars.ts';
import { type DragRun, LANE_OFFSET, type LaunchGrade, QUARTER_MILE } from '../src/core/drag.ts';
import { STRIP } from '../src/core/maps/strip.ts';
import { Track } from '../src/core/track.ts';
import type { ControlInput, RaceConfig, SimEvent } from '../src/core/types.ts';
import { gradeLaunch, gradeShift, launchBand, shiftBand, shiftSeconds } from '../src/sim/drag-gears.ts';
import { Simulation } from '../src/sim/simulation.ts';
import { SPECS } from '../src/sim/specs.ts';

const track = new Track(STRIP);
const config = (over: Partial<RaceConfig> = {}): RaceConfig => ({ mode: 'drag', map: 'strip', car: 'sports', laps: 3, rivals: 1, difficulty: 'medium', playerColour: 0, countdown: 0, ...over });
const hands = (over: Partial<ControlInput> = {}): ControlInput => ({ steer: 0, throttle: 0, brake: 0, handbrake: false, boost: false, ...over });
interface Log { events: SimEvent[]; runs: DragRun[]; sim: Simulation; seconds: number }
/** Runs a match. `drive` returns the hands for one step. */
function play(over: Partial<RaceConfig>, drive: ((sim: Simulation) => ControlInput) | null, seed = 5, limit = 300, watch?: (sim: Simulation) => void): Log {
  const sim = new Simulation(track, seed), events: SimEvent[] = []; sim.setSteeringAssist(true); sim.setup(config(over)); sim.setAutopilot(!drive); sim.start();
  let i = 0; for (; i < limit * 120 && sim.state.phase !== 'finished'; i++) { sim.advance(1 / 120, drive ? drive(sim) : hands()); watch?.(sim); events.push(...sim.drainEvents()); }
  return { events, runs: events.flatMap((e) => (e.type === 'dragrun' ? [e.run] : [])), sim, seconds: i / 120 };
}
/** A tidy driver: warms the tyres, holds revs in the band, leaves `react` seconds after green, shifts at the light. */
const tidy = (react: number, revs?: number) => (sim: Simulation): ControlInput => {
  const st = sim.state, d = st.drag!, me = st.player;
  if (d.stage === 'burnout') return hands({ throttle: 1 });
  if (!d.launched) { const want = revs ?? (d.launchBand[1] + d.launchBand[2]) / 2; return hands({ throttle: me.rpm < want ? 1 : 0, shift: d.green && d.since >= react ? 1 : 0 }); }
  return hands({ throttle: 1, boost: true, shift: me.rpm >= d.shiftBest + 60 ? 1 : 0 });
};

describe('gears by hand', () => {
  it('have a band every car can hit, and grade both sides of it', () => {
    for (const car of CAR_IDS) {
      const V = SPECS[car], [lo, bestLo, bestHi, hi] = launchBand(V, car), g = (rpm: number): LaunchGrade => gradeLaunch(V, car, rpm).grade;
      expect(lo).toBeGreaterThan(V.engine.idleRpm); expect(hi).toBeLessThan(V.engine.redlineRpm); expect(bestHi - bestLo).toBeGreaterThan(250);
      expect([g(lo - 50), g(lo + 20), g((bestLo + bestHi) / 2), g(hi - 20), g(hi + 50)]).toEqual(['bog', 'good', 'perfect', 'good', 'spin']);
      for (let gear = 1; gear < V.engine.ratios.length - 1; gear++) {
        const b = shiftBand(V, gear), red = V.engine.redlineRpm;
        expect(b.good).toBeLessThan(b.best); expect(b.best).toBeLessThan(red); expect(b.good).toBeGreaterThan(red * 0.6);
        expect([gradeShift(b, b.good - 10, 0), gradeShift(b, b.good + 10, 0), gradeShift(b, b.best + 10, 0), gradeShift(b, red, 0.03), gradeShift(b, red, 0.2)]).toEqual(['early', 'good', 'perfect', 'perfect', 'over']);
      }
      const s = (['perfect', 'good', 'auto', 'over'] as const).map((x) => shiftSeconds(V, x)); expect([...s].sort((a, b) => a - b)).toEqual(s);
    }
  });
});

describe('a match on the strip', () => {
  it('is won with more than half the runs, and hands out one slip per run', () => {
    const { runs, sim, events } = play({ laps: 3, difficulty: 'easy' }, tidy(0.05));
    expect(sim.state.phase).toBe('finished'); expect(runs).toHaveLength(2); expect(runs.map((r) => r.winner)).toEqual([0, 0]); expect(sim.state.drag!.winner).toBe(0);
    const [me, you] = runs[0]!.slips; expect(me).toMatchObject({ isPlayer: true, model: 'sports', lane: -1, red: false, launch: 'perfect' }); expect(you!.lane).toBe(1);
    for (const s of runs[0]!.slips) { expect(s.reaction!).toBeGreaterThan(0); expect(s.sixty!).toBeLessThan(s.eighth!); expect(s.eighth!).toBeLessThan(s.et!); expect(s.trap!).toBeGreaterThan(s.eighthSpeed!); }
    expect(runs[0]).toMatchObject({ weather: 'clear', time: 'night', gears: 'manual', reason: 'finish' }); expect(runs[0]!.margin!).toBeGreaterThan(0);
    expect(events.filter((e) => e.type === 'tree').map((e) => (e.type === 'tree' ? e.light : 0)).slice(0, 5)).toEqual(['staged', 1, 2, 3, 'green']);
    expect(events.filter((e) => e.type === 'go')).toHaveLength(1); expect(events.filter((e) => e.type === 'dragreset')).toHaveLength(1);
    const rows = sim.results(); expect(rows[0]).toMatchObject({ isPlayer: true, place: 1, score: 2 }); expect(rows[0]!.bestLap).toBeCloseTo(Math.min(...runs.map((r) => r.slips[0]!.et!)), 9);
  });

  it('comes out the same for the same seed and hands, and different for another seed', () => {
    const a = play({}, tidy(0.1), 9), b = play({}, tidy(0.1), 9), c = play({}, tidy(0.1), 10);
    expect(b.runs).toEqual(a.runs); expect(c.runs).not.toEqual(a.runs);
  });

  it('takes believable times for every car, in the order people expect', () => {
    const et = (car: CarId): number => play({ car, laps: 1 }, tidy(0.05)).runs[0]!.slips[0]!.et!;
    const t = Object.fromEntries(CAR_IDS.map((c) => [c, et(c)])) as Record<CarId, number>;
    expect(t.formula).toBeGreaterThan(7.9); expect(t.formula).toBeLessThan(9);
    expect(t.sports).toBeGreaterThan(9.4); expect(t.sports).toBeLessThan(10.6);
    expect(t.rally).toBeGreaterThan(10.6); expect(t.drift).toBeGreaterThan(t.rally); expect(t.vintage).toBeGreaterThan(t.drift); expect(t.monster).toBeGreaterThan(t.vintage); expect(t.monster).toBeLessThan(14);
    for (const c of ['fv10', 'fv8', 'fground'] as const) { expect(t[c]).toBeGreaterThan(7.9); expect(t[c]).toBeLessThan(9); }
    expect(t.gt3).toBeLessThan(10.6); expect(t.f67).toBeGreaterThan(t.formula + 1); expect(t.f67).toBeLessThan(t.rally); expect(t.coupe).toBeGreaterThan(t.drift); expect(t.hatch).toBeGreaterThan(t.rally); expect(t.van).toBeGreaterThan(t.monster); expect(t.van).toBeLessThan(15);
    expect(t.electric).toBeLessThan(8.4); expect(t.hyper).toBeLessThan(8.9); expect(t.trackcar).toBeLessThan(8.7); expect(t.proto).toBeLessThan(9); expect(t.longtail).toBeLessThan(t.sports); expect(t.tuner).toBeLessThan(t.sports); expect(t.muscle).toBeLessThan(t.rally); expect(t.muscle).toBeGreaterThan(t.sports);
  });

  it('rewards good hands: by hand beats the automatic, and a bad launch costs time', () => {
    for (const car of CAR_IDS) {
      const best = play({ car, laps: 1 }, tidy(0.05)).runs[0]!.slips[0]!, V = SPECS[car];
      const auto = play({ car, laps: 1, gears: 'auto' }, () => hands({ throttle: 1, boost: true })).runs[0]!.slips[0]!;
      const bog = play({ car, laps: 1 }, tidy(0.05, V.engine.idleRpm)).runs[0]!.slips[0]!, spin = play({ car, laps: 1 }, tidy(0.05, V.engine.redlineRpm)).runs[0]!.slips[0]!;
      expect(auto.launch).toBe('auto'); expect(bog.launch).toBe('bog'); expect(spin.launch).toBe('spin');
      expect(best.et!).toBeLessThan(auto.et! - 0.08); expect(best.sixty!).toBeLessThan(bog.sixty! - 0.08); expect(best.sixty!).toBeLessThan(spin.sixty! - 0.05);
    }
  });

  it('loses the run on a red light, however quick the car', () => {
    const { runs, events } = play({ laps: 1, difficulty: 'easy' }, (sim) => { const h = tidy(0)(sim), d = sim.state.drag!; return !d.launched && d.ambers === 2 ? { ...h, shift: 1 } : h; });
    expect(runs[0]!.slips[0]!.red).toBe(true); expect(runs[0]).toMatchObject({ winner: 1, reason: 'red' }); expect(events.some((e) => e.type === 'redlight' && e.car === 0)).toBe(true);
  });

  it('never gets stuck, whatever the player does or leaves undone', () => {
    const idle = play({ laps: 1 }, () => hands()), asleep = play({ laps: 5 }, () => hands({ throttle: 1 }));
    expect(idle.sim.state.phase).toBe('finished'); expect(idle.runs[0]).toMatchObject({ winner: 1 }); expect(idle.runs[0]!.slips[0]!.et).toBeNull(); expect(idle.seconds).toBeLessThan(40);
    expect(asleep.sim.state.phase).toBe('finished'); expect(asleep.runs[0]!.slips[0]!.reaction!).toBeGreaterThan(1);
    const brake = play({ laps: 1 }, (sim) => (sim.state.drag!.launched && sim.state.player.progress > 60 ? hands() : tidy(0.1)(sim)));
    expect(brake.sim.state.phase).toBe('finished'); expect(brake.seconds).toBeLessThan(70);
  });

  it('keeps both cars in their lanes, the right way up and short of the net', () => {
    const wild = (sim: Simulation): ControlInput => ({ ...tidy(0.1)(sim), steer: Math.sin(sim.state.player.progress / 9) > 0 ? 1 : -1 });
    let far = 0;
    const { runs } = play({ car: 'vintage' }, wild, 3, 300, (sim) => {
      for (const c of sim.state.cars) { expect(Math.sign(c.d)).toBe(c.id === 0 ? -1 : 1); far = Math.max(far, c.progress); expect(Number.isFinite(c.x + c.z + c.yaw + c.rpm)).toBe(true); }
    });
    expect(runs.length).toBeGreaterThan(1); expect(far).toBeGreaterThan(QUARTER_MILE); expect(far).toBeLessThan(900);
    const calm = play({ laps: 1 }, null, 4, 300, (sim) => { for (const c of sim.state.cars) expect(Math.abs(Math.abs(c.d) - LANE_OFFSET)).toBeLessThan(1.2); });
    expect(calm.events.some((e) => e.type === 'impact')).toBe(false);
  });

  it('gives easy wins on easy and few on hard to an ordinary driver', () => {
    const won = (difficulty: 'easy' | 'hard' | 'extreme'): number => [1, 2, 3, 4, 5, 6].reduce((n, seed) => n + play({ difficulty, laps: 3 }, tidy(0.12), seed * 13).runs.filter((r) => r.winner === 0).length / 3, 0);
    expect(won('easy')).toBeGreaterThan(3.5); expect(won('hard')).toBeLessThan(3); expect(won('extreme')).toBeLessThanOrEqual(won('hard'));
  });

  it('spends the boost once a run, and not before the first marks', () => {
    let early = false, used = 0;
    const { events } = play({ laps: 1 }, tidy(0.1), 5, 300, (sim) => { const p = sim.state.player; if (p.boosting && p.progress < 15) early = true; if (p.boosting) used++; });
    expect(early).toBe(false); expect(used / 120).toBeCloseTo(2, 1); expect(events.filter((e) => e.type === 'boost' && e.car === 0 && e.on)).toHaveLength(1);
  });
});
