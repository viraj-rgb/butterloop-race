import { surfaceClass } from '../core/conditions.ts';
import { bytesToText, encodeGhost, readGhostHeader } from '../core/ghost-codec.ts';
import type { GhostMeta } from '../core/ghost-format.ts';
import type { RecordedLap } from '../core/ghost-recorder.ts';
import { deleteMe, type FoundGhost, sendLap, sendName } from './boards.ts';
import { isOnlineBuild, type Trouble } from './config.ts';
import { GhostStore, type Kept } from './ghost-store.ts';
import { ghostKey, Player } from './player.ts';
import { packedLink, shortLink } from './share.ts';

/** How sending the newest record stands. 'name': waiting for the player to choose one. 'reset': it had a reset in it, which boards do not take. */
export type PostState =
  | { readonly kind: 'none' | 'off' | 'name' | 'reset' | 'sending' }
  | { readonly kind: 'posted'; readonly rank: number; readonly total: number; readonly id: string }
  | { readonly kind: 'failed'; readonly error: Trouble };
const NONE: PostState = { kind: 'none' };

/** Trouble with this one entry, not with the connection: sending it again would change nothing. */
const REFUSED: ReadonlySet<Trouble> = new Set<Trouble>(['bad_lap', 'too_large', 'bad_request']);

/** Keeps the player's own ghosts, sends records to the leaderboard and makes links. Never throws; never in a hurry. */
export class Times {
  readonly player: Player; readonly store: GhostStore;
  /** Told whenever `state` changes. */
  onState: (s: PostState) => void = () => {};
  private _state: PostState = NONE; private queue: Promise<unknown> = Promise.resolve();
  /** What the results screen is about: the board of the last race, once something new was set there. */
  private current: string | null = null;

  constructor(player = new Player(), store = new GhostStore()) { this.player = player; this.store = store; }

  get state(): PostState { return this._state; }
  private say(s: PostState): void { this._state = s; this.onState(s); }
  /** One thing at a time: two laps of the same race must not overtake each other. */
  private then<T>(work: () => Promise<T>): Promise<T> { const next = this.queue.then(work); this.queue = next.catch(() => {}); return next; }

  /** A new race: nothing to report yet. */
  fresh(): void { this.current = null; this.say(NONE); }

  /** Keeps a lap if it is a best one. True when it is the fastest so far. */
  keepLap(meta: GhostMeta, lap: RecordedLap): Promise<boolean> {
    return this.then(async () => {
      const key = ghostKey(meta.place, meta.car, surfaceClass(meta.weather)), bytes = encodeGhost({ ...meta, cuts: lap.cuts }, lap.micros, lap.trace); if (!bytes) return false;
      const faster = async (slot: 'best' | 'clean'): Promise<boolean> => { const old = await this.own(slot, key, meta.course); return !old || lap.micros < old.micros; };
      const best = await faster('best'), clean = lap.cuts === 0 && await faster('clean'), kept: Kept = { bytes, name: '', id: '' };
      if (best) await this.store.put('best', key, kept); if (clean) await this.store.put('clean', key, kept);
      return best;
    });
  }
  /** The player's lap in a slot with its time. Laps on an older version of the road do not count. */
  async own(slot: 'best' | 'clean', key: string, course?: number): Promise<{ kept: Kept; micros: number } | null> {
    const kept = await this.store.get(slot, key), head = kept && readGhostHeader(kept.bytes);
    return kept && head && (course === undefined || head.meta.course === course) ? { kept, micros: head.micros } : null;
  }

  /** After a race: sends the best lap of this board unless the server has it, or says what is missing. `reset`: the newest best had one. `aloud` is false when the race was left early and no results are shown. */
  async finishLap(key: string, reset: boolean, aloud = true): Promise<void> {
    const say = (s: PostState): void => { if (aloud) this.say(s); }; if (aloud) this.current = key;
    if (!await this.own('best', key)) return;
    if (!isOnlineBuild()) { say({ kind: 'off' }); return; }
    if (!await this.isNew(key)) { if (reset) say({ kind: 'reset' }); return; }
    if (!this.player.name) { say({ kind: 'name' }); return; }
    await this.send(key, aloud);
  }
  private async isNew(key: string): Promise<boolean> { const mine = await this.own('clean', key), sent = this.player.posted(key); return mine !== null && (sent === null || mine.micros < sent); }

  private async send(key: string, aloud: boolean): Promise<Trouble | null> {
    return this.then(async () => {
      const { player } = this, name = player.name, secret = player.secret, tell = (s: PostState): void => { if (aloud && this.current === key) this.say(s); };
      if (!name || !secret) return null;
      const lap = await this.own('clean', key); if (!lap) return null; const { micros } = lap;
      const sent = player.posted(key); if (sent !== null && micros >= sent) return null;
      tell({ kind: 'sending' });
      const r = await sendLap(name, bytesToText(lap.kept.bytes), secret);
      if (r.ok) {
        player.markPosted(key, r.data.micros);
        if (r.data.kept) await this.store.put('clean', key, { ...lap.kept, id: r.data.id });
        tell({ kind: 'posted', rank: r.data.rank, total: r.data.total, id: r.data.id }); return null;
      }
      if (REFUSED.has(r.error)) player.markPosted(key, micros);
      tell({ kind: 'failed', error: r.error }); return r.error;
    });
  }

  /** Tries the last one again, at the player's wish. */
  async retry(): Promise<void> { if (this.current) await this.send(this.current, true); }

  /** Sends every record the server does not have, one after the other, until something is wrong with the connection. */
  async sendAll(): Promise<void> {
    if (!isOnlineBuild() || !this.player.name) return;
    if (this.current) { const e = await this.send(this.current, true); if (e && !REFUSED.has(e)) return; }
    for (const key of await this.store.keys('clean')) { const e = await this.send(key, false); if (e && !REFUSED.has(e)) return; }
  }

  /** The nickname was chosen or changed. */
  async rename(name: string): Promise<Trouble | null> {
    const known = this.player.name !== null; this.player.setName(name);
    let trouble: Trouble | null = null;
    if (known && isOnlineBuild() && this.player.secret && this.player.name) { const r = await sendName(this.player.name, this.player.secret); if (!r.ok && r.error !== 'not_found') trouble = r.error; }
    await this.sendAll(); return trouble;
  }
  skipName(): void { this.player.skip(); if (this._state.kind === 'name') this.say(NONE); }

  /** Takes every time of this player off the leaderboards. Laps stay on this device. */
  async deleteOnline(): Promise<Trouble | null> {
    const { secret } = this.player; if (!secret) return null;
    return this.then(async () => {
      const r = await deleteMe(secret); if (!r.ok) return r.error;
      for (const key of await this.store.keys('clean')) { const k = await this.store.get('clean', key); if (k?.id) await this.store.put('clean', key, { ...k, id: '' }); }
      this.player.forget(); this.say(NONE); return null;
    });
  }
  /** "Reset best times" also forgets the laps behind them. */
  async clearOwn(): Promise<void> { await this.then(() => this.store.clearOwn()); }

  /** A link to the player's fastest lap: by id when the server has it, otherwise with the lap inside. Null when it does not fit. */
  async linkFor(key: string, origin: string, root: string): Promise<string | null> {
    const best = await this.own('best', key), clean = await this.own('clean', key); if (!best) return null;
    const short = isOnlineBuild() && clean?.kept.id ? shortLink(clean.kept.id, origin, root) : null;
    if (short && clean!.micros === best.micros) return short;
    return packedLink(best.kept.bytes, this.player.name, origin, root) ?? short;
  }

  /** Remembers somebody else's lap as the one to race. */
  async keepRival(g: FoundGhost): Promise<void> {
    const { meta } = g.ghost; await this.store.put('rival', ghostKey(meta.place, meta.car, surfaceClass(meta.weather)), { bytes: g.bytes, name: g.name, id: g.id }); this.player.ghost = 'rival';
  }
}
