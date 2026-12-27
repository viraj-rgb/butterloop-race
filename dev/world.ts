import type { CarId } from '../src/core/cars.ts';
import { fitConditions } from '../src/core/conditions.ts';
import type { MapId, ModeId } from '../src/core/modes.ts';
import { TRACK_DEFS } from '../src/core/maps/index.ts';
import { Track } from '../src/core/track.ts';
import { GameRenderer, type FrameInput } from '../src/render/game-renderer.ts';
import { DEFAULT_CONFIG, Simulation } from '../src/sim/simulation.ts';
const q = new URLSearchParams(location.search), map = (q.get('map') ?? 'dragon') as MapId, track = new Track(TRACK_DEFS[map]), sim = new Simulation(track);
const r = new GameRenderer(document.getElementById('c') as HTMLCanvasElement, import.meta.env.BASE_URL + 'assets/', {});
r.renderer.debug.checkShaderErrors = true;
r.setQuality((q.get('q') as 'high') ?? 'high');
const t0 = performance.now();
// ?cars=drift limits the field to models that exist while cars are being built.
const only = q.get('cars')?.split(',') as CarId[] | undefined;
sim.setup({ ...DEFAULT_CONFIG, mode: (q.get('mode') ?? 'race') as ModeId, map, car: (q.get('car') ?? only?.[0] ?? 'sports') as CarId, countdown: 0, rivals: Number(q.get('rivals') ?? 7) });
if (only) sim.state.cars.forEach((c, i) => { (c as { car: CarId }).car = only[i % only.length]!; });
await r.load(track, sim.racingLine().d, [...new Set(sim.state.cars.map((c) => c.car))], (f, l) => { document.title = `${(f * 100).toFixed(0)} ${l}`; }, fitConditions(map, q.get('time'), q.get('weather')));
r.setCars(sim.state.cars);
const input = (view: FrameInput['view'] = { kind: 'race', mode: 'chase', lookBack: false }, dt = 1 / 60): FrameInput => ({ cars: sim.state.cars, previous: (id) => sim.previousPose(id), alpha: 1, view, dt, moving: true, drag: sim.state.drag ?? null, race: sim.state });
const run = (seconds: number, view?: FrameInput['view'], draw = true) => { // drives the autopilot
  if (sim.state.phase === 'idle') { sim.start(); sim.setAutopilot(true); }
  for (let t = 0; t < seconds; t += 1 / 60) { sim.advance(1 / 60, { steer: 0, throttle: 0, brake: 0, handbrake: false, boost: false }); const e = sim.drainEvents(); r.handleEvents(e, sim.state.cars); if (draw) r.render(input(view)); }
  const p = sim.state.player; return { s: p.s, v: p.speed, place: p.place, calls: r.renderer.info.render.calls, tris: r.renderer.info.render.triangles };
};
const near = (angleDeg: number, dist: number, h: number, aim = 0.6, fov = 40) => { const p = sim.state.player, a = p.yaw + (angleDeg * Math.PI) / 180; r.pose = (cam) => { cam.fov = fov; cam.updateProjectionMatrix(); cam.position.set(p.x + Math.sin(a) * dist, p.y + h, p.z + Math.cos(a) * dist); cam.up.set(0, 1, 0); cam.lookAt(p.x, p.y + aim, p.z); }; for (let i = 0; i < 14; i++) r.render(input()); r.pose = null; };
Object.assign(window, { r, sim, run, near, view: (s: number, d: number, h: number, y: number, p: number) => r.debugView(input(), s, d, h, y, p), look: (v: FrameInput['view'], n = 60) => { for (let i = 0; i < n; i++) r.render(input(v)); }, loadMs: performance.now() - t0, ready: true });
