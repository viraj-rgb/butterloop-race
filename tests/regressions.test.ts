import { describe, expect, it } from 'vitest';
import { Track } from '../src/core/track.ts';
import { TRACK_DEFS } from '../src/core/maps/index.ts';
import { NEUTRAL_INPUT } from '../src/core/types.ts';
import { DEFAULT_CONFIG, Simulation } from '../src/sim/simulation.ts';
import { carsOf, track } from './helpers.ts';

const GREEN = { ...DEFAULT_CONFIG, countdown: 0, laps: 2 };

describe('problems that were fixed once', () => {
  it('keeps monster trucks out of the sky when they run over parked cars', () => {
    const arena = new Track(TRACK_DEFS.arena), sim = new Simulation(arena, 3);
    sim.setup({ ...GREEN, mode: 'monster', map: 'arena', car: 'monster', rivals: 5 }); sim.setAutopilot(true); sim.start();
    let highest = 0;
    for (let i = 0; i < 120 * 90; i++) { sim.step(NEUTRAL_INPUT); for (const c of sim.state.cars) highest = Math.max(highest, c.y - arena.surfaceHeight(c.s, c.d)); }
    expect(highest).toBeGreaterThan(0.8); expect(highest).toBeLessThan(8);
  });

  it('gives no rolling start for a reset at the green light', () => {
    const sim = new Simulation(track, 4); sim.setup({ ...GREEN, rivals: 0 }); sim.start();
    for (let i = 0; i < 60; i++) { sim.requestReset(); sim.step({ ...NEUTRAL_INPUT, throttle: 1 }); }
    expect(sim.drainEvents().some((e) => e.type === 'reset')).toBe(false);
  });

  it('does not flicker boost on an empty meter', () => {
    const sim = new Simulation(track, 5); sim.setup({ ...GREEN, rivals: 7 }); sim.start();
    let most = 0;
    for (let s = 0; s < 40; s++) {
      for (let i = 0; i < 120; i++) sim.step({ ...NEUTRAL_INPUT, throttle: 1, boost: true });
      most = Math.max(most, sim.drainEvents().filter((e) => e.type === 'boost' && e.car === 0).length);
    }
    expect(most).toBeLessThanOrEqual(4);
  });

  it('brings back a car whose heading has become nonsense', () => {
    const sim = new Simulation(track, 6); sim.setup({ ...GREEN, rivals: 0 }); sim.start();
    for (let i = 0; i < 240; i++) sim.step({ ...NEUTRAL_INPUT, throttle: 1 });
    carsOf(sim)[0]!.phys.yaw = NaN;
    for (let i = 0; i < 120; i++) sim.step({ ...NEUTRAL_INPUT, throttle: 1 });
    const p = sim.state.player; for (const v of [p.x, p.y, p.z, p.yaw, p.speed]) expect(Number.isFinite(v)).toBe(true);
  });

  it('places a photo finish by the moment each car crossed', () => {
    let checked = 0;
    for (let k = 0; k < 12; k++) {
      const sim = new Simulation(track, 7); sim.setup({ ...GREEN, rivals: 1, laps: 1 }); sim.start(); sim.step(NEUTRAL_INPUT);
      const L = track.length;
      carsOf(sim).forEach((c, i) => {
        const back = 0.4 + k * 0.028 - (i === 1 ? 0.15 : 0), s = L - back, p = track.pointAt(s, i ? 2.5 : -2.5);
        const n = Math.hypot(p.tx, p.tz); c.phys.yaw = Math.atan2(-p.tx, -p.tz); c.phys.cx = p.x; c.phys.cz = p.z; c.phys.vx = (p.tx / n) * 40; c.phys.vz = (p.tz / n) * 40;
        c.state.s = s; c.state.d = i ? 2.5 : -2.5; c.race.raw = s; c.race.started = true; c.race.lastS = s; c.race.next = track.checkpoints.length;
      });
      for (let i = 0; i < 12; i++) sim.step(NEUTRAL_INPUT);
      const places = new Map(sim.drainEvents().flatMap((e) => (e.type === 'finish' ? [[e.car, e.place] as const] : [])));
      if (places.size !== 2) continue;
      checked++; for (const r of sim.results()) expect(places.get(r.id)).toBe(r.place);
    }
    expect(checked).toBeGreaterThan(8);
  });

  it('shuffles the grid for the next race but keeps the same cars', () => {
    const sim = new Simulation(track, 8), grid = () => { sim.setup({ ...GREEN, rivals: 7 }); return { spots: sim.state.cars.map((c) => Math.round(c.s)).join(), cars: sim.state.cars.map((c) => c.car).join() }; };
    const a = grid(), b = grid(), c = grid();
    expect(new Set([a.spots, b.spots, c.spots]).size).toBeGreaterThan(1); expect(b.cars).toBe(a.cars); expect(c.cars).toBe(a.cars);
  });
});
