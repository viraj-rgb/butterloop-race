/**
 * Weather made in code: rain drumming on the bodywork and thunder far away.
 * Pure functions of (sample rate, seed), baked to files by tools/audio-build.mts.
 */
import { mulberry32 } from '../core/math.ts';
import type { Channels } from './synth-sfx.ts';

const TAU = Math.PI * 2;

const finish = (chs: Channels, peak: number): Channels => {
  let p = 0;
  for (const ch of chs) { let m = 0; for (const v of ch) m += v; m /= ch.length; for (let i = 0; i < ch.length; i++) { ch[i]! -= m; p = Math.max(p, Math.abs(ch[i]!)); } }
  if (p > 0) for (const ch of chs) for (let i = 0; i < ch.length; i++) ch[i]! *= peak / p;
  return chs;
};

/** Rain on the roof and bonnet: dull knocks on thin steel over a soft patter. Every hit wraps, so the loop has no seam. */
export function rainOnCar(sr: number, seed: number, seconds = 6): Channels {
  const n = Math.round(sr * seconds), out: Channels = [];
  for (let c = 0; c < 2; c++) {
    const rnd = mulberry32(seed * 13 + c * 977), x = new Float32Array(n);
    const hit = (rate: number, make: () => { f: number; tau: number; a: number; noise: number }): void => {
      for (let k = Math.round(seconds * rate); k > 0; k--) {
        const at = Math.floor(rnd() * n), { f, tau, a, noise } = make(), len = Math.round(tau * 6 * sr); let s = 0;
        for (let i = 0; i < len; i++) { const t = i / sr, e = Math.exp(-t / tau) * Math.min(1, i / 12); s += ((rnd() * 2 - 1) - s) * 0.35; x[(at + i) % n]! += (Math.sin(TAU * f * t) * (1 - noise) + s * noise * 1.6) * e * a; }
      }
    };
    hit(150, () => ({ f: 380 + rnd() * 900, tau: 0.004 + rnd() * 0.010, a: 0.10 + rnd() * rnd() * 0.45, noise: 0.45 }));
    hit(620, () => ({ f: 1200 + rnd() * 1700, tau: 0.0015 + rnd() * 0.003, a: 0.03 + rnd() * 0.10, noise: 0.7 }));
    out.push(x);
  }
  return finish(out, 0.7);
}

/** Thunder beyond the hills: no crack, only a long roll that swells and falls a few times. */
export function thunder(sr: number, seed: number, seconds = 7): Channels {
  const n = Math.round(sr * seconds), shared = mulberry32(seed), rolls: { at: number; rise: number; fall: number; a: number; cut: number }[] = [];
  for (let t = 0.05; t < seconds * 0.62; t += 0.25 + shared() * 0.75) rolls.push({ at: t, rise: 0.05 + shared() * 0.22, fall: 0.5 + shared() * 1.1, a: (0.45 + shared() * 0.75) * Math.exp(-t / 3.1), cut: 70 + shared() * 190 });
  const out: Channels = [];
  for (let c = 0; c < 2; c++) {
    const rnd = mulberry32(seed * 31 + c * 7), x = new Float32Array(n); let a = 0, b = 0, d = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr; let env = 0, cut = 60;
      for (const r of rolls) { const u = t - r.at; if (u <= 0) continue; const e = (1 - Math.exp(-u / r.rise)) * Math.exp(-u / r.fall) * r.a; env += e; cut += r.cut * e; }
      const k = 1 - Math.exp(-TAU * Math.min(420, cut) / sr), w = rnd() * 2 - 1;
      a += (w - a) * k; b += (a - b) * k; d += (b - d) * 0.0012; // d: what is too low for any speaker
      x[i] = (b - d) * env * Math.min(1, (seconds - t) / 1.2) / Math.sqrt(k);
    }
    out.push(x);
  }
  return finish(out, 0.72);
}
