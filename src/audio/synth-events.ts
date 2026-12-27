/**
 * Event sounds made at load time: smashes (metal crunch, glass, tyre burst),
 * stones on the floor pan, suspension creak, a heavy landing boom, the
 * starter motor, and the drift chimes and ticks. Pure functions of
 * (sample rate, seed), tested in Node.
 */
import { mulberry32 } from '../core/math.ts';
import type { Channels } from './synth-sfx.ts';

const TAU = Math.PI * 2;

function buf(sr: number, seconds: number): Float32Array { return new Float32Array(Math.max(1, Math.round(sr * seconds))); }

function finish(x: Float32Array, sr: number, peak: number, fadeOut = 0.02): Channels {
  let m = 0;
  for (let i = 0; i < x.length; i++) m += x[i]!;
  m /= x.length;
  let p = 0;
  for (let i = 0; i < x.length; i++) { x[i]! -= m; p = Math.max(p, Math.abs(x[i]!)); }
  const fo = Math.min(x.length, Math.round(sr * fadeOut)), fi = Math.min(x.length, Math.round(sr * 0.0005));
  for (let i = 0; i < fo; i++) x[x.length - 1 - i]! *= i / fo;
  for (let i = 0; i < fi; i++) x[i]! *= i / fi;
  if (p > 0) { const g = peak / p; for (let i = 0; i < x.length; i++) x[i]! *= g; }
  return [x];
}

/** Add a decaying resonant mode (a struck panel) starting at sample `at`. */
function mode(out: Float32Array, sr: number, at: number, f: number, tau: number, a: number, excite: Float32Array | null = null): void {
  const len = Math.min(out.length - at, Math.round(tau * 7 * sr));
  if (excite) {
    // A two-pole resonator driven by the excitation, so the mode rings like metal.
    const r = Math.exp(-1 / (tau * sr)), c = 2 * r * Math.cos(TAU * f / sr);
    let y1 = 0, y2 = 0;
    for (let i = 0; i < len; i++) { const y = (excite[i] ?? 0) * a + c * y1 - r * r * y2; y2 = y1; y1 = y; out[at + i]! += y; }
    return;
  }
  for (let i = 0; i < len; i++) { const t = i / sr; out[at + i]! += Math.sin(TAU * f * t) * Math.exp(-t / tau) * a; }
}

function noiseBurst(rnd: () => number, sr: number, tau: number, smooth: number): Float32Array {
  const x = buf(sr, tau * 6);
  let s = 0;
  for (let i = 0; i < x.length; i++) { s += ((rnd() * 2 - 1) - s) * smooth; x[i] = s * Math.exp(-i / sr / tau); }
  return x;
}

function crunch(out: Float32Array, sr: number, rnd: () => number, start: number, hits: number, spread: number, gain: number): void {
  const modes = Array.from({ length: 6 }, () => 260 + rnd() * rnd() * 3200);
  for (let h = 0; h < hits; h++) {
    const at = Math.round((start + Math.pow(rnd(), 1.6) * spread) * sr);
    const amp = gain * (1 - 0.6 * h / hits) * (0.5 + rnd() * 0.5);
    const ex = noiseBurst(rnd, sr, 0.0015 + rnd() * 0.006, 0.6);
    for (const f of modes) mode(out, sr, at, f * (0.95 + rnd() * 0.1), 0.02 + rnd() * 0.09, amp * 0.012, ex);
    for (let i = 0; i < ex.length && at + i < out.length; i++) out[at + i]! += ex[i]! * amp * 0.35;
  }
}

function glass(out: Float32Array, sr: number, rnd: () => number, start: number, shards: number, gain: number): void {
  for (let s = 0; s < shards; s++) {
    const at = Math.round((start + Math.pow(rnd(), 2.2) * 0.7) * sr);
    const a = gain * (0.25 + rnd() * 0.75) * (s < 6 ? 1.4 : 1);
    for (let p = 0; p < 2; p++) mode(out, sr, at, 2800 + rnd() * 6500, 0.004 + rnd() * 0.03, a * 0.25);
  }
  // The first break: a bright noise burst.
  const ex = noiseBurst(rnd, sr, 0.008, 0.9);
  const at = Math.round(start * sr);
  let hp = 0;
  for (let i = 0; i < ex.length && at + i < out.length; i++) { hp += (ex[i]! - hp) * 0.15; out[at + i]! += (ex[i]! - hp) * gain * 0.8; }
}

function thump(out: Float32Array, sr: number, at: number, f: number, tau: number, a: number): void {
  let ph = 0;
  const s0 = Math.round(at * sr), len = Math.min(out.length - s0, Math.round(tau * 6 * sr));
  for (let i = 0; i < len; i++) { const t = i / sr; ph += TAU * f * (1 + 0.8 * Math.exp(-t / 0.02)) / sr; out[s0 + i]! += Math.sin(ph) * Math.exp(-t / tau) * a; }
}

export type SmashKind = 'crunch' | 'glass' | 'burst';
export const SMASH_KINDS: readonly SmashKind[] = ['crunch', 'glass', 'burst'];

/** Flattening a parked car. Every kind has a body thump and crunching metal; glass and tyre burst vary. */
export function smash(sr: number, seed: number, kind: SmashKind): Channels {
  const rnd = mulberry32(seed);
  const out = buf(sr, 1.3);
  thump(out, sr, 0, 55 + rnd() * 20, 0.12, 0.9);
  crunch(out, sr, rnd, 0.005, kind === 'crunch' ? 14 : 9, kind === 'crunch' ? 0.45 : 0.3, 1);
  if (kind !== 'burst') glass(out, sr, rnd, 0.02 + rnd() * 0.03, kind === 'glass' ? 70 : 28, kind === 'glass' ? 0.6 : 0.35);
  if (kind === 'burst') {
    // Tyre burst: a sharp bang, then the air rushing out.
    const at = Math.round((0.06 + rnd() * 0.05) * sr);
    const bang = noiseBurst(rnd, sr, 0.003, 0.8);
    for (let i = 0; i < bang.length && at + i < out.length; i++) out[at + i]! += bang[i]! * 2.2;
    thump(out, sr, at / sr, 70, 0.05, 0.8);
    let lp = 0, hp = 0;
    for (let i = at; i < out.length; i++) {
      const t = (i - at) / sr;
      lp += ((rnd() * 2 - 1) - lp) * 0.5; hp += (lp - hp) * 0.08;
      out[i]! += (lp - hp) * 0.5 * Math.exp(-t / 0.35) * Math.min(1, t / 0.01);
    }
  }
  // A metallic groan as the roof folds.
  let ph = 0;
  for (let i = 0; i < Math.round(0.35 * sr); i++) {
    const t = i / sr;
    ph += TAU * (170 - 90 * t / 0.35) * (1 + 0.04 * Math.sin(TAU * 31 * t)) / sr;
    out[i]! += Math.sin(ph + 0.6 * Math.sin(ph * 2.01)) * 0.12 * Math.sin(Math.PI * t / 0.35);
  }
  return finish(out, sr, 0.85, 0.15);
}

/** A stone hitting the floor pan: a small metallic ping. */
export function stonePing(sr: number, seed: number): Channels {
  const rnd = mulberry32(seed);
  const out = buf(sr, 0.09);
  const ex = noiseBurst(rnd, sr, 0.0006, 0.9);
  for (let k = 0; k < 3; k++) mode(out, sr, 0, 1800 + rnd() * 4200, 0.008 + rnd() * 0.018, 0.02, ex);
  for (let i = 0; i < ex.length; i++) out[i]! += ex[i]! * 0.4;
  return finish(out, sr, 0.7, 0.01);
}

/** Suspension creak: stick-slip pulses through two body resonances. */
export function creak(sr: number, seed: number): Channels {
  const rnd = mulberry32(seed);
  const out = buf(sr, 0.45);
  const ex = new Float32Array(out.length);
  for (let t = 0.01; t < 0.38; t += 0.005 + rnd() * 0.011) ex[Math.round(t * sr)] = (0.5 + rnd() * 0.5) * Math.sin(Math.PI * t / 0.4);
  const f1 = 520 + rnd() * 200, f2 = 1050 + rnd() * 300;
  mode(out, sr, 0, f1, 0.012, 0.25, ex);
  mode(out, sr, 0, f2, 0.008, 0.15, ex);
  return finish(out, sr, 0.6, 0.03);
}

/** A sub boom under heavy landings. */
export function boom(sr: number): Channels {
  const out = buf(sr, 0.7);
  thump(out, sr, 0, 36, 0.22, 1);
  thump(out, sr, 0, 72, 0.08, 0.35);
  return finish(out, sr, 0.85, 0.1);
}

/** Starter motor: a geared whine with compression chugs, about 0.6 s. */
export function starter(sr: number, seed: number): Channels {
  const rnd = mulberry32(seed);
  const out = buf(sr, 0.62);
  let ph = 0, lp = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    const chug = 0.55 + 0.45 * Math.max(0, Math.sin(TAU * 7.5 * t));
    ph += TAU * (420 + 160 * Math.min(1, t / 0.15)) * (1 - 0.05 * chug) / sr;
    lp += ((rnd() * 2 - 1) - lp) * 0.2;
    out[i] = (Math.sin(ph) * 0.4 + Math.sin(ph * 2) * 0.2 + Math.sin(ph * 3.02) * 0.1 + lp * 0.2) * chug * Math.min(1, t / 0.02);
  }
  return finish(out, sr, 0.6, 0.06);
}

function bell(out: Float32Array, sr: number, at: number, f: number, amp: number, decay: number): void {
  const s0 = Math.round(at * sr);
  for (let i = 0; s0 + i < out.length; i++) {
    const t = i / sr;
    const env = Math.min(1, t / 0.003) * Math.exp(-t / decay);
    if (env < 1e-4 && t > 0.01) break;
    out[s0 + i]! += (Math.sin(TAU * f * t) + 0.35 * Math.sin(TAU * f * 2.01 * t) + 0.12 * Math.sin(TAU * f * 3.03 * t)) * env * amp;
  }
}

/** Drift banked: a short rising chime, longer for a bigger chain (tier 0..2). Pentatonic, so it sits with any music. */
export function driftChime(sr: number, tier: number): Channels {
  const notes = [659.25, 783.99, 987.77, 1174.66, 1318.5];
  const count = 2 + Math.max(0, Math.min(2, Math.round(tier)));
  const out = buf(sr, 0.25 + count * 0.07);
  for (let k = 0; k < count; k++) bell(out, sr, k * 0.06, notes[k + (tier > 1 ? 1 : 0)]!, 0.4, 0.12 + k * 0.03);
  return finish(out, sr, 0.55, 0.03);
}

/** Drift lost: a soft falling two-note tick. */
export function driftLost(sr: number): Channels {
  const out = buf(sr, 0.3);
  bell(out, sr, 0, 587.33, 0.3, 0.05);
  bell(out, sr, 0.07, 440, 0.3, 0.08);
  let lp = 0;
  for (let i = 0; i < out.length; i++) { lp += (out[i]! - lp) * 0.25; out[i] = lp; }
  return finish(out, sr, 0.4, 0.03);
}

/** Chain multiplier step-up: a subtle short tick (pitch is set by playback rate). */
export function multTick(sr: number): Channels {
  const out = buf(sr, 0.06);
  bell(out, sr, 0, 1760, 0.3, 0.012);
  return finish(out, sr, 0.4, 0.01);
}
