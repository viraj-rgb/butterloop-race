import { describe, expect, it } from 'vitest';
import type { DragSlip } from '../src/core/drag.ts';
import { mulberry32 } from '../src/core/math.ts';
import { ambersAt, bestRun, judgeMatch, judgeRun, type LaneClock, planTree, timeLane, totalTime, winsNeeded } from '../src/sim/drag-rules.ts';

const slip = (car: number, over: Partial<DragSlip> = {}): DragSlip => ({
  car, name: `Car ${car}`, isPlayer: car === 0, model: 'sports', colour: 0, lane: car === 0 ? -1 : 1, reaction: null, red: false,
  sixty: null, eighth: null, et: null, eighthSpeed: null, trap: null, launch: null, shifts: 0, perfectShifts: 0, ...over,
});

describe('the light tree', () => {
  it('lights three ambers one by one, then green, and never at the same moment twice', () => {
    const rnd = mulberry32(4), plans = Array.from({ length: 40 }, () => planTree(rnd));
    for (const p of plans) {
      expect(p.wait).toBeGreaterThanOrEqual(0.7); expect(p.green).toBeCloseTo(p.wait + 3 * p.step, 9);
      expect(ambersAt(p, p.wait - 0.01)).toBe(0);
      expect([0, 1, 2].map((i) => ambersAt(p, p.wait + (i + 0.5) * p.step))).toEqual([1, 2, 3]);
      expect(ambersAt(p, p.green)).toBe(0);
    }
    expect(new Set(plans.map((p) => p.green.toFixed(3))).size).toBeGreaterThan(30);
    expect(Math.max(...plans.map((p) => p.step)) - Math.min(...plans.map((p) => p.step))).toBeGreaterThan(0.03);
  });
});

describe('the time slip', () => {
  /** Drives a lane at constant acceleration from `go` seconds after green. */
  const run = (go: number, a: number): DragSlip => {
    const s = slip(0), clock: LaneClock = { left: null }, dt = 1 / 120; let x = 0, v = 0;
    for (let i = 0; i < 120 * 30 && s.et === null; i++) { const t0 = -2 + i * dt, before = x; if (t0 >= go) { v += a * dt; x += v * dt; } timeLane(s, clock, before, x, v, t0, dt); }
    return s;
  };
  it('counts reaction from green and the rest from leaving the beams', () => {
    const s = run(0.2, 8);
    expect(s.reaction).toBeCloseTo(0.2 + Math.sqrt(0.6 / 8), 1); expect(s.red).toBe(false);
    // ET = time to the finish minus time to clear the beam.
    expect(s.et).toBeCloseTo(Math.sqrt((2 * 402.336) / 8) - Math.sqrt(0.6 / 8), 1);
    expect(s.sixty!).toBeLessThan(s.eighth!); expect(s.eighth!).toBeLessThan(s.et!);
    expect(s.trap).toBeCloseTo(Math.sqrt(2 * 8 * 402.336), 0); expect(totalTime(s)).toBeCloseTo(s.reaction! + s.et!, 9);
  });
  it('does not depend on where a mark falls inside a step', () => {
    const a = run(0.2, 8), b = run(0.2 + 1 / 360, 8);
    expect(Math.abs(a.et! - b.et!)).toBeLessThan(0.002);
  });
  it('turns the light red for leaving before green, and still times the run', () => {
    const s = run(-0.6, 8); expect(s.red).toBe(true); expect(s.reaction!).toBeLessThan(0); expect(s.et).not.toBeNull();
  });
  it('leaves everything open for a car that never moved', () => {
    const s = slip(0), clock: LaneClock = { left: null };
    for (let i = 0; i < 600; i++) timeLane(s, clock, 0, 0, 0, i / 120, 1 / 120);
    expect(s.reaction).toBeNull(); expect(s.et).toBeNull(); expect(totalTime(s)).toBeNull();
  });
});

describe('who wins', () => {
  const done = (car: number, reaction: number, et: number): DragSlip => slip(car, { reaction, et, red: reaction < 0 });
  it('is the first across the line, so a good start beats a quicker car', () => {
    expect(judgeRun(done(0, 0.1, 10.4), done(1, 0.4, 10.2), 402, 402)).toEqual({ winner: 0, reason: 'finish', margin: expect.closeTo(0.1, 6) });
  });
  it('is never the one who jumped the light', () => {
    expect(judgeRun(done(0, -0.01, 9), done(1, 0.9, 12), 402, 402)).toMatchObject({ winner: 1, reason: 'red' });
    expect(judgeRun(done(0, -0.2, 9), done(1, -0.05, 12), 402, 402)).toMatchObject({ winner: 1, reason: 'red' });
    expect(judgeRun(slip(0), done(1, -0.05, 12), 0, 402)).toMatchObject({ winner: 0, reason: 'red' });
  });
  it('is the one who finished, or got further', () => {
    expect(judgeRun(slip(0, { reaction: 0.2 }), done(1, 0.9, 14), 380, 402)).toEqual({ winner: 1, reason: 'out', margin: null });
    expect(judgeRun(slip(0, { reaction: 0.2 }), slip(1), 120, 0)).toMatchObject({ winner: 0, reason: 'out' });
  });
  it('takes the match with more than half of the runs', () => {
    expect([1, 3, 5].map(winsNeeded)).toEqual([1, 2, 3]);
    expect(judgeMatch([1, 1], 3)).toBeNull(); expect(judgeMatch([1, 2], 3)).toBe(1); expect(judgeMatch([1, 0], 1)).toBe(0);
  });
  it('remembers the quickest legal run', () => {
    expect(bestRun([done(0, 0.2, 10.6), done(0, -0.1, 9.9), done(0, 0.3, 10.4), slip(0)])?.et).toBe(10.4);
    expect(bestRun([done(0, -0.1, 9.9)])).toBeNull();
  });
});
