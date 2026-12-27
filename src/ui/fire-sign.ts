import './hud-moments.css';
import { mod } from '../core/math.ts';
import type { RaceState } from '../core/types.ts';
import { fireWarning } from '../sim/dragon-fire.ts';
import { Flag, h, Slot } from './dom.ts';

/** Seconds a sign stays up at least, so it never blinks when the car's speed wavers. */
const HOLD = 0.35;

/** "Dragon ahead, keep left": an amber plate shown while the road ahead burns or is about to. Styled in hud-moments.css. */
export class FireSign {
  readonly el: HTMLDivElement;
  length = 0;
  private readonly say = h('span', { class: 'rh-fire__big', text: '' });
  private readonly text = new Slot(this.say);
  private readonly on: Flag; private readonly right: Flag;
  private hold = 0;

  constructor() {
    const arrows = (): HTMLSpanElement => h('span', { class: 'rh-fire__arrows', 'aria-hidden': 'true' }, h('i', null), h('i', null), h('i', null));
    this.el = h('div', { class: 'rh-fire', role: 'status' }, arrows(), h('span', { class: 'rh-fire__words' }, h('span', { class: 'rh-fire__small', text: 'Dragon ahead' }), this.say), arrows());
    this.on = new Flag(this.el, 'is-on'); this.right = new Flag(this.el, 'is-right');
  }

  update(state: RaceState, racing: boolean, dt: number): void {
    const p = state.player, side = racing && state.fire && this.length > 0 ? fireWarning(state.fire, mod(p.s, this.length), Math.max(0, p.speed), state.clock, this.length) : null;
    this.hold = side ? HOLD : Math.max(0, this.hold - dt);
    if (side) { this.text.set(side === 'left' ? 'Keep left' : 'Keep right'); this.right.set(side === 'right'); }
    this.on.set(racing && this.hold > 0);
  }
}
