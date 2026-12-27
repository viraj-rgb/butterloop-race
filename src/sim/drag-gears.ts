import type { CarId } from '../core/cars.ts';
import type { LaunchGrade, ShiftGrade } from '../core/drag.ts';
import { clamp, clamp01, lerp, smoothstep } from '../core/math.ts';
import { engineTorque, rpmAt } from './powertrain.ts';
import { G, type VehicleSpec } from './specs.ts';

/** Launching and shifting by hand: how each car wants it, how well it was done, and what that costs. Pure. */

/**
 * Revs the tyres can use from a standstill, as shares of the redline, and how badly each side of that hurts, seconds.
 * `pace` is the share of the race engine's drive the car has here, so that a quarter mile takes as long as people expect of such a car.
 */
export interface LaunchSpec { readonly lo: number; readonly hi: number; readonly bog: number; readonly spin: number; readonly pace: number }
export const LAUNCHES: Readonly<Record<CarId, LaunchSpec>> = {
  sports: { lo: 0.46, hi: 0.66, bog: 0.7, spin: 1.3, pace: 0.78 },
  // Small turbo engine: nothing happens low down, and light tyres do not mind a little spin.
  drift: { lo: 0.6, hi: 0.8, bog: 1.1, spin: 0.9, pace: 0.84 },
  // All torque and old tyres.
  vintage: { lo: 0.36, hi: 0.54, bog: 0.45, spin: 1.7, pace: 0.7 },
  // Four driven wheels hook at almost anything, but the turbo has to be awake.
  rally: { lo: 0.62, hi: 0.86, bog: 1.3, spin: 0.5, pace: 0.6 },
  monster: { lo: 0.48, hi: 0.7, bog: 0.8, spin: 0.6, pace: 0.66 },
  formula: { lo: 0.56, hi: 0.72, bog: 0.6, spin: 1.5, pace: 0.76 },
  gt3: { lo: 0.48, hi: 0.66, bog: 0.7, spin: 1.2, pace: 0.8 },
  coupe: { lo: 0.46, hi: 0.64, bog: 0.6, spin: 1.2, pace: 0.74 },
  hatch: { lo: 0.58, hi: 0.82, bog: 1.2, spin: 0.55, pace: 0.62 },
  // Big soft rear tyres under the engine: hard to spin, easy to bog.
  buggy: { lo: 0.5, hi: 0.72, bog: 0.8, spin: 0.7, pace: 0.72 },
  van: { lo: 0.46, hi: 0.68, bog: 0.7, spin: 0.6, pace: 0.66 },
  fv10: { lo: 0.6, hi: 0.74, bog: 1, spin: 1.6, pace: 0.74 },
  fv8: { lo: 0.58, hi: 0.74, bog: 0.95, spin: 1.5, pace: 0.76 },
  fground: { lo: 0.54, hi: 0.72, bog: 0.6, spin: 1.45, pace: 0.76 },
  f67: { lo: 0.5, hi: 0.66, bog: 0.8, spin: 1.7, pace: 0.7 },
  hyper: { lo: 0.4, hi: 0.68, bog: 0.7, spin: 0.55, pace: 0.62 },
  trackcar: { lo: 0.56, hi: 0.72, bog: 0.8, spin: 1.4, pace: 0.7 },
  proto: { lo: 0.54, hi: 0.72, bog: 0.75, spin: 1.35, pace: 0.86 },
  // Motors pull from nothing, so almost any launch is a good one.
  electric: { lo: 0.18, hi: 0.86, bog: 0.45, spin: 0.55, pace: 0.86 },
  // The turbos decide when it leaves.
  wedge: { lo: 0.58, hi: 0.76, bog: 1.4, spin: 1.3, pace: 0.78 },
  longtail: { lo: 0.54, hi: 0.7, bog: 0.95, spin: 1.5, pace: 0.8 },
  tuner: { lo: 0.6, hi: 0.84, bog: 1.45, spin: 0.55, pace: 0.7 },
  muscle: { lo: 0.32, hi: 0.5, bog: 0.4, spin: 1.8, pace: 0.95 },
};
/** Share of the band at each side that is good but not perfect. */
const EDGE = 0.3;

export type LaunchBand = readonly [lo: number, bestLo: number, bestHi: number, hi: number];
/** The launch band in rpm. */
export function launchBand(V: VehicleSpec, car: CarId): LaunchBand {
  const { lo, hi } = LAUNCHES[car], red = V.engine.redlineRpm, edge = (hi - lo) * EDGE;
  return [lo * red, (lo + edge) * red, (hi - edge) * red, hi * red];
}

/** How a launch went: its grade and how far off it was, 0..1. */
export interface Launch { readonly grade: LaunchGrade; readonly off: number }
export function gradeLaunch(V: VehicleSpec, car: CarId, rpm: number): Launch {
  const [lo, bestLo, bestHi, hi] = launchBand(V, car), { idleRpm, redlineRpm } = V.engine;
  if (rpm < lo) return { grade: 'bog', off: clamp01((lo - rpm) / Math.max(1, lo - idleRpm)) };
  if (rpm > hi) return { grade: 'spin', off: clamp01((rpm - hi) / Math.max(1, redlineRpm - hi)) };
  return rpm >= bestLo && rpm <= bestHi ? { grade: 'perfect', off: 0 } : { grade: 'good', off: 0 };
}

/** What the tyres and the engine give `t` seconds after leaving: traction, power, and how much the tyres spin. */
export interface Bite { bite: number; power: number; spin: number }
const HOOK: Readonly<Record<LaunchGrade, number>> = { perfect: 1.15, good: 1.05, auto: 0.97, bog: 1, spin: 0.7 };
const HOOK_SECONDS = 2.4;
export function launchBite(car: CarId, launch: Launch, t: number, out: Bite): Bite {
  const { bog, spin } = LAUNCHES[car];
  out.power = 1; out.spin = 0; out.bite = lerp(HOOK[launch.grade], 1, smoothstep(HOOK_SECONDS * 0.6, HOOK_SECONDS, t));
  if (launch.grade === 'bog') out.power = lerp(0.42 - 0.2 * launch.off, 1, smoothstep(0, 0.35 + bog * (0.35 + 0.65 * launch.off), t));
  else if (launch.grade === 'spin') {
    const lasts = 0.4 + spin * (0.3 + 0.7 * launch.off), k = 1 - smoothstep(lasts * 0.45, lasts, t);
    out.spin = k; out.bite = lerp(1, 0.66 - 0.16 * launch.off, k);
  } else out.spin = (launch.grade === 'perfect' ? 0.3 : 0.4) * (1 - smoothstep(0.1, 0.5, t));
  return out;
}

/** Time a driver has between the shift light and the redline: perfect inside the first, good inside the second, seconds. */
const BEST_SECONDS = 0.17, GOOD_SECONDS = 0.42;
export interface ShiftBand { readonly good: number; readonly best: number }
/**
 * Shift points of a gear, rpm. A low gear runs through its revs in no time, so the bands are laid out in
 * seconds: every shift asks for the same timing, however fast the needle moves.
 */
export function shiftBand(V: VehicleSpec, gear: number): ShiftBand {
  const e = V.engine, red = e.redlineRpm, ratio = e.ratios[gear] ?? e.ratios[1]!, speed = red / Math.max(1e-6, rpmAt(V, 1, gear));
  const drive = (engineTorque(V, red * 0.95) * ratio * e.efficiency) / V.radiusRear, hold = V.mu * V.mass * G * (V.driveFront > 0 ? 0.9 : 0.72);
  const rate = rpmAt(V, Math.max(0.4, (Math.min(drive, hold) - V.drag * speed * speed) / V.mass), gear);
  return { good: red - clamp(rate * GOOD_SECONDS, 0.09 * red, 0.32 * red), best: red - clamp(rate * BEST_SECONDS, 0.04 * red, 0.17 * red) };
}

/** Time on the limiter that is forgiven, seconds. */
const LIMITER_GRACE = 0.07;
export function gradeShift(band: ShiftBand, rpm: number, onLimiter: number): ShiftGrade {
  return onLimiter > LIMITER_GRACE ? 'over' : rpm >= band.best ? 'perfect' : rpm >= band.good ? 'good' : 'early';
}
/** Seconds without drive for a shift. The automatic is the car's own box with a little slur on top. */
export function shiftSeconds(V: VehicleSpec, grade: ShiftGrade | 'auto'): number {
  const own = V.engine.upshiftTime;
  switch (grade) {
    case 'perfect': return 0.01 + own * 0.3;
    case 'good': return 0.02 + own * 0.75;
    case 'early': return 0.05 + own;
    case 'over': return 0.07 + own * 1.15;
    default: return 0.05 + own;
  }
}
