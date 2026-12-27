import { describe, expect, it } from 'vitest';
import { mod } from '../src/core/math.ts';
import { track } from './helpers.ts';

describe('track invariants', () => {
  it('is a closed loop with uniform samples', () => {
    const n = track.count;
    const gap = Math.hypot(track.px[0]! - track.px[n - 1]!, track.pz[0]! - track.pz[n - 1]!);
    expect(gap).toBeLessThan(track.step * 1.5);
    expect(Math.abs(track.py[0]! - track.py[n - 1]!)).toBeLessThan(0.2);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const d = Math.hypot(track.px[j]! - track.px[i]!, track.pz[j]! - track.pz[i]!);
      expect(d).toBeGreaterThan(track.step * 0.8);
      expect(d).toBeLessThan(track.step * 1.2);
    }
    expect(track.checkpoints).toHaveLength(12);
    expect(track.checkpoints[0]).toBe(0);
  });

  it('projects points back to their (s, d)', () => {
    for (let k = 0; k < 400; k++) {
      const s = (k * 8.37) % track.length;
      for (const d of [-7, -3, 0, 2.5, 6]) {
        const p = track.pointAt(s, d);
        const hinted = track.project(p.x, p.z, s);
        const ds = Math.abs(mod(hinted.s - s + track.length / 2, track.length) - track.length / 2);
        expect(ds).toBeLessThan(0.35);
        expect(Math.abs(hinted.d - d)).toBeLessThan(0.35);
      }
    }
  });

  it('keeps the barriers outside the road surface', () => {
    for (let i = 0; i < track.count; i++) {
      expect(track.wallL[i]!).toBeGreaterThan(track.half[i]! + 0.9);
      expect(track.wallR[i]!).toBeGreaterThan(track.half[i]! + 0.9);
    }
  });
});
