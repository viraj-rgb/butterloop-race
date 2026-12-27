import { ApiError } from './http.ts';

/** Which pages may talk to this server. Use `checkOrigin` for WebSocket upgrades too: browsers do not apply CORS to those. */

export function checkOrigin(request: Request, allowed: string): string | null {
  const origin = request.headers.get('origin'); if (origin === null) return null;
  if (!allowed.split(',').some((o) => o.trim() === origin)) throw new ApiError('origin');
  return origin;
}

export function withCors(response: Response, origin: string | null): Response {
  if (!origin) return response;
  const out = new Response(response.body, response);
  out.headers.set('access-control-allow-origin', origin); out.headers.set('vary', 'origin');
  return out;
}

export const preflight = (): Response => new Response(null, {
  status: 204, headers: { 'access-control-allow-methods': 'GET, POST, DELETE', 'access-control-allow-headers': 'authorization, content-type', 'access-control-max-age': '86400' },
});
