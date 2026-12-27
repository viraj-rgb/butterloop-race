/**
 * Tyres, surfaces and bodywork as pure numbers: what each layer should play
 * for a car on a map. No Web Audio here, so it is all tested in Node.
 */
import type { CarState } from '../core/types.ts';
import { CARS } from '../core/cars.ts';
import type { CarId } from '../core/cars.ts';
import { NATIVE, type SurfaceClass, surfaceClass } from '../core/conditions.ts';
import type { MapId } from '../core/modes.ts';
import { clamp, clamp01, smoothstep } from '../core/math.ts';
import { finite, finiteClamp } from './mix.ts';

export interface CarTraits {
  /** kg, from the garage. */
  readonly mass: number;
  /** The note the tyres sing at the edge of grip (Hz), and the recorded squeal's pitch. */
  readonly squealHz: number; readonly squealRate: number; readonly squealGain: number;
  /** Road roar amount and how dark it is. */
  readonly roar: number; readonly roarDark: number;
  /** Monster truck tread hum: amount, lugs around the tyre, rolling radius (m). */
  readonly hum: number; readonly lugs: number; readonly radius: number;
}

export function massOf(car: CarId): number {
  const w = Number(String(CARS[car]?.weight ?? '').replace(/[^0-9.]/g, ''));
  return Number.isFinite(w) && w > 100 ? w : 1200;
}

const t = (car: CarId, squealHz: number, squealRate: number, squealGain: number, roar: number, roarDark: number, hum = 0, lugs = 0): CarTraits =>
  ({ mass: massOf(car), squealHz, squealRate, squealGain, roar, roarDark, hum, lugs, radius: CARS[car].shape.radiusRear });

/** Squeal notes, one per car. Wide soft tyres sing lower; narrow hard ones higher. */
export const CAR_TRAITS: Readonly<Record<CarId, CarTraits>> = {
  sports: t('sports', 1046.5, 1, 1, 1, 1),
  drift: t('drift', 880, 0.94, 1.1, 0.9, 1),
  vintage: t('vintage', 1174.7, 1.1, 0.8, 0.8, 0.85),
  rally: t('rally', 784, 0.88, 0.9, 1, 1.1),
  monster: t('monster', 392, 0.6, 0.45, 1.3, 1.5, 1, 32),
  formula: t('formula', 1318.5, 1.15, 0.9, 1.1, 0.9),
  gt3: t('gt3', 987.8, 0.98, 0.85, 1.25, 1.05),
  coupe: t('coupe', 1108.7, 1.06, 1, 0.75, 0.9),
  hatch: t('hatch', 932.3, 1.02, 1, 0.85, 1),
  buggy: t('buggy', 698.5, 0.84, 0.6, 1.1, 1.2, 0.35, 26),
  van: t('van', 349.2, 0.56, 0.45, 1.25, 1.55, 1, 28),
  fv10: t('fv10', 1396.9, 1.18, 0.95, 1.05, 0.85),
  fv8: t('fv8', 1244.5, 1.12, 0.9, 1.05, 0.88),
  fground: t('fground', 1479.98, 1.2, 0.8, 1.2, 0.95),
  f67: t('f67', 830.6, 1.04, 1.05, 0.8, 0.8),
  hyper: t('hyper', 1010, 0.96, 1, 1.15, 1.05),
  trackcar: t('trackcar', 1280, 1.13, 0.85, 1.25, 0.95),
  proto: t('proto', 1350, 1.16, 0.75, 1.3, 1),
  // Nothing covers the tyres here, so they carry most of the sound of speed.
  electric: t('electric', 960, 0.97, 1.1, 1.45, 1.1),
  wedge: t('wedge', 905, 1.01, 1.1, 0.95, 0.95),
  longtail: t('longtail', 1140, 1.08, 1, 0.9, 0.85),
  tuner: t('tuner', 855, 0.95, 1.1, 0.95, 1),
  muscle: t('muscle', 740, 0.86, 1.25, 0.9, 1.1),
};

export interface SurfaceMix {
  roar: number; roarCut: number;
  /** Wet asphalt: hiss under the tyres and spray thrown up. */
  hiss: number; spray: number;
  squeal: number; squealRate: number;
  /** Musical layer of the squeal: level and pitch. */
  tone: number; toneHz: number;
  scrub: number;
  kerb: number; kerbRate: number;
  verge: number;
  /** Rolling gravel, dirt or clay: level, playback rate, low-pass cutoff. */
  gravel: number; gravelRate: number; gravelCut: number;
  /** Sideways on loose ground. */
  dirtSlide: number;
  /** Stones hitting the floor, per second. */
  pings: number;
  hum: number; humHz: number;
  /** Tread thump: level and kerb-loop rate (20 hits per second at rate 1). */
  thump: number; thumpRate: number;
}

const ZERO: SurfaceMix = {
  roar: 0, roarCut: 300, hiss: 0, spray: 0, squeal: 0, squealRate: 1, tone: 0, toneHz: 1000, scrub: 0, kerb: 0, kerbRate: 1, verge: 0,
  gravel: 0, gravelRate: 1, gravelCut: 3000, dirtSlide: 0, pings: 0, hum: 0, humHz: 60, thump: 0, thumpRate: 0.2,
};

export function surfaceMix(car: Pick<CarState, 'wheels' | 'speed' | 'airborne'>, carId: CarId, map: MapId, ground: SurfaceClass = surfaceClass(NATIVE[map]?.weather ?? 'clear')): SurfaceMix {
  const tr = CAR_TRAITS[carId] ?? CAR_TRAITS.sports;
  const speed = Math.abs(finite(car.speed, 0));
  const speedF = smoothstep(1.5, 9, speed);
  const wet = ground === 'wet', snow = ground === 'snow', clay = map === 'arena';
  let road = 0, kerb = 0, verge = 0, dirt = 0, gravel = 0, slideRoad = 0, slideLoose = 0;
  const wheels = Array.isArray(car.wheels) ? car.wheels : [];
  for (const w of wheels) {
    if (!w) continue;
    const s = finiteClamp(w.slide, 0, 1, 0);
    if (w.surface === 'road') { road += 0.25; slideRoad = Math.max(slideRoad, s); }
    else if (w.surface === 'kerb') { kerb += 0.25; road += 0.25; slideRoad = Math.max(slideRoad, s); }
    else if (w.surface === 'verge') { verge += 0.25; slideLoose = Math.max(slideLoose, s * 0.7); }
    else if (w.surface === 'dirt') { dirt += 0.25; slideLoose = Math.max(slideLoose, s); }
    else if (w.surface === 'gravel') { gravel += 0.25; slideLoose = Math.max(slideLoose, s); }
  }
  if (car.airborne === true || wheels.length === 0) return { ...ZERO, toneHz: tr.squealHz, humHz: 60 };
  const roll = smoothstep(2, 60, speed);
  const wetK = snow ? 0.1 : wet ? 0.45 : 1;
  const squealBase = smoothstep(0.25, 0.8, slideRoad) * speedF;
  const revPerS = speed / (2 * Math.PI * Math.max(0.2, tr.radius));
  const loose = clamp01(dirt + gravel);
  return {
    roar: road * roll * tr.roar * (snow ? 0.45 : wet ? 0.8 : 1),
    roarCut: clamp((220 + speed * 16) / tr.roarDark, 150, 1800),
    hiss: wet ? road * smoothstep(2, 45, speed) : 0,
    spray: wet ? road * smoothstep(8, 60, speed) * (0.5 + 0.8 * slideRoad) : 0,
    squeal: squealBase * wetK * Math.min(1, tr.squealGain),
    squealRate: clamp(tr.squealRate * (0.9 + slideRoad * 0.12 + speed / 400), 0.4, 1.5),
    tone: smoothstep(0.55, 0.95, slideRoad) * smoothstep(6, 25, speed) * tr.squealGain * wetK,
    toneHz: tr.squealHz * (1 + 0.04 * clamp01((slideRoad - 0.6) / 0.4) + speed / 1200),
    scrub: smoothstep(0.08, 0.4, slideRoad) * (1 - 0.6 * smoothstep(0.5, 0.9, slideRoad)) * speedF * (snow ? 0.5 : wet ? 0.6 : 1),
    kerb: clamp01(kerb) * smoothstep(2, 8, speed),
    kerbRate: clamp(speed / 22, 0.4, 3.5),
    verge: clamp01(verge) * smoothstep(0.5, 6, speed) * (0.4 + 0.6 * smoothstep(5, 40, speed)),
    // Packed snow creaks under the tyres on any ground; mud and snow both take the edge off stones.
    gravel: (dirt * (clay ? 0.55 : wet ? 0.75 : 1) + gravel * 1.3 + (snow ? road * 0.5 : 0)) * smoothstep(0.5, 6, speed) * (0.45 + 0.55 * smoothstep(5, 35, speed)),
    gravelRate: clamp((clay ? 0.6 : 0.75) + speed / 60 + (gravel > dirt ? -0.08 : 0), 0.5, 1.5),
    gravelCut: clay ? 900 : snow ? 1500 : (gravel > dirt ? 2400 : 4200) * (wet ? 0.5 : 1),
    dirtSlide: Math.max(smoothstep(0.15, 0.7, slideLoose) * (clay ? 0.8 : 1) * (loose > 0 ? 1 : 0.6), snow ? smoothstep(0.12, 0.6, slideRoad) * 0.7 : 0) * speedF,
    pings: (dirt * (clay ? 0.15 : 1) * speed / 4 + gravel * speed / 2.5) * smoothstep(3, 10, speed) * (snow ? 0.1 : wet ? 0.4 : 1),
    hum: tr.hum * smoothstep(1, 8, speed) * (1 - 0.3 * loose),
    humHz: clamp(revPerS * Math.max(1, tr.lugs), 20, 400),
    thump: tr.hum * smoothstep(0.5, 4, speed) * (1 - smoothstep(14, 30, speed)) * (0.4 + 0.6 * loose),
    thumpRate: clamp(revPerS * 2 / 20, 0.05, 2),
  };
}

/** Air rush while airborne: grows over the first second in the air. */
export function airRush(airborne: boolean, airTime: number, speed: number): { gain: number; cutoff: number } {
  if (!airborne) return { gain: 0, cutoff: 600 };
  const k = smoothstep(0.1, 1.2, finite(airTime, 0));
  const v = clamp01(Math.abs(finite(speed, 0)) / 60);
  return { gain: k * (0.35 + 0.65 * v), cutoff: 500 + 2200 * k * (0.5 + 0.5 * v) };
}

/** Landing and suspension: heavier cars land lower and much louder. */
export function landingVoice(force: number, mass: number): { level: number; rate: number; boom: number; creak: number } {
  const k = clamp01(Math.sqrt(Math.max(0, finite(force, 0)) / 10));
  const m = clamp(finite(mass, 1200), 500, 6000);
  const heavy = smoothstep(1200, 4500, m);
  return {
    level: (0.3 + 0.7 * k) * (0.8 + 0.6 * heavy),
    rate: clamp(Math.pow(1200 / m, 0.35) * (1.05 - 0.15 * k), 0.45, 1.3),
    boom: k * heavy,
    creak: clamp01(k * (0.4 + 0.8 * heavy)),
  };
}
