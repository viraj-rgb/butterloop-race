import type { QualityTier } from '../core/types.ts';

const ORDER: readonly QualityTier[] = ['low', 'medium', 'high', 'ultra'];
/** Frames slower than this are pauses (hidden tab, debugger, shader compile), not a speed reading. */
const IGNORE_MS = 120;
const WINDOW_S = 1.6, SLOW_MS = 19.2, SEVERE_MS = 30, FAST_MS = 13.2;
/** Power-saving modes lock pages to 30 fps. */
const CAPPED_MS = 33.4, CAPPED_SLACK = 5, CAPPED_SHARE = 0.85;
const MIN_SCALE = 0.6, STEP_DOWN = 0.82, STEP_UP = 1.1, FIRST_RAISE_WAIT = 8, MAX_RAISE_WAIT = 60;

export type Advice = { scale: number; tier: QualityTier | null };

/**
 * Keeps the frame rate near 60 by trading resolution first and detail tier second.
 * Pure bookkeeping: feed it frame times, apply what it returns.
 */
export class Governor {
  scale = 1;
  /** Measured cost of one frame, 0 when unknown. Tells a capped display from a struggling GPU. */
  expectedMs = 0;
  private nearCap = 0;
  /** A race ran badly at the lowest resolution: lower the detail as soon as that is allowed. */
  private owed = false;
  private time = 0; private sum = 0; private n = 0; private sinceChange = 0; private raiseWait = FIRST_RAISE_WAIT; private lastWasRaise = false;

  reset(): void { this.scale = 1; this.time = this.sum = this.n = this.nearCap = this.sinceChange = 0; this.raiseWait = FIRST_RAISE_WAIT; this.lastWasRaise = this.owed = false; }

  /** `mayChangeTier` is false mid-race, where rebuilding scenery would cause a hitch. */
  sample(ms: number, tier: QualityTier, mayChangeTier: boolean): Advice | null {
    if (!(ms > 0) || ms > IGNORE_MS) return null;
    const i = ORDER.indexOf(tier), lower = i > 0 ? ORDER[i - 1]! : null;
    if (this.owed && mayChangeTier) { this.reset(); if (lower) return { scale: 1, tier: lower }; }
    this.time += ms / 1000; this.sum += ms; this.n++; if (Math.abs(ms - CAPPED_MS) < CAPPED_SLACK) this.nearCap++; this.sinceChange += ms / 1000;
    if (this.time < WINDOW_S) return null;
    const avg = this.sum / this.n, steady30 = this.nearCap / this.n >= CAPPED_SHARE; this.time = this.sum = this.n = this.nearCap = 0;
    if (steady30 && this.expectedMs > 0 && this.expectedMs < FAST_MS) return null; // nothing to gain by drawing less
    if (avg > SLOW_MS) {
      // A raise that did not hold: wait longer before trying again.
      if (this.lastWasRaise) { this.raiseWait = Math.min(MAX_RAISE_WAIT, this.raiseWait * 2); this.lastWasRaise = false; }
      this.sinceChange = 0;
      if (lower && mayChangeTier && (this.scale < 0.85 || avg > SEVERE_MS)) { this.scale = 1; return { scale: 1, tier: lower }; }
      if (this.scale <= MIN_SCALE) { this.owed = lower !== null && avg > SEVERE_MS; return null; }
      this.scale = Math.max(MIN_SCALE, this.scale * (avg > SEVERE_MS ? 0.7 : STEP_DOWN));
      return { scale: this.scale, tier: null };
    }
    if (avg < FAST_MS && this.scale < 1 && this.sinceChange > this.raiseWait) { this.sinceChange = 0; this.lastWasRaise = true; this.scale = Math.min(1, this.scale * STEP_UP); return { scale: this.scale, tier: null }; }
    // Displays locked at 60 hide any headroom, so try a step now and then.
    if (avg <= 17.2 && this.scale < 1 && this.sinceChange > this.raiseWait * 2) { this.sinceChange = 0; this.lastWasRaise = true; this.scale = Math.min(1, this.scale * STEP_UP); return { scale: this.scale, tier: null }; }
    return null;
  }
}

/** First guess before anything has been measured. */
export function guessTier(gpu: string, touch: boolean, cores: number): QualityTier {
  const g = gpu.toLowerCase();
  if (/swiftshader|llvmpipe|software|basic render/.test(g)) return 'low';
  if (touch) return /apple gpu|adreno \(tm\) (7[3-9]|8)|mali-g7[1-9]\d|immortalis/.test(g) ? 'medium' : 'low';
  if (/rtx|radeon rx [67-9]\d{3}|apple m[2-9]|apple m1 (pro|max|ultra)/.test(g)) return 'high';
  if (/gtx 1[06]|radeon rx|apple m1|arc/.test(g)) return 'high';
  if (/intel|uhd|iris|vega|radeon\(tm\) graphics|mali|adreno/.test(g)) return cores >= 8 ? 'medium' : 'low';
  return 'medium';
}

/** Adjusts the guess with a measured frame cost in milliseconds. */
export function tierFromBenchmark(guess: QualityTier, ms: number): QualityTier {
  const i = ORDER.indexOf(guess);
  if (ms > 45) return ORDER[Math.max(0, i - 2)]!;
  if (ms > 17) return ORDER[Math.max(0, i - 1)]!;
  return guess;
}
