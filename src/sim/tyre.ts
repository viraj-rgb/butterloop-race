import { clamp, lerp, smoothstep } from '../core/math.ts';
import type { VehicleSpec } from './specs.ts';

/**
 * Tyre model: a slip-angle curve with a peak and a gentle fall-off, combined
 * with drive and brake force on a friction circle. Forces are in the wheel's
 * own frame: x along the wheel, y to its right.
 */

export interface TyreOut {
  fx: number;
  fy: number;
  /** 0 grip .. 1 fully sliding. */
  slide: number;
  /** True when the requested drive or brake force exceeded the grip (spin or lock). */
  saturated: boolean;
}

export const newTyreOut = (): TyreOut => ({ fx: 0, fy: 0, slide: 0, saturated: false });

/** Normalised lateral force (0..1) at slip angle |alpha| for a tyre peaking at `peak`. */
export function slipCurve(V: VehicleSpec, alpha: number, peak: number): number {
  const a = Math.abs(alpha);
  if (a <= peak) {
    const t = a / peak;
    return t * (2 - t);
  }
  return 1 - (1 - V.slideFraction) * smoothstep(peak, V.slideSlip, a);
}

/** Slip angle with a speed floor so it never becomes singular at rest. */
export const slipAngle = (V: VehicleSpec, ul: number, vl: number): number => Math.atan2(vl, Math.max(Math.abs(ul), V.slipSpeedFloor));

/** Load-sensitive friction coefficient. */
export function frictionFor(V: VehicleSpec, load: number, surfaceGrip: number): number {
  const nominal = (V.mass * 9.81) / 4;
  const f = 1 - V.loadSensitivity * (load / nominal - 1);
  return V.mu * surfaceGrip * clamp(f, 0.72, 1.12);
}

/**
 * Forces for one tyre.
 * @param ul wheel-frame forward velocity of the contact patch
 * @param vl wheel-frame rightward velocity of the contact patch
 * @param load vertical load, N
 * @param request requested longitudinal force (drive minus brake), N, already clamped by assists
 */
export function tyreForce(
  out: TyreOut, V: VehicleSpec, ul: number, vl: number, load: number, grip: number, peak: number, request: number,
): TyreOut {
  if (load <= 0) {
    out.fx = 0; out.fy = 0; out.slide = 0; out.saturated = false;
    return out;
  }
  const cap = frictionFor(V, load, grip) * load;
  const alpha = slipAngle(V, ul, vl);
  const lat = -Math.sign(alpha) * cap * slipCurve(V, alpha, peak);
  const latSlide = smoothstep(peak * 1.15, peak * 3.2, Math.abs(alpha));
  const demand = Math.hypot(request, lat);
  if (demand <= cap) {
    out.fx = request; out.fy = lat;
    out.saturated = false;
    out.slide = latSlide;
    return out;
  }
  // Over the friction circle: the force keeps the direction of the demand (so a
  // spinning or locked tyre still has some side grip) and drops toward sliding friction.
  const ratio = demand / cap;
  const k = (cap * lerp(1, V.slidingFriction, smoothstep(1, 1.35, ratio))) / demand;
  out.fx = request * k; out.fy = lat * k;
  out.saturated = Math.abs(request) > cap * 0.98;
  out.slide = Math.max(latSlide, smoothstep(1, 1.4, ratio) * (out.saturated ? 1 : 0.7));
  return out;
}
