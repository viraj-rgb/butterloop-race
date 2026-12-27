/** Runs whole events with computer drivers and prints what went wrong. node tools/mode-report.mts [mode] [map] */
import { CARS, CAR_IDS } from '../src/core/cars.ts';
import { TRACK_DEFS } from '../src/core/maps/index.ts';
import { MODES, MODE_IDS, type MapId } from '../src/core/modes.ts';
import { Track } from '../src/core/track.ts';
import { NEUTRAL_INPUT } from '../src/core/types.ts';
import { Bench, input } from '../src/sim/bench.ts';
import { Simulation } from '../src/sim/simulation.ts';

const [wantMode, wantMap] = process.argv.slice(2), print = (s: string): void => { process.stdout.write(`${s}\n`); };
if (!wantMode || wantMode === 'cars') for (const id of CAR_IDS) {
  const reach = (kmh: number, from = 0): number => new Bench(undefined, 0, 0, from, 7, id).run(input({ throttle: 1 }), 60, (b) => b.car.state.speed * 3.6 >= kmh);
  const fast = new Bench(undefined, 0, 0, CARS[id].topSpeed * 0.8, 7, id); fast.run(input({ throttle: 1 }), 60);
  const stop = new Bench(undefined, 0, 0, 100 / 3.6, 7, id); stop.run(input({ brake: 1 }), 20, (b) => b.car.state.speed < 0.3);
  let g = 0; for (let v = 8; v < CARS[id].topSpeed; v += 2) { const b = new Bench(undefined, 0, 0, v, 7, id); b.run((x) => input({ steer: 1, throttle: x.car.state.speed < v ? 0.8 : 0 }), 5, (x) => { if (x.time > 3) g = Math.max(g, Math.abs(x.car.state.yawRate * x.car.state.speed) / 9.81); return false; }); }
  print(`${id}: 0-100 ${reach(100).toFixed(2)} s, top ${(fast.car.state.speed * 3.6).toFixed(0)} km/h (says ${(CARS[id].topSpeed * 3.6).toFixed(0)}), 100-0 ${stop.car.state.s.toFixed(0)} m, corner ${g.toFixed(2)} g, gear ${fast.car.state.gear}`);
}
const tracks = new Map<MapId, Track>(), trackOf = (id: MapId): Track => { let t = tracks.get(id); if (!t) tracks.set(id, t = new Track(TRACK_DEFS[id])); return t; };
for (const mode of MODE_IDS) for (const map of MODES[mode].maps) for (const car of MODES[mode].cars) {
  if ((wantMode && wantMode !== mode) || (wantMap && wantMap !== map)) continue;
  const m = MODES[mode], sim = new Simulation(trackOf(map), 3), n: Record<string, number> = {};
  sim.setup({ mode, map, car, laps: 2, rivals: m.defaultRivals, difficulty: 'medium', playerColour: 0, countdown: 0.5 }); sim.setAutopilot(true); sim.start();
  let air = 0, spins = 0, i = 0, over = 0; const spun = new Set<number>(), where: string[] = [];
  for (; i < 120 * 420 && !sim.state.cars.every((c) => c.finished); i++) {
    sim.step(NEUTRAL_INPUT);
    for (const c of sim.state.cars) { if (c.airborne) air++; const slip = Math.abs(Math.atan2(c.lateralSpeed, Math.max(0.1, c.speed))), s = slip > 1.1 && Math.hypot(c.speed, c.lateralSpeed) > 4; if (s && !spun.has(c.id)) { spins++; spun.add(c.id); } else if (!s) spun.delete(c.id); over = Math.max(over, c.d - sim.track.sample(sim.track.wallR, c.s), -sim.track.sample(sim.track.wallL, c.s) - c.d); }
    for (const e of sim.drainEvents()) { const k = e.type === 'impact' ? (e.scrape ? 'scrape' : e.other === null ? 'wall' : 'contact') : e.type; n[k] = (n[k] ?? 0) + 1; if (k === 'reset' || (k === 'wall' && e.type === 'impact' && e.force > 6)) where.push(`${k}@${sim.state.cars[(e as { car: number }).car]!.s.toFixed(0)}`); }
  }
  const p = sim.state.player, laps = sim.state.cars.flatMap((c) => c.lapTimes);
  print(`${mode}/${map}/${car}: ${sim.state.cars.filter((c) => c.finished).length}/${sim.state.cars.length} done, laps ${Math.min(...laps).toFixed(1)}-${Math.max(...laps).toFixed(1)} s, walls ${n.wall ?? 0}, contacts ${n.contact ?? 0}, resets ${n.reset ?? 0}, spins ${spins}, air ${(air / 120 / sim.state.cars.length).toFixed(1)} s, jumps ${n.jump ?? 0}, smashes ${n.smash ?? 0}, score ${p.score} vs ${Math.max(0, ...sim.state.cars.slice(1).map((c) => c.score))}, over ${over.toFixed(2)}, grid ${[...new Set(sim.state.cars.map((c) => c.car))].join('+')} ${where.slice(0, 8).join(' ')}`);
}
