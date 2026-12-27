import { clamp, wrapAngle } from '../core/math.ts';
import type { Track } from '../core/track.ts';
import type { SurfaceKind } from '../core/types.ts';
import { newPowertrain, type Powertrain } from './powertrain.ts';
import { type AirLoad, loneAir } from './air.ts';
import { G, type VehicleSpec } from './specs.ts';

/**
 * Internal physics state of one car, plus the vertical (suspension) model:
 * a sprung body with heave, pitch and roll on four spring/damper corners that
 * ride on track.surfaceHeight. Wheel order: FL, FR, RL, RR.
 */

const MAX_COMPRESSION_RATE = 4;

export interface PhysState {
  readonly v: VehicleSpec;
  /** Centre of mass in the ground plane, and its velocity. */
  cx: number; cz: number; vx: number; vz: number;
  yaw: number; yawRate: number;
  /** Body reference height (ground under the car at rest), heave velocity, absolute pitch and roll. */
  y: number; vy: number; pitch: number; pitchRate: number; roll: number; rollRate: number;
  /** Smoothed steering input, -1..1. */
  steer: number;
  ground: Float64Array; comp: Float64Array; spring: Float64Array; load: Float64Array;
  grip: Float64Array; drag: Float64Array;
  surf: SurfaceKind[];
  contacts: number;
  /** Car-frame acceleration of the last step, for load transfer. */
  ax: number; ay: number;
  airTime: number;
  pt: Powertrain;
  /** Seconds since the handbrake was last held. */
  sinceHandbrake: number;
  driftMode: boolean;
  /** Seconds the driver has been straight or off the throttle during a drift. */
  driftQuiet: number;
  rearSlip: number;
  bodySlip: number;
  spin: number;
  /** What other cars do to the air around this one. */
  readonly air: AirLoad;
  /** Only on the drag strip: what the launch does to this car. */
  strip: StripGrip | null;
}

/** The drag strip's hold on a car. `burn` spins the rear tyres while the car stands still. */
export interface StripGrip { held: boolean; bite: number; power: number; spin: number; burn: number }

export function newPhysState(v: VehicleSpec): PhysState {
  return {
    v,
    cx: 0, cz: 0, vx: 0, vz: 0, yaw: 0, yawRate: 0,
    y: 0, vy: 0, pitch: 0, pitchRate: 0, roll: 0, rollRate: 0, steer: 0,
    ground: new Float64Array(4), comp: new Float64Array(4), spring: new Float64Array(4), load: new Float64Array(4),
    grip: new Float64Array(4).fill(1), drag: new Float64Array(4),
    surf: ['road', 'road', 'road', 'road'], contacts: 4, ax: 0, ay: 0, airTime: 0,
    pt: newPowertrain(v), sinceHandbrake: 99, driftMode: false, driftQuiet: 0, rearSlip: 0, bodySlip: 0, spin: 0, air: loneAir(), strip: null,
  };
}

/**
 * Sample ground height and surface under each wheel. The wheel's (s, d) is
 * derived from the car centre's (s, d) and the wheel's offset in the road frame.
 */
export function sampleGround(p: PhysState, track: Track, s: number, d: number): void {
  const V = p.v;
  const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
  const rx = -fz, rz = fx;
  let tx = track.sample(track.tx, s), tz = track.sample(track.tz, s);
  const tl = Math.hypot(tx, tz) || 1;
  tx /= tl; tz /= tl;
  const nx = -tz, nz = tx;
  const k = track.sample(track.curvature, s);
  const arc = 1 / clamp(1 - k * d, 0.3, 3);
  for (let i = 0; i < 4; i++) {
    const a = V.wheelFwd[i]! - V.centreAhead, b = V.wheelRight[i]!;
    const ox = fx * a + rx * b, oz = fz * a + rz * b;
    const ws = s + (ox * tx + oz * tz) * arc, wd = d + ox * nx + oz * nz;
    p.ground[i] = track.surfaceHeight(ws, wd);
    const kind = track.surfaceAt(ws, wd);
    p.surf[i] = kind;
    p.grip[i] = V.surfaceGrip[kind] * track.grip;
    p.drag[i] = V.surfaceDrag[kind];
  }
}

/** Most force a bump stop gives, in static wheel loads, and the share it returns while the wheel moves back out. */
const BUMP_STOP_LOADS = 14, BUMP_STOP_REBOUND = 0.15;

/** Spring, damper, anti-roll and bump-stop forces from the current body pose. */
export function springForces(p: PhysState, dt: number): void {
  const V = p.v;
  let contacts = 0;
  for (let i = 0; i < 4; i++) {
    const c = p.ground[i]! - (p.y + V.wheelFwd[i]! * p.pitch + V.wheelRight[i]! * p.roll);
    const rate = clamp((c - p.comp[i]!) / dt, -MAX_COMPRESSION_RATE, MAX_COMPRESSION_RATE);
    p.comp[i] = c;
    let f = V.staticLoad[i]! + V.spring[i]! * c + V.damper[i]! * rate;
    const over = c - V.bumpStart;
    // The stop is a stiff rubber block: capped, and it gives back little of what it takes, so nothing is catapulted.
    if (over > 0) f += Math.min(V.bumpStiffness * over * (1 + over / 0.02), BUMP_STOP_LOADS * V.staticLoad[i]!) * (rate < 0 ? BUMP_STOP_REBOUND : 1);
    p.spring[i] = f;
  }
  const arbF = V.antiRollFront * (p.comp[0]! - p.comp[1]!);
  const arbR = V.antiRollRear * (p.comp[2]! - p.comp[3]!);
  p.spring[0] = p.spring[0]! + arbF; p.spring[1] = p.spring[1]! - arbF;
  p.spring[2] = p.spring[2]! + arbR; p.spring[3] = p.spring[3]! - arbR;
  for (let i = 0; i < 4; i++) {
    if (p.spring[i]! <= 0 || p.comp[i]! < -V.droop) p.spring[i] = 0;
    else contacts++;
  }
  p.contacts = contacts;
}

/** Tyre loads: spring force plus the instantaneous (geometric) share of load transfer. */
export function tyreLoads(p: PhysState): void {
  const V = p.v;
  const geo = V.geometricTransfer * V.mass * V.cgHeight;
  const long = (geo * p.ax) / V.wheelbase / 2;
  const lat = (geo * p.ay) / (2 * V.trackHalf);
  const latF = lat * 0.55, latR = lat * 0.45;
  for (let i = 0; i < 4; i++) {
    if (p.spring[i]! <= 0) { p.load[i] = 0; continue; }
    const front = i < 2, left = (i & 1) === 0;
    const dl = (front ? -long : long) + (left ? 1 : -1) * (front ? latF : latR);
    p.load[i] = Math.max(0, p.spring[i]! + dl);
  }
}

/**
 * Integrate heave, pitch and roll. fx/fy are the car-frame tyre force totals,
 * which pitch and roll the body through the elastic share of load transfer.
 */
export function integrateBody(p: PhysState, fx: number, fy: number, downforce: number, dt: number): void {
  const V = p.v;
  let fz = -V.mass * G - downforce, mp = 0, mr = 0;
  for (let i = 0; i < 4; i++) {
    const f = p.spring[i]!;
    fz += f;
    mp += V.wheelFwd[i]! * f;
    mr += V.wheelRight[i]! * f;
  }
  const elastic = (1 - V.geometricTransfer) * V.cgHeight;
  mp += fx * elastic;
  mr += fy * elastic;
  p.vy += (fz / V.mass) * dt;
  p.pitchRate += (mp / V.pitchInertia) * dt;
  p.rollRate += (mr / V.rollInertia) * dt;
  p.y += p.vy * dt;
  p.pitch += p.pitchRate * dt;
  p.roll += p.rollRate * dt;
  limitBody(p);
}

/** The body never leaves a small cone around the road plane and never sinks into the road. */
function limitBody(p: PhysState): void {
  const V = p.v;
  const g = p.ground;
  const roadPitch = ((g[0]! + g[1]!) - (g[2]! + g[3]!)) / (2 * V.wheelbase);
  const roadRoll = ((g[1]! + g[3]!) - (g[0]! + g[2]!)) / (4 * V.trackHalf);
  // In the air the car keeps the attitude it left the ramp with; the road only takes over near the ground.
  const clear = p.y - (g[0]! + g[1]! + g[2]! + g[3]!) / 4;
  const lim = V.maxBodyAngle + clamp((clear - V.travelLimit) * 0.5, 0, 0.6);
  if (p.pitch > roadPitch + lim) { p.pitch = roadPitch + lim; p.pitchRate = Math.min(p.pitchRate, 0); }
  if (p.pitch < roadPitch - lim) { p.pitch = roadPitch - lim; p.pitchRate = Math.max(p.pitchRate, 0); }
  if (p.roll > roadRoll + lim) { p.roll = roadRoll + lim; p.rollRate = Math.min(p.rollRate, 0); }
  if (p.roll < roadRoll - lim) { p.roll = roadRoll - lim; p.rollRate = Math.max(p.rollRate, 0); }
  let worst = 0;
  for (let i = 0; i < 4; i++) {
    const c = g[i]! - (p.y + V.wheelFwd[i]! * p.pitch + V.wheelRight[i]! * p.roll);
    worst = Math.max(worst, c - V.maxCompression);
  }
  if (worst > 0) {
    p.y += worst;
    p.vy = Math.max(p.vy, 0);
  }
}

/** Put the body at rest on the road at (s, d) facing along the lap. */
export function placeBody(p: PhysState, track: Track, s: number, d: number, speed: number, yawOffset = 0): void {
  const V = p.v;
  const pt = track.pointAt(s, d);
  // Keep yaw continuous: choose the branch nearest the current heading.
  const from = Number.isFinite(p.yaw) ? p.yaw : 0, yaw = from + wrapAngle(Math.atan2(-pt.tx, -pt.tz) + yawOffset - from);
  p.yaw = yaw; p.yawRate = 0;
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  p.cx = pt.x - fx * V.centreAhead;
  p.cz = pt.z - fz * V.centreAhead;
  p.vx = fx * speed; p.vz = fz * speed;
  sampleGround(p, track, s, d);
  const g = p.ground;
  p.y = (g[0]! + g[1]! + g[2]! + g[3]!) / 4;
  p.pitch = ((g[0]! + g[1]!) - (g[2]! + g[3]!)) / (2 * V.wheelbase);
  p.roll = ((g[1]! + g[3]!) - (g[0]! + g[2]!)) / (4 * V.trackHalf);
  const grade = (track.surfaceHeight(s + 1, d) - track.surfaceHeight(s - 1, d)) / 2;
  p.vy = grade * speed; p.pitchRate = 0; p.rollRate = 0;
  for (let i = 0; i < 4; i++) p.comp[i] = g[i]! - (p.y + V.wheelFwd[i]! * p.pitch + V.wheelRight[i]! * p.roll);
  p.steer = 0; p.ax = 0; p.ay = 0; p.airTime = 0; p.spin = 0; p.rearSlip = 0; p.bodySlip = 0; p.driftQuiet = 0; p.driftMode = false; p.sinceHandbrake = 99;
}
