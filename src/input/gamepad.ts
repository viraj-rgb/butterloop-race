import { clamp01 } from '../core/math.ts';
import { menuDirection, shapeAxis, shapeTrigger } from './analog.ts';
import type { InputAction } from './keymap.ts';

/**
 * Standard-mapping gamepad, read into plain values. Kept free of the DOM types so it can be tested.
 *
 * Driving: left stick or D-pad steers, RT accelerates, LT brakes, A is the handbrake,
 * X or RB boosts. The right stick looks around. Y changes camera, View resets the car, Start pauses.
 * Menus: D-pad or left stick moves, A selects, B goes back.
 */

export interface PadButtonLike { readonly pressed: boolean; readonly value: number }
export interface PadLike {
  readonly buttons: readonly PadButtonLike[];
  readonly axes: readonly number[];
  readonly mapping: string;
}

export const BTN = {
  a: 0, b: 1, x: 2, y: 3, lb: 4, rb: 5, lt: 6, rt: 7, view: 8, start: 9, ls: 10, rs: 11,
  up: 12, down: 13, left: 14, right: 15,
} as const;

export interface PadDrive {
  steer: number; throttle: number; brake: number; handbrake: boolean; boost: boolean;
}

const pressed = (p: PadLike, i: number): boolean => p.buttons[i]?.pressed ?? false;
const value = (p: PadLike, i: number): number => {
  const b = p.buttons[i];
  if (!b) return 0;
  return Number.isFinite(b.value) ? b.value : b.pressed ? 1 : 0;
};
const axis = (p: PadLike, i: number): number => {
  const v = p.axes[i];
  return v !== undefined && Number.isFinite(v) ? v : 0;
};

export function padDrive(p: PadLike): PadDrive {
  const dpad = (pressed(p, BTN.right) ? 1 : 0) - (pressed(p, BTN.left) ? 1 : 0);
  const stick = shapeAxis(axis(p, 0));
  const steer = dpad !== 0 ? dpad : stick;
  let throttle = shapeTrigger(value(p, BTN.rt));
  let brake = shapeTrigger(value(p, BTN.lt));
  if (p.mapping !== 'standard') {
    // Unknown layouts: fall back to the face buttons so the car still drives.
    throttle = Math.max(throttle, pressed(p, BTN.a) ? 1 : 0);
    brake = Math.max(brake, pressed(p, BTN.b) ? 1 : 0);
  }
  return {
    steer,
    throttle: clamp01(throttle),
    brake: clamp01(brake),
    handbrake: p.mapping === 'standard' && pressed(p, BTN.a),
    boost: pressed(p, BTN.x) || pressed(p, BTN.rb),
  };
}

/** The right stick, for looking around. Wheels and pads with an unknown layout keep other things on those axes. */
export function padLook(p: PadLike): { x: number; y: number } {
  return p.mapping === 'standard' ? { x: shapeAxis(axis(p, 2)), y: shapeAxis(axis(p, 3)) } : { x: 0, y: 0 };
}

/** Gears on the drag strip, where the handbrake and the boost shoulder button have nothing better to do. */
export function padShift(p: PadLike, before: readonly boolean[]): -1 | 0 | 1 {
  const fresh = (i: number): boolean => pressed(p, i) && !before[i];
  return fresh(BTN.rb) || (p.mapping === 'standard' && fresh(BTN.a)) ? 1 : fresh(BTN.lb) ? -1 : 0;
}
export const padStripBoost = (p: PadLike): boolean => pressed(p, BTN.x);

/** One-shot commands, chosen by context. Navigation is handled separately with repeat. */
const RACE_COMMANDS: ReadonlyMap<number, InputAction> = new Map([[BTN.start, 'pause'], [BTN.view, 'reset'], [BTN.y, 'camera']]);
const MENU_COMMANDS: ReadonlyMap<number, InputAction> = new Map([[BTN.a, 'confirm'], [BTN.b, 'back'], [BTN.start, 'pause'], [BTN.lb, 'prev'], [BTN.rb, 'next']]);

export const padCommands = (racing: boolean): ReadonlyMap<number, InputAction> => (racing ? RACE_COMMANDS : MENU_COMMANDS);

export function padMenuDirection(p: PadLike): 'up' | 'down' | 'left' | 'right' | null {
  if (pressed(p, BTN.up)) return 'up';
  if (pressed(p, BTN.down)) return 'down';
  if (pressed(p, BTN.left)) return 'left';
  if (pressed(p, BTN.right)) return 'right';
  return menuDirection(axis(p, 0), axis(p, 1));
}

const AXIS_USED = 0.3;

/**
 * Tells whether the player is using a pad right now, so key hints can switch to it. It looks for change, not
 * position: wheels and pedals report axes that rest at -1 or 1, and those must not take over from the keyboard.
 */
export class PadUse {
  private readonly seen = new Map<number, { axes: number[]; buttons: boolean[] }>();

  /** Call on every poll. */
  check(index: number, p: PadLike): boolean {
    const buttons = p.buttons.map((b) => b.pressed || b.value > 0.3), before = this.seen.get(index);
    const moved = before !== undefined && p.axes.some((v, i) => Math.abs(v - (before.axes[i] ?? 0)) > AXIS_USED);
    const used = moved || buttons.some((on, i) => on && !before?.buttons[i]);
    this.seen.set(index, { buttons, axes: !before || used ? [...p.axes] : before.axes });
    return used;
  }

  forget(index: number): void { this.seen.delete(index); }
}
