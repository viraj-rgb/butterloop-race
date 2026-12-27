import type { CarId } from '../core/cars.ts';
import type { SurfaceClass, WeatherId } from '../core/conditions.ts';
import { surfaceClass } from '../core/conditions.ts';
import type { MapId } from '../core/modes.ts';
import type { KeyValueStore } from '../core/save.ts';
import { cleanName } from './names.ts';
import { SECRET } from './wire.ts';

/** Who the player is online: a random secret made on this device and a nickname. There is no account. */

export type GhostChoice = 'none' | 'mine' | 'rival' | 'top';
const CHOICES: readonly GhostChoice[] = ['none', 'mine', 'rival', 'top'];

export const ghostKey = (place: MapId, car: CarId, surface: SurfaceClass): string => `${place}|${car}|${surface}`;
export const ghostKeyFor = (c: { readonly map: MapId; readonly car: CarId; readonly weather?: WeatherId }): string => ghostKey(c.map, c.car, surfaceClass(c.weather ?? 'clear'));

export const PLAYER_KEY = 'dragonpass.player.v1';
const KEY = /^[a-z]{2,12}\|[a-z]{2,12}\|[a-z]{2,6}$/, MAX_KEYS = 200, MAX_CHARS = 40_000;

interface Stored {
  secret: string | null; name: string | null;
  /** The name question was answered or put away once. */
  asked: boolean;
  ghost: GhostChoice;
  /** Best time the server holds, in microseconds, by board. */
  posted: Record<string, number>;
}
const blank = (): Stored => ({ secret: null, name: null, asked: false, ghost: 'mine', posted: {} });

function read(text: string | null): Stored {
  const out = blank(); if (!text || text.length > MAX_CHARS) return out;
  let o: Record<string, unknown>; try { o = JSON.parse(text) as Record<string, unknown>; } catch { return out; }
  if (typeof o !== 'object' || o === null || Array.isArray(o)) return out;
  if (typeof o.secret === 'string' && SECRET.test(o.secret)) out.secret = o.secret;
  out.name = out.secret ? cleanName(o.name).name : null; out.asked = o.asked === true;
  if (CHOICES.includes(o.ghost as GhostChoice)) out.ghost = o.ghost as GhostChoice;
  const entries = (v: unknown): [string, unknown][] => (typeof v === 'object' && v !== null ? Object.entries(v).filter(([k]) => KEY.test(k)).slice(0, MAX_KEYS) : []);
  for (const [k, v] of entries(o.posted)) if (typeof v === 'number' && Number.isInteger(v) && v > 0) out.posted[k] = v;
  return out;
}

const deviceStore = (): KeyValueStore | null => { try { return globalThis.localStorage ?? null; } catch { return null; } };
const newSecret = (): string => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');

export class Player {
  private data: Stored; private readonly store: KeyValueStore | null;
  constructor(store: KeyValueStore | null = deviceStore()) {
    this.store = store; let text: string | null = null;
    try { text = store?.getItem(PLAYER_KEY) ?? null; } catch { /* blocked storage: start fresh, kept in memory */ }
    this.data = read(text);
  }
  private keep(patch: Partial<Stored>): void {
    this.data = { ...this.data, ...patch };
    try { this.store?.setItem(PLAYER_KEY, JSON.stringify(this.data)); } catch { /* full or blocked: it still holds until the page closes */ }
  }

  get name(): string | null { return this.data.name; }
  /** Null until the player has a name: nothing identifies them before that. */
  get secret(): string | null { return this.data.name ? this.data.secret : null; }
  /** Ask for a name once, and never again after it was put away. */
  get shouldAsk(): boolean { return !this.data.name && !this.data.asked; }
  get ghost(): GhostChoice { return this.data.ghost; }
  set ghost(ghost: GhostChoice) { this.keep({ ghost }); }

  /** Takes a name that cleanName() accepts. */
  setName(name: string): void { const clean = cleanName(name).name; if (clean) this.keep({ name: clean, asked: true, secret: this.data.secret ?? newSecret() }); }
  skip(): void { this.keep({ asked: true }); }

  posted(key: string): number | null { return this.data.posted[key] ?? null; }
  markPosted(key: string, micros: number): void { this.keep({ posted: { ...this.data.posted, [key]: micros } }); }

  /** After the server has deleted everything: a later name starts as somebody new. */
  forget(): void { this.keep({ secret: null, name: null, asked: true, posted: {} }); }
}
