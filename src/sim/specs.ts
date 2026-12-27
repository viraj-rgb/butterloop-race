import { type CarId, CARS } from '../core/cars.ts';
import type { SurfaceKind } from '../core/types.ts';
import { FORCE_STEP, maxDriveForce } from './powertrain.ts';

/**
 * How each car drives. Geometry comes from CARS in core/cars.ts; everything here is
 * dynamics, in SI units, tuned by measurement (see tools/sim-report.mts).
 */

export const G = 9.81;

export interface EngineSpec {
  readonly idleRpm: number; readonly redlineRpm: number;
  /** rpm to Nm at full throttle. */
  readonly torque: readonly (readonly [number, number])[];
  readonly efficiency: number;
  /** Overall ratios (gear x final drive). Index 0 is reverse. */
  readonly ratios: readonly number[];
  readonly upshiftTime: number; readonly downshiftTime: number;
  readonly reverseTopSpeed: number; readonly launchRpm: number;
  /** Engine drag relative to the sports car's. */
  readonly braking: number;
  /** A turbo that has to wake up: share of the torque without boost, seconds to fill, and the share of the redline where it starts and is wide awake. */
  readonly lag?: { readonly without: number; readonly seconds: number; readonly from: number; readonly full: number } | undefined;
  /** Full-throttle force at the wheels (N) for every FORCE_STEP m/s. Set when a car drives with another one's pace but its own number of gears; the revs are then only heard and seen. */
  readonly force?: Float32Array | undefined;
}

export interface VehicleSpec {
  readonly id: CarId;
  readonly mass: number; readonly yawInertia: number; readonly pitchInertia: number; readonly rollInertia: number;
  readonly cgHeight: number; readonly wheelbase: number; readonly frontShare: number;
  /** Distance from the centre of mass to each axle, and to the geometric centre (CarState x/z) ahead of it. */
  readonly cgToFront: number; readonly cgToRear: number; readonly centreAhead: number;
  readonly halfWidth: number; readonly halfLength: number; readonly trackHalf: number;
  readonly radiusFront: number; readonly radiusRear: number;

  readonly mu: number;
  /** Extra grip on the rear axle keeps the car stable at the limit. */
  readonly rearGrip: number;
  /** Rear grip share while drifting, so a slide can be held on the throttle. */
  readonly driftRearGrip: number;
  /** Grip loss per unit of load above nominal. */
  readonly loadSensitivity: number;
  readonly peakSlipFront: number; readonly peakSlipRear: number;
  /** Lateral force left at large slip, as a share of peak, and the slip where it settles. */
  readonly slideFraction: number; readonly slideSlip: number;
  /** Friction of a locked or spinning tyre, share of peak. */
  readonly slidingFriction: number;
  readonly rollingResistance: number;
  /** Lowest forward speed used in the slip-angle denominator. */
  readonly slipSpeedFloor: number;
  readonly surfaceGrip: Readonly<Record<SurfaceKind, number>>;
  readonly surfaceDrag: Readonly<Record<SurfaceKind, number>>;

  readonly drag: number; readonly downforce: number;

  readonly springFront: number; readonly springRear: number; readonly damperFront: number; readonly damperRear: number;
  readonly antiRollFront: number; readonly antiRollRear: number;
  readonly bumpStart: number; readonly bumpStiffness: number; readonly maxCompression: number;
  /** Wheels hang free once extended this far. */
  readonly droop: number;
  /** Share of load transfer that reaches the tyres instantly through the links. */
  readonly geometricTransfer: number;
  /** Largest body angle relative to the road, radians. */
  readonly maxBodyAngle: number; readonly travelLimit: number;

  readonly brakeForce: number; readonly brakeFront: number; readonly handbrakeForce: number;
  /** Share of drive sent to the front axle. */
  readonly driveFront: number;
  /** More than 1 for a car that lights up its tyres: how far past the usual traction control it may go when pulling away. Fades with speed. */
  readonly wheelspin?: number | undefined;
  /** Share of the rear grip that is gone at the top of its speed, for a body that lifts. */
  readonly lightTail?: number | undefined;

  readonly steerLock: number; readonly steerRefAccel: number; readonly steerRefSlip: number;
  readonly steerInRate: number; readonly steerOutRate: number; readonly counterSteer: number;
  /** Scales the built-in stability control. */
  readonly stability: number;

  readonly boostPower: number; readonly boostMaxForce: number; readonly boostDrain: number; readonly driftFill: number; readonly draftFill: number;

  readonly engine: EngineSpec;
  /** Limits the computer drivers plan with, as friction coefficients on asphalt. */
  readonly capability: { readonly lateralMu: number; readonly brakeMu: number; readonly tractionMu: number; readonly topSpeed: number };

  /** Per wheel, front left, front right, rear left, rear right. */
  readonly wheelFwd: readonly number[]; readonly wheelRight: readonly number[];
  readonly staticLoad: readonly number[]; readonly spring: readonly number[]; readonly damper: readonly number[];
}

interface Tuning {
  mass: number; cgHeight: number; frontShare: number; mu: number; rearGrip?: number; driftRearGrip?: number;
  peakSlip?: readonly [number, number]; slideFraction?: number;
  drag: number; downforce: number;
  /** Body bounce, rad/s, damping ratio and roll stiffness as a share of the springs. */
  ride: number; damping: number; /** Metres of compression before the bump stops, if more than the wheel travel suggests. */ bump?: number; antiRoll?: readonly [number, number]; maxBodyAngle?: number;
  brakes?: number; driveFront?: number;
  steerLock?: number; steerIn?: number; counterSteer?: number; stability?: number; boost?: number; driftFill?: number;
  offroad: Partial<Record<SurfaceKind, number>>; offroadDrag?: number;
  torque: EngineSpec['torque']; ratios: readonly number[]; upshift: number; downshift?: number; launchRpm: number;
  /** Below 1 for a car so quick that computer drivers have to leave themselves a little room. */
  margin?: number;
  lag?: EngineSpec['lag']; wheelspin?: number; lightTail?: number;
}

const SPORTS_MASS = 1300, SPORTS_TORQUE = 690;

function build(id: CarId, t: Tuning): VehicleSpec {
  const car = CARS[id], g = car.shape, wheelbase = g.frontAxle + g.rearAxle, behind = (0.5 - t.frontShare) * wheelbase;
  const k = t.mass / SPORTS_MASS, trackHalf = (g.trackFront + g.trackRear) / 2, w2 = t.ride * t.ride;
  const front = (t.frontShare * t.mass) / 2, rear = ((1 - t.frontShare) * t.mass) / 2;
  const sf = front * w2, sr = rear * w2, df = 2 * t.damping * t.ride * front, dr = 2 * t.damping * t.ride * rear, arb = t.antiRoll ?? [0.4, 0.17];
  const cgToFront = g.frontAxle + behind, cgToRear = g.rearAxle - behind, awd = t.driveFront ?? 0;
  const peakTorque = Math.max(...t.torque.map((p) => p[1])), drag = t.offroadDrag ?? 1;
  return {
    id, mass: t.mass, yawInertia: 0.1717 * t.mass * wheelbase ** 2, pitchInertia: 0.1619 * t.mass * wheelbase ** 2, rollInertia: 0.0961 * t.mass * (2 * trackHalf) ** 2,
    cgHeight: t.cgHeight, wheelbase, frontShare: t.frontShare, cgToFront, cgToRear, centreAhead: behind,
    halfWidth: g.halfWidth, halfLength: g.halfLength, trackHalf, radiusFront: g.radiusFront, radiusRear: g.radiusRear,
    mu: t.mu, rearGrip: t.rearGrip ?? 1.12, driftRearGrip: t.driftRearGrip ?? 0.88, loadSensitivity: 0.11,
    peakSlipFront: t.peakSlip?.[0] ?? 0.135, peakSlipRear: t.peakSlip?.[1] ?? 0.11, slideFraction: t.slideFraction ?? 0.8, slideSlip: 0.7,
    slidingFriction: 0.92, rollingResistance: 0.012, slipSpeedFloor: 4,
    surfaceGrip: { road: 1, kerb: 0.95, verge: 0.55, dirt: 0.6, gravel: 0.5, air: 0, ...t.offroad },
    surfaceDrag: { road: 0, kerb: 0.004, verge: 0.07 * drag, dirt: 0.012 * drag, gravel: 0.2 * drag, air: 0 },
    drag: t.drag, downforce: t.downforce,
    springFront: sf, springRear: sr, damperFront: df, damperRear: dr, antiRollFront: sf * arb[0], antiRollRear: sr * arb[1],
    bumpStart: t.bump ?? g.travel * 0.78, bumpStiffness: 320000 * k, maxCompression: (t.bump ?? g.travel * 0.78) * 1.85, droop: Math.max(0.3, g.travel * 1.1),
    geometricTransfer: 0.3, maxBodyAngle: t.maxBodyAngle ?? 0.11, travelLimit: g.travel,
    brakeForce: 21000 * k * (t.brakes ?? 1), brakeFront: 0.62, handbrakeForce: 9000 * k, driveFront: awd, wheelspin: t.wheelspin, lightTail: t.lightTail,
    steerLock: t.steerLock ?? 0.6, steerRefAccel: 8.24 * t.mu, steerRefSlip: 0.1, steerInRate: t.steerIn ?? 5.2, steerOutRate: 9, counterSteer: t.counterSteer ?? 0.55, stability: t.stability ?? 1,
    boostPower: 175000 * k * (t.boost ?? 1), boostMaxForce: 5600 * k * (t.boost ?? 1), boostDrain: 1 / 3.5, driftFill: t.driftFill ?? 0.16, draftFill: 0.035,
    engine: {
      idleRpm: car.idleRpm, redlineRpm: car.redlineRpm, torque: t.torque, efficiency: 0.9, ratios: t.ratios,
      upshiftTime: t.upshift, downshiftTime: t.downshift ?? t.upshift * 0.7, reverseTopSpeed: 12, launchRpm: t.launchRpm, braking: peakTorque / SPORTS_TORQUE, lag: t.lag,
    },
    capability: { lateralMu: 0.894 * t.mu * (t.margin ?? 1), brakeMu: 0.853 * t.mu * (t.margin ?? 1), tractionMu: (0.588 + 0.3 * Math.min(1, awd * 2)) * t.mu, topSpeed: car.topSpeed },
    wheelFwd: [cgToFront, cgToFront, -cgToRear, -cgToRear], wheelRight: [-trackHalf, trackHalf, -trackHalf, trackHalf],
    staticLoad: [front * G, front * G, rear * G, rear * G], spring: [sf, sf, sr, sr], damper: [df, df, dr, dr],
  };
}

export const SPECS: Readonly<Record<CarId, VehicleSpec>> = {
  sports: build('sports', {
    mass: 1300, cgHeight: 0.44, frontShare: 0.43, mu: 1.7, drag: 0.8, downforce: 1.05, ride: 10, damping: 0.44, offroad: { dirt: 0.55 },
    torque: [[800, 330], [2500, 520], [4000, 640], [5500, 690], [6500, 680], [7500, 615], [8600, 545], [9200, 300]],
    ratios: [11.5, 12.9, 9.15, 6.95, 5.55, 4.55, 3.72], upshift: 0.13, launchRpm: 4300,
  }),
  drift: build('drift', {
    mass: 980, cgHeight: 0.46, frontShare: 0.52, mu: 1.38, rearGrip: 1.06, driftRearGrip: 0.86, peakSlip: [0.15, 0.13], slideFraction: 0.86, drag: 0.74, downforce: 0.35,
    ride: 10.5, damping: 0.45, steerLock: 0.82, steerIn: 6.4, counterSteer: 0.68, driftFill: 0.2, offroad: { dirt: 0.62 },
    torque: [[1000, 160], [2500, 250], [3800, 350], [5200, 385], [6500, 370], [7600, 325], [8800, 265], [9400, 120]],
    ratios: [14, 15.4, 10.9, 7.8, 5.6, 4.05], upshift: 0.16, launchRpm: 5000,
  }),
  vintage: build('vintage', {
    mass: 1120, cgHeight: 0.54, frontShare: 0.48, mu: 1.2, rearGrip: 1.14, driftRearGrip: 0.84, peakSlip: [0.17, 0.15], slideFraction: 0.84, drag: 1.02, downforce: 0,
    ride: 8, damping: 0.34, antiRoll: [0.3, 0.1], maxBodyAngle: 0.15, brakes: 0.75, steerIn: 4.2, counterSteer: 0.6, offroad: { dirt: 0.68, verge: 0.6 }, offroadDrag: 0.8,
    torque: [[700, 420], [2000, 560], [3400, 640], [4500, 615], [5500, 548], [6100, 480], [6400, 430], [6900, 150]],
    ratios: [11, 12, 8.25, 5.7, 3.95], upshift: 0.24, launchRpm: 3000,
  }),
  rally: build('rally', {
    mass: 1050, cgHeight: 0.5, frontShare: 0.5, mu: 1.48, rearGrip: 1.08, driftRearGrip: 0.88, peakSlip: [0.15, 0.13], slideFraction: 0.86, drag: 0.96, downforce: 0.55,
    ride: 8.6, damping: 0.5, maxBodyAngle: 0.15, driveFront: 0.42, steerLock: 0.7, steerIn: 6, counterSteer: 0.62, offroad: { dirt: 0.76, verge: 0.68, gravel: 0.62 }, offroadDrag: 0.6,
    torque: [[1100, 190], [2500, 310], [3800, 450], [5200, 490], [6500, 475], [7400, 440], [8200, 370], [8700, 150]],
    ratios: [15, 16.6, 12.3, 9.4, 7.2, 5.5, 4.1], upshift: 0.1, launchRpm: 5200,
  }),
  monster: build('monster', {
    mass: 4500, cgHeight: 1.05, frontShare: 0.5, mu: 1.12, rearGrip: 1.06, driftRearGrip: 0.86, peakSlip: [0.2, 0.18], slideFraction: 0.88, drag: 6, downforce: 0,
    ride: 5.6, damping: 0.42, antiRoll: [0.35, 0.3], maxBodyAngle: 0.24, driveFront: 0.5, steerLock: 0.72, steerIn: 4.4, counterSteer: 0.5, stability: 0.8, boost: 0.8, driftFill: 0.06,
    offroad: { dirt: 0.98, verge: 0.92, gravel: 0.85, kerb: 1 }, offroadDrag: 0.25,
    torque: [[800, 1100], [2500, 1500], [4500, 1700], [5800, 1560], [6600, 1330], [7200, 1100], [7700, 400]],
    ratios: [36, 41, 24.5, 15], upshift: 0.2, launchRpm: 4200,
  }),
  formula: build('formula', {
    mass: 800, cgHeight: 0.3, frontShare: 0.455, mu: 1.95, rearGrip: 1.14, peakSlip: [0.115, 0.1], slideFraction: 0.74, drag: 0.8, downforce: 3.4,
    ride: 19, damping: 0.62, bump: 0.085, maxBodyAngle: 0.05, brakes: 2.1, steerLock: 0.42, steerIn: 6, stability: 1.25, boost: 0.8, driftFill: 0.05,
    offroad: { verge: 0.36, dirt: 0.36, gravel: 0.34 }, offroadDrag: 1.6,
    torque: [[3500, 380], [7000, 560], [9500, 640], [11500, 615], [12800, 545], [13500, 480], [14200, 200]],
    ratios: [16, 18.2, 15.2, 12.7, 10.7, 8.95, 7.5, 6.3, 5.3], upshift: 0.035, launchRpm: 9000,
  }),
  // A touch less than the road car on its tyres alone; the wing takes over from about 130 km/h.
  gt3: build('gt3', {
    mass: 1250, cgHeight: 0.4, frontShare: 0.44, mu: 1.67, rearGrip: 1.15, peakSlip: [0.122, 0.105], slideFraction: 0.76, drag: 0.9, downforce: 2.8, ride: 13.5, damping: 0.55, maxBodyAngle: 0.07,
    brakes: 1.3, steerLock: 0.5, steerIn: 5.8, stability: 1.15, driftFill: 0.1, offroad: { dirt: 0.46, verge: 0.46, gravel: 0.42 }, offroadDrag: 1.3,
    torque: [[1200, 300], [3000, 480], [4500, 590], [6000, 625], [7500, 575], [8900, 505], [9400, 220]],
    ratios: [12, 13.2, 9.7, 7.55, 6.1, 5.02, 4.12], upshift: 0.06, launchRpm: 5000,
  }),
  coupe: build('coupe', {
    mass: 1080, cgHeight: 0.5, frontShare: 0.53, mu: 1.32, rearGrip: 1.05, driftRearGrip: 0.86, peakSlip: [0.165, 0.145], slideFraction: 0.87, drag: 0.72, downforce: 0.1,
    ride: 8.4, damping: 0.36, antiRoll: [0.32, 0.12], maxBodyAngle: 0.15, brakes: 0.85, steerLock: 0.74, steerIn: 4.8, counterSteer: 0.66, stability: 0.8, driftFill: 0.18, offroad: { dirt: 0.64, verge: 0.58 }, offroadDrag: 0.9,
    torque: [[800, 230], [2200, 330], [3600, 385], [5000, 395], [6200, 365], [7200, 315], [7600, 285], [8100, 110]],
    ratios: [12.5, 13.4, 9.0, 6.5, 4.95, 3.75], upshift: 0.19, launchRpm: 3900,
  }),
  hatch: build('hatch', {
    mass: 1150, cgHeight: 0.52, frontShare: 0.57, mu: 1.45, rearGrip: 1.1, driftRearGrip: 0.9, peakSlip: [0.14, 0.13], slideFraction: 0.84, drag: 0.86, downforce: 0.45,
    ride: 9.4, damping: 0.5, maxBodyAngle: 0.13, brakes: 0.95, driveFront: 0.5, steerLock: 0.64, steerIn: 5.4, counterSteer: 0.6, stability: 1.1, offroad: { dirt: 0.74, verge: 0.66, gravel: 0.6 }, offroadDrag: 0.65,
    torque: [[950, 170], [2200, 260], [3200, 420], [4600, 455], [5800, 425], [6800, 375], [7800, 300], [8300, 120]],
    ratios: [14, 15.2, 10.4, 7.5, 5.55, 4.05], upshift: 0.14, launchRpm: 4600,
  }),
  // Long, soft wheels: it takes a crest without a thought and answers the wheel a moment late.
  buggy: build('buggy', {
    mass: 720, cgHeight: 0.56, frontShare: 0.4, mu: 1.24, rearGrip: 1.16, driftRearGrip: 0.86, peakSlip: [0.18, 0.165], slideFraction: 0.88, drag: 0.8, downforce: 0,
    ride: 7, damping: 0.46, antiRoll: [0.4, 0.12], maxBodyAngle: 0.18, brakes: 0.8, steerLock: 0.76, steerIn: 5.6, counterSteer: 0.66, stability: 0.85, driftFill: 0.12, offroad: { dirt: 0.93, verge: 0.86, gravel: 0.8 }, offroadDrag: 0.35,
    torque: [[900, 180], [2200, 255], [3500, 295], [4800, 300], [6000, 275], [7000, 235], [7500, 100]],
    ratios: [17, 18.4, 11.6, 7.7, 5.35], upshift: 0.2, launchRpm: 3700,
  }),
  van: build('van', {
    mass: 5000, cgHeight: 1.2, frontShare: 0.51, mu: 1.08, rearGrip: 1.08, driftRearGrip: 0.86, peakSlip: [0.22, 0.2], slideFraction: 0.89, drag: 6.6, downforce: 0,
    ride: 5, damping: 0.38, antiRoll: [0.36, 0.3], maxBodyAngle: 0.28, driveFront: 0.5, steerLock: 0.7, steerIn: 3.8, counterSteer: 0.5, stability: 0.85, boost: 0.8, driftFill: 0.07,
    offroad: { dirt: 1, verge: 0.94, gravel: 0.87, kerb: 1 }, offroadDrag: 0.25,
    torque: [[700, 1300], [2000, 1680], [3400, 1760], [4600, 1620], [5400, 1380], [6000, 1150], [6400, 420]],
    ratios: [32, 36.5, 21.5, 13.4], upshift: 0.26, launchRpm: 3300,
  }),
  fv10: build('fv10', {
    mass: 680, cgHeight: 0.29, frontShare: 0.445, mu: 1.89, rearGrip: 1.11, peakSlip: [0.12, 0.108], slideFraction: 0.78, drag: 0.68, downforce: 2.75,
    ride: 18, damping: 0.6, bump: 0.085, maxBodyAngle: 0.05, brakes: 2, steerLock: 0.44, steerIn: 6.8, stability: 0.9, boost: 0.8, driftFill: 0.06,
    offroad: { verge: 0.36, dirt: 0.36, gravel: 0.34 }, offroadDrag: 1.6,
    torque: [[5000, 215], [9000, 320], [12500, 378], [15000, 395], [17000, 380], [18400, 352], [19000, 332], [19600, 130]],
    ratios: [22, 23, 18.2, 14.8, 12.2, 10.1, 8.4, 7.0], upshift: 0.045, launchRpm: 12000,
  }),
  fv8: build('fv8', {
    mass: 700, cgHeight: 0.29, frontShare: 0.45, mu: 1.92, rearGrip: 1.12, peakSlip: [0.117, 0.104], slideFraction: 0.76, drag: 0.7, downforce: 2.9,
    ride: 18.5, damping: 0.61, bump: 0.085, maxBodyAngle: 0.05, brakes: 2.05, steerLock: 0.43, steerIn: 6.4, stability: 1.18, boost: 0.8, driftFill: 0.05,
    offroad: { verge: 0.36, dirt: 0.36, gravel: 0.34 }, offroadDrag: 1.6,
    torque: [[4500, 215], [8000, 300], [11500, 352], [14000, 366], [16000, 356], [17400, 332], [18000, 312], [18600, 120]],
    ratios: [22, 23.4, 18.4, 14.9, 12.2, 10.0, 8.25, 6.8], upshift: 0.04, launchRpm: 11000,
  }),
  fground: build('fground', {
    mass: 810, cgHeight: 0.28, frontShare: 0.46, mu: 1.95, rearGrip: 1.15, peakSlip: [0.11, 0.098], slideFraction: 0.72, drag: 0.87, downforce: 3.85,
    ride: 21, damping: 0.64, bump: 0.08, maxBodyAngle: 0.04, brakes: 2.1, steerLock: 0.4, steerIn: 5.6, stability: 1.3, boost: 0.8, driftFill: 0.04,
    offroad: { verge: 0.35, dirt: 0.35, gravel: 0.33 }, offroadDrag: 1.7,
    torque: [[3200, 420], [6500, 620], [8800, 705], [10500, 690], [11800, 610], [12500, 540], [13100, 210]],
    ratios: [15, 17, 14.1, 11.8, 9.9, 8.3, 6.95, 5.85, 4.95], upshift: 0.035, launchRpm: 8200,
  }),
  // Narrow hard tyres and no wings: all four let go together, early and gently, and it is steered on the throttle.
  f67: build('f67', {
    mass: 560, cgHeight: 0.36, frontShare: 0.45, mu: 1.4, rearGrip: 1.05, driftRearGrip: 0.9, peakSlip: [0.185, 0.17], slideFraction: 0.9, drag: 0.4, downforce: 0,
    ride: 11, damping: 0.46, antiRoll: [0.36, 0.16], maxBodyAngle: 0.08, brakes: 0.95, steerLock: 0.56, steerIn: 5.8, counterSteer: 0.7, stability: 0.6, driftFill: 0.14,
    offroad: { verge: 0.46, dirt: 0.5, gravel: 0.42 }, offroadDrag: 1.1,
    torque: [[1500, 165], [4000, 265], [6500, 325], [8000, 345], [9500, 330], [10500, 285], [11000, 105]],
    ratios: [15, 15.2, 10.8, 8.3, 6.6, 5.3], upshift: 0.13, launchRpm: 6200,
  }),
  // Everything at once and all four wheels to carry it. Heavy enough to feel, planted enough to forgive.
  hyper: build('hyper', {
    mass: 1650, cgHeight: 0.4, frontShare: 0.44, mu: 1.76, rearGrip: 1.13, peakSlip: [0.128, 0.108], slideFraction: 0.79, drag: 0.775, downforce: 2, ride: 13, damping: 0.54, bump: 0.085, maxBodyAngle: 0.07,
    brakes: 1.5, margin: 0.95, driveFront: 0.36, steerLock: 0.54, steerIn: 5.4, stability: 1.15, boost: 0.7, driftFill: 0.1, offroad: { dirt: 0.52, verge: 0.5, gravel: 0.44 }, offroadDrag: 1.2,
    torque: [[900, 900], [2200, 1400], [3500, 1650], [5500, 1680], [7000, 1590], [7800, 1430], [8200, 1310], [8700, 500]],
    ratios: [11, 11, 8.2, 6.35, 5.05, 4.1, 3.35, 2.72], upshift: 0.06, launchRpm: 3600,
  }),
  // Close to a formula car once the floor is working, and nothing special until then.
  trackcar: build('trackcar', {
    mass: 1000, cgHeight: 0.33, frontShare: 0.45, mu: 1.86, rearGrip: 1.14, peakSlip: [0.118, 0.103], slideFraction: 0.75, drag: 0.7, downforce: 3.5, ride: 17, damping: 0.6, bump: 0.085, maxBodyAngle: 0.05,
    brakes: 1.9, steerLock: 0.46, steerIn: 6.2, stability: 1.2, boost: 0.9, driftFill: 0.06, offroad: { verge: 0.38, dirt: 0.38, gravel: 0.35 }, offroadDrag: 1.6,
    torque: [[1900, 380], [4000, 540], [6500, 690], [8500, 780], [10000, 785], [11000, 715], [11500, 260]],
    ratios: [15, 15.2, 11.7, 9.3, 7.5, 6.1, 4.98, 3.96], upshift: 0.045, launchRpm: 6500,
  }),
  proto: build('proto', {
    mass: 960, cgHeight: 0.31, frontShare: 0.46, mu: 1.84, rearGrip: 1.16, peakSlip: [0.116, 0.1], slideFraction: 0.74, drag: 0.465, downforce: 3.25, ride: 17, damping: 0.62, bump: 0.085, maxBodyAngle: 0.045,
    brakes: 1.95, steerLock: 0.44, steerIn: 5.7, stability: 1.3, boost: 0.8, driftFill: 0.05, offroad: { verge: 0.37, dirt: 0.38, gravel: 0.34 }, offroadDrag: 1.6,
    torque: [[1700, 400], [3500, 610], [5000, 690], [6500, 670], [8000, 605], [9000, 525], [9500, 180]],
    ratios: [12, 12.6, 9.8, 7.8, 6.3, 5.15, 4.2, 3.38], upshift: 0.04, launchRpm: 5200,
  }),
  // All the torque from the first turn of the wheel, never a pause, and two tonnes that have to be stopped again.
  electric: build('electric', {
    mass: 2050, cgHeight: 0.36, frontShare: 0.49, mu: 1.7, rearGrip: 1.12, peakSlip: [0.13, 0.112], slideFraction: 0.8, drag: 0.85, downforce: 1.7, ride: 12.5, damping: 0.56, bump: 0.085, maxBodyAngle: 0.07,
    brakes: 1.4, margin: 0.95, driveFront: 0.4, steerLock: 0.54, steerIn: 5, stability: 1.25, boost: 0.65, driftFill: 0.1, offroad: { dirt: 0.54, verge: 0.5, gravel: 0.45 }, offroadDrag: 1.2,
    torque: [[0, 2600], [5200, 2600], [6200, 2183], [7400, 1829], [9000, 1504], [11000, 1230], [13000, 1041], [15000, 902], [16500, 805], [17200, 250]],
    ratios: [5.22, 5.22], upshift: 0.05, launchRpm: 900,
  }),
  // Wide rear tyres, no aids to speak of, and a shove that turns up a second after it was ordered.
  wedge: build('wedge', {
    mass: 1180, cgHeight: 0.42, frontShare: 0.42, mu: 1.56, rearGrip: 1.13, driftRearGrip: 0.87, peakSlip: [0.142, 0.122], slideFraction: 0.82, drag: 0.555, downforce: 0.5, ride: 10.5, damping: 0.44, brakes: 0.95,
    steerLock: 0.62, steerIn: 5, counterSteer: 0.6, stability: 0.9, driftFill: 0.15, offroad: { dirt: 0.54, verge: 0.5 },
    torque: [[950, 270], [2500, 390], [3800, 570], [5000, 680], [6200, 675], [7000, 632], [7600, 565], [8100, 200]],
    ratios: [10.5, 10.6, 7.2, 5.15, 3.8, 2.8], upshift: 0.17, launchRpm: 4200, lag: { without: 0.42, seconds: 0.6, from: 0.3, full: 0.62 },
  }),
  // Hardly any drag and hardly any weight. The tail goes light with speed, and the wheel is never still up there.
  longtail: build('longtail', {
    mass: 840, cgHeight: 0.38, frontShare: 0.43, mu: 1.56, rearGrip: 1.15, driftRearGrip: 0.88, peakSlip: [0.15, 0.128], slideFraction: 0.84, drag: 0.335, downforce: 0.45, ride: 12, damping: 0.48, maxBodyAngle: 0.07, brakes: 1.2, margin: 0.95,
    steerLock: 0.56, steerIn: 5.8, counterSteer: 0.66, stability: 0.8, driftFill: 0.13, offroad: { verge: 0.44, dirt: 0.46, gravel: 0.4 }, offroadDrag: 1.2,
    torque: [[1200, 260], [3000, 390], [5000, 505], [6600, 560], [8000, 552], [8700, 505], [9100, 180]],
    ratios: [10.5, 10.8, 7.4, 5.3, 3.85, 2.72], upshift: 0.13, launchRpm: 5000, lightTail: 0.11,
  }),
  tuner: build('tuner', {
    mass: 1480, cgHeight: 0.46, frontShare: 0.52, mu: 1.58, rearGrip: 1.08, driftRearGrip: 0.87, peakSlip: [0.142, 0.128], slideFraction: 0.85, drag: 0.88, downforce: 1, ride: 11, damping: 0.5, maxBodyAngle: 0.1,
    brakes: 1.05, driveFront: 0.36, steerLock: 0.72, steerIn: 5.6, counterSteer: 0.64, driftFill: 0.17, offroad: { dirt: 0.64, verge: 0.58, gravel: 0.52 }, offroadDrag: 0.9,
    torque: [[950, 190], [2500, 300], [3800, 500], [4800, 780], [5800, 885], [7000, 870], [7800, 820], [8500, 715], [9000, 250]],
    ratios: [13, 13, 9.3, 7, 5.45, 4.3, 3.3], upshift: 0.09, launchRpm: 5200, lag: { without: 0.34, seconds: 0.42, from: 0.36, full: 0.6 },
  }),
  // More engine than tyre in every gear. It turns with the right foot and goes straight by request.
  muscle: build('muscle', {
    mass: 1620, cgHeight: 0.52, frontShare: 0.53, mu: 1.36, rearGrip: 1.1, driftRearGrip: 0.85, peakSlip: [0.165, 0.15], slideFraction: 0.87, drag: 1.15, downforce: 0.15, ride: 8.8, damping: 0.4, antiRoll: [0.34, 0.12], maxBodyAngle: 0.14,
    brakes: 0.85, steerLock: 0.74, steerIn: 4.7, counterSteer: 0.66, stability: 0.9, driftFill: 0.18, offroad: { dirt: 0.62, verge: 0.56 }, offroadDrag: 0.9,
    torque: [[800, 800], [2000, 1060], [3500, 1185], [5000, 1190], [6000, 1135], [6600, 1080], [7000, 1000], [7400, 350]],
    ratios: [10, 9.6, 6.5, 4.5, 3.08], upshift: 0.2, launchRpm: 3000, wheelspin: 1.62,
  }),
};

/**
 * A motor with one gear and an engine with a gearbox cannot share gearing. The pace then comes from a table of force by speed,
 * and the car keeps its own revs, geared so that they fit the top speed it now has.
 */
function ownRevs(own: VehicleSpec, even: VehicleSpec): VehicleSpec {
  const force = new Float32Array(Math.ceil((even.capability.topSpeed * 1.3) / FORCE_STEP) + 2).map((_, i) => maxDriveForce(even, i * FORCE_STEP) * NO_PAUSES);
  return { ...even, engine: { ...own.engine, lag: undefined, force, ratios: own.engine.ratios.map((r) => (r * own.capability.topSpeed) / even.capability.topSpeed) } };
}
/** What a gearbox loses to its changes, taken off a force that has none. */
const NO_PAUSES = 0.97;
const sameBox = (a: VehicleSpec, b: VehicleSpec): boolean => (a.engine.ratios.length > 2) === (b.engine.ratios.length > 2);

/** A rival's car with the player's pace: its own size and suspension, the player's power, grip and gearing per kilogram. */
export function balancedTo(own: VehicleSpec, player: VehicleSpec): VehicleSpec {
  if (own.id === player.id) return own;
  const m = own.mass / player.mass, e = player.engine, rr = own.radiusRear / player.radiusRear;
  const even: VehicleSpec = {
    ...own, mu: player.mu, rearGrip: player.rearGrip, driftRearGrip: player.driftRearGrip, slideFraction: player.slideFraction, peakSlipFront: player.peakSlipFront, peakSlipRear: player.peakSlipRear,
    surfaceGrip: player.surfaceGrip, surfaceDrag: player.surfaceDrag, drag: player.drag * m, downforce: player.downforce * m, driveFront: player.driveFront, wheelspin: player.wheelspin, lightTail: player.lightTail,
    brakeForce: player.brakeForce * m, handbrakeForce: player.handbrakeForce * m, steerRefAccel: player.steerRefAccel,
    boostPower: player.boostPower * m, boostMaxForce: player.boostMaxForce * m, capability: player.capability,
    engine: { ...e, torque: e.torque.map(([r, t]) => [r, t * m] as const), ratios: e.ratios.map((r) => r * rr), braking: e.braking * m },
  };
  return sameBox(own, player) ? even : ownRevs(own, even);
}

/** For races between people: everybody has the pace of one car, but keeps their own revs, so the gauge and the sound stay right. */
export function evenedTo(own: VehicleSpec, lead: VehicleSpec): VehicleSpec {
  const even = balancedTo(own, lead); if (even === own || !sameBox(own, lead)) return even;
  const e = even.engine, k = own.engine.redlineRpm / e.redlineRpm;
  return { ...even, engine: { ...e, idleRpm: own.engine.idleRpm, redlineRpm: own.engine.redlineRpm, launchRpm: e.launchRpm * k, torque: e.torque.map(([r, t]) => [r * k, t / k] as const), ratios: e.ratios.map((r) => r * k), braking: e.braking / k } };
}
