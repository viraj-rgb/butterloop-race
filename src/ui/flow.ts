import { lengthLabel } from './drag-copy.ts';
import { byClass, CAR_CLASSES, CAR_IDS, CARS, type CarId } from '../core/cars.ts';
import { DRIFT_MEDALS, MAP_IDS, MAPS, type MapId, type Medal, MODE_IDS, MODES, type ModeId } from '../core/modes.ts';
import type { Best, RaceConfig, SaveData } from '../core/types.ts';
import { fitConditions, NATIVE, surfaceClass, type SurfaceClass, WEATHER_IDS } from '../core/conditions.ts';
import { bestKey, DIFFICULTIES } from '../core/save.ts';
import { hourLabel } from './conditions-copy.ts';


/** Pure flow logic for menus, setup and results. No DOM, so it is tested in Node. */

/** Seconds of countdown the interface asks the simulation for. */
export const RACE_COUNTDOWN = 4;

export type SetupStep = 'mode' | 'place' | 'car' | 'race';
export type SetupConfig = SaveData['config'];


/** The steps a mode needs. A mode with one place skips the place step. */
export function setupSteps(mode: ModeId): SetupStep[] {
  return MODES[mode].maps.length > 1 ? ['mode', 'place', 'car', 'race'] : ['mode', 'car', 'race'];
}

export function nextStep(mode: ModeId, step: SetupStep): SetupStep | null {
  const s = setupSteps(mode), i = s.indexOf(step);
  return i >= 0 && i < s.length - 1 ? s[i + 1]! : null;
}

export function prevStep(mode: ModeId, step: SetupStep): SetupStep | null {
  const s = setupSteps(mode), i = s.indexOf(step);
  return i > 0 ? s[i - 1]! : null;
}

export const allowedMaps = (mode: ModeId): readonly MapId[] => MODES[mode].maps;
export const allowedCars = (mode: ModeId): readonly CarId[] => MODES[mode].cars;

/** The cars of a mode in a few words: names while they fit, then classes. */
export function carsLabel(mode: ModeId): string {
  const cars = byClass(MODES[mode].cars), classes = CAR_CLASSES.filter((k) => cars.some((c) => CARS[c].class === k));
  if (cars.length <= 4) return cars.map((c) => CARS[c].name).join(', ');
  if (cars.length === CAR_IDS.length) return `All ${cars.length}`;
  return classes.length === 1 ? `All ${cars.length} in the ${classes[0]} class` : `${cars.length} from ${classes.join(', ')}`;
}

/** Rivals change nothing in a solo mode, so difficulty is only offered when there are rivals to race. */
export const offersDifficulty = (mode: ModeId): boolean => MODES[mode].rivals.some((r) => r > 0);

/** The nearest setup the mode allows: unknown places, cars, laps or rival counts become the mode's defaults. */
export function fitConfig(c: Partial<SetupConfig> & { mode?: ModeId }): SetupConfig {
  const mode: ModeId = c.mode && MODE_IDS.includes(c.mode) ? c.mode : 'race';
  const m = MODES[mode];
  const map = c.map && m.maps.includes(c.map) ? c.map : m.maps[0]!;
  const car = c.car && m.cars.includes(c.car) ? c.car : m.cars[0]!;
  const laps = c.laps !== undefined && m.laps.includes(c.laps) ? c.laps : m.defaultLaps;
  const rivals = c.rivals !== undefined && m.rivals.includes(c.rivals) ? c.rivals : m.defaultRivals;
  const difficulty = c.difficulty && DIFFICULTIES.includes(c.difficulty) ? c.difficulty : 'medium';
  return { mode, map, car, ...fitConditions(map, c.time, c.weather), laps, rivals, difficulty };
}

/** Switching mode keeps whatever of the old setup still fits, and the mode's defaults for the rest. */
export function withMode(c: SetupConfig, mode: ModeId): SetupConfig {
  if (c.mode === mode) return c;
  const m = MODES[mode];
  const next = fitConfig({ ...c, mode, laps: m.laps.includes(c.laps) ? c.laps : m.defaultLaps, rivals: m.defaultRivals });
  return next.map === c.map ? next : { ...next, ...NATIVE[next.map] };
}

/** Another place starts in its own hour and weather; the same place keeps what was chosen. */
export const withPlace = (c: SetupConfig, map: MapId): SetupConfig => fitConfig(map === c.map ? c : { ...c, map, ...NATIVE[map] });

export function raceConfig(c: SetupConfig, colours: Readonly<Record<CarId, number>>): RaceConfig {
  const f = fitConfig(c);
  const colour = colours[f.car];
  return { ...f, playerColour: Number.isInteger(colour) && colour >= 0 && colour < CARS[f.car].colours.length ? colour : 0, countdown: RACE_COUNTDOWN };
}

/** "Quick race" repeats the last setup, repaired if the rules changed since. */
export const quickRace = (save: SaveData): RaceConfig => raceConfig(save.config, save.colours);

export function describeConfig(c: SetupConfig): string {
  const m = MODES[c.mode];
  const parts = [m.name, MAPS[c.map].name, CARS[c.car].name, lengthLabel(c.mode, c.laps)], own = NATIVE[c.map];
  if (c.time !== own.time || c.weather !== own.weather) parts.splice(2, 0, hourLabel(c.map, c).toLowerCase());
  if (c.rivals > 0 && c.mode !== 'drag') parts.push(`${c.rivals} ${c.rivals === 1 ? 'rival' : 'rivals'}`);
  return parts.join(', ');
}

export const rivalsLabel = (n: number): string => (n === 0 ? 'None' : String(n));

// Medals ------------------------------------------------------------------

export interface MedalProgress {
  medal: Medal | null;
  next: Medal | null;
  /** Points still needed for `next`; 0 when gold is held. */
  need: number;
  /** Score as a fraction of gold, 0..1. */
  fraction: number;
  /** Where bronze and silver sit on the same 0..1 scale. */
  bronzeAt: number; silverAt: number;
  targets: Readonly<Record<Medal, number>>;
}

export function medalProgress(map: MapId, laps: number, score: number): MedalProgress | null {
  const m = DRIFT_MEDALS[map];
  if (!m) return null;
  const n = Math.max(1, laps), s = Number.isFinite(score) ? Math.max(0, score) : 0;
  const targets = { bronze: m.bronze * n, silver: m.silver * n, gold: m.gold * n };
  const medal: Medal | null = s >= targets.gold ? 'gold' : s >= targets.silver ? 'silver' : s >= targets.bronze ? 'bronze' : null;
  const next: Medal | null = medal === 'gold' ? null : medal === 'silver' ? 'gold' : medal === 'bronze' ? 'silver' : 'bronze';
  return {
    medal, next, need: next ? Math.ceil(targets[next] - s) : 0,
    fraction: Math.min(1, s / targets.gold), bronzeAt: targets.bronze / targets.gold, silverAt: targets.silver / targets.gold, targets,
  };
}

export const MEDAL_LABEL: Readonly<Record<Medal, string>> = { gold: 'Gold', silver: 'Silver', bronze: 'Bronze' };

// Records -----------------------------------------------------------------

export interface RecordRow {
  map: MapId; car: CarId;
  /** Set when the record was not driven on the place's own surface. */
  surface: SurfaceClass | null;
  lap: number | null;
  /** [laps, seconds], fewest laps first. */
  times: [number, number][];
  /** [laps, points], fewest laps first. */
  scores: [number, number][];
}

const sortedEntries = (o: Readonly<Record<string, number>>): [number, number][] =>
  Object.keys(o).map((k): [number, number] => [Number(k), o[k]!]).filter(([l, v]) => Number.isInteger(l) && l > 0 && Number.isFinite(v)).sort((a, b) => a[0] - b[0]);

/** Every place and car of a mode that has a record, in menu order. */
export function recordRows(best: Readonly<Record<string, Best>>, mode: ModeId): RecordRow[] {
  const m = MODES[mode], out: RecordRow[] = [];
  for (const map of MAP_IDS) {
    if (!m.maps.includes(map)) continue;
    for (const car of CAR_IDS) {
      if (!m.cars.includes(car)) continue;
      const own = bestKey(mode, map, car), kinds = new Map([[own, null as SurfaceClass | null], ...WEATHER_IDS.map((w) => [bestKey(mode, map, car, w), surfaceClass(w)] as const).filter(([k]) => k !== own)]);
      for (const [key, surface] of kinds) {
        const b = best[key];
        if (!b) continue;
        const row: RecordRow = { map, car, surface, lap: b.lap, times: sortedEntries(b.time), scores: sortedEntries(b.score) };
        if (row.lap !== null || row.times.length || row.scores.length) out.push(row);
      }
    }
  }
  return out;
}

export const recordCount = (best: Readonly<Record<string, Best>>, mode: ModeId): number => recordRows(best, mode).length;

// Results -----------------------------------------------------------------

export interface LapLine { lap: number; time: number; delta: number; best: boolean }

/** Each lap against the fastest lap of the same race. */
export function lapLines(lapTimes: readonly number[]): LapLine[] {
  const valid = lapTimes.filter((t) => Number.isFinite(t) && t > 0);
  if (!valid.length) return [];
  const best = Math.min(...valid);
  return lapTimes.map((t, i) => ({ lap: i + 1, time: t, delta: t - best, best: t === best }));
}

/** Gap to the winner for each finisher, in finishing order; null for the winner. */
export function positionGaps(times: readonly number[]): (number | null)[] {
  return times.map((t, i) => (i === 0 ? null : t - times[0]!));
}
