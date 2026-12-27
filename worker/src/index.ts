import { handle } from './api.ts';
import type { Env } from './router.ts';

export { Room } from './room.ts';

export default { fetch: (request, env) => handle(request, env) } satisfies ExportedHandler<Env>;
