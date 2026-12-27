/**
 * Ambience made at load time instead of downloaded: rain, harbour hum, a
 * wordless distant PA murmur, breeze, desert wind, insects, a ship horn, a
 * stadium air horn and an arena hall impulse response. Pure functions of
 * (sample rate, seed) returning sample arrays, so they are tested in Node
 * and every load is identical. No speech: the PA is formant babble.
 */
import { mulberry32 } from '../core/math.ts';
import type { Channels } from './synth-sfx.ts';

const TAU = Math.PI * 2;

function peakNormalise(chs: Channels, peak: number): Channels {
  let p = 0;
  for (const ch of chs) for (let i = 0; i < ch.length; i++) p = Math.max(p, Math.abs(ch[i]!));
  if (p > 0) { const g = peak / p; for (const ch of chs) for (let i = 0; i < ch.length; i++) ch[i]! *= g; }
  return chs;
}

/** Equal-power blend of the tail into the head: a raw buffer of n + fade samples becomes a seamless loop of n. */
function seamless(raw: Float32Array, n: number, fade: number): Float32Array {
  const out = raw.slice(0, n);
  for (let i = 0; i < fade; i++) {
    const t = i / fade;
    out[i] = raw[i]! * Math.sin(t * Math.PI / 2) + raw[n + i]! * Math.cos(t * Math.PI / 2);
  }
  return out;
}

/** Remove DC over whole loops so the seam stays clean. */
function dcFree(x: Float32Array): Float32Array {
  let m = 0;
  for (let i = 0; i < x.length; i++) m += x[i]!;
  m /= Math.max(1, x.length);
  for (let i = 0; i < x.length; i++) x[i]! -= m;
  return x;
}

/** State-variable band-pass, one sample at a time. */
class Svf {
  private lo = 0; private bd = 0; private f = 0.1; private q = 1;
  set(sr: number, hz: number, q: number): void { this.f = 2 * Math.sin(Math.PI * Math.min(hz, sr * 0.2) / sr); this.q = 1 / Math.max(0.5, q); }
  band(x: number): number { this.lo += this.f * this.bd; const hi = x - this.lo - this.q * this.bd; this.bd += this.f * hi; return this.bd; }
  low(x: number): number { this.band(x); return this.lo; }
}

function loopOf(sr: number, seconds: number, fadeS: number, channels: number, gen: (out: Float32Array, c: number) => void, peak: number): Channels {
  const n = Math.round(sr * seconds), f = Math.round(sr * fadeS);
  const chs: Channels = [];
  for (let c = 0; c < channels; c++) {
    const raw = new Float32Array(n + f);
    gen(raw, c);
    chs.push(dcFree(seamless(raw, n, f)));
  }
  return peakNormalise(chs, peak);
}

/** Rain on wet concrete: steady hiss, many small drops, some heavier splats, a low roof rumble. */
export function rainLoop(sr: number, seed: number, seconds = 8): Channels {
  return loopOf(sr, seconds, 0.4, 2, (out, c) => {
    const rnd = mulberry32(seed * 7 + c * 131);
    let hp = 0, lp = 0, rum = 0, rum2 = 0;
    for (let i = 0; i < out.length; i++) {
      const w = rnd() * 2 - 1;
      lp += (w - lp) * 0.55; hp += (lp - hp) * 0.03;
      rum += (w - rum) * 0.01; rum2 += (rum - rum2) * 0.02;
      out[i] = (lp - hp) * 0.16 + rum2 * 1.6;
    }
    // Drops: short decaying sines, 2-6 kHz. Splats: noise bursts.
    const drops = Math.round(out.length / sr * 260);
    for (let d = 0; d < drops; d++) {
      const at = Math.floor(rnd() * out.length), f = 1800 + rnd() * 4500, tau = 0.0015 + rnd() * 0.005, a = 0.05 + rnd() * rnd() * 0.25;
      const len = Math.min(out.length - at, Math.round(tau * 6 * sr));
      for (let i = 0; i < len; i++) { const tt = i / sr; out[at + i]! += Math.sin(TAU * f * tt * (1 + tt * 30)) * Math.exp(-tt / tau) * a; }
    }
    const splats = Math.round(out.length / sr * 18);
    for (let d = 0; d < splats; d++) {
      const at = Math.floor(rnd() * out.length), tau = 0.004 + rnd() * 0.01, a = 0.12 + rnd() * 0.2;
      let s = 0;
      const len = Math.min(out.length - at, Math.round(tau * 6 * sr));
      for (let i = 0; i < len; i++) { s += ((rnd() * 2 - 1) - s) * 0.4; out[at + i]! += s * Math.exp(-i / sr / tau) * a; }
    }
  }, 0.7);
}

/** Harbour hum: mains hum, a slow ship-engine drone and a beat between two generators. */
export function harbourHum(sr: number, seed: number, seconds = 6): Channels {
  return loopOf(sr, seconds, 0.5, 1, (out) => {
    const rnd = mulberry32(seed);
    let br = 0, br2 = 0;
    for (let i = 0; i < out.length; i++) {
      const tt = i / sr;
      // Frequencies are whole cycles per loop where it matters; the seam fade covers the rest.
      const hum = Math.sin(TAU * 50 * tt) * 0.25 + Math.sin(TAU * 100 * tt) * 0.35 + Math.sin(TAU * 150 * tt) * 0.12 + Math.sin(TAU * 200 * tt) * 0.06;
      const drone = (Math.sin(TAU * 37 * tt) + Math.sin(TAU * 37.5 * tt + 1)) * 0.3 * (0.7 + 0.3 * Math.sin(TAU * 0.25 * tt));
      const w = rnd() * 2 - 1;
      br += (w - br) * 0.004; br2 += (br - br2) * 0.01;
      out[i] = hum * 0.5 + drone + br2 * 6;
    }
  }, 0.6);
}

const VOWELS: ReadonlyArray<[number, number, number]> = [[730, 1090, 2440], [530, 1840, 2480], [270, 2290, 3010], [570, 840, 2410], [300, 870, 2240], [660, 1720, 2410]];

/** Rotate a seamless loop so it starts mid-phrase, never at a pause (keeps it seamless). */
function rotateToBusy(x: Float32Array, sr: number): Float32Array {
  const w = Math.round(0.05 * sr);
  let best = 0, bestE = -1;
  for (let i = 0; i < x.length; i += Math.round(sr * 0.01)) {
    let e = 0;
    for (let j = -w; j < w; j += 8) { const v = x[(i + j + x.length) % x.length]!; e += v * v; }
    if (e > bestE) { bestE = e; best = i; }
  }
  const out = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) out[i] = x[(i + best) % x.length]!;
  return out;
}

/** A distant public-address murmur: glottal pulses through moving formants, syllable rhythm, phrase pauses, slapback. Wordless. */
export function paMurmur(sr: number, seed: number, seconds = 10): Channels {
  return loopOf(sr, seconds, 0.6, 1, (out) => {
    const rnd = mulberry32(seed);
    const f = [new Svf(), new Svf(), new Svf()];
    let ph = 0, syl = 0, sylLen = 0.15, vowel = VOWELS[0]!, nextV = VOWELS[1]!, phrase = 0, phraseLen = 1.8, talking = true, env = 0;
    let f0 = 120;
    for (let i = 0; i < out.length; i++) {
      const tt = i / sr;
      phrase += 1 / sr;
      if (phrase > phraseLen) { phrase = 0; talking = !talking; phraseLen = talking ? 1.2 + rnd() * 2 : 0.4 + rnd() * 0.9; }
      syl += 1 / sr;
      if (syl > sylLen) { syl = 0; sylLen = 0.11 + rnd() * 0.14; vowel = nextV; nextV = VOWELS[Math.floor(rnd() * VOWELS.length)]!; }
      const k = syl / sylLen;
      if ((i & 63) === 0) {
        for (let j = 0; j < 3; j++) f[j]!.set(sr, vowel[j]! + (nextV[j]! - vowel[j]!) * k, 6 + j * 2);
        f0 = 118 + 14 * Math.sin(TAU * 0.4 * tt + 1) + 10 * Math.sin(TAU * 1.3 * tt) - 18 * (phrase / phraseLen);
      }
      ph += f0 / sr;
      let src = 0;
      if (ph >= 1) { ph -= 1; src = 1; }
      src += (rnd() * 2 - 1) * 0.05;
      const want = talking ? Math.sin(Math.PI * Math.min(1, k * 1.2)) : 0;
      env += (want - env) * 0.004;
      out[i] = (f[0]!.band(src) * 1 + f[1]!.band(src) * 0.6 + f[2]!.band(src) * 0.25) * env;
    }
    // Horn-speaker band and slapback from the far stands.
    const s = new Svf(); s.set(sr, 1200, 0.8);
    for (let i = 0; i < out.length; i++) out[i] = s.band(out[i]!);
    const copy = out.slice();
    for (const [d, g] of [[0.19, 0.45], [0.41, 0.25], [0.66, 0.12]] as const) {
      const off = Math.round(d * sr);
      for (let i = 0; i < out.length; i++) out[i]! += copy[(i - off + out.length) % out.length]! * g;
    }
  }, 0.6).map((ch) => rotateToBusy(ch, sr));
}

/** Wind: low-passed noise with slow gusts; `whistle` adds a resonance that rises in the gusts. */
export function windLoop(sr: number, seed: number, seconds: number, gustiness: number, whistle: number): Channels {
  return loopOf(sr, seconds, 0.8, 2, (out, c) => {
    const rnd = mulberry32(seed * 13 + c * 7);
    const bp = new Svf();
    let lp = 0, lp2 = 0, gust = 0.5, gustT = 0, gustTarget = 0.6;
    for (let i = 0; i < out.length; i++) {
      gustT -= 1 / sr;
      if (gustT <= 0) { gustT = 0.6 + rnd() * 2.2; gustTarget = 0.35 + rnd() * 0.65; }
      gust += (gustTarget - gust) * (1 / (sr * 0.9));
      const g = 1 - gustiness + gustiness * gust;
      const k = 0.02 + 0.06 * g;
      const w = rnd() * 2 - 1;
      lp += (w - lp) * k; lp2 += (lp - lp2) * k;
      let v = lp2 * 3 * g;
      if (whistle > 0) {
        if ((i & 127) === 0) bp.set(sr, 520 + 420 * gust, 14);
        v += bp.band(w) * whistle * gust * gust * 0.6;
      }
      out[i] = v;
    }
  }, 0.7);
}

/** Dry insects: a cicada buzz that swells and fades, and sparse cricket chirps. */
export function insectsLoop(sr: number, seed: number, seconds = 6): Channels {
  return loopOf(sr, seconds, 0.5, 2, (out, c) => {
    const rnd = mulberry32(seed * 3 + c * 17);
    const bp = new Svf(); bp.set(sr, 4800 + c * 400, 5);
    const rate = 70 + c * 9;
    let ph = 0;
    for (let i = 0; i < out.length; i++) {
      const tt = i / sr;
      ph += rate / sr; if (ph >= 1) ph -= 1;
      const pulse = ph < 0.35 ? 1 : 0;
      const swell = 0.25 + 0.75 * Math.pow(0.5 + 0.5 * Math.sin(TAU * tt / out.length * sr + c * 2), 2);
      out[i] = bp.band((rnd() * 2 - 1) * pulse) * swell * 0.5;
    }
    for (let at = rnd() * 0.5; at < out.length / sr - 0.2; at += 0.55 + rnd() * 0.5) {
      for (let p = 0; p < 3; p++) {
        const s0 = Math.round((at + p * 0.022) * sr), f = 4300 + c * 150;
        for (let i = 0; i < 0.014 * sr && s0 + i < out.length; i++) { const tt = i / sr; out[s0 + i]! += Math.sin(TAU * f * tt) * Math.sin(Math.PI * tt / 0.014) * 0.25; }
      }
    }
  }, 0.5);
}

/** A ship's horn across the harbour: a low brassy tone with its echoes. One-shot, mono. */
export function shipHorn(sr: number, seed: number): Channels {
  const rnd = mulberry32(seed);
  const n = Math.round(sr * 6), out = new Float32Array(n);
  const f0 = 73 + rnd() * 12;
  let ph = 0;
  const res = new Svf(); res.set(sr, 380, 2);
  for (let i = 0; i < n; i++) {
    const tt = i / sr;
    const env = Math.min(1, tt / 0.25) * (tt < 2.8 ? 1 : Math.exp(-(tt - 2.8) / 0.35));
    ph += f0 * (1 + 0.01 * Math.min(1, tt / 0.3)) / sr;
    let v = 0;
    for (let k = 1; k <= 14; k++) v += Math.sin(TAU * k * ph) / k;
    out[i] = (res.band(v) * 2 + v * 0.3) * env;
  }
  const copy = out.slice();
  for (const [d, g] of [[0.55, 0.35], [1.2, 0.18], [2.1, 0.08]] as const) {
    const off = Math.round(d * sr);
    for (let i = off; i < n; i++) out[i]! += copy[i - off]! * g;
  }
  let lp = 0;
  for (let i = 0; i < n; i++) { lp += (out[i]! - lp) * 0.08; out[i] = lp; }
  for (let i = 0; i < 2000; i++) out[n - 1 - i]! *= i / 2000;
  return peakNormalise([dcFree(out)], 0.8);
}

/** Stadium air horn: two bright tones a major third apart. One-shot, mono. */
export function stadiumHorn(sr: number, seed: number): Channels {
  const rnd = mulberry32(seed);
  const n = Math.round(sr * 1.8), out = new Float32Array(n);
  const f = 300 + rnd() * 20;
  let p1 = 0, p2 = 0;
  for (let i = 0; i < n; i++) {
    const tt = i / sr;
    const env = Math.min(1, tt / 0.03) * (tt < 1.2 ? 1 : Math.exp(-(tt - 1.2) / 0.12));
    p1 += f / sr; p2 += f * 1.26 / sr;
    let v = 0;
    for (let k = 1; k <= 10; k++) v += (Math.sin(TAU * k * p1) + Math.sin(TAU * k * p2)) / Math.sqrt(k);
    out[i] = Math.tanh(v * 0.4) * env;
  }
  for (let i = 0; i < 1000; i++) out[n - 1 - i]! *= i / 1000;
  return peakNormalise([dcFree(out)], 0.75);
}

/** Arena hall: sparse early reflections then a dense, darkening tail (RT60 about 2.2 s). Stereo. */
export function hallImpulse(sr: number, seed: number): Channels {
  const rnd = mulberry32(seed);
  const n = Math.round(sr * 2.4);
  const chs: Channels = [new Float32Array(n), new Float32Array(n)];
  for (let c = 0; c < 2; c++) {
    const out = chs[c]!;
    let lp = 0;
    for (let i = 0; i < n; i++) {
      const tt = i / sr;
      const k = 1 - Math.exp(-TAU * (7000 * Math.exp(-tt / 0.5) + 500) / sr);
      lp += ((rnd() * 2 - 1) - lp) * k;
      out[i] = lp * Math.pow(10, -3 * tt / 2.2) * Math.min(1, tt / 0.04) * 0.6;
    }
    for (let e = 0; e < 14; e++) {
      const at = Math.round(sr * (0.018 + rnd() * 0.09));
      out[at]! += (rnd() < 0.5 ? -1 : 1) * (0.3 + rnd() * 0.4);
    }
  }
  return peakNormalise(chs, 0.5);
}
