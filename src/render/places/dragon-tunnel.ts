import type { Group } from 'three';
import type { Terrain } from '../../core/terrain.ts';
import { Kit, type KitMaterials } from '../kit.ts';
import { faceOut, inside, pose } from './docks-chunks.ts';
import { disc } from './dragon-props.ts';

/** Everything bolted to the lining: fans, exit signs, call boxes, brackets, junction boxes, reflectors. */
export function buildTunnelFittings(terrain: Terrain, mats: KitMaterials): Group {
  const kit = new Kit(), track = terrain.track, { from, to } = terrain.tunnel, m = kit.get('metal'), p = kit.get('paint'), g = kit.get('glow'), w = (s: number, side: number) => track.sample(side < 0 ? track.wallL : track.wallR, s);
  // Frame on the wall: +z into the tunnel, x along it, y from the road.
  const wall = (s: number, side: number, out: number, fn: () => void) => { const q = track.pointAt(s, side * (w(s, side) + 0.36 - out)); kit.at(pose(q.x, q.y, q.z, Math.atan2(-q.tx, -q.tz) + (side > 0 ? -Math.PI / 2 : Math.PI / 2)), fn); };
  const roof = (s: number, fn: () => void) => { const q = track.pointAt(s, 0); kit.at(pose(q.x, q.y, q.z, Math.atan2(-q.tx, -q.tz)), fn); };
  // Pairs of jet fans under the crown.
  for (let s = from + 32; s < to - 20; s += 58) roof(s, () => { for (const x of [-1.25, 1.25]) { const old = m.matrix, rot = pose(x, 5.62, 0, Math.PI / 2); inside(kit, rot, () => { disc(m.colour('#8f959a'), 0, 0, 0, 0.44, 2.6, 18); disc(m.colour('#c3c8cc'), -1.32, 0, 0, 0.5, 0.14, 18); disc(m.colour('#c3c8cc'), 1.32, 0, 0, 0.5, 0.14, 18); disc(p.colour('#0c0d0e'), 0, 0, 0, 0.4, 2.8, 16); disc(p.colour('#b8bcc0'), 0, 0, 0, 0.12, 2.86, 10); }); m.matrix = old; for (const z of [-0.8, 0.8]) m.colour('#5d6267').bar([x - 0.3, 6.0, z], [x - 0.42, 6.6, z], 0.03, 5).bar([x + 0.3, 6.0, z], [x + 0.42, 6.5, z], 0.03, 5); } });
  for (let s = from + 12, i = 0; s < to - 8; s += 24, i++) {
    const side = i % 2 ? 1 : -1;
    // Way out: a running figure on lit green, arrows to both ends.
    wall(s, side, 0.0, () => { p.colour('#2a2d30').box(0, 1.72, 0.06, 1.25, 0.5, 0.12); faceOut(g.colour('#1fae62', 1.5), [-0.58, 1.76, 0.13], [1.16, 0, 0], [0, 0.42, 0], [0, 0, 1]); g.colour('#eafff2', 1.7).bar([0.02, 2.02, 0.14], [-0.06, 1.9, 0.14], 0.028, 4).bar([-0.06, 1.9, 0.14], [-0.16, 1.82, 0.14], 0.022, 4).bar([-0.05, 1.9, 0.14], [0.06, 1.83, 0.14], 0.022, 4).bar([0.02, 2.01, 0.14], [0.13, 1.95, 0.14], 0.018, 4).sphere(0.05, 2.09, 0.14, 0.035, 6); for (const e of [-1, 1]) g.bar([e * 0.28, 1.97, 0.14], [e * 0.48, 1.97, 0.14], 0.018, 4).bar([e * 0.48, 1.97, 0.14], [e * 0.41, 2.04, 0.14], 0.016, 4).bar([e * 0.48, 1.97, 0.14], [e * 0.41, 1.9, 0.14], 0.016, 4); });
    // Call box and extinguisher in a red cabinet with a lamp above.
    if (i % 2 === 0) wall(s + 10, side, 0.0, () => { // Lit by its own lamp, so it can be found in the dark.
      g.colour('#9c1f16', 0.42).box(0, 1.25, 0.12, 0.85, 1.0, 0.24, 0.7, 1).colour('#c9ccd0', 0.4).box(0.18, 1.35, 0.245, 0.36, 0.78, 0.015).colour('#23262a', 0.4).box(-0.24, 1.5, 0.25, 0.22, 0.3, 0.03); g.colour('#ff5038', 4).sphere(0, 2.42, 0.14, 0.09, 8); });
    wall(s + 5, -side, 0.0, () => { m.colour('#7d8388').box(0, 3.02, 0.08, 0.5, 0.42, 0.18).bar([0.15, 2.78, 0.08], [0.15, 3.05, 0.08], 0.025, 5); });
  }
  for (const side of [-1, 1]) for (let s = from + 3; s < to - 2; s += 6) { wall(s, side, 0.0, () => { m.colour('#4d5257').box(0, 2.62, 0.1, 0.08, 0.26, 0.24); m.box(0, 0.98, 0.06, 0.07, 0.14, 0.14); g.colour(side > 0 ? '#ffb347' : '#f4f6ff', 1.1).box(0, 1.28, 0.03, 0.13, 0.08, 0.03); }); }
  return kit.build(mats);
}
