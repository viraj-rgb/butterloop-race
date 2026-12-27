import { describe, expect, it } from 'vitest';
import { mod } from '../src/core/math.ts';
import { NEUTRAL_INPUT, type CarState, type SimEvent } from '../src/core/types.ts';
import { crossings, followS, initBook, newRaceBook, updateStuck, updateWrongWay, type LapRules, type RaceBook } from '../src/sim/race-book.ts';
import { newCarState, placeCar } from '../src/sim/sim-car.ts';
import { DEFAULT_CONFIG, Simulation } from '../src/sim/simulation.ts';
import { carsOf, track } from './helpers.ts';

const L = track.length;

function harness(laps = 3) {
  const events: SimEvent[] = [];
  const finished: number[] = [];
  const rules: LapRules = { length: L, checkpoints: track.checkpoints, laps, push: (e) => events.push(e), finish: (c, t) => { c.finished = true; c.finishTime = t; finished.push(t); } };
  const car: CarState = newCarState(0, 'T', true, 0);
  const book: RaceBook = newRaceBook();
  let t = 0;
  const drive = (to: number, step = 1.5, dt = 1 / 120): void => {
    // Move s toward `to` (lap distance, may be beyond L or negative) in small steps.
    let s = book.raw;
    const dir = Math.sign(to - s);
    while ((to - s) * dir > 0) {
      const before = book.raw;
      s += dir * Math.min(step, Math.abs(to - s));
      followS(book, mod(s, L), L);
      crossings(car, book, before, t, dt, rules);
      t += dt;
    }
  };
  return { events, finished, rules, car, book, drive, time: () => t };
}

describe('lap rules', () => {
  it('a grid car starts lap 1 at the first crossing, which does not count as a lap', () => {
    const h = harness();
    initBook(h.book, L - 30, L);
    expect(h.book.raw).toBeCloseTo(-30, 6);
    expect(h.book.started).toBe(false);
    h.drive(5);
    expect(h.book.started).toBe(true);
    expect(h.car.lap).toBe(0);
    expect(h.car.lapTimes).toHaveLength(0);
    h.drive(L + 5);
    expect(h.car.lap).toBe(1);
    expect(h.car.lapTimes).toHaveLength(1);
    const cps = h.events.filter((e) => e.type === 'checkpoint').map((e) => (e.type === 'checkpoint' ? e.index : -1));
    expect(cps.slice(0, 13)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 0]);
  });

  it('driving backwards over the line or oscillating across it never counts a lap', () => {
    const h = harness();
    initBook(h.book, L - 10, L);
    h.drive(20);
    for (let k = 0; k < 30; k++) { h.drive(-8); h.drive(6); }
    h.drive(-L * 0.9); // a long way backwards
    h.drive(30);
    expect(h.car.lap).toBe(0);
    expect(h.events.filter((e) => e.type === 'lap')).toHaveLength(0);
  });

  it('cannot skip checkpoints with a jump in s', () => {
    const h = harness();
    initBook(h.book, 5, L);
    const before = h.book.raw;
    followS(h.book, L * 0.75, L); // a "teleport" far ahead reads as going backwards
    crossings(h.car, h.book, before, 0, 1 / 120, h.rules);
    expect(h.book.raw).toBeLessThan(before);
    h.drive(h.book.raw + L * 0.3);
    expect(h.car.lap).toBe(0);
  });

  it('interpolates the crossing time inside the step', () => {
    const h = harness();
    initBook(h.book, L - 0.25, L);
    const before = h.book.raw;
    followS(h.book, 0.75, L);
    crossings(h.car, h.book, before, 10, 0.1, h.rules);
    expect(h.book.lapStartTime).toBeCloseTo(10.025, 9);
  });

  it('finishes after the configured number of laps', () => {
    const h = harness(2);
    initBook(h.book, L - 10, L);
    h.drive(2 * L + 10);
    expect(h.car.lap).toBe(2);
    expect(h.car.finished).toBe(true);
    expect(h.finished).toHaveLength(1);
  });

  it('flags wrong way after about a second and clears when turned round', () => {
    const car = newCarState(0, 'T', true, 0), b = newRaceBook();
    car.speed = 15;
    let t = 0;
    while (!car.wrongWay && t < 3) { updateWrongWay(car, b, -0.95, 1 / 120); t += 1 / 120; }
    expect(t).toBeGreaterThan(0.9);
    expect(t).toBeLessThan(1.1);
    for (let i = 0; i < 120; i++) updateWrongWay(car, b, 0.95, 1 / 120);
    expect(car.wrongWay).toBe(false);
  });

  it('reports stuck after 4 s of throttle without progress', () => {
    const car = newCarState(0, 'T', true, 0), b = newRaceBook();
    let due = false, t = 0;
    while (!due && t < 6) { due = updateStuck(car, b, 1, false, 1 / 120); t += 1 / 120; }
    expect(t).toBeGreaterThan(3.9);
    expect(t).toBeLessThan(4.2);
  });
});

describe('race through the simulation', () => {
  it('builds a staggered grid behind the line with the player near the back', () => {
    const sim = new Simulation(track, 11);
    sim.setup({ ...DEFAULT_CONFIG, laps: 3, rivals: 7, difficulty: 'medium', playerColour: 3, countdown: 3.6 });
    const cars = sim.state.cars;
    expect(cars).toHaveLength(8);
    expect(sim.state.phase).toBe('idle');
    expect(sim.state.player.colour).toBe(3);
    expect(new Set(cars.map((c) => c.colour)).size).toBe(8);
    for (const c of cars) {
      expect(c.progress).toBeLessThan(0);
      expect(c.lap).toBe(0);
    }
    expect(sim.state.player.place).toBeGreaterThanOrEqual(6);
    const ds = new Set(cars.map((c) => Math.round(c.d)));
    expect(ds.size).toBe(2);
  });

  it('counts down 3, 2, 1, go with the cars held but the engine free to rev', () => {
    const sim = new Simulation(track, 12);
    sim.setup({ ...DEFAULT_CONFIG, laps: 3, rivals: 3, difficulty: 'easy', playerColour: 0, countdown: 3.6 });
    sim.start();
    const seen: string[] = [];
    const x0 = sim.state.player.x, z0 = sim.state.player.z;
    let maxRpm = 0;
    while (sim.state.phase === 'countdown') {
      sim.step({ ...NEUTRAL_INPUT, throttle: 1 });
      maxRpm = Math.max(maxRpm, sim.state.player.rpm);
      if (sim.state.phase === 'countdown') expect(sim.state.player.gear).toBe(0);
      for (const e of sim.drainEvents()) if (e.type === 'countdown') seen.push(String(e.value)); else if (e.type === 'go') seen.push('go');
    }
    expect(seen).toEqual(['3', '2', '1', 'go']);
    expect(Math.hypot(sim.state.player.x - x0, sim.state.player.z - z0)).toBeLessThan(0.01);
    expect(maxRpm).toBeGreaterThan(5000);
    expect(sim.state.clock).toBe(0);
  });

  it('times laps, orders places by progress and freezes them in finish order', () => {
    const sim = new Simulation(track, 13);
    sim.setup({ ...DEFAULT_CONFIG, laps: 1, rivals: 3, difficulty: 'hard', playerColour: 0, countdown: 0 });
    sim.setAutopilot(true);
    sim.start();
    const finishes: number[] = [];
    let lastPlaces = '';
    for (let i = 0; i < 120 * 140 && finishes.length < 4; i++) {
      sim.step(NEUTRAL_INPUT);
      for (const e of sim.drainEvents()) if (e.type === 'finish') finishes.push(e.car);
      const cars = sim.state.cars;
      const unfinished = cars.filter((c) => !c.finished).sort((a, b) => b.progress - a.progress);
      const offset = cars.length - unfinished.length;
      unfinished.forEach((c, k) => expect(c.place).toBe(offset + k + 1));
      lastPlaces = cars.map((c) => c.place).join();
    }
    expect(finishes).toHaveLength(4);
    expect(sim.state.phase).toBe('finished');
    const cars = sim.state.cars;
    finishes.forEach((id, k) => expect(cars[id]!.place).toBe(k + 1));
    for (const c of cars) {
      expect(c.lapTimes).toHaveLength(1);
      expect(c.finishTime).toBeGreaterThan(c.lapTimes[0]!);
      expect(c.finishTime - c.lapTimes[0]!).toBeLessThan(4); // green to the first crossing
    }
    // Places stay frozen and the cars keep driving after the flag.
    for (let i = 0; i < 600; i++) sim.step(NEUTRAL_INPUT);
    expect(cars.map((c) => c.place).join()).toBe(lastPlaces);
    for (const c of cars) expect(c.speed).toBeGreaterThan(8);
    const res = sim.results();
    expect(res.map((r) => r.place)).toEqual([1, 2, 3, 4]);
    expect(res.every((r) => !r.estimated)).toBe(true);
  });

  it('estimates results for cars still running', () => {
    const sim = new Simulation(track, 14);
    sim.setup({ ...DEFAULT_CONFIG, laps: 3, rivals: 7, difficulty: 'medium', playerColour: 0, countdown: 0 });
    sim.setAutopilot(true);
    sim.start();
    for (let i = 0; i < 120 * 40; i++) sim.step(NEUTRAL_INPUT);
    const res = sim.results();
    expect(res).toHaveLength(8);
    for (const r of res) {
      expect(r.estimated).toBe(true);
      expect(r.time).toBeGreaterThan(200);
      expect(r.time).toBeLessThan(400);
    }
    for (let k = 1; k < res.length; k++) expect(res[k]!.time).toBeGreaterThanOrEqual(res[k - 1]!.time);
  });

  it('resets on request to a free spot behind, with no lap skipping', () => {
    const sim = new Simulation(track, 15);
    sim.setup({ ...DEFAULT_CONFIG, laps: 3, rivals: 7, difficulty: 'medium', playerColour: 0, countdown: 0 });
    sim.start();
    for (let i = 0; i < 120 * 6; i++) sim.step({ ...NEUTRAL_INPUT, throttle: 1 });
    const p = sim.state.player;
    const before = p.progress;
    sim.requestReset();
    sim.step(NEUTRAL_INPUT);
    const ev = sim.drainEvents();
    expect(ev.some((e) => e.type === 'reset' && e.car === 0)).toBe(true);
    expect(p.progress).toBeLessThanOrEqual(before);
    expect(p.progress).toBeGreaterThan(before - 60);
    expect(p.speed).toBeGreaterThan(8);
    expect(Math.abs(p.d)).toBeLessThan(track.sample(track.half, p.s));
    for (const o of sim.state.cars) if (o !== p) expect(Math.hypot(o.x - p.x, o.z - p.z)).toBeGreaterThan(3);
    // A second request inside the cooldown is ignored.
    sim.requestReset();
    sim.step(NEUTRAL_INPUT);
    expect(sim.drainEvents().some((e) => e.type === 'reset')).toBe(false);
  });

  it('resets a car that is nosed into a barrier with the throttle held', () => {
    const sim = new Simulation(track, 16);
    sim.setup({ ...DEFAULT_CONFIG, laps: 3, rivals: 0, difficulty: 'medium', playerColour: 0, countdown: 0 });
    sim.start();
    const c = carsOf(sim)[0]!;
    const s = 300, wall = track.sample(track.wallR, s);
    placeCar(c, track, s, wall - 2.3, 0);
    c.phys.yaw -= Math.PI / 2; // nose to the right-hand barrier
    c.race.lastS = s;
    let resetAt = -1;
    for (let i = 0; i < 120 * 8 && resetAt < 0; i++) {
      sim.step({ ...NEUTRAL_INPUT, throttle: 1 });
      if (sim.drainEvents().some((e) => e.type === 'reset')) resetAt = sim.state.clock;
    }
    expect(resetAt).toBeGreaterThan(1.5);
    expect(resetAt).toBeLessThan(5);
  });

  it('shows wrong way when driven against the lap', () => {
    const sim = new Simulation(track, 17);
    sim.setup({ ...DEFAULT_CONFIG, laps: 3, rivals: 0, difficulty: 'medium', playerColour: 0, countdown: 0 });
    sim.start();
    const c = carsOf(sim)[0]!;
    placeCar(c, track, 200, 0, 0);
    c.phys.yaw += Math.PI;
    c.race.lastS = 200;
    let t = 0;
    while (!sim.state.player.wrongWay && t < 5) { sim.step({ ...NEUTRAL_INPUT, throttle: 0.5 }); t += 1 / 120; }
    expect(sim.state.player.wrongWay).toBe(true);
    expect(t).toBeLessThan(2.5);
    expect(sim.state.player.lap).toBe(0);
  });

  it('hands the player car to the AI after the finish', () => {
    const sim = new Simulation(track, 18);
    sim.setup({ ...DEFAULT_CONFIG, laps: 1, rivals: 0, difficulty: 'medium', playerColour: 0, countdown: 0 });
    sim.setAutopilot(true);
    sim.start();
    for (let i = 0; i < 120 * 120 && sim.state.phase !== 'finished'; i++) sim.step(NEUTRAL_INPUT);
    expect(sim.state.phase).toBe('finished');
    sim.setAutopilot(false);
    // Human input is ignored now: full brake would stop the car, the AI keeps cruising.
    for (let i = 0; i < 120 * 10; i++) sim.step({ ...NEUTRAL_INPUT, brake: 1 });
    expect(sim.state.player.speed).toBeGreaterThan(10);
    expect(sim.state.player.speed).toBeLessThan(32);
  });
});
