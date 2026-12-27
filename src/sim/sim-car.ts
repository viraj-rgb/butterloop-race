import type { Track } from '../core/track.ts';
import { type CarId, CARS } from '../core/cars.ts';
import type { CarState, WheelState } from '../core/types.ts';
import { type AirBook, clearAir, newAirBook } from './air.ts';
import { newPhysState, placeBody, type PhysState } from './body.ts';
import { gearFor, newPowertrain, rpmAt } from './powertrain.ts';
import { newRaceBook, type RaceBook } from './race-book.ts';
import { type DriftBook, newDriftBook } from './rules.ts';
import { SPECS, type VehicleSpec } from './specs.ts';

/** Everything the simulation keeps for one car. */

export interface Pose { x: number; y: number; z: number; yaw: number; pitch: number; roll: number }

export interface SimCar {
  state: CarState;
  phys: PhysState;
  race: RaceBook;
  prev: Pose;
  /** Clock of the last impact / scrape event, for rate limiting. */
  lastImpact: number;
  lastScrape: number;
  /** Last place the car was known to be sane, for NaN recovery. */
  safeS: number;
  safeD: number;
  drift: DriftBook;
  /** Extra body angle worn by computer drivers in drift modes, radians. */
  pose: number;
  /** False while others drive through it: its driver has gone quiet. */
  solid: boolean;
  /** Off the road for good: the driver of an online race has left. */
  away: boolean;
  air: AirBook;
}

const newWheel = (): WheelState => ({ travel: 0, spin: 0, spinSpeed: 0, slide: 0, surface: 'road', x: 0, y: 0, z: 0 });

export function newCarState(id: number, name: string, isPlayer: boolean, colour: number, car: CarId = 'sports'): CarState {
  return {
    id, name, isPlayer, colour, car,
    x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, vx: 0, vy: 0, vz: 0, yawRate: 0,
    speed: 0, lateralSpeed: 0, steerAngle: 0, throttle: 0, brake: 0, handbrake: false,
    rpm: CARS[car].idleRpm, gear: 1, shifting: false, boost: 0, boosting: false, drifting: false, draft: 0, dirtyAir: 0, sling: 0,
    airborne: false, wheels: [newWheel(), newWheel(), newWheel(), newWheel()],
    s: 0, d: 0, lap: 0, progress: 0, place: 1, finished: false, finishTime: 0, lapTimes: [], lapTime: 0, wrongWay: false,
    score: 0, chain: { points: 0, multiplier: 1, hold: 0, angle: 0 }, smashed: 0, soot: 0,
  };
}

export function newSimCar(state: CarState, spec: VehicleSpec = SPECS[state.car]): SimCar {
  return {
    state, phys: newPhysState(spec), race: newRaceBook(),
    prev: { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0 },
    lastImpact: -1, lastScrape: -1, safeS: 0, safeD: 0, drift: newDriftBook(), pose: 0, solid: true, away: false, air: newAirBook(),
  };
}

/** Copy physics into the public CarState (positions, angles, wheels). */
export function syncState(c: SimCar, dt: number): void {
  const car = c.state, p = c.phys, V = p.v, yaw = p.yaw + c.pose;
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  const rx = -fz, rz = fx;
  car.x = p.cx + fx * V.centreAhead;
  car.z = p.cz + fz * V.centreAhead;
  car.y = p.y + V.centreAhead * p.pitch;
  car.yaw = yaw; car.pitch = p.pitch; car.roll = p.roll;
  car.vx = p.vx; car.vy = p.vy; car.vz = p.vz; car.yawRate = p.yawRate;
  car.speed = p.vx * fx + p.vz * fz;
  car.lateralSpeed = p.vx * rx + p.vz * rz;
  car.airborne = p.contacts === 0;
  if (c.pose !== 0) wearSlide(c);
  for (let i = 0; i < 4; i++) {
    const w = car.wheels[i]!;
    const a = V.wheelFwd[i]!, b = V.wheelRight[i]!;
    w.x = p.cx + fx * a + rx * b;
    w.z = p.cz + fz * a + rz * b;
    w.y = p.ground[i]!;
    const lim = V.travelLimit;
    w.travel = Math.max(-lim, Math.min(lim, p.comp[i]!));
    w.surface = p.spring[i]! > 0 ? p.surf[i]! : 'air';
    if (p.spring[i]! <= 0) w.slide = 0;
    w.spin = (w.spin + w.spinSpeed * dt) % (Math.PI * 2);
  }
}

/** Wheels, steering and flags that go with a worn slide. */
function wearSlide(c: SimCar): void {
  const car = c.state, a = Math.abs(c.pose), lock = c.phys.v.steerLock;
  car.steerAngle = Math.max(-lock, Math.min(lock, car.steerAngle + c.pose * 0.9));
  car.drifting = a > 0.15 && car.speed > 9 && !car.airborne;
  if (a > 0.1) for (let i = 2; i < 4; i++) car.wheels[i]!.slide = Math.max(car.wheels[i]!.slide, Math.min(1, (a - 0.1) * 2.4));
}

/** Put a car on the road at (s, d), facing along the lap, at `speed`. */
export function placeCar(c: SimCar, track: Track, s: number, d: number, speed: number): void {
  const p = c.phys;
  c.pose = 0; clearAir(c);
  placeBody(p, track, s, d, speed);
  p.pt = newPowertrain(p.v);
  p.pt.gear = p.pt.targetGear = gearFor(p.v, speed);
  p.pt.rpm = Math.max(p.v.engine.idleRpm, rpmAt(p.v, speed, p.pt.gear));
  c.state.s = s; c.state.d = d;
  c.state.boosting = false; c.state.drifting = false;
  for (const w of c.state.wheels) { w.slide = 0; w.spinSpeed = speed / p.v.radiusRear; }
  syncState(c, 0);
  c.prev.x = c.state.x; c.prev.y = c.state.y; c.prev.z = c.state.z;
  c.prev.yaw = c.state.yaw; c.prev.pitch = c.state.pitch; c.prev.roll = c.state.roll;
  c.safeS = s; c.safeD = d;
}

export function savePose(c: SimCar): void {
  const s = c.state, q = c.prev;
  q.x = s.x; q.y = s.y; q.z = s.z; q.yaw = s.yaw; q.pitch = s.pitch; q.roll = s.roll;
}

const FINITE_KEYS = ['cx', 'cz', 'vx', 'vz', 'yaw', 'yawRate', 'y', 'vy', 'pitch', 'pitchRate', 'roll', 'rollRate', 'steer'] as const;

export function physIsFinite(p: PhysState): boolean {
  for (const k of FINITE_KEYS) if (!Number.isFinite(p[k])) return false;
  for (let i = 0; i < 4; i++) if (!Number.isFinite(p.comp[i]!) || !Number.isFinite(p.load[i]!)) return false;
  return Number.isFinite(p.pt.rpm);
}
