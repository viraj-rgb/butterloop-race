import { describe, expect, test } from 'vitest';
import { mostInBand, STRIDE } from '../src/render/lod-scatter.ts';

/** Repeatable scatter, denser towards one corner. */
function scatter(n: number, size: number): Float32Array {
  const out = new Float32Array(n * STRIDE);
  let seed = 7;
  const next = (): number => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < n; i++) { out[i * STRIDE] = (next() ** 1.6 - 0.5) * size; out[i * STRIDE + 2] = (next() - 0.5) * size; }
  return out;
}

/** The plain definition: every cell of the ring around every occupied cell. */
function slow(records: Float32Array, from: number, to: number): number {
  const C = 40, grid = new Map<string, number>(), n = records.length / STRIDE, r = Math.ceil(to / C) + 1;
  for (let i = 0; i < n; i++) { const k = `${Math.floor(records[i * STRIDE]! / C)},${Math.floor(records[i * STRIDE + 2]! / C)}`; grid.set(k, (grid.get(k) ?? 0) + 1); }
  let best = 0;
  for (const k of grid.keys()) {
    const [a, b] = k.split(',').map(Number) as [number, number];
    let sum = 0;
    for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
      const far = Math.hypot(Math.max(0, Math.abs(i) - 1), Math.max(0, Math.abs(j) - 1)) * C, near = Math.hypot(Math.abs(i) + 1, Math.abs(j) + 1) * C;
      if (far <= to && near >= from) sum += grid.get(`${a + i},${b + j}`) ?? 0;
    }
    best = Math.max(best, sum);
  }
  return Math.min(n, best);
}

describe('plant buffers', () => {
  test('the quick count equals the plain one for near and far bands', () => {
    const records = scatter(900, 1400);
    for (const [from, to] of [[-20, 40], [20, 90], [70, 260], [240, 700], [-5, 1200]] as const) expect(mostInBand(records, from, to)).toBe(slow(records, from, to));
  });

  test('no viewpoint ever needs more than the buffer holds', () => {
    const records = scatter(2000, 1600), cap = mostInBand(records, 60, 200);
    for (let i = 0; i < 2000; i += 37) {
      const x = records[i * STRIDE]! + 9, z = records[i * STRIDE + 2]! - 11;
      let inside = 0;
      for (let k = 0; k < 2000; k++) { const d = Math.hypot(records[k * STRIDE]! - x, records[k * STRIDE + 2]! - z); if (d >= 60 && d <= 200) inside++; }
      expect(inside).toBeLessThanOrEqual(cap);
    }
  });

  test('nothing planted, or a band wider than the map, needs no search', () => {
    expect(mostInBand(new Float32Array(0), 0, 100)).toBe(0);
    expect(mostInBand(scatter(50, 500), 0, 4000)).toBe(50);
  });
});
