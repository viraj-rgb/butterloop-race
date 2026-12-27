import { clamp, damp, mod, smoothstep } from '../core/math.ts';
import type { Track } from '../core/track.ts';
import type { CarState, SimEvent } from '../core/types.ts';
import type { SimCar } from './sim-car.ts';

/** What the modes add to plain racing: drift chains, parked cars to flatten, and rewards for air. */

type Push = (e: SimEvent) => void;

/** Slowest slide that scores, m/s, and the smallest angle, degrees. */
const DRIFT_MIN_SPEED = 9, DRIFT_MIN_ANGLE = 9;
/** Points per second at 100 km/h and 30 degrees, before the multiplier. */
const DRIFT_RATE = 260;
/** Seconds a chain survives without sliding. */
const CHAIN_HOLD = 1.7;
/** Sliding time that earns the next multiplier step. */
const STEP_SECONDS = 1.5;
export const MAX_MULTIPLIER = 8;
/** Hitting something harder than this loses the chain, m/s. */
export const CHAIN_BREAK_FORCE = 3.5;
/** Sliding this close to a barrier pays extra. */
const WALL_CLOSE = 2.2, WALL_BONUS = 1.4;

export interface DriftBook { time: number; steps: number; side: number }
export const newDriftBook = (): DriftBook => ({ time: 0, steps: 0, side: 0 });

const endChain = (car: CarState, book: DriftBook): void => {
  car.chain.points = 0; car.chain.multiplier = 1; car.chain.hold = 0;
  book.time = 0; book.steps = 0; book.side = 0;
};

/** Adds the running chain to the score. */
export function bankChain(car: CarState, book: DriftBook, push: Push): void {
  const { points, multiplier } = car.chain;
  if (points >= 1) { car.score += Math.round(points * multiplier); push({ type: 'drift', car: car.id, points: Math.round(points * multiplier), multiplier, lost: false }); }
  endChain(car, book);
}

export function loseChain(car: CarState, book: DriftBook, push: Push): void {
  const { points, multiplier } = car.chain;
  if (points >= 1) push({ type: 'drift', car: car.id, points: Math.round(points * multiplier), multiplier, lost: true });
  endChain(car, book);
}

/** Scores one step of driving. `worth` scales points, for computer drivers. */
export function stepDrift(car: CarState, book: DriftBook, track: Track, dt: number, push: Push, worth = 1): void {
  const speed = Math.hypot(car.speed, car.lateralSpeed), slip = Math.atan2(car.lateralSpeed, Math.max(car.speed, 0.1));
  const angle = speed > 4 && car.speed > 0 ? Math.abs(slip) * (180 / Math.PI) : 0, chain = car.chain;
  chain.angle = damp(chain.angle, angle, 12, dt);
  const sliding = car.drifting && !car.airborne && !car.wrongWay && speed > DRIFT_MIN_SPEED && angle > DRIFT_MIN_ANGLE;
  if (!sliding) {
    if (chain.points <= 0) return;
    chain.hold = Math.max(0, chain.hold - dt / CHAIN_HOLD);
    if (chain.hold <= 0) bankChain(car, book, push);
    return;
  }
  const gap = Math.min(track.sample(track.wallR, car.s) - car.d, car.d + track.sample(track.wallL, car.s));
  const shape = clamp(angle / 30, 0.3, 1.5) * clamp(speed / 27.8, 0.35, 1.6);
  chain.points += DRIFT_RATE * shape * (gap < WALL_CLOSE ? WALL_BONUS : 1) * worth * dt;
  chain.hold = 1;
  book.time += dt;
  // Swapping sides without letting the chain drop is worth a step of its own.
  const side = Math.sign(slip);
  if (book.side !== 0 && side !== book.side && angle > 14) book.steps++;
  if (angle > 14 || book.side === 0) book.side = side;
  chain.multiplier = Math.min(MAX_MULTIPLIER, 1 + Math.floor(book.time / STEP_SECONDS) + book.steps);
}

/** Half length and half width of a parked car's footprint, metres, and how long it takes to go flat or be replaced. */
const PARKED_LENGTH = 2, PARKED_WIDTH = 1.25, CRUSH_SECONDS = 0.12, RESTORE_SECONDS = 0.6, RESTORE_AFTER = 18, RESTORE_CLEAR = 45;
const SMASH_BOOST = 0.16;

/** Which parked cars have been hit, and when they come back. */
export class CrushBook {
  /** Seconds since each was hit, or -1 while whole. */
  private readonly age: Float32Array;
  private readonly track: Track;
  constructor(track: Track) { this.track = track; this.age = new Float32Array(track.crushables.length); this.reset(); }

  reset(): void { this.age.fill(-1); this.track.crushed.fill(0); }

  step(cars: readonly SimCar[], dt: number, push: Push): void {
    const { track, age } = this;
    if (!track.parkedCars) return;
    for (const p of track.crushables) {
      const t = age[p.id]!;
      if (t >= 0) { this.recover(p.id, p.s, t, cars, dt); continue; }
      for (const c of cars) if (this.hits(c, p.s, p.d)) { this.smash(c, p.id, p.s, p.d, push); break; }
    }
  }

  private recover(id: number, s: number, t: number, cars: readonly SimCar[], dt: number): void {
    const { track, age } = this, L = track.length;
    if (t < RESTORE_AFTER) { age[id] = t + dt; track.crushed[id] = Math.min(1, track.crushed[id]! + dt / CRUSH_SECONDS); return; }
    if (cars.some((c) => Math.abs(mod(c.state.s - s + L / 2, L) - L / 2) < RESTORE_CLEAR)) return;
    track.crushed[id] = Math.max(0, track.crushed[id]! - dt / RESTORE_SECONDS);
    if (track.crushed[id]! <= 0) age[id] = -1;
  }

  private hits(c: SimCar, s: number, d: number): boolean {
    const car = c.state, L = this.track.length, V = c.phys.v;
    const ds = mod(car.s - s + L / 2, L) - L / 2;
    if (Math.abs(ds) > V.halfLength + PARKED_LENGTH || Math.abs(car.d - d) > V.halfWidth + PARKED_WIDTH || Math.abs(car.speed) < 2) return false;
    // A wheel has to be on it, not flying over it.
    const pt = this.track.pointAt(s, d), nx = -pt.tz, nz = pt.tx;
    for (let i = 0; i < 4; i++) {
      const w = car.wheels[i]!, x = w.x - pt.x, z = w.z - pt.z;
      if (c.phys.spring[i]! > 0 && Math.abs(x * pt.tx + z * pt.tz) < PARKED_LENGTH && Math.abs(x * nx + z * nz) < PARKED_WIDTH) return true;
    }
    return false;
  }

  private smash(c: SimCar, id: number, s: number, d: number, push: Push): void {
    this.age[id] = 0;
    const pt = this.track.pointAt(s, d);
    c.state.smashed++;
    c.state.boost = Math.min(1, c.state.boost + SMASH_BOOST);
    push({ type: 'smash', car: c.state.id, id, x: pt.x, y: pt.y + 0.6, z: pt.z });
  }
}

/** Shortest flight that counts as a jump, seconds, and the boost it earns. */
export const JUMP_SECONDS = 0.5;
export const jumpBoost = (seconds: number): number => Math.min(0.2, seconds * 0.12);

/**
 * Computer drivers keep their grip in drift modes and wear the slide as a pose, so
 * they stay on the road and still look right. Returns the body angle to add to the yaw.
 */
export function driftPose(car: CarState, track: Track, current: number, skill: number, dt: number): number {
  const ahead = car.s + car.speed * 0.45, k = track.sample(track.curvature, ahead) * 0.6 + track.sample(track.curvature, car.s) * 0.4;
  const target = -Math.sign(k) * smoothstep(1 / 260, 1 / 60, Math.abs(k)) * smoothstep(8, 16, car.speed) * (0.42 + 0.26 * skill);
  return damp(current, target, 2.6, dt);
}
