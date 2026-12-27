import { describe, expect, it } from 'vitest';
import { CAR_IDS, CARS } from '../src/core/cars.ts';
import { TRACK_DEFS } from '../src/core/maps/index.ts';
import type { MapId, ModeId } from '../src/core/modes.ts';
import { Track } from '../src/core/track.ts';
import { NEUTRAL_INPUT, type ControlInput, type RaceConfig } from '../src/core/types.ts';
import { airTraits, frontGrip, hasAir, messAt, sidePull, towAt, towReach } from '../src/sim/air.ts';
import { placeCar, type SimCar } from '../src/sim/sim-car.ts';
import { Simulation } from '../src/sim/simulation.ts';
import { SPECS } from '../src/sim/specs.ts';
import { carsOf } from './helpers.ts';

const ring = new Track(TRACK_DEFS.ring), GAS = { ...NEUTRAL_INPUT, throttle: 1 };
const BASE: RaceConfig = { mode: 'grandprix', map: 'ring', car: 'formula', laps: 3, rivals: 1, difficulty: 'medium', playerColour: 0, countdown: 0 };

/** Two cars on the main straight, `gap` clear metres and `lane` metres apart, at one speed. */
function pair(speed: number, gap: number, lane: number, config: Partial<RaceConfig> = {}): { sim: Simulation; me: SimCar; other: SimCar } {
  const sim = new Simulation(ring, 5); sim.setup({ ...BASE, ...config }); sim.start(); sim.step(NEUTRAL_INPUT);
  const [me, other] = carsOf(sim) as [SimCar, SimCar], s = 60, at = s + gap + me.phys.v.halfLength + other.phys.v.halfLength;
  for (const [c, where, d] of [[me, s, 0], [other, at, lane]] as const) { placeCar(c, ring, where, d, speed); c.race.raw = where; c.race.lastS = where; }
  return { sim, me, other };
}
/** One step with the car ahead held `gap` clear metres in front, `lane` to the side. */
function towed(p: ReturnType<typeof pair>, gap: number, lane = 0, input: ControlInput = GAS): void {
  const at = p.me.race.raw + gap + p.me.phys.v.halfLength + p.other.phys.v.halfLength;
  placeCar(p.other, ring, at, p.me.state.d + lane, p.me.state.speed); p.other.race.raw = at; p.other.race.lastS = at % ring.length; p.sim.step(input);
}

describe('the tow', () => {
  it('grows with closeness and speed, and is gone beside the line and beyond its reach', () => {
    const V = SPECS.formula;
    for (let gap = 2; gap < 55; gap += 5) expect(towAt(gap, 0, 80, V)).toBeGreaterThanOrEqual(towAt(gap + 5, 0, 80, V));
    expect(towAt(30, 0, 80, V)).toBeGreaterThan(towAt(30, 0, 50, V)); expect(towReach(80)).toBeGreaterThan(towReach(40));
    expect(towAt(10, 0, 80, V)).toBeGreaterThan(0.8); expect(towAt(10, 3, 80, V)).toBe(0); expect(towAt(towReach(80) + 1, 0, 80, V)).toBe(0); expect(towAt(10, 0, 10, V)).toBe(0);
  });
  it('makes the car behind faster than it could ever be alone', () => {
    const p = pair(80, 12, 0), lone = pair(80, 400, 0); for (let i = 0; i < 360; i++) { towed(p, 12); lone.sim.step(GAS); }
    expect(p.me.state.draft).toBeGreaterThan(0.6); expect(lone.me.state.draft).toBe(0); expect(p.me.state.speed).toBeGreaterThan(lone.me.state.speed + 1.5);
  });
  it('turns into a slingshot when the car pulls out, and only then', () => {
    const p = pair(75, 10, 0), { me } = p; for (let i = 0; i < 170; i++) towed(p, 10);
    expect(me.state.sling).toBe(0); expect(me.air.charge).toBeGreaterThan(0.8);
    let most = 0, relief = 0;
    for (let i = 0; i < 300; i++) { towed(p, 10, 6); most = Math.max(most, me.state.sling!); if (me.state.draft < 0.1) relief = Math.max(relief, me.phys.air.relief); }
    expect(most).toBeGreaterThan(0.8); expect(relief).toBeGreaterThan(0.15); expect(me.state.sling).toBe(0);
  });
});

describe('dirty air', () => {
  it('takes most from wings at speed and nothing from a car without them', () => {
    const lost = (id: 'formula' | 'sports' | 'vintage', v: number) => 1 - frontGrip(SPECS[id], v, 1);
    expect(lost('formula', 75)).toBeGreaterThan(0.1); expect(lost('formula', 75)).toBeLessThan(0.2); expect(lost('formula', 75)).toBeGreaterThan(lost('formula', 25) * 2.5);
    expect(lost('formula', 60)).toBeGreaterThan(lost('sports', 60) * 2); expect(lost('vintage', 60)).toBe(0); expect(frontGrip(SPECS.formula, 75, 0)).toBe(1);
  });
  it('reaches further to the side than the tow does', () => { const V = SPECS.formula; expect(towAt(10, 2.8, 70, V)).toBe(0); expect(messAt(10, 2.8, 70, V)).toBeGreaterThan(0.05); });
  it('makes a fast corner wider behind another car', () => {
    const turn = (gap: number): number => { const p = pair(70, gap, 0); for (let i = 0; i < 110; i++) towed(p, gap, 0, { ...GAS, throttle: 0.6, steer: i > 50 ? 1 : 0 }); return Math.abs(p.me.phys.yawRate); };
    expect(turn(4)).toBeLessThan(turn(400) * 0.985);
  });
});

describe('side by side', () => {
  it('pulls two cars together, gently, and only close and fast', () => {
    const V = SPECS.formula, W = V.halfWidth * 2;
    expect(sidePull(0, W + 0.3, 80, V, V)).toBeGreaterThan(0.1); expect(sidePull(0, -W - 0.3, 80, V, V)).toBeLessThan(-0.1); expect(Math.abs(sidePull(0, W, 90, V, V))).toBeLessThan(0.35);
    expect(sidePull(0, W + 2, 80, V, V)).toBe(0); expect(sidePull(6, W + 0.3, 80, V, V)).toBe(0); expect(sidePull(0, W + 0.3, 20, V, V)).toBe(0);
  });
});

describe('clean air', () => {
  it('is all there is against the clock, on the drag strip and alone', () => {
    expect(hasAir('trial', 4)).toBe(false); expect(hasAir('drag', 2)).toBe(false); expect(hasAir('race', 1)).toBe(false); expect(hasAir('grandprix', 2)).toBe(true);
    const strip = new Simulation(new Track(TRACK_DEFS.strip), 1); strip.setup({ ...BASE, mode: 'drag', map: 'strip', rivals: 1, countdown: 1 }); strip.setAutopilot(true); strip.start();
    for (let i = 0; i < 120 * 25; i++) { strip.step(NEUTRAL_INPUT); for (const c of carsOf(strip)) { expect(c.state.draft).toBe(0); expect(c.phys.air).toEqual({ relief: 0, front: 1, side: 0 }); } }
  });
  it('gives a lone car the same lap in a race as in a time trial, to the last bit', () => {
    const lap = (mode: ModeId): string => { const sim = new Simulation(ring, 9); sim.setup({ ...BASE, mode, rivals: 0 }); sim.setAutopilot(true); sim.start(); for (let i = 0; i < 120 * 40; i++) sim.step(NEUTRAL_INPUT); const p = sim.state.player; return [p.x, p.z, p.yaw, p.speed].join(); };
    expect(lap('grandprix')).toBe(lap('trial'));
  });
  it('comes back after a reset', () => { const p = pair(75, 8, 0), { me } = p; for (let i = 0; i < 120; i++) towed(p, 8); expect(me.phys.air.relief).toBeGreaterThan(0.1); placeCar(me, ring, 300, 0, 12); expect(me.phys.air).toEqual({ relief: 0, front: 1, side: 0 }); });
});

it('knows every car', () => { for (const id of CAR_IDS) { const t = airTraits(id); expect(t.hole).toBeGreaterThan(0.5); expect(t.nerves).toBeLessThan(0.3); expect(CARS[id]).toBeDefined(); } });

describe('computer drivers', () => {
  it.each([['ring', 'grandprix', 'formula'], ['dragon', 'race', 'sports']] as const)('use the tow on %s and pass without a pile-up', (map: MapId, mode: ModeId, car) => {
    const sim = new Simulation(new Track(TRACK_DEFS[map]), 11); sim.setup({ ...BASE, map, mode, car, rivals: 7, laps: 2 }); sim.setAutopilot(true); sim.start();
    let towed = 0, slung = 0, spun = 0, passed = 0;
    for (let i = 0; i < 120 * 150; i++) { sim.step(NEUTRAL_INPUT); for (const c of carsOf(sim)) { if (c.state.draft > 0.5) towed++; if (c.state.sling! > 0.5) slung++; if (Math.abs(c.phys.bodySlip) > 1 && c.state.speed > 5) spun++; } if (sim.state.clock > 15) passed += sim.drainEvents().filter((e) => e.type === 'place' && e.to < e.from).length; }
    expect(towed / 120).toBeGreaterThan(20); expect(slung / 120).toBeGreaterThan(1); expect(passed).toBeGreaterThan(3); expect(spun).toBe(0);
  });
});
