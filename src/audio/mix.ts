/**
 * Pure mixing logic: no Web Audio here, so all of it runs and is tested in Node.
 */
import type { CarState, Settings } from '../core/types.ts';
import { CARS } from '../core/cars.ts';
import type { CarId } from '../core/cars.ts';
import { clamp, clamp01, smoothstep } from '../core/math.ts';
import { VOICES } from './voices.ts';

/** A finite number or the fallback. Everything that reaches an AudioParam goes through this. */
export function finite(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

export function finiteClamp(v: unknown, lo: number, hi: number, fallback: number): number {
  return clamp(finite(v, fallback), lo, hi);
}

/** Slider value 0..1 to linear gain: a squared curve, so half way is about -12 dB. */
export function sliderGain(v: unknown): number {
  const x = finiteClamp(v, 0, 1, 1);
  return x * x;
}

export function dbToGain(db: number): number {
  return Math.pow(10, db / 20);
}

export interface BusGains { master: number; music: number; effects: number; ui: number }

/** Default bus levels at full sliders. Engine is the loudest element; music sits below it. */
export const BUS_BASE = { master: 0.9, music: 0.62, effects: 1, ui: 0.6 } as const;

export function busGains(s: Partial<Settings> | null | undefined): BusGains {
  const muted = s?.muted === true;
  return {
    master: muted ? 0 : BUS_BASE.master * sliderGain(s?.masterVolume ?? 0.8),
    music: BUS_BASE.music * sliderGain(s?.musicVolume ?? 0.7),
    effects: BUS_BASE.effects * sliderGain(s?.effectsVolume ?? 0.9),
    ui: BUS_BASE.ui * sliderGain(s?.effectsVolume ?? 0.9),
  };
}

/** Equal-power crossfade: [outgoing, incoming] for t in 0..1. */
export function equalPower(t: number): [number, number] {
  const x = finiteClamp(t, 0, 1, 0);
  return [Math.cos(x * Math.PI / 2), Math.sin(x * Math.PI / 2)];
}

/**
 * Weights for loops recorded at `bandRpms` (ascending) to play `rpm`: only
 * the two neighbouring bands are non-zero, equal-power, sum of squares 1.
 */
export function bandWeights(rpm: number, bandRpms: readonly number[]): number[] {
  const w = bandRpms.map(() => 0);
  if (bandRpms.length === 0) return w;
  const r = finite(rpm, bandRpms[0]!);
  if (r <= bandRpms[0]!) { w[0] = 1; return w; }
  const last = bandRpms.length - 1;
  if (r >= bandRpms[last]!) { w[last] = 1; return w; }
  for (let i = 0; i < last; i++) {
    const a = bandRpms[i]!, b = bandRpms[i + 1]!;
    if (r >= a && r <= b) {
      const [wa, wb] = equalPower((r - a) / (b - a));
      w[i] = wa; w[i + 1] = wb;
      break;
    }
  }
  return w;
}

/** Playback rate for a loop recorded at bandRpm, limited to a sane range. */
export function bandRate(rpm: number, bandRpm: number): number {
  return finiteClamp(finite(rpm, bandRpm) / bandRpm, 0.25, 4, 1);
}

export interface Listener { x: number; y: number; z: number; rightX: number; rightZ: number; vx: number; vy: number; vz: number }

export interface Spatial { distance: number; gain: number; pan: number; doppler: number; air: number }

export const SPATIAL = {
  refDistance: 7,
  maxDistance: 160,
  rolloff: 1,
  /** Fraction of physical doppler. */
  dopplerAmount: 0.45,
  speedOfSound: 343,
} as const;

/**
 * Distance gain (inverse distance from refDistance, faded to zero at
 * maxDistance), stereo pan from the listener's right vector, a light doppler
 * factor and an air-absorption low-pass cutoff.
 */
export function spatialise(l: Listener, x: number, y: number, z: number, vx: number, vy: number, vz: number): Spatial {
  const dx = finite(x, 0) - finite(l.x, 0);
  const dy = finite(y, 0) - finite(l.y, 0);
  const dz = finite(z, 0) - finite(l.z, 0);
  const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
  const d = Math.max(distance, 1e-3);
  const inv = SPATIAL.refDistance / (SPATIAL.refDistance + SPATIAL.rolloff * Math.max(0, d - SPATIAL.refDistance));
  const fade = 1 - smoothstep(SPATIAL.maxDistance * 0.6, SPATIAL.maxDistance, d);
  const gain = clamp01(inv * fade);
  let rx = finite(l.rightX, 1), rz = finite(l.rightZ, 0);
  const rl = Math.hypot(rx, rz);
  if (rl > 1e-6) { rx /= rl; rz /= rl; } else { rx = 1; rz = 0; }
  const hd = Math.hypot(dx, dz);
  const side = hd > 1e-3 ? (dx * rx + dz * rz) / hd : 0;
  // Pan narrows when the source is very close, so it does not flip hard left/right.
  const pan = clamp(side * 0.85 * smoothstep(0.5, 6, hd), -1, 1);
  // Radial speed, positive when the source moves away from the listener.
  const ux = dx / d, uy = dy / d, uz = dz / d;
  const vRel = (finite(vx, 0) - finite(l.vx, 0)) * ux + (finite(vy, 0) - finite(l.vy, 0)) * uy + (finite(vz, 0) - finite(l.vz, 0)) * uz;
  const c = SPATIAL.speedOfSound;
  const physical = c / (c + clamp(vRel, -150, 150));
  const doppler = clamp(1 + (physical - 1) * SPATIAL.dopplerAmount, 0.82, 1.2);
  const air = clamp(16000 / (1 + d / 25), 1200, 16000);
  return { distance, gain, pan, doppler, air };
}

/** Up to `max` nearest audible rivals, nearest first. */
export function nearestRivals(cars: readonly CarState[], playerId: number, l: Listener, max: number, maxDistance: number = SPATIAL.maxDistance): number[] {
  const list: Array<{ id: number; d: number }> = [];
  for (const c of cars) {
    if (!c || c.id === playerId) continue;
    const dx = finite(c.x, 1e9) - finite(l.x, 0), dz = finite(c.z, 1e9) - finite(l.z, 0), dy = finite(c.y, 0) - finite(l.y, 0);
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (Number.isFinite(d) && d <= maxDistance) list.push({ id: c.id, d });
  }
  list.sort((a, b) => a.d - b.d);
  return list.slice(0, Math.max(0, max)).map((e) => e.id);
}

/**
 * Stable slot assignment: cars already in a slot keep it, new cars take free
 * slots. Returns the new slot array (null = free); the input is not changed.
 */
export function assignSlots(prev: readonly (number | null)[], wanted: readonly number[]): (number | null)[] {
  const next: (number | null)[] = prev.map((id) => (id !== null && wanted.includes(id) ? id : null));
  for (const id of wanted) {
    if (next.includes(id)) continue;
    const free = next.indexOf(null);
    if (free >= 0) next[free] = id;
  }
  return next;
}

export interface EngineDrive { rpm: number; throttle: number; load: number; crackle: number; limiter: number; speed: number }

/** Seconds of the starter-and-catch sequence when a car is first heard. */
export const START_TIME = 1.6;

/**
 * Turns a car's state into synth controls for its own idle, redline and
 * shift behaviour. Keeps a little state: the overrun crackle (charged on
 * lift-off from high rpm, decays over ~1.5 s) and the start-up sequence.
 */
export class EngineController {
  crackle = 0;
  load = 0;
  private lastThrottle = 0;
  private idle = 950;
  private red = 8600;
  private shiftCut = 0.08;
  private startT = START_TIME;
  /** Motors have nothing to crank. */
  private motor = false;

  constructor(car: CarId = 'sports') { this.setCar(car); }

  setCar(car: CarId): void {
    const def = CARS[car] ?? CARS.sports;
    this.idle = def.idleRpm; this.red = def.redlineRpm;
    this.shiftCut = VOICES[def.voice]?.shiftCut ?? 0.08; this.motor = (VOICES[def.voice]?.motor ?? 0) > 0;
  }

  get idleRpm(): number { return this.idle; }
  get redlineRpm(): number { return this.red; }
  get starting(): boolean { return this.startT < START_TIME; }

  /** Begin the starter, catch and settle sequence. */
  start(): void { this.startT = this.motor ? START_TIME : 0; }

  update(car: Pick<CarState, 'rpm' | 'throttle' | 'shifting' | 'boosting' | 'airborne' | 'gear' | 'speed'>, dt: number): EngineDrive {
    const step = finiteClamp(dt, 0, 0.25, 0);
    let rpm = finiteClamp(car.rpm, 150, this.red + 600, this.idle);
    let thr = finiteClamp(car.throttle, 0, 1, 0);
    if (car.shifting) thr *= this.shiftCut;
    const rpmN = clamp01((rpm - this.idle) / (this.red - this.idle));
    // Load: throttle, a little extra on boost, almost none in the air with wheels spinning free.
    let target = thr * (car.boosting ? 1 : 0.94) + (car.boosting ? 0.06 : 0);
    if (car.airborne) target *= 0.85;
    if (car.gear === 0) target *= 0.8;
    this.load += (clamp01(target) - this.load) * (1 - Math.exp(-step * 25));
    const lift = this.lastThrottle - thr;
    if (lift > 0.25 && rpmN > 0.45 && !car.shifting) this.crackle = Math.max(this.crackle, clamp01(0.5 + rpmN * 0.6));
    this.crackle *= Math.exp(-step / 0.55);
    if (thr > 0.4 || rpmN < 0.3) this.crackle *= Math.exp(-step * 8);
    this.lastThrottle = thr;
    const limiter = rpm >= this.red - 120 && thr > 0.6 && !car.shifting ? 1 : 0;
    let load = clamp01(this.load);
    if (this.startT < START_TIME) {
      // Starter, catch, a flare above idle, then settle onto the real rpm. Throttle ends it early.
      this.startT += step;
      const t = this.startT;
      if (thr > 0.3) this.startT = START_TIME;
      else if (t < 0.55) { rpm = this.idle * (0.22 + 0.04 * Math.sin(t * 40)); load = 0.12; thr = 0.12; }
      else if (t < 0.85) { const k = Math.sin(Math.PI * 0.5 * (t - 0.55) / 0.3); rpm = this.idle * (0.3 + 1.6 * k); load = 0.55; thr = 0.5; }
      else { const k = smoothstep(0.85, START_TIME, t); rpm = this.idle * 1.9 * (1 - k) + rpm * k; load = 0.2 * (1 - k) + load * k; }
    }
    return { rpm, throttle: thr, load, crackle: clamp01(this.crackle), limiter, speed: Math.abs(finite(car.speed, 0)) };
  }
}

/**
 * Wind: rises with the square of speed, cutoff opens with speed. In the hole behind another car the roar drops
 * and dulls (`tow`), and torn air beats against the body (`dirty`; `beat` runs from -1 to 1).
 */
export function windMix(speed: number, tow = 0, dirty = 0, beat = 0): { gain: number; cutoff: number } {
  const v = Math.abs(finite(speed, 0));
  const n = clamp01(v / 85);
  // The fastest cars keep hearing more of it, up to about 410 km/h.
  const over = clamp01((v - 85) / 30);
  const calm = finiteClamp(tow, 0, 1, 0), torn = finiteClamp(dirty, 0, 1, 0) * finiteClamp(beat, -1, 1, 0);
  return { gain: (0.03 + 0.5 * n * n + 0.17 * over) * (1 - 0.5 * calm) * (1 + 0.55 * torn), cutoff: (350 + 4200 * n + 1500 * over) * (1 - 0.45 * calm) * (1 + 0.3 * torn) };
}

/** Music ducking under the engine at high load and rpm (rpmN 0..1): subtle, at most about -4.5 dB. */
export function musicDuck(load: number, rpmN: number, racing: boolean): number {
  if (!racing) return 1;
  const l = finiteClamp(load, 0, 1, 0);
  const r = clamp01((finite(rpmN, 0) - 0.3) / 0.7);
  return 1 - 0.4 * l * r;
}

/**
 * Impact force to 0..1. The sim reports the closing speed into the contact
 * in m/s (src/sim/collisions.ts): about 2 is a tap, 25 a big hit. A
 * square-root curve keeps taps audible without making big hits deafening.
 */
export function impactIntensity(force: number): number {
  const f = Math.max(0, finite(force, 0));
  return clamp01(Math.sqrt(f / 25));
}

/** Landing: the sim reports the vertical speed at touchdown in m/s (from 0.8 up). */
export function landIntensity(force: number): number {
  const f = Math.max(0, finite(force, 0));
  return clamp01(Math.sqrt(f / 10));
}

/** Pick a variant index different from the last one where possible. */
export function pickVariant(n: number, last: number, rnd: number): number {
  if (n <= 1) return 0;
  const r = Math.floor(clamp(finite(rnd, 0), 0, 0.999999) * (n - 1));
  return r >= last && last >= 0 ? r + 1 : r;
}

/** Track length per DESIGN.md, used only to fade the grandstand crowd near the line. */
export const LAP_LENGTH = 3340;

/** Crowd near the start-finish straight: full from 120 m before the line to 380 m after it. */
export function crowdAmount(s: number, lapLength: number = LAP_LENGTH): number {
  const L = finite(lapLength, LAP_LENGTH);
  let x = finite(s, 1e9) % L;
  if (x < 0) x += L;
  const after = x, before = L - x;
  const a = 1 - smoothstep(380, 650, after);
  const b = 1 - smoothstep(120, 320, before);
  return clamp01(Math.max(a, b));
}

/** One-shot voice cap: index of the voice to steal, or -1 when there is room. */
export function voiceToSteal(startTimes: readonly number[], cap: number): number {
  if (startTimes.length < cap) return -1;
  let oldest = 0;
  for (let i = 1; i < startTimes.length; i++) if (startTimes[i]! < startTimes[oldest]!) oldest = i;
  return oldest;
}
