import { mod } from '../core/math.ts';
import type { Track } from '../core/track.ts';
import type { ResultRow, SimEvent } from '../core/types.ts';
import type { SimCar } from './sim-car.ts';

/** Grid, positions, results and reset spots. */

export const GRID_FIRST = 8;
export const GRID_GAP = 7;
export const GRID_COLUMN = 2.6;

/** Grid slot 0 is pole. Two staggered columns behind the line, wider apart for bigger cars. */
export function gridSlot(track: Track, slot: number, halfWidth = 0, halfLength = 0): { s: number; d: number } {
  const gap = Math.max(GRID_GAP, halfLength * 2 + 2.6), column = Math.max(GRID_COLUMN, halfWidth + 0.8);
  return { s: mod(-(GRID_FIRST + gap * slot), track.length), d: slot % 2 === 0 ? -column : column };
}

/** Most cars side by side, the clear road wanted between them and beside the outer ones, and between two rows, m. */
const ROW_MOST = 4, ROW_GAP = 1, ROW_GAP_WIDE = 1.7, ROW_EDGE = 0.6, ROW_BEHIND = 3.4;

/**
 * Level rows for races between people: everybody in a row starts from the same distance. As many side by side as fit
 * the road with the widest car there, then shared out evenly, so five or six normal cars make two rows of three.
 */
export function rowSlot(track: Track, slot: number, total: number, halfWidth: number, halfLength: number): { s: number; d: number } {
  const first = Math.max(GRID_FIRST, halfLength + 2.5), wide = halfWidth * 2, last = first + (total - 1) * (halfLength * 2 + ROW_BEHIND);
  let half = Infinity; for (let back = 0; back <= last + halfLength; back += track.step) half = Math.min(half, track.sample(track.half, -back));
  const room = 2 * (half - ROW_EDGE), most = Math.max(1, Math.min(ROW_MOST, Math.floor((room + ROW_GAP) / (wide + ROW_GAP))));
  const each = Math.ceil(total / Math.ceil(total / most)), row = Math.floor(slot / each), here = Math.min(each, total - row * each);
  const gap = each > 1 ? Math.min(ROW_GAP_WIDE, (room - each * wide) / (each - 1)) : 0;
  return { s: mod(-(first + row * (halfLength * 2 + ROW_BEHIND)), track.length), d: ((slot % each) - (here - 1) / 2) * (wide + gap) };
}

/** Left an online race before the end. */
const gone = (c: SimCar): boolean => c.away && !c.state.finished;

/** By drift points where points decide; otherwise finished cars keep their order and the rest go by distance. */
export function updatePlaces(cars: readonly SimCar[], order: SimCar[], push: (e: SimEvent) => void, byScore = false): void {
  order.length = 0;
  for (const c of cars) order.push(c);
  order.sort((a, b) => {
    if (gone(a) !== gone(b)) return gone(a) ? 1 : -1;
    if (byScore) return b.state.score - a.state.score || b.state.progress - a.state.progress || a.state.id - b.state.id;
    const fa = a.race.finishOrder, fb = b.race.finishOrder;
    if (fa >= 0 || fb >= 0) {
      if (fa >= 0 && fb >= 0) return fa - fb;
      return fa >= 0 ? -1 : 1;
    }
    return b.state.progress - a.state.progress || a.state.d - b.state.d || a.state.id - b.state.id;
  });
  for (let i = 0; i < order.length; i++) {
    const c = order[i]!, place = i + 1;
    if (c.state.place !== place) {
      push({ type: 'place', car: c.state.id, from: c.state.place, to: place });
      c.state.place = place;
    }
  }
}

/** Results table; cars still running get an estimate from their average pace. */
export function buildResults(cars: readonly SimCar[], laps: number, length: number, clock: number, byScore = false, over = false): ResultRow[] {
  const total = laps * length;
  const rows = cars.map((c): ResultRow => {
    const s = c.state;
    const bestLap = s.lapTimes.length ? Math.min(...s.lapTimes) : null;
    const row = { id: s.id, name: s.name, colour: s.colour, isPlayer: s.isPlayer, car: s.car, place: 0, bestLap };
    if (s.finished) return { ...row, time: s.finishTime, estimated: false, score: s.score };
    const done = Math.max(0, c.race.raw);
    const pace = clock > 5 && done > 50 ? done / clock : 30;
    const time = clock + Math.max(0, total - done) / Math.max(pace, 8);
    const score = s.score + s.chain.points * s.chain.multiplier;
    if (over || c.away) return { ...row, time, estimated: true, retired: true, score: s.score };
    return { ...row, time, estimated: true, score: Math.round(done > 200 ? (score * total) / Math.min(done, total) : score) };
  });
  rows.sort((a, b) => {
    if (!a.retired !== !b.retired) return a.retired ? 1 : -1;
    if (byScore) return b.score - a.score || a.time - b.time;
    if (a.estimated !== b.estimated) return a.estimated ? 1 : -1;
    return a.time - b.time;
  });
  rows.forEach((r, i) => { r.place = i + 1; });
  return rows;
}

/**
 * A free spot to put a car back on the road: a little behind where it is,
 * on the racing line or to either side, clear of other cars.
 */
export function findResetSpot(c: SimCar, cars: readonly SimCar[], track: Track, line: Float32Array): { s: number; d: number } {
  const L = track.length;
  for (const back of [6, 14, 24, 36, 50]) {
    const s = mod(c.state.s - back, L);
    const half = track.sample(track.half, s) - c.phys.v.halfWidth - 0.5;
    const lineD = track.sample(line, s);
    for (const d of [lineD, -half * 0.5, half * 0.5, 0]) {
      if (isFree(c, cars, track, s, d)) return { s, d };
    }
  }
  return { s: mod(c.state.s - 6, L), d: track.sample(line, c.state.s) };
}

function isFree(c: SimCar, cars: readonly SimCar[], track: Track, s: number, d: number): boolean {
  const L = track.length;
  for (const o of cars) {
    if (o === c) continue;
    const ds = Math.abs(mod(o.state.s - s + L / 2, L) - L / 2);
    if (ds < c.phys.v.halfLength + o.phys.v.halfLength + 7.5 && Math.abs(o.state.d - d) < c.phys.v.halfWidth + o.phys.v.halfWidth + 1) return false;
  }
  return true;
}
