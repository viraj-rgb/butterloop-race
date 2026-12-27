import type { CarId } from '../core/cars.ts';
import { mod, wrapAngle } from '../core/math.ts';
import type { Track } from '../core/track.ts';
import type { ControlInput } from '../core/types.ts';
import type { CarShot } from '../net/car-wire.ts';
import { placeCar, type SimCar, syncState } from './sim-car.ts';

/**
 * Cars driven by people on other devices. Each one runs the full physics here from the pedals its driver
 * reported, so wheels, smoke, sound and suspension are right, and is pulled gently to where it was reported.
 */

export interface RemoteDriver { readonly id: number; readonly name: string; readonly car: CarId; readonly colour: number; readonly slot: number }
/** Everybody in an online race, seen from this device. */
export interface OnlineField { readonly slot: number; readonly seed: number; readonly others: readonly RemoteDriver[] }

/** Longest stretch a report is carried forward, seconds. Beyond this it is a guess. */
const REACH = 0.45;
/** Silence after which the car brakes to a stop and can no longer be hit. */
const SILENT = 1.3;
/** Metres out of place that no pull can hide. */
const JUMP = 11, JUMP_UP = 7;
const PULL = 5, PULL_SPEED = 9, PULL_TURN = 8;

export class RemoteCar {
  readonly driver: RemoteDriver;
  private shot: CarShot | null = null;
  constructor(driver: RemoteDriver) { this.driver = driver; }

  /** Reports can arrive out of order; only news counts. */
  take(shot: CarShot): void { if (!this.shot || shot.clock > this.shot.clock) this.shot = shot; }
  get lap(): number { return this.shot?.lap ?? 0; }

  /** The pedals for this step. */
  drive(clock: number, racing: boolean, out: ControlInput): void {
    const s = this.shot, live = racing && s !== null && clock - s.clock < SILENT;
    out.steer = live ? s.steer : 0; out.throttle = live ? s.throttle : 0; out.brake = live ? s.brake : racing ? 0.8 : 0; out.handbrake = live && s.handbrake; out.boost = live && s.boosting;
  }

  /** Moves the car towards its report. Call before the physics of a step. */
  guide(c: SimCar, track: Track, clock: number, dt: number): void {
    const s = this.shot; if (!s) return;
    const age = clock - s.clock; c.solid = age < SILENT;
    c.state.boost = s.boosting ? Math.max(0.1, s.boost) : s.boost; c.state.score = s.score; c.state.lap = s.lap; c.race.started = s.raw >= 0;
    if (!c.solid) return;
    const t = Math.min(REACH, Math.max(0, age)), p = c.phys, turn = s.yawRate * t, half = turn / 2;
    // Along the arc the car was on: the mean velocity points half the turn ahead.
    const cos = Math.cos(half), sin = Math.sin(half), x = s.x + (s.vx * cos + s.vz * sin) * t, z = s.z + (s.vz * cos - s.vx * sin) * t;
    const c2 = Math.cos(turn), s2 = Math.sin(turn), vx = s.vx * c2 + s.vz * s2, vz = s.vz * c2 - s.vx * s2, yaw = s.yaw + turn;
    const ex = x - p.cx, ez = z - p.cz, ey = s.y - p.y;
    if (ex * ex + ez * ez > JUMP * JUMP || Math.abs(ey) > JUMP_UP) { this.jump(c, track, s, x, z, vx, vz, yaw); return; }
    const near = 1 - Math.exp(-dt * PULL), quick = 1 - Math.exp(-dt * PULL_SPEED), round = 1 - Math.exp(-dt * PULL_TURN);
    p.cx += ex * near; p.cz += ez * near; p.vx += (vx - p.vx) * quick; p.vz += (vz - p.vz) * quick;
    p.yaw += wrapAngle(yaw - p.yaw) * round; p.yawRate += (s.yawRate - p.yawRate) * round;
    if (Math.abs(ey) > 0.6) { p.y += ey * near; p.vy += (s.vy - p.vy) * near; }
    // Metres driven follow by themselves; a missed reset or a lost connection can leave them behind.
    const raw = s.raw + Math.hypot(s.vx, s.vz) * t; if (Math.abs(raw - c.race.raw) > 40) c.race.raw = raw;
  }

  private jump(c: SimCar, track: Track, s: CarShot, x: number, z: number, vx: number, vz: number, yaw: number): void {
    const at = track.project(x, z, mod(s.raw, track.length), 60), p = c.phys;
    placeCar(c, track, at.s, at.d, Math.hypot(vx, vz));
    p.cx = x; p.cz = z; p.vx = vx; p.vz = vz; p.yaw += wrapAngle(yaw - p.yaw); p.yawRate = s.yawRate; syncState(c, 0);
    const q = c.prev, n = c.state; q.x = n.x; q.y = n.y; q.z = n.z; q.yaw = n.yaw; q.pitch = n.pitch; q.roll = n.roll;
    c.race.raw = s.raw; c.race.lastS = at.s;
  }
}

/** This device's own car, ready to be sent. */
export function shotOf(c: SimCar, input: ControlInput, clock: number): CarShot {
  const p = c.phys, s = c.state;
  return { from: 0, clock, x: p.cx, y: p.y, z: p.cz, vx: p.vx, vy: p.vy, vz: p.vz, yaw: p.yaw, yawRate: p.yawRate, steer: input.steer, throttle: input.throttle, brake: input.brake, handbrake: input.handbrake, boosting: s.boosting, finished: s.finished, boost: s.boost, lap: s.lap, raw: c.race.raw, score: s.score };
}

/** Takes a car off the road: its driver is gone. */
export function sendAway(c: SimCar): void {
  c.solid = false; c.away = true; const s = c.state, down = s.y - 500;
  s.y = c.prev.y = down; s.vx = s.vy = s.vz = s.speed = 0; s.throttle = 0; s.boosting = s.drifting = false; for (const w of s.wheels) { w.slide = 0; w.y = down; w.surface = 'air'; }
}
