/**
 * The small sounds of the dragon, made at load time: the rush of its body, the
 * crackle its fire leaves, and a whump of flame round a car. Its voice, wings
 * and fire are files, see tools/dragon-voice.mts. Pure functions of (sample
 * rate, seed), tested in Node.
 */
import { clamp01, mulberry32, smoothstep } from '../core/math.ts';
import type { Channels } from './synth-sfx.ts';

const TAU = Math.PI * 2;

/** State-variable filter, one sample at a time. Kept well inside the range where it stays stable. */
class Svf {
  private lo = 0; private bd = 0; private f = 0.1; private q = 1; private hi = 0;
  set(sr: number, hz: number, q: number): this { this.f = 2 * Math.sin(Math.PI * Math.min(hz, sr * 0.16) / sr); this.q = 1 / Math.max(0.7, q); return this; }
  band(x: number): number { this.lo += this.f * this.bd; this.hi = x - this.lo - this.q * this.bd; this.bd += this.f * this.hi; return this.bd * this.q; }
}

function level(chs: Channels, peak: number): Channels {
  let p = 0; for (const c of chs) for (let i = 0; i < c.length; i++) p = Math.max(p, Math.abs(c[i]!));
  if (p > 0) for (const c of chs) for (let i = 0; i < c.length; i++) c[i]! *= peak / p;
  return chs;
}

/** An equal-power seamless loop of `seconds`, one generator call per channel. */
function loop(sr: number, seconds: number, channels: number, peak: number, make: (raw: Float32Array, channel: number) => void): Channels {
  const n = Math.round(sr * seconds), fade = Math.round(sr * 0.35), out: Channels = [];
  for (let c = 0; c < channels; c++) {
    const raw = new Float32Array(n + fade); make(raw, c); const x = raw.slice(0, n); let mean = 0;
    for (let i = 0; i < fade; i++) { const t = (i / fade) * Math.PI / 2; x[i] = raw[i]! * Math.sin(t) + raw[n + i]! * Math.cos(t); }
    for (let i = 0; i < n; i++) mean += x[i]! / n; for (let i = 0; i < n; i++) x[i]! -= mean; out.push(x);
  }
  return level(out, peak);
}

/** Eighty metres of scales pulling air along: a broad rush with slow ribs and a dry rustle. */
export function dragonRush(sr: number, seed = 79): Channels {
  return loop(sr, 4, 2, 0.8, (raw, c) => {
    const rnd = mulberry32(seed + c * 17), low = new Svf(), mid = new Svf(), dry = new Svf().set(sr, 5200, 1.4); let tick = 0;
    for (let i = 0; i < raw.length; i++) { const t = i / sr, w = rnd() * 2 - 1; if (i % 64 === 0) { low.set(sr, 170 + 70 * Math.sin(TAU * 0.5 * t + c), 0.9); mid.set(sr, 620 + 260 * Math.sin(TAU * 0.75 * t + 1 + c), 1.1); } if (rnd() < 90 / sr) tick = 0.4 + rnd() * 0.6; tick *= Math.exp(-1 / (sr * 0.006)); const rib = 0.7 + 0.3 * Math.sin(TAU * 3.5 * t + c * 1.3); raw[i] = low.band(w) * 2.6 * rib + mid.band(w) * 1.1 + dry.band(w * tick) * 0.9; }
  });
}

/** What is left on the road: embers ticking and small flames. */
export function dragonEmbers(sr: number, seed = 89): Channels {
  return loop(sr, 5, 2, 0.75, (raw, c) => {
    const rnd = mulberry32(seed + c * 37), bed = new Svf().set(sr, 330, 0.8); let gust = 0;
    for (let i = 0; i < raw.length; i++) { const w = rnd() * 2 - 1; gust += (w - gust) * (TAU * 3 / sr); raw[i] = bed.band(w) * 0.16 * clamp01(0.6 + gust * 40); }
    const snaps = Math.round((raw.length / sr) * 34);
    for (let k = 0; k < snaps; k++) { const at = Math.floor(rnd() * raw.length), big = rnd() * rnd() * rnd(), tau = 0.0008 + 0.006 * big, f = 900 + 4200 * rnd(), a = 0.10 + 0.9 * big, len = Math.min(raw.length - at, Math.round(sr * tau * 7)); for (let i = 0; i < len; i++) { const t = i / sr; raw[at + i]! += ((rnd() * 2 - 1) * 0.7 + Math.sin(TAU * f * t) * 0.6) * Math.exp(-t / tau) * a; } }
  });
}

/** The moment the breath catches: a deep whump and a wave of air. */
export function dragonIgnite(sr: number, seed = 97): Channels {
  const x = new Float32Array(Math.round(sr * 1.5)), rnd = mulberry32(seed), rush = new Svf(); let phase = 0;
  for (let i = 0; i < x.length; i++) { const t = i / sr; phase += (46 + 80 * Math.exp(-t * 11)) / sr; if (i % 32 === 0) rush.set(sr, 260 + 1900 * Math.exp(-Math.abs(t - 0.16) * 6), 0.9); x[i] = Math.tanh(Math.sin(TAU * phase) * 1.5 * Math.exp(-t * 6.5) * smoothstep(0, 0.012, t) + rush.band(rnd() * 2 - 1) * 2.4 * smoothstep(0, 0.13, t) * Math.exp(-Math.max(0, t - 0.13) * 3.6)); if (t > 1.3) x[i]! *= (1.5 - t) / 0.2; }
  return level([x], 0.9);
}
