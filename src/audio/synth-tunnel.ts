/**
 * Stereo impulse response of a stone road tunnel, about 9 m wide and 6 m high,
 * heard from a car driving left of centre.
 *
 *  - Early slaps: the near left wall answers first and loudest on the left, the
 *    far wall later on the right, the vault in between, then a flutter between
 *    the walls. Each slap is a short dull burst, not a single sample, so it
 *    sounds like rock and not like a metal spring.
 *  - Tail: three bands with their own decay (stone keeps the lows longest), each
 *    side with its own noise so the tail is wide, density building over time.
 *  - Boom: the first cross-section modes ring a little, which is what makes an
 *    engine swell up when it enters a tunnel.
 */
import { mulberry32 } from '../core/math.ts';
import type { Channels } from './synth-sfx.ts';

const TAU = Math.PI * 2;
const C = 343;
const LENGTH = 2.6;
/** RT60 per band: below 300 Hz, the middle, above 4 kHz. */
const RT_LOW = 2.3, RT_MID = 1.7, RT_HIGH = 0.75;
const NEAR_WALL = 3, FAR_WALL = 6, VAULT = 4.5;
const BOOM_HZ = [29, 38, 57, 76, 95] as const;

/** One wall reflection: a ~2 ms burst, darker the more times it has bounced. */
function slap(out: Float32Array, sr: number, at: number, amp: number, bounces: number, rnd: () => number): void {
  const start = Math.round(at * sr), len = Math.round(0.0025 * sr);
  const k = 1 - Math.exp(-TAU * (7000 / (1 + 0.6 * bounces)) / sr);
  let lp = 0;
  for (let i = 0; i < len && start + i < out.length; i++) {
    lp += ((rnd() * 2 - 1) - lp) * k;
    const w = Math.sin(Math.PI * i / len);
    out[start + i]! += lp * w * amp;
  }
}

function earlyReflections(chs: Channels, sr: number, rnd: () => number): void {
  const [l, r] = chs as [Float32Array, Float32Array];
  const near = 2 * NEAR_WALL / C, far = 2 * FAR_WALL / C, vault = 2 * VAULT / C, width = 2 * (NEAR_WALL + FAR_WALL) / C;
  slap(l, sr, near, 1, 1, rnd); slap(r, sr, near + 0.0009, 0.35, 1, rnd);
  slap(r, sr, far, 0.8, 1, rnd); slap(l, sr, far + 0.0011, 0.3, 1, rnd);
  slap(l, sr, vault, 0.6, 1, rnd); slap(r, sr, vault + 0.0004, 0.6, 1, rnd);
  // Flutter between the walls, alternating sides, softer and duller each pass.
  for (let e = 1; e <= 14; e++) {
    const g = 0.75 * Math.pow(0.78, e);
    slap(l, sr, near + e * width, g, e + 1, rnd);
    slap(r, sr, far + e * width, g * 0.9, e + 1, rnd);
  }
}

/** One band of the diffuse tail: noise, band-limited, with its own decay and onset. */
function addTail(out: Float32Array, sr: number, rnd: () => number, loHz: number, hiHz: number, rt: number, amp: number): void {
  const kLo = 1 - Math.exp(-TAU * loHz / sr), kHi = 1 - Math.exp(-TAU * hiHz / sr);
  let a = 0, b = 0, c = 0;
  const onset = 0.012;
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    // Two low-pass poles at the top, one high-pass at the bottom.
    a += ((rnd() * 2 - 1) - a) * kHi; b += (a - b) * kHi; c += (b - c) * kLo;
    const decay = Math.pow(10, -3 * t / rt);
    // The tail grows in over the first 80 ms as reflections multiply.
    const grow = Math.min(1, t / onset) * (0.35 + 0.65 * Math.min(1, t / 0.08));
    out[i]! += (b - c) * decay * grow * amp;
  }
}

function addBoom(chs: Channels, sr: number, rnd: () => number): void {
  for (const hz of BOOM_HZ) {
    const ph = rnd() * TAU, tau = 0.28 + rnd() * 0.15, amp = 0.05 * (40 / hz);
    for (let c = 0; c < chs.length; c++) {
      const out = chs[c]!, off = c * 0.6;
      for (let i = 0; i < out.length; i++) {
        const t = i / sr;
        const env = Math.exp(-t / tau) * Math.min(1, t / 0.02);
        if (env < 1e-4 && t > 0.05) break;
        out[i]! += Math.sin(TAU * hz * t + ph + off) * env * amp;
      }
    }
  }
}

export function stoneTunnelImpulse(sr: number, seed: number): Channels {
  const rnd = mulberry32(seed);
  const n = Math.round(LENGTH * sr);
  const chs: Channels = [new Float32Array(n), new Float32Array(n)];
  // A little direct energy at zero keeps the convolver's normalisation stable.
  chs[0]![0] = 0.3; chs[1]![0] = 0.3;
  earlyReflections(chs, sr, rnd);
  for (const out of chs) {
    addTail(out, sr, rnd, 30, 300, RT_LOW, 0.9);
    addTail(out, sr, rnd, 300, 4000, RT_MID, 0.55);
    addTail(out, sr, rnd, 4000, 11000, RT_HIGH, 0.25);
  }
  addBoom(chs, sr, rnd);
  // Fade the last 150 ms so the response ends in silence.
  const fade = Math.round(0.15 * sr);
  let pk = 1e-9;
  for (const out of chs) {
    for (let i = 0; i < fade; i++) out[n - 1 - i]! *= i / fade;
    for (const v of out) pk = Math.max(pk, Math.abs(v));
  }
  for (const out of chs) for (let i = 0; i < n; i++) out[i]! *= 0.5 / pk;
  return chs;
}
