import './hud-clock.css';
import type { RaceState } from '../core/types.ts';
import { Bar, Flag, h, reducedMotion, Slot } from './dom.ts';
import { formatDelta, formatTime } from './format.ts';
import { Digits, type HudEnv, type HudExtra, type HudPart } from './hud-kit.ts';
import { type Pace, SECTORS, type Split } from './race-pace.ts';

/**
 * Top right: the running lap time, the three sectors, last and best.
 * A finished lap holds for 2.5 s in its pace colour; a finished sector lights its bar and shows its difference for as long.
 */

const HOLD = 2.5, SECTOR_BLANK = '--.---';
/** Thousandths as text, made once: ".000" to ".999". */
const FRAC: string[] = Array.from({ length: 1000 }, (_, i) => `.${String(i).padStart(3, '0')}`);
const PACE_CAP: Partial<Record<Pace, string>> = { best: 'Fastest lap', own: 'Personal best' };
const LAP_CAP: string[] = [];
const lapCap = (n: number): string => (LAP_CAP[n] ??= `Lap ${n}`);

/** Seconds as 28.412, or 1:02.345 from a minute up. */
const sectorText = (t: number): string => (t < 59.9995 ? (Math.round(t * 1000) / 1000).toFixed(3) : formatTime(t));

/** Writes a data attribute only when it changes. */
class Attr {
  private last = '';
  constructor(private readonly el: HTMLElement, private readonly key: string) {}
  set(v: string): void { if (v !== this.last) { this.last = v; this.el.dataset[this.key] = v; } }
}

/** One sector: a slanted bar and the time under it. */
class Sector {
  readonly el: HTMLDivElement;
  readonly fill: Bar; readonly state: Attr; readonly text = new Digits('rh-clock__st'); readonly sign: Attr;
  /** What the time cell shows; minus infinity means not written yet. */
  hold = 0; shown = -Infinity; showingDelta = false;
  private readonly bar: HTMLSpanElement;
  constructor() {
    const fill = h('span', 'rh-clock__sfill');
    this.bar = h('span', 'rh-clock__sbar', fill);
    this.el = h('div', 'rh-clock__sec', this.bar, this.text.el);
    this.fill = new Bar(fill, 100); this.state = new Attr(this.el, 'state'); this.sign = new Attr(this.el, 'sign');
  }
  /** The bar flashes once when its sector ends. */
  light(): void {
    if (reducedMotion()) return;
    this.bar.animate([{ opacity: 0.25 }, { opacity: 1 }, { opacity: 0.45 }, { opacity: 1 }], { duration: 420, easing: 'linear' });
  }
}

export class Clock implements HudPart {
  readonly el: HTMLDivElement;
  private readonly main = new Digits('rh-clock__big'); private readonly frac = new Digits('rh-clock__frac');
  private readonly cap: Slot; private readonly mainPace: Attr;
  private readonly secs: Sector[] = [];
  private readonly lastRow: HTMLDivElement; private readonly bestRow: HTMLDivElement;
  private readonly lastTime = new Digits('rh-clock__rt'); private readonly lastDelta = new Digits('rh-clock__rd'); private readonly bestTime = new Digits('rh-clock__rt');
  private readonly lastPace: Attr; private readonly lastSign: Attr; private readonly fTouch: Flag;

  private off = false; private lapSeen = 0; private sectorSeen = 0; private lapHold = 0;
  private secShown = -1; private msShown = -1; private lastShown = Number.NaN; private bestShown = Number.NaN; private deltaShown = Number.NaN;

  constructor(private readonly env: HudEnv) {
    const cap = h('span', 'rh-cap rh-clock__cap', 'Lap time');
    const mainTile = h('div', 'rh-clock__tile rh-clock__main', cap, h('span', 'rh-clock__time', this.main.el, this.frac.el));
    for (let i = 0; i < SECTORS; i++) this.secs.push(new Sector());
    const secTile = h('div', 'rh-clock__tile rh-clock__secs', ...this.secs.map((s) => s.el));
    this.lastRow = h('div', 'rh-clock__tile rh-clock__row', this.lastDelta.el, h('span', 'rh-cap rh-clock__rcap', 'Last'), this.lastTime.el);
    this.bestRow = h('div', 'rh-clock__tile rh-clock__row', h('span', 'rh-cap rh-clock__rcap', 'Best'), this.bestTime.el);
    this.el = h('div', { class: 'rh-clock', 'aria-hidden': 'true' }, mainTile, secTile, this.lastRow, this.bestRow);
    this.cap = new Slot(cap); this.mainPace = new Attr(mainTile, 'pace');
    this.lastPace = new Attr(this.lastRow, 'pace'); this.lastSign = new Attr(this.lastRow, 'sign'); this.fTouch = new Flag(this.el, 'is-touch');
  }

  configure(state: RaceState): void {
    this.off = state.config.mode === 'drag'; this.el.hidden = this.off;
    this.reset(); this.refresh();
  }

  refresh(): void { this.fTouch.set(this.env.device === 'touch'); }

  update(state: RaceState, dt: number, extra: HudExtra): void {
    if (this.off) return;
    const pace = this.env.pace, p = state.player;
    const lapEnded = pace.lapCount !== this.lapSeen;
    if (lapEnded) { this.lapSeen = pace.lapCount; this.lapHold = HOLD; }
    if (pace.sectorCount !== this.sectorSeen) {
      this.sectorSeen = pace.sectorCount;
      const k = lapEnded ? SECTORS - 1 : this.lastDone(pace.now), s = this.secs[k];
      if (s) { s.hold = HOLD; s.light(); }
    }
    if (this.lapHold > 0 && !p.finished) this.lapHold -= dt;
    const holding = p.finished || this.lapHold > 0;

    // Main time: the lap held in its pace colour, or the lap running.
    const t = holding && Number.isFinite(pace.lap.time) ? pace.lap.time : p.lapTime > 0 ? p.lapTime : 0;
    this.setMain(holding ? Math.round(t * 1000) : Math.floor(t * 1000 + 1e-6));
    const held = holding && Number.isFinite(pace.lap.time);
    this.mainPace.set(held ? pace.lap.pace : 'run');
    this.cap.set(!held ? 'Lap time' : PACE_CAP[pace.lap.pace] ?? (p.finished ? 'Last lap' : lapCap(p.lapTimes.length)));

    // Sectors: the lap just ended while it holds, the lap under way after.
    const splits = holding ? pace.before : pace.now, running = !holding && state.phase === 'racing' && p.lapTime > 0;
    for (let k = 0; k < SECTORS; k++) this.updateSector(this.secs[k]!, splits[k]!, running && k === pace.sector, pace.through, dt);

    // Last and best.
    const last = pace.lap.time, best = Math.min(pace.own, extra.best?.lap ?? Infinity);
    if (!Object.is(last, this.lastShown)) {
      this.lastShown = last; this.lastRow.hidden = !Number.isFinite(last);
      if (Number.isFinite(last)) this.lastTime.set(formatTime(last));
    }
    this.lastPace.set(pace.lap.pace);
    const d = Math.round(pace.lap.delta * 1000);
    if (!Object.is(d, this.deltaShown)) { this.deltaShown = d; this.lastDelta.set(Number.isFinite(d) ? formatDelta(d / 1000, 3) : ''); this.lastSign.set(d < 0 ? 'gain' : d > 0 ? 'loss' : 'even'); }
    if (!Object.is(best, this.bestShown)) {
      this.bestShown = best; this.bestRow.hidden = !Number.isFinite(best);
      if (Number.isFinite(best)) this.bestTime.set(formatTime(best));
    }
  }

  reset(): void {
    const pace = this.env.pace;
    this.lapSeen = pace.lapCount; this.sectorSeen = pace.sectorCount; this.lapHold = 0;
    this.secShown = -1; this.msShown = -1; this.lastShown = Number.NaN; this.bestShown = Number.NaN; this.deltaShown = Number.NaN;
    for (const s of this.secs) { s.hold = 0; s.shown = -Infinity; s.showingDelta = false; }
    this.lastRow.hidden = true; this.bestRow.hidden = true;
  }

  dispose(): void { /* nothing to let go */ }

  /** m:ss written when the second changes, the thousandths from a table. */
  private setMain(ms: number): void {
    if (ms === this.msShown) return;
    this.msShown = ms;
    const sec = Math.floor(ms / 1000);
    if (sec !== this.secShown) { this.secShown = sec; this.main.set(`${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`); }
    this.frac.set(FRAC[ms % 1000]!);
  }

  private lastDone(now: Split[]): number {
    for (let k = SECTORS - 1; k >= 0; k--) if (Number.isFinite(now[k]!.time)) return k;
    return 0;
  }

  /** Done in its pace colour with its time, the present one filling in white, the rest faint. A fresh one shows its difference. */
  private updateSector(s: Sector, split: Split, present: boolean, through: number, dt: number): void {
    if (s.hold > 0) s.hold -= dt;
    const done = Number.isFinite(split.time);
    s.state.set(done ? split.pace : present ? 'run' : 'off');
    s.fill.set(done ? 1 : present ? through : 0);
    const delta = s.hold > 0 && done && Number.isFinite(split.delta);
    const value = !done ? Number.NaN : delta ? Math.round(split.delta * 1000) : Math.round(split.time * 1000);
    if (delta === s.showingDelta && Object.is(value, s.shown)) return;
    s.showingDelta = delta; s.shown = value;
    s.sign.set(delta ? (value < 0 ? 'gain' : value > 0 ? 'loss' : 'even') : 'none');
    s.text.set(!done ? SECTOR_BLANK : delta ? formatDelta(value / 1000, 3) : sectorText(value / 1000));
  }
}
