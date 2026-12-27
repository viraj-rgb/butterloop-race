import { describe, expect, it } from 'vitest';
import { mod } from '../src/core/math.ts';
import { Terrain } from '../src/core/terrain.ts';
import { NEUTRAL_INPUT, type SimEvent } from '../src/core/types.ts';
import { FIRE_PLACES, firePlan, fireWarning, hasFire, laneWeight, lapShare, SLEEP_SECONDS, TRAVEL_SECONDS } from '../src/sim/dragon-fire.ts';
import { DEFAULT_CONFIG, Simulation } from '../src/sim/simulation.ts';
import { placeCar } from '../src/sim/sim-car.ts';
import { carsOf, track } from './helpers.ts';

const terrain = new Terrain(track), L = track.length;
const plans = Array.from({ length: 400 }, (_, i) => firePlan(track, { seed: i * 7919 + 1, lastLapStartClock: i % 4 === 0 ? 1.5 : 70 + (i % 13) * 20, lapTime: 66 + (i % 9) * 6 }));

describe('the fire plan', () => {
  it('is the same for the same cue and differs between seeds', () => {
    const cue = { seed: 12, lastLapStartClock: 88, lapTime: 80 };
    expect(firePlan(track, cue)).toEqual(firePlan(track, { ...cue }));
    expect(new Set(plans.map((p) => p.visits.map((v) => `${v.place}${v.side}`).join())).size).toBeGreaterThan(8);
  });
  it('stops two or three times and breathes more than once at each stop', () => {
    for (const p of plans) {
      expect(p.visits.length).toBeGreaterThanOrEqual(2); expect(p.visits.length).toBeLessThanOrEqual(3);
      for (const v of p.visits) expect(v.zones.length).toBeGreaterThanOrEqual(2);
    }
  });
  it('always leaves a lane of at least 4.5 m of asphalt', () => {
    let asphalt = Infinity, lane = Infinity, over = -Infinity, apart = true;
    for (const p of plans) for (const z of p.zones) for (let s = z.s0; s <= z.s1; s += 2) {
      const h = track.sample(track.half, s), v = p.visits[z.visit]!; asphalt = Math.min(asphalt, Math.max(z.d0 + h, h - z.d1)); lane = Math.min(lane, v.open1 - v.open0);
      over = Math.max(over, -h - v.open0, v.open1 - h); apart &&= v.side < 0 ? v.open0 >= z.d1 : v.open1 <= z.d0;
    }
    expect(asphalt).toBeGreaterThanOrEqual(4.5); expect(lane).toBeGreaterThanOrEqual(4.5); expect(over).toBeLessThanOrEqual(0.15); expect(apart).toBe(true);
  });
  it('announces every breath at least 1.5 s before it burns, with the dragon already there', () => {
    for (const p of plans) for (const z of p.zones) { expect(z.burnFrom - z.warnFrom).toBeGreaterThanOrEqual(1.5); expect(z.warnFrom).toBeGreaterThanOrEqual(p.visits[z.visit]!.arrive - 1e-6); expect(z.burnTo).toBeLessThanOrEqual(p.visits[z.visit]!.leave); }
  });
  it('gives the dragon time to fly between stops and lets it sleep first', () => {
    for (const p of plans) {
      p.visits.forEach((v, i) => { if (i) expect(v.arrive - p.visits[i - 1]!.leave).toBeGreaterThanOrEqual(TRAVEL_SECONDS - 0.01); });
      for (const z of p.zones) expect(z.warnFrom).toBeGreaterThan(SLEEP_SECONDS);
      expect(p.visits[0]!.arrive - p.cue.lastLapStartClock).toBeGreaterThan(4);
    }
  });
  it('never burns in the tunnel, on the bridge or on the grid', () => {
    for (const f of FIRE_PLACES) for (let s = f.s0; s <= f.s1; s += 1) {
      expect(terrain.inTunnel(s, 60)).toBe(false); expect(s > terrain.bridge.from - 40 && s < terrain.bridge.to + 40).toBe(false);
      expect(s).toBeGreaterThan(60); expect(s).toBeLessThan(L - 8 - 7 * 7 - 15);
    }
  });
  it('is never hidden behind a tight bend', () => {
    for (const f of FIRE_PLACES) {
      for (let s = f.s0 - 90; s < f.s1 + 10; s += 2) expect(Math.abs(track.sample(track.curvature, s))).toBeLessThan(1 / 85);
      // A line of sight from the driver's eye 85 m before to the middle of the fire stays over open ground.
      const a = track.pointAt(f.s0 - 85, 0), b = track.pointAt((f.s0 + f.s1) / 2, 0);
      for (let k = 0.05; k < 1; k += 0.05) { const x = a.x + (b.x - a.x) * k, z = a.z + (b.z - a.z) * k; expect(terrain.height(x, z)).toBeLessThan(a.y + (b.y - a.y) * k + 1.3); }
    }
  });
  it('knows that bends take longer than straights', () => { const share = lapShare(track); expect(share[0]).toBe(0); expect(share[track.count]).toBeCloseTo(1, 5); for (let i = 1; i <= track.count; i++) expect(share[i]!).toBeGreaterThan(share[i - 1]!); });
  it('only exists where position counts, and in the drift battle', () => {
    expect(hasFire('race', 'dragon')).toBe(true); expect(hasFire('driftrace', 'dragon')).toBe(true);
    expect(hasFire('drift', 'dragon')).toBe(false); expect(hasFire('trial', 'dragon')).toBe(false); expect(hasFire('race', 'docks')).toBe(false);
  });
  it('tells a driver the open side in time, and nobody who is past it', () => {
    const p = plans[1]!, v = p.visits[0]!, say = fireWarning(p, mod(v.s0 - 200, L), 40, v.arrive + 1, L);
    expect(say).toBe(v.side < 0 ? 'right' : 'left'); expect(fireWarning(p, v.s1 + 5, 40, v.arrive + 1, L)).toBeNull(); expect(fireWarning(p, mod(v.s0 - 200, L), 40, v.arrive - 1, L)).toBeNull();
    expect(laneWeight(v, v.s0, v.arrive + 3, L)).toBeCloseTo(1, 5); expect(laneWeight(v, v.s0, v.arrive - 1, L)).toBe(0);
  });
});

describe('a car in the fire', () => {
  const setup = (): Simulation => {
    const sim = new Simulation(track, 5); sim.setup({ ...DEFAULT_CONFIG, laps: 2, rivals: 0, countdown: 0 }); sim.start();
    for (let i = 0; i < 240; i++) sim.step(NEUTRAL_INPUT);
    return sim;
  };
  /** Drives a car through the first stop while it burns, on the given lateral offset. */
  const through = (side: 'fire' | 'lane'): { sim: Simulation; events: SimEvent[]; entry: number; exit: number; sootMax: number } => {
    const sim = setup(); sim.setFireCue({ lastLapStartClock: 80, seed: 3, lapTime: 80 });
    const v = sim.state.fire!.visits[0]!, z = v.zones[0]!, c = carsOf(sim)[0]!, d = side === 'fire' ? (Math.max(v.d0, -5.5) + Math.min(v.d1, 5.5)) / 2 : (v.open0 + v.open1) / 2;
    sim.state.clock = z.burnFrom + 0.1; const p = track.pointAt(z.s0 + 1, d); void p;
    const sc = c as unknown as { phys: { vx: number; vz: number } };
    // Put it on the road just before the flames, at speed.
    (sim as unknown as { data: { line: Float32Array } }).data.line.fill(d); placeAt(sim, z.s0 + 1, d, 40);
    c.state.boost = 1; const entry = Math.hypot(sc.phys.vx, sc.phys.vz), events: SimEvent[] = []; let sootMax = 0;
    for (let i = 0; i < 120 && c.state.s < z.s1; i++) { sim.step({ ...NEUTRAL_INPUT, throttle: 1 }); events.push(...sim.drainEvents()); sootMax = Math.max(sootMax, c.state.soot); }
    return { sim, events, entry, exit: Math.hypot(sc.phys.vx, sc.phys.vz), sootMax };
  };
  it('is slowed hard, loses its boost and is scorched, but is neither stopped nor reset', () => {
    const r = through('fire');
    expect(r.exit).toBeLessThan(r.entry * 0.72); expect(r.exit).toBeGreaterThan(13); expect(r.sim.state.player.boost).toBeLessThan(0.1); expect(r.sootMax).toBeGreaterThan(0.8);
    expect(r.events.filter((e) => e.type === 'burn')).toHaveLength(1); expect(r.events.some((e) => e.type === 'reset')).toBe(false);
  });
  it('feels nothing in the open lane', () => {
    const r = through('lane'); expect(r.exit).toBeGreaterThan(r.entry * 0.93); expect(r.sootMax).toBe(0); expect(r.events.some((e) => e.type === 'burn')).toBe(false);
  });
  it('cleans itself again', () => { const { sim } = through('fire'); for (let i = 0; i < 120 * 20; i++) sim.step(NEUTRAL_INPUT); expect(sim.state.player.soot).toBe(0); });
});

describe('races through the fire', () => {
  for (const [mode, laps, difficulty] of [['race', 1, 'easy'], ['race', 1, 'hard'], ['driftrace', 2, 'medium']] as const) it(`${mode}, ${laps} lap, ${difficulty}: everyone finishes and nobody is put back`, () => {
    const sim = new Simulation(track, 5), events: SimEvent[] = []; sim.setup({ ...DEFAULT_CONFIG, mode, laps, difficulty, rivals: 7, countdown: 0.5 }); sim.setAutopilot(true); sim.start();
    for (let i = 0; i < 120 * 300 && !sim.state.cars.every((c) => c.finished); i++) { sim.step(NEUTRAL_INPUT); for (const e of sim.drainEvents()) events.push(e); }
    expect(sim.state.fire).not.toBeNull(); expect(sim.state.cars.every((c) => c.finished)).toBe(true); expect(events.some((e) => e.type === 'reset')).toBe(false);
  }, 60000);
});

function placeAt(sim: Simulation, s: number, d: number, speed: number): void {
  const c = carsOf(sim)[0]!; placeCar(c, track, s, d, speed);
}
