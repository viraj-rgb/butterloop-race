import { mulberry32 } from '../core/math.ts';
import type { Track } from '../core/track.ts';
import type { Difficulty, RaceConfig, SimEvent } from '../core/types.ts';
import { clampLapTime, type FireCue, firePlan, type FirePlan, type FireVisit, hasFire, lapShare, laneWeight, visitAt } from './dragon-fire.ts';
import type { SimCar } from './sim-car.ts';

/** What the fire does in a race: when the plan is made, who sees it coming, and what it costs to drive through it. */

/** Share of its speed a car loses each second in the flames, and the speed it always keeps, m/s. */
const DRAG = 0.95, KEEP_SPEED = 15;
const BOOST_LOSS = 1.6;
const SOOT_IN = 1.7, SOOT_FADE = 1 / 16;
/** A car this far out of the flames is out of them; the next time counts as new. */
const FORGET_SECONDS = 1;
/** Time a standing start costs against a flying lap. */
const START_LOSS = 3.2;
/** Share of rivals who do not see it coming, for each stop of the dragon. */
const ASLEEP: Readonly<Record<Difficulty, number>> = { easy: 0.34, medium: 0.1, hard: 0.03, extreme: 0 };
/** The leader's pace on a course nobody has lapped yet, against the car's ideal lap. */
const FIRST_LAP_PACE = 1.06;

/** The fire of one race. */
export class FireBook {
  plan: FirePlan | null = null;
  private enabled = false; private seed = 0; private length = 1; private idealLap = 90; private difficulty: Difficulty = 'medium';
  private readonly lastHit: number[] = [];
  /** Per visit and car, whether that driver keeps to the open lane. */
  private awake: boolean[][] = [];
  private track: Track | null = null;
  /** Set each step for the drivers: the stop that matters now. */
  visit: FireVisit | null = null;
  private clock = 0;

  /** Before a race. `idealLap` is the time the player's car could do at best. */
  reset(track: Track, config: RaceConfig, seed: number, idealLap: number, cars: number): void {
    this.track = track; this.length = track.length; this.seed = seed >>> 0; this.idealLap = idealLap; this.difficulty = config.difficulty;
    this.enabled = config.dragonFire !== false && hasFire(config.mode, config.map);
    this.plan = null; this.visit = null; this.awake = []; this.lastHit.length = 0; for (let i = 0; i < cars; i++) this.lastHit.push(-99);
    if (this.enabled) lapShare(track); // worked out now, not in the middle of the race
  }

  /** Watches for the first car to start the last lap. Returns the cue once, when that happens. */
  watch(cars: readonly SimCar[], laps: number, clock: number): FireCue | null {
    if (!this.enabled || this.plan) return null;
    for (const c of cars) {
      if (!c.race.started || c.state.lap < laps - 1) continue;
      const times = c.state.lapTimes, last = times[times.length - 1];
      const lapTime = last === undefined ? this.idealLap * FIRST_LAP_PACE + START_LOSS : times.length === 1 ? last - START_LOSS : last;
      return { lastLapStartClock: clock, seed: this.seed, lapTime: clampLapTime(lapTime, this.idealLap * FIRST_LAP_PACE) };
    }
    return null;
  }

  /** Makes the plan. Also used to hand every device in an online race the same cue. */
  begin(cue: FireCue): void {
    if (!this.enabled || !this.track) return;
    this.plan = firePlan(this.track, cue);
    const rnd = mulberry32(cue.seed * 7 + 3), share = ASLEEP[this.difficulty];
    this.awake = this.plan.visits.map(() => this.lastHit.map((_, i) => rnd() >= share || i === 0));
  }

  /** Call once per step before the drivers decide. */
  look(clock: number): void { this.clock = clock; this.visit = this.plan ? visitAt(this.plan, clock) : null; }

  /** How strongly driver `id` keeps to the open lane at lap distance s, 0..1. */
  weight(id: number, s: number): number {
    const v = this.visit; if (!v || !this.awake[v.index]?.[id]) return 0;
    return laneWeight(v, s, this.clock, this.length);
  }

  /** True while this point of the road is in flames. */
  burning(s: number, d: number, clock: number, room = 0): boolean {
    const v = this.visit; if (!v || s < v.s0 || s > v.s1 || d < v.d0 - room || d > v.d1 + room) return false;
    for (const z of v.zones) if (clock >= z.burnFrom && clock < z.burnTo) return true;
    return false;
  }

  /** Slows, scorches and empties the boost of every car in the flames. Never stops one, never resets one. */
  step(cars: readonly SimCar[], clock: number, dt: number, push: (e: SimEvent) => void, lose: (id: number) => void): void {
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i]!, car = c.state;
      const inside = this.visit !== null && !car.finished && !car.airborne && this.burning(car.s, car.d, clock);
      if (!inside) { if (car.soot > 0) car.soot = Math.max(0, car.soot - SOOT_FADE * dt); continue; }
      const p = c.phys, v = Math.hypot(p.vx, p.vz);
      if (v > KEEP_SPEED) { const k = Math.max(KEEP_SPEED / v, 1 - DRAG * dt); p.vx *= k; p.vz *= k; }
      car.boost = Math.max(0, car.boost - BOOST_LOSS * dt);
      car.soot = Math.min(1, car.soot + SOOT_IN * dt);
      if (clock - this.lastHit[i]! > FORGET_SECONDS) { lose(car.id); push({ type: 'burn', car: car.id, visit: this.visit!.index }); }
      this.lastHit[i] = clock;
    }
  }
}
