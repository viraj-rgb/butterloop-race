import './hud-delta.css';
import { MODES } from '../core/modes.ts';
import type { RaceState } from '../core/types.ts';
import { Bar, Flag, h, Slot } from './dom.ts';
import { formatDelta } from './format.ts';
import { approach, Digits, type HudEnv, type HudExtra, type HudPart } from './hud-kit.ts';

/**
 * Top middle: the live difference to the best lap, or to a ghost when one runs.
 * A signed number over a bar centred on zero: green to the left when ahead, red to the right when behind, full at one second.
 */

/** Seconds into the lap before the difference shows, and how fast the bar follows (about 120 ms to settle). */
const SETTLE = 1.5, EASE = 25;
/** Hundredths as signed text, made once each and kept, for differences under ten seconds. */
const CENTS: string[] = [];
const centsText = (c: number): string => (Math.abs(c) < 1000 ? (CENTS[c + 1000] ??= formatDelta(c / 100, 2)) : formatDelta(c / 100, 2));

export class DeltaBar implements HudPart {
  readonly el: HTMLDivElement;
  private readonly value = new Digits('rh-delta__num');
  private readonly caption: Slot;
  private readonly ahead: Bar; private readonly behind: Bar;
  private readonly fOn: Flag; private readonly fGain: Flag; private readonly fLoss: Flag;
  private off = false; private eased = 0; private cents = Number.NaN; private ghostName = '\u0000';

  constructor(private readonly env: HudEnv) {
    const ahead = h('span', 'rh-delta__fill rh-delta__fill--ahead'), behind = h('span', 'rh-delta__fill rh-delta__fill--behind'), caption = h('span', 'rh-cap rh-delta__cap');
    const track = h('div', 'rh-delta__track', ahead, behind, h('span', 'rh-delta__zero'), h('span', 'rh-delta__tick rh-delta__tick--l'), h('span', 'rh-delta__tick rh-delta__tick--r'));
    this.el = h('div', { class: 'rh-delta', 'aria-hidden': 'true' }, h('div', 'rh-delta__plate', this.value.el), track, caption);
    this.caption = new Slot(caption);
    this.ahead = new Bar(ahead, 100); this.behind = new Bar(behind, 100);
    this.fOn = new Flag(this.el, 'is-on'); this.fGain = new Flag(this.el, 'is-gain'); this.fLoss = new Flag(this.el, 'is-loss');
  }

  configure(state: RaceState): void {
    this.off = state.config.mode === 'drag' || MODES[state.config.mode].rank === 'score';
    this.el.hidden = this.off; this.reset();
  }

  update(state: RaceState, dt: number, extra: HudExtra): void {
    if (this.off) return;
    const p = state.player, g = extra.ghost, ghost = g !== null && g !== undefined && Number.isFinite(g.gap);
    const target = ghost ? g.gap : this.env.pace.delta;
    const live = Number.isFinite(target) && state.phase === 'racing' && !p.finished && p.lapTime >= SETTLE;
    this.fOn.set(live);
    if (!live) return;
    const name = ghost ? g.name : '';
    if (name !== this.ghostName) { this.ghostName = name; this.caption.set(ghost ? `${name}\u2019s ghost` : 'Best lap'); }
    // The bar glides; on a still frame it shows the value as it is.
    this.eased = dt > 0 ? approach(this.eased, target, EASE, dt) : target;
    const c = Math.round(target * 100);
    if (c !== this.cents) { this.cents = c; this.value.set(centsText(c)); this.fGain.set(c < 0); this.fLoss.set(c > 0); }
    const f = Math.min(1, Math.abs(this.eased));
    this.ahead.set(this.eased < 0 ? f : 0); this.behind.set(this.eased > 0 ? f : 0);
  }

  reset(): void { this.eased = 0; this.cents = Number.NaN; this.fOn.set(false); }

  dispose(): void { /* nothing to let go */ }
}
