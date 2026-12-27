/**
 * Contracts shared by the simulation, renderer, audio and interface.
 *
 * Axes: +x east, +y up, +z south. A car at yaw 0 faces -z.
 * forward = (-sin yaw, -cos yaw), right = (cos yaw, -sin yaw) in (x, z).
 * Positive yaw turns left. Positive pitch is nose up. Positive roll lifts the
 * right side. These match a three.js Euler in 'YXZ' order.
 */

import type { CarId } from './cars.ts';
import type { TimeId, WeatherId } from './conditions.ts';
import type { DragRun, DragState, GearChoice, LaunchGrade, ShiftGrade } from './drag.ts';
import type { MapId, ModeId } from './modes.ts';
import type { FirePlan } from '../sim/dragon-fire.ts';

export interface ControlInput {
  /** -1 full left .. +1 full right. */
  steer: number;
  /** 0..1 */ throttle: number;
  /** 0..1. Reverses when the car is nearly stationary. */ brake: number;
  handbrake: boolean;
  boost: boolean;
  /** A gear asked for since the last frame: 1 up, -1 down. Only the drag strip listens. */
  shift?: -1 | 0 | 1;
}

export const NEUTRAL_INPUT: ControlInput = { steer: 0, throttle: 0, brake: 0, handbrake: false, boost: false };

/** 'dirt' is a course meant to be driven; 'verge' is grass or sand beside a road; 'gravel' is a run-off trap. */
export type SurfaceKind = 'road' | 'kerb' | 'verge' | 'dirt' | 'gravel' | 'air';

/** Wheel order everywhere: front left, front right, rear left, rear right. */
export interface WheelState {
  /** Vertical wheel travel relative to rest, metres. Positive means pushed up into the arch. */
  travel: number;
  /** Accumulated rolling angle, radians. */
  spin: number;
  /** Rolling speed, rad/s. */
  spinSpeed: number;
  /** 0 grip .. 1 fully sliding. Drives smoke, marks and squeal. */
  slide: number;
  surface: SurfaceKind;
  /** Ground contact point in world space. */
  x: number; y: number; z: number;
}

export interface CarState {
  readonly id: number;
  readonly name: string;
  readonly isPlayer: boolean;
  readonly car: CarId;
  /** Index into CARS[car].colours. */
  colour: number;
  /** World position of the point on the ground under the car's centre, on suspension at rest. */
  x: number; y: number; z: number;
  yaw: number; pitch: number; roll: number;
  /** World velocity, m/s. */
  vx: number; vy: number; vz: number;
  yawRate: number;
  /** Signed speed along the car's nose, m/s. */
  speed: number;
  /** Signed sideways speed, m/s, positive to the right. */
  lateralSpeed: number;
  /** Front wheel angle in radians, positive right. */
  steerAngle: number;
  /** Actual pedals after assists, 0..1. */
  throttle: number; brake: number; handbrake: boolean;
  rpm: number;
  /** -1 reverse, 0 neutral, 1 up to CARS[car].gears. */
  gear: number;
  shifting: boolean;
  /** 0..1 boost charge. */
  boost: number;
  boosting: boolean;
  drifting: boolean;
  /** 0..1 slipstream strength. */
  draft: number;
  /** 0..1 turbulence from a car close ahead. */
  dirtyAir?: number;
  /** 0..1 slingshot left after pulling out of a tow. */
  sling?: number;
  airborne: boolean;
  wheels: [WheelState, WheelState, WheelState, WheelState];
  /** Lap position, metres from the line, and lateral offset (positive right). */
  s: number; d: number;
  /** Laps completed. 0 while on the first lap. */
  lap: number;
  /** Monotonic race distance used for ordering, metres. */
  progress: number;
  /** 1-based race position. */
  place: number;
  finished: boolean;
  finishTime: number;
  lapTimes: number[];
  /** Time on the current lap, seconds. */
  lapTime: number;
  wrongWay: boolean;
  /** Banked drift points. */
  score: number;
  /** The drift chain in progress; `points` is 0 when there is none. It is worth points * multiplier when banked. */
  chain: DriftChain;
  /** Cars flattened in the arena. */
  smashed: number;
  /** 0 clean .. 1 black from the dragon's fire. Fades by itself. */
  soot: number;
}

export interface DriftChain {
  points: number; multiplier: number;
  /** 1 while sliding, falling to 0 when the chain is about to be banked. */
  hold: number;
  /** Degrees between nose and travel. */
  angle: number;
}

export type RacePhase = 'idle' | 'countdown' | 'racing' | 'finished';
export type Difficulty = 'easy' | 'medium' | 'hard' | 'extreme';

export interface RaceConfig {
  mode: ModeId; map: MapId; car: CarId;
  /** Left out means the place's own time and weather. */
  time?: TimeId; weather?: WeatherId;
  laps: number;
  /** Computer opponents, 0..7. 0 is a time trial. */
  rivals: number;
  difficulty: Difficulty;
  playerColour: number;
  /** Seconds before the green light. */
  countdown: number;
  /** Fire on the last lap of Dragon Pass. Left out means on. */
  dragonFire?: boolean;
  /** Drag racing only. Left out means by hand. */
  gears?: GearChoice;
}

/** `force` is a speed in m/s: closing speed for impacts, fall speed for landings. */
export type SimEvent =
  | { type: 'countdown'; value: 3 | 2 | 1 }
  | { type: 'go' }
  | { type: 'impact'; car: number; other: number | null; force: number; x: number; y: number; z: number; scrape: boolean }
  | { type: 'land'; car: number; force: number }
  | { type: 'shift'; car: number; gear: number; up: boolean }
  | { type: 'backfire'; car: number }
  | { type: 'boost'; car: number; on: boolean }
  | { type: 'checkpoint'; car: number; index: number }
  | { type: 'lap'; car: number; lap: number; time: number; best: boolean }
  | { type: 'place'; car: number; from: number; to: number }
  | { type: 'reset'; car: number }
  | { type: 'finish'; car: number; place: number; time: number }
  /** Drag strip: both staged, an amber (1 to 3), or green. */
  | { type: 'tree'; light: 'staged' | 1 | 2 | 3 | 'green' }
  | { type: 'redlight'; car: number }
  | { type: 'launch'; car: number; grade: LaunchGrade }
  /** How an upshift by hand was timed. The 'shift' event still follows. */
  | { type: 'shiftgrade'; car: number; grade: ShiftGrade }
  /** Both lanes are done. Everything records and leaderboards need is in `run`. */
  | { type: 'dragrun'; run: DragRun }
  /** Both cars are back at the burnout box. */
  | { type: 'dragreset'; run: number }
  /** A drift chain ended: `points` were banked, or lost to a crash. */
  | { type: 'drift'; car: number; points: number; multiplier: number; lost: boolean }
  /** A parked car was flattened. `id` indexes the map's crushables. */
  | { type: 'smash'; car: number; id: number; x: number; y: number; z: number }
  /** Wheels back on the ground after a real jump. */
  | { type: 'jump'; car: number; seconds: number; metres: number }
  /** Drove into the dragon's fire. `visit` indexes FirePlan.visits. */
  | { type: 'burn'; car: number; visit: number };

export interface RaceState {
  phase: RacePhase;
  /** Race clock in seconds, 0 at the green light. */
  clock: number;
  /** Seconds left before the green light. */
  countdown: number;
  config: RaceConfig;
  cars: CarState[];
  player: CarState;
  /** Where and when the dragon breathes fire. Null until the first car starts its last lap, and in races without fire. */
  fire: FirePlan | null;
  /** The strip, in drag races only. */
  drag?: DragState | null;
}

export interface ResultRow {
  id: number; name: string; colour: number; isPlayer: boolean;
  place: number;
  /** Finish time, or an estimate if the car was still running. */
  time: number;
  estimated: boolean;
  bestLap: number | null;
  car: CarId;
  score: number;
  /** Left an online race, or was still out when it was over. */
  retired?: boolean;
}

export type QualityTier = 'low' | 'medium' | 'high' | 'ultra';
export type CameraMode = 'chase' | 'far' | 'bonnet';

export interface Settings {
  quality: QualityTier | 'auto';
  camera: CameraMode;
  units: 'kmh' | 'mph';
  masterVolume: number; musicVolume: number; effectsVolume: number;
  muted: boolean;
  motionBlur: boolean;
  cameraShake: boolean;
  dragonFire: boolean;
  /** Gears on the drag strip. */
  dragGears: GearChoice;
  steeringAssist: boolean;
  touchSteer: 'buttons' | 'tilt';
  showFps: boolean;
}

export interface Best {
  /** Fastest lap, seconds. */
  lap: number | null;
  /** Fastest full race by number of laps. */
  time: Record<string, number>;
  /** Highest drift score by number of laps. */
  score: Record<string, number>;
}

export interface SaveData {
  version: 2;
  settings: Settings;
  /** Keyed by bestKey(mode, map, car, weather). */
  best: Record<string, Best>;
  races: number; wins: number;
  /** Chosen finish per car. */
  colours: Record<CarId, number>;
  config: Pick<RaceConfig, 'mode' | 'map' | 'car' | 'laps' | 'rivals' | 'difficulty'> & { time: TimeId; weather: WeatherId };
}

/** 0..1 severity from an event's force in m/s. */
export const impactLevel = (force: number): number => Math.min(1, Math.sqrt(Math.max(0, force) / 25));
export const landingLevel = (force: number): number => Math.min(1, Math.sqrt(Math.max(0, force) / 10));
