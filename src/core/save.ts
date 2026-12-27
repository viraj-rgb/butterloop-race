import { CAR_IDS, type CarId, COLOURS_PER_CAR } from './cars.ts';
import { fitConditions, NATIVE, surfaceClass, WEATHER_IDS, type WeatherId } from './conditions.ts';
import { fitMode, MAP_IDS, type MapId, MODE_IDS, type ModeId, MODES } from './modes.ts';
import type { Best, CameraMode, Difficulty, QualityTier, SaveData, Settings } from './types.ts';

/**
 * Local persistence. Everything read back is treated as hostile: each field is
 * validated on its own and falls back to its default, so one bad value never
 * costs the player the rest of their save. Nothing here throws.
 */

export const SAVE_KEY = 'dragonpass.save.v1';
/** Anything larger than this is not ours. A record for every car, place, mode and surface takes about 70,000. */
export const MAX_SAVE_CHARS = 262_144;
/** Lap and race times outside this window are treated as corrupt. */
const MIN_TIME = 5;
const MAX_TIME = 24 * 3600;

/** Drift scores outside this are treated as corrupt. */
const MAX_SCORE = 10_000_000;

export const DIFFICULTIES: readonly Difficulty[] = ['easy', 'medium', 'hard', 'extreme'];
export const QUALITY_OPTIONS: readonly Settings['quality'][] = ['auto', 'low', 'medium', 'high', 'ultra'];
export const CAMERA_OPTIONS: readonly CameraMode[] = ['chase', 'far', 'bonnet'];

export const DEFAULT_SETTINGS: Readonly<Settings> = Object.freeze({
  quality: 'auto',
  camera: 'chase',
  units: 'kmh',
  masterVolume: 0.8,
  musicVolume: 0.6,
  effectsVolume: 0.9,
  muted: false,
  motionBlur: true,
  cameraShake: true,
  dragonFire: true,
  dragGears: 'manual',
  steeringAssist: true,
  touchSteer: 'buttons',
  showFps: false,
});

export const DEFAULT_CONFIG: Readonly<SaveData['config']> = Object.freeze({
  mode: 'race', map: 'dragon', car: 'sports', laps: MODES.race.defaultLaps, rivals: MODES.race.defaultRivals, difficulty: 'medium', ...NATIVE.dragon,
});

const defaultColours = (): Record<CarId, number> => Object.fromEntries(CAR_IDS.map((id) => [id, 0])) as Record<CarId, number>;

export function defaultSave(): SaveData {
  return { version: 2, settings: { ...DEFAULT_SETTINGS }, best: {}, races: 0, wins: 0, colours: defaultColours(), config: { ...DEFAULT_CONFIG } };
}

type Dict = Record<string, unknown>;

const isDict = (v: unknown): v is Dict => typeof v === 'object' && v !== null && !Array.isArray(v);
const own = (o: Dict, k: string): unknown => (Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined);

function pick<T>(v: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(v as T) ? (v as T) : fallback;
}

function bool(v: unknown, fallback: boolean): boolean {
  return typeof v === 'boolean' ? v : fallback;
}

function unit(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1 ? v : fallback;
}

function count(v: unknown): number {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 1_000_000 ? v : 0;
}

export function validTime(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= MIN_TIME && v <= MAX_TIME;
}

const QUALITY_TIERS: readonly (QualityTier | 'auto')[] = QUALITY_OPTIONS;

export function sanitizeSettings(raw: unknown): Settings {
  const d = DEFAULT_SETTINGS;
  const o: Dict = isDict(raw) ? raw : {};
  return {
    quality: pick(own(o, 'quality'), QUALITY_TIERS, d.quality),
    camera: pick(own(o, 'camera'), CAMERA_OPTIONS, d.camera),
    units: pick(own(o, 'units'), ['kmh', 'mph'] as const, d.units),
    masterVolume: unit(own(o, 'masterVolume'), d.masterVolume),
    musicVolume: unit(own(o, 'musicVolume'), d.musicVolume),
    effectsVolume: unit(own(o, 'effectsVolume'), d.effectsVolume),
    muted: bool(own(o, 'muted'), d.muted),
    motionBlur: bool(own(o, 'motionBlur'), d.motionBlur),
    cameraShake: bool(own(o, 'cameraShake'), d.cameraShake),
    dragonFire: bool(own(o, 'dragonFire'), d.dragonFire),
    dragGears: pick(own(o, 'dragGears'), ['manual', 'auto'] as const, d.dragGears),
    steeringAssist: bool(own(o, 'steeringAssist'), d.steeringAssist),
    touchSteer: pick(own(o, 'touchSteer'), ['buttons', 'tilt'] as const, d.touchSteer),
    showFps: bool(own(o, 'showFps'), d.showFps),
  };
}

/** Records are kept apart where the tyres would notice: a lap in snow never competes with a dry one. The place's own surface needs no suffix. */
export function bestKey(mode: ModeId, map: MapId, car: CarId, weather: WeatherId = NATIVE[map].weather): string {
  const kind = surfaceClass(weather), base = `${mode}|${map}|${car}`;
  return kind === surfaceClass(NATIVE[map].weather) ? base : `${base}|${kind}`;
}
export const emptyBest = (): Best => ({ lap: null, time: {}, score: {} });

const LAPS_KEY = /^[1-9]\d?$/;
const validScore = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= MAX_SCORE;

function table(raw: unknown, valid: (v: unknown) => v is number): Record<string, number> {
  const out: Record<string, number> = {};
  if (!isDict(raw)) return out;
  for (const key of Object.keys(raw)) { const v = raw[key]; if (LAPS_KEY.test(key) && valid(v)) out[key] = v; }
  return out;
}

/** Only keys the game itself can produce are read back. */
const BEST_KEYS: readonly string[] = MODE_IDS.flatMap((m) => MODES[m].maps.flatMap((p) => MODES[m].cars.flatMap((c) => [...new Set(WEATHER_IDS.map((w) => bestKey(m, p, c, w)))])));

function sanitizeBest(raw: unknown): Record<string, Best> {
  const out: Record<string, Best> = {};
  if (!isDict(raw)) return out;
  for (const key of BEST_KEYS) {
    const o = own(raw, key); if (!isDict(o)) continue;
    const lap = own(o, 'lap');
    out[key] = { lap: validTime(lap) ? lap : null, time: table(own(o, 'time'), validTime), score: table(own(o, 'score'), validScore) };
  }
  return out;
}

function sanitizeColours(raw: unknown): Record<CarId, number> {
  const out = defaultColours(), o: Dict = isDict(raw) ? raw : {};
  for (const id of CAR_IDS) { const v = own(o, id); if (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < COLOURS_PER_CAR) out[id] = v; }
  return out;
}

/** Any stored choice becomes one the chosen mode really offers. */
export function sanitizeConfig(raw: unknown): SaveData['config'] {
  const o: Dict = isDict(raw) ? raw : {}, mode = pick(own(o, 'mode'), MODE_IDS, DEFAULT_CONFIG.mode), info = MODES[mode];
  const fit = fitMode(mode, pick(own(o, 'map'), MAP_IDS, info.maps[0]!), pick(own(o, 'car'), CAR_IDS, info.cars[0]!));
  return {
    mode, ...fit, ...fitConditions(fit.map, own(o, 'time'), own(o, 'weather')),
    laps: pick(own(o, 'laps'), info.laps, info.defaultLaps),
    rivals: pick(own(o, 'rivals'), info.rivals, info.defaultRivals),
    difficulty: pick(own(o, 'difficulty'), DIFFICULTIES, DEFAULT_CONFIG.difficulty),
  };
}

/** Rebuilds a SaveData from anything, field by field. */
export function sanitizeSave(raw: unknown): SaveData {
  const o: Dict = isDict(raw) ? raw : {}, races = count(own(o, 'races'));
  return {
    version: 2, settings: sanitizeSettings(own(o, 'settings')), best: sanitizeBest(own(o, 'best')),
    races, wins: Math.min(count(own(o, 'wins')), races),
    colours: sanitizeColours(own(o, 'colours')), config: sanitizeConfig(own(o, 'config')),
  };
}

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** localStorage, or null where it is blocked (privacy modes, sandboxed frames, Node). */
function defaultStore(): KeyValueStore | null {
  try {
    const ls = globalThis.localStorage;
    return ls ?? null;
  } catch {
    return null;
  }
}

export function parseSave(text: string | null): SaveData {
  if (text === null || text.length > MAX_SAVE_CHARS) return defaultSave();
  try {
    return sanitizeSave(JSON.parse(text));
  } catch {
    return defaultSave();
  }
}

export function loadSave(store: KeyValueStore | null = defaultStore()): SaveData {
  if (!store) return defaultSave();
  try {
    return parseSave(store.getItem(SAVE_KEY));
  } catch {
    return defaultSave();
  }
}

/** Returns false when the write failed (quota, blocked storage). Never throws. */
export function storeSave(data: SaveData, store: KeyValueStore | null = defaultStore()): boolean {
  if (!store) return false;
  try {
    store.setItem(SAVE_KEY, JSON.stringify(sanitizeSave(data)));
    return true;
  } catch {
    return false;
  }
}

export interface RaceRecord {
  mode: ModeId; map: MapId; car: CarId; weather?: WeatherId;
  laps: number;
  rivals: number;
  /** Player's finishing place, 1-based. */
  place: number;
  /** Player's race time, or null if the race was not finished. */
  time: number | null;
  /** Player's fastest lap in this race. */
  bestLap: number | null;
  /** Drift points banked. */
  score: number;
}

export interface RaceOutcome { save: SaveData; newBestLap: boolean; newBestTime: boolean; newBestScore: boolean }

/** Pure: returns a new save with the race counted and any records taken. */
export function recordRace(save: SaveData, r: RaceRecord): RaceOutcome {
  const key = bestKey(r.mode, r.map, r.car, r.weather), old = save.best[key] ?? emptyBest(), laps = String(r.laps);
  const newBestLap = validTime(r.bestLap) && (old.lap === null || r.bestLap < old.lap);
  // A drag race is as long as its runs: only the best run is a record.
  const drag = r.mode === 'drag', newBestTime = !drag && validTime(r.time) && (old.time[laps] === undefined || r.time < old.time[laps]);
  const newBestScore = MODES[r.mode].rank === 'score' && r.time !== null && validScore(r.score) && (old.score[laps] === undefined || r.score > old.score[laps]);
  const best: Best = {
    lap: newBestLap ? r.bestLap : old.lap,
    time: newBestTime ? { ...old.time, [laps]: r.time as number } : old.time,
    score: newBestScore ? { ...old.score, [laps]: r.score } : old.score,
  };
  const won = r.rivals > 0 && r.place === 1 && (r.time !== null || drag);
  return { save: { ...save, best: { ...save.best, [key]: best }, races: save.races + 1, wins: save.wins + (won ? 1 : 0) }, newBestLap, newBestTime, newBestScore };
}

/** Pure: a record lap from a race that was left early. */
export function recordLap(save: SaveData, mode: ModeId, map: MapId, car: CarId, lap: number, weather?: WeatherId): SaveData {
  const key = bestKey(mode, map, car, weather), old = save.best[key] ?? emptyBest();
  return !validTime(lap) || (old.lap !== null && old.lap <= lap) ? save : { ...save, best: { ...save.best, [key]: { ...old, lap } } };
}

/** Pure: clears all records, keeps settings and counters. */
export const clearBestTimes = (save: SaveData): SaveData => ({ ...save, best: {} });
