/**
 * Interface harness: every screen over a photographic stand-in with fake race state,
 * so the UI can be reviewed without the 3D game. Builds its own oval course and race
 * state, so it does not depend on the simulation or the real tracks.
 *
 * Query parameters:
 *   screen=loading|title|menu|play|garage|records|race|settings|controls|pause|results|credits|unsupported|placeload
 *   mode=race|drift|driftrace|monster|rally|grandprix|trial   map=…   car=…
 *   step=mode|place|car|race   device=keyboard|gamepad|touch   bg=bright|dark
 *   f=0.64 loading fraction   phase=countdown|racing|idle   cd=1.6
 *   banner=lap|best|final|finish|place|reset|jump|smash|bank|lost   wrong=1 stuck=1 chain=1
 *   records=1 fill fake records   still=1 freeze   noprompt=1 dismiss the portrait notice
 */
import { CARS, type CarId } from '../src/core/cars.ts';
import { MAP_IDS, MODE_IDS, MODES } from '../src/core/modes.ts';
import type { CarState, RaceState, ResultRow, SimEvent, WheelState } from '../src/core/types.ts';
import { defaultSave } from '../src/core/save.ts';
import { InputManager } from '../src/input/input.ts';
import { fitConfig } from '../src/ui/flow.ts';
import { GameUi, type ScreenName } from '../src/ui/ui.ts';

const q = new URLSearchParams(location.search);
const pick = <T extends string>(v: string | null, all: readonly T[], d: T): T => (all.includes(v as T) ? (v as T) : d);

// A stadium-shaped course: two straights and two half circles, sampled every 2 m.
function ovalTrack(): { px: Float32Array; pz: Float32Array; count: number; length: number; point(s: number): { x: number; z: number; yaw: number } } {
  const R = 120, S = 420, length = 2 * S + 2 * Math.PI * R, step = 2, count = Math.floor(length / step);
  const at = (s0: number): { x: number; z: number; yaw: number } => {
    let s = ((s0 % length) + length) % length;
    if (s < S) return { x: -S / 2 + s, z: R, yaw: -Math.PI / 2 };
    s -= S;
    if (s < Math.PI * R) { const a = s / R; return { x: S / 2 + Math.sin(a) * R, z: Math.cos(a) * R, yaw: -Math.PI / 2 - a }; }
    s -= Math.PI * R;
    if (s < S) return { x: S / 2 - s, z: -R, yaw: Math.PI / 2 };
    s -= S;
    const a = s / R;
    return { x: -S / 2 - Math.sin(a) * R, z: -Math.cos(a) * R, yaw: Math.PI / 2 - a };
  };
  const px = new Float32Array(count), pz = new Float32Array(count);
  for (let i = 0; i < count; i++) { const p = at(i * step); px[i] = p.x; pz[i] = p.z; }
  return { px, pz, count, length, point: at };
}

const track = ovalTrack();
let save = defaultSave();
const mode = pick(q.get('mode'), MODE_IDS, 'race');
const cfg = fitConfig({ mode, map: pick(q.get('map'), MAP_IDS, MODES[mode].maps[0]!), car: q.get('car') as CarId | undefined });
save = { ...save, config: cfg, races: 14, wins: 5 };
if (q.get('records') === '1') {
  save = { ...save, best: {
    'race|dragon|sports': { lap: 83.412, time: { '2': 171.904, '3': 255.01 }, score: {} },
    'race|docks|drift': { lap: 79.08, time: { '2': 162.5 }, score: {} },
    'race|ring|formula': { lap: 64.877, time: {}, score: {} },
    'drift|docks|drift': { lap: 92.1, time: { '2': 190.2 }, score: { '2': 31840 } },
    'trial|mesa|rally': { lap: 101.6, time: { '3': 309.9 }, score: {} },
  } };
}
const NAMES = ['You', 'Aiko Mori', 'Ren Sato', 'Hana Kim', 'Leo Brandt', 'Mila Novak', 'Tomas Reyes', 'Iris Vale'];
const wheel = (): WheelState => ({ travel: 0, spin: 0, spinSpeed: 0, slide: 0, surface: 'road', x: 0, y: 0, z: 0 });
const rivals = cfg.rivals, count = 1 + rivals;
const cars: CarState[] = [];
const OFFSETS = [0, 62, 28, -22, -51, -86, -130, -170];
for (let i = 0; i < count; i++) {
  const car: CarId = i === 0 ? cfg.car : MODES[mode].cars[i % MODES[mode].cars.length]!;
  const s = 900 + OFFSETS[i]!;
  cars.push({
    id: i, name: NAMES[i]!, isPlayer: i === 0, car, colour: i === 0 ? save.colours[car] : (i + 2) % 8,
    x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, vx: 0, vy: 0, vz: 0, yawRate: 0,
    speed: 48 + i, lateralSpeed: 0, steerAngle: 0, throttle: 1, brake: 0, handbrake: false,
    rpm: CARS[car].redlineRpm * 0.78, gear: Math.max(1, CARS[car].gears - 2), shifting: false, boost: 0.7, boosting: false, drifting: false, draft: 0,
    airborne: false, wheels: [wheel(), wheel(), wheel(), wheel()],
    s, d: 0, lap: 1, progress: track.length + s, place: 1, finished: false, finishTime: 0,
    lapTimes: [83.412], lapTime: 41.207, wrongWay: false,
    score: 14200 - i * 2300, chain: { points: 0, multiplier: 1, hold: 0, angle: 0 }, smashed: i === 0 ? 7 : 2, soot: 0,
  });
}
const place = (): void => { [...cars].sort((a, b) => b.progress - a.progress).forEach((c, i) => { c.place = i + 1; }); };
const pose = (c: CarState): void => { const p = track.point(c.s); c.x = p.x; c.z = p.z; c.yaw = p.yaw; };
place(); cars.forEach(pose);
const player = cars[0]!;
if (q.get('chain') === '1') player.chain = { points: 4820, multiplier: 2.4, hold: 0.55, angle: 38 };

const state: RaceState = {
  phase: (q.get('phase') as RaceState['phase']) ?? 'racing', clock: 124.6, countdown: Number(q.get('cd') ?? 1.6),
  config: { ...cfg, playerColour: player.colour, countdown: 4 }, cars, player,
};
if (q.get('wrong') === '1') player.wrongWay = true;
if (q.get('stuck') === '1') player.speed = 0;

const app = document.getElementById('app')!;
const ui = new GameUi(app, save, {
  onStart: (c) => { state.config = c; state.phase = 'countdown'; state.countdown = 4; },
  onResume: () => undefined,
  onRestart: () => { state.phase = 'countdown'; state.countdown = 4; },
  onQuit: () => undefined,
  onSettings: (s) => { save = { ...save, settings: s }; input.setTouchSteer(s.touchSteer); },
  onCar: (id) => { document.title = `Harness, showing ${CARS[id].name}`; },
  onColour: (car, i) => { save = { ...save, colours: { ...save.colours, [car]: i } }; if (car === player.car) player.colour = i; },
  onSound: () => undefined,
  onScreen: (s) => { input.setRacing(s === 'race'); },
  onCovered: () => undefined, onGesture: () => undefined,
  onResetBest: () => { save = { ...save, best: {} }; ui.setSave(save); },
});
ui.setTrack(track);
const input = new InputManager(app);
input.onAction((a) => ui.action(a));
input.onDevice((d) => ui.setDevice(d));
const dev = q.get('device');
ui.setDevice(dev === 'keyboard' || dev === 'gamepad' || dev === 'touch' ? dev : input.device);

const screen = q.get('screen') ?? 'title';
const best = save.best[`${cfg.mode}|${cfg.map}|${cfg.car}`] ?? { lap: 82.977, time: {}, score: {} };
const extra = { fps: 60, best };
const click = (sel: string): void => document.querySelector<HTMLElement>(sel)?.click();

// A reference lap, so the live delta has something to compare with.
function primeDelta(): void {
  const saved = { lap: player.lap, lapTimes: player.lapTimes, s: player.s };
  player.lapTimes = []; player.lap = 0;
  for (let s = 0; s < track.length; s += 10) { player.s = s; player.lapTime = s / 40; ui.updateHud(state, 1 / 60, extra); }
  player.lapTimes = [track.length / 40]; player.lap = 1;
  ui.updateHud(state, 1 / 60, extra);
  player.lapTimes = saved.lapTimes; player.lap = saved.lap; player.s = saved.s; player.lapTime = saved.s / 40 + 0.38;
}

const EVENTS: Record<string, SimEvent> = {
  lap: { type: 'lap', car: 0, lap: 1, time: 83.412, best: false },
  best: { type: 'lap', car: 0, lap: 1, time: 81.906, best: true },
  final: { type: 'lap', car: 0, lap: cfg.laps - 1, time: 82.233, best: false },
  finish: { type: 'finish', car: 0, place: 3, time: 255.902 },
  place: { type: 'place', car: 0, from: 4, to: 3 },
  reset: { type: 'reset', car: 0 },
  jump: { type: 'jump', car: 0, seconds: 1.8, metres: 34 },
  smash: { type: 'smash', car: 0, id: 3, x: 0, y: 0, z: 0 },
  bank: { type: 'drift', car: 0, points: 4820, multiplier: 2.4, lost: false },
  lost: { type: 'drift', car: 0, points: 0, multiplier: 1, lost: true },
};

if (screen === 'loading') {
  ui.setLoading(Number(q.get('f') ?? 0.64), q.get('label') ?? 'Planting the maples');
} else if (screen === 'placeload') {
  ui.setLoaded(); ui.show('menu');
  ui.showLoading(cfg.map, cfg.mode);
  ui.setLoading(Number(q.get('f') ?? 0.42), 'Building the course');
} else if (screen === 'unsupported') {
  ui.setLoaded();
  ui.showError('This browser cannot run Dragon Pass', 'Dragon Pass needs WebGL 2. Try a recent version of Chrome, Edge, Firefox or Safari, and check that hardware acceleration is on.');
} else {
  ui.setLoaded();
  if (screen !== 'title') ui.show('menu');
  if (screen === 'play') {
    click('.dp-screen--menu .dp-item');
    const step = q.get('step');
    const order = ['mode', 'place', 'car', 'race'];
    for (let i = 0; i < order.indexOf(step ?? 'mode'); i++) { if (order[i] === 'place' && MODES[mode].maps.length === 1) continue; click('.dp-screen--play .dp-btn--go'); }
  } else if (screen === 'garage' || screen === 'records' || screen === 'settings' || screen === 'controls' || screen === 'credits') {
    const label = { garage: 'Garage', records: 'Records', settings: 'Settings', controls: 'Controls', credits: 'Credits' }[screen];
    [...document.querySelectorAll<HTMLElement>('.dp-screen--menu .dp-item')].find((b) => b.querySelector('.dp-item__text')?.textContent === label)?.click();
  } else if (screen === 'race' || screen === 'pause' || screen === 'results') {
    ui.show('race');
    if (state.phase === 'racing') primeDelta();
    ui.updateHud(state, 1 / 60, extra);
    const b = q.get('banner');
    if (b && EVENTS[b]) ui.handleEvents([EVENTS[b]!], state);
    if (screen === 'pause') ui.show('pause');
    if (screen === 'results') showResults();
  }
}

function showResults(): void {
  const r = MODES[mode].rank;
  const rows: ResultRow[] = cars.map((c, i) => ({
    id: c.id, name: c.name, colour: c.colour, isPlayer: c.isPlayer, car: c.car, score: c.score,
    place: [3, 1, 2, 4, 5, 6, 7, 8][i]!, time: 251.902 + [2.716, 0, 1.204, 4.88, 6.01, 9.33, 12.4, 15.92][i]!,
    estimated: i >= 6, bestLap: 82.977 + [0, -0.38, 0.21, 0.7, 1.02, 1.9, 2.2, 2.6][i]!,
  }));
  if (r === 'score' && rows.length > 1) rows.forEach((row, i) => { row.place = i + 1; });
  player.lapTimes = [84.204, 82.977, 83.51].slice(0, cfg.laps);
  if (count === 1) { rows[0]!.place = 1; rows[0]!.score = 31840; }
  const placeNo = rows[0]!.place;
  ui.showResults(rows, { place: placeNo, newBestLap: true, newBestTime: r === 'time', newBestScore: r === 'score' }, state);
}

// Animate the field so the minimap and gauges move. ?still=1 freezes everything.
let last = performance.now(), t = 0;
function frame(now: number): void {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now; t += dt;
  if (q.get('still') !== '1' && ui.screen === 'race') {
    if (state.phase === 'countdown') {
      state.countdown -= dt;
      if (state.countdown <= 0) { state.phase = 'racing'; ui.handleEvents([{ type: 'go' }], state); }
    }
    if (state.phase === 'racing') {
      for (const c of cars) { c.speed = 44 + 8 * Math.sin(t * 0.7 + c.id); c.s += c.speed * dt; c.progress += c.speed * dt; pose(c); }
      player.lapTime += dt; state.clock += dt;
      const spec = CARS[player.car];
      player.rpm = spec.idleRpm + (spec.redlineRpm - spec.idleRpm) * (0.55 + 0.45 * Math.sin(t * 1.3));
      player.boost = (Math.sin(t * 0.4) + 1) / 2;
      if (MODES[mode].rank === 'score') player.chain = { points: Math.max(0, Math.round(3000 + 3000 * Math.sin(t * 0.5))), multiplier: 1 + (t % 4), hold: (Math.cos(t) + 1) / 2, angle: 30 + 20 * Math.sin(t) };
      place();
    }
  }
  if (ui.screen === 'race' || ui.screen === 'pause') ui.updateHud(state, dt, extra);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

if (q.get('noprompt') === '1') document.querySelector<HTMLButtonElement>('.dp-portrait button')?.click();
(window as unknown as { __ui: unknown }).__ui = { ui, state, input, ScreenName: null as ScreenName | null };
