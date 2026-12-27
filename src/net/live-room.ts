import type { CarId } from '../core/cars.ts';
import { type CarShot, packCar, unpackCar } from './car-wire.ts';
import { ask, serverAddress, type Trouble } from './config.ts';
import { type FireCueWire, type Finish, type FromRoom, ROOM_CODE, ROOM_VERSION, type RoomFault, type RoomPlayer, type RoomSettings, type RoomView, SEAT_TOKEN, type ToRoom } from './room-wire.ts';

/** This device's place in a live room: the socket, the shared clock and getting back in after a lost connection. */

export type RoomTrouble = Trouble | RoomFault | 'lost';
export type LinkState = 'none' | 'joining' | 'in' | 'again';
export interface Me { readonly name: string; readonly car: CarId; readonly colour: number }

const SEAT_KEY = 'dragonpass.seat.v1';
/** Give up after this long without a connection. */
const GIVE_UP = 45_000, JOIN_TIMEOUT = 10_000;
const PING_FAST = 250, PING_RACE = 5_000, PING_LOBBY = 25_000, FIRST_PINGS = 6, KEEP_PINGS = 10;
/** No answer to a ping for this long means the line is dead, even if the browser has not noticed. */
const DEAD_AFTER = 12_000;

const local = (): number => performance.timeOrigin + performance.now();
/** One seat per tab: two tabs on one computer are two players, and a reload keeps its seat. */
function seatToken(): string {
  const make = (): string => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
  try { const kept = sessionStorage.getItem(SEAT_KEY); if (kept && SEAT_TOKEN.test(kept)) return kept; const t = make(); sessionStorage.setItem(SEAT_KEY, t); return t; } catch { return make(); }
}

export class LiveRoom {
  room: RoomView | null = null; you = 0; state: LinkState = 'none';
  /** Somebody joined, left, changed something, or the race moved on. */
  onRoom: (room: RoomView, before: RoomView | null) => void = () => {};
  onState: (s: LinkState, why: RoomTrouble | null) => void = () => {};
  onShot: (s: CarShot) => void = () => {};
  onFire: (race: number, cue: FireCueWire) => void = () => {};

  private readonly token = seatToken(); private socket: WebSocket | null = null; private code = ''; private who: Me | null = null;
  private lostAt = 0; private tries = 0; private retry = 0; private pinger = 0; private pings = 0; private pongAt = 0; private pingAt = 0;
  private samples: { trip: number; offset: number }[] = []; private offset = 0;

  get me(): RoomPlayer | null { return this.room?.players.find((p) => p.id === this.you) ?? null; }
  get isHost(): boolean { return this.me?.host ?? false; }
  /** The server's clock, milliseconds. */
  now(): number { return local() + this.offset; }
  /** Time a message takes there and back, milliseconds. */
  get trip(): number { return this.samples.length ? Math.min(...this.samples.map((s) => s.trip)) : 0; }

  /** Opens a new room and enters it. */
  async create(who: Me): Promise<RoomTrouble | null> {
    const r = await ask('/rooms', (raw) => { const code = (raw as { code?: unknown } | null)?.code; return typeof code === 'string' && ROOM_CODE.test(code) ? code : null; }, { method: 'POST', body: {} });
    return r.ok ? this.enter(r.data, who) : r.error;
  }

  /** Enters a room. Resolves once inside, or with what went wrong. */
  enter(code: string, who: Me): Promise<RoomTrouble | null> {
    this.leave(); if (!serverAddress()) return Promise.resolve('off'); if (!ROOM_CODE.test(code)) return Promise.resolve('not_found');
    this.code = code; this.who = who; this.lostAt = local(); this.tries = 0; this.set('joining', null);
    return new Promise((done) => {
      const timer = window.setTimeout(() => finish('slow'), JOIN_TIMEOUT), finish = (why: RoomTrouble | null): void => { window.clearTimeout(timer); if (!this.settle) return; this.settle = null; if (why && this.state === 'joining') this.end(why); done(why); };
      this.settle = finish; this.connect();
    });
  }
  private settle: ((why: RoomTrouble | null) => void) | null = null;

  leave(): void { if (this.state === 'none') return; this.send({ t: 'leave' }); this.end(null); }

  send(m: ToRoom): void { if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(m)); }
  setCar(car: CarId, colour: number): void { if (this.who) this.who = { ...this.who, car, colour }; this.send({ t: 'car', car, colour }); }
  setSettings(settings: RoomSettings): void { this.send({ t: 'set', settings }); }
  finish(race: number, finish: Finish): void { this.pendingFinish = { t: 'finish', race, finish }; this.send(this.pendingFinish); }
  /** Sent again after a reconnect, or a finish during a dropout would be lost. */
  private pendingFinish: Extract<ToRoom, { t: 'finish' }> | null = null;
  /** Dropped when the line is slow: an old position is worth nothing. */
  shoot(shot: CarShot): void { const s = this.socket; if (s?.readyState === WebSocket.OPEN && s.bufferedAmount < 512) s.send(packCar(shot)); }

  // Inside -------------------------------------------------------------------

  private set(state: LinkState, why: RoomTrouble | null): void { this.state = state; this.onState(state, why); }
  private end(why: RoomTrouble | null): void {
    window.clearTimeout(this.retry); window.clearTimeout(this.pinger); const s = this.socket; this.socket = null; this.room = null; this.pendingFinish = null; this.samples = [];
    try { s?.close(1000); } catch { /* already closed */ }
    this.set('none', why); this.settle?.(why);
  }

  private connect(): void {
    let s: WebSocket; try { s = new WebSocket(`${serverAddress().replace(/^http/, 'ws')}/rooms/${this.code}/socket`); } catch { this.end('offline'); return; }
    this.socket = s; s.binaryType = 'arraybuffer';
    s.onopen = () => { const w = this.who; if (s !== this.socket || !w) return; this.send({ t: 'hello', v: ROOM_VERSION, token: this.token, name: w.name, car: w.car, colour: w.colour }); };
    s.onmessage = (e) => { if (s === this.socket) this.receive(e.data as string | ArrayBuffer); };
    s.onclose = () => { if (s === this.socket) this.dropped(); };
  }

  private dropped(): void {
    this.socket = null; window.clearTimeout(this.pinger);
    if (this.state === 'joining') { this.end('offline'); return; }
    if (this.state === 'in') { this.lostAt = local(); this.tries = 0; this.set('again', null); }
    if (local() - this.lostAt > GIVE_UP) { this.end('lost'); return; }
    this.retry = window.setTimeout(() => this.connect(), Math.min(4000, 300 * 2 ** this.tries++));
  }

  private receive(data: string | ArrayBuffer): void {
    if (typeof data !== 'string') { const shot = unpackCar(data); if (shot) this.onShot(shot); return; }
    let m: FromRoom; try { m = JSON.parse(data) as FromRoom; } catch { return; }
    switch (m.t) {
      case 'room': {
        const before = this.room; this.room = m.room; this.you = m.you;
        if (!this.samples.length) this.offset = m.now - local();
        if (this.state !== 'in') { this.pings = 0; this.pongAt = local(); this.ping(); if (this.pendingFinish) this.send(this.pendingFinish); this.set('in', null); this.settle?.(null); }
        if (m.room.phase === 'lobby') this.pendingFinish = null;
        this.onRoom(m.room, before); break;
      }
      case 'fire': this.onFire(m.race, m.cue); break;
      case 'pong': {
        const now = local(), trip = now - m.c; this.pongAt = now; if (!(trip >= 0 && trip < 10_000)) break;
        this.samples = [...this.samples.slice(1 - KEEP_PINGS), { trip, offset: m.s + trip / 2 - now }];
        // The quickest answer says most about the clock.
        this.offset = this.samples.reduce((a, b) => (b.trip < a.trip ? b : a)).offset; break;
      }
      case 'no': this.end(m.error); break;
    }
  }

  private ping(): void {
    window.clearTimeout(this.pinger);
    if (this.pingAt > this.pongAt && local() - this.pingAt > DEAD_AFTER && !document.hidden) { const s = this.socket; if (s) { s.onclose = null; s.close(); this.dropped(); } return; }
    if (this.pongAt >= this.pingAt) this.pingAt = local();
    this.send({ t: 'ping', c: local() });
    this.pinger = window.setTimeout(() => this.ping(), ++this.pings < FIRST_PINGS ? PING_FAST : this.room?.phase === 'lobby' ? PING_LOBBY : PING_RACE);
  }
}

const TEXT: Readonly<Partial<Record<RoomTrouble, string>>> = {
  off: 'Live rooms are not available in this version of the game.', offline: 'The room cannot be reached. Check your connection.', slow: 'The room is taking too long to answer. Try again.',
  not_found: 'There is no room with that code. Check the letters, or ask for a new one.', full: 'That room is full. Six drivers is the limit.', version: 'The game has been updated. Reload the page and join again.',
  bad_name: 'That name cannot be used. Try another.', elsewhere: 'You joined this room from another tab, so this one has left it.', lost: 'The connection to the room was lost.', too_many: 'Too many tries in a minute. Wait a little.',
};
export const roomTroubleText = (e: RoomTrouble): string => TEXT[e] ?? 'The room has a problem right now. Try again later.';
/** /r/CODE */
export const roomLink = (code: string, origin: string, root = '/'): string => `${origin}${root.endsWith('/') ? root : `${root}/`}r/${code}`;
export function readRoomLink(path: string, root = '/'): string | null {
  const start = `${root.endsWith('/') ? root : `${root}/`}r/`; if (!path.startsWith(start)) return null;
  const code = path.slice(start.length).replace(/\/+$/, '').toUpperCase(); return ROOM_CODE.test(code) ? code : null;
}
