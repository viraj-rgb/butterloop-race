import { describe, expect, test } from 'vitest';
import { QUARTER_MILE, SIXTY_FEET } from '../src/core/drag.ts';
import { TRACK_DEFS } from '../src/core/maps/index.ts';
import { Track } from '../src/core/track.ts';
import { BEHIND, BOARDS, FINISH, MARKS, plots, stripApron, TREE, WALL } from '../src/render/places/strip-plan.ts';

const track = new Track(TRACK_DEFS.strip);

describe('airfield plan', () => {
  test('lap distance runs due north along x = 0 with the wall where the plan expects it', () => {
    for (const s of [-60, 0, 100, 402, 700, 880]) {
      const p = track.pointAt(s, 0);
      expect(Math.abs(p.x)).toBeLessThan(0.05); expect(p.z).toBeCloseTo(-s, 0);
      expect(track.sample(track.wallR, s)).toBeCloseTo(WALL, 1); expect(track.sample(track.wallL, s)).toBeCloseTo(WALL, 1);
    }
  });
  test('nothing stands on the strip or on the road back', () => {
    for (const p of plots()) {
      expect(p.x0 >= BEHIND || p.x1 <= -BEHIND, p.name).toBe(true);
      for (let s = 1060; s < track.length - 60; s += 12) { const c = track.pointAt(s, 0); expect(c.x > p.x0 - 11 && c.x < p.x1 + 11 && c.z > p.z0 - 11 && c.z < p.z1 + 11, `${p.name} on the road at ${s}`).toBe(false); }
    }
  });
  test('no two buildings overlap', () => {
    const all = plots();
    all.forEach((a, i) => all.slice(i + 1).forEach((b) => { expect(a.x0 < b.x1 && b.x0 < a.x1 && a.z0 < b.z1 && b.z0 < a.z1, `${a.name} and ${b.name}`).toBe(false); }));
  });
  test('the marks sit at the measured distances', () => {
    expect(FINISH).toBe(QUARTER_MILE); expect(MARKS[0]!.s).toBe(SIXTY_FEET); expect(TREE).toBeGreaterThan(2); expect(BOARDS).toBeGreaterThan(FINISH);
  });
  test('concrete round the start, grass further out', () => { expect(stripApron(20, 0)).toBe(1); expect(stripApron(-60, -400)).toBe(0); });
});
