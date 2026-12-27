import { ApiError, readBody } from './http.ts';
import { requireName, requirePlayer } from './player.ts';
import type { Handler } from './router.ts';

/** Changes the name on everything this player has posted. */
export const rename: Handler = async ({ request, env }) => {
  const player = await requirePlayer(request), name = requireName((await readBody(request, 1024)).name);
  const { meta } = await env.DB.prepare('UPDATE players SET name = ?2 WHERE id = ?1').bind(player, name).run();
  if (!meta.changes) throw new ApiError('not_found');
  return { name };
};

/** Removes the player with every lap. */
export const forgetMe: Handler = async ({ request, env }) => {
  const player = await requirePlayer(request), { DB } = env;
  const [laps] = await DB.batch([DB.prepare('DELETE FROM laps WHERE player = ?1').bind(player), DB.prepare('DELETE FROM players WHERE id = ?1').bind(player)]);
  return { laps: laps!.meta.changes };
};
