import { describe, expect, test } from 'vitest';
import { SHIFT_KINDS, boostIgnite, boostTail, gearShift } from '../src/audio/synth-drive.ts';
import { stoneTunnelImpulse } from '../src/audio/synth-tunnel.ts';
import { DEFERRED_SYNTH, LAYER_SYNTH } from '../src/audio/synth-keys.ts';

const SR = 48000;

function stats(chs: Float32Array[]): { peak: number; bad: number; tailDb: number } {
  let peak = 0, bad = 0, tail = 0;
  for (const ch of chs) {
    for (const v of ch) { if (!Number.isFinite(v)) bad++; peak = Math.max(peak, Math.abs(v)); }
    tail = Math.max(tail, Math.abs(ch[ch.length - 1]!));
  }
  return { peak, bad, tailDb: 20 * Math.log10(tail / peak + 1e-12) };
}

describe('gear change and boost sounds', () => {
  test('every gearbox has a finite, bounded up and down shift that ends in silence', () => {
    for (const kind of SHIFT_KINDS) for (const up of [true, false]) {
      const s = stats(gearShift(SR, kind, up, 3));
      expect(s.bad).toBe(0);
      expect(s.peak).toBeGreaterThan(0.5);
      expect(s.peak).toBeLessThanOrEqual(0.9);
      expect(s.tailDb).toBeLessThan(-40);
    }
  });

  test('gearboxes differ in length: seamless formula shortest, the old V8 and the monster longest', () => {
    const len = (k: (typeof SHIFT_KINDS)[number]): number => gearShift(SR, k, true, 1)[0]!.length;
    expect(len('formula')).toBeLessThan(len('sport'));
    expect(len('sport')).toBeLessThan(len('vintage'));
    expect(len('drift')).toBeLessThan(len('monster'));
  });

  test('boost ignition and release are stereo and decorrelated', () => {
    for (const chs of [boostIgnite(SR, 1), boostTail(SR, 2)]) {
      expect(chs.length).toBe(2);
      const s = stats(chs);
      expect(s.bad).toBe(0);
      expect(s.peak).toBeLessThanOrEqual(0.9);
      let lr = 0, ll = 0, rr = 0;
      const [l, r] = chs as [Float32Array, Float32Array];
      for (let i = 0; i < l.length; i++) { lr += l[i]! * r[i]!; ll += l[i]! * l[i]!; rr += r[i]! * r[i]!; }
      expect(Math.abs(lr / Math.sqrt(ll * rr))).toBeLessThan(0.9);
    }
  });

  test('all new sounds are registered and made after unlock', () => {
    for (const kind of SHIFT_KINDS) for (const d of ['up', 'dn']) {
      expect(LAYER_SYNTH[`shift_${kind}_${d}`]).toBeTypeOf('function');
      expect(DEFERRED_SYNTH).toContain(`shift_${kind}_${d}`);
    }
    expect(DEFERRED_SYNTH).toContain('boostIgnite');
    expect(DEFERRED_SYNTH).toContain('boostTail');
  });
});

describe('stone tunnel impulse', () => {
  test('stereo, early slap left before right, lows outlast highs', () => {
    const [l, r] = stoneTunnelImpulse(SR, 5) as [Float32Array, Float32Array];
    expect(stats([l, r]).bad).toBe(0);
    const firstAbove = (ch: Float32Array): number => { for (let i = 10; i < ch.length; i++) if (Math.abs(ch[i]!) > 0.08) return i; return ch.length; };
    expect(firstAbove(l)).toBeLessThan(firstAbove(r));
    // Energy late in the tail: a slow low band against a fast high band.
    const lateLow = (ch: Float32Array): [number, number] => {
      let lo = 0, hi = 0, a = 0;
      const from = Math.round(1.0 * SR), to = Math.round(1.4 * SR);
      for (let i = from; i < to; i++) { a += (ch[i]! - a) * 0.02; lo += a * a; const h = ch[i]! - a; hi += h * h; }
      return [lo, hi];
    };
    const [lo, hi] = lateLow(l);
    expect(lo).toBeGreaterThan(hi);
  });
});
