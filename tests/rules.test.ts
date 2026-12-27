import { describe, expect, it } from 'vitest';
import type { SimEvent } from '../src/core/types.ts';
import { bankChain, jumpBoost, loseChain, MAX_MULTIPLIER, newDriftBook, stepDrift } from '../src/sim/rules.ts';
import { newCarState } from '../src/sim/sim-car.ts';
import { track } from './helpers.ts';

const DT = 1 / 120;
const sliding = (degrees = 32, speed = 24) => { const c = newCarState(0, 'You', true, 0, 'drift'), a = (degrees * Math.PI) / 180; c.drifting = true; c.speed = speed * Math.cos(a); c.lateralSpeed = speed * Math.sin(a); c.s = 100; return c; };
const run = (c: ReturnType<typeof sliding>, book: ReturnType<typeof newDriftBook>, seconds: number, events: SimEvent[], worth = 1) => { for (let t = 0; t < seconds; t += DT) stepDrift(c, book, track, DT, (e) => events.push(e), worth); };

describe('drift chains', () => {
  it('build points and a multiplier while sliding, then bank after a pause', () => {
    const c = sliding(), book = newDriftBook(), events: SimEvent[] = [];
    run(c, book, 4, events); expect(c.chain.multiplier).toBe(3); const { points } = c.chain; expect(points).toBeGreaterThan(500); expect(c.score).toBe(0);
    c.drifting = false; run(c, book, 1, events); expect(events).toHaveLength(0); expect(c.chain.points).toBe(points);
    run(c, book, 1, events); expect(events).toMatchObject([{ type: 'drift', lost: false }]); expect(c.score).toBe(Math.round(points * 3)); expect(c.chain).toMatchObject({ points: 0, multiplier: 1 });
  });
  it('step up when the slide changes sides, up to a limit', () => {
    const c = sliding(), book = newDriftBook(); run(c, book, 1, []); expect(c.chain.multiplier).toBe(1);
    c.lateralSpeed *= -1; run(c, book, 0.1, []); expect(c.chain.multiplier).toBe(2);
    run(c, book, 60, []); expect(c.chain.multiplier).toBe(MAX_MULTIPLIER);
  });
  it('are lost in a crash and pay nothing', () => {
    const c = sliding(), book = newDriftBook(), events: SimEvent[] = []; run(c, book, 2, events); loseChain(c, book, (e) => events.push(e));
    expect(events).toMatchObject([{ type: 'drift', lost: true }]); expect(c.score).toBe(0); bankChain(c, book, (e) => events.push(e)); expect(events).toHaveLength(1);
  });
  it('do not score for spinning in place, creeping, or facing the wrong way', () => {
    for (const change of [(c: ReturnType<typeof sliding>) => { c.speed = 3; c.lateralSpeed = 3; }, (c: ReturnType<typeof sliding>) => { c.speed = -12; }, (c: ReturnType<typeof sliding>) => { c.wrongWay = true; }, (c: ReturnType<typeof sliding>) => { c.airborne = true; }]) {
      const c = sliding(); change(c); run(c, newDriftBook(), 2, []); expect(c.chain.points).toBe(0);
    }
  });
  it('pay more for more angle and speed', () => {
    const points = (deg: number, v: number): number => { const c = sliding(deg, v); run(c, newDriftBook(), 1, []); return c.chain.points; };
    expect(points(40, 24)).toBeGreaterThan(points(20, 24)); expect(points(30, 35)).toBeGreaterThan(points(30, 18));
  });
});

it('longer jumps earn more boost, within reason', () => { expect(jumpBoost(1.2)).toBeGreaterThan(jumpBoost(0.6)); expect(jumpBoost(10)).toBe(0.2); });
