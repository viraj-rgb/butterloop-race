import './hud-tower.css';
import { CARS } from '../core/cars.ts';
import { MODES } from '../core/modes.ts';
import type { RaceState } from '../core/types.ts';
import { Bar, Flag, h, reducedMotion, Slot } from './dom.ts';
import { estimateGap, lapsLabel, ordinal } from './format.ts';
import type { MapTrack } from './gauges.ts';
import { Digits, type HudEnv, type HudPart } from './hud-kit.ts';

/**
 * Top left: the place in a flag of the place colour, the lap strip and the standings.
 * Every car has one row, moved with a transform, so a change of places slides. Gaps refresh four times a second.
 */

/** Row height plus the hairline between rows, and the extra space under a leader shown out of the window, in em. */
const PITCH = 1.94, LEADER_GAP = 0.34;
const GAP_REFRESH = 0.25, MOVE_HOLD = 1.2, ROLL_MS = 260;
/** Cars shown on each side of the player. */
const NEAR = 2, NEAR_TOUCH = 1;

/** Tenths of a second as text, made once each and kept. */
const TENTHS: string[] = [];
const tenths = (k: number): string => (k < 10000 ? (TENTHS[k] ??= (k / 10).toFixed(1)) : (k / 10).toFixed(1));
const NUMS: string[] = [];
const num = (n: number): string => (n >= 0 && n < 100 ? (NUMS[n] ??= String(n)) : String(n));

/** What the gap cell shows: tenths of a second, whole laps, or a chequered flag. */
const GAP_NONE = -1, GAP_DONE = -2;

/** One car in the standings. */
class Row {
  readonly el: HTMLDivElement;
  readonly pos = new Digits('rh-row__pos');
  readonly gap = new Digits('rh-row__gap');
  readonly name: Slot;
  readonly laps: Slot;
  readonly me: Flag; readonly done: Flag; readonly lapped: Flag; readonly shown: Flag; readonly gain: Flag; readonly loss: Flag;
  place = 0; move = 0; gapKey = Number.NaN; visible = false;
  private y = Number.NaN;

  constructor() {
    const chip = h('span', 'rh-row__chip'), name = h('span', 'rh-row__name'), laps = h('span', 'rh-row__laps');
    this.el = h('div', 'rh-row', h('span', 'rh-row__posbox', this.pos.el), chip, name, this.gap.el, laps, h('span', 'rh-row__flag'), h('span', 'rh-row__move'));
    this.name = new Slot(name); this.laps = new Slot(laps);
    this.me = new Flag(this.el, 'is-me'); this.done = new Flag(this.el, 'is-done'); this.lapped = new Flag(this.el, 'is-lapped');
    this.shown = new Flag(this.el, 'is-shown'); this.gain = new Flag(this.el, 'is-gain'); this.loss = new Flag(this.el, 'is-loss');
  }

  setColour(c: string): void { this.el.style.setProperty('--c', c); }

  /** Vertical place in em. Written only when it changes. */
  setY(y: number): void {
    if (y === this.y) return;
    this.y = y; this.el.style.transform = `translate3d(0, ${y.toFixed(2)}em, 0)`;
  }
}

export class Tower implements HudPart {
  readonly el: HTMLDivElement;
  private readonly flag: HTMLDivElement; private readonly lapTile: HTMLDivElement; private readonly smashTile: HTMLDivElement;
  private readonly list: HTMLDivElement; private readonly bars: HTMLDivElement;
  private readonly roll: [Digits, Digits] = [new Digits('rh-tower__big'), new Digits('rh-tower__big')];
  private readonly suffix: Slot; private readonly of = new Digits('rh-tower__of');
  private readonly lapCap: Slot; private readonly lapNow = new Digits('rh-tower__lapn'); private readonly lapOf = new Digits('rh-tower__lapof');
  private readonly smashed = new Digits('rh-tower__lapn');
  private fills: Bar[] = [];
  private rows: Row[] = [];

  private off = false; private showFlag = false; private showList = false; private monster = false;
  private length = 0; private laps = 1; private front = 0; private place = 0; private lapShown = -1; private smashShown = -1;
  private finished = false; private gapClock = 0; private listRows = -1; private near = NEAR;

  constructor(private readonly env: HudEnv) {
    const front = this.roll[0], back = this.roll[1], suffix = h('span', 'rh-tower__suffix'), lapCap = h('span', 'rh-cap rh-tower__cap', 'Lap');
    back.el.classList.add('is-back');
    this.flag = h('div', 'rh-tower__tile rh-tower__flag', h('span', 'rh-tower__roll', front.el, back.el), h('span', 'rh-tower__side', suffix, this.of.el));
    this.bars = h('div', 'rh-tower__bars');
    this.lapTile = h('div', 'rh-tower__tile rh-tower__lap', h('span', 'rh-tower__count', lapCap, this.lapNow.el, this.lapOf.el), this.bars);
    this.smashTile = h('div', 'rh-tower__tile rh-tower__lap rh-tower__smash', h('span', 'rh-tower__count', h('span', 'rh-cap rh-tower__cap', 'Smashed'), this.smashed.el));
    this.list = h('div', 'rh-tower__list');
    this.el = h('div', { class: 'rh-tower', 'aria-hidden': 'true' }, h('div', 'rh-tower__head', this.flag, this.lapTile, this.smashTile), this.list);
    this.suffix = new Slot(suffix); this.lapCap = new Slot(lapCap);
  }

  setTrack(t: MapTrack | null): void { this.length = t?.length ?? 0; }

  configure(state: RaceState): void {
    const cfg = state.config, rank = MODES[cfg.mode].rank, alone = cfg.rivals === 0 || state.cars.length <= 1;
    this.off = cfg.mode === 'drag'; this.el.hidden = this.off;
    this.showFlag = !alone && rank === 'position'; this.showList = !alone && rank === 'position'; this.monster = cfg.mode === 'monster';
    this.flag.hidden = !this.showFlag; this.list.hidden = !this.showList; this.smashTile.hidden = !this.monster;
    this.el.classList.toggle('is-alone', !this.showFlag);
    this.laps = Math.max(1, cfg.laps); this.lapOf.set(`/${this.laps}`); this.of.set(`/${state.cars.length}`);
    this.fills = [];
    const bars: HTMLElement[] = [];
    for (let i = 0; i < this.laps; i++) { const f = h('span', 'rh-tower__fill'); bars.push(h('span', 'rh-tower__bar', f)); this.fills.push(new Bar(f, 120)); }
    this.bars.replaceChildren(...bars);
    this.lapShown = -1; this.smashShown = -1; this.finished = false; this.place = 0;
    this.refresh(); this.build(state);
  }

  refresh(): void {
    this.near = this.env.device === 'touch' ? NEAR_TOUCH : NEAR;
    this.el.classList.toggle('is-touch', this.env.device === 'touch');
    this.listRows = -1; for (const r of this.rows) r.place = 0;
  }

  update(state: RaceState, dt: number): void {
    if (this.off) return;
    const p = state.player;
    this.updateLap(state);
    if (this.monster && p.smashed !== this.smashShown) { this.smashShown = p.smashed; this.smashed.set(num(p.smashed)); }
    if (this.showFlag && p.place !== this.place) this.setPlace(p.place, state.cars.length);
    if (!this.showList) return;
    if (state.cars.length !== this.rows.length) this.build(state);
    let moved = false;
    for (let i = 0; i < this.rows.length; i++) {
      const row = this.rows[i]!, c = state.cars[i]!;
      if (c.place !== row.place) {
        if (row.place > 0) { row.move = MOVE_HOLD; row.gain.set(c.place < row.place); row.loss.set(c.place > row.place); }
        row.place = c.place; row.pos.set(num(c.place)); moved = true;
      }
      if (row.move > 0 && (row.move -= dt) <= 0) { row.gain.set(false); row.loss.set(false); }
      row.done.set(c.finished);
    }
    if (moved || this.listRows < 0) this.layout(state);
    this.gapClock -= dt;
    if (this.gapClock <= 0) { this.gapClock = GAP_REFRESH; this.updateGaps(state); }
  }

  reset(): void {
    this.place = 0; this.lapShown = -1; this.smashShown = -1; this.gapClock = 0; this.listRows = -1;
    for (const r of this.rows) { r.place = 0; r.move = 0; r.gapKey = Number.NaN; r.gain.set(false); r.loss.set(false); }
  }

  dispose(): void { this.rows = []; }

  /** One row per car, made again only when the field changes. */
  private build(state: RaceState): void {
    this.rows = state.cars.map((c) => {
      const r = new Row(), paint = CARS[c.car].colours[c.colour] ?? CARS[c.car].colours[0];
      r.name.set(c.name); r.me.set(c.isPlayer); r.setColour(paint?.body ?? '#888');
      return r;
    });
    this.list.replaceChildren(...this.rows.map((r) => r.el));
    this.of.set(`/${state.cars.length}`); this.listRows = -1; this.gapClock = 0;
  }

  /** The lap number and one bar per lap, the present one filling as the lap goes. */
  private updateLap(state: RaceState): void {
    const p = state.player, lap = p.finished ? this.laps : Math.min(this.laps, p.lap + 1);
    if (lap !== this.lapShown || p.finished !== this.finished) {
      this.lapShown = lap; this.finished = p.finished;
      this.lapNow.set(num(lap)); this.lapCap.set(p.finished ? 'Finished' : 'Lap');
      for (let i = 0; i < this.fills.length; i++) this.fills[i]!.set(i < lap - 1 || p.finished ? 1 : 0);
    }
    if (p.finished || !(this.length > 0)) return;
    const through = p.lapTime > 0 ? Math.min(1, Math.max(0, p.s / this.length)) : 0;
    this.fills[lap - 1]?.set(through);
  }

  /** The big place rolls over like a counter: down when places are gained, up when they are lost. */
  private setPlace(place: number, cars: number): void {
    const was = this.place, text = num(place), sfx = ordinal(place).slice(text.length);
    this.place = place; this.suffix.set(sfx); this.of.set(`/${cars}`);
    const front = this.roll[this.front]!, back = this.roll[1 - this.front]!;
    if (was === 0 || reducedMotion()) { front.set(text); return; }
    back.set(text); this.front = 1 - this.front;
    const dir = place < was ? -1 : 1, opt: KeyframeAnimationOptions = { duration: ROLL_MS, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'forwards' };
    front.el.classList.add('is-back'); back.el.classList.remove('is-back');
    front.el.animate([{ transform: 'translate3d(0, 0, 0)', opacity: 1 }, { transform: `translate3d(0, ${dir * -70}%, 0)`, opacity: 0 }], opt);
    back.el.animate([{ transform: `translate3d(0, ${dir * 70}%, 0)`, opacity: 0 }, { transform: 'translate3d(0, 0, 0)', opacity: 1 }], opt);
  }

  /** Which rows show and where: cars round the player, and the leader on top when out of that window. */
  private layout(state: RaceState): void {
    const n = state.cars.length, me = state.player.place, span = this.near * 2;
    let start = Math.max(1, Math.min(me - this.near, n - span));
    const end = Math.min(n, start + span), phone = this.near !== NEAR;
    // A leader just above the window joins it, so a gap only ever means places are left out.
    if (start === 2 && !phone) start = 1;
    const lead = start > 1 && !phone, top = lead ? PITCH + LEADER_GAP : 0;
    for (const r of this.rows) {
      const q = r.place, inWindow = q >= start && q <= end;
      const on = inWindow || (lead && q === 1);
      if (on && !r.visible) this.gapClock = 0; // a row coming in gets its gap at once
      r.visible = on; r.shown.set(on);
      if (lead && q === 1) r.setY(0);
      else r.setY(top + (Math.min(end + 1, Math.max(start - 1, q)) - start) * PITCH);
    }
    const count = end - start + 1, key = count * 2 + (lead ? 1 : 0);
    if (key !== this.listRows) { this.listRows = key; this.list.style.height = `${(top + count * PITCH - (PITCH - 1.8)).toFixed(2)}em`; }
  }

  /** Seconds to the player without a sign, whole laps when a lap or more apart, a flag when finished. */
  private updateGaps(state: RaceState): void {
    const p = state.player;
    for (let i = 0; i < this.rows.length; i++) {
      const r = this.rows[i]!, c = state.cars[i]!;
      if (!r.visible || c === p) { if (c === p && r.gapKey !== GAP_NONE) { r.gapKey = GAP_NONE; r.gap.set(''); r.lapped.set(false); } continue; }
      const diff = Math.abs(c.progress - p.progress), whole = this.length > 0 ? Math.floor(diff / this.length) : 0;
      const key = c.finished ? GAP_DONE : whole >= 1 ? -10 - whole : Math.round(estimateGap(diff, c.speed, p.speed) * 10);
      if (key === r.gapKey) continue;
      r.gapKey = key; r.lapped.set(key <= -10);
      if (key <= -10) { r.laps.set(lapsLabel(whole)); r.gap.set(''); } else r.gap.set(key >= 0 ? tenths(key) : '');
    }
  }
}
