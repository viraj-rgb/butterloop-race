import { describe, expect, it } from 'vitest';
import { mod } from '../src/core/math.ts';
import { TRACK_DEFS } from '../src/core/maps/index.ts';
import { MAP_IDS } from '../src/core/modes.ts';
import { Terrain } from '../src/core/terrain.ts';
import { Track } from '../src/core/track.ts';

describe.each(MAP_IDS)('course %s', (id) => {
  const track = new Track(TRACK_DEFS[id]);

  it('closes smoothly', () => {
    const n = track.count, last = n - 1;
    expect(Math.hypot(track.px[0]! - track.px[last]!, track.pz[0]! - track.pz[last]!)).toBeLessThan(track.step * 1.5);
    expect(Math.abs(track.py[0]! - track.py[last]!)).toBeLessThan(0.25);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, turn = track.tx[i]! * track.tx[j]! + track.tz[i]! * track.tz[j]!;
      expect(turn).toBeGreaterThan(0.97);
    }
  });

  it('never folds one stretch of road through the barriers of another', () => {
    const n = track.count, jump = Math.ceil(16 / track.step);
    for (let i = 0; i < n; i += jump) for (let j = i + jump * 6; j < n; j += jump) {
      if (Math.min(j - i, n - (j - i)) * track.step < 110) continue;
      const gap = Math.hypot(track.px[i]! - track.px[j]!, track.pz[i]! - track.pz[j]!);
      if (gap < 60) expect(gap, `${(i * track.step).toFixed(0)} and ${(j * track.step).toFixed(0)}`).toBeGreaterThan(Math.max(track.wallL[i]!, track.wallR[i]!) + Math.max(track.wallL[j]!, track.wallR[j]!));
    }
  });

  it('projects points on the road back to where they came from', () => {
    for (let k = 0; k < 200; k++) {
      const s = (k * 23.7) % track.length, d = (k % 9) - 4, p = track.pointAt(s, d), back = track.project(p.x, p.z, s);
      expect(Math.abs(mod(back.s - s + track.length / 2, track.length) - track.length / 2)).toBeLessThan(0.5);
      expect(Math.abs(back.d - d)).toBeLessThan(0.5);
    }
  });

  it('has land that meets the road and stays finite', () => {
    const terrain = new Terrain(track); let worst = 0;
    for (let s = 0; s < track.length; s += 7) for (const side of [-1, 1]) {
      const wall = track.sample(side < 0 ? track.wallL : track.wallR, s), p = track.pointAt(s, side * (wall - 0.3)), h = terrain.height(p.x, p.z);
      expect(Number.isFinite(h)).toBe(true);
      worst = Math.max(worst, h - track.surfaceHeight(s, side * (wall - 0.3)));
    }
    expect(worst).toBeLessThan(0.3); // the ground never pokes through the drivable surface
  });
});
