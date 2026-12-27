import { CODE_LENGTH, CODE_LETTERS, ROOM_CODE } from '../../src/net/room-wire.ts';
import { ApiError } from './http.ts';
import type { Env, Handler } from './router.ts';

const TRIES = 5;
const newCode = (): string => [...crypto.getRandomValues(new Uint32Array(CODE_LENGTH))].map((n) => CODE_LETTERS[n % CODE_LETTERS.length]).join('');
const stubOf = (env: Env, code: string) => env.ROOMS.get(env.ROOMS.idFromName(code));

/** Opens a new room and answers with its code. */
export const openRoom: Handler = async ({ env }) => {
  for (let i = 0; i < TRIES; i++) { const code = newCode(); if (await stubOf(env, code).open(code)) return { code }; }
  throw new ApiError('server');
};

/** The socket of a room. Browsers do not apply CORS to sockets, so the page is checked here. */
export const enterRoom: Handler = async ({ request, env, parts }) => {
  if (!request.headers.get('origin')) throw new ApiError('origin');
  const code = parts[0] ?? ''; if (!ROOM_CODE.test(code) || request.headers.get('upgrade')?.toLowerCase() !== 'websocket') throw new ApiError('bad_request');
  return stubOf(env, code).fetch(request);
};
