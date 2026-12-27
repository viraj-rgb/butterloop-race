import './hud-base.css';
import './hud-extra.css';
import { MODES, type ModeId } from '../core/modes.ts';
import type { Best, RaceState, Settings, SimEvent } from '../core/types.ts';
import type { GhostInfo } from '../game/ghost-run.ts';
import { type HintDevice, RACE_HINTS } from './copy.ts';
import { Flag, h, reducedMotion, Slot } from './dom.ts';
import { DRAG_HINTS } from './drag-copy.ts';
import { DragHud } from './drag-hud.ts';
import type { MapTrack } from './gauges.ts';
import { Clock } from './hud-clock.ts';
import { DeltaBar } from './hud-delta.ts';
import { Dial } from './hud-dial.ts';
import { DriftPanel } from './hud-drift.ts';
import type { HudEnv, HudExtra, HudPart } from './hud-kit.ts';
import { CourseMap } from './hud-map.ts';
import { Banner, Callout, Moments } from './hud-moments.ts';
import { ScorePanel } from './hud-score.ts';
import { StartSignal } from './hud-start.ts';
import { Tower } from './hud-tower.ts';
import { PaceBook } from './race-pace.ts';

const HINT_SECONDS = 7;
/** Where each corner comes in from at the start of a race. */
const ENTER: readonly (readonly [corner: number, from: string])[] = [[0, '-2.5em 0'], [1, '0 -2em'], [2, '2.5em 0'], [3, '-2.5em 0'], [4, '2.5em 0']];

/**
 * The race display: puts the parts in their corners, keeps the pace book, and hands every frame and event on.
 * What a part shows and when is its own business; see DESIGN-HUD.md.
 */
export class Hud {
  readonly el: HTMLDivElement;
  private readonly env: HudEnv; private readonly pace = new PaceBook();
  private readonly parts: readonly HudPart[]; private readonly corners: readonly HTMLElement[]; private readonly drag: DragHud;
  private readonly hints = h('div', { class: 'rh-hints', 'aria-hidden': 'true' }); private readonly fHints: Flag; private hintsFor = '';
  private readonly fps: Slot; private readonly fFps: Flag;
  /** What the parts were set up for: nothing after a reset. */
  private mode: ModeId | null = null; private car = ''; private phase = ''; private clock = 0; private record: number | null = null;

  constructor(settings: Settings, device: HintDevice) {
    this.env = { settings, device, pace: this.pace };
    const tower = new Tower(this.env), score = new ScorePanel(this.env), delta = new DeltaBar(this.env), drift = new DriftPanel(this.env), clock = new Clock(this.env);
    const map = new CourseMap(this.env), dial = new Dial(this.env), start = new StartSignal(this.env), moments = new Moments(this.env);
    this.parts = [tower, score, delta, drift, clock, map, dial, start, moments];
    this.drag = new DragHud(this.env, new Banner(), new Callout());
    const corner = (cls: string, ...parts: HudPart[]): HTMLElement => h('div', cls, ...parts.map((p) => p.el));
    this.corners = [corner('rh-tl', tower, score), corner('rh-tc', delta, drift), corner('rh-tr', clock), corner('rh-bl', map), corner('rh-br', dial)];
    const fps = h('span', 'rh-fps'); this.fps = new Slot(fps); this.fFps = new Flag(fps, 'is-on'); this.fHints = new Flag(this.hints, 'is-on');
    this.el = h('div', { class: 'rh', role: 'region', 'aria-label': 'Race information' }, ...this.corners, corner('rh-mid', start, moments), this.drag.el, this.hints, fps);
  }

  setTrack(t: MapTrack | null): void { this.pace.setTrack(t?.length ?? 0); for (const p of this.parts) p.setTrack?.(t); }
  setSettings(s: Settings): void { this.env.settings = s; this.refresh(); }
  setDevice(d: HintDevice): void { this.env.device = d; this.refresh(); }

  /** New race or restart: forget per-race state. The next frame or event sets the parts up again. */
  reset(): void {
    this.mode = null; this.clock = 0; this.pace.reset(); this.drag.reset();
    for (const p of this.parts) p.reset();
  }

  update(state: RaceState, dt: number, extra: { fps: number; best: Best | null; ghost?: GhostInfo | null }): void {
    this.prepare(state); this.clock += dt; this.record = extra.best?.lap ?? null;
    if (state.phase !== this.phase) { this.phase = state.phase; this.el.dataset.phase = state.phase; }
    if (state.drag) this.drag.update(state, dt);
    else { this.pace.update(state, this.record); for (const p of this.parts) p.update(state, dt, extra as HudExtra); }
    const early = state.drag ? state.drag.run === 1 && (state.drag.stage === 'burnout' || state.drag.stage === 'roll') : this.clock < HINT_SECONDS;
    this.fHints.set(early && this.env.device !== 'touch');
    this.fFps.set(this.env.settings.showFps); if (this.env.settings.showFps) this.fps.set(`${Math.round(extra.fps)} fps`);
  }

  handleEvents(events: readonly SimEvent[], state: RaceState): void {
    this.prepare(state);
    if (state.drag) { this.drag.handleEvents(events, state); return; }
    // Events come before the frame, and the lap card needs the lap that has just ended.
    if (events.some((e) => e.type === 'lap' || e.type === 'finish')) this.pace.update(state, this.record);
    for (const e of events) for (const p of this.parts) p.handle?.(e, state);
  }

  dispose(): void { for (const p of this.parts) p.dispose(); this.drag.dispose(); }

  // Internals ------------------------------------------------------------------

  private refresh(): void { for (const p of this.parts) p.refresh?.(); this.drag.refresh(); this.renderHints(); }

  /** Once per race: which blocks show, and the faces drawn for this car. */
  private prepare(state: RaceState): void {
    const { mode, rivals } = state.config; if (mode === this.mode && state.player.car === this.car) return;
    this.mode = mode; this.car = state.player.car; this.record = null;
    const data = this.el.dataset; data.mode = mode; data.rank = MODES[mode].rank; data.solo = String(rivals === 0 || state.cars.length <= 1);
    this.drag.el.hidden = mode !== 'drag'; for (const p of this.parts) p.configure(state);
    this.renderHints(); this.enter();
  }

  /** The display comes in from the edges of the screen, once per race. */
  private enter(): void {
    if (reducedMotion()) return;
    for (const [i, from] of ENTER) this.corners[i]!.animate([{ opacity: 0, translate: from }, { opacity: 1, translate: '0 0' }], { duration: 420, delay: 60 * i, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' });
  }

  private renderHints(): void {
    const key = `${this.mode === 'drag'}${this.env.device}`; if (key === this.hintsFor) return; this.hintsFor = key;
    this.hints.replaceChildren(...(this.mode === 'drag' ? DRAG_HINTS : RACE_HINTS)[this.env.device].map(([k, label]) => h('span', 'rh-hint', h('kbd', { text: k }), label)));
  }
}
