import type { CarId } from './cars.ts';
import type { TimeId, WeatherId } from './conditions.ts';

/** Drag racing: the measured strip and what a run is made of. The rules are in src/sim/drag-*.ts. */

/** Metres from the start beams. */
export const SIXTY_FEET = 18.288, EIGHTH_MILE = 201.168, QUARTER_MILE = 402.336;
/** A tyre has to roll this far before the stage beam sees daylight behind it. The clock of a run starts there. */
export const ROLLOUT = 0.3;
/** Middle of each lane, metres from the centre line, and half the width of the wall between them. */
export const LANE_OFFSET = 4.4, DIVIDER_HALF = 0.32;
/** Where the front wheels stand for the burnout, metres before the beams. */
export const BURNOUT_BACK = 7.4;
export const BURNOUT_BOX = { from: -13.6, to: -8 } as const;

export type GearChoice = 'manual' | 'auto';
export type LaunchGrade = 'bog' | 'good' | 'perfect' | 'spin' | 'auto';
export type ShiftGrade = 'early' | 'good' | 'perfect' | 'over';
/** What the strip is doing. 'slip' is the beat after a run, 'over' the end of the match. */
export type DragStage = 'burnout' | 'roll' | 'staged' | 'tree' | 'run' | 'slip' | 'over';

/** One lane's time slip. Times in seconds, speeds in m/s; null means not reached. */
export interface DragSlip {
  readonly car: number; readonly name: string; readonly isPlayer: boolean; readonly model: CarId; readonly colour: number;
  /** -1 left, 1 right. */
  readonly lane: -1 | 1;
  /** Green light to leaving the beams. Negative means a red light. */
  reaction: number | null; red: boolean;
  /** Counted from leaving the beams. */
  sixty: number | null; eighth: number | null; et: number | null;
  eighthSpeed: number | null; trap: number | null;
  launch: LaunchGrade | null;
  shifts: number; perfectShifts: number;
}
export type DragReason = 'finish' | 'red' | 'out';
/** A finished run, as shown on the boards and handed to records and leaderboards. */
export interface DragRun {
  readonly run: number;
  readonly slips: readonly Readonly<DragSlip>[];
  /** Car id of the winner and why it won. */
  readonly winner: number; readonly reason: DragReason;
  /** Seconds between the two at the finish, or null when one of them never got there. */
  readonly margin: number | null;
  readonly gears: GearChoice; readonly time: TimeId; readonly weather: WeatherId;
}

export interface DragState {
  stage: DragStage;
  /** Seconds in this stage. */
  since: number;
  /** 1-based run and the most there can be. */
  run: number; readonly of: number;
  /** Runs won, by car id. */
  readonly wins: number[];
  /** Bulbs, by car id where there is one per lane. */
  readonly pre: boolean[]; readonly staged: boolean[]; ambers: number; green: boolean; readonly red: boolean[];
  /** Tyre warmth by car id, 0..1. */
  readonly heat: number[];
  /** Runs of this match so far, and the slips being written now, by car id. */
  readonly history: DragRun[]; slips: DragSlip[];
  readonly gears: GearChoice;
  /** The player's revs for the launch, rpm: hooks between lo and hi, best between the inner two. */
  launchBand: readonly [lo: number, bestLo: number, bestHi: number, hi: number];
  /** Shift points of the gear the player is in, rpm. */
  shiftGood: number; shiftBest: number;
  /** The player is off the line. */
  launched: boolean;
  /** The boost charge may be fired. */
  armed: boolean;
  /** Car id of the match winner once it is over. */
  winner: number | null;
}
