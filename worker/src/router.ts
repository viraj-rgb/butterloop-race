import { ApiError } from './http.ts';
import type { Room } from './room.ts';

export interface Env {
  readonly DB: D1Database;
  /** One object per live room, named by its code. */
  readonly ROOMS: DurableObjectNamespace<Room>;
  /** Comma separated. */
  readonly ALLOWED_ORIGINS: string;
  readonly READ_LIMIT: RateLimit; readonly WRITE_LIMIT: RateLimit;
}

export interface Call {
  readonly request: Request; readonly env: Env; readonly url: URL;
  /** The parts of the path in brackets, in order. */
  readonly parts: readonly string[];
  /** Seconds since 1970. */
  readonly now: number;
}
/** Returns the data of a successful answer, or a whole Response (a WebSocket upgrade, for example). Throw ApiError to refuse. */
export type Handler = (call: Call) => Promise<unknown>;
export interface Route { readonly method: string; readonly path: RegExp; readonly run: Handler }

export function findRoute(routes: readonly Route[], method: string, path: string): { route: Route; parts: string[] } {
  let known = false;
  for (const route of routes) {
    const m = route.path.exec(path); if (!m) continue;
    known = true; if (route.method === method) return { route, parts: m.slice(1) };
  }
  throw new ApiError(known ? 'method' : 'not_found');
}
