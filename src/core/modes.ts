import { CAR_IDS, type CarId, CARS } from './cars.ts';

/** The six places and the eight ways to drive them. Rules live in src/sim. */

export type MapId = 'dragon' | 'docks' | 'ring' | 'mesa' | 'arena' | 'strip';
export type ModeId = 'race' | 'drift' | 'driftrace' | 'monster' | 'rally' | 'grandprix' | 'trial' | 'drag';

export interface MapInfo {
  readonly id: MapId; readonly name: string; readonly place: string; readonly blurb: string;
  readonly time: string; readonly surface: 'Asphalt' | 'Wet asphalt' | 'Dirt' | 'Clay';
}
export const MAPS: Readonly<Record<MapId, MapInfo>> = {
  dragon: { id: 'dragon', name: 'Dragon Pass', place: 'Mountain road', blurb: 'Maples, a shrine, a cliff road and a tunnel under a sleeping dragon.', time: 'Golden hour', surface: 'Asphalt' },
  docks: { id: 'docks', name: 'Neon Docks', place: 'Harbour city', blurb: 'Rain on concrete, containers stacked to the sky and corners made for smoke.', time: 'Midnight rain', surface: 'Wet asphalt' },
  ring: { id: 'ring', name: 'Suzaku Ring', place: 'Grand Prix circuit', blurb: 'Wide, fast and full of grandstands. Fourteen corners, no excuses.', time: 'Race-day noon', surface: 'Asphalt' },
  mesa: { id: 'mesa', name: 'Red Mesa', place: 'Desert stage', blurb: 'Open desert, blind crests, long jumps and dust you can taste.', time: 'Late afternoon', surface: 'Dirt' },
  arena: { id: 'arena', name: 'Oni Dome', place: 'Stadium', blurb: 'Clay, ramps, a wall of noise and rows of cars nobody will miss.', time: 'Under floodlights', surface: 'Clay' },
  strip: { id: 'strip', name: 'Raven Field', place: 'Airfield drag strip', blurb: 'A closed runway, two lanes, a light tree and four hundred metres of rubber.', time: 'Friday night', surface: 'Asphalt' },
};
export const MAP_IDS: readonly MapId[] = ['dragon', 'docks', 'ring', 'mesa', 'arena', 'strip'];

export interface ModeInfo {
  readonly id: ModeId; readonly name: string; readonly blurb: string;
  /** One line that says how to win. */
  readonly goal: string;
  readonly maps: readonly MapId[]; readonly cars: readonly CarId[];
  readonly laps: readonly number[]; readonly defaultLaps: number;
  readonly rivals: readonly number[]; readonly defaultRivals: number;
  /** What decides the result. */
  readonly rank: 'position' | 'score' | 'time';
}
// Within a list the first car is the one a mode falls back to, and the one everybody is evened to in a live room.
const SLIDERS: readonly CarId[] = ['drift', 'sports', 'vintage', 'coupe', 'tuner', 'muscle'], FORMULA: readonly CarId[] = CAR_IDS.filter((c) => CARS[c].class === 'Formula');
/** Road and track cars far quicker than the rest. They meet each other, see rivalPool in src/sim/rivals.ts. */
const HYPER: readonly CarId[] = CAR_IDS.filter((c) => CARS[c].class === 'Hyper');
export const MODES: Readonly<Record<ModeId, ModeInfo>> = {
  race: { id: 'race', name: 'Street race', blurb: 'Eight cars, one road.', goal: 'Cross the line first.', maps: ['dragon', 'docks', 'ring'], cars: ['sports', 'drift', 'vintage', 'rally', 'gt3', 'coupe', 'hatch', 'wedge', 'longtail', 'tuner', 'muscle', ...HYPER, ...FORMULA], laps: [1, 2, 3, 5], defaultLaps: 2, rivals: [3, 5, 7], defaultRivals: 5, rank: 'position' },
  drift: { id: 'drift', name: 'Drift attack', blurb: 'You, the road and your tyres.', goal: 'Chain drifts, bank points, take the medal.', maps: ['docks', 'dragon'], cars: SLIDERS, laps: [1, 2, 3], defaultLaps: 2, rivals: [0], defaultRivals: 0, rank: 'score' },
  driftrace: { id: 'driftrace', name: 'Drift battle', blurb: 'Everyone sideways at once.', goal: 'Most drift points after the last lap wins.', maps: ['docks', 'dragon'], cars: SLIDERS, laps: [1, 2, 3], defaultLaps: 2, rivals: [3, 5], defaultRivals: 3, rank: 'score' },
  monster: { id: 'monster', name: 'Monster race', blurb: 'Ramps, clay and cars to flatten.', goal: 'Smash cars for boost and finish first.', maps: ['arena'], cars: ['monster', 'van'], laps: [3, 5, 8], defaultLaps: 5, rivals: [3, 5], defaultRivals: 3, rank: 'position' },
  rally: { id: 'rally', name: 'Cross-country', blurb: 'Dirt, crests and big air.', goal: 'Survive the desert and finish first.', maps: ['mesa'], cars: ['rally', 'monster', 'vintage', 'hatch', 'buggy', 'van'], laps: [1, 2, 3], defaultLaps: 2, rivals: [3, 5, 7], defaultRivals: 5, rank: 'position' },
  grandprix: { id: 'grandprix', name: 'Grand Prix', blurb: 'Formula cars, five red lights.', goal: 'Brake late, stay on, finish first.', maps: ['ring'], cars: FORMULA, laps: [2, 3, 5, 10], defaultLaps: 3, rivals: [3, 5, 7], defaultRivals: 7, rank: 'position' },
  trial: { id: 'trial', name: 'Time trial', blurb: 'An empty road and a clock.', goal: 'Beat your best lap.', maps: ['dragon', 'docks', 'ring', 'mesa', 'arena'], cars: CAR_IDS, laps: [3, 5, 10], defaultLaps: 3, rivals: [0], defaultRivals: 0, rank: 'time' },
  drag: { id: 'drag', name: 'Drag race', blurb: 'A quarter mile, two lanes, no corners.', goal: 'Leave on green, hit every shift, win more runs.', maps: ['strip'], cars: CAR_IDS, laps: [1, 3, 5], defaultLaps: 3, rivals: [1], defaultRivals: 1, rank: 'position' },
};
export const MODE_IDS: readonly ModeId[] = ['race', 'drift', 'driftrace', 'monster', 'rally', 'grandprix', 'trial', 'drag'];

export type Medal = 'gold' | 'silver' | 'bronze';
/** Drift points per lap needed for each medal, by map. Multiply by the number of laps. */
export const DRIFT_MEDALS: Readonly<Partial<Record<MapId, Readonly<Record<Medal, number>>>>> = {
  docks: { bronze: 6000, silver: 12000, gold: 20000 },
  dragon: { bronze: 5000, silver: 10000, gold: 18000 },
};
export function driftMedal(map: MapId, laps: number, score: number): Medal | null {
  const m = DRIFT_MEDALS[map]; if (!m) return null;
  return score >= m.gold * laps ? 'gold' : score >= m.silver * laps ? 'silver' : score >= m.bronze * laps ? 'bronze' : null;
}
/** The nearest combination the mode allows. */
export function fitMode(mode: ModeId, map: MapId, car: CarId): { map: MapId; car: CarId } {
  const m = MODES[mode];
  return { map: m.maps.includes(map) ? map : m.maps[0]!, car: m.cars.includes(car) ? car : m.cars[0]! };
}
