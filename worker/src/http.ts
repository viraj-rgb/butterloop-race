import type { Answer, ErrorCode } from '../../src/net/wire.ts';

const STATUS: Readonly<Record<ErrorCode, number>> = { bad_request: 400, bad_name: 422, bad_lap: 422, no_player: 401, not_found: 404, too_large: 413, too_many: 429, origin: 403, method: 405, server: 500 };

/** A refusal the game can act on. Anything else that goes wrong becomes a plain 'server'. */
export class ApiError extends Error {
  readonly code: ErrorCode; readonly detail: string | undefined;
  constructor(code: ErrorCode, detail?: string) { super(code); this.code = code; this.detail = detail; }
  get status(): number { return STATUS[this.code]; }
}

const json = (body: Answer<unknown>, status: number): Response => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' },
});
export const success = (data: unknown): Response => json({ ok: true, data }, 200);
export const failure = (e: ApiError): Response => json({ ok: false, error: e.code, ...(e.detail ? { detail: e.detail } : {}) }, e.status);

/** Reads a JSON object from the body without ever holding more than `limit` bytes. */
export async function readBody(request: Request, limit: number): Promise<Record<string, unknown>> {
  if (Number(request.headers.get('content-length') ?? 0) > limit) throw new ApiError('too_large');
  const chunks: Uint8Array[] = []; let size = 0;
  for await (const chunk of (request.body ?? []) as AsyncIterable<Uint8Array>) {
    size += chunk.byteLength; if (size > limit) throw new ApiError('too_large');
    chunks.push(chunk);
  }
  let body: unknown; try { body = JSON.parse(await new Blob(chunks).text()); } catch { throw new ApiError('bad_request', 'json'); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new ApiError('bad_request', 'json');
  return body as Record<string, unknown>;
}

const hex = (bytes: Uint8Array): string => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
export const sha256 = async (text: string): Promise<string> => hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))));
