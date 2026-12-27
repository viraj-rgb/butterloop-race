import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../src/core/math.ts';
import { NEUTRAL_INPUT, type ControlInput } from '../src/core/types.ts';
import { DEFAULT_CONFIG, FIXED_DT, Simulation } from '../src/sim/simulation.ts';
import { track } from './helpers.ts';

function fresh(seed = 21): Simulation {
  const sim = new Simulation(track, seed);
  sim.setup({ ...DEFAULT_CONFIG, laps: 3, rivals: 7, difficulty: 'medium', playerColour: 0, countdown: 1 });
  sim.start();
  return sim;
}

const drive: ControlInput = { ...NEUTRAL_INPUT, throttle: 1, steer: 0.1 };
const snapshot = (sim: Simulation): number[] => sim.state.cars.flatMap((c) => [c.x, c.y, c.z, c.yaw, c.speed, c.rpm]);

describe('advance()', () => {
  it('is frame-rate independent: irregular frames give the same result as fixed steps', () => {
    const steps = 900;
    const a = fresh();
    for (let i = 0; i < steps; i++) a.step(drive);
    const b = fresh();
    const rnd = mulberry32(3);
    let total = 0, alpha = 0;
    while (total < steps * FIXED_DT - 1e-9) {
      const dt = Math.min(steps * FIXED_DT - total, 0.004 + rnd() * 0.03);
      alpha = b.advance(dt, drive);
      total += dt;
      expect(alpha).toBeGreaterThanOrEqual(0);
      expect(alpha).toBeLessThan(1);
    }
    b.advance(1e-6, drive); // flush a step lost to rounding, if any
    expect(snapshot(b)).toEqual(snapshot(a));
  });

  it('caps catch-up after a long stall and stays sane', () => {
    const sim = fresh(22);
    for (let i = 0; i < 90; i++) sim.advance(1 / 60, drive);
    expect(sim.state.phase).toBe('racing');
    const clock = sim.state.clock;
    const alpha = sim.advance(2, drive);
    const advanced = sim.state.clock - clock;
    expect(alpha).toBeGreaterThanOrEqual(0);
    expect(alpha).toBeLessThan(1);
    expect(advanced).toBeLessThanOrEqual(0.1 + 1e-9);
    for (let i = 0; i < 120; i++) sim.advance(1 / 60, drive);
    for (const v of snapshot(sim)) expect(Number.isFinite(v)).toBe(true);
    expect(sim.advance(Number.NaN, drive)).toBeGreaterThanOrEqual(0);
    expect(sim.advance(-1, drive)).toBeGreaterThanOrEqual(0);
  });

  it('keeps the previous pose for interpolation', () => {
    const sim = fresh(23);
    for (let i = 0; i < 300; i++) sim.step(drive);
    const before = { ...sim.state.player };
    sim.step(drive);
    const prev = sim.previousPose(0);
    expect(prev.x).toBe(before.x);
    expect(prev.z).toBe(before.z);
    expect(prev.yaw).toBe(before.yaw);
    expect(Math.abs(sim.state.player.yaw - prev.yaw)).toBeLessThan(0.1);
  });

  it('keeps the event queue bounded', () => {
    const sim = fresh(24);
    for (let i = 0; i < 120 * 30; i++) sim.step(drive);
    expect(sim.drainEvents().length).toBeLessThanOrEqual(256);
    expect(sim.drainEvents()).toHaveLength(0);
  });

  it('steps 8 cars well under 0.25 ms on average', () => {
    const sim = fresh(25);
    sim.setAutopilot(true);
    for (let i = 0; i < 600; i++) sim.step(NEUTRAL_INPUT); // warm up the JIT and leave the grid
    let best = Infinity;
    for (let round = 0; round < 8; round++) {
      const t0 = performance.now();
      for (let i = 0; i < 1200; i++) sim.step(NEUTRAL_INPUT);
      best = Math.min(best, (performance.now() - t0) / 1200);
    }
    expect(best).toBeLessThan(0.25);
  });
});
