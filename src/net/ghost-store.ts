/** Ghosts on this device. IndexedDB, or memory where that is blocked. Nothing here ever throws. */

/** 'best': the fastest lap. 'clean': the fastest without a reset, when that is another one. 'rival': the ghost picked last from a link or a board. */
export type Slot = 'best' | 'clean' | 'rival';
export interface Kept { readonly bytes: Uint8Array; /** Who drove it, for rivals. */ readonly name: string; readonly id: string }

const DB_NAME = 'dragonpass', STORE = 'ghosts', OPEN_WAIT = 3000;

const valid = (v: unknown): v is Kept => typeof v === 'object' && v !== null && (v as Kept).bytes instanceof Uint8Array && typeof (v as Kept).name === 'string' && typeof (v as Kept).id === 'string';

export class GhostStore {
  private readonly memory = new Map<string, Kept>();
  private db: Promise<IDBDatabase | null> | null = null;
  private readonly factory: IDBFactory | null;
  constructor(factory?: IDBFactory | null) { let f = factory; if (f === undefined) try { f = globalThis.indexedDB ?? null; } catch { f = null; } this.factory = f; }

  private open(): Promise<IDBDatabase | null> {
    return this.db ??= new Promise((done) => {
      if (!this.factory) { done(null); return; }
      // Some private modes never answer at all.
      const timer = setTimeout(() => done(null), OPEN_WAIT), end = (db: IDBDatabase | null): void => { clearTimeout(timer); done(db); };
      try {
        const r = this.factory.open(DB_NAME, 1);
        r.onupgradeneeded = () => { r.result.createObjectStore(STORE); };
        r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); this.db = null; }; end(r.result); };
        r.onerror = () => end(null); r.onblocked = () => end(null);
      } catch { end(null); }
    });
  }

  private async run<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
    const db = await this.open(); if (!db) return undefined;
    return new Promise((done) => {
      try { const t = db.transaction(STORE, mode), r = work(t.objectStore(STORE)); t.oncomplete = () => done(r.result); t.onerror = () => done(undefined); t.onabort = () => done(undefined); } catch { done(undefined); }
    });
  }

  async get(slot: Slot, key: string): Promise<Kept | null> {
    const at = `${slot}|${key}`, held = this.memory.get(at); if (held) return held;
    const v: unknown = await this.run('readonly', (s) => s.get(at)); if (!valid(v)) return null;
    this.memory.set(at, v); return v;
  }
  async put(slot: Slot, key: string, kept: Kept): Promise<void> { const at = `${slot}|${key}`; this.memory.set(at, kept); await this.run('readwrite', (s) => s.put(kept, at)); }
  async drop(slot: Slot, key: string): Promise<void> { const at = `${slot}|${key}`; this.memory.delete(at); await this.run('readwrite', (s) => s.delete(at)); }
  /** Every key with a ghost in this slot. */
  async keys(slot: Slot): Promise<string[]> {
    const all = new Set(this.memory.keys()); for (const k of (await this.run('readonly', (s) => s.getAllKeys())) ?? []) if (typeof k === 'string') all.add(k);
    return [...all].filter((k) => k.startsWith(`${slot}|`)).map((k) => k.slice(slot.length + 1)).sort();
  }
  /** Forgets the player's own laps. Rivals stay. */
  async clearOwn(): Promise<void> { for (const slot of ['best', 'clean'] as const) for (const k of await this.keys(slot)) await this.drop(slot, k); }
}
