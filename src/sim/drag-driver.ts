import type { CarId } from '../core/cars.ts';
import { clamp, lerp } from '../core/math.ts';
import type { Difficulty } from '../core/types.ts';
import { launchBand, shiftBand } from './drag-gears.ts';
import type { VehicleSpec } from './specs.ts';

/** The rival on the drag strip. It works the same pedals, clutch and lever as a player, only with drawn nerves. */

interface Nerves {
  /** Seconds after green at which the clutch comes up: middle and spread. Before green means it read the ambers. */
  readonly go: readonly [number, number];
  /** Chance of a launch and of a shift that is only good, or plainly missed. */
  readonly fairLaunch: number; readonly badLaunch: number; readonly fairShift: number; readonly badShift: number;
  /** Chance of jumping the light. */
  readonly jump: number;
  /** Seconds the boost button is late. */
  readonly boostLate: readonly [number, number];
  /** Share of the car's power it dares to use. */
  readonly nerve: number;
}
const NERVES: Readonly<Record<Difficulty | 'autopilot', Nerves>> = {
  easy: { go: [0.27, 0.08], fairLaunch: 0.45, badLaunch: 0.45, fairShift: 0.5, badShift: 0.4, jump: 0, boostLate: [0.8, 2.5], nerve: 0.95 },
  medium: { go: [0.1, 0.07], fairLaunch: 0.6, badLaunch: 0.12, fairShift: 0.55, badShift: 0.1, jump: 0.02, boostLate: [0.2, 1.2], nerve: 0.985 },
  hard: { go: [-0.08, 0.05], fairLaunch: 0.3, badLaunch: 0.03, fairShift: 0.25, badShift: 0.02, jump: 0.04, boostLate: [0, 0.4], nerve: 1 },
  extreme: { go: [-0.14, 0.025], fairLaunch: 0.1, badLaunch: 0, fairShift: 0.1, badShift: 0, jump: 0.01, boostLate: [0, 0.12], nerve: 1 },
  autopilot: { go: [-0.1, 0.03], fairLaunch: 0.2, badLaunch: 0, fairShift: 0.2, badShift: 0, jump: 0, boostLate: [0, 0.2], nerve: 1 },
};
/** Room kept between the latest honest launch and a red light, seconds. */
const NO_JUMP = 0.02;

/** What a driver does with hands and feet in one step. */
export interface DragHands { throttle: number; launch: boolean; shift: -1 | 0 | 1; boost: boolean }

export class DragDriver {
  readonly power: number;
  private readonly n: Nerves; private readonly rnd: () => number; private readonly V: VehicleSpec; private readonly car: CarId;
  private goAt = 0; private revs = 0; private boostAt = 0; private shiftAt = Infinity; private gear = 0; private armedFor = 0;

  constructor(skill: Difficulty | 'autopilot', V: VehicleSpec, car: CarId, rnd: () => number) { this.n = NERVES[skill]; this.power = this.n.nerve; this.V = V; this.car = car; this.rnd = rnd; }

  /**
   * Draws this run's nerves.
   * @param roll seconds the car needs from the clutch to leaving the beams
   */
  plan(roll: number): void {
    const { n, rnd } = this, [lo, bestLo, bestHi, hi] = launchBand(this.V, this.car), red = this.V.engine.redlineRpm;
    const wobble = (rnd() + rnd() - 1) * 1.6;
    this.goAt = rnd() < n.jump ? -roll - 0.01 - rnd() * 0.08 : Math.max(-roll + NO_JUMP, n.go[0] + wobble * n.go[1]);
    const r = rnd(), side = rnd() < 0.5;
    this.revs = r < n.badLaunch ? (side ? lo * lerp(0.6, 0.9, rnd()) : lerp(hi, red, 0.15 + 0.5 * rnd())) : r < n.badLaunch + n.fairLaunch ? (side ? lerp(lo, bestLo, 0.3 + 0.5 * rnd()) : lerp(bestHi, hi, 0.2 + 0.5 * rnd())) : lerp(bestLo, bestHi, 0.3 + 0.4 * rnd());
    this.boostAt = lerp(n.boostLate[0], n.boostLate[1], rnd()); this.armedFor = 0; this.gear = 0; this.shiftAt = Infinity;
  }

  /** Holds the revs while staged and leaves when it is time. `clock` is seconds since green, negative before. */
  wait(rpm: number, clock: number, out: DragHands): void { out.throttle = rpm < this.revs ? 1 : 0; out.launch = clock >= this.goAt; out.shift = 0; out.boost = false; }

  drive(rpm: number, gear: number, shifting: boolean, armed: boolean, dt: number, out: DragHands): void {
    out.throttle = 1; out.launch = false; out.shift = 0;
    if (gear !== this.gear) { this.gear = gear; this.shiftAt = this.point(gear); }
    if (!shifting && rpm >= this.shiftAt) out.shift = 1;
    this.armedFor += armed ? dt : 0; out.boost = armed && this.armedFor > this.boostAt;
  }

  private point(gear: number): number {
    const { good, best } = shiftBand(this.V, gear), red = this.V.engine.redlineRpm, r = this.rnd(), k = this.rnd();
    if (gear < 1 || gear >= this.V.engine.ratios.length - 1) return Infinity;
    if (r < this.n.badShift) return lerp(good * 0.9, good, k);
    return clamp(r < this.n.badShift + this.n.fairShift ? lerp(good, best, 0.2 + 0.7 * k) : lerp(best, red, 0.1 + 0.6 * k), 0, red * 0.985);
  }
}
