import { cleanName } from '../../src/net/names.ts';
import { SECRET } from '../../src/net/wire.ts';
import { ApiError, sha256 } from './http.ts';

/** Turns a device's secret into the id used everywhere on the server. The secret itself is never stored or logged. */
export async function playerFromSecret(secret: unknown): Promise<string> {
  if (typeof secret !== 'string' || !SECRET.test(secret)) throw new ApiError('no_player');
  return sha256(`dragon-pass:${secret}`);
}

export async function askingPlayer(request: Request): Promise<string | null> {
  const header = request.headers.get('authorization'); if (header === null) return null;
  return playerFromSecret(header.startsWith('Bearer ') ? header.slice(7) : null);
}
export async function requirePlayer(request: Request): Promise<string> {
  const player = await askingPlayer(request); if (!player) throw new ApiError('no_player');
  return player;
}

export function requireName(raw: unknown): string {
  const { name, fault } = cleanName(raw); if (name === null) throw new ApiError('bad_name', fault);
  return name;
}

export const savePlayer = (db: D1Database, id: string, name: string, now: number): D1PreparedStatement =>
  db.prepare('INSERT INTO players (id, name, created) VALUES (?1, ?2, ?3) ON CONFLICT (id) DO UPDATE SET name = excluded.name').bind(id, name, now);
