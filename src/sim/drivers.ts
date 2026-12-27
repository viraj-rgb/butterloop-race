import type { Difficulty } from '../core/types.ts';

/** Invented rival drivers. Any likeness to a real racer is accidental. */
export const DRIVER_NAMES: readonly string[] = [
  'Yuna Kaito', 'Matteo Sol', 'Freya Lind', 'Diego Nara', 'Amara Osei', 'Ilya Vance', 'Sanne Kooi',
];

export interface DriverSkill {
  /** Share of the car's grip used for the speed profile. */
  grip: number;
  /** Share of braking capability used. */
  braking: number;
  /** Scale on the whole target-speed profile (straights included). */
  speed: number;
  /** Lateral offset added to the racing line, m. */
  lineBias: number;
  /** Mistakes per minute. */
  mistakes: number;
  /** 0..1 eagerness to pass. */
  aggression: number;
  /** Boost earned just by driving, share of a full tank per second. It stands in for the drifts a player fills it with. */
  boostFill: number;
  /** Share of pace given away when far ahead of the player, and found when far behind. */
  ease: number; chase: number;
}

interface Pace {
  /** Share of the car's measured grip, and a scale on target speed. */
  readonly grip: number; readonly speed: number;
  /** Least share of the braking used, and how much more some drivers find. */
  readonly braking: readonly [number, number];
  /** Grip between the first driver and the last. */
  readonly spread: number;
  /** Width of the band of lines the drivers choose from, m. */
  readonly wander: number;
  readonly mistakes: number; readonly boostFill: number; readonly ease: number; readonly chase: number;
}
const RELAXED = { braking: [0.92, 0.06], spread: 0.04, wander: 0.8, boostFill: 0, ease: 0.022, chase: 0.018 } as const;
/** Pace of each difficulty. Extreme drivers have the player's own car, but use all of it, and they do not wait. */
export const DIFFICULTY_PACE: Readonly<Record<Difficulty, Pace>> = {
  easy: { ...RELAXED, grip: 0.78, speed: 0.9, mistakes: 1.1 },
  medium: { ...RELAXED, grip: 0.88, speed: 0.965, mistakes: 0.6 },
  hard: { ...RELAXED, grip: 0.95, speed: 1, mistakes: 0.3 },
  extreme: { grip: 1.06, speed: 1.02, braking: [1, 0.04], spread: 0.025, wander: 0.4, mistakes: 0.05, boostFill: 0.08, ease: 0, chase: 0.018 },
};

/**
 * Per-driver skill. Index 0 is the strongest; the spread across the field is
 * a few per cent of grip so the order shuffles but the field stays together.
 */
export function driverSkill(index: number, difficulty: Difficulty, rnd: () => number): DriverSkill {
  const pace = DIFFICULTY_PACE[difficulty];
  const spread = pace.spread * (index / 6) + (rnd() - 0.5) * 0.012;
  return {
    grip: pace.grip * (1.015 - spread),
    braking: pace.braking[0] + rnd() * pace.braking[1],
    speed: pace.speed * (1.006 - spread * 0.4),
    lineBias: (rnd() - 0.5) * pace.wander,
    mistakes: pace.mistakes * (0.7 + rnd() * 0.6),
    aggression: 0.35 + rnd() * 0.6,
    boostFill: pace.boostFill, ease: pace.ease, chase: pace.chase,
  };
}

/** Skill used when the AI drives the player's car (attract mode, after the finish). */
export const AUTOPILOT_SKILL: DriverSkill = { grip: 0.86, braking: 0.92, speed: 0.97, lineBias: 0, mistakes: 0, aggression: 0.3, boostFill: 0, ease: 0.022, chase: 0.018 };
