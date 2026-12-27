import { type CarClass, type CarId, CARS } from '../core/cars.ts';
import { MODES, type ModeId } from '../core/modes.ts';

/** Which cars the computer drivers bring. */

/** Different models a mixed grid may hold, counting the player's. Each one has to be downloaded and drawn. */
export const MODELS_PER_GRID = 3;
/** Classes that only race their own kind; everything else mixes on the road. */
const APART: ReadonlySet<CarClass> = new Set(['Hyper', 'Monster', 'Formula']);
/** Thirty years and all the downforce apart from the other formula cars, so they race each other. */
const ONE_MAKE: ReadonlySet<CarId> = new Set(['f67']);

/** Cars that may line up beside the player's in this mode. */
export function rivalPool(mode: ModeId, player: CarId): CarId[] {
  if (ONE_MAKE.has(player)) return [];
  const own = CARS[player].class;
  return MODES[mode].cars.filter((c) => c !== player && !ONE_MAKE.has(c) && (CARS[c].class === own || (!APART.has(own) && !APART.has(CARS[c].class))));
}

/** The cars of the rivals: the player's model and two others from the pool, in turn. */
export function rivalCars(mode: ModeId, player: CarId, rivals: number, rnd: () => number): CarId[] {
  if (rivals <= 0) return [];
  const others = rivalPool(mode, player);
  for (let i = others.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [others[i], others[j]] = [others[j]!, others[i]!]; }
  const pool = [player, ...others.slice(0, MODELS_PER_GRID - 1)];
  return Array.from({ length: rivals }, (_, i) => pool[(i + 1) % pool.length]!);
}

/** The car whose pace everybody has in a race between people: the first of the mode, or the Hyper car when nobody brought anything slower. */
export function leadCar(mode: ModeId, cars: readonly CarId[]): CarId {
  return cars.every((c) => CARS[c].class === 'Hyper') ? 'hyper' : MODES[mode].cars[0]!;
}
