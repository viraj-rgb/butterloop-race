import { EIGHTH_MILE, QUARTER_MILE, ROLLOUT, SIXTY_FEET, type DragReason, type DragSlip } from '../core/drag.ts';
import { clamp } from '../core/math.ts';

/** Drag racing by the book: the light tree, the time slip, who wins. Pure, no cars and no clocks. */

/** Seconds from both cars being staged to the first amber, and between bulbs. Drawn again for every run. */
const WAIT = [0.75, 1.9] as const, STEP = [0.46, 0.54] as const;

export interface TreePlan { readonly wait: number; readonly step: number; /** Seconds after staging. */ readonly green: number }
export function planTree(rnd: () => number): TreePlan {
  const wait = WAIT[0] + rnd() * (WAIT[1] - WAIT[0]), step = STEP[0] + rnd() * (STEP[1] - STEP[0]);
  return { wait, step, green: wait + step * 3 };
}
/** Ambers lit `t` seconds after staging. They go out on green. */
export const ambersAt = (p: TreePlan, t: number): number => (t < p.wait || t >= p.green ? 0 : Math.min(3, 1 + Math.floor((t - p.wait) / p.step)));

/** When and how fast a lane's front wheels left the beams: the slip's own zero. */
export interface LaneClock { left: number | null }

/**
 * Writes down everything the front wheels passed during one step.
 * @param before metres past the beams at the start of the step
 * @param t0 seconds since green at the start of the step, negative before it
 */
export function timeLane(slip: DragSlip, clock: LaneClock, before: number, after: number, speed: number, t0: number, dt: number): void {
  if (after <= before) return;
  const at = (mark: number): number | null => (before < mark && after >= mark ? t0 + clamp((mark - before) / (after - before), 0, 1) * dt : null);
  const left = at(ROLLOUT);
  if (left !== null && clock.left === null) { clock.left = left; slip.reaction = left; slip.red = left < 0; }
  if (clock.left === null) return;
  const sixty = at(SIXTY_FEET), eighth = at(EIGHTH_MILE), quarter = at(QUARTER_MILE);
  if (sixty !== null && slip.sixty === null) slip.sixty = sixty - clock.left;
  if (eighth !== null && slip.eighth === null) { slip.eighth = eighth - clock.left; slip.eighthSpeed = speed; }
  if (quarter !== null && slip.et === null) { slip.et = quarter - clock.left; slip.trap = speed; }
}

/** Seconds from green to the finish line, or null for a lane that never got there. */
export const totalTime = (s: Readonly<DragSlip>): number | null => (s.reaction === null || s.et === null ? null : s.reaction + s.et);

export interface RunVerdict { readonly winner: number; readonly reason: DragReason; readonly margin: number | null }
/**
 * Who won. A red light loses; if both jumped, the first to leave loses. Otherwise the first across the line wins,
 * and if nobody got there, whoever got further.
 */
export function judgeRun(a: Readonly<DragSlip>, b: Readonly<DragSlip>, metresA: number, metresB: number): RunVerdict {
  const ta = totalTime(a), tb = totalTime(b), margin = ta !== null && tb !== null ? Math.abs(ta - tb) : null;
  const give = (aWins: boolean, reason: DragReason): RunVerdict => ({ winner: aWins ? a.car : b.car, reason, margin });
  if (a.red && b.red) return give(a.reaction! > b.reaction!, 'red');
  if (a.red || b.red) return give(b.red, 'red');
  if (ta !== null && tb !== null) return give(ta <= tb, 'finish');
  if (ta !== null || tb !== null) return give(ta !== null, 'out');
  return give(metresA >= metresB, 'out');
}

/** Wins needed to take a match of at most `runs` runs. */
export const winsNeeded = (runs: number): number => Math.floor(Math.max(1, runs) / 2) + 1;
/** Index of the match winner, or null while it is still open. */
export function judgeMatch(wins: readonly number[], runs: number): number | null {
  const i = wins.findIndex((w) => w >= winsNeeded(runs)); return i < 0 ? null : i;
}

/** The quickest legal run of a driver, or null. */
export const bestRun = (slips: readonly Readonly<DragSlip>[]): Readonly<DragSlip> | null =>
  slips.reduce<Readonly<DragSlip> | null>((best, s) => (s.red || s.et === null || (best !== null && best.et! <= s.et) ? best : s), null);
