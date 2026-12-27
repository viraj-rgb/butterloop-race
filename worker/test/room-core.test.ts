import { describe, expect, it } from 'vitest';
import { EMPTY_MS, FINISH_MS, HOLD_MS, LOAD_MS, newRoom, RoomCore, START_MS } from '../src/room-core.ts';

const T = 1_000_000;
function room(names: string[]): { r: RoomCore; ids: number[] } {
  const r = new RoomCore(newRoom('ABCDE', T), () => 0.4), ids = names.map((n) => r.join(`key-${n}`, n, 'sports', 1, T) as number);
  return { r, ids };
}
/** Everybody ready, loaded and on the road. */
function onTheRoad(names: string[]) {
  const { r, ids } = room(names); for (const id of ids.slice(1)) r.handle(id, { t: 'ready', on: true }, T);
  expect(r.handle(ids[0]!, { t: 'go' }, T)).toBe(true);
  for (const id of ids) r.handle(id, { t: 'loaded', race: 1 }, T + 1000);
  return { r, ids, go: T + 1000 + START_MS };
}
const home = (time: number) => ({ t: 'finish', race: 1, finish: { time, best: time / 2, score: 0 } });

describe('the lobby', () => {
  it('makes the first one in the host and tells equal names apart', () => {
    const { r } = room(['Sam', 'Ana']); r.join('other', 'Sam', 'sports', 0, T);
    expect(r.view().players.map((p) => [p.name, p.host])).toEqual([['Sam', true], ['Ana', false], ['Sam 2', false]]);
  });
  it('holds six', () => { const { r } = room(['a1', 'b1', 'c1', 'd1', 'e1', 'f1']); expect(r.join('x', 'Late', 'sports', 0, T)).toBe('full'); });
  it('gives the same device its seat back', () => {
    const { r, ids } = room(['Sam', 'Ana']); r.lose(ids[1]!, T); expect(r.view().players[1]!.online).toBe(false);
    expect(r.join('key-Ana', 'Ana', 'sports', 0, T + 5000)).toBe(ids[1]); expect(r.view().players).toHaveLength(2); expect(r.view().players[1]!.online).toBe(true);
  });
  it('gives a lost seat up after a while, and the room to the next in line', () => {
    const { r, ids } = room(['Sam', 'Ana']); r.lose(ids[0]!, T); expect(r.view().players[0]!.host).toBe(true);
    r.tidy(T + HOLD_MS); expect(r.view().players.map((p) => [p.name, p.host])).toEqual([['Ana', true]]);
  });
  it('only lets the host choose, repairs what they choose, and asks everybody again', () => {
    const { r, ids } = room(['Sam', 'Ana']); r.handle(ids[1]!, { t: 'ready', on: true }, T);
    expect(r.handle(ids[1]!, { t: 'set', settings: { mode: 'monster' } }, T)).toBe(false);
    r.handle(ids[0]!, { t: 'set', settings: { mode: 'grandprix', map: 'arena', laps: 77, time: 'noon', sameCar: 'yes' } }, T);
    const v = r.view(); expect(v.settings).toMatchObject({ mode: 'grandprix', map: 'ring', laps: 3, sameCar: false }); expect(v.players.every((p) => p.car === 'formula' && !p.ready)).toBe(true);
  });
  it('keeps formula cars out of street races and can give everybody the same car', () => {
    const { r, ids } = room(['Sam', 'Ana']); r.handle(ids[1]!, { t: 'car', car: 'formula', colour: 99 }, T); expect(r.view().players[1]).toMatchObject({ car: 'sports', colour: 0 });
    r.handle(ids[0]!, { t: 'set', settings: { sameCar: true } }, T); r.handle(ids[0]!, { t: 'car', car: 'vintage', colour: 0 }, T); expect(r.view().players[1]!.car).toBe('vintage');
    r.handle(ids[1]!, { t: 'car', car: 'drift', colour: 0 }, T); expect(r.view().players[1]!.car).toBe('vintage');
  });
  it('starts with two people who are ready, not before', () => {
    const { r, ids } = room(['Sam']); expect(r.handle(ids[0]!, { t: 'go' }, T)).toBe(false);
    const ana = r.join('ana', 'Ana', 'sports', 0, T) as number; expect(r.handle(ids[0]!, { t: 'go' }, T)).toBe(false);
    r.handle(ana, { t: 'ready', on: true }, T); expect(r.handle(ana, { t: 'go' }, T)).toBe(false); expect(r.handle(ids[0]!, { t: 'go' }, T)).toBe(true);
    expect(r.view().players.map((p) => p.slot).sort()).toEqual([0, 1]);
  });
});

describe('a race', () => {
  it('names one start for all once everybody has loaded', () => { const { r, go } = onTheRoad(['Sam', 'Ana']); expect(r.view()).toMatchObject({ phase: 'racing', startAt: go }); });
  it('does not wait for ever for a slow one', () => {
    const { r, ids } = room(['Sam', 'Ana']); r.handle(ids[1]!, { t: 'ready', on: true }, T); r.handle(ids[0]!, { t: 'go' }, T); r.handle(ids[0]!, { t: 'loaded', race: 1 }, T);
    expect(r.wake(T)).toBe(T + LOAD_MS); r.tidy(T + LOAD_MS); expect(r.view().phase).toBe('racing'); expect(r.view().players[1]!.out).toBe(true);
  });
  it('ends when everybody is home, and keeps the result', () => {
    const { r, ids, go } = onTheRoad(['Sam', 'Ana']); r.handle(ids[1]!, home(80), go + 80_100); expect(r.view().phase).toBe('racing'); r.handle(ids[0]!, home(85), go + 85_100);
    const v = r.view(); expect(v.phase).toBe('lobby'); expect(v.players.map((p) => p.finish?.time)).toEqual([85, 80]);
  });
  it('gives stragglers a minute', () => {
    const { r, ids, go } = onTheRoad(['Sam', 'Ana']), at = go + 80_100; r.handle(ids[1]!, home(80), at); expect(r.wake(at)).toBe(at + FINISH_MS);
    r.tidy(at + FINISH_MS); expect(r.view().phase).toBe('lobby'); expect(r.view().players[0]).toMatchObject({ out: true, finish: null });
  });
  it('does not believe impossible times', () => {
    const { r, ids, go } = onTheRoad(['Sam', 'Ana']);
    for (const t of [Number.NaN, -1, 1, 200, '80', null]) expect(r.handle(ids[0]!, { ...home(80), finish: { time: t } }, go + 80_000)).toBe(false);
    expect(r.handle(ids[0]!, { ...home(80), race: 0 }, go + 80_000)).toBe(false);
  });
  it('goes on when somebody leaves, and ends when nobody is driving', () => {
    const { r, ids } = onTheRoad(['Sam', 'Ana', 'Leo']); r.leave(ids[0]!, T + 9000); expect(r.view().phase).toBe('racing'); expect(r.view().players.find((p) => p.host)!.name).toBe('Ana'); expect(r.drives(ids[0]!)).toBe(false);
    r.handle(ids[1]!, { t: 'quit' }, T + 9500); expect(r.view().phase).toBe('racing'); r.lose(ids[2]!, T + 10_000); r.tidy(T + 10_000 + HOLD_MS);
    expect(r.view().phase).toBe('lobby'); expect(r.view().players.map((p) => p.name)).toEqual(['Ana']);
  });
  it('takes a short loss of connection in its stride', () => { const { r, ids } = onTheRoad(['Sam', 'Ana']); r.lose(ids[1]!, T + 9000); r.tidy(T + 12_000); r.join('key-Ana', 'Ana', 'sports', 0, T + 12_000); expect(r.drives(ids[1]!)).toBe(true); });
  it('lets newcomers wait for the next one', () => { const { r } = onTheRoad(['Sam', 'Ana']), id = r.join('leo', 'Leo', 'sports', 0, T + 9000) as number; expect(r.drives(id)).toBe(false); expect(r.view().players[2]!.slot).toBe(-1); });
  it('shares the first fire cue only', () => {
    const { r, ids } = onTheRoad(['Sam', 'Ana']), cue = { lastLapStartClock: 70, seed: 5, lapTime: 75 };
    expect(r.fire(ids[0]!, { race: 1, cue: { ...cue, lapTime: Infinity } })).toBeNull(); expect(r.fire(ids[1]!, { race: 1, cue })).toEqual(cue); expect(r.fire(ids[0]!, { race: 1, cue })).toBeNull();
  });
});

it('forgets an empty room', () => { const { r, ids } = room(['Sam']); r.leave(ids[0]!, T); expect(r.over(T)).toBe(false); expect(r.wake(T)).toBe(T + EMPTY_MS); expect(r.over(T + EMPTY_MS)).toBe(true); });
