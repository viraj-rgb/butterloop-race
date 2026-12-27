import { ApiError, failure, success } from './http.ts';
import { lapBoard, postLap, sharedLap } from './laps.ts';
import { forgetMe, rename } from './me.ts';
import { checkOrigin, preflight, withCors } from './origin.ts';
import { enterRoom, openRoom } from './rooms.ts';
import { type Env, findRoute, type Route } from './router.ts';

/** Add new routes here. Patterns match the whole path. */
const ROUTES: readonly Route[] = [
  { method: 'GET', path: /^\/$/, run: async () => ({ name: 'butterloop-race-api' }) },
  { method: 'GET', path: /^\/boards\/laps$/, run: lapBoard },
  { method: 'GET', path: /^\/laps\/([^/]{1,32})$/, run: sharedLap },
  { method: 'POST', path: /^\/laps$/, run: postLap },
  { method: 'POST', path: /^\/me$/, run: rename },
  { method: 'DELETE', path: /^\/me$/, run: forgetMe },
  { method: 'POST', path: /^\/rooms$/, run: openRoom },
  { method: 'GET', path: /^\/rooms\/([^/]{1,16})\/socket$/, run: enterRoom },
];

async function answer(request: Request, env: Env, now: number, origin: string | null): Promise<Response> {
  const url = new URL(request.url), { route, parts } = findRoute(ROUTES, request.method, url.pathname), reads = request.method === 'GET';
  // Every change comes from the game's own pages.
  if (!reads && !origin) throw new ApiError('origin');
  const { success: allowed } = await (reads ? env.READ_LIMIT : env.WRITE_LIMIT).limit({ key: request.headers.get('cf-connecting-ip') ?? 'local' });
  if (!allowed) throw new ApiError('too_many');
  const out = await route.run({ request, env, url, parts, now });
  return out instanceof Response ? out : success(out);
}

export async function handle(request: Request, env: Env, now = Math.floor(Date.now() / 1000)): Promise<Response> {
  let origin: string | null = null;
  try {
    origin = checkOrigin(request, env.ALLOWED_ORIGINS);
    if (request.method === 'OPTIONS') return withCors(preflight(), origin);
    const response = await answer(request, env, now, origin);
    return response.status === 101 ? response : withCors(response, origin);
  } catch (e) {
    if (e instanceof ApiError) return withCors(failure(e), origin);
    // The message only: requests carry a secret and an address, and neither belongs in a log.
    console.error('Request failed', e instanceof Error ? e.message : 'unknown');
    return withCors(failure(new ApiError('server')), origin);
  }
}
