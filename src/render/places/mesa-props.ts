import type { Terrain } from '../../core/terrain.ts';
import type { Kit } from '../kit.ts';
import { type Chunks, decal, pose, type V3 } from './docks-chunks.ts';
import { wallAt } from './docks-plan.ts';
import { canyonOut, canyonTop } from './mesa-canyon.ts';
import { margin, signedBends } from './mesa-plan.ts';
import { MESA_SIGN, signCell } from './mesa-signs.ts';

/** What marks the course itself: start arch, stage posts, arrow boards. People and their things are in mesa-rally.ts. */

/** Truss arch over the start line with the banner on both faces. */
function startArch(kit: Kit, half: number): void {
  const m = kit.get('metal').colour('#c9cdd1'), y = 7.5, banner = kit.get('glow').colour('#ffffff');
  for (const x of [-half, half]) { kit.get('concrete').colour('#a39d92').box(x, -0.5, 0, 2, 0.9, 2); for (const a of [-0.5, 0.5]) for (const b of [-0.5, 0.5]) m.bar([x + a, 0.3, b], [x + a, y + 2.2, b], 0.08, 6); for (let i = 0; i < 9; i++) m.bar([x - 0.5, 0.4 + i * 1.05, -0.5], [x + 0.5, 1.45 + i * 1.05, -0.5], 0.04, 4).bar([x - 0.5, 0.4 + i * 1.05, 0.5], [x + 0.5, 1.45 + i * 1.05, 0.5], 0.04, 4); }
  for (const yy of [y, y + 2.2]) for (const z of [-0.5, 0.5]) m.bar([-half, yy, z], [half, yy, z], 0.09, 6);
  const n = Math.round(half / 1.2); for (let i = 0; i < n * 2; i++) { const x0 = -half + i * (half / n), x1 = x0 + half / n; m.bar([x0, y, -0.5], [x1, y + 2.2, -0.5], 0.04, 4).bar([x0, y, 0.5], [x1, y + 2.2, 0.5], 0.04, 4); }
  const w = Math.min(half * 1.5, 30), h = w / 8;
  decal(banner, [-w / 2, y + 1.1 - h / 2, 0.62], [w / 2, y + 1.1 - h / 2, 0.62], [w / 2, y + 1.1 + h / 2, 0.62], [-w / 2, y + 1.1 + h / 2, 0.62], signCell(MESA_SIGN.banner));
  decal(banner, [w / 2, y + 1.1 - h / 2, -0.62], [-w / 2, y + 1.1 - h / 2, -0.62], [-w / 2, y + 1.1 + h / 2, -0.62], [w / 2, y + 1.1 + h / 2, -0.62], signCell(MESA_SIGN.banner));
  for (const x of [-half - 1.6, half + 1.6]) { kit.get('paint').colour('#f2b632').box(x, 0, 1.5, 0.8, 1.6, 0.8); }
}

/** Arrow board on a frame, facing oncoming cars (local +z): black with white chevrons. */
function arrowBoard(kit: Kit, dir: number, big: boolean, irons = 0): void {
  const s = big ? 1.8 : 1.35, w = 1.6 * s, h = 1.0 * s, p = kit.get('paint');
  if (irons) for (const y of [1.0 + h * 0.2, 1.0 + h * 0.8]) kit.get('metal').colour('#4a4541').bar([-w * 0.3, y, 0], [-w * 0.3, y, -irons], 0.03, 4).bar([w * 0.3, y, 0], [w * 0.3, y, -irons], 0.03, 4);
  else kit.get('wood').colour('#7a5a3c').box(-w * 0.35, -0.4, -0.05, 0.1, 1.4 + h, 0.1).box(w * 0.35, -0.4, -0.05, 0.1, 1.4 + h, 0.1);
  p.colour('#141416').box(0, 1.0, 0.02, w, h, 0.06).colour('#f3efe6');
  for (const o of [-0.45, 0.05]) {
    const x = o * s * dir, ww = 0.22 * s * dir, A: V3 = [x, 1.0 + 0.1 * s, 0.06], B: V3 = [x + ww, 1.0 + 0.1 * s, 0.06], C: V3 = [x + ww + 0.28 * s * dir, 1.0 + h / 2, 0.06], D: V3 = [x + 0.28 * s * dir, 1.0 + h / 2, 0.06], E: V3 = [x, 1.0 + h - 0.1 * s, 0.06], F: V3 = [x + ww, 1.0 + h - 0.1 * s, 0.06];
    if (dir > 0) p.quad(A, B, C, D).quad(D, C, F, E); else p.quad(B, A, D, C).quad(C, D, E, F);
  }
}

export function buildCourse(chunks: Chunks, terrain: Terrain): void {
  const track = terrain.track;
  // Start arch at the line.
  const s0 = 4, p0 = track.pointAt(s0), half = Math.max(wallAt(track, s0, -1), wallAt(track, s0, 1)) + 1.6;
  chunks.at(pose(p0.x, terrain.height(track.pointAt(s0, half).x, track.pointAt(s0, half).z), p0.z, Math.atan2(-p0.tx, -p0.tz)), (k) => startArch(k, half));
  // Stage marker posts along both edges: white, with a red reflector band.
  for (let s = 20; s < track.length; s += 26) for (const side of [-1, 1]) {
    const q = track.pointAt(s, side * (wallAt(track, s, side) + margin(track, s) + 0.4));
    if (terrain.ground(q.x, q.z).outside < margin(track, s) + 0.3) continue;
    const y = terrain.height(q.x, q.z), kit = chunks.kit(q.x, q.z);
    kit.get('paint').colour('#ece8de').box(q.x, y - 0.2, q.z, 0.12, 1.25, 0.12).colour('#b3200f').box(q.x, y + 0.85, q.z, 0.13, 0.14, 0.13);
  }
  // Arrow boards on the outside of each bend.
  signedBends(track).forEach((c) => {
    for (let k = -1; k <= 1; k++) {
      // Between rock walls the boards hang on the rock itself, on two short irons.
      const s = c.s + k * 12, wall = wallAt(track, s, c.side);
      if ((c.side < 0 ? track.barrierL : track.barrierR)[track.index(s)] === 'rock') {
        // Where the rock stands back far enough to leave room for the board.
        let best = s, room = 0; for (let o = -5; o <= 5; o++) { const top = canyonTop(terrain, s + o, c.side); let near = top < 5.4 ? 0 : 9; for (const y of [3, 3.8, 4.6]) for (const e of [-1, 0, 1]) near = Math.min(near, canyonOut(s + o + e, c.side, y, top)); if (near > room) { room = near; best = s + o; } }
        if (room < 1.0) continue; const w = wallAt(track, best, c.side), q = track.pointAt(best, c.side * (w + Math.max(0.85, room - 0.9)));
        chunks.at(pose(q.x, track.surfaceHeight(best, c.side * w) + 2.1, q.z, Math.atan2(-q.tx, -q.tz) - c.side * 0.55), (kit) => arrowBoard(kit, -c.side, k === 0, 2.4)); continue;
      }
      const q = track.pointAt(s, c.side * (wall + margin(track, s) + 0.6)); if (terrain.ground(q.x, q.z).outside < margin(track, s)) continue;
      chunks.at(pose(q.x, terrain.height(q.x, q.z), q.z, Math.atan2(-q.tx, -q.tz) - c.side * 0.25), (kit) => arrowBoard(kit, -c.side, k === 0));
    }
  });
}
