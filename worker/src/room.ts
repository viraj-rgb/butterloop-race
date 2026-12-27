import { DurableObject } from 'cloudflare:workers';
import { CAR_BYTES } from '../../src/net/car-wire.ts';
import { cleanName } from '../../src/net/names.ts';
import { type FromRoom, ROOM_VERSION, type RoomFault, SEAT_TOKEN } from '../../src/net/room-wire.ts';
import { sha256 } from './http.ts';
import { newRoom, RoomCore, type RoomData } from './room-core.ts';
import type { Env } from './router.ts';

/** One live room: sockets, storage and alarms around RoomCore. Sockets may sleep, so a quiet lobby costs nothing. */

const KEY = 'room', MAX_TEXT = 1024, MAX_SOCKETS = 14;
/** Messages a socket may send in a second. The game sends about twelve. */
const PER_SECOND = 40, FLOOD = 400;

export class Room extends DurableObject<Env> {
  private core: RoomCore | null = null;
  private readonly traffic = new WeakMap<WebSocket, { second: number; n: number }>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    void ctx.blockConcurrencyWhile(async () => { const data = await ctx.storage.get<RoomData>(KEY); if (data) this.core = new RoomCore(data); });
  }

  /** Makes the room. False when the code is in use. */
  async open(code: string): Promise<boolean> {
    if (this.core) return false;
    this.core = new RoomCore(newRoom(code, Date.now())); await this.keep();
    return true;
  }

  override async fetch(): Promise<Response> {
    const { 0: theirs, 1: ours } = new WebSocketPair();
    this.ctx.acceptWebSocket(ours);
    if (!this.core) this.refuse(ours, 'not_found'); else if (this.ctx.getWebSockets().length > MAX_SOCKETS) this.refuse(ours, 'full');
    return new Response(null, { status: 101, webSocket: theirs });
  }

  override async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (!this.allowed(ws)) return;
    const { core } = this, id = this.idOf(ws);
    if (!core) { this.refuse(ws, 'not_found'); return; }
    if (typeof message !== 'string') { if (id !== null && message.byteLength === CAR_BYTES && core.drives(id)) this.pass(ws, id, message); return; }
    let m: Record<string, unknown> | null = null;
    if (message.length <= MAX_TEXT) try { const o: unknown = JSON.parse(message); if (typeof o === 'object' && o !== null && !Array.isArray(o)) m = o as Record<string, unknown>; } catch { /* refused below */ }
    if (!m) { this.refuse(ws, 'bad_request'); return; }
    if (m.t === 'hello') { if (id === null) await this.hello(ws, m); return; }
    if (id === null) { this.refuse(ws, 'bad_request'); return; }
    const now = Date.now();
    if (m.t === 'ping') { this.send(ws, { t: 'pong', c: Number(m.c) || 0, s: now }); return; }
    if (m.t === 'fire') { const cue = core.fire(id, m); if (cue) { this.all({ t: 'fire', race: core.data.race, cue }); await this.keep(); } return; }
    if (m.t === 'leave') { core.leave(id, now); ws.serializeAttachment(null); ws.close(1000, 'left'); await this.changed(); return; }
    if (core.handle(id, m, now)) await this.changed();
  }

  override async webSocketClose(ws: WebSocket, code: number): Promise<void> { try { ws.close(code === 1005 || code === 1006 ? 1000 : code); } catch { /* closed already */ } await this.gone(ws); }
  override async webSocketError(ws: WebSocket): Promise<void> { await this.gone(ws); }

  override async alarm(): Promise<void> {
    const { core } = this, now = Date.now(); if (!core) return;
    const different = core.tidy(now);
    if (core.over(now)) { this.core = null; await this.ctx.storage.deleteAll(); return; }
    if (different) await this.changed(); else await this.keep();
  }

  // Inside -------------------------------------------------------------------

  private async hello(ws: WebSocket, m: Record<string, unknown>): Promise<void> {
    if (m.v !== ROOM_VERSION) { this.refuse(ws, 'version'); return; }
    const { name } = cleanName(m.name); if (name === null) { this.refuse(ws, 'bad_name'); return; }
    if (typeof m.token !== 'string' || !SEAT_TOKEN.test(m.token)) { this.refuse(ws, 'bad_request'); return; }
    const key = await sha256(`dragon-pass-seat:${m.token}`), { core } = this; if (!core) { this.refuse(ws, 'not_found'); return; }
    const id = core.join(key, name, m.car, m.colour, Date.now()); if (id === 'full') { this.refuse(ws, 'full'); return; }
    // The same seat opened again, after a reload for example: the newest connection keeps it.
    for (const old of this.ctx.getWebSockets()) if (old !== ws && this.idOf(old) === id) { old.serializeAttachment(null); this.refuse(old, 'elsewhere'); }
    ws.serializeAttachment(id); await this.changed();
    if (core.data.fire && core.data.phase === 'racing') this.send(ws, { t: 'fire', race: core.data.race, cue: core.data.fire });
  }

  private async gone(ws: WebSocket): Promise<void> {
    const id = this.idOf(ws); if (id === null || !this.core) return;
    ws.serializeAttachment(null); this.core.lose(id, Date.now()); await this.changed();
  }

  private idOf(ws: WebSocket): number | null { const a: unknown = ws.deserializeAttachment(); return typeof a === 'number' ? a : null; }
  private send(ws: WebSocket, m: FromRoom): void { try { ws.send(JSON.stringify(m)); } catch { /* closing: webSocketClose follows */ } }
  private refuse(ws: WebSocket, error: RoomFault): void { this.send(ws, { t: 'no', error }); try { ws.close(4000, error); } catch { /* already closed */ } }
  private all(m: FromRoom): void { for (const ws of this.ctx.getWebSockets()) if (this.idOf(ws) !== null) this.send(ws, m); }

  /** Hands a car's movement to everybody else, stamped with who really sent it. */
  private pass(from: WebSocket, id: number, shot: ArrayBuffer): void {
    new Uint8Array(shot)[0] = id;
    for (const ws of this.ctx.getWebSockets()) if (ws !== from && this.idOf(ws) !== null) try { ws.send(shot); } catch { /* closing */ }
  }

  private allowed(ws: WebSocket): boolean {
    const second = Math.floor(Date.now() / 1000), t = this.traffic.get(ws), n = t?.second === second ? t.n + 1 : 1;
    this.traffic.set(ws, { second, n }); if (n > FLOOD) ws.close(1008, 'too many');
    return n <= PER_SECOND;
  }

  /** Tells everybody what the room looks like and remembers it. */
  private async changed(): Promise<void> {
    const { core } = this; if (!core) return;
    const room = core.view(), now = Date.now();
    for (const ws of this.ctx.getWebSockets()) { const you = this.idOf(ws); if (you !== null) this.send(ws, { t: 'room', you, now, room }); }
    await this.keep();
  }
  private async keep(): Promise<void> {
    const { core } = this; if (!core) return;
    await this.ctx.storage.put(KEY, core.data);
    const at = core.wake(Date.now()); if (at === null) await this.ctx.storage.deleteAlarm(); else await this.ctx.storage.setAlarm(at);
  }
}
