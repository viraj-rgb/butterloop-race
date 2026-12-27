/**
 * Sounds generated at start-up instead of downloaded: interface blips, race
 * beeps and chimes, mechanical thunks, pops, the noise beds for wind and boost,
 * and the kerb rattle (the tunnel impulse is in synth-tunnel.ts). Pure functions returning
 * sample arrays, so they are tested in Node; a deterministic generator keeps
 * every load identical.
 */
import { mulberry32 } from '../core/math.ts';

export type Channels = Float32Array[];

const TAU = Math.PI * 2;

function alloc(sr: number, seconds: number, channels = 1): Channels {
  const n = Math.max(1, Math.round(sr * seconds));
  return Array.from({ length: channels }, () => new Float32Array(n));
}

/** Short fade in/out so nothing starts or ends with a step. */
function edges(ch: Float32Array, sr: number, fadeIn = 0.002, fadeOut = 0.01): void {
  const a = Math.min(ch.length, Math.round(sr * fadeIn)), b = Math.min(ch.length, Math.round(sr * fadeOut));
  for (let i = 0; i < a; i++) ch[i]! *= i / a;
  for (let i = 0; i < b; i++) ch[ch.length - 1 - i]! *= i / b;
}

function normalise(chs: Channels, peak: number): Channels {
  let p = 0;
  for (const ch of chs) for (let i = 0; i < ch.length; i++) p = Math.max(p, Math.abs(ch[i]!));
  if (p > 0) { const g = peak / p; for (const ch of chs) for (let i = 0; i < ch.length; i++) ch[i]! *= g; }
  return chs;
}

/** One-pole low-pass in place. */
function lowpass(ch: Float32Array, sr: number, fc: number): void {
  const k = 1 - Math.exp(-TAU * fc / sr);
  let y = 0;
  for (let i = 0; i < ch.length; i++) { y += (ch[i]! - y) * k; ch[i] = y; }
}

/** Seamless noise loop with a gentle pink tilt (crossfaded end into start). */
export function noiseLoop(sr: number, seconds: number, seed: number): Channels {
  const rnd = mulberry32(seed);
  const fade = Math.round(sr * 0.2);
  const n = Math.round(sr * seconds);
  const raw = new Float32Array(n + fade);
  let b0 = 0, b1 = 0, b2 = 0;
  for (let i = 0; i < raw.length; i++) {
    const w = rnd() * 2 - 1;
    b0 = 0.99765 * b0 + w * 0.099; b1 = 0.963 * b1 + w * 0.2965; b2 = 0.57 * b2 + w * 1.0526;
    raw[i] = (b0 + b1 + b2 + w * 0.1848) * 0.25;
  }
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = raw[i]!;
  for (let i = 0; i < fade; i++) {
    const t = i / fade;
    out[i] = raw[i]! * Math.sin(t * Math.PI / 2) + raw[n + i]! * Math.cos(t * Math.PI / 2);
  }
  return normalise([out], 0.7);
}

/** One second of kerb stripes: 20 thumps, loops seamlessly; playbackRate sets the stripe rate. */
export function kerbLoop(sr: number, seed: number): Channels {
  const rnd = mulberry32(seed);
  const [ch] = alloc(sr, 1);
  const out = ch!;
  const hits = 20, per = out.length / hits;
  for (let h = 0; h < hits; h++) {
    const start = Math.round(h * per);
    const amp = 0.75 + rnd() * 0.25;
    for (let i = 0; i < per * 0.9; i++) {
      const t = i / sr;
      const env = Math.exp(-t / 0.012);
      const v = Math.sin(TAU * 85 * t) * env * amp + (rnd() * 2 - 1) * Math.exp(-t / 0.002) * 0.35 * amp;
      out[(start + i) % out.length]! += v;
    }
  }
  lowpass(out, sr, 2500);
  return normalise([out], 0.8);
}

function tone(out: Float32Array, sr: number, at: number, freq: number, dur: number, amp: number, decay: number, partials: Array<[number, number]> = [[1, 1]]): void {
  const s0 = Math.round(at * sr), len = Math.min(Math.round(dur * sr), out.length - s0);
  // One rotating phasor per partial: two multiplies per sample instead of a Math.sin.
  const ps = partials.filter(([m]) => freq * m < sr / 2);
  const cs = ps.map(([m]) => Math.cos(TAU * freq * m / sr)), sn = ps.map(([m]) => Math.sin(TAU * freq * m / sr));
  const re = ps.map(() => 1), im = ps.map(() => 0);
  const kDecay = Math.exp(-1 / (decay * sr));
  let env = 1;
  for (let i = 0; i < len; i++) {
    let v = 0;
    for (let k = 0; k < ps.length; k++) {
      const r = re[k]! * cs[k]! - im[k]! * sn[k]!, q = re[k]! * sn[k]! + im[k]! * cs[k]!;
      re[k] = r; im[k] = q;
      v += q * ps[k]![1];
    }
    out[s0 + i]! += v * env * Math.min(1, i / (sr * 0.004)) * amp;
    env *= kDecay;
    if (env < 1e-5) break;
  }
}

/** Countdown beep (3, 2, 1). */
export function beep(sr: number): Channels {
  const [ch] = alloc(sr, 0.32);
  // Upper partials let it cut through a revving engine.
  tone(ch!, sr, 0, 659.25, 0.3, 0.6, 0.12, [[1, 1], [2, 0.3], [3, 0.22], [4, 0.12]]);
  edges(ch!, sr);
  return normalise([ch!], 0.6);
}

/** The green light: higher, longer, a fifth on top. */
export function goTone(sr: number): Channels {
  const [ch] = alloc(sr, 0.9);
  tone(ch!, sr, 0, 1318.5, 0.88, 0.5, 0.35, [[1, 1], [2, 0.2]]);
  tone(ch!, sr, 0, 1975.5, 0.88, 0.3, 0.3, [[1, 1]]);
  edges(ch!, sr);
  return normalise([ch!], 0.65);
}

const BELL: Array<[number, number]> = [[1, 1], [2.01, 0.45], [3.02, 0.2], [4.2, 0.12], [5.43, 0.06]];

export function lapChime(sr: number): Channels {
  const [ch] = alloc(sr, 1.2);
  tone(ch!, sr, 0, 880, 1.15, 0.5, 0.35, BELL);
  tone(ch!, sr, 0.09, 1318.5, 1.05, 0.4, 0.3, BELL);
  edges(ch!, sr);
  return normalise([ch!], 0.55);
}

/** Best lap / finish: a bright rising arpeggio. */
export function flourish(sr: number): Channels {
  const [ch] = alloc(sr, 1.8);
  const notes = [783.99, 987.77, 1174.66, 1567.98];
  notes.forEach((f, i) => tone(ch!, sr, i * 0.085, f, 1.6 - i * 0.08, 0.45, 0.4 + i * 0.05, BELL));
  edges(ch!, sr);
  return normalise([ch!], 0.6);
}

/** Position gained (rising) or lost (falling). */
export function placeTick(sr: number, up: boolean): Channels {
  const [ch] = alloc(sr, 0.2);
  const out = ch!;
  const f0 = up ? 700 : 1050, f1 = up ? 1050 : 620;
  let ph = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / out.length;
    const f = f0 + (f1 - f0) * Math.min(1, t * 1.6);
    ph += TAU * f / sr;
    out[i] = (Math.sin(ph) + 0.35 * Math.sin(2 * ph) + 0.18 * Math.sin(3 * ph)) * Math.min(1, i / (sr * 0.003)) * Math.exp(-t * 6) * 0.5;
  }
  edges(out, sr);
  return normalise([out], 0.5);
}

export type UiSound = 'move' | 'select' | 'back' | 'start';

export function uiSound(sr: number, kind: UiSound): Channels {
  const [ch] = alloc(sr, kind === 'start' ? 0.7 : 0.16);
  const out = ch!;
  if (kind === 'move') tone(out, sr, 0, 1480, 0.05, 0.5, 0.012, [[1, 1], [2, 0.3]]);
  if (kind === 'select') { tone(out, sr, 0, 880, 0.08, 0.5, 0.03, [[1, 1], [2, 0.2]]); tone(out, sr, 0.05, 1318.5, 0.1, 0.5, 0.04, [[1, 1], [2, 0.2]]); }
  if (kind === 'back') { tone(out, sr, 0, 1174.66, 0.08, 0.45, 0.03, [[1, 1]]); tone(out, sr, 0.05, 783.99, 0.1, 0.45, 0.04, [[1, 1]]); }
  if (kind === 'start') {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(out, sr, i * 0.06, f, 0.5, 0.35, 0.15, [[1, 1], [2, 0.3], [3, 0.1]]));
    const rnd = mulberry32(91);
    for (let i = 0; i < out.length; i++) { const t = i / sr; out[i]! += (rnd() * 2 - 1) * 0.08 * Math.sin(Math.PI * Math.min(1, t / 0.45)) * (t < 0.45 ? 1 : 0); }
  }
  edges(out, sr);
  return normalise([out], kind === 'move' ? 0.35 : 0.5);
}

/** Gear shift: a low driveline thunk with a short metallic click. */
export function shiftThunk(sr: number, seed: number): Channels {
  const rnd = mulberry32(seed);
  const [ch] = alloc(sr, 0.14);
  const out = ch!;
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    out[i] = Math.sin(TAU * (70 - 120 * t) * t) * Math.exp(-t / 0.03) * 0.8 + (rnd() * 2 - 1) * Math.exp(-t / 0.004) * 0.25;
  }
  lowpass(out, sr, 3500);
  edges(out, sr, 0.0005, 0.02);
  return normalise([out], 0.7);
}

/** Exhaust backfire pop: sharp noisy bang with a low body. */
export function backfirePop(sr: number, seed: number): Channels {
  const rnd = mulberry32(seed);
  const [ch] = alloc(sr, 0.22);
  const out = ch!;
  const body = 55 + rnd() * 25, tau = 0.006 + rnd() * 0.006;
  let n = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    n += ((rnd() * 2 - 1) - n) * 0.55;
    out[i] = n * Math.exp(-t / tau) * 1.2 + Math.sin(TAU * body * t) * Math.exp(-t / 0.04) * 0.6;
  }
  edges(out, sr, 0.0003, 0.03);
  return normalise([out], 0.85);
}

/** Landing thud: falling low sine with suspension noise. */
export function landThud(sr: number): Channels {
  const rnd = mulberry32(17);
  const [ch] = alloc(sr, 0.35);
  const out = ch!;
  let ph = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    ph += TAU * (95 * Math.exp(-t / 0.12) + 38) / sr;
    out[i] = Math.sin(ph) * Math.exp(-t / 0.09) + (rnd() * 2 - 1) * Math.exp(-t / 0.02) * 0.2;
  }
  lowpass(out, sr, 1800);
  edges(out, sr, 0.001, 0.05);
  return normalise([out], 0.85);
}
