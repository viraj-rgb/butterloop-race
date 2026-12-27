import { clamp, lerp, smoothstep } from '../core/math.ts';
import type { Track } from '../core/track.ts';
import type { CarState, ControlInput } from '../core/types.ts';
import { integrateBody, sampleGround, springForces, tyreLoads, type PhysState } from './body.ts';
import { G, type VehicleSpec } from './specs.ts';
import { selectDirection, stepPowertrain, type DriveResult, type Pedals, type PowertrainEvents } from './powertrain.ts';
import { frictionFor, newTyreOut, slipAngle, slipCurve, tyreForce } from './tyre.ts';

/**
 * Planar rigid-body vehicle: (x, z, yaw) with per-wheel tyre forces, aero,
 * slope gravity and boost. The vertical model lives in body.ts.
 */

export interface VehicleEvents extends PowertrainEvents {
  land(force: number, seconds: number, speed: number): void;
}

export interface VehicleContext {
  track: Track;
  dt: number;
  assist: boolean;
  /** Countdown: brakes held, clutch open. */
  held: boolean;
  rnd: () => number;
  events: VehicleEvents;
}

const tyre = newTyreOut();
const pedals: Pedals = { drive: 0, brake: 0 };
const drive: DriveResult = { force: 0, delivered: 0 };
const TC_RESERVE = 0.8;
const TC_LONG = 0.94;
/** Wheelspin allowed in a drift, share of grip. */
const DRIFT_TC = 1.1;
/** Launch control: less longitudinal slip from a standstill. */
const TC_LAUNCH = 0.66;
const ABS_RESERVE = 0.45;
const ABS_RESERVE_REAR = 0.75;
const DRIFT_SLIP = 0.17;
/** How much faster than the road a spinning tyre turns on the drag strip, m/s at its tread. */
const STRIP_SPIN_SPEED = 17;
/** The stability torques below were tuned on the sports car. */
const REF_YAW_INERTIA = 1750;
/** Speeds over which the tyres of a car with `wheelspin` find their grip, m/s. */
const SPIN_ENDS = [6, 34] as const;
/** Speeds between which a light tail lifts, m/s, and how strongly the air then pushes the nose about, rad/s2. */
const TAIL_LIFTS = [72, 105] as const, TAIL_GUST = 0.16;
const STABILITY_SLIP = 0.55;
const ASSIST_STABILITY_SLIP = 0.4;

/** Largest front wheel angle at a forward speed: wide at parking speed, a little past peak slip at speed. */
export function maxSteerAngle(V: VehicleSpec, speed: number): number {
  const u2 = Math.max(speed * speed, 1);
  return Math.min(V.steerLock, Math.atan((V.wheelbase * V.steerRefAccel) / u2) + V.steerRefSlip);
}

function updateSteering(p: PhysState, car: CarState, input: number, u: number, v: number, ctx: VehicleContext): void {
  const V = p.v;
  const target = clamp(Number.isFinite(input) ? input : 0, -1, 1);
  const s = p.steer;
  const turningIn = Math.abs(target) > Math.abs(s) && (s === 0 || Math.sign(target) === Math.sign(s));
  const inRate = V.steerInRate * (1 - 0.4 * smoothstep(20, 70, Math.abs(u)));
  const rate = (turningIn ? inRate : V.steerOutRate) * ctx.dt;
  p.steer = s + clamp(target - s, -rate, rate);
  const beta = Math.atan2(v, Math.max(Math.abs(u), 2));
  p.bodySlip = beta;
  const help = u > 0 ? (ctx.assist ? 0.75 : V.counterSteer) * smoothstep(3, 10, u) : 0;
  car.steerAngle = clamp(p.steer * maxSteerAngle(V, u) + help * clamp(beta, -0.7, 0.7), -V.steerLock, V.steerLock);
}

interface Totals { fx: number; fy: number; mz: number; spin: number }
const tot: Totals = { fx: 0, fy: 0, mz: 0, spin: 0 };

/** Tyre forces for the four wheels, accumulated in the car frame about the CG. */
function wheelForces(p: PhysState, car: CarState, u: number, v: number, driveForce: number, brake: number, handbrake: boolean): void {
  const V = p.v;
  tot.fx = 0; tot.fy = 0; tot.mz = 0; tot.spin = 0;
  const w = p.yawRate;
  const lift = V.lightTail ? smoothstep(TAIL_LIFTS[0], TAIL_LIFTS[1], u) : 0;
  const delta = car.steerAngle, cd = Math.cos(delta), sd = Math.sin(delta);
  for (let i = 0; i < 4; i++) {
    const wheel = car.wheels[i]!;
    const a = V.wheelFwd[i]!, b = V.wheelRight[i]!, front = i < 2;
    const ui = u + w * b, vi = v - w * a;
    const c = front ? cd : 1, sn = front ? sd : 0;
    const ul = ui * c + vi * sn, vl = -ui * sn + vi * c;
    const load = p.load[i]!;
    wheel.spinSpeed = ul / (front ? V.radiusFront : V.radiusRear);
    if (load <= 0) { wheel.slide = 0; continue; }
    const grip = p.grip[i]! * (front ? p.air.front : p.driftMode ? V.rearGrip * V.driftRearGrip : V.lightTail ? V.rearGrip * (1 - V.lightTail * lift) : V.rearGrip);
    const cap = frictionFor(V, load, grip) * load;
    const peak = front ? V.peakSlipFront : V.peakSlipRear;
    const latN = slipCurve(V, slipAngle(V, ul, vl), peak);
    const roll = smoothstep(0, 1, Math.abs(ul)) * Math.sign(ul);
    let req = -roll * (brake * V.brakeForce * (front ? V.brakeFront : 1 - V.brakeFront) * 0.5 + load * (V.rollingResistance + p.drag[i]!));
    const share = front ? V.driveFront : 1 - V.driveFront, driven = share > 0;
    req += driveForce * share * 0.5;
    if (!front && handbrake) req -= roll * V.handbrakeForce * 0.5;
    const lockedRear = handbrake && !front, strip = p.strip;
    if (req * ul > 0 && driven) {
      // Traction control: keep part of the side grip the tyre is using.
      const long = TC_LAUNCH + (TC_LONG - TC_LAUNCH) * smoothstep(6, 26, Math.abs(ul));
      const tcLimit = p.driftMode && !front ? cap * (DRIFT_TC - 0.25 * smoothstep(0.35, 0.7, Math.abs(p.rearSlip))) : cap * Math.sqrt(Math.max(0, long * long - (TC_RESERVE * latN) ** 2));
      const limit = strip ? tcLimit * strip.bite : V.wheelspin && !p.driftMode ? tcLimit * lerp(V.wheelspin, 1, smoothstep(SPIN_ENDS[0], SPIN_ENDS[1], Math.abs(ul))) : tcLimit;
      if (Math.abs(req) > limit) req = Math.sign(req) * limit;
    } else if (!lockedRear) {
      // ABS (also covers engine braking on the rear axle).
      const reserve = front ? ABS_RESERVE : ABS_RESERVE_REAR;
      const absLimit = cap * Math.sqrt(Math.max(0, 0.97 * 0.97 - (reserve * latN) ** 2));
      if (Math.abs(req) > absLimit) req = Math.sign(req) * absLimit;
    }
    tyreForce(tyre, V, ul, vl, load, grip, peak, req);
    wheel.slide = tyre.slide;
    if (tyre.saturated && driven) {
      tot.spin += 0.5;
      if (handbrake || req * ul < 0) wheel.spinSpeed = 0;
      else wheel.spinSpeed += Math.sign(req) * 25;
    }
    if (strip) {
      const loose = front ? (driven ? strip.spin : 0) : Math.max(strip.spin, strip.burn);
      if (loose > 0) { wheel.slide = Math.max(wheel.slide, loose); wheel.spinSpeed += loose * STRIP_SPIN_SPEED / (front ? V.radiusFront : V.radiusRear); }
    }
    const fx = tyre.fx * c - tyre.fy * sn, fy = tyre.fx * sn + tyre.fy * c;
    tot.fx += fx; tot.fy += fy;
    tot.mz += b * fx - a * fy;
  }
}

/**
 * Built-in mild stability control. Outside a drift it starts at a modest body
 * slip; in a drift (handbrake or deliberate counter-steer) it only stops a
 * spin. Either way it is a yaw torque that rotates the nose back toward the
 * velocity and damps yaw that grows the slip.
 */
function stabilityTorque(p: PhysState, u: number, assist: boolean): number {
  if (u < 5) return 0;
  const lim = p.driftMode ? (assist ? ASSIST_STABILITY_SLIP : STABILITY_SLIP) : assist ? 0.1 : 0.17;
  const gain = p.driftMode ? 26000 : 30000;
  const beta = p.bodySlip;
  const excess = beta - clamp(beta, -lim, lim);
  if (excess === 0) return 0;
  const growing = Math.sign(excess) === Math.sign(p.yawRate) ? -p.yawRate * 4000 : 0;
  return (-excess * gain * smoothstep(5, 12, u) + growing) * p.v.stability * (p.v.yawInertia / REF_YAW_INERTIA);
}

function updateDriftMode(p: PhysState, car: CarState, input: ControlInput, u: number, dt: number): void {
  p.sinceHandbrake = input.handbrake ? 0 : p.sinceHandbrake + dt;
  const rearV = car.lateralSpeed + p.yawRate * p.v.cgToRear;
  p.rearSlip = Math.atan2(rearV, Math.max(Math.abs(u), 3));
  const slip = Math.abs(p.rearSlip);
  const counter = input.steer * p.rearSlip > 0 && Math.abs(input.steer) > 0.2;
  const start = p.sinceHandbrake < 0.5 || (counter && slip > 0.25 && input.throttle > 0.5);
  // A drift ends when the driver straightens up or lifts for a moment, or the slide is gone.
  const quiet = Math.abs(input.steer) < 0.1 || input.throttle < 0.15;
  p.driftQuiet = quiet ? p.driftQuiet + dt : 0;
  const keep = p.driftMode && slip > 0.1 && p.driftQuiet < 0.4;
  p.driftMode = u > 6 && (start || keep);
  car.drifting = u > 10 && p.contacts >= 3 && slip > DRIFT_SLIP;
}

/** One fixed step of the car. `input` is the driver's (or AI's) raw input. */
export function stepVehicle(car: CarState, p: PhysState, input: ControlInput, ctx: VehicleContext): void {
  const dt = ctx.dt, V = p.v;
  const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
  const rx = -fz, rz = fx;
  const u = p.vx * fx + p.vz * fz, v = p.vx * rx + p.vz * rz;
  car.speed = u; car.lateralSpeed = v;

  updateSteering(p, car, input.steer, u, v, ctx);
  updateDriftMode(p, car, input, u, dt);
  sampleGround(p, ctx.track, car.s, car.d);
  springForces(p, dt);
  tyreLoads(p);

  const throttle = Number.isFinite(input.throttle) ? clamp(input.throttle, 0, 1) : 0;
  const brakeIn = Number.isFinite(input.brake) ? clamp(input.brake, 0, 1) : 0;
  // Held on the grid the box stays in neutral; otherwise pick forward or reverse.
  const held = ctx.held || (p.strip !== null && p.strip.held);
  if (!held) selectDirection(p.pt, u, throttle, brakeIn, dt, pedals);
  let drivePedal = held ? throttle : pedals.drive;
  const brakePedal = held ? 1 : pedals.brake;
  if (ctx.assist && !p.driftMode && Math.abs(p.bodySlip) > 0.14 && u > 10) drivePedal *= 0.55;
  stepPowertrain(V, p.pt, u, drivePedal, brakePedal, p.spin, held, dt, ctx.events, ctx.rnd, drive);
  if (p.strip) drive.force *= p.strip.power;
  wheelForces(p, car, u, v, drive.force, brakePedal, input.handbrake && !held);
  p.spin += (tot.spin - p.spin) * Math.min(1, dt * 12);

  car.throttle = drive.delivered; car.brake = brakePedal; car.handbrake = input.handbrake;
  car.rpm = p.pt.rpm; car.gear = p.pt.gear; car.shifting = p.pt.shiftTimer > 0;

  // Aero, boost and slope gravity.
  const vel = Math.hypot(p.vx, p.vz);
  const dragK = V.drag * (1 - p.air.relief);
  let wx = rx * tot.fy + fx * tot.fx, wz = rz * tot.fy + fz * tot.fx;
  wx -= dragK * vel * p.vx; wz -= dragK * vel * p.vz;
  const downforce = V.downforce * u * Math.abs(u) * (u > 0 ? 1 : 0.3);
  if (car.boosting) {
    const thrust = Math.min(V.boostMaxForce, V.boostPower / Math.max(Math.abs(u), 1));
    wx += fx * thrust; wz += fz * thrust;
  }
  if (p.air.side !== 0) { wx += rx * V.mass * p.air.side; wz += rz * V.mass * p.air.side; }
  const g = p.ground;
  const gradeF = ((g[0]! + g[1]!) - (g[2]! + g[3]!)) / (2 * V.wheelbase);
  const gradeR = ((g[1]! + g[3]!) - (g[0]! + g[2]!)) / (4 * V.trackHalf);
  const onGround = p.contacts / 4;
  wx -= V.mass * G * onGround * (gradeF * fx + gradeR * rx);
  wz -= V.mass * G * onGround * (gradeF * fz + gradeR * rz);

  let mz = tot.mz + stabilityTorque(p, u, ctx.assist);
  if (V.lightTail) mz += V.yawInertia * TAIL_GUST * smoothstep(TAIL_LIFTS[0], TAIL_LIFTS[1], u) * (Math.sin(car.s * 0.031) + Math.sin(car.s * 0.0713 + 1.3)) * 0.5;
  p.vx += (wx / V.mass) * dt;
  p.vz += (wz / V.mass) * dt;
  p.yawRate += (mz / V.yawInertia) * dt;
  p.ax = tot.fx / V.mass; p.ay = tot.fy / V.mass;
  holdAtRest(p, car, drivePedal, brakePedal, input.handbrake, held);
  p.cx += p.vx * dt; p.cz += p.vz * dt;
  p.yaw += p.yawRate * dt;

  const wasAir = p.airTime, fall = p.vy;
  integrateBody(p, tot.fx, tot.fy, downforce, dt);
  if (p.contacts === 0) p.airTime += dt;
  else {
    if (wasAir > 0.12) ctx.events.land(Math.abs(fall), wasAir, vel);
    p.airTime = 0;
  }
}

/** Static friction: a car at walking pace with no drive comes to a dead stop and stays there. */
function holdAtRest(p: PhysState, car: CarState, drivePedal: number, brakePedal: number, handbrake: boolean, held: boolean): void {
  if (p.contacts < 3) return;
  const slow = p.vx * p.vx + p.vz * p.vz < 0.09 && Math.abs(p.yawRate) < 0.25;
  const wantsHold = held || drivePedal < 0.02 || brakePedal > 0.1 || handbrake;
  if (slow && wantsHold && !(p.pt.gear === -1 && drivePedal > 0.02)) {
    p.vx = 0; p.vz = 0; p.yawRate = 0;
    car.speed = 0; car.lateralSpeed = 0;
  }
}
