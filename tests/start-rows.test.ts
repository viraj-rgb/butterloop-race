import { describe, expect, it } from 'vitest';
import { CARS, type CarId } from '../src/core/cars.ts';
import { TRACK_DEFS } from '../src/core/maps/index.ts';
import { MODES } from '../src/core/modes.ts';
import { Track } from '../src/core/track.ts';
import { NEUTRAL_INPUT } from '../src/core/types.ts';
import { ROOM_MODES, ROOM_PLAYERS, roomCars } from '../src/net/room-wire.ts';
import { DEFAULT_CONFIG, Simulation } from '../src/sim/simulation.ts';

const tracks = new Map(Object.values(TRACK_DEFS).map((d) => [d.id, new Track(d)]));

/** The grid as the player in `slot` sees it, by slot. */
function grid(track: Track, mode: (typeof ROOM_MODES)[number], cars: readonly CarId[], slot = 0): { s: number; d: number; car: CarId; x: number; z: number }[] {
  const sim = new Simulation(track, 40 + slot), others = cars.map((car, i) => ({ id: i + 1, name: `P${i}`, car, colour: 0, slot: i })).filter((o) => o.slot !== slot);
  sim.setup({ ...DEFAULT_CONFIG, mode, map: track.def.id, car: cars[slot]! }, { slot, seed: 7, others });
  const seen = sim.state.cars.map((c, i) => ({ slot: i === 0 ? slot : others[i - 1]!.slot, s: c.s, d: c.d, car: c.car, x: c.x, z: c.z }));
  return seen.sort((a, b) => a.slot - b.slot).map(({ s, d, car, x, z }) => ({ s, d, car, x, z }));
}
const back = (track: Track, s: number): number => track.length - s;

describe('the start of a race between people', () => {
  for (const mode of ROOM_MODES) for (const map of MODES[mode].maps) it(`is level, roomy and on the road: ${mode} on ${map}`, () => {
    const track = tracks.get(map)!, all = roomCars(mode);
    for (let n = 2; n <= ROOM_PLAYERS; n++) for (const first of all) for (const mixed of [false, true]) {
      const cars = Array.from({ length: n }, (_, i) => (mixed ? all[(all.indexOf(first) + i) % all.length]! : first)), g = grid(track, mode, cars);
      const rows = [...new Set(g.map((c) => Math.round(back(track, c.s) * 100)))].sort((a, b) => a - b); expect(rows.length).toBeLessThanOrEqual(3);
      g.forEach((a, i) => {
        const A = CARS[a.car].shape, half = track.sample(track.half, a.s);
        expect(Math.abs(a.d) + A.halfWidth).toBeLessThan(half - 0.3); expect(back(track, a.s) - A.halfLength).toBeGreaterThan(1.5); expect(track.featureHeight(a.s, a.d)).toBe(0);
        for (const b of g.slice(i + 1)) { const B = CARS[b.car].shape, aside = Math.abs(a.d - b.d) - A.halfWidth - B.halfWidth, along = Math.abs(a.s - b.s) - A.halfLength - B.halfLength; expect(aside > 0.75 || along > 2.5).toBe(true); }
      });
      for (const r of rows) { const row = g.filter((c) => Math.round(back(track, c.s) * 100) === r); expect(Math.abs(row.reduce((sum, c) => sum + c.d, 0))).toBeLessThan(0.05); }
      expect(back(track, g[0]!.s)).toBeLessThan(9.5);
    }
  });

  it('puts four normal cars in one row, five and six in two, and trucks two or three wide', () => {
    const rowsOf = (map: 'dragon' | 'arena', mode: 'race' | 'monster', car: CarId, n: number): number[] => { const track = tracks.get(map)!, by = new Map<number, number>(); for (const c of grid(track, mode, Array.from({ length: n }, () => car))) { const k = Math.round(back(track, c.s)); by.set(k, (by.get(k) ?? 0) + 1); } return [...by.values()]; };
    expect(rowsOf('dragon', 'race', 'sports', 2)).toEqual([2]); expect(rowsOf('dragon', 'race', 'sports', 4)).toEqual([4]); expect(rowsOf('dragon', 'race', 'sports', 5)).toEqual([3, 2]); expect(rowsOf('dragon', 'race', 'sports', 6)).toEqual([3, 3]);
    expect(rowsOf('arena', 'monster', 'monster', 3)).toEqual([3]); expect(rowsOf('arena', 'monster', 'monster', 4)).toEqual([2, 2]); expect(rowsOf('arena', 'monster', 'monster', 6)).toEqual([3, 3]);
  });

  it('is the same on every device, and so are the places before anyone moves', () => {
    const cars: CarId[] = ['sports', 'vintage', 'drift', 'rally', 'sports'], first = grid(tracks.get('dragon')!, 'race', cars, 0);
    for (let slot = 1; slot < cars.length; slot++) expect(grid(tracks.get('dragon')!, 'race', cars, slot)).toEqual(first);
    const place = (slot: number): number => { const sim = new Simulation(tracks.get('dragon')!, 1), others = cars.map((car, i) => ({ id: i + 1, name: '', car, colour: 0, slot: i })).filter((o) => o.slot !== slot); sim.setup({ ...DEFAULT_CONFIG, car: cars[slot]! }, { slot, seed: 7, others }); return sim.state.player.place; };
    expect(cars.map((_, i) => place(i)).sort()).toEqual([1, 2, 3, 4, 5]);
  });

  it('stays staggered against the computer', () => { const sim = new Simulation(tracks.get('dragon')!, 1); sim.setup({ ...DEFAULT_CONFIG, rivals: 5 }); expect(new Set(sim.state.cars.map((c) => Math.round(c.s))).size).toBe(6); });

  it('gets away cleanly: nobody touches anybody on the way to full speed', () => {
    const sim = new Simulation(tracks.get('dragon')!, 1); sim.setup({ ...DEFAULT_CONFIG, countdown: 0.1 }, { slot: 1, seed: 7, others: [0, 2, 3].map((slot) => ({ id: slot + 1, name: '', car: 'sports' as const, colour: 0, slot })) }); sim.start();
    for (let i = 0; i < 360; i++) sim.step({ ...NEUTRAL_INPUT, throttle: 1 }); expect(sim.drainEvents().filter((e) => e.type === 'impact')).toEqual([]);
  });
});
