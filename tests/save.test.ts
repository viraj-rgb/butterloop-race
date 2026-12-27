import { describe, expect, it } from 'vitest';
import { bestKey, clearBestTimes, DEFAULT_SETTINGS, defaultSave, type KeyValueStore, loadSave, parseSave, recordLap, recordRace, type RaceRecord, sanitizeSave, SAVE_KEY, storeSave } from '../src/core/save.ts';

class MemoryStore implements KeyValueStore {
  data = new Map<string, string>();
  getItem(k: string): string | null { return this.data.get(k) ?? null; }
  setItem(k: string, v: string): void { this.data.set(k, v); }
}
const throwing: KeyValueStore = { getItem: () => { throw new Error('SecurityError'); }, setItem: () => { throw new Error('QuotaExceededError'); } };
const race = (o: Partial<RaceRecord> = {}): RaceRecord => ({ mode: 'race', map: 'dragon', car: 'sports', laps: 2, rivals: 5, place: 2, time: 170, bestLap: 84, score: 0, ...o });
const KEY = bestKey('race', 'dragon', 'sports');

describe('loadSave', () => {
  it('returns defaults when nothing is stored, storage is missing or storage throws', () => {
    expect(loadSave(new MemoryStore())).toEqual(defaultSave()); expect(loadSave(null)).toEqual(defaultSave()); expect(loadSave(throwing)).toEqual(defaultSave());
  });
  it('returns defaults for corrupt JSON and oversized values', () => {
    for (const bad of ['{not json', '"a string"', 'x'.repeat(40_000)]) expect(parseSave(bad)).toEqual(defaultSave());
  });
  it('round-trips a valid save', () => {
    const store = new MemoryStore(), save = { ...recordRace(defaultSave(), race()).save, colours: { ...defaultSave().colours, monster: 4 } };
    expect(storeSave(save, store)).toBe(true); expect(store.data.has(SAVE_KEY)).toBe(true); expect(loadSave(store)).toEqual(save);
  });
  it('reports a failed write', () => { expect(storeSave(defaultSave(), throwing)).toBe(false); expect(storeSave(defaultSave(), null)).toBe(false); });
});

describe('sanitizeSave', () => {
  it('falls back per field and keeps the good ones', () => {
    const s = sanitizeSave({ settings: { quality: 'insane', camera: 'bonnet', masterVolume: 7, musicVolume: 0.25, muted: 'yes' }, colours: { sports: 99, drift: 3, evil: 1 }, races: 3.5, wins: 2 });
    expect(s.settings).toEqual({ ...DEFAULT_SETTINGS, camera: 'bonnet', musicVolume: 0.25 });
    expect(s.colours).toEqual({ ...defaultSave().colours, drift: 3 }); expect(s.races).toBe(0); expect(s.wins).toBe(0);
  });
  it('turns a choice the mode does not offer into one it does', () => {
    const c = sanitizeSave({ config: { mode: 'monster', map: 'dragon', car: 'formula', laps: 2, rivals: 7, difficulty: 'hard' } }).config;
    expect(c).toEqual({ mode: 'monster', map: 'arena', car: 'monster', laps: 5, rivals: 3, difficulty: 'hard', time: 'night', weather: 'clear' });
  });
  it('drops records with unknown keys or impossible values', () => {
    const s = sanitizeSave({ best: { [KEY]: { lap: -3, time: { 2: 170, x: 5, 3: 'fast' }, score: { 2: Infinity } }, 'race|moon|sports': { lap: 80 }, __proto__: { lap: 60 } } });
    expect(s.best).toEqual({ [KEY]: { lap: null, time: { 2: 170 }, score: {} } });
  });
  it('keeps the settings of an older save and starts records afresh', () => {
    const s = sanitizeSave({ version: 1, settings: { muted: true }, bestLap: 81, bestRace: { '3:hard': 250 }, colour: 3, config: { laps: 3, rivals: 7, difficulty: 'hard' } });
    expect(s.version).toBe(2); expect(s.settings.muted).toBe(true); expect(s.best).toEqual({}); expect(s.config.difficulty).toBe('hard');
  });
});

describe('recordRace', () => {
  it('stores first records and only replaces them with better ones', () => {
    const a = recordRace(defaultSave(), race()); expect([a.newBestLap, a.newBestTime, a.newBestScore]).toEqual([true, true, false]);
    const b = recordRace(a.save, race({ time: 171, bestLap: 85 })); expect([b.newBestLap, b.newBestTime]).toEqual([false, false]); expect(b.save.best[KEY]).toEqual({ lap: 84, time: { 2: 170 }, score: {} });
    const c = recordRace(b.save, race({ time: 169, bestLap: 85 })); expect(c.save.best[KEY]).toEqual({ lap: 84, time: { 2: 169 }, score: {} }); expect(c.save.races).toBe(3);
  });
  it('keeps modes, maps, cars and lap counts apart', () => {
    const s = recordRace(recordRace(defaultSave(), race()).save, race({ car: 'drift', laps: 3, time: 300 })).save;
    expect(Object.keys(s.best)).toHaveLength(2);
  });
  it('records a drift score only in scoring modes and only for a finished run', () => {
    const drift = race({ mode: 'drift', map: 'docks', car: 'drift', rivals: 0, score: 9000 });
    expect(recordRace(defaultSave(), drift).newBestScore).toBe(true); expect(recordRace(defaultSave(), { ...drift, time: null }).newBestScore).toBe(false); expect(recordRace(defaultSave(), race({ score: 9000 })).newBestScore).toBe(false);
  });
  it('counts a win only against rivals and only when finished', () => {
    const wins = (o: Partial<RaceRecord>) => recordRace(defaultSave(), race({ place: 1, ...o })).save.wins;
    expect(wins({})).toBe(1); expect(wins({ rivals: 0 })).toBe(0); expect(wins({ time: null })).toBe(0); expect(wins({ place: 2 })).toBe(0);
  });
  it('does not change the save it was given', () => { const s = defaultSave(), before = JSON.stringify(s); recordRace(s, race()); recordLap(s, 'race', 'dragon', 'sports', 80); expect(JSON.stringify(s)).toBe(before); });
});

describe('recordLap and clearBestTimes', () => {
  it('keeps a faster lap from an abandoned race', () => {
    const s = recordLap(defaultSave(), 'race', 'dragon', 'sports', 83); expect(s.best[KEY]!.lap).toBe(83);
    expect(recordLap(s, 'race', 'dragon', 'sports', 84)).toBe(s); expect(recordLap(s, 'race', 'dragon', 'sports', NaN)).toBe(s);
  });
  it('clears records and nothing else', () => { const s = recordRace(defaultSave(), race()).save; expect(clearBestTimes(s)).toEqual({ ...s, best: {} }); });
});
