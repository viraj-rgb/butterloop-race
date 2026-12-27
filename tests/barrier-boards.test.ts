import { describe, expect, test } from 'vitest';
import { TRACK_DEFS } from '../src/core/maps/index.ts';
import { MAP_IDS } from '../src/core/modes.ts';
import { Track } from '../src/core/track.ts';
import { DRESS, strip } from '../src/render/barriers.ts';

/** Sponsor boards and catch fences: they must face the drivers and stand off the road. */

describe.each(MAP_IDS)('wall boards at %s', (id) => {
  const track = new Track(TRACK_DEFS[id]), dress = DRESS[id](track);

  test('stand outside the barrier line and face the road', () => {
    for (const { side, from, to, y0, y1, off } of dress.boards) {
      expect(off).toBeGreaterThan(0);
      const g = strip(track, side, [[from, Math.min(to, from + 60)]], y0, y1, off, (_n, f, top) => [f, top ? 1 : 0]), p = g.getAttribute('position'), n = g.getAttribute('normal'), idx = g.getIndex()!;
      for (let i = 0; i < idx.count; i += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => { const v = idx.getX(i + k); return [p.getX(v), p.getY(v), p.getZ(v)] as const; }) as [readonly [number, number, number], readonly [number, number, number], readonly [number, number, number]];
        const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const, w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]] as const;
        const nx = u[1] * w[2] - u[2] * w[1], nz = u[0] * w[1] - u[1] * w[0], at = track.project(a[0], a[2]), mid = track.pointAt(at.s, 0), v = idx.getX(i);
        // Both the winding and the stored normal look back at the centre line.
        expect(nx * (mid.x - a[0]) + nz * (mid.z - a[2])).toBeGreaterThan(0);
        expect(n.getX(v) * (mid.x - a[0]) + n.getZ(v) * (mid.z - a[2])).toBeGreaterThan(0);
        expect(Math.abs(at.d)).toBeGreaterThan(track.sample(side < 0 ? track.wallL : track.wallR, at.s) - 0.05);
      }
    }
  });
});
