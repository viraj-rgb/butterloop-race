import { describe, expect, it } from 'vitest';
import { CAR_IDS, CARS } from '../src/core/cars.ts';
import { elevationMarkup } from '../src/ui/art.ts';
import { BLANK_TIME, GROUP, LapTrace, MINUS, displaySpeed, estimateGap, formatClock, formatDelta, formatMultiplier, formatPoints, formatTime, gearLabel, lapsLabel, ordinal, rpmFraction, tachoTicks } from '../src/ui/format.ts';
import { cycle, pickNext } from '../src/ui/nav.ts';
import { parseCredits } from '../src/ui/system.ts';

describe('formatTime', () => {
  it('formats m:ss.mmm', () => {
    expect(formatTime(0)).toBe('0:00.000');
    expect(formatTime(5.4)).toBe('0:05.400');
    expect(formatTime(83.412)).toBe('1:23.412');
    expect(formatTime(600)).toBe('10:00.000');
    expect(formatTime(3725.5)).toBe('62:05.500');
  });

  it('rounds to the millisecond without producing 60 seconds', () => {
    expect(formatTime(59.9996)).toBe('1:00.000');
    expect(formatTime(1.0004)).toBe('0:01.000');
    expect(formatTime(0.0005)).toBe('0:00.001');
  });

  it('shows a blank for missing or invalid times', () => {
    expect(formatTime(null)).toBe(BLANK_TIME);
    expect(formatTime(undefined)).toBe(BLANK_TIME);
    expect(formatTime(-1)).toBe(BLANK_TIME);
    expect(formatTime(Number.NaN)).toBe(BLANK_TIME);
    expect(formatTime(Number.POSITIVE_INFINITY)).toBe(BLANK_TIME);
  });
});

describe('formatDelta', () => {
  it('signs with plus and a true minus', () => {
    expect(formatDelta(0.4123)).toBe('+0.412');
    expect(formatDelta(-1.2)).toBe(`${MINUS}1.200`);
    expect(formatDelta(0)).toBe('+0.000');
    expect(formatDelta(-0.0001)).toBe('+0.000');
    expect(formatDelta(62.345)).toBe('+1:02.345');
    expect(formatDelta(0.66, 1)).toBe('+0.7');
    expect(formatDelta(-0.04, 2)).toBe(`${MINUS}0.04`);
  });
});

describe('small formatters', () => {
  it('ordinals', () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 101, 111].map(ordinal)).toEqual(
      ['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '23rd', '101st', '111th']);
  });
  it('speed in both units, always positive', () => {
    expect(displaySpeed(50, 'kmh')).toBe(180);
    expect(displaySpeed(-10, 'kmh')).toBe(36);
    expect(displaySpeed(44.704, 'mph')).toBe(100);
    expect(displaySpeed(Number.NaN, 'mph')).toBe(0);
  });
  it('gears', () => {
    expect([-1, 0, 1, 6].map(gearLabel)).toEqual(['R', 'N', '1', '6']);
  });
  it('gap estimate never divides by a standstill', () => {
    expect(estimateGap(40, 40, 40)).toBeCloseTo(1);
    expect(Number.isFinite(estimateGap(10, 0, 0))).toBe(true);
  });
});

describe('LapTrace', () => {
  it('has no delta before a reference lap', () => {
    const t = new LapTrace(1000);
    t.record(100, 5);
    expect(t.delta(100, 5)).toBeNull();
  });

  it('compares with the fastest completed lap at the same distance', () => {
    const t = new LapTrace(1000, 10);
    for (let s = 0; s < 1000; s += 10) t.record(s, s / 50); // 20 s lap
    t.finishLap(20);
    expect(t.delta(500, 10.5)).toBeCloseTo(0.5);
    expect(t.delta(500, 9.7)).toBeCloseTo(-0.3);
    // A slower lap does not replace the reference.
    for (let s = 0; s < 1000; s += 10) t.record(s, s / 40);
    t.finishLap(25);
    expect(t.delta(500, 10)).toBeCloseTo(0);
    t.clear();
    expect(t.delta(500, 10)).toBeNull();
  });
});

describe('menu navigation', () => {
  const box = (left: number, top: number, width = 100, height = 40) => ({ left, top, width, height });

  it('moves through a vertical list', () => {
    const items = [box(0, 0), box(0, 50), box(0, 100)];
    expect(pickNext(items[1]!, [items[0]!, items[2]!], 'down')).toBe(1);
    expect(pickNext(items[1]!, [items[0]!, items[2]!], 'up')).toBe(0);
    expect(pickNext(items[2]!, [items[0]!, items[1]!], 'down')).toBe(-1);
  });

  it('prefers aligned neighbours in a grid', () => {
    // 2 x 2 grid; from top-left, right should pick top-right, not bottom-right.
    const tl = box(0, 0), tr = box(120, 0), bl = box(0, 60), br = box(120, 60);
    expect(pickNext(tl, [tr, bl, br], 'right')).toBe(0);
    expect(pickNext(tl, [tr, bl, br], 'down')).toBe(1);
    expect(pickNext(br, [tl, tr, bl], 'left')).toBe(2);
  });

  it('cycles choices both ways', () => {
    expect(cycle(0, -1, 3)).toBe(2);
    expect(cycle(2, 1, 3)).toBe(0);
    expect(cycle(0, 1, 0)).toBe(0);
  });
});

describe('parseCredits', () => {
  it('keeps valid entries and strips unsafe links', () => {
    const out = parseCredits([
      { title: 'Car model', author: 'A. Maker', licence: 'CC BY 4.0', url: 'https://example.org/car' },
      { title: 'Bad link', author: 'X', licence: 'MIT', url: 'javascript:alert(1)' },
      { author: 'No title' },
      null,
      'nope',
    ]);
    expect(out).toEqual([
      { title: 'Car model', author: 'A. Maker', licence: 'CC BY 4.0', url: 'https://example.org/car' },
      { title: 'Bad link', author: 'X', licence: 'MIT', url: '' },
    ]);
    expect(parseCredits({ title: 'x' })).toBeNull();
  });
});

describe('race display numbers', () => {
  it('groups points with a narrow space and never shows negatives', () => {
    expect(formatPoints(0)).toBe('0');
    expect(formatPoints(999)).toBe('999');
    expect(formatPoints(12480)).toBe(`12${GROUP}480`);
    expect(formatPoints(1234567.4)).toBe(`1${GROUP}234${GROUP}567`);
    expect(formatPoints(-5)).toBe('0');
    expect(formatPoints(Number.NaN)).toBe('0');
  });

  it('formats a running clock in tenths without rounding up', () => {
    expect(formatClock(0)).toBe('0:00.0');
    expect(formatClock(41.27)).toBe('0:41.2');
    expect(formatClock(59.99)).toBe('0:59.9');
    expect(formatClock(124.6)).toBe('2:04.6');
    expect(formatClock(null)).toBe('-:--.-');
  });

  it('formats multipliers and lap counts', () => {
    expect(formatMultiplier(2.44)).toBe('\u00d72.4');
    expect(formatMultiplier(0.2)).toBe('\u00d71.0');
    expect(lapsLabel(1)).toBe('1 lap');
    expect(lapsLabel(3)).toBe('3 laps');
  });

  it('numbers each tachometer up to its own red line', () => {
    expect(tachoTicks(8600)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(tachoTicks(6400)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    // A formula engine counts in twos, but still ends on the top mark.
    expect(tachoTicks(13500)).toEqual([0, 2, 4, 6, 8, 10, 12, 14]);
    expect(tachoTicks(16500)).toEqual([0, 2, 4, 6, 8, 10, 12, 14, 17]);
    expect(rpmFraction(4300, 8600)).toBeCloseTo(4300 / 9000);
    expect(rpmFraction(20000, 8600)).toBe(1);
    expect(rpmFraction(Number.NaN, 8600)).toBe(0);
  });
});

describe('car elevation fallback', () => {
  it('draws every car without invalid numbers', () => {
    for (const id of CAR_IDS) {
      const svg = elevationMarkup(CARS[id].shape);
      expect(svg.startsWith('<svg')).toBe(true);
      expect(svg).not.toMatch(/NaN|Infinity/);
    }
  });
});
