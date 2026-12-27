import { bytesToText, decodeGhost, textToBytes } from '../core/ghost-codec.ts';
import { type FoundGhost } from './boards.ts';
import { cleanName } from './names.ts';
import { LAP_ID } from './wire.ts';

/**
 * Links to a lap. With the server: /g/<id>. Without it the whole ghost travels behind the #,
 * which browsers never send anywhere. Every path of the site serves the game, so both open it.
 */

/** Longer links are cut off by too many chat programs. */
export const MAX_LINK = 12_000;
export type LapLink = { readonly kind: 'id'; readonly id: string } | { readonly kind: 'packed'; readonly ghost: FoundGhost } | { readonly kind: 'broken' };

const base = (origin: string, root: string): string => `${origin}${root.endsWith('/') ? root : `${root}/`}g/`;
export const shortLink = (id: string, origin: string, root = '/'): string => base(origin, root) + id;
/** Null when the ghost is too big for a link. */
export function packedLink(bytes: Uint8Array, name: string | null, origin: string, root = '/'): string | null {
  const url = `${base(origin, root)}#${bytesToText(bytes)}${name ? `~${encodeURIComponent(name)}` : ''}`;
  return url.length > MAX_LINK ? null : url;
}

/** The lap a page address points at, or null when it is not such a link. */
export function readLink(path: string, hash: string, root = '/'): LapLink | null {
  const start = `${root.endsWith('/') ? root : `${root}/`}g`; if (path !== start && !path.startsWith(`${start}/`)) return null;
  const id = path.slice(start.length + 1).replace(/\/+$/, ''); if (id) return LAP_ID.test(id) ? { kind: 'id', id } : { kind: 'broken' };
  if (hash.length > MAX_LINK) return { kind: 'broken' };
  const [text = '', name = ''] = hash.replace(/^#/, '').split('~'), bytes = textToBytes(text), ghost = bytes && decodeGhost(bytes); if (!bytes || !ghost) return { kind: 'broken' };
  let who: string | null = null; try { who = cleanName(decodeURIComponent(name)).name; } catch { /* a damaged name is no reason to refuse the lap */ }
  return { kind: 'packed', ghost: { id: '', name: who ?? 'A friend', ghost, bytes, rank: null, total: null } };
}
