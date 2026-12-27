/** Pure spatial navigation: from one box, the best box in a direction. Used for keyboard and gamepad menus. */

export type Dir = 'up' | 'down' | 'left' | 'right';

export interface Box { left: number; top: number; width: number; height: number }

/**
 * Picks the candidate index nearest in `dir`, preferring boxes that overlap
 * the current one on the cross axis. Returns -1 when nothing lies that way.
 */
export function pickNext(from: Box, boxes: readonly Box[], dir: Dir): number {
  const fcx = from.left + from.width / 2, fcy = from.top + from.height / 2;
  let best = -1, bestScore = Infinity;
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i]!;
    if (b === from || (b.left === from.left && b.top === from.top && b.width === from.width && b.height === from.height)) continue;
    const cx = b.left + b.width / 2, cy = b.top + b.height / 2;
    let main: number, cross: number, overlap: boolean;
    if (dir === 'up' || dir === 'down') {
      main = dir === 'down' ? b.top - (from.top + from.height) : from.top - (b.top + b.height);
      // Allow slight overlap from tight layouts.
      if (main < -Math.min(from.height, b.height) * 0.5) continue;
      // Left-aligned lists read left to right, so a shared left edge counts as aligned.
      cross = Math.min(Math.abs(cx - fcx), Math.abs(b.left - from.left));
      overlap = b.left < from.left + from.width && b.left + b.width > from.left;
    } else {
      main = dir === 'right' ? b.left - (from.left + from.width) : from.left - (b.left + b.width);
      if (main < -Math.min(from.width, b.width) * 0.5) continue;
      cross = Math.abs(cy - fcy);
      overlap = b.top < from.top + from.height && b.top + b.height > from.top;
    }
    const score = Math.max(0, main) + cross * (overlap ? 0.25 : 2) + (overlap ? 0 : 400);
    if (score < bestScore) { bestScore = score; best = i; }
  }
  return best;
}

/** Wraps a cyclic choice index. */
export const cycle = (i: number, step: number, n: number): number => (n <= 0 ? 0 : (((i + step) % n) + n) % n);
