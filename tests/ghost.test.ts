import { beforeAll, describe, expect, it } from 'vitest';
import { bytesToText, decodeGhost, encodeGhost, readGhostHeader, textToBytes } from '../src/core/ghost-codec.ts';
import { FLAG_CUT, type GhostMeta, GHOST_HZ, MAX_GHOST_BYTES, newTrace, sampleTime, samplesFor } from '../src/core/ghost-format.ts';
import type { RecordedLap } from '../src/core/ghost-recorder.ts';
import { mulberry32 } from '../src/core/math.ts';
import { drive, trackOf } from './ghost-helpers.ts';

let laps: RecordedLap[], meta: GhostMeta, bytes: Uint8Array;
/** Where the car really was, 120 times a second. */
const truth: { lap: number; t: number; x: number; y: number; z: number; yaw: number }[] = [];

beforeAll(() => {
  const run = drive('dragon', 'sports', { watch: (sim) => { const p = sim.state.player; if (p.lapTime > 0) truth.push({ lap: p.lapTimes.length, t: p.lapTime, x: p.x, y: p.y, z: p.z, yaw: p.yaw }); } });
  laps = run.laps; meta = run.meta; bytes = encodeGhost(meta, laps[1]!.micros, laps[1]!.trace)!;
});

describe('recording a lap', () => {
  it('records every lap, each as long as the clock says', () => {
    expect(laps).toHaveLength(2);
    for (const l of laps) { expect(l.trace.count).toBe(samplesFor(l.micros)); expect(l.cuts).toBe(0); }
  });
  it('starts and ends exactly on the line', () => {
    const track = trackOf('dragon');
    for (const { trace: t } of laps) for (const i of [0, t.count - 1]) {
      const s = track.project(t.x[i]!, t.z[i]!, 0).s; expect(Math.min(s, track.length - s)).toBeLessThan(0.6);
    }
  });
  it('joins one lap to the next', () => {
    const a = laps[0]!.trace, b = laps[1]!.trace;
    expect(Math.hypot(a.x[a.count - 1]! - b.x[0]!, a.z[a.count - 1]! - b.z[0]!)).toBeLessThan(0.02);
  });
  it('puts the car where it was at that moment', () => {
    const t = laps[1]!.trace, seen = truth.filter((p) => p.lap === 1);
    for (let k = 3; k < t.count - 3; k += 7) {
      const at = k / GHOST_HZ, i = seen.findIndex((p) => p.t >= at), a = seen[i - 1]!, b = seen[i]!, f = (at - a.t) / (b.t - a.t);
      expect(Math.hypot(a.x + (b.x - a.x) * f - t.x[k]!, a.z + (b.z - a.z) * f - t.z[k]!)).toBeLessThan(0.01);
    }
  });
  it('marks the moment the car was put back on the road', () => {
    const run = drive('dragon', 'sports', { laps: 1, watch: (sim, i) => { if (i === 120 * 12) sim.requestReset(); } }), l = run.laps[0]!;
    expect(l.cuts).toBe(1); expect([...l.trace.flags].filter((f) => f & FLAG_CUT)).toHaveLength(1);
  });
});

describe('the ghost file', () => {
  it('is small: under 12 KB for two minutes', () => {
    const minutes = laps[1]!.micros / 120e6;
    expect(bytes.length / minutes).toBeLessThan(12 * 1024);
  });
  it('comes back within 3 cm and half a degree', () => {
    const g = decodeGhost(bytes)!, a = laps[1]!.trace, b = g.trace, turn = 0.5 * Math.PI / 180;
    expect(g.meta).toEqual(meta); expect(g.micros).toBe(laps[1]!.micros); expect(b.count).toBe(a.count);
    for (let i = 0; i < a.count; i++) {
      expect(Math.hypot(a.x[i]! - b.x[i]!, a.y[i]! - b.y[i]!, a.z[i]! - b.z[i]!)).toBeLessThan(0.03);
      for (const c of ['yaw', 'pitch', 'roll'] as const) expect(Math.abs(a[c][i]! - b[c][i]!)).toBeLessThan(turn);
      expect(Math.abs(a.speed[i]! - b.speed[i]!)).toBeLessThan(0.06); expect(b.flags[i]).toBe(a.flags[i]);
    }
  });
  it('reads the facts at the front without the rest', () => { expect(readGhostHeader(bytes)).toMatchObject({ meta, micros: laps[1]!.micros }); });
  it('survives as text', () => { expect(textToBytes(bytesToText(bytes))).toEqual(bytes); for (let n = 0; n < 7; n++) expect(textToBytes(bytesToText(bytes.slice(0, n)))).toEqual(bytes.slice(0, n)); });
  it('keeps wild but possible values', () => {
    const micros = 20e6, t = newTrace(samplesFor(micros)), rnd = mulberry32(5);
    for (const c of ['x', 'y', 'z'] as const) for (let i = 0; i < t.count; i++) t[c][i] = (rnd() - 0.5) * 30000;
    const back = decodeGhost(encodeGhost(meta, micros, t)!)!;
    for (let i = 0; i < t.count; i++) expect(Math.abs(back.trace.x[i]! - t.x[i]!)).toBeLessThan(0.01);
  });
  it('sampleTime ends on the lap time', () => { expect(sampleTime(0, 10, 6e5)).toBe(0); expect(sampleTime(9, 10, 6e5)).toBe(0.6); });
});

describe('hostile files', () => {
  it('refuses every single changed byte', () => {
    for (let i = 0; i < bytes.length; i++) { const b = bytes.slice(); b[i]! ^= 1 << (i % 8); expect(decodeGhost(b)).toBeNull(); }
  });
  it('refuses short, long and empty files', () => {
    for (const n of [0, 1, 17, 18, 22, 23, 200, bytes.length - 1]) expect(decodeGhost(bytes.slice(0, n))).toBeNull();
    const long = new Uint8Array(bytes.length + 1); long.set(bytes); expect(decodeGhost(long)).toBeNull();
    expect(decodeGhost(new Uint8Array(MAX_GHOST_BYTES + 1))).toBeNull();
  });
  it('never throws on noise, even with a good front', () => {
    const rnd = mulberry32(9);
    for (let n = 0; n < 400; n++) {
      const b = Uint8Array.from({ length: 18 + Math.floor(rnd() * 3000) }, () => Math.floor(rnd() * 256));
      if (n % 2) b.set(bytes.slice(0, 18)); expect(decodeGhost(b)).toBeNull();
    }
  });
  it('survives damage that comes with a matching checksum', () => {
    const rnd = mulberry32(11); let read = 0;
    for (let n = 0; n < 300; n++) {
      const b = bytes.slice(), end = b.length - 4; for (let k = 0; k < 3; k++) b[18 + Math.floor(rnd() * (end - 18))] = Math.floor(rnd() * 256);
      let c = 0xffffffff; for (let i = 0; i < end; i++) { c ^= b[i]!; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; }
      new DataView(b.buffer).setUint32(end, (c ^ 0xffffffff) >>> 0, true);
      const g = decodeGhost(b); if (g) { read++; expect([...g.trace.x, ...g.trace.yaw].every(Number.isFinite)).toBe(true); }
    }
    expect(read).toBeLessThan(300);
  });
  it('refuses a length that does not fit the time', () => { const b = bytes.slice(); new DataView(b.buffer).setUint16(16, 4500, true); expect(readGhostHeader(b)).toBeNull(); });
  it('refuses text that is not ours', () => { for (const s of ['a', 'ab=c', 'ab cd', 'ab\u00e9d', 'x'.repeat(60000)]) expect(textToBytes(s)).toBeNull(); });
  it('refuses laps it cannot hold', () => {
    const t = laps[1]!.trace; expect(encodeGhost(meta, 12345, t)).toBeNull(); expect(encodeGhost(meta, 400e6, t)).toBeNull();
  });
});
