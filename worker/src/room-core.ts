import type { CarId } from '../../src/core/cars.ts';
import { type FireCueWire, type Finish, fitColour, fitRoomCar, fitSettings, ROOM_PLAYERS, type RoomPhase, type RoomSettings, type RoomView } from '../../src/net/room-wire.ts';

/** The rules of a live room, without sockets, storage or a clock of its own, so that every case can be tested. */

/** A lost connection keeps its seat this long. */
export const HOLD_MS = 20_000;
export const LOAD_MS = 45_000;
/** From the last car being ready to the green light: time for the camera sweep and the countdown. */
export const START_MS = 5_000;
/** The others get this long once the first car is home. */
export const FINISH_MS = 60_000;
const RACE_MS = 30 * 60_000;
/** An empty room is forgotten after this. */
export const EMPTY_MS = 60_000;

interface Seat {
  id: number; key: string; name: string; car: CarId; colour: number; ready: boolean;
  /** When the connection was lost, null while it is there. */
  lost: number | null;
  slot: number; loaded: boolean; out: boolean; finish: Finish | null;
}
export interface RoomData {
  readonly v: 1; readonly code: string; phase: RoomPhase; settings: RoomSettings; seats: Seat[]; host: number; next: number;
  race: number; seed: number; startAt: number | null; since: number; firstHome: number | null; fire: FireCueWire | null; empty: number | null;
}
export const newRoom = (code: string, now: number): RoomData => ({
  v: 1, code, phase: 'lobby', settings: fitSettings({}), seats: [], host: 0, next: 1, race: 0, seed: 0, startAt: null, since: now, firstHome: null, fire: null, empty: now,
});

const finite = (v: unknown, lo: number, hi: number): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : null);
const racing = (s: Seat): boolean => s.slot >= 0 && !s.out && !s.finish;

export class RoomCore {
  constructor(readonly data: RoomData, private readonly random: () => number = Math.random) {}

  view(): RoomView {
    const d = this.data;
    return {
      code: d.code, phase: d.phase, settings: d.settings, race: d.race, seed: d.seed, startAt: d.startAt,
      players: d.seats.map((s) => ({ id: s.id, name: s.name, car: s.car, colour: s.colour, host: s.id === d.host, ready: s.ready, online: s.lost === null, slot: s.slot, loaded: s.loaded, out: s.out, finish: s.finish })),
    };
  }

  /** Takes a seat, or takes back the one this device had. */
  join(key: string, name: string, car: unknown, colour: unknown, now: number): number | 'full' {
    const d = this.data, mine = d.seats.find((s) => s.key === key);
    if (mine) { mine.lost = null; mine.name = this.freeName(name, mine.id); d.empty = null; return mine.id; }
    if (d.seats.length >= ROOM_PLAYERS) return 'full';
    const fitted = this.carFor(car), id = d.next++;
    d.seats.push({ id, key, name: this.freeName(name, id), car: fitted, colour: fitColour(fitted, colour), ready: false, lost: null, slot: -1, loaded: false, out: false, finish: null });
    if (!d.seats.some((s) => s.id === d.host)) d.host = id;
    d.empty = null; void now;
    return id;
  }
  /** Two people with one name are told apart by a number. */
  private freeName(name: string, id: number): string {
    const taken = new Set(this.data.seats.filter((s) => s.id !== id).map((s) => s.name)); let out = name;
    for (let i = 2; taken.has(out); i++) out = `${name} ${i}`;
    return out;
  }
  private carFor(car: unknown): CarId {
    const d = this.data, host = d.seats.find((s) => s.id === d.host);
    return d.settings.sameCar && host ? fitRoomCar(d.settings.mode, host.car) : fitRoomCar(d.settings.mode, car);
  }

  lose(id: number, now: number): void { const s = this.seat(id); if (s && s.lost === null) { s.lost = now; s.ready = false; } this.tidy(now); }
  leave(id: number, now: number): void { const s = this.seat(id); if (!s) return; s.lost = -Infinity; this.tidy(now); }
  seat(id: number): Seat | undefined { return this.data.seats.find((s) => s.id === id); }
  /** Whether this player's car is on the road, so its movements go to the others. */
  drives(id: number): boolean { const s = this.seat(id); return this.data.phase === 'racing' && !!s && s.slot >= 0 && !s.out; }

  /** Applies one message. True when the room looks different now. */
  handle(id: number, m: Record<string, unknown>, now: number): boolean {
    const d = this.data, s = this.seat(id); if (!s) return false;
    const host = id === d.host, lobby = d.phase === 'lobby';
    switch (m.t) {
      case 'set': {
        if (!host || !lobby) return false;
        d.settings = fitSettings(m.settings); this.refit();
        for (const x of d.seats) x.ready = false; // nobody races something they did not agree to
        return true;
      }
      case 'car': {
        if (!lobby) return false;
        s.car = host ? fitRoomCar(d.settings.mode, m.car) : this.carFor(m.car); s.colour = fitColour(s.car, m.colour);
        if (host) this.refit();
        return true;
      }
      case 'ready': if (!lobby) return false; s.ready = m.on === true; return true;
      case 'go': return host && lobby && this.canStart() ? this.load(now) : false;
      case 'loaded': if (d.phase !== 'loading' || m.race !== d.race || s.slot < 0) return false; s.loaded = true; this.tidy(now); return true;
      case 'quit': if (lobby || s.slot < 0 || s.finish) return false; s.out = true; this.tidy(now); return true;
      case 'finish': {
        if (d.phase !== 'racing' || m.race !== d.race || !racing(s) || d.startAt === null) return false;
        const f = (typeof m.finish === 'object' && m.finish !== null ? m.finish : {}) as Record<string, unknown>, ran = (now - d.startAt) / 1000;
        // Nobody can have finished later than now, or before a car could have.
        const time = finite(f.time, 5, ran + 3); if (time === null) return false;
        s.finish = { time, best: finite(f.best, 3, time + 1), score: Math.round(finite(f.score, 0, 1e8) ?? 0) };
        d.firstHome ??= now; this.tidy(now); return true;
      }
      default: return false;
    }
  }

  /** The first cue of a race counts; everybody gets that one. */
  fire(id: number, m: Record<string, unknown>): FireCueWire | null {
    const d = this.data, c = (typeof m.cue === 'object' && m.cue !== null ? m.cue : {}) as Record<string, unknown>;
    if (!this.drives(id) || m.race !== d.race || d.fire) return null;
    const lastLapStartClock = finite(c.lastLapStartClock, 0, 7200), seed = finite(c.seed, 0, 2 ** 32), lapTime = finite(c.lapTime, 5, 600);
    if (lastLapStartClock === null || seed === null || lapTime === null) return null;
    return d.fire = { lastLapStartClock, seed: Math.floor(seed), lapTime };
  }

  canStart(): boolean { const on = this.data.seats.filter((s) => s.lost === null); return on.length >= 2 && on.every((s) => s.ready || s.id === this.data.host); }

  private refit(): void { for (const s of this.data.seats) { const car = this.carFor(s.car); if (car !== s.car) { s.car = car; s.colour = fitColour(car, s.colour); } } }

  private load(now: number): boolean {
    const d = this.data, on = d.seats.filter((s) => s.lost === null), slots = on.map((_, i) => i);
    for (let i = slots.length - 1; i > 0; i--) { const j = Math.floor(this.random() * (i + 1)); [slots[i], slots[j]] = [slots[j]!, slots[i]!]; }
    for (const s of d.seats) { s.slot = -1; s.loaded = false; s.out = false; s.finish = null; }
    on.forEach((s, i) => { s.slot = slots[i]!; });
    d.phase = 'loading'; d.race++; d.seed = Math.floor(this.random() * 0x7fffffff); d.startAt = null; d.since = now; d.firstHome = null; d.fire = null;
    return true;
  }
  private toLobby(now: number): void { const d = this.data; d.phase = 'lobby'; d.since = now; d.startAt = null; for (const s of d.seats) { s.ready = false; if (racing(s)) s.out = true; } }

  /** Everything that happens by itself: seats given up, late loaders left behind, races ended. True when something changed. */
  tidy(now: number): boolean {
    const d = this.data, before = JSON.stringify(d);
    for (const s of d.seats) if (s.lost !== null && now - s.lost >= HOLD_MS && racing(s) && d.phase !== 'lobby') s.out = true;
    if (d.phase === 'loading') {
      const grid = d.seats.filter(racing), late = now - d.since >= LOAD_MS;
      if (late) for (const s of grid) if (!s.loaded) s.out = true;
      const left = grid.filter(racing);
      if (!left.length) this.toLobby(now); else if (left.every((s) => s.loaded)) { d.phase = 'racing'; d.since = now; d.startAt = now + START_MS; }
    }
    if (d.phase === 'racing' && (!d.seats.some(racing) || (d.firstHome !== null && now - d.firstHome >= FINISH_MS) || now - d.since >= RACE_MS)) this.toLobby(now);
    // A driver who left stays listed until the race is over, for the results.
    d.seats = d.seats.filter((s) => s.lost === null || now - s.lost < HOLD_MS || (d.phase !== 'lobby' && s.slot >= 0));
    const there = d.seats.filter((s) => s.lost === null);
    if (!there.some((s) => s.id === d.host)) { const holds = d.seats.some((s) => s.id === d.host && now - (s.lost ?? now) < HOLD_MS); if (!holds && there.length) { d.host = there[0]!.id; this.refit(); } }
    d.empty = there.length ? null : d.empty ?? now;
    return JSON.stringify(d) !== before;
  }

  /** True once nobody has been here for a while. */
  over(now: number): boolean { return this.data.empty !== null && now - this.data.empty >= EMPTY_MS; }

  /** When tidy() next has something to do, or null. */
  wake(now: number): number | null {
    const d = this.data, at: number[] = [];
    for (const s of d.seats) if (s.lost !== null && Number.isFinite(s.lost)) at.push(s.lost + HOLD_MS);
    if (d.phase === 'loading') at.push(d.since + LOAD_MS);
    if (d.phase === 'racing') at.push(d.since + RACE_MS, ...(d.firstHome === null ? [] : [d.firstHome + FINISH_MS]));
    if (d.empty !== null) at.push(d.empty + EMPTY_MS);
    const later = at.filter((t) => t > now); return later.length ? Math.min(...later) : null;
  }
}
