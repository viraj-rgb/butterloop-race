import { smoothstep } from '../core/math.ts';
import type { ControlInput, SimEvent } from '../core/types.ts';
import type { SimCar } from './sim-car.ts';

/**
 * Boost ("dragon breath"): drifting fills it, clean slipstreaming fills it
 * slowly, holding boost drains it in about 3.5 s. The thrust itself is applied
 * by the vehicle while `boosting` is set.
 */

/** Boost runs until it is empty, then needs this much before it lights again, so it never flickers. */
const BOOST_EMPTY = 0.002, BOOST_RELIGHT = 0.06;

export function updateBoost(
  c: SimCar, input: ControlInput, racing: boolean, dt: number,
  push: (e: SimEvent) => void, fill = 0,
): void {
  const car = c.state;
  if (racing && !car.finished) {
    if (car.drifting) car.boost += c.phys.v.driftFill * dt * smoothstep(0.17, 0.45, Math.abs(c.phys.rearSlip)) * smoothstep(10, 25, car.speed);
    car.boost += (c.phys.v.draftFill * car.draft + fill) * dt;
  }
  const want = racing && input.boost && car.boost > (car.boosting ? BOOST_EMPTY : BOOST_RELIGHT);
  if (want) car.boost -= c.phys.v.boostDrain * dt;
  car.boost = Math.min(1, Math.max(0, car.boost));
  if (want !== car.boosting) {
    car.boosting = want;
    push({ type: 'boost', car: car.id, on: want });
  }
}
