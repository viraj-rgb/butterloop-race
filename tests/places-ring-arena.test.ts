import { describe, expect, test } from 'vitest';
import { TRACK_DEFS } from '../src/core/maps/index.ts';
import { Terrain } from '../src/core/terrain.ts';
import { Track } from '../src/core/track.ts';
import { arenaProps, outsideBarrier, ovalPoints, ovalValue } from '../src/render/places/arena-layout.ts';
import { BARRIER_CLEAR, clearance, ringLayout, spanClear, standDepth } from '../src/render/places/ring-layout.ts';

describe('Suzaku Ring scenery', () => {
  const track = new Track(TRACK_DEFS.ring), terrain = new Terrain(track), layout = ringLayout(track, terrain);
  // Whole-lap searches here, not the terrain's grid, so a stretch of road that folds back nearby counts too.
  const clear = (x: number, z: number) => clearance(track, x, z);
  const at = (s: number, side: number, off: number) => track.pointAt(s, side * (track.sample(side < 0 ? track.wallL : track.wallR, s) + off));

  test('stands sit wholly behind the barriers', () => {
    expect(layout.stands.length).toBeGreaterThanOrEqual(5);
    for (const sp of [layout.main, ...layout.stands]) expect(spanClear(track, sp, standDepth(sp.rows))).toBe(true);
  });

  test('the pit lane slab keeps outside the barrier line from end to end', () => {
    // The slab is straight while the wall is not, so its road edge is measured in the slab's own frame.
    const P = layout.pits, p = track.pointAt((P.from + P.to) / 2, P.wall), half = (P.to - P.from) / 2 + 6;
    for (let x = -half; x <= half; x += 2) expect(clear(p.x + p.tx * x - p.tz * 0.7, p.z + p.tz * x + p.tx * 0.7)).toBeGreaterThan(0.6);
  });

  test('posts, boards, cameras and hoardings keep clear of the track', () => {
    expect(layout.posts.length).toBeGreaterThan(8);
    expect(layout.brakes.length).toBeGreaterThan(6);
    expect(layout.boards.length).toBeGreaterThan(40);
    for (const p of layout.posts) { const q = at(p.s, p.side, p.off); expect(clear(q.x, q.z) - 1.4).toBeGreaterThan(BARRIER_CLEAR); }
    for (const p of layout.cameras) { const q = at(p.s, p.side, p.off); expect(clear(q.x, q.z) - 2.2).toBeGreaterThan(BARRIER_CLEAR); }
    for (const p of [...layout.brakes, ...layout.boards]) { const q = at(p.s, p.side, p.off); expect(clear(q.x, q.z)).toBeGreaterThan(BARRIER_CLEAR); }
  });

  test('arches and the footbridge stand on legs outside both barriers', () => {
    for (const s of [...layout.arches, layout.footbridge]) for (const side of [-1, 1]) {
      const w = Math.max(track.sample(track.wallL, s), track.sample(track.wallR, s)), q = track.pointAt(s, side * (w + 1.6));
      expect(clear(q.x, q.z)).toBeGreaterThan(BARRIER_CLEAR);
    }
  });

  test('the wheel, car park and light towers are well away from the lap', () => {
    expect(clear(layout.wheel.x, layout.wheel.z)).toBeGreaterThan(60);
    const { x0, z0, x1, z1 } = layout.carPark;
    for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1], [(x0 + x1) / 2, (z0 + z1) / 2]] as const) expect(clear(x, z)).toBeGreaterThan(20);
    for (const p of layout.lightTowers) expect(clear(p.x, p.z)).toBeGreaterThan(10);
  });
});

describe('Oni Dome scenery', () => {
  const track = new Track(TRACK_DEFS.arena), terrain = new Terrain(track);

  test('the oval encloses every barrier with room to spare', () => {
    for (let i = 0; i < track.count; i++) for (const side of [-1, 1]) {
      const s = i * track.step, p = track.pointAt(s, side * (track.sample(side < 0 ? track.wallL : track.wallR, s) + 8));
      expect(ovalValue(p.x, p.z)).toBeLessThan(1);
    }
    for (const p of ovalPoints()) expect(outsideBarrier(track, p.x, p.z)).toBeGreaterThan(8);
  });

  test('props on the clay stay off the course', () => {
    const props = arenaProps(track, terrain);
    expect(props.filter((p) => p.kind === 'flame').length).toBe(4);
    expect(props.length).toBeGreaterThan(30);
    for (const p of props) expect(outsideBarrier(track, p.x, p.z) - p.r).toBeGreaterThan(0.7);
  });

  test('every crushable car lies on the course, inside the barriers', () => {
    expect(track.crushables.length).toBeGreaterThan(0);
    for (const c of track.crushables) expect(Math.abs(c.d) + 1).toBeLessThan(track.sample(track.half, c.s));
  });
});
