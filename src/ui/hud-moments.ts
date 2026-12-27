import './hud-moments.css';
import { MODES } from '../core/modes.ts';
import type { RaceState, SimEvent } from '../core/types.ts';
import { RESET_HINT } from './copy.ts';
import { Flag, h, reducedMotion, Slot, svg } from './dom.ts';
import { FireSign } from './fire-sign.ts';
import { formatDelta, formatPoints, formatTime, GROUP, ordinal } from './format.ts';
import type { MapTrack } from './gauges.ts';
import { Digits, type HudEnv, type HudPart } from './hud-kit.ts';
import { SECTORS, type Pace, type Split } from './race-pace.ts';

/** Moments in the upper middle: the lap card, finish, call-outs, wrong way, stuck and the dragon's fire. */

const IN_MS = 180, OUT_MS = 150;
const LAP_MS = IN_MS + 2200 + OUT_MS, FINISH_MS = 4000, CALL_MS = 1400;
const STUCK_SPEED = 2, STUCK_SECONDS = 3, WRONG_SECONDS = 2.5, SLOW_REFRESH = 0.1, JUMP_CALL_METRES = 8;
const EASE = 'cubic-bezier(.2,.8,.2,1)';

const span = (cls: string, text = ''): HTMLSpanElement => h('span', { class: cls, text });
/** Sector times read 28.412, a minute or more 1:02.345. */
const secs = (t: number): string => (!Number.isFinite(t) ? '' : t < 60 ? t.toFixed(3) : formatTime(t));

/** Digits shows every cell at full width; a thousands gap should be as narrow as a point. */
export function narrowGroups(d: Digits): void {
  const kids = d.el.children;
  for (let i = 0; i < kids.length; i++) if (kids[i]!.textContent === GROUP) kids[i]!.classList.add('is-mark');
}

/** In, hold, out: transform and opacity only. With reduced motion it is there at once and gone at once. */
function play(el: HTMLElement, ms: number): void {
  for (const a of el.getAnimations()) a.cancel();
  el.style.opacity = '';
  const total = Math.max(ms, IN_MS + OUT_MS + 100), i = IN_MS / total, o = 1 - OUT_MS / total;
  el.animate(reducedMotion()
    ? [{ opacity: 1 }, { opacity: 1, offset: 0.999 }, { opacity: 0 }]
    : [
      { opacity: 0, transform: 'translate3d(0, .45em, 0)', easing: EASE },
      { opacity: 1, transform: 'translate3d(0, 0, 0)', offset: i },
      { opacity: 1, transform: 'translate3d(0, 0, 0)', offset: o, easing: 'ease-in' },
      { opacity: 0, transform: 'translate3d(0, -.3em, 0)' },
    ], { duration: total, fill: 'forwards' });
}

function stop(el: HTMLElement): void { for (const a of el.getAnimations()) a.cancel(); el.style.opacity = '0'; }

/**
 * The card in the upper middle, announced politely to screen readers. `show` is the plain form the drag strip uses;
 * `showLap` adds the big time, its difference in pace colour and three sector chips.
 */
export class Banner {
  readonly el: HTMLDivElement;
  private readonly title = span('rh-card__title');
  private readonly sub = span('rh-card__sub');
  private readonly unit = span('rh-card__unit');
  private readonly time = new Digits('rh-card__time');
  private readonly delta = new Digits('rh-card__delta');
  private readonly chips: { el: HTMLSpanElement; time: Digits }[] = [];
  private readonly chipRow = h('div', 'rh-card__chips');

  constructor() {
    for (let k = 0; k < SECTORS; k++) {
      const time = new Digits('rh-card__ctime'), el = h('span', 'rh-card__chip', span('rh-card__bar'), time.el);
      this.chips.push({ el, time }); this.chipRow.append(el);
    }
    const main = h('div', 'rh-card__main', this.time.el, this.unit, this.delta.el);
    this.el = h('div', { class: 'rh-card', role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true' },
      span('rh-card__edge'), span('rh-card__edge rh-card__edge--r'), h('div', 'rh-card__body', this.title, main, this.sub, this.chipRow));
  }

  show(title: string, sub: string, kind: string, hold = 2600): void {
    this.el.dataset.kind = kind; this.el.dataset.shape = 'text'; this.el.dataset.pace = 'none';
    this.title.textContent = title; this.sub.textContent = sub;
    play(this.el, hold);
  }

  /**
   * @param main the big line, a time or points
   * @param lap pace and difference of the lap, or null for none
   * @param sectors its three sectors, or null to leave the chips out
   */
  showLap(title: string, main: string, unit: string, lap: Split | null, sectors: readonly Split[] | null, kind: string, hold = LAP_MS): void {
    const pace: Pace = lap?.pace ?? 'none';
    this.el.dataset.kind = kind; this.el.dataset.shape = 'lap'; this.el.dataset.pace = pace;
    this.title.textContent = title; this.unit.textContent = unit;
    this.time.set(main); narrowGroups(this.time);
    this.delta.set(lap && pace !== 'none' && Number.isFinite(lap.delta) ? formatDelta(lap.delta) : '');
    this.chipRow.hidden = !sectors;
    for (let k = 0; k < this.chips.length; k++) {
      const s = sectors?.[k], c = this.chips[k]!;
      c.el.dataset.pace = s?.pace ?? 'none'; c.time.set(s ? secs(s.time) : '');
    }
    play(this.el, hold);
  }

  hide(): void { stop(this.el); }
}

/** One short line under the card: jumps, smashes, banked and lost chains, resets. */
export class Callout {
  readonly el: HTMLDivElement;
  private readonly big = span('rh-call__big');
  private readonly small = span('rh-call__small');

  constructor() {
    this.el = h('div', { class: 'rh-call', 'aria-hidden': 'true' }, span('rh-call__tick'), this.big, this.small);
  }

  show(big: string, small: string, kind: string): void {
    this.big.textContent = big; this.small.textContent = small;
    this.el.dataset.kind = kind;
    // Numbers (+4 820, 34 m) are set in the number face, words in the text face.
    this.big.classList.toggle('is-num', /^[+\u2212\d]/.test(big));
    play(this.el, CALL_MS);
  }

  hide(): void { stop(this.el); }
}

const TURN = '<svg viewBox="0 0 24 24"><path d="M8 20V10.5a5.5 5.5 0 0 1 11 0V13" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="square"/>'
  + '<path d="M3.5 15.5 8 20.5l4.5-5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="square"/></svg>';

/** Every moment of a race: the lap card, finish, call-outs, wrong way, stuck and the fire warning. Only the card and the call-out work in drag mode. */
export class Moments implements HudPart {
  readonly el: HTMLDivElement;
  readonly banner = new Banner();
  readonly callout = new Callout();
  private readonly fire = new FireSign();
  private readonly wrong: HTMLDivElement; private readonly stuck: HTMLDivElement;
  private readonly fWrong: Flag; private readonly fStuck: Flag; private readonly stuckText: Slot;
  private drag = false;
  private wrongFor = 0; private stuckFor = 0; private slow = 0;

  constructor(private readonly env: HudEnv) {
    this.wrong = h('div', { class: 'rh-warn rh-warn--wrong', 'aria-hidden': 'true' },
      h('span', 'rh-warn__mark', svg(TURN, 'rh-warn__icon')), h('span', 'rh-warn__words', span('rh-warn__big', 'Wrong way'), span('rh-warn__small', 'Turn around')));
    const stuckEl = span('rh-warn__line');
    this.stuck = h('div', { class: 'rh-warn rh-warn--stuck', role: 'status' }, stuckEl);
    this.fWrong = new Flag(this.wrong, 'is-on'); this.fStuck = new Flag(this.stuck, 'is-on'); this.stuckText = new Slot(stuckEl);
    this.el = h('div', 'rh-mo',
      h('div', 'rh-mo__slot rh-mo__slot--card', this.banner.el, this.wrong),
      h('div', 'rh-mo__slot rh-mo__slot--line', this.callout.el, this.stuck, this.fire.el));
    this.refresh();
  }

  configure(state: RaceState): void {
    this.drag = state.config.mode === 'drag';
    this.wrong.hidden = this.drag; this.stuck.hidden = this.drag; this.fire.el.hidden = this.drag;
    this.refresh();
  }

  setTrack(t: MapTrack | null): void { this.fire.length = t?.length ?? 0; }

  refresh(): void { this.stuckText.set(RESET_HINT[this.env.device]); }

  reset(): void {
    this.banner.hide(); this.callout.hide();
    this.wrongFor = 0; this.stuckFor = 0; this.slow = 0;
    this.fWrong.set(false); this.fStuck.set(false);
  }

  update(state: RaceState, dt: number): void {
    if (this.drag) return;
    const p = state.player, racing = state.phase === 'racing' && !p.finished;
    this.fire.update(state, racing, dt);
    this.wrongFor = p.wrongWay && racing ? this.wrongFor + dt : 0;
    this.stuckFor = racing && Math.abs(p.speed) < STUCK_SPEED ? this.stuckFor + dt : 0;
    this.fWrong.set(p.wrongWay && racing);
    if (!racing) this.fStuck.set(false);
    this.slow += dt;
    if (this.slow < SLOW_REFRESH) return;
    this.slow = 0;
    this.fStuck.set(this.stuckFor > STUCK_SECONDS || this.wrongFor > WRONG_SECONDS);
  }

  handle(e: SimEvent, state: RaceState): void {
    if (this.drag) return;
    const me = state.player.id;
    switch (e.type) {
      case 'lap': if (e.car === me) this.lap(e.lap, e.time, e.best, state.config.laps); break;
      case 'finish': if (e.car === me) this.finish(e.place, e.time, state); break;
      case 'reset': if (e.car === me) this.callout.show('Back on the road', '', 'reset'); break;
      case 'drift':
        if (e.car !== me) break;
        if (e.lost) this.callout.show('Chain lost', 'Hit something', 'lost');
        else if (e.points > 0) this.callout.show(`+${formatPoints(e.points)}`, 'Banked', 'bank');
        break;
      case 'smash': if (e.car === me) this.callout.show('Smash', `${state.player.smashed} flattened`, 'smash'); break;
      case 'burn': if (e.car === me) this.callout.show('Scorched', 'The fire took your boost', 'lost'); break;
      case 'jump': if (e.car === me && e.metres >= JUMP_CALL_METRES) this.callout.show(`${Math.round(e.metres)} m`, `${e.seconds.toFixed(1)} s in the air`, 'jump'); break;
      default: break;
    }
  }

  dispose(): void { this.reset(); }

  /** The finish card covers the last lap. Pace and sectors come from the pace book when it saw the same lap. */
  private lap(done: number, time: number, best: boolean, laps: number): void {
    if (done >= laps) return;
    const pace = this.env.pace, same = Math.abs(pace.lap.time - time) < 0.002;
    const split: Split | null = same ? pace.lap : best ? { time, pace: 'best', delta: Number.NaN } : null;
    // A first lap is always the best so far; it only says so when there was something to beat.
    const beat = best && split !== null && split.pace !== 'none';
    const final = done === laps - 1, title = final ? 'Final lap' : beat ? 'Best lap' : `Lap ${done + 1} of ${laps}`;
    this.banner.showLap(title, formatTime(time), '', split, same ? pace.before : null, final ? 'final' : 'lap');
  }

  private finish(place: number, time: number, state: RaceState): void {
    const cfg = state.config;
    if (MODES[cfg.mode].rank === 'score') this.banner.showLap('Finished', formatPoints(state.player.score), 'points', null, null, 'finish', FINISH_MS);
    else this.banner.showLap(cfg.rivals === 0 ? 'Finished' : `Finished ${ordinal(place)}`, formatTime(time), '', null, null, 'finish', FINISH_MS);
  }
}
