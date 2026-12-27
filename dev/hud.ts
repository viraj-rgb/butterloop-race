/**
 * The race display over a still picture, fed by the real simulation with the autopilot driving. No 3D, so it loads at once.
 *   /dev/hud.html?mode=race&map=dragon&car=sports&skip=30      the whole display 30 s into a race
 *   &whole=1               through src/ui/hud.ts, with everything it adds
 *   &parts=dial,map        only these parts     &bg=ring|dragon|docks|mesa|arena|phone|#0088ff
 *   &rivals=7 &laps=3 &device=keyboard|gamepad|touch &units=mph &still=1 (freeze after skipping) &rate=2 &shift=1 (hold the revs at the red line)
 *   &fire=lap,place,... fires made-up events once on show; window.fire('lap') does it later, window.hudState is the race
 */
import '../src/ui/ui.css';
import '../src/ui/theme.css';
import '../src/ui/hud-base.css';
import { CARS, type CarId } from '../src/core/cars.ts';
import { MODES, type MapId, type ModeId } from '../src/core/modes.ts';
import { defaultSave } from '../src/core/save.ts';
import { NEUTRAL_INPUT, type SimEvent } from '../src/core/types.ts';
import { Courses } from '../src/game/courses.ts';
import type { HintDevice } from '../src/ui/copy.ts';
import { h } from '../src/ui/dom.ts';
import type { HudEnv, HudExtra, HudPart } from '../src/ui/hud-kit.ts';
import { PaceBook } from '../src/ui/race-pace.ts';

const PARTS: Record<string, [file: string, name: string, corner: string]> = {
  dial: ['hud-dial', 'Dial', 'rh-br'], map: ['hud-map', 'CourseMap', 'rh-bl'], tower: ['hud-tower', 'Tower', 'rh-tl'], clock: ['hud-clock', 'Clock', 'rh-tr'],
  delta: ['hud-delta', 'DeltaBar', 'rh-tc'], start: ['hud-start', 'StartSignal', 'rh-mid'], moments: ['hud-moments', 'Moments', 'rh-mid'], drift: ['hud-drift', 'DriftPanel', 'rh-tc'], score: ['hud-score', 'ScorePanel', 'rh-tl'],
};
const q = new URLSearchParams(location.search), mode = (q.get('mode') ?? 'race') as ModeId, info = MODES[mode], map = (q.get('map') ?? info.maps[0]) as MapId, car = (q.get('car') ?? info.cars[0]) as CarId;
const bg = q.get('bg') ?? (map === 'strip' ? 'docks' : map);
document.body.style.background = bg.startsWith('#') ? bg : `center / cover url(/dev/backdrops/${bg}.jpg)`;
const { track, sim } = new Courses(7).get(map), rivals = Number(q.get('rivals') ?? info.defaultRivals), laps = Number(q.get('laps') ?? info.defaultLaps), hold = q.get('shift') === '1';
sim.setup({ mode, map, car, laps, rivals, difficulty: 'hard', playerColour: Number(q.get('colour') ?? 0), countdown: 4 }); sim.setAutopilot(true); sim.start();

const settings = { ...defaultSave().settings, units: (q.get('units') ?? 'kmh') as 'kmh' | 'mph' }, pace = new PaceBook(), env: HudEnv = { settings, device: (q.get('device') ?? 'keyboard') as HintDevice, pace };
const extra: HudExtra = { fps: 60, best: null, ghost: null }, root = h('div', { class: 'rh' }), app = h('div', { class: 'dp-ui dp-show-hud', 'data-place': map, 'data-screen': 'race', 'data-device': env.device }, root);
document.getElementById('app')!.append(app); root.dataset.mode = mode; root.dataset.rank = info.rank; root.dataset.solo = String(rivals === 0);
if (q.get('ghost')) extra.ghost = { name: 'Aiko', time: 83.2, gap: Number(q.get('ghost')) };

const parts: HudPart[] = [], corners = new Map<string, HTMLElement>();
for (const name of (q.get('parts') ?? Object.keys(PARTS).join(',')).split(',')) {
  const spec = PARTS[name]; if (!spec) continue;
  try {
    const url = `/src/ui/${spec[0]}.ts`, cls = ((await import(/* @vite-ignore */ url)) as Record<string, new (env: HudEnv) => HudPart>)[spec[1]]!, part = new cls(env);
    let corner = corners.get(spec[2]); if (!corner) { corner = h('div', spec[2]); corners.set(spec[2], corner); root.append(corner); }
    corner.append(part.el); parts.push(part);
  } catch (e) { if (q.get('parts')) console.error(`part ${name}`, e); }
}
if (q.get('whole') === '1') { // the real root, as the game uses it
  const url = '/src/ui/hud.ts', { Hud } = (await import(/* @vite-ignore */ url)) as typeof import('../src/ui/hud.ts'), hud = new Hud(settings, env.device);
  parts.length = 0; app.replaceChildren(hud.el); hud.setTrack(track);
  parts.push({ el: hud.el, configure: () => undefined, update: (s, dt, x) => hud.update(s, dt, x), handle: (e, s) => hud.handleEvents([e], s), reset: () => undefined, dispose: () => hud.dispose() });
}
const state = sim.state, frame = (dt: number): void => {
  sim.advance(dt, NEUTRAL_INPUT); if (hold) state.player.rpm = CARS[state.player.car].redlineRpm * 0.985;
  pace.update(state, extra.best?.lap ?? null); root.dataset.phase = state.phase;
  for (const e of sim.drainEvents()) for (const p of parts) p.handle?.(e, state);
  for (const p of parts) p.update(state, dt, extra);
};
pace.setTrack(track.length); for (const p of parts) { p.setTrack?.(track); p.reset(); p.configure(state); }
const step = 1 / 30; for (let t = 0; t < Number(q.get('skip') ?? 25); t += step) frame(step);
const MADE: Record<string, () => SimEvent> = {
  lap: () => ({ type: 'lap', car: 0, lap: 1, time: 83.412, best: false }), best: () => ({ type: 'lap', car: 0, lap: 1, time: 81.906, best: true }), final: () => ({ type: 'lap', car: 0, lap: laps - 1, time: 82.233, best: false }),
  finish: () => ({ type: 'finish', car: 0, place: state.player.place, time: 255.902 }), gain: () => ({ type: 'place', car: 0, from: 4, to: 3 }), drop: () => ({ type: 'place', car: 0, from: 3, to: 4 }), reset: () => ({ type: 'reset', car: 0 }),
  jump: () => ({ type: 'jump', car: 0, seconds: 1.8, metres: 34 }), smash: () => ({ type: 'smash', car: 0, id: 3, x: 0, y: 0, z: 0 }), bank: () => ({ type: 'drift', car: 0, points: 4820, multiplier: 2.4, lost: false }), lost: () => ({ type: 'drift', car: 0, points: 0, multiplier: 1, lost: true }), burn: () => ({ type: 'burn', car: 0, visit: 0 }),
};
const fire = (name: string): void => { const e = MADE[name]?.(); if (e) for (const p of parts) p.handle?.(e, state); };
Object.assign(window, { hudState: state, fire, hudReady: true, hudParts: parts });
for (const name of (q.get('fire') ?? '').split(',')) fire(name);
let last = performance.now(); const still = q.get('still') === '1', rate = Number(q.get('rate') ?? 1);
const loop = (now: number): void => { const dt = Math.min(0.05, Math.max(0, now - last) / 1000) * rate; last = now; if (still) for (const p of parts) p.update(state, 0, extra); else frame(dt); requestAnimationFrame(loop); };
requestAnimationFrame(loop);
