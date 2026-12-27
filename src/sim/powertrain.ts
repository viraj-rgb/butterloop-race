import { clamp, lerp, smoothstep } from '../core/math.ts';
import type { VehicleSpec } from './specs.ts';

/**
 * Engine and automatic gearbox. The engine speed follows the driven
 * wheels with clutch slip at launch, there is a rev limiter, and the gearbox
 * shifts with a short torque interruption. Force-based: the result is a
 * requested drive force, shared between the driven axles, which the tyres then limit.
 */

const RPM_PER_RADS = 60 / (2 * Math.PI);
const topGear = (V: VehicleSpec): number => V.engine.ratios.length - 1;
const SHIFT_LOCKOUT = 0.35;
/** Share of the redline an automatic cruises under. */
const CRUISE = 0.72;
const LIMITER_CUT = 0.05;
const REVERSE_ENGAGE = 0.25;
/** Spacing of EngineSpec.force, m/s. */
export const FORCE_STEP = 2;
/** Seconds a turbo takes to run down. */
const SPOOL_DOWN = 0.5;

export interface Powertrain {
  /** -1 reverse, 0 neutral, 1..6. */
  gear: number;
  targetGear: number;
  shiftTimer: number;
  lockout: number;
  rpm: number;
  limiter: number;
  reverseTimer: number;
  prevThrottle: number;
  /** Turbo pressure, 0..1. Only a car with a lag has to wait for it. */
  spool: number;
  /** Null for the car's own automatic. Set, the driver shifts by hand or a drag box shifts at its own pace. */
  hand: HandBox | null;
}

/** Shifting on the drag strip. */
export interface HandBox {
  /** The box still picks its gears by itself. */
  auto: boolean;
  /** The driver's wish, answered in the next step. */
  request: -1 | 0 | 1;
  /** Seconds the next upshift takes. */
  seconds: number;
  /** Seconds spent on the limiter in this gear. */
  onLimiter: number;
}

export interface PowertrainEvents {
  shift(gear: number, up: boolean): void;
  backfire(): void;
}

export const newPowertrain = (V: VehicleSpec): Powertrain => ({
  gear: 1, targetGear: 1, shiftTimer: 0, lockout: 0, rpm: V.engine.idleRpm, limiter: 0, reverseTimer: 0, prevThrottle: 0, spool: 0, hand: null,
});

/** Engine torque at full throttle, Nm. */
export function engineTorque(V: VehicleSpec, rpm: number): number {
  const t = V.engine.torque;
  if (rpm <= t[0]![0]) return t[0]![1];
  for (let i = 1; i < t.length; i++) {
    const a = t[i - 1]!, b = t[i]!;
    if (rpm <= b[0]) return lerp(a[1], b[1], (rpm - a[0]) / (b[0] - a[0]));
  }
  return t[t.length - 1]![1];
}

/** Drive force at the wheels from a table of force by speed. */
function tableForce(force: Float32Array, speed: number): number {
  const at = Math.min(Math.abs(speed) / FORCE_STEP, force.length - 1.001), i = Math.floor(at);
  return lerp(force[i]!, force[i + 1]!, at - i);
}

const ratioOf = (V: VehicleSpec, gear: number): number => V.engine.ratios[gear < 0 ? 0 : gear] ?? V.engine.ratios[1]!;

/** Engine rpm locked to a road speed (m/s) in a gear. */
export const rpmAt = (V: VehicleSpec, speed: number, gear: number): number =>
  (Math.abs(speed) / V.radiusRear) * ratioOf(V, gear) * RPM_PER_RADS;

/** The gear an automatic would hold at a road speed when cruising. */
export function gearFor(V: VehicleSpec, speed: number): number {
  const top = topGear(V);
  for (let g = 1; g < top; g++) if (rpmAt(V, speed, g) < CRUISE * V.engine.redlineRpm) return g;
  return top;
}

/** Best full-throttle drive force (N) at a road speed across forward gears: the car's traction-free capability. */
export function maxDriveForce(V: VehicleSpec, speed: number): number {
  const e = V.engine;
  if (e.force) return tableForce(e.force, speed);
  let best = 0;
  for (let g = 1; g <= topGear(V); g++) {
    const rpm = Math.max(rpmAt(V, speed, g), e.launchRpm);
    if (rpm > e.redlineRpm) continue;
    best = Math.max(best, (engineTorque(V, rpm) * ratioOf(V, g) * e.efficiency) / V.radiusRear);
  }
  return best;
}

function autoShift(V: VehicleSpec, pt: Powertrain, speed: number, throttle: number, brake: number, ev: PowertrainEvents, rnd: () => number): void {
  if (pt.gear < 1 || pt.shiftTimer > 0 || pt.lockout > 0) return;
  const e = V.engine, red = e.redlineRpm, rpm = rpmAt(V, speed, pt.gear);
  const up = red * lerp(0.65, 0.971, clamp((throttle - 0.2) / 0.7, 0, 1));
  if (pt.gear < topGear(V) && rpm >= up) {
    pt.targetGear = pt.gear + 1;
    pt.shiftTimer = pt.hand ? pt.hand.seconds : e.upshiftTime;
    pt.lockout = SHIFT_LOCKOUT;
    ev.shift(pt.targetGear, true);
    if (throttle > 0.8 && rpm > 0.814 * red && rnd() < 0.35) ev.backfire();
    return;
  }
  const down = red * lerp(0.314, 0.628, Math.max(throttle, brake * 0.9));
  if (pt.gear > 1 && rpm < down && rpmAt(V, speed, pt.gear - 1) < 0.895 * red) {
    pt.targetGear = pt.gear - 1;
    pt.shiftTimer = e.downshiftTime;
    pt.lockout = SHIFT_LOCKOUT * 0.6;
    ev.shift(pt.targetGear, false);
  }
}

/** Gears by hand: up whenever asked, down unless it would over-rev the engine. */
function handShift(V: VehicleSpec, pt: Powertrain, box: HandBox, speed: number, throttle: number, ev: PowertrainEvents, rnd: () => number): void {
  const wish = box.request; box.request = 0;
  if (wish === 0 || pt.gear < 1 || pt.shiftTimer > 0) return;
  const e = V.engine, next = pt.gear + wish;
  if (next < 1 || next > topGear(V) || (wish < 0 && rpmAt(V, speed, next) > e.redlineRpm)) return;
  if (wish > 0 && throttle > 0.8 && pt.rpm > 0.9 * e.redlineRpm && rnd() < 0.5) ev.backfire();
  pt.targetGear = next; pt.shiftTimer = wish > 0 ? box.seconds : e.downshiftTime;
  ev.shift(next, wish > 0);
}

/**
 * Reverse is engaged by holding the brake near standstill; throttle selects
 * first again. Returns the pedals mapped for the selected direction:
 * in reverse the brake pedal drives and the throttle brakes.
 */
export interface Pedals { drive: number; brake: number }

export function selectDirection(pt: Powertrain, speed: number, throttle: number, brake: number, dt: number, out: Pedals): Pedals {
  if (pt.gear === -1) {
    if (throttle > 0.1 && speed > -1) {
      pt.gear = 1; pt.targetGear = 1; pt.reverseTimer = 0;
      out.drive = throttle; out.brake = 0;
    } else { out.drive = brake; out.brake = throttle; }
    return out;
  }
  if (Math.abs(speed) < 0.8 && brake > 0.3 && throttle < 0.1) {
    pt.reverseTimer += dt;
    if (pt.reverseTimer > REVERSE_ENGAGE) {
      pt.gear = -1; pt.targetGear = -1; pt.shiftTimer = 0;
      out.drive = brake; out.brake = 0;
      return out;
    }
  } else pt.reverseTimer = 0;
  if (pt.gear === 0) { pt.gear = 1; pt.targetGear = 1; }
  out.drive = throttle; out.brake = brake;
  return out;
}

export interface DriveResult {
  /** Requested force at the rear contact patches, N, positive forward along the car. */
  force: number;
  /** Throttle actually delivered (0 while shifting or cut by the limiter). */
  delivered: number;
}

/**
 * Advance engine and gearbox one step.
 * @param speed signed forward speed of the driven wheels, m/s
 * @param spin 0..1 how much the driven tyres are spinning
 * @param held countdown: the clutch is open, throttle only revs the engine
 */
export function stepPowertrain(
  V: VehicleSpec, pt: Powertrain, speed: number, drive: number, brake: number, spin: number,
  held: boolean, dt: number, ev: PowertrainEvents, rnd: () => number, out: DriveResult,
): DriveResult {
  const e = V.engine;
  pt.lockout = Math.max(0, pt.lockout - dt);
  pt.limiter = Math.max(0, pt.limiter - dt);
  if (pt.shiftTimer > 0) {
    pt.shiftTimer -= dt;
    if (pt.shiftTimer <= 0) { pt.shiftTimer = 0; pt.gear = pt.targetGear; }
  }
  if (!held && pt.hand && !pt.hand.auto) handShift(V, pt, pt.hand, speed, drive, ev, rnd);
  else if (!held) autoShift(V, pt, speed, drive, brake, ev, rnd);

  const wheelRpm = rpmAt(V, speed, pt.shiftTimer > 0 ? pt.targetGear : pt.gear);
  let target: number;
  if (held) target = e.idleRpm + drive * (e.redlineRpm * 0.97 - e.idleRpm);
  else {
    const clutch = lerp(e.idleRpm, e.launchRpm, drive);
    target = Math.max(wheelRpm * (1 + spin * 0.3) + spin * 900, clutch, e.idleRpm);
    // Spinning tyres hold the engine just short of the limiter instead of bouncing off it.
    if (V.wheelspin) target = Math.max(wheelRpm, Math.min(target, e.redlineRpm * 0.96));
  }
  // On the strip the revs climb and fall slowly enough to be held where the tyres want them.
  const rate = held && pt.hand ? (target > pt.rpm ? 1.7 : 1.05) : target > pt.rpm ? (held ? 7 : 16) : 11;
  pt.rpm += (target - pt.rpm) * (1 - Math.exp(-rate * dt));
  if (pt.rpm >= e.redlineRpm) { pt.rpm = e.redlineRpm; pt.limiter = LIMITER_CUT; }
  if (pt.hand) pt.hand.onLimiter = pt.shiftTimer > 0 ? 0 : pt.limiter > 0 ? pt.hand.onLimiter + dt : pt.hand.onLimiter;

  if (drive < 0.15 && pt.prevThrottle > 0.6 && pt.rpm > 0.65 * e.redlineRpm && rnd() < 0.7) ev.backfire();
  pt.prevThrottle = drive;

  if (e.lag) {
    const want = drive * smoothstep(e.lag.from, e.lag.full, pt.rpm / e.redlineRpm);
    pt.spool += (want - pt.spool) * (1 - Math.exp(-dt / (want > pt.spool ? e.lag.seconds : SPOOL_DOWN)));
  }

  out.delivered = 0;
  out.force = 0;
  if (held) return out;
  const ratio = ratioOf(V, pt.gear);
  const dir = pt.gear === -1 ? -1 : 1;
  if (pt.shiftTimer > 0 || pt.limiter > 0) return out;
  if (pt.gear === -1 && speed < -e.reverseTopSpeed) return out;
  if (drive > 0.02) {
    out.delivered = drive;
    out.force = e.force ? dir * tableForce(e.force, speed) * drive : (dir * engineTorque(V, pt.rpm) * drive * ratio * e.efficiency) / V.radiusRear;
    if (e.lag) out.force *= lerp(e.lag.without, 1, pt.spool);
  } else if (Math.abs(speed) > 2) {
    // Engine braking on a closed throttle.
    const drag = (18 + 0.008 * pt.rpm) * e.braking;
    out.force = (-Math.sign(speed) * drag * ratio) / V.radiusRear;
  }
  return out;
}
