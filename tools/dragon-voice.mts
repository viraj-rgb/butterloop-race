/**
 * The dragon's voice, wings and fire, rendered once by `tools/audio-build.mts --world` into files.
 *
 * No recordings. The voice is a simulation of how large animals roar: a pair of vocal folds (the two-mass model of
 * Steinecke and Herzel, 1995) with one side slacker than the other, which under pressure breaks into the period
 * doubling and chaos that make a roar rough, blowing into a throat (a Kelly-Lochbaum tube) whose mouth opens and
 * closes. Several throats of different sizes sound together, and the valley answers.
 */
import { clamp01, lerp, mulberry32, smoothstep } from '../src/core/math.ts';

export type Channels = Float32Array[];
type Curve = readonly (readonly [number, number])[];
const TAU = Math.PI * 2;

/** Smooth curve through [seconds, value] points. */
function at(c: Curve, t: number): number {
  for (let i = 1; i < c.length; i++) if (t < c[i]![0]) { const [t0, a] = c[i - 1]!, [t1, b] = c[i]!; return lerp(a, b, smoothstep(0, 1, clamp01((t - t0) / (t1 - t0)))); }
  return c[c.length - 1]![1];
}

/** A random value that wanders at about `hz`, one step per call, roughly -1 .. 1. */
function wander(sr: number, hz: number, seed: number): () => number {
  const rnd = mulberry32(seed); let a = rnd() * 2 - 1, b = rnd() * 2 - 1, f = 0;
  return () => { f += hz / sr; if (f >= 1) { f -= 1; a = b; b = rnd() * 2 - 1; } return lerp(a, b, f * f * (3 - 2 * f)); };
}

/** Standard second-order filters (RBJ cookbook). */
class Biquad {
  private b0 = 1; private b1 = 0; private b2 = 0; private a1 = 0; private a2 = 0; private z1 = 0; private z2 = 0;
  private readonly sr: number; private readonly kind: 'low' | 'high' | 'band' | 'peak';
  constructor(sr: number, kind: 'low' | 'high' | 'band' | 'peak', hz: number, q = 0.707, db = 0) { this.sr = sr; this.kind = kind; this.set(hz, q, db); }
  set(hz: number, q = 0.707, db = 0): this {
    const w = TAU * Math.min(hz, this.sr * 0.45) / this.sr, c = Math.cos(w), al = Math.sin(w) / (2 * q), A = 10 ** (db / 40);
    let b0 = 0, b1 = 0, b2 = 0, a0 = 1 + al, a1 = -2 * c, a2 = 1 - al;
    if (this.kind === 'low') { b1 = 1 - c; b0 = b2 = b1 / 2; } else if (this.kind === 'high') { b0 = b2 = (1 + c) / 2; b1 = -(1 + c); }
    else if (this.kind === 'band') { b0 = al; b2 = -al; } else { b0 = 1 + al * A; b1 = -2 * c; b2 = 1 - al * A; a0 = 1 + al / A; a1 = -2 * c; a2 = 1 - al / A; }
    this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b2 / a0; this.a1 = a1 / a0; this.a2 = a2 / a0; return this;
  }
  run(x: number): number { const y = this.b0 * x + this.z1; this.z1 = this.b1 * x - this.a1 * y + this.z2; this.z2 = this.b2 * x - this.a2 * y; return y; }
}
const filter = (x: Float32Array, ...fs: Biquad[]): Float32Array => x.map((v) => fs.reduce((s, f) => f.run(s), v));
const rms = (x: Float32Array): number => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);
const scaled = (x: Float32Array, g: number): Float32Array => x.map((v) => v * g);
function normal(chs: Channels, peak: number): Channels { let p = 1e-9; for (const c of chs) for (const v of c) p = Math.max(p, Math.abs(v)); return chs.map((c) => scaled(c, peak / p)); }

// ---------------------------------------------------------------- the throat

interface Throat {
  /** Pitch of the folds in Hz over time; the real one breaks away from it when the voice does. */ readonly pitch: Curve;
  /** Lung pressure, 1 = calm speech, 4 = a full roar. */ readonly push: Curve;
  /** Stiffness of the slack side against the other: 1 clean, about 0.5 rough. */ readonly slack: number;
  /** Throat length in centimetres. */ readonly length: number;
  /** 0 shut .. 1 wide open. */ readonly jaw: Curve;
  /** Air heard through the voice. */ readonly air: number;
  /** Depth of the slow flutter of the folds above, 0 .. 1, and its speed in Hz. */ readonly flutter: Curve; readonly rate: number;
}

/** Pitch of the folds as given, measured: a slack side slows both. */
const foldHz = (slack: number): number => 144 * slack ** 1.17;
/** Air flow past a pair of unequal vocal folds. Lengths in cm, mass in g, time in ms. */
function folds(sr: number, n: number, v: Throat, seed: number): Float32Array {
  const m1 = 0.125, m2 = 0.025, k1 = 0.08, k2 = 0.008, kc = 0.025, c1 = 0.24, c2 = 0.024, r = 0.02, l = 1.4, d1 = 0.25, rest = 0.05, SUB = 4;
  const natural = foldHz(v.slack), out = new Float32Array(n), sway = wander(sr, 5, seed), shake = wander(sr, 31, seed + 1), lean = wander(sr, 2.3, seed + 2);
  const x = [0.01, 0.012, 0.008, 0.011], u = [0, 0, 0, 0];
  for (let i = 0; i < n; i++) {
    const t = i / sr, ps = 0.008 * Math.max(0, at(v.push, t)) * (1 + 0.10 * shake()), hz = at(v.pitch, t) * (1 + 0.04 * sway() + 0.055 * shake()), q = v.slack * (1 + 0.07 * lean()), dt = (1000 / sr) * (hz / natural) / SUB; let flow = 0;
    for (let s = 0; s < SUB; s++) {
      const a1 = rest + l * (x[0]! + x[2]!), a2 = rest + l * (x[1]! + x[3]!), a = Math.min(a1, a2), p1 = a1 <= 0 ? 0 : a > 0 ? ps * (1 - (a / a1) ** 2) : ps, hit1 = a1 < 0 ? a1 / (2 * l) : 0, hit2 = a2 < 0 ? a2 / (2 * l) : 0;
      for (let side = 0; side < 2; side++) {
        const w = side ? q : 1, i1 = side * 2, i2 = i1 + 1, cc = kc * w * (x[i1]! - x[i2]!);
        u[i1]! += dt * (l * d1 * p1 - r * u[i1]! - k1 * w * x[i1]! - c1 * w * hit1 - cc) * w / m1; u[i2]! += dt * (-r * u[i2]! - k2 * w * x[i2]! - c2 * w * hit2 + cc) * w / m2;
      }
      for (let k = 0; k < 4; k++) x[k] = Math.max(-2, Math.min(2, x[k]! + dt * u[k]!));
      flow += a > 0 ? a * Math.sqrt(ps / 0.008) : 0;
    }
    out[i] = flow / SUB;
  }
  return out;
}

/** Area of the throat from the folds (0) to the lips (1). */
function area(p: number, jaw: number): number {
  const pharynx = 0.7 + 3.4 * smoothstep(0.02, 0.22, p), tongue = 1 - (0.62 - 0.30 * jaw) * Math.exp(-(((p - 0.5) / 0.13) ** 2)), mouth = lerp(1, lerp(0.55, 3.6, jaw), smoothstep(0.55, 0.95, p)), lips = lerp(1, lerp(0.22, 1.15, jaw), smoothstep(0.93, 1, p));
  return Math.max(0.12, pharynx * tongue * mouth * lips);
}

/** Sends the air through the throat. Loud waves steepen as they travel, which gives the edge of a real shout. */
function speak(sr: number, seconds: number, v: Throat, seed: number): Float32Array {
  const n = Math.round(sr * seconds), flow = folds(sr, n, v, seed), N = Math.max(8, Math.round(v.length / (35000 / sr))), R = new Float64Array(N), L = new Float64Array(N), jr = new Float64Array(N + 1), jl = new Float64Array(N + 1), k = new Float64Array(N + 1), out = new Float32Array(n);
  const rnd = mulberry32(seed + 9), hissBand = new Biquad(sr, 'band', 2100, 0.5), lipKeep = 1 - Math.exp(-TAU * 1500 / sr), beatWander = wander(sr, 7, seed + 5), spot = Math.round(N * 0.14), front = Math.round(N * 0.82); let wide = 0.1, soft = 0, soft2 = 0, prev = 0, lip = 0, phase = 0, strength = 1, last = 0, slow = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    if (i % 48 === 0) { const jaw = clamp01(at(v.jaw, t) + 0.05 * beatWander()); wide = 1 - Math.exp(-TAU * lerp(330, 2300, jaw * clamp01(at(v.push, t) / 4)) * Math.sqrt(38 / v.length) / sr); let a = area(0, jaw); for (let j = 1; j < N; j++) { const b = area(j / (N - 1), jaw); k[j] = (a - b) / (a + b); a = b; } }
    // The heavy folds above the voice flap open and shut and chop the sound: the growl in the roar.
    phase += v.rate * (1 + 0.22 * beatWander()) / sr; if (phase >= 1) { phase -= 1; strength = 0.7 + 0.45 * rnd(); }
    const depth = at(v.flutter, t), chop = 1 - depth * strength * (0.5 - 0.5 * Math.cos(TAU * Math.min(1, phase * 1.35))) * 0.92;
    const f = flow[i]! * chop, white = rnd() * 2 - 1, push = at(v.push, t); slow += (f - slow) * (TAU * 25 / sr);
    const turbulence = hissBand.run(white) * v.air * (0.012 * push + 0.16 * f), edge = (f - prev) * sr / (TAU * 170), src = edge + 0.9 * Math.tanh(edge * 3) * f + (f - slow) * 0.25 + turbulence * 0.5; prev = f;
    jr[0] = L[0]! * 0.72 + src; const end = R[N - 1]!; lip += (end - lip) * lipKeep; jl[N] = -0.86 * lip;
    for (let j = 1; j < N; j++) { const w = k[j]! * (R[j - 1]! + L[j]!); jr[j] = R[j - 1]! - w; jl[j] = L[j]! + w; }
    for (let j = 0; j < N; j++) { const y = jr[j]! * 0.9975; R[j] = y / (1 + 0.004 * Math.abs(y)); L[j] = jl[j + 1]! * 0.9975; }
    R[spot]! += turbulence * 0.35; R[front]! += turbulence * 0.25;
    // Sound leaves the mouth as the change of flow, softened below the size of the opening.
    const gone = end + jl[N]!; soft += (gone - last * 0.55 - soft) * wide; soft2 += (soft - soft2) * Math.min(1, wide * 2.2); out[i] = soft2; last = gone;
  }
  return out;
}

// ---------------------------------------------------------------- the valley

function fft(re: Float64Array, im: Float64Array, inverse: boolean): void {
  const n = re.length; for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j]!, re[i]!]; [im[i], im[j]] = [im[j]!, im[i]!]; } }
  for (let len = 2; len <= n; len <<= 1) { const w = (inverse ? TAU : -TAU) / len, h = len >> 1; for (let k = 0; k < h; k++) { const c = Math.cos(w * k), s = Math.sin(w * k); for (let i = k; i < n; i += len) { const j = i + h, a = re[j]! * c - im[j]! * s, b = re[j]! * s + im[j]! * c; re[j] = re[i]! - a; im[j] = im[i]! - b; re[i]! += a; im[i]! += b; } } }
  if (inverse) for (let i = 0; i < n; i++) { re[i]! /= n; im[i]! /= n; }
}
function convolve(x: Float32Array, h: Float32Array, n: number): Float32Array {
  let size = 1; while (size < x.length + h.length) size <<= 1; const a = new Float64Array(size), b = new Float64Array(size), c = new Float64Array(size), d = new Float64Array(size); a.set(x); c.set(h); fft(a, b, false); fft(c, d, false);
  for (let i = 0; i < size; i++) { const r = a[i]! * c[i]! - b[i]! * d[i]!; b[i] = a[i]! * d[i]! + b[i]! * c[i]!; a[i] = r; } fft(a, b, true); return Float32Array.from(a.subarray(0, n));
}
/** Slopes across a valley: scattered answers that grow duller the longer they travelled, over a soft tail. */
function valley(sr: number, seconds: number, seed: number): Float32Array {
  const n = Math.round(sr * seconds), h = new Float32Array(n), rnd = mulberry32(seed); let y = 0, z = 0;
  const hits: [number, number][] = []; for (let i = 0; i < 90; i++) hits.push([0.11 + 1.9 * rnd() ** 1.4, 0.5 + rnd()]); for (const [t, g] of [[0.58, 6], [0.93, 5], [1.52, 3.6]] as const) for (let i = 0; i < 14; i++) hits.push([t + 0.07 * rnd() * rnd() + 0.02 * rnd(), g * (0.4 + 0.6 * rnd()) / 3]);
  const spikes = new Float32Array(n); for (const [t, g] of hits) { const i = Math.floor(t * sr); if (i < n) spikes[i]! += g * (rnd() < 0.5 ? -1 : 1) * Math.exp(-t * 1.5) * 5; }
  for (let i = 0; i < n; i++) { const t = i / sr, cut = 4200 * Math.exp(-t * 1.15) + 260, a = 1 - Math.exp(-TAU * cut / sr), tail = (rnd() * 2 - 1) * smoothstep(0.03, 0.35, t) * Math.exp(-t * 1.75) * 0.42; y += (spikes[i]! + tail - y) * a; z += (y - z) * a; h[i] = z * (1 - smoothstep(seconds - 0.5, seconds, t)); }
  const e = Math.sqrt(h.reduce((s, v) => s + v * v, 0)); return scaled(h, 1 / e);
}

// ---------------------------------------------------------------- roars

interface Layer { readonly throat: Throat; readonly gain: number; readonly pan: number; readonly delay: number }
const shift = (c: Curve, times: number): Curve => c.map(([t, v]) => [t, v * times] as const);

/** Mixes the throats, presses them together the way a loud sound presses on the ear, and puts them in the valley. */
function perform(sr: number, layers: readonly Layer[], voice: number, total: number, seed: number, wet: number): Channels {
  const n = Math.round(sr * total), dry: Channels = [new Float32Array(n), new Float32Array(n)];
  layers.forEach((l, li) => {
    const clean = speak(sr, voice, l.throat, seed + li * 101), near = 1 / (rms(clean) * 1.6), raw = clean.map((v) => Math.tanh(v * near * 1.7)), g = l.gain / rms(raw), d = Math.round(l.delay * sr);
    for (let c = 0; c < 2; c++) { const side = Math.sqrt(0.5 * (1 + (c ? l.pan : -l.pan))) * Math.SQRT2, late = d + (c ? Math.round(sr * 0.00035 * Math.max(0, -l.pan)) : Math.round(sr * 0.00035 * Math.max(0, l.pan))), y = dry[c]!; for (let i = 0; i < raw.length && i + late < n; i++) y[i + late]! += raw[i]! * g * side; }
  });
  const loud = dry.map((x) => filter(x, new Biquad(sr, 'high', 38, 0.8), new Biquad(sr, 'peak', 95, 0.7, 5), new Biquad(sr, 'peak', 950, 0.7, 3.5), new Biquad(sr, 'peak', 2300, 0.8, 2.5)).map((v) => Math.tanh(v * 1.15)));
  const out = loud.map((x, c) => { const air = convolve(x, valley(sr, 3.4, seed + 700 + c), n), g = wet * rms(x) / Math.max(1e-9, rms(air)), end = Math.round(sr * 0.7); return x.map((v, i) => (v + air[i]! * g) * (n - i < end ? (n - i) / end : 1)); });
  const pressed = normal(out, 1).map((x) => x.map((v) => Math.tanh(v * 2.1)));
  return normal(pressed.map((x) => filter(x, new Biquad(sr, 'high', 32, 0.7), new Biquad(sr, 'low', 12500, 0.6))), 0.9);
}

/** Opens at once, holds, breaks and sinks into a growl. The jaw on screen is open for 2.4 seconds. */
function roar(sr: number, seed: number, pitch: Curve, push: Curve, jaw: Curve, flutter: Curve, bright: number, seconds: number): Channels {
  const throat = (times: number, slack: number, length: number, air: number, rate: number, deep = 1): Throat => ({ pitch: shift(pitch, times), push, slack, length, jaw, air, flutter: shift(flutter, deep), rate });
  return perform(sr, [
    { throat: throat(1, 0.53, 38, 0.55, 29), gain: 0.62, pan: 0, delay: 0 },
    { throat: throat(0.5, 0.58, 64, 0.35, 23), gain: 0.42, pan: -0.1, delay: 0.012 },
    { throat: throat(0.943, 0.50, 34, 0.7, 33), gain: 0.34, pan: 0.45, delay: 0.021 },
    { throat: throat(1.06, 0.56, 41, 0.6, 26), gain: 0.30, pan: -0.5, delay: 0.027 },
    { throat: throat(3.1, 0.60, 21, 0.9, 37, 0.8), gain: 0.2 * bright, pan: 0.12, delay: 0.016 },
  ], seconds, 6.6, seed, 0.62);
}

export const roarProud = (sr: number): Channels => roar(sr, 11,
  [[0, 74], [0.16, 96], [0.42, 158], [1.1, 146], [1.8, 118], [2.4, 82], [3.0, 60]], [[0, 0.4], [0.07, 2.2], [0.28, 4.4], [1.5, 4.0], [2.1, 2.6], [2.6, 1.7], [3.0, 0]],
  [[0, 0.12], [0.24, 0.8], [0.5, 1], [1.7, 0.85], [2.4, 0.3], [3.0, 0.1]], [[0, 0.85], [0.3, 0.35], [1.2, 0.45], [2.0, 0.8], [3.0, 1]], 1, 3.05);
/** A short warning, a breath, and then the real one. */
export const roarAngry = (sr: number): Channels => roar(sr, 47,
  [[0, 90], [0.12, 150], [0.45, 118], [0.62, 100], [0.86, 182], [1.5, 160], [2.1, 112], [2.8, 66]], [[0, 0.4], [0.05, 3.4], [0.36, 2.6], [0.56, 0.7], [0.8, 4.8], [1.7, 4.2], [2.3, 2.2], [2.9, 0]],
  [[0, 0.2], [0.12, 0.75], [0.5, 0.3], [0.85, 1], [1.8, 0.8], [2.5, 0.25], [2.9, 0.1]], [[0, 0.5], [0.5, 0.95], [0.85, 0.3], [1.7, 0.55], [2.8, 1]], 1.35, 2.95);
/** Longer and lower, falling all the way: heard from the peaks. */
export const roarDeep = (sr: number): Channels => roar(sr, 83,
  [[0, 58], [0.3, 92], [0.7, 122], [1.6, 100], [2.4, 70], [3.2, 48]], [[0, 0.5], [0.12, 2.6], [0.5, 4.3], [1.7, 3.8], [2.5, 2.4], [3.2, 0]],
  [[0, 0.1], [0.35, 0.7], [0.7, 0.95], [1.9, 0.7], [2.6, 0.25], [3.2, 0.08]], [[0, 0.95], [0.6, 0.55], [1.8, 0.7], [3.2, 1]], 0.6, 3.25);

/** A closed-mouth rattle, near and dry. */
export function growl(sr: number, seed: number, low: number): Channels {
  const pitch: Curve = [[0, low], [0.5, low * 1.3], [1.2, low * 1.12], [1.9, low * 0.8]], push: Curve = [[0, 0], [0.18, 1.7], [0.9, 2.3], [1.4, 1.6], [1.95, 0]], jaw: Curve = [[0, 0.05], [0.6, 0.32], [1.9, 0.08]];
  const t = (times: number, length: number, rate: number): Throat => ({ pitch: shift(pitch, times), push, slack: 0.54, length, jaw, air: 0.6, flutter: [[0, 1], [1.9, 1]], rate });
  return perform(sr, [{ throat: t(1, 44, 24), gain: 0.55, pan: 0, delay: 0 }, { throat: t(0.62, 62, 19), gain: 0.4, pan: 0.2, delay: 0.01 }, { throat: t(1.9, 30, 31), gain: 0.2, pan: -0.25, delay: 0.006 }], 1.95, 2.8, seed, 0.16);
}

// ---------------------------------------------------------------- breath, wings, fire

/** An equal-power seamless loop. */
function loop(sr: number, seconds: number, make: (n: number) => Float32Array): Float32Array {
  const n = Math.round(sr * seconds), f = Math.round(sr * 0.5), raw = make(n + f), x = raw.slice(0, n); for (let i = 0; i < f; i++) { const t = (i / f) * Math.PI / 2; x[i] = raw[i]! * Math.sin(t) + raw[n + i]! * Math.cos(t); } const mean = x.reduce((s, v) => s + v, 0) / n; return x.map((v) => v - mean);
}

/** Sleeping: air through a long throat with loose folds snoring in it. The player shapes it into breaths. */
export const breath = (sr: number): Channels => normal([loop(sr, 5, (n) => {
  const s = n / sr, steady: Curve = [[0, 1], [s, 1]], snore = speak(sr, s, { pitch: shift(steady, 41), push: shift(steady, 1.5), slack: 0.56, length: 70, jaw: shift(steady, 0.22), air: 1.6, flutter: shift(steady, 0.9), rate: 17 }, 5), rnd = mulberry32(6), chest = new Biquad(sr, 'band', 190, 0.8), nose = new Biquad(sr, 'band', 620, 0.9), sway = wander(sr, 3, 8), g = 1 / rms(snore);
  const floor = new Biquad(sr, 'high', 62, 0.8); return snore.map((v, i) => { const w = rnd() * 2 - 1; return floor.run(v) * g * 0.45 + (chest.run(w) * 4.4 + nose.run(w) * 1.5) * (0.8 + 0.3 * sway()); });
})], 0.9);

/** One stroke of a wing twenty metres long: the push on the air, the rush past the skin, and the skin snapping tight. */
export function wing(sr: number, seed: number): Channels {
  const n = Math.round(sr * 1.25), rnd = mulberry32(seed), out: Channels = [new Float32Array(n), new Float32Array(n)], slap = 0.40 + 0.04 * rnd(), rate = 21 + 6 * rnd();
  for (let c = 0; c < 2; c++) {
    const noise = mulberry32(seed + 5 + c), rush = new Biquad(sr, 'band', 200, 0.8), low = new Biquad(sr, 'low', 210, 0.7), hide = new Biquad(sr, 'band', 780, 1.1), edge = new Biquad(sr, 'band', 2600, 0.7), flap = wander(sr, 48, seed + c * 3), y = out[c]!; let ph = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr, w = noise() * 2 - 1, sweep = Math.exp(-(((t - slap + 0.06) / 0.17) ** 2)), after = t > slap ? Math.exp(-(t - slap) * 6.5) : 0; if (i % 32 === 0) rush.set(150 + 720 * sweep, 0.75);
      ph += (44 + 52 * after) / sr; const thump = Math.sin(TAU * ph) * after * smoothstep(slap, slap + 0.018, t), ripple = 0.55 + 0.45 * Math.sin(TAU * rate * (t - slap)) * after + 0.35 * flap();
      y[i] = rush.run(w) * 3.4 * sweep + low.run(w) * 4.2 * (0.6 * sweep + after) + thump * 0.7 + hide.run(w) * 1.5 * after * ripple + edge.run(w) * (0.16 * sweep + 0.8 * Math.exp(-(((t - slap - 0.01) / 0.02) ** 2)) + 0.14 * after * ripple);
      y[i] = Math.tanh(y[i]! * 1.1) * (1 - smoothstep(1.0, 1.25, t)) * smoothstep(0, 0.05, t);
    }
  }
  return normal(out.map((x) => filter(x, new Biquad(sr, 'low', 1700, 0.55))), 0.9);
}

/** Burning gas at speed: bands of noise that each gust on their own, soft explosions, and spitting drops. */
function flames(sr: number, n: number, seed: number): Float32Array {
  const rnd = mulberry32(seed), out = new Float32Array(n);
  for (const [hz, q, g, gust, deep] of [[58, 0.9, 5.2, 6, 0.45], [125, 0.8, 4.4, 9, 0.6], [270, 0.8, 3.0, 13, 0.75], [560, 0.8, 1.9, 17, 0.9], [1150, 0.7, 1.15, 23, 1.0], [2500, 0.6, 0.40, 29, 1.0], [5600, 0.5, 0.15, 34, 0.9]] as const) {
    const f = new Biquad(sr, 'band', hz, q), a = wander(sr, gust, seed + hz), b = wander(sr, gust * 2.7, seed + hz + 1), slow = wander(sr, 2.2, seed + hz + 2);
    for (let i = 0; i < n; i++) out[i]! += f.run(rnd() * 2 - 1) * g * Math.exp(deep * (0.8 * a() + 0.5 * b() + 0.35 * slow()));
  }
  for (let k = 0; k < (n / sr) * 16; k++) { const from = Math.floor(rnd() * n), tau = 0.012 + 0.03 * rnd(), a = 0.5 + 1.1 * rnd() * rnd(), f = new Biquad(sr, 'low', 240 + 500 * rnd(), 0.8), len = Math.min(n - from, Math.round(sr * tau * 6)); for (let i = 0; i < len; i++) { const t = i / sr; out[from + i]! += f.run(rnd() * 2 - 1) * a * 3 * Math.exp(-t / tau) * smoothstep(0, 0.004, t); } }
  for (let k = 0; k < (n / sr) * 60; k++) { const from = Math.floor(rnd() * n), tau = 0.0006 + 0.0022 * rnd(), a = 0.12 + 0.75 * rnd() ** 4, len = Math.min(n - from, Math.round(sr * tau * 6)); for (let i = 0; i < len; i++) out[from + i]! += (rnd() * 2 - 1) * a * Math.exp(-i / sr / tau); }
  return out;
}
/** The torrent, with the throat still roaring behind it. */
export function fire(sr: number): Channels {
  const throatOf = (n: number): Float32Array => { const s = n / sr, one: Curve = [[0, 1], [s, 1]], x = speak(sr, s, { pitch: shift(one, 88), push: shift(one, 3.6), slack: 0.52, length: 46, jaw: shift(one, 0.95), air: 1.2, flutter: shift(one, 0.6), rate: 27 }, 21); return scaled(x, 1 / rms(x)); };
  const voice = loop(sr, 4, throatOf);
  return normal([0, 1].map((c) => { const x = loop(sr, 4, (n) => flames(sr, n, 301 + c * 50)), g = 1 / rms(x); return x.map((v, i) => Math.tanh((v * g * 0.62 + voice[i]! * 0.17) * 1.1)); }), 0.9);
}
/** The gas catches: a sucked breath, a soft heavy explosion, and the first wave of flame. */
export function ignite(sr: number): Channels {
  const n = Math.round(sr * 1.9);
  return normal([0, 1].map((c) => {
    const f = flames(sr, n, 611 + c * 40), g = 1 / rms(f), rnd = mulberry32(77 + c), suck = new Biquad(sr, 'band', 900, 1.2), boom = new Biquad(sr, 'low', 230, 0.8); let ph = 0;
    return Float32Array.from(f, (v, i) => { const t = i / sr, b = t - 0.09, w = rnd() * 2 - 1; if (i % 32 === 0) suck.set(500 + 9000 * t, 1.2); if (b > 0) ph += (34 + 62 * Math.exp(-b * 13)) / sr; const hit = b > 0 ? smoothstep(0, 0.014, b) * Math.exp(-b * 5.2) : 0; return Math.tanh((suck.run(w) * 1.6 * smoothstep(0, 0.08, t) * (1 - smoothstep(0.08, 0.11, t)) + Math.sin(TAU * ph) * 1.3 * hit + boom.run(w) * 5 * hit + v * g * 0.62 * smoothstep(0, 0.10, b) * Math.exp(-Math.max(0, b - 0.18) * 2.6)) * 1.15) * (1 - smoothstep(1.5, 1.9, t)); });
  }), 0.9);
}
