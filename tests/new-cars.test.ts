import { describe, expect, it } from 'vitest';
import { massOf } from '../src/audio/surface-mix.ts';
import { voiceFor } from '../src/audio/voices.ts';
import { byClass, CAR_CLASSES, CAR_IDS, CARS, CARS_BY_CLASS, type CarId, COLOURS_PER_CAR, isTruck } from '../src/core/cars.ts';
import { WEATHER_IDS } from '../src/core/conditions.ts';
import { decodeGhost, encodeGhost } from '../src/core/ghost-codec.ts';
import { checkGhost, type CourseTable } from '../src/core/ghost-check.ts';
import { GHOST_CARS } from '../src/core/ghost-format.ts';
import { mulberry32 } from '../src/core/math.ts';
import { type MapId, MODE_IDS, MODES } from '../src/core/modes.ts';
import { bestKey, defaultSave, MAX_SAVE_CHARS, parseSave } from '../src/core/save.ts';
import { NEUTRAL_INPUT } from '../src/core/types.ts';
import table from '../src/core/course-table.json';
import { fitRoomCar, ROOM_MODES, roomCars } from '../src/net/room-wire.ts';
import { Bench, input } from '../src/sim/bench.ts';
import { elevationMarkup } from '../src/ui/art.ts';
import { CAR_COUNT } from '../src/ui/copy.ts';
import { allowedCars, carsLabel } from '../src/ui/flow.ts';
import { MODELS_PER_GRID, rivalCars, rivalPool } from '../src/sim/rivals.ts';
import { DEFAULT_CONFIG, Simulation } from '../src/sim/simulation.ts';
import { balancedTo, SPECS } from '../src/sim/specs.ts';
import { FACES } from '../src/ui/hud-dial-faces.ts';
import { drive, trackOf } from './ghost-helpers.ts';

const FIRST_SIX: readonly CarId[] = ['sports', 'drift', 'vintage', 'rally', 'monster', 'formula'];
const MODERN: readonly CarId[] = ['formula', 'fv10', 'fv8', 'fground'];
const courses = table as unknown as CourseTable;

describe('the garage', () => {
  it('keeps the first six where ghosts and rooms expect them', () => {
    expect(CAR_IDS.slice(0, 6)).toEqual(FIRST_SIX); expect(CAR_IDS).toHaveLength(23); expect(new Set(CAR_IDS).size).toBe(23); expect(GHOST_CARS).toEqual(CAR_IDS);
  });
  it('puts every car in one class', () => {
    expect(CAR_CLASSES.flatMap((k) => CARS_BY_CLASS[k]).sort()).toEqual([...CAR_IDS].sort());
    for (const k of CAR_CLASSES) expect(CARS_BY_CLASS[k].length, k).toBeGreaterThan(1);
    expect(CAR_IDS.filter(isTruck)).toEqual(['monster', 'van']);
  });
  it.each(CAR_IDS)('%s says what it is', (id) => {
    const c = CARS[id], v = SPECS[id];
    expect(c.id).toBe(id); expect(c.shape.halfLength).toBeGreaterThan(1); expect(c.gears).toBe(v.engine.ratios.length - 1); expect(massOf(id)).toBe(v.mass);
    expect(c.drive).toBe(v.driveFront > 0 ? 'AWD' : 'RWD'); expect(c.colours).toHaveLength(COLOURS_PER_CAR); expect(new Set(c.colours.map((x) => x.body)).size).toBe(COLOURS_PER_CAR); expect(new Set(c.colours.map((x) => x.name)).size).toBe(COLOURS_PER_CAR);
    for (const x of c.colours) { expect(x.body).toMatch(/^#[0-9a-f]{6}$/); expect(x.accent).toMatch(/^#[0-9a-f]{6}$/); expect(x.metallic).toBeGreaterThanOrEqual(0); expect(x.metallic).toBeLessThanOrEqual(1); }
    for (const s of Object.values(c.stats)) { expect(s).toBeGreaterThanOrEqual(0); expect(s).toBeLessThanOrEqual(1); }
    expect(c.blurb.length).toBeLessThan(110); expect(`${c.name}${c.blurb}${c.kind}${c.engine}`).not.toMatch(/[\u2013\u2014]/); expect(FACES[id]).toBeDefined();
  });
  it('gives every car its own name, voice and dial', () => {
    for (const pick of [(id: CarId) => CARS[id].name, (id: CarId) => CARS[id].voice, (id: CarId) => JSON.stringify(FACES[id])]) expect(new Set(CAR_IDS.map(pick)).size).toBe(CAR_IDS.length);
    expect([voiceFor('fv10').cylinders, voiceFor('fv8').cylinders, voiceFor('f67').cylinders, voiceFor('coupe').cylinders, voiceFor('buggy').cylinders]).toEqual([10, 8, 12, 6, 4]);
    expect(CARS.fv10.redlineRpm).toBeGreaterThan(CARS.fv8.redlineRpm); expect(CARS.fv8.redlineRpm).toBeGreaterThan(CARS.fground.redlineRpm);
  });
});

describe('how the new cars drive', () => {
  const kmh = (id: CarId, to: number): number => new Bench(undefined, 0, 0, 0, 7, id).run(input({ throttle: 1 }), 60, (b) => b.car.state.speed * 3.6 >= to);
  const topOf = (id: CarId): number => { const b = new Bench(undefined, 0, 0, CARS[id].topSpeed * 0.8, 7, id); b.run(input({ throttle: 1 }), 60); return b.car.state.speed; };
  const cornerG = (id: CarId, v: number): number => { const b = new Bench(undefined, 0, 0, v, 7, id); let g = 0; b.run((x) => input({ steer: 1, throttle: x.car.state.speed < v ? 0.8 : 0 }), 4, (x) => { if (x.time > 2.5) g += Math.abs(x.car.state.yawRate * x.car.state.speed) / 9.81 / 180; return false; }); return g; };
  it.each(CAR_IDS)('%s reaches about the speed on its sheet', (id) => { expect(Math.abs(topOf(id) / CARS[id].topSpeed - 1)).toBeLessThan(0.05); });
  it('each differs from its nearest relative the way its text says', () => {
    expect(cornerG('gt3', 60)).toBeGreaterThan(cornerG('sports', 60) * 1.08); expect(Math.abs(cornerG('gt3', 14) / cornerG('sports', 14) - 1)).toBeLessThan(0.05);
    expect(SPECS.fground.downforce / SPECS.fground.mass).toBeGreaterThan(SPECS.formula.downforce / SPECS.formula.mass); expect(SPECS.fv10.mu).toBeLessThan(SPECS.fv8.mu); expect(SPECS.fv8.mu).toBeLessThan(SPECS.formula.mu);
    expect(SPECS.f67.downforce).toBe(0); expect(kmh('van', 100)).toBeGreaterThan(kmh('monster', 100)); expect(SPECS.van.cgHeight).toBeGreaterThan(SPECS.monster.cgHeight);
    expect(SPECS.buggy.mass).toBeLessThan(SPECS.rally.mass); expect(SPECS.buggy.travelLimit).toBeGreaterThan(SPECS.rally.travelLimit); expect(SPECS.hatch.driveFront).toBe(0.5);
  });
  it('the old grand prix car slides on its throttle and the modern ones do not', () => {
    const slide = (id: CarId): number => { let m = 0; const b = new Bench(undefined, 0, 0, 40, 7, id); b.run((x) => input({ steer: 1, throttle: x.car.state.speed < 40 ? 0.8 : 0 }), 4, (x) => { m = Math.max(m, Math.abs(Math.atan2(x.car.state.lateralSpeed, x.car.state.speed)) * 57.3); return false; }); return m; };
    expect(slide('f67')).toBeGreaterThan(8); expect(slide('f67')).toBeLessThan(30); expect(slide('fground')).toBeLessThan(6);
  });
  it.each(CAR_IDS)('%s never spins on full lock, power, a lift or a flick', (id) => {
    for (const share of [0.2, 0.35, 0.5, 0.7, 0.9]) for (const hands of [
      (_t: number, slow: boolean) => input({ steer: 1, throttle: slow ? 0.7 : 0 }), () => input({ steer: 0.6, throttle: 1 }), (t: number) => input({ steer: 0.8, throttle: t < 1 ? 1 : 0 }), (t: number) => input({ steer: t < 0.5 ? 1 : t < 1.2 ? -1 : 0, throttle: 0.6 }),
    ]) {
      const v = CARS[id].topSpeed * share, b = new Bench(undefined, 0, 0, v, 7, id); let worst = 0;
      b.run((x) => hands(x.time, x.car.state.speed < v), 4, (x) => { const c = x.car.state; if (Math.hypot(c.speed, c.lateralSpeed) > 3) worst = Math.max(worst, Math.abs(Math.atan2(c.lateralSpeed, Math.max(0.1, c.speed)))); return false; });
      expect(worst * 57.3).toBeLessThan(35); expect(Number.isFinite(b.car.state.x + b.car.state.y + b.car.state.z)).toBe(true);
    }
  });
});

describe('who races whom', () => {
  const pools = (mode: (typeof MODE_IDS)[number], car: CarId): Set<CarId> => new Set(Array.from({ length: 40 }, (_, seed) => rivalCars(mode, car, 7, mulberry32(seed + 1))).flat());
  it('mixes the modern formula cars, and keeps 1967 to itself', () => {
    for (const mode of ['grandprix', 'race'] as const) { for (const car of MODERN) expect([...pools(mode, car)].sort()).toEqual([...MODERN].sort()); expect([...pools(mode, 'f67')]).toEqual(['f67']); }
  });
  it('sends out the van with the truck, and road cars with road cars', () => {
    expect([...pools('monster', 'van')].sort()).toEqual(['monster', 'van']); expect([...pools('rally', 'monster')].sort()).toEqual(['monster', 'van']);
    expect(pools('race', 'sports')).toEqual(new Set(['sports', 'drift', 'vintage', 'rally', 'gt3', 'coupe', 'hatch', 'wedge', 'longtail', 'tuner', 'muscle'])); expect(pools('rally', 'buggy')).toEqual(new Set(['rally', 'vintage', 'hatch', 'buggy']));
    for (const mode of MODE_IDS) for (const car of MODES[mode].cars) for (let s = 0; s < 5; s++) expect(new Set([car, ...rivalCars(mode, car, 7, mulberry32(s))]).size).toBeLessThanOrEqual(MODELS_PER_GRID);
  });
  it('gives every rival the pace of the car it races', () => {
    for (const mode of MODE_IDS) for (const car of MODES[mode].cars) for (const other of rivalPool(mode, car)) { const b = balancedTo(SPECS[other], SPECS[car]); expect(b.capability.topSpeed / SPECS[car].capability.topSpeed).toBeGreaterThan(0.9); expect(b.capability.topSpeed / SPECS[car].capability.topSpeed).toBeLessThan(1.1); }
  });
  it('lets the van flatten cars', () => {
    const sim = new Simulation(trackOf('arena'), 5); sim.setup({ ...DEFAULT_CONFIG, mode: 'monster', map: 'arena', car: 'van', laps: 1, rivals: 3, countdown: 0.2 }); expect(sim.track.parkedCars).toBe(true); sim.setAutopilot(true); sim.start();
    for (let i = 0; i < 120 * 45; i++) sim.step(NEUTRAL_INPUT);
    expect(sim.state.cars.filter((c) => c.car === 'van').reduce((n, c) => n + c.smashed, 0)).toBeGreaterThan(0);
  });
  it('keeps formula cars out of a street race in a live room', () => {
    expect(roomCars('race').some((c) => CARS[c].class === 'Formula')).toBe(false); expect(roomCars('race')).toEqual(expect.arrayContaining(['gt3', 'coupe', 'hatch', 'hyper', 'electric', 'muscle']));
    for (const mode of ROOM_MODES) { expect(fitRoomCar(mode, 'nonsense')).toBe(MODES[mode].cars[0]); expect(FIRST_SIX).toContain(roomCars(mode)[0]); }
    expect(fitRoomCar('grandprix', 'fv10')).toBe('fv10');
  });
});

describe('all the cars in the menus', () => {
  it('sorts any list by class and loses none', () => {
    for (const mode of MODE_IDS) {
      const cars = byClass(allowedCars(mode)), order = cars.map((c) => CAR_CLASSES.indexOf(CARS[c].class));
      expect([...cars].sort()).toEqual([...allowedCars(mode)].sort()); expect(order).toEqual([...order].sort((a, b) => a - b));
    }
    expect(byClass(CAR_IDS)[0]).toBe('sports');
  });
  it('never puts more than five cars side by side', () => { for (const k of CAR_CLASSES) expect(CARS_BY_CLASS[k].length).toBeLessThanOrEqual(5); });
  it('describes the cars of a mode in one short line', () => {
    expect(carsLabel('trial')).toBe('All 23'); expect(carsLabel('grandprix')).toBe('All 5 in the Formula class'); expect(carsLabel('monster')).toBe('Oni Crusher, Daruma Van');
    for (const mode of MODE_IDS) expect(carsLabel(mode).length).toBeLessThan(48);
  });
  it('says how many cars there are', () => { expect(CAR_COUNT).toBe('Twenty-three'); expect(CAR_IDS).toHaveLength(23); });
  it('draws a clean outline for a car without a picture', () => {
    for (const look of ['car', 'winged', 'cigar', 'low', 'box', 'frame'] as const) for (const id of CAR_IDS) expect(elevationMarkup(CARS[id].shape, look)).not.toMatch(/NaN|undefined/);
  });
});

describe('what was saved before still loads', () => {
  it('an old save keeps its records and gains the new cars', () => {
    const old = { version: 2, settings: { units: 'mph' }, best: { 'trial|ring|formula': { lap: 80.1, time: {}, score: {} } }, races: 9, wins: 2, colours: { sports: 3, drift: 1, vintage: 0, rally: 2, monster: 5, formula: 7 }, config: { mode: 'grandprix', map: 'ring', car: 'formula' } };
    const s = parseSave(JSON.stringify(old)); expect(s.best['trial|ring|formula']!.lap).toBe(80.1); expect(s.colours).toMatchObject(old.colours); expect(s.colours.f67).toBe(0); expect(s.config).toMatchObject(old.config); expect(s.settings.units).toBe('mph');
  });
  it('a save with every record in it is not taken for rubbish', () => {
    const s = defaultSave(); for (const m of MODE_IDS) for (const p of MODES[m].maps) for (const c of MODES[m].cars) for (const w of WEATHER_IDS) s.best[bestKey(m, p, c, w)] = { lap: 101.83311040179878, time: Object.fromEntries(MODES[m].laps.map((l) => [l, 239.57499999994644])), score: Object.fromEntries(MODES[m].laps.map((l) => [l, 123456])) };
    const text = JSON.stringify(s); expect(text.length).toBeLessThan(MAX_SAVE_CHARS / 2); expect(parseSave(text)).toEqual(s);
  });
});

describe('ghosts of the new cars', () => {
  const PLACES: readonly MapId[] = ['dragon', 'docks', 'ring', 'mesa', 'arena'];
  it.each(CAR_IDS.slice(6).map((c, i) => [c, PLACES[i % PLACES.length]!, i % 3 === 2 ? 'rain' : 'clear'] as const))('an honest lap in %s on %s passes the server check', (car, place, weather) => {
    const r = drive(place, car, { laps: 1, weather }), l = r.laps[0]!, bytes = encodeGhost(r.meta, l.micros, l.trace)!, g = decodeGhost(bytes)!;
    expect(bytes[4]).toBe(CAR_IDS.indexOf(car)); expect(g.meta.car).toBe(car); expect(checkGhost(g, courses)).toBeNull();
  });
});
