import { describe, expect, it } from 'vitest';
import { CARS } from '../src/core/cars.ts';
import { NEUTRAL_INPUT } from '../src/core/types.ts';
import { Bench, input } from '../src/sim/bench.ts';
import { collideCars } from '../src/sim/collisions.ts';
import { newCarState, newSimCar, placeCar, syncState } from '../src/sim/sim-car.ts';
import { DEFAULT_CONFIG, Simulation } from '../src/sim/simulation.ts';
import type { SimCar } from '../src/sim/sim-car.ts';
import { carsOf, track } from './helpers.ts';

const CAR = CARS.sports.shape;
const CORNERS = [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const;

/** Largest distance (m) any corner of the car sits beyond a barrier, using the track's own projection. */
function wallOver(c: SimCar): number {
  const st = c.state, fx = -Math.sin(st.yaw), fz = -Math.cos(st.yaw), rx = -fz, rz = fx;
  let worst = -Infinity;
  for (const [a, b] of CORNERS) {
    const x = st.x + fx * a * CAR.halfLength + rx * b * CAR.halfWidth;
    const z = st.z + fz * a * CAR.halfLength + rz * b * CAR.halfWidth;
    const p = track.project(x, z, st.s, 12);
    worst = Math.max(worst, p.d - track.sample(track.wallR, p.s), -track.sample(track.wallL, p.s) - p.d);
  }
  return worst;
}

describe('barriers', () => {
  it('cannot be passed at top speed from any angle', () => {
    for (const s of [150, 700, 1400, 2100, 2600, 3100]) {
      for (const side of [-1, 1]) {
        for (const deg of [5, 15, 30, 50, 70, 90]) {
          const b = new Bench(track, s, 0, 0);
          const yawOff = (-side * deg * Math.PI) / 180;
          const p = b.car.phys;
          p.yaw += yawOff;
          p.vx = -Math.sin(p.yaw) * 88; p.vz = -Math.cos(p.yaw) * 88;
          let worst = -Infinity;
          b.run(input({ throttle: 1, steer: side * 0.3 }), 1.5, (k) => { worst = Math.max(worst, wallOver(k.car)); return false; });
          expect(worst, `s=${s} side=${side} angle=${deg}`).toBeLessThan(0.03);
        }
      }
    }
  });

  it('stops a head-on hit, keeps speed in a scrape, and reports the normal speed', () => {
    const head = new Bench(track, 160, 0, 0);
    head.car.phys.yaw -= Math.PI / 2; // facing the right-hand barrier
    const hp = head.car.phys;
    hp.vx = -Math.sin(hp.yaw) * 30; hp.vz = -Math.cos(hp.yaw) * 30;
    head.run(input({}), 1.5);
    expect(Math.hypot(head.car.state.vx, head.car.state.vz)).toBeLessThan(8);
    const hit = head.events.filter((e) => e.type === 'impact' && !e.scrape);
    expect(hit.length).toBeGreaterThan(0);
    const force = Math.max(...hit.map((e) => (e.type === 'impact' ? e.force : 0)));
    expect(force).toBeGreaterThan(20);
    expect(force).toBeLessThan(35);

    const scrape = new Bench(track, 160, 4, 0);
    scrape.car.phys.yaw -= (6 * Math.PI) / 180;
    const sp = scrape.car.phys;
    sp.vx = -Math.sin(sp.yaw) * 60; sp.vz = -Math.cos(sp.yaw) * 60;
    scrape.run(input({ throttle: 1 }), 1.2);
    expect(scrape.car.state.speed).toBeGreaterThan(48);
    expect(scrape.events.some((e) => e.type === 'impact')).toBe(true);
  });
});

/** Separating-axis overlap depth of two cars (<= 0 when apart). */
function overlap(a: SimCar, b: SimCar): number {
  const axes = (c: SimCar): number[][] => {
    const y = c.state.yaw;
    return [[-Math.sin(y), -Math.cos(y)], [Math.cos(y), -Math.sin(y)]];
  };
  const radius = (c: SimCar, ax: number[]): number => {
    const [f, r] = axes(c);
    return c.phys.v.halfLength * Math.abs(f![0]! * ax[0]! + f![1]! * ax[1]!) + c.phys.v.halfWidth * Math.abs(r![0]! * ax[0]! + r![1]! * ax[1]!);
  };
  let min = Infinity;
  for (const ax of [...axes(a), ...axes(b)]) {
    const dist = Math.abs((b.state.x - a.state.x) * ax[0]! + (b.state.z - a.state.z) * ax[1]!);
    min = Math.min(min, radius(a, ax) + radius(b, ax) - dist);
  }
  return min;
}

describe('car to car', () => {
  it('untangles an 8-car pile-up without sticking or exploding', () => {
    const sim = new Simulation(track, 5);
    sim.setup({ ...DEFAULT_CONFIG, laps: 3, rivals: 7, difficulty: 'medium', playerColour: 0, countdown: 0 });
    // Idle phase: every car holds its brakes, so only the contacts move them.
    const cars = carsOf(sim);
    cars.forEach((c, i) => placeCar(c, track, 120 + (i % 4) * 2.5, -3 + Math.floor(i / 4) * 1.4, 0));
    let maxSpeed = 0;
    for (let i = 0; i < 360; i++) {
      sim.step(NEUTRAL_INPUT);
      for (const c of cars) maxSpeed = Math.max(maxSpeed, Math.hypot(c.state.vx, c.state.vz));
    }
    expect(maxSpeed).toBeLessThan(12);
    for (let i = 0; i < cars.length; i++) {
      for (let j = i + 1; j < cars.length; j++) expect(overlap(cars[i]!, cars[j]!)).toBeLessThan(0.05);
      expect(wallOver(cars[i]!)).toBeLessThan(0.03);
    }
  });

  it('a rear-end hit conserves momentum, loses energy and the cars separate', () => {
    const a = newSimCar(newCarState(0, 'A', false, 0)), b = newSimCar(newCarState(1, 'B', false, 1));
    placeCar(a, track, 100, 0, 40);
    placeCar(b, track, 107, 0.6, 20);
    const momentum = (): [number, number] => [a.phys.vx + b.phys.vx, a.phys.vz + b.phys.vz];
    const energy = (): number => a.phys.vx ** 2 + a.phys.vz ** 2 + b.phys.vx ** 2 + b.phys.vz ** 2;
    const m0 = momentum(), e0 = energy();
    let touched = false;
    for (let i = 0; i < 120; i++) {
      for (const c of [a, b]) { c.phys.cx += c.phys.vx / 120; c.phys.cz += c.phys.vz / 120; c.phys.yaw += c.phys.yawRate / 120; }
      if (collideCars(a, b, () => {})) touched = true;
      syncState(a, 1 / 120); syncState(b, 1 / 120);
      expect(overlap(a, b)).toBeLessThan(0.06);
    }
    const m1 = momentum();
    expect(touched).toBe(true);
    expect(Math.hypot(m1[0] - m0[0], m1[1] - m0[1])).toBeLessThan(1e-6);
    expect(energy()).toBeLessThan(e0);
    expect(overlap(a, b)).toBeLessThan(0);
    expect(Math.abs(a.phys.yawRate) + Math.abs(b.phys.yawRate)).toBeLessThan(1.5);
  });
});
