import type { Answer, ErrorCode } from './wire.ts';

/**
 * Where the server is, and the one way to talk to it. Set VITE_RACE_API when building
 * (README, "The server"). Without it everything online reports 'off' and nothing is sent.
 */

const tidy = (address: unknown): string => (typeof address === 'string' && /^https?:\/\/[^\s/]+$/.test(address.replace(/\/+$/, '')) ? address.replace(/\/+$/, '') : '');
let address = tidy(import.meta.env?.VITE_RACE_API);

export const serverAddress = (): string => address;
export const isOnlineBuild = (): boolean => address !== '';
/** For tests and for trying a local server on a page opened with ?debug&api=http://localhost:5296. */
export function useServer(to: string): void { address = tidy(to); }

/** 'off': no server in this build. 'offline': it cannot be reached. 'slow': it took too long. */
export type Trouble = ErrorCode | 'off' | 'offline' | 'slow';
export type Reply<T> = { readonly ok: true; readonly data: T } | { readonly ok: false; readonly error: Trouble; readonly detail?: string };

export interface Ask {
  readonly method?: 'GET' | 'POST' | 'DELETE'; readonly body?: unknown; readonly secret?: string | null;
  /** Milliseconds for each try. */
  readonly timeout?: number;
  readonly signal?: AbortSignal;
}
const TIMEOUT = 8000, RETRY_AFTER = 600;
const PASSING: ReadonlySet<Trouble> = new Set<Trouble>(['offline', 'slow', 'server']);

/** Asks the server. Never throws. Reads are tried twice; changes are not, because the first try may have arrived. */
export async function ask<T>(path: string, parse: (raw: unknown) => T | null, options: Ask = {}): Promise<Reply<T>> {
  if (!address) return { ok: false, error: 'off' };
  const first = await once(path, parse, options);
  if (first.ok || (options.method ?? 'GET') !== 'GET' || !PASSING.has(first.error) || options.signal?.aborted) return first;
  await new Promise((r) => setTimeout(r, RETRY_AFTER));
  return options.signal?.aborted ? first : once(path, parse, options);
}

async function once<T>(path: string, parse: (raw: unknown) => T | null, { method = 'GET', body, secret, timeout = TIMEOUT, signal }: Ask): Promise<Reply<T>> {
  const stop = new AbortController(), cancel = (): void => stop.abort(); let late = false;
  const timer = setTimeout(() => { late = true; stop.abort(); }, timeout); signal?.addEventListener('abort', cancel, { once: true });
  if (signal?.aborted) stop.abort();
  try {
    const headers: Record<string, string> = {}; if (secret) headers.authorization = `Bearer ${secret}`; if (body !== undefined) headers['content-type'] = 'application/json';
    const response = await fetch(address + path, { method, headers, signal: stop.signal, credentials: 'omit', cache: 'no-store', referrerPolicy: 'origin', ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const answer = await response.json() as Answer<unknown> | null;
    if (!answer || typeof answer !== 'object') return { ok: false, error: 'server' };
    if (!answer.ok) return { ok: false, error: (typeof answer.error === 'string' ? answer.error : 'server') as Trouble, ...(typeof answer.detail === 'string' ? { detail: answer.detail } : {}) };
    const data = parse(answer.data); return data === null ? { ok: false, error: 'server' } : { ok: true, data };
  } catch (e) {
    return { ok: false, error: late ? 'slow' : e instanceof SyntaxError ? 'server' : 'offline' };
  } finally { clearTimeout(timer); signal?.removeEventListener('abort', cancel); }
}

const TEXT: Readonly<Partial<Record<Trouble, string>>> = {
  off: 'Online times are not available in this version of the game.', offline: 'The leaderboard cannot be reached. Check your connection.', slow: 'The leaderboard is taking too long to answer.',
  not_found: 'That lap is no longer there.', too_many: 'Too many requests in a minute. Wait a little and try again.', bad_name: 'That name cannot be used. Try another.', bad_lap: 'The leaderboard did not accept this lap.',
};
/** What happened, for players. */
export const troubleText = (e: Trouble): string => TEXT[e] ?? 'The leaderboard has a problem right now. Try again later.';
