import { describe, expect, it } from 'vitest';
import type { QualityTier } from '../src/core/types.ts';
import { Governor, guessTier, tierFromBenchmark } from '../src/game/governor.ts';

/** Feeds `seconds` of frames at `ms` each and returns every change asked for. */
function feed(g: Governor, ms: number, seconds: number, tier: QualityTier, inMenu: boolean) {
  const out = []; for (let t = 0; t < seconds; t += ms / 1000) { const a = g.sample(ms, tier, inMenu); if (a) out.push(a); }
  return out;
}

describe('resolution governor', () => {
  it('leaves a machine that holds 60 alone', () => { expect(feed(new Governor(), 16.7, 60, 'high', false)).toEqual([]); });
  it('drops resolution, not detail, during a race', () => {
    const a = feed(new Governor(), 24, 10, 'high', false);
    expect(a.length).toBeGreaterThan(1); expect(a.every((x) => x.tier === null)).toBe(true); expect(a.at(-1)!.scale).toBeLessThan(0.8);
  });
  it('keeps detail through a bad race and lowers it once the race is over', () => {
    const g = new Governor(); expect(feed(g, 40, 60, 'high', false).every((x) => x.tier === null)).toBe(true);
    expect(g.sample(16, 'high', true)).toEqual({ scale: 1, tier: 'medium' }); expect(feed(g, 16, 10, 'medium', true)).toEqual([]);
  });
  it('never goes below its floor', () => { const g = new Governor(); feed(g, 28, 60, 'medium', false); expect(g.scale).toBeGreaterThanOrEqual(0.6); });
  it('lowers detail in the menu when resolution alone is not enough', () => { expect(feed(new Governor(), 40, 10, 'high', true).some((x) => x.tier === 'medium')).toBe(true); });
  it('has nothing below low', () => { expect(feed(new Governor(), 60, 20, 'low', true).every((x) => x.tier === null)).toBe(true); });
  it('ignores a single long stall such as a hidden tab', () => { const g = new Governor(); expect(g.sample(4000, 'high', true)).toBeNull(); expect(feed(g, 16.7, 5, 'high', true)).toEqual([]); });
  it('raises resolution again after a calm spell and backs off when that fails', () => {
    const g = new Governor(); feed(g, 24, 4, 'high', false); const low = g.scale;
    expect(feed(g, 10, 12, 'high', false).length).toBeGreaterThan(0); expect(g.scale).toBeGreaterThan(low);
    feed(g, 24, 4, 'high', false); expect(feed(g, 10, 9, 'high', false)).toEqual([]);
  });
  it('leaves a display capped at 30 alone when frames are known to be cheap', () => {
    const g = new Governor(); g.expectedMs = 7; expect(feed(g, 33.3, 30, 'high', true)).toEqual([]);
    const h = new Governor(); h.expectedMs = 26; expect(feed(h, 33.3, 30, 'high', true).length).toBeGreaterThan(0);
  });
  it('rejects nonsense frame times', () => { const g = new Governor(); for (const v of [NaN, -5, 0, Infinity]) expect(g.sample(v, 'high', true)).toBeNull(); });
});

describe('first quality guess', () => {
  it.each([
    ['ANGLE (NVIDIA, NVIDIA GeForce RTX 4070 Laptop GPU Direct3D11)', false, 16, 'high'], ['Google SwiftShader', false, 16, 'low'],
    ['ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11)', false, 8, 'medium'], ['Adreno (TM) 740', true, 8, 'medium'], ['Mali-G52', true, 8, 'low'], ['', false, 4, 'medium'],
  ] as const)('%s', (gpu, touch, cores, want) => { expect(guessTier(gpu, touch, cores)).toBe(want); });
  it('drops by how far the measurement misses', () => { expect([8, 20, 60].map((ms) => tierFromBenchmark('high', ms))).toEqual(['high', 'medium', 'low']); expect(tierFromBenchmark('low', 200)).toBe('low'); });
});
