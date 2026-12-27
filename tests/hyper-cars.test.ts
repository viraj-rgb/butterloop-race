import { describe, expect, it } from 'vitest';
import { EngineCore } from '../src/audio/engine-core.ts';
import { EngineController, windMix } from '../src/audio/mix.ts';
import { voiceFor } from '../src/audio/voices.ts';
import { CAR_IDS, CARS, CARS_BY_CLASS, type CarId } from '../src/core/cars.ts';
import type { MapId } from '../src/core/modes.ts';
import { MODES } from '../src/core/modes.ts';
import { NEUTRAL_INPUT } from '../src/core/types.ts';
import { Bench, input } from '../src/sim/bench.ts';
import { maxDriveForce, rpmAt } from '../src/sim/powertrain.ts';
import { leadCar, rivalPool } from '../src/sim/rivals.ts';
import { DEFAULT_CONFIG, Simulation } from '../src/sim/simulation.ts';
import { balancedTo, evenedTo, SPECS } from '../src/sim/specs.ts';
import { gearLabel } from '../src/ui/format.ts';
import { trackOf } from './ghost-helpers.ts';

const NEW: readonly CarId[] = ['hyper', 'trackcar', 'proto', 'electric', 'wedge', 'longtail', 'tuner', 'muscle'];
const HYPER: readonly CarId[] = ['hyper', 'trackcar', 'proto', 'electric'];
const until = (id: CarId, kmh: number): number => new Bench(undefined, 0, 0, 0, 7, id).run(input({ throttle: 1 }), 60, (b) => b.car.state.speed * 3.6 >= kmh);

describe('the eight new cars', () => {
  it('stand at the end of the list, in the order ghosts and rooms store', () => { expect(CAR_IDS.slice(15)).toEqual(NEW); expect(CARS_BY_CLASS.Hyper).toEqual(HYPER); });
  it('may enter what suits them', () => {
    for (const id of NEW) { for (const m of ['race', 'trial', 'drag'] as const) expect(MODES[m].cars).toContain(id); expect(MODES.rally.cars).not.toContain(id); expect(MODES.grandprix.cars).not.toContain(id); }
    for (const m of ['drift', 'driftrace'] as const) expect(MODES[m].cars.filter((c) => NEW.includes(c))).toEqual(['tuner', 'muscle']);
  });
  it('Hyper cars race Hyper cars, and nobody else ever meets one', () => {
    for (const car of MODES.race.cars) { const pool = rivalPool('race', car); if (HYPER.includes(car)) expect([...pool, car].sort()).toEqual([...HYPER].sort()); else expect(pool.some((c) => HYPER.includes(c))).toBe(false); }
  });
  it('are quicker than what was there, each in its own way', () => {
    expect(until('electric', 100)).toBeLessThan(2.4); expect(until('hyper', 300)).toBeLessThan(until('formula', 300)); expect(until('electric', 300)).toBeLessThan(until('trackcar', 300)); expect(CARS.electric.topSpeed * 3.6).toBeGreaterThan(400);
    for (const id of ['trackcar', 'proto'] as const) expect(SPECS[id].downforce / SPECS[id].mass).toBeGreaterThan(1.5 * (SPECS.gt3.downforce / SPECS.gt3.mass));
  });
});

describe('what makes them different to drive', () => {
  it('turbos have to wake up: the same revs pull harder a moment later', () => {
    for (const id of ['wedge', 'tuner'] as const) {
      const b = new Bench(undefined, 0, 0, 38, 7, id); b.run(input({}), 0.5); const a: number[] = [];
      for (let i = 0; i < 90; i++) { const v = b.car.state.speed; b.step(input({ throttle: 1 })); a.push(b.car.state.speed - v); }
      expect(b.car.phys.pt.spool).toBeGreaterThan(0.5); expect(a[80]!).toBeGreaterThan(a[25]! * 1.25);
    }
  });
  it('the muscle car lights up its tyres pulling away, the others do not', () => {
    const spin = (id: CarId): number => { const b = new Bench(undefined, 0, 0, 0, 7, id); let m = 0; b.run(input({ throttle: 1 }), 3, (x) => { m = Math.max(m, x.car.phys.spin); return false; }); return m; };
    expect(spin('muscle')).toBeGreaterThan(0.6); expect(spin('sports')).toBeLessThan(0.3); expect(spin('hyper')).toBeLessThan(0.3);
  });
  it('the long tail is never quite still near its top speed', () => {
    const wander = (id: CarId, v: number): number => { const b = new Bench(undefined, 0, 0, v, 7, id); let m = 0; b.run(input({ throttle: 1 }), 5, (x) => { m = Math.max(m, Math.abs(x.car.state.yawRate)); return false; }); return m; };
    expect(wander('longtail', 100)).toBeGreaterThan(4 * wander('hyper', 100)); expect(wander('longtail', 50)).toBeLessThan(0.002); expect(wander('longtail', 100)).toBeLessThan(0.1);
  });
  it('the electric car has one gear: no changes, no bangs, no pause', () => {
    const b = new Bench(undefined, 0, 0, 0, 7, 'electric'); b.run(input({ throttle: 1 }), 30); b.run(input({}), 2); expect(b.events.filter((e) => e.type === 'shift')).toHaveLength(0);
    expect(rpmAt(SPECS.electric, CARS.electric.topSpeed, 1)).toBeLessThan(SPECS.electric.engine.redlineRpm); expect(gearLabel(1, 1)).toBe('D'); expect(gearLabel(1, 6)).toBe('1');
  });
});

describe('sharing a pace between one gear and many', () => {
  const kmh200 = (spec: (typeof SPECS)[CarId]): number => { const b = new Bench(undefined, 0, 0, 0, 7, spec.id); (b.car.phys as { v: typeof spec }).v = spec; return b.run(input({ throttle: 1 }), 60, (x) => x.car.state.speed * 3.6 >= 200); };
  it('both keep their own revs and gears, and stay together', () => {
    for (const [own, lead] of [['electric', 'hyper'], ['hyper', 'electric'], ['proto', 'electric']] as const) {
      const even = balancedTo(SPECS[own], SPECS[lead]); expect(even.engine.redlineRpm).toBe(SPECS[own].engine.redlineRpm); expect(even.engine.ratios).toHaveLength(SPECS[own].engine.ratios.length);
      expect(maxDriveForce(even, 60) / even.mass / (maxDriveForce(SPECS[lead], 60) / SPECS[lead].mass)).toBeCloseTo(0.97, 1); expect(Math.abs(kmh200(even) / kmh200(SPECS[lead]) - 1)).toBeLessThan(0.12);
    }
    expect(evenedTo(SPECS.electric, SPECS.sports).engine.ratios).toHaveLength(2);
  });
  it('a room of Hyper cars has a Hyper pace, any other the usual one', () => { expect(leadCar('race', ['proto', 'electric'])).toBe('hyper'); expect(leadCar('race', ['proto', 'coupe'])).toBe('sports'); expect(leadCar('grandprix', ['fv10'])).toBe('formula'); });
});

describe('computer drivers', () => {
  it.each(NEW)('take the %s round every place without spinning or a reset', (car) => {
    for (const map of ['dragon', 'docks', 'ring', 'mesa', 'arena'] as MapId[]) {
      const sim = new Simulation(trackOf(map), 5); sim.setup({ ...DEFAULT_CONFIG, mode: 'trial', map, car, laps: 1, rivals: 0, countdown: 0.2 }); sim.setAutopilot(true); sim.start(); const c = sim.state.cars[0]!; let worst = 0;
      for (let i = 0; i < 120 * 150 && !c.finished; i++) { sim.step(NEUTRAL_INPUT); if (c.speed > 8) worst = Math.max(worst, Math.abs(Math.atan2(c.lateralSpeed, c.speed))); for (const e of sim.drainEvents()) expect(e.type, `${map}`).not.toBe('reset'); }
      expect(c.finished, map).toBe(true); expect(worst * 57.3, map).toBeLessThan(40);
    }
  });
});

describe('how they sound', () => {
  const level = (car: CarId, rpm: number, load: number): number => { const core = new EngineCore(48000, voiceFor(car), 3), out = new Float32Array(48000); for (let i = 0; i + 128 <= out.length; i += 128) { core.setTargets(rpm, load, load, 0, 0, 20); core.render(out, i, 128); } let s = 0; for (const x of out) s += x * x; return 10 * Math.log10(s / out.length + 1e-12); };
  it('the electric car is silent at rest, sings when it pulls, and hums when it coasts', () => { expect(level('electric', 0, 0)).toBeLessThan(-55); expect(level('electric', 12000, 1)).toBeGreaterThan(-32); expect(level('electric', 12000, 0)).toBeLessThan(level('electric', 12000, 1) - 4); });
  it('has no starter motor', () => { const c = new EngineController('electric'); c.start(); expect(c.starting).toBe(false); const d = new EngineController('muscle'); d.start(); expect(d.starting).toBe(true); });
  it('the wind goes on rising to 400 km/h', () => { expect(windMix(110).gain).toBeGreaterThan(windMix(95).gain); expect(windMix(95).gain).toBeGreaterThan(windMix(84).gain); expect(windMix(130).gain).toBeLessThan(0.8); });
});
