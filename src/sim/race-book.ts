import { clamp, mod } from '../core/math.ts';
import type { CarState, SimEvent } from '../core/types.ts';

/**
 * Per-car lap bookkeeping.
 *
 * `raw` is a continuous distance along the lap, aligned with s (raw = s mod L)
 * and integrated from wrapped changes of s, so it never jumps. Cars on the grid
 * start with raw < 0. Checkpoint k of the current lap sits at
 * raw = lapStartRaw + checkpoints[k]; the line closing the lap at lapStartRaw + L.
 * A threshold is passed only when raw rises through it, one at a time and in
 * order, so driving backwards over the line, oscillating across it or resetting
 * can never count a lap. The first crossing of the line starts lap 1.
 */

export interface RaceBook {
  raw: number;
  lastS: number;
  started: boolean;
  /** Index of the next checkpoint: 1..11, or 12 for the line that closes the lap. */
  next: number;
  lapStartRaw: number;
  lapStartTime: number;
  wrongTimer: number;
  /** Stuck detection: raw distance when the car last moved more than a few metres. */
  bestRaw: number;
  noProgress: number;
  facingWall: number;
  finishOrder: number;
}

export const newRaceBook = (): RaceBook => ({
  raw: 0, lastS: 0, started: false, next: 0, lapStartRaw: 0, lapStartTime: 0,
  wrongTimer: 0, bestRaw: -Infinity, noProgress: 0, facingWall: 0, finishOrder: -1,
});

export function initBook(b: RaceBook, s: number, length: number): void {
  b.raw = s > length / 2 ? s - length : s;
  b.lastS = s;
  b.started = b.raw >= 0;
  b.next = b.started ? 1 : 0;
  b.lapStartRaw = 0;
  b.lapStartTime = 0;
  b.wrongTimer = 0;
  b.bestRaw = b.raw;
  b.noProgress = 0;
  b.facingWall = 0;
  b.finishOrder = -1;
}

/** Move raw distance with a new s (used both by driving and by resets). */
export function followS(b: RaceBook, s: number, length: number): void {
  let ds = mod(s - b.lastS + length / 2, length) - length / 2;
  if (!Number.isFinite(ds)) ds = 0;
  b.raw += ds;
  b.lastS = s;
}

export interface LapRules {
  length: number;
  checkpoints: readonly number[];
  laps: number;
  push(e: SimEvent): void;
  /** Called when a car completes its last lap at time t. */
  finish(car: CarState, t: number): void;
}

function threshold(b: RaceBook, rules: LapRules): number {
  if (b.next === 0) return 0;
  return b.lapStartRaw + (b.next >= rules.checkpoints.length ? rules.length : rules.checkpoints[b.next]!);
}

/**
 * Check line and checkpoint crossings after raw moved from `rawBefore`.
 * Crossing times are interpolated inside the step: t = t0 + f * dt.
 */
export function crossings(car: CarState, b: RaceBook, rawBefore: number, t0: number, dt: number, rules: LapRules): void {
  for (let guard = 0; guard < 3 && !car.finished; guard++) {
    const th = threshold(b, rules);
    if (b.raw < th) return;
    const span = b.raw - rawBefore;
    const f = span > 1e-9 ? clamp((th - rawBefore) / span, 0, 1) : 1;
    const t = t0 + f * dt;
    if (b.next === 0) {
      b.started = true; b.lapStartTime = t; b.lapStartRaw = th; b.next = 1;
      rules.push({ type: 'checkpoint', car: car.id, index: 0 });
    } else if (b.next < rules.checkpoints.length) {
      rules.push({ type: 'checkpoint', car: car.id, index: b.next });
      b.next++;
    } else {
      completeLap(car, b, th, t, rules);
    }
  }
}

function completeLap(car: CarState, b: RaceBook, th: number, t: number, rules: LapRules): void {
  const time = t - b.lapStartTime;
  const best = car.lapTimes.length === 0 || time < Math.min(...car.lapTimes);
  car.lapTimes.push(time);
  car.lap++;
  b.lapStartRaw = th; b.lapStartTime = t; b.next = 1;
  rules.push({ type: 'lap', car: car.id, lap: car.lap, time, best });
  rules.push({ type: 'checkpoint', car: car.id, index: 0 });
  if (car.lap >= rules.laps) rules.finish(car, t);
}

/**
 * Wrong way: the nose points against the lap and the car moves that way for about a second.
 * @param along cosine between the car's nose and the road direction
 */
export function updateWrongWay(car: CarState, b: RaceBook, along: number, dt: number): void {
  const against = along < -0.25 && car.speed > 2;
  b.wrongTimer = clamp(b.wrongTimer + (against ? dt : -2 * dt), 0, 1.4);
  if (b.wrongTimer >= 1) car.wrongWay = true;
  else if (b.wrongTimer <= 0) car.wrongWay = false;
}

/**
 * Clearly stuck: no progress for 4 s while throttle is held, or
 * nosed into a barrier at a crawl for 2.5 s. Returns true when a reset is due.
 */
export function updateStuck(car: CarState, b: RaceBook, throttle: number, intoWall: boolean, dt: number): boolean {
  if (Math.abs(b.raw - b.bestRaw) > 3) { b.bestRaw = b.raw; b.noProgress = 0; }
  else if (throttle > 0.4) b.noProgress += dt;
  b.facingWall = intoWall && Math.abs(car.speed) < 1.5 ? b.facingWall + dt : 0;
  return b.noProgress > 4 || b.facingWall > 2.5;
}
