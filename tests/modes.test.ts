import { describe, expect, it } from 'vitest';
import { CAR_IDS, CARS, COLOURS_PER_CAR } from '../src/core/cars.ts';
import { mulberry32 } from '../src/core/math.ts';
import { TRACK_DEFS } from '../src/core/maps/index.ts';
import { DRIFT_MEDALS, driftMedal, fitMode, type MapId, MODE_IDS, MODES, type ModeId } from '../src/core/modes.ts';
import { Track } from '../src/core/track.ts';
import { NEUTRAL_INPUT, type SimEvent } from '../src/core/types.ts';
import { rivalCars } from '../src/sim/rivals.ts';
import { DEFAULT_CONFIG, Simulation } from '../src/sim/simulation.ts';

const tracks = new Map<MapId, Track>(), course = (id: MapId): Track => { let t = tracks.get(id); if (!t) tracks.set(id, t = new Track(TRACK_DEFS[id])); return t; };

describe('mode table', () => {
  it('offers only things that exist, with defaults that are on the list', () => {
    for (const id of MODE_IDS) {
      const m = MODES[id]; expect(m.id).toBe(id);
      expect(m.maps.length).toBeGreaterThan(0); expect(m.cars.length).toBeGreaterThan(0);
      for (const c of m.cars) expect(CARS[c]).toBeDefined();
      expect(m.laps).toContain(m.defaultLaps); expect(m.rivals).toContain(m.defaultRivals);
    }
    for (const id of CAR_IDS) { expect(CARS[id].colours).toHaveLength(COLOURS_PER_CAR); expect(MODE_IDS.some((m) => MODES[m].cars.includes(id))).toBe(true); }
  });
  it('repairs combinations a mode does not allow', () => {
    expect(fitMode('monster', 'dragon', 'formula')).toEqual({ map: 'arena', car: 'monster' });
    expect(fitMode('race', 'ring', 'vintage')).toEqual({ map: 'ring', car: 'vintage' });
  });
  it('grades drift scores by the length of the event', () => {
    for (const map of MODES.drift.maps) {
      const m = DRIFT_MEDALS[map]!; expect(m.bronze).toBeLessThan(m.silver); expect(m.silver).toBeLessThan(m.gold);
      expect(driftMedal(map, 2, m.gold * 2)).toBe('gold'); expect(driftMedal(map, 2, m.gold * 2 - 1)).toBe('silver'); expect(driftMedal(map, 1, m.bronze - 1)).toBeNull();
    }
    expect(driftMedal('ring', 1, 1e6)).toBeNull();
  });
});

describe('rival grids', () => {
  it('keep trucks and formula cars among themselves and never need more than three models', () => {
    for (const mode of MODE_IDS) for (const car of MODES[mode].cars) for (let seed = 1; seed < 8; seed++) {
      const grid = rivalCars(mode, car, 7, mulberry32(seed)); expect(grid).toHaveLength(7);
      expect(new Set([car, ...grid]).size).toBeLessThanOrEqual(3);
      const apart = ['Hyper', 'Monster', 'Formula'], own = CARS[car].class; expect(grid.every((g) => MODES[mode].cars.includes(g))).toBe(true);
      for (const g of grid) if (apart.includes(own)) expect(CARS[g].class).toBe(own); else expect(apart).not.toContain(CARS[g].class);
    }
    expect(rivalCars('trial', 'sports', 0, mulberry32(1))).toEqual([]);
  });
});

describe('every event can be driven', () => {
  const start = (mode: ModeId, map: MapId, car: (typeof CAR_IDS)[number], laps = 1): Simulation => {
    const sim = new Simulation(course(map), 5); sim.setup({ ...DEFAULT_CONFIG, mode, map, car, laps, rivals: MODES[mode].defaultRivals, countdown: 0.2 }); sim.setAutopilot(true); sim.start(); return sim;
  };
  const cases = MODE_IDS.flatMap((mode) => MODES[mode].maps.map((map) => [mode, map] as const));
  it.each(cases)('%s on %s starts, moves off and keeps every car on the course', (mode, map) => {
    for (const car of MODES[mode].cars) {
      const sim = start(mode, map, car), events: SimEvent[] = []; expect(sim.state.config).toMatchObject({ mode, map, car });
      for (let i = 0; i < 120 * 12; i++) { sim.step(NEUTRAL_INPUT); if (i % 20 === 0) events.push(...sim.drainEvents()); }
      for (const c of sim.state.cars) {
        expect(Number.isFinite(c.x + c.y + c.z + c.yaw + c.speed)).toBe(true); expect(c.progress).toBeGreaterThan(60);
        expect(c.d).toBeLessThan(sim.track.sample(sim.track.wallR, c.s)); expect(-c.d).toBeLessThan(sim.track.sample(sim.track.wallL, c.s));
      }
      expect(events.filter((e) => e.type === 'reset')).toHaveLength(0);
    }
  });

  it('monster trucks flatten parked cars, and other cars never meet them', () => {
    const sim = start('monster', 'arena', 'monster'); let smashes = 0;
    for (let i = 0; i < 120 * 45; i++) { sim.step(NEUTRAL_INPUT); if (i % 20 === 0) smashes += sim.drainEvents().filter((e) => e.type === 'smash').length; }
    expect(smashes).toBeGreaterThan(2); expect(sim.state.cars.reduce((n, c) => n + c.smashed, 0)).toBe(smashes);
    expect(Math.max(...sim.track.crushed)).toBeGreaterThan(0.5);
    sim.setup({ ...sim.state.config, mode: 'trial', car: 'sports', rivals: 0 }); expect(sim.track.parkedCars).toBe(false); expect(Math.max(...sim.track.crushed)).toBe(0);
  });
  it('drift battles rank by score', () => {
    const sim = start('driftrace', 'docks', 'drift');
    for (let i = 0; i < 120 * 200 && !sim.state.cars.every((c) => c.finished); i++) { sim.step(NEUTRAL_INPUT); if (i % 60 === 0) sim.drainEvents(); }
    const rows = sim.results(), byPlace = [...rows].sort((a, b) => a.place - b.place).map((r) => r.score);
    expect(byPlace).toEqual([...byPlace].sort((a, b) => b - a)); expect(byPlace[0]).toBeGreaterThan(0);
  });
});
