import type { DragState, LaunchGrade, ShiftGrade } from '../core/drag.ts';
import type { ModeId } from '../core/modes.ts';
import type { ControlRow, HintDevice } from './copy.ts';
import { BLANK_TIME, lapsLabel } from './format.ts';

/** Words and number formats of drag racing. */

/** "Best of 3" on the strip, "3 laps" everywhere else. */
export const lengthLabel = (mode: ModeId, n: number): string => (mode !== 'drag' ? lapsLabel(n) : n === 1 ? 'one run' : `best of ${n}`);
export const lengthWord = (mode: ModeId): string => (mode === 'drag' ? 'Best of' : 'Laps');

/** A time slip number: 10.432, or a dash. Cut, not rounded, like a real timer. */
export const slipTime = (t: number | null | undefined): string => (t === null || t === undefined || !Number.isFinite(t) ? '\u2013' : (Math.trunc(t * 1000 + (t < 0 ? -1e-6 : 1e-6)) / 1000).toFixed(3).replace('-', '\u2212'));
/** A quarter-mile time in the big clocks: seconds only, never minutes. */
export const etLabel = (t: number | null | undefined): string => (t === null || t === undefined || !Number.isFinite(t) || t <= 0 ? BLANK_TIME : slipTime(t));

export const LAUNCH_CALL: Readonly<Record<LaunchGrade, readonly [string, string]>> = {
  perfect: ['Perfect launch', 'Hooked up'], good: ['Good launch', ''], auto: ['Away', ''],
  bog: ['Bogged down', 'Too few revs'], spin: ['Wheelspin', 'Too many revs'],
};
export const SHIFT_CALL: Readonly<Record<ShiftGrade, string>> = { perfect: 'Perfect shift', good: 'Good shift', early: 'Early', over: 'Too late' };

const PEDAL: Readonly<Record<HintDevice, string>> = { keyboard: 'Up', gamepad: 'RT', touch: 'the pedal' };
const LEVER: Readonly<Record<HintDevice, string>> = { keyboard: 'E', gamepad: 'RB', touch: 'Shift' };
const BOOST: Readonly<Record<HintDevice, string>> = { keyboard: 'Shift key', gamepad: 'X', touch: 'Boost' };

/** What to do right now, one short line. Empty when the driver has better things to read. */
export function sayNow(d: Readonly<DragState>, car: number, device: HintDevice): string {
  const manual = d.gears === 'manual';
  switch (d.stage) {
    case 'burnout': return d.heat[car]! >= 1 ? 'Tyres are hot' : `Hold ${PEDAL[device]} to warm the tyres`;
    case 'roll': return 'Rolling up to the beams';
    case 'staged': case 'tree': return d.launched ? '' : manual ? `Revs in the green, ${LEVER[device]} on green` : `Press ${PEDAL[device]} on green`;
    case 'run': return d.launched ? '' : 'Go!';
    case 'slip': return d.winner === null && d.since > 1.3 ? `${LEVER[device]} for the next run` : '';
    default: return '';
  }
}
export const boostLabel = (d: Readonly<DragState>, left: number, on: boolean, device: HintDevice): string => (on ? 'Burning' : left <= 0 ? 'Used up' : d.armed ? BOOST[device] : 'From 60 ft');

export const DRAG_HINTS: Record<HintDevice, readonly [string, string][]> = {
  keyboard: [['Up', 'Throttle'], ['E', 'Launch, shift up'], ['Q', 'Shift down'], ['Shift', 'Boost'], ['Esc', 'Pause']],
  gamepad: [['RT', 'Throttle'], ['RB', 'Launch, shift up'], ['LB', 'Shift down'], ['X', 'Boost'], ['Start', 'Pause']],
  touch: [],
};
export const DRAG_ROWS: readonly ControlRow[] = [
  { action: 'Drag strip: launch, shift up', keyboard: 'E or Space', gamepad: 'RB or A', touch: 'Shift' },
  { action: 'Drag strip: shift down', keyboard: 'Q', gamepad: 'LB', touch: '' },
];
