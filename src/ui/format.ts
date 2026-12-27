/** Pure text formatting for the interface. No DOM. */

export const MINUS = '\u2212';
export const BLANK_TIME = '-:--.---';
/** Narrow no-break space, used to group thousands. */
export const GROUP = '\u202f';

/** m:ss.mmm, rounded to the millisecond. Minutes are not capped. */
export function formatTime(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds < 0) return BLANK_TIME;
  const total = Math.round(seconds * 1000);
  const m = Math.floor(total / 60000);
  const s = Math.floor(total / 1000) % 60;
  const ms = total % 1000;
  return `${m}:${String(s).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}

/** m:ss.d, for a running clock that only needs to change ten times a second. Truncates, so it never runs ahead. */
export function formatClock(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds < 0) return '-:--.-';
  const tenths = Math.floor(seconds * 10 + 1e-6);
  const m = Math.floor(tenths / 600), s = Math.floor(tenths / 10) % 60;
  return `${m}:${String(s).padStart(2, '0')}.${tenths % 10}`;
}

/** Signed difference: +0.412, \u22121.203, +1:02.345. Zero reads +0.000. */
export function formatDelta(seconds: number, digits = 3): string {
  if (!Number.isFinite(seconds)) return '';
  const scale = 10 ** digits;
  const r = Math.round(Math.abs(seconds) * scale) / scale;
  const sign = seconds < 0 && r > 0 ? MINUS : '+';
  if (r >= 60) {
    const t = formatTime(r);
    return sign + (digits === 3 ? t : t.slice(0, t.length - (3 - digits)));
  }
  return sign + r.toFixed(digits);
}

export function ordinal(n: number): string {
  const i = Math.trunc(n);
  const t = i % 100;
  if (t >= 11 && t <= 13) return `${i}th`;
  switch (i % 10) {
    case 1: return `${i}st`;
    case 2: return `${i}nd`;
    case 3: return `${i}rd`;
    default: return `${i}th`;
  }
}

/** Whole points with grouped thousands: 12 480. Negative and invalid values read 0. */
export function formatPoints(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '0';
  const s = String(Math.round(n));
  let out = '';
  for (let i = 0; i < s.length; i++) {
    if (i > 0 && (s.length - i) % 3 === 0) out += GROUP;
    out += s[i];
  }
  return out;
}

/** Drift multiplier: \u00d71.0 to \u00d79.9. */
export const formatMultiplier = (m: number): string => `\u00d7${(Number.isFinite(m) ? Math.max(1, m) : 1).toFixed(1)}`;

export const lapsLabel = (n: number): string => (n === 1 ? '1 lap' : `${n} laps`);

export const MS_TO_KMH = 3.6;
export const MS_TO_MPH = 2.236936;

export function displaySpeed(metresPerSecond: number, units: 'kmh' | 'mph'): number {
  if (!Number.isFinite(metresPerSecond)) return 0;
  return Math.round(Math.abs(metresPerSecond) * (units === 'mph' ? MS_TO_MPH : MS_TO_KMH));
}

export const unitLabel = (units: 'kmh' | 'mph'): string => (units === 'mph' ? 'mph' : 'km/h');

export function gearLabel(gear: number, gears = 6): string {
  if (gear < 0) return 'R';
  if (gear === 0) return 'N';
  // With one gear there is nothing to count.
  return gears === 1 ? 'D' : String(Math.trunc(gear));
}

/** Tick labels for a tachometer: whole thousands from 0 up to the redline, rounded up. */
export function tachoTicks(redlineRpm: number): number[] {
  const top = Math.max(1, Math.ceil(redlineRpm / 1000));
  const step = top > 10 ? 2 : 1;
  const out: number[] = [];
  for (let k = 0; k <= top; k += step) out.push(k);
  // An odd top takes the place of the number right before it, which would touch it.
  if (out[out.length - 1] !== top) { if (step === 2) out.pop(); out.push(top); }
  return out;
}

/** Engine speed as 0..1 of the dial, which runs from zero to the top tick. */
export function rpmFraction(rpm: number, redlineRpm: number): number {
  const top = Math.max(1, Math.ceil(redlineRpm / 1000)) * 1000;
  return Number.isFinite(rpm) ? Math.min(1, Math.max(0, rpm / top)) : 0;
}

/**
 * Live delta to the best lap: how far behind (+) or ahead (\u2212) the player is
 * compared with the best lap at the same distance, using a simple time-at-distance
 * table recorded on the best lap.
 */
export class LapTrace {
  private readonly bins: number;
  private current: Float64Array;
  private best: Float64Array | null = null;
  private bestTime: number | null = null;

  constructor(readonly trackLength: number, readonly binSize = 10) {
    this.bins = Math.max(1, Math.ceil(trackLength / binSize));
    this.current = new Float64Array(this.bins).fill(NaN);
  }

  /** Record the time reached at lap distance s on the current lap. */
  record(s: number, lapTime: number): void {
    const i = this.bin(s);
    if (Number.isNaN(this.current[i]!)) this.current[i] = lapTime;
  }

  /** Close the lap. If it was the fastest so far its trace becomes the reference. */
  finishLap(time: number): void {
    if (this.bestTime === null || time < this.bestTime) {
      this.bestTime = time;
      this.best = this.current;
    }
    this.current = new Float64Array(this.bins).fill(NaN);
  }

  restart(): void {
    this.current.fill(NaN);
  }

  clear(): void {
    this.restart();
    this.best = null;
    this.bestTime = null;
  }

  /** Delta in seconds at distance s, or null when there is no reference yet. */
  delta(s: number, lapTime: number): number | null {
    if (!this.best) return null;
    const ref = this.best[this.bin(s)]!;
    return Number.isNaN(ref) ? null : lapTime - ref;
  }

  private bin(s: number): number {
    const l = this.trackLength;
    const m = ((s % l) + l) % l;
    return Math.min(this.bins - 1, Math.floor(m / this.binSize));
  }
}

/** Gap in seconds between two cars, estimated from progress difference and speed. */
export function estimateGap(progressDiff: number, speedA: number, speedB: number): number {
  const v = Math.max(8, (Math.abs(speedA) + Math.abs(speedB)) / 2);
  return progressDiff / v;
}
