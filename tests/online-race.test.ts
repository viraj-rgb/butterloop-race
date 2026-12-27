import { describe, expect, it } from 'vitest';
import { wrapAngle } from '../src/core/math.ts';
import { Track } from '../src/core/track.ts';
import { TRACK_DEFS } from '../src/core/maps/index.ts';
import type { MapId, ModeId } from '../src/core/modes.ts';
import { NEUTRAL_INPUT, type RaceConfig } from '../src/core/types.ts';
import { CAR_BYTES, type CarShot, packCar, unpackCar } from '../src/net/car-wire.ts';
import { fitSettings, tidyCode } from '../src/net/room-wire.ts';
import { FIXED_DT, Simulation } from '../src/sim/simulation.ts';

const EMPTY: RaceConfig = { mode: 'race', map: 'dragon', car: 'sports', laps: 1, rivals: 0, difficulty: 'medium', playerColour: 0, countdown: 1 };

/** Two devices in one race, with a delay between them and some reports lost. */
function duel(map: MapId, mode: ModeId, cars: [RaceConfig['car'], RaceConfig['car']], { delay = 0.09, lost = 0.05, laps = 1, silence = null as [number, number] | null } = {}) {
  const sims = [0, 1].map((i) => {
    const sim = new Simulation(new Track(TRACK_DEFS[map]), 3 + i), other = 1 - i;
    sim.setup({ ...EMPTY, mode, map, laps, car: cars[i]! }, { slot: i, seed: 77, others: [{ id: other + 1, name: `P${other}`, car: cars[other]!, colour: 0, slot: other }] });
    sim.setAutopilot(true); sim.start(); return sim;
  });
  const post: { at: number; to: number; data: ArrayBuffer }[] = [], fires: { at: number; to: number }[] = [], told = [false, false]; let t = 0, n = 0, worst = 0, sum = 0, count = 0;
  while (t < 400 && !sims.every((s) => s.state.player.finished)) {
    t += FIXED_DT; n++;
    sims.forEach((s, i) => {
      s.step(NEUTRAL_INPUT); s.drainEvents(); const quiet = silence && i === 0 && t > silence[0] && t < silence[1];
      if (n % 12 === i * 5 && !quiet && (n * 7919) % 1000 > lost * 1000) { const shot = s.ownShot(); shot.from = i + 1; post.push({ at: t + delay + ((n * 31) % 7) * 0.006, to: 1 - i, data: packCar(shot) }); }
      if (s.state.player.finished && !told[i]) { told[i] = true; fires.push({ at: t + delay, to: 1 - i }); }
    });
    for (let k = post.length - 1; k >= 0; k--) if (post[k]!.at <= t) { sims[post[k]!.to]!.takeShot(unpackCar(post[k]!.data)!); post.splice(k, 1); }
    for (let k = fires.length - 1; k >= 0; k--) if (fires[k]!.at <= t) { const { to } = fires[k]!, p = sims[1 - to]!.state.player; sims[to]!.finishRemote(2 - to, { time: p.finishTime, best: null, score: 0 }); fires.splice(k, 1); }
    if (t > 4 && !silence) sims.forEach((s, i) => { const seen = s.state.cars[1]!, real = sims[1 - i]!.state.player; if (seen.finished || real.finished) return; const e = Math.hypot(seen.x - real.x, seen.z - real.z); worst = Math.max(worst, e); sum += e; count++; });
  }
  sims.forEach((s, i) => { if (!s.state.cars[1]!.finished) { const p = sims[1 - i]!.state.player; s.finishRemote(2 - i, { time: p.finishTime, best: null, score: 0 }); } s.step(NEUTRAL_INPUT); });
  return { sims, worst, mean: sum / Math.max(1, count), t };
}

describe('a report', () => {
  const shot: CarShot = { from: 3, clock: 61.25, x: -812.5, y: 14.2, z: 300.1, vx: 55.3, vy: -2.1, vz: -30.2, yaw: 7.1, yawRate: -0.8, steer: -0.5, throttle: 1, brake: 0, handbrake: true, boosting: true, finished: false, boost: 0.4, lap: 2, raw: 7012.3, score: 12345 };
  it('survives the trip', () => {
    const b = packCar(shot), back = unpackCar(b)!; expect(b.byteLength).toBe(CAR_BYTES);
    for (const k of ['clock', 'x', 'y', 'z', 'vx', 'vy', 'vz', 'yawRate', 'steer', 'throttle', 'brake', 'boost', 'raw'] as const) expect(back[k]).toBeCloseTo(shot[k], 1);
    expect(wrapAngle(back.yaw - shot.yaw)).toBeCloseTo(0, 3); expect(back).toMatchObject({ from: 3, handbrake: true, boosting: true, finished: false, lap: 2, score: 12345 });
  });
  it('is refused when broken', () => { expect(unpackCar(new ArrayBuffer(5))).toBeNull(); expect(unpackCar(packCar({ ...shot, x: Number.NaN }))).toBeNull(); expect(unpackCar(packCar({ ...shot, z: 1e30 }))).toBeNull(); });
});

describe('settings and codes', () => {
  it('are repaired', () => { expect(fitSettings(null).mode).toBe('race'); expect(fitSettings({ mode: 'trial' }).mode).toBe('race'); expect(tidyCode(' ab-c de9f')).toBe('ABCDE'); });
});

describe('an online race', () => {
  it.each([['dragon', 'race', ['sports', 'drift']], ['mesa', 'rally', ['rally', 'monster']], ['ring', 'grandprix', ['formula', 'formula']], ['arena', 'monster', ['monster', 'monster']]] as const)('on %s looks the same from both sides', (map, mode, cars) => {
    const { sims, worst, mean } = duel(map, mode, [...cars]), [a, b] = sims as [Simulation, Simulation];
    expect(mean).toBeLessThan(1.2); expect(worst).toBeLessThan(12);
    expect(a.state.player.finished && b.state.player.finished).toBe(true);
    const order = (s: Simulation, me: number) => s.results().map((r) => (r.isPlayer ? me : 1 - me)); expect(order(a, 0)).toEqual(order(b, 1));
    expect(a.state.player.place + b.state.player.place).toBe(3);
  }, 60_000);
  it('survives five silent seconds', () => { const { sims } = duel('dragon', 'race', ['sports', 'sports'], { silence: [20, 25] }); for (const s of sims) for (const c of s.state.cars) expect(Number.isFinite(c.x + c.z + c.speed)).toBe(true); }, 60_000);
  it('takes a driver who leaves off the road and out of the running', () => {
    const sim = new Simulation(new Track(TRACK_DEFS.dragon), 1); sim.setup(EMPTY, { slot: 1, seed: 1, others: [{ id: 9, name: 'Ana', car: 'sports', colour: 0, slot: 0 }] }); sim.start();
    for (let i = 0; i < 300; i++) sim.step(NEUTRAL_INPUT); sim.removeRemote(9); for (let i = 0; i < 300; i++) sim.step({ ...NEUTRAL_INPUT, throttle: 1 });
    expect(sim.state.cars[1]!.y).toBeLessThan(-300); expect(sim.state.player.place).toBe(1); expect(sim.results()[1]).toMatchObject({ name: 'Ana', retired: true });
  });
  it('lets the clock run on after the page slept, also across the green light', () => {
    const sim = new Simulation(new Track(TRACK_DEFS.dragon), 1); sim.setup({ ...EMPTY, countdown: 4 }, { slot: 0, seed: 1, others: [] }); sim.start(); sim.skip(3); expect(sim.raceTime).toBeCloseTo(-1, 5); sim.skip(6); expect(sim.raceTime).toBeCloseTo(5, 5); expect(sim.state.phase).toBe('racing');
  });
  it('goes back to normal rivals afterwards', () => { const sim = new Simulation(new Track(TRACK_DEFS.dragon), 1); sim.setup(EMPTY, { slot: 0, seed: 1, others: [] }); sim.setup({ ...EMPTY, rivals: 3 }); expect(sim.state.cars).toHaveLength(4); sim.start(); for (let i = 0; i < 1200; i++) sim.step(NEUTRAL_INPUT); expect(sim.state.cars[1]!.speed).toBeGreaterThan(5); });
});
