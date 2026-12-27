/**
 * Measures the car and the AI. Run: node tools/sim-report.mts [--quick]
 */
import { Track } from '../src/core/track.ts';
import { Bench, input } from '../src/sim/bench.ts';
import { Simulation } from '../src/sim/simulation.ts';
import { NEUTRAL_INPUT, type Difficulty } from '../src/core/types.ts';
import { DriverAI, type AIWorld } from '../src/sim/driver-ai.ts';
import { speedProfile } from '../src/sim/racing-line.ts';
import type { SimCar } from '../src/sim/sim-car.ts';
import { FIXED_DT } from '../src/sim/simulation.ts';

const track = new Track();

const kmh = (v: number): number => v * 3.6;
const fmt = (v: number, d = 2): string => v.toFixed(d);

function launch(): { t100: number; t200: number; quarter: number } {
  const b = new Bench();
  const full = input({ throttle: 1 });
  let t100 = NaN, t200 = NaN, quarter = NaN;
  b.run(full, 30, (x) => {
    const v = x.car.state.speed;
    if (Number.isNaN(t100) && kmh(v) >= 100) t100 = x.time;
    if (Number.isNaN(t200) && kmh(v) >= 200) t200 = x.time;
    if (Number.isNaN(quarter) && x.car.state.s >= 402) quarter = x.time;
    return !Number.isNaN(t200) && !Number.isNaN(quarter);
  });
  return { t100, t200, quarter };
}

function topSpeed(boost: boolean): number {
  const b = new Bench(undefined, 0, 0, 70);
  let best = 0;
  b.run((x) => { if (boost) x.car.state.boost = 1; return input({ throttle: 1, boost }); }, 90, (x) => { best = Math.max(best, x.car.state.speed); return false; });
  return best;
}

function braking(from: number): { dist: number; g: number } {
  const b = new Bench(undefined, 0, 0, from);
  const s0 = b.car.state.s, v0 = b.car.state.speed, t0 = b.time;
  b.run(input({ brake: 1 }), 20, (x) => x.car.state.speed < 0.3);
  return { dist: b.car.state.s - s0, g: v0 / (b.time - t0) / 9.81 };
}

/** Steady circle at a fixed radius: raise speed until the car can't hold it. */
function skidpad(radius: number): number {
  let best = 0;
  for (let v = 10; v < 80; v += 1) {
    const b = new Bench(undefined, 0, 0, v);
    let ok = true, latAcc = 0;
    b.run((x) => {
      const st = x.car.state;
      // hold speed and yaw rate for the radius with a simple controller
      const wantYaw = -st.speed / radius; // turning right
      const err = st.yawRate - wantYaw;
      const steer = Math.max(-1, Math.min(1, (x.car.phys.steer ?? 0) + err * 0.08));
      return input({ steer, throttle: st.speed < v ? 0.6 : 0.15 });
    }, 8, (x) => {
      if (x.time > 4) latAcc = Math.max(latAcc, Math.abs(x.car.state.yawRate * x.car.state.speed));
      if (x.time > 4 && Math.abs(x.car.state.yawRate * radius / Math.max(1, x.car.state.speed)) < 0.85) { ok = false; return true; }
      return false;
    });
    if (!ok) break;
    best = latAcc / 9.81;
  }
  return best;
}

function race(difficulty: Difficulty, seed: number, laps = 3) {
  const sim = new Simulation(track, seed);
  sim.setup({ laps, rivals: 7, difficulty, playerColour: 0, countdown: 0.5 });
  sim.setAutopilot(true);
  sim.start();
  let contacts = 0, resets = 0, wall = 0;
  for (let i = 0; i < 120 * 60 * 8; i++) {
    sim.step(NEUTRAL_INPUT);
    for (const e of sim.drainEvents()) {
      if (e.type === 'impact' && !e.scrape) { if (e.other === null) wall++; else contacts++; }
      if (e.type === 'reset') resets++;
    }
    if (sim.state.cars.every((c) => c.finished)) break;
  }
  const rivals = sim.state.cars.filter((c) => !c.isPlayer);
  const flying = rivals.flatMap((c) => c.lapTimes.slice(1));
  return {
    best: Math.min(...flying), worst: Math.max(...flying), avg: flying.reduce((a, b) => a + b, 0) / flying.length,
    contacts, resets, wall, finished: sim.state.cars.filter((c) => c.finished).length, clock: sim.state.clock,
  };
}

/**
 * One solo lap by an AI driver with the given skill. With `keys`, its inputs are
 * reduced to what a keyboard gives (on/off keys, pressed at up to 20 Hz) to
 * estimate what a human on a keyboard can reach.
 */
function soloLap(grip: number, speed: number, keys: boolean): number {
  const sim = new Simulation(track, 9);
  sim.setup({ laps: 2, rivals: 0, difficulty: 'medium', playerColour: 0, countdown: 0 });
  const internals = sim as unknown as { cars: SimCar[]; world: AIWorld };
  const skill = { grip, braking: 0.95, speed, lineBias: 0, mistakes: 0, aggression: 0 };
  const ai = new DriverAI(skill, speedProfile(track, sim.racingLine().d, { grip, braking: 0.95, topSpeed: 82 }), () => 0.5);
  sim.start();
  const out = { ...NEUTRAL_INPUT }, held = { ...NEUTRAL_INPUT };
  let accS = 0, accT = 0, accB = 0;
  for (let i = 0; i < 120 * 200 && sim.state.player.lapTimes.length < 2; i++) {
    ai.control(internals.cars[0]!, internals.world, FIXED_DT, out);
    if (!keys) Object.assign(held, out);
    else if (i % 6 === 0) {
      accS += out.steer; held.steer = Math.max(-1, Math.min(1, Math.round(accS))); accS -= held.steer;
      accT += out.throttle; held.throttle = accT >= 0.5 ? 1 : 0; accT -= held.throttle;
      accB += out.brake; held.brake = accB >= 0.5 ? 1 : 0; accB -= held.brake;
      held.boost = out.boost;
    }
    sim.step(held);
  }
  return sim.state.player.lapTimes[1] ?? NaN;
}

const argv = (globalThis as { process?: { argv: string[] } }).process?.argv ?? [];
const quick = argv.includes('--quick');
const l = launch();
console.log(`0-100 km/h ${fmt(l.t100)} s, 0-200 ${fmt(l.t200)} s, quarter mile ${fmt(l.quarter)} s`);
console.log(`top speed ${fmt(kmh(topSpeed(false)), 1)} km/h, with boost ${fmt(kmh(topSpeed(true)), 1)} km/h`);
const b100 = braking(100 / 3.6), b200 = braking(200 / 3.6);
console.log(`braking 100-0 ${fmt(b100.dist, 1)} m (${fmt(b100.g)} g avg), 200-0 ${fmt(b200.dist, 1)} m (${fmt(b200.g)} g avg)`);
console.log(`skidpad r=40 ${fmt(skidpad(40))} g, r=150 ${fmt(skidpad(150))} g`);
console.log(`AI at the car's limit: lap ${fmt(soloLap(1, 1, false))} s; same driver on keys: ${fmt(soloLap(1, 1, true))} s; keys at 92% grip: ${fmt(soloLap(0.92, 0.985, true))} s`);
if (!quick) {
  for (const d of ['easy', 'medium', 'hard'] as const) {
    for (const seed of [1, 2, 3]) {
      const r = race(d, seed);
      console.log(`${d} seed ${seed}: rival flying laps ${fmt(r.best)}-${fmt(r.worst)} s (avg ${fmt(r.avg)}), finished ${r.finished}/8 in ${fmt(r.clock, 1)} s, car contacts ${r.contacts}, wall hits ${r.wall}, resets ${r.resets}`);
    }
  }
}
