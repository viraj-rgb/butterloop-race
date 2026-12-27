/**
 * Driveline and boost one-shots, made per car so a gear change tells you which
 * car you are in: an ignition-cut crack for the V10 and the formula car, clutch
 * and dump valve for the turbo cars, a slow lever thunk for the old V8 and a
 * heavy clunk for the monster truck. Plus the boost ignition and its release.
 * Pure functions returning fresh buffers; deterministic for a given seed.
 */
import { mulberry32 } from '../core/math.ts';
import type { Channels } from './synth-sfx.ts';

const TAU = Math.PI * 2;

/** Which gearbox each engine voice has. */
export type ShiftKind = 'sport' | 'formula' | 'drift' | 'rally' | 'vintage' | 'monster';
export const SHIFT_KINDS: readonly ShiftKind[] = ['sport', 'formula', 'drift', 'rally', 'vintage', 'monster'];

/** One ingredient of a shift sound, all times in seconds from the start. */
interface Part {
  kind: 'thunk' | 'noise' | 'ring' | 'pops';
  at: number; amp: number; tau: number;
  /** thunk: start and end pitch; ring: pitch; noise: band centre; pops: body pitch. */
  f0: number; f1?: number;
  /** noise: band Q; pops: how many. */
  q?: number;
  /** noise: attack time; pops: spacing. */
  rise?: number;
  /** noise: on/off chatter rate (wastegate or flutter). */
  flutter?: number;
}

interface Recipe { length: number; parts: readonly Part[] }

const RECIPES: Readonly<Record<`${ShiftKind}_${'up' | 'dn'}`, Recipe>> = {
  // Paddle-shift V10: the cut cracks out of the pipes, a downshift blips with a bark.
  sport_up: { length: 0.16, parts: [
    { kind: 'noise', at: 0, amp: 0.9, tau: 0.012, f0: 2600, q: 0.9, rise: 0.0006 },
    { kind: 'thunk', at: 0.004, amp: 0.45, tau: 0.025, f0: 120, f1: 70 },
    { kind: 'ring', at: 0.002, amp: 0.12, tau: 0.02, f0: 1850 }] },
  sport_dn: { length: 0.24, parts: [
    { kind: 'pops', at: 0, amp: 0.8, tau: 0.008, f0: 95, q: 3, rise: 0.035 },
    { kind: 'noise', at: 0.01, amp: 0.35, tau: 0.05, f0: 1400, q: 0.8, rise: 0.004 },
    { kind: 'thunk', at: 0.09, amp: 0.3, tau: 0.03, f0: 100, f1: 60 }] },
  // Seamless gearbox: hardly a gap, a dry tick and a short electronic cut crack.
  formula_up: { length: 0.1, parts: [
    { kind: 'noise', at: 0, amp: 0.55, tau: 0.006, f0: 3800, q: 1.2, rise: 0.0004 },
    { kind: 'ring', at: 0.001, amp: 0.18, tau: 0.012, f0: 2900 }] },
  formula_dn: { length: 0.18, parts: [
    { kind: 'pops', at: 0, amp: 0.55, tau: 0.005, f0: 140, q: 2, rise: 0.028 },
    { kind: 'ring', at: 0.002, amp: 0.16, tau: 0.012, f0: 2600 }] },
  // Turbo four: clutch thunk, then the dump valve's smooth hiss.
  drift_up: { length: 0.42, parts: [
    { kind: 'thunk', at: 0, amp: 0.7, tau: 0.035, f0: 85, f1: 55 },
    { kind: 'ring', at: 0.003, amp: 0.1, tau: 0.03, f0: 1250 },
    { kind: 'noise', at: 0.012, amp: 0.55, tau: 0.13, f0: 2300, q: 1.4, rise: 0.012 }] },
  drift_dn: { length: 0.2, parts: [
    { kind: 'thunk', at: 0, amp: 0.6, tau: 0.03, f0: 80, f1: 55 },
    { kind: 'ring', at: 0.004, amp: 0.12, tau: 0.025, f0: 1100 }] },
  // Rally turbo: sequential box clunk, then the valve chatters (stu-tu-tu).
  rally_up: { length: 0.45, parts: [
    { kind: 'thunk', at: 0, amp: 0.75, tau: 0.03, f0: 95, f1: 60 },
    { kind: 'ring', at: 0.002, amp: 0.16, tau: 0.025, f0: 1500 },
    { kind: 'noise', at: 0.01, amp: 0.7, tau: 0.14, f0: 1700, q: 1.6, rise: 0.006, flutter: 24 }] },
  rally_dn: { length: 0.26, parts: [
    { kind: 'thunk', at: 0, amp: 0.7, tau: 0.03, f0: 90, f1: 58 },
    { kind: 'pops', at: 0.02, amp: 0.45, tau: 0.007, f0: 80, q: 2, rise: 0.04 }] },
  // Old four-speed: clutch in, a long lever throw, the gear lands with a clack.
  vintage_up: { length: 0.42, parts: [
    { kind: 'thunk', at: 0, amp: 0.35, tau: 0.03, f0: 70, f1: 50 },
    { kind: 'noise', at: 0.03, amp: 0.12, tau: 0.08, f0: 900, q: 2.5, rise: 0.04 },
    { kind: 'thunk', at: 0.16, amp: 0.8, tau: 0.05, f0: 75, f1: 45 },
    { kind: 'ring', at: 0.161, amp: 0.2, tau: 0.05, f0: 760 }] },
  vintage_dn: { length: 0.46, parts: [
    { kind: 'thunk', at: 0, amp: 0.3, tau: 0.03, f0: 70, f1: 50 },
    { kind: 'pops', at: 0.05, amp: 0.4, tau: 0.01, f0: 65, q: 2, rise: 0.06 },
    { kind: 'thunk', at: 0.2, amp: 0.75, tau: 0.05, f0: 72, f1: 44 },
    { kind: 'ring', at: 0.201, amp: 0.18, tau: 0.05, f0: 690 }] },
  // Monster truck: heavy driveline slam and a ringing transfer case.
  monster_up: { length: 0.5, parts: [
    { kind: 'thunk', at: 0, amp: 1, tau: 0.08, f0: 60, f1: 34 },
    { kind: 'ring', at: 0.002, amp: 0.25, tau: 0.09, f0: 320 },
    { kind: 'ring', at: 0.002, amp: 0.12, tau: 0.06, f0: 655 },
    { kind: 'noise', at: 0.005, amp: 0.25, tau: 0.05, f0: 1200, q: 1, rise: 0.002, flutter: 40 }] },
  monster_dn: { length: 0.5, parts: [
    { kind: 'thunk', at: 0, amp: 0.9, tau: 0.07, f0: 55, f1: 32 },
    { kind: 'ring', at: 0.002, amp: 0.22, tau: 0.08, f0: 300 },
    { kind: 'pops', at: 0.03, amp: 0.4, tau: 0.012, f0: 55, q: 2, rise: 0.07 }] },
};

/** Band-passed noise with an attack, exponential decay and optional chatter. */
function addNoise(out: Float32Array, sr: number, p: Part, rnd: () => number): void {
  const w = TAU * p.f0 / sr, al = Math.sin(w) / (2 * (p.q ?? 1)), a0 = 1 + al;
  const b0 = al / a0, a1 = -2 * Math.cos(w) / a0, a2 = (1 - al) / a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  const start = Math.round(p.at * sr), rise = Math.max(1e-4, p.rise ?? 0.001);
  for (let i = start; i < out.length; i++) {
    const t = (i - start) / sr;
    const env = Math.min(1, t / rise) * Math.exp(-t / p.tau);
    if (env < 1e-5 && t > rise) break;
    // Chatter: the valve flutters open and shut, each burst a little weaker.
    const fl = p.flutter ? 0.25 + 0.75 * Math.max(0, Math.sin(TAU * p.flutter * t)) : 1;
    const x = (rnd() * 2 - 1) * env * fl;
    const y = b0 * x - b0 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    out[i]! += y * p.amp * 3;
  }
}

function addPart(out: Float32Array, sr: number, p: Part, rnd: () => number): void {
  if (p.kind === 'noise') { addNoise(out, sr, p, rnd); return; }
  if (p.kind === 'pops') {
    // A blip: a few quick bangs with a falling body, each a little later and weaker.
    const count = p.q ?? 3, gap = p.rise ?? 0.04;
    for (let k = 0; k < count; k++) {
      const jitter = (rnd() - 0.5) * gap * 0.3;
      addNoise(out, sr, { kind: 'noise', at: p.at + k * gap + jitter, amp: p.amp * (1 - 0.22 * k), tau: p.tau, f0: 900 + rnd() * 600, q: 0.7, rise: 0.0005 }, rnd);
      addPart(out, sr, { kind: 'thunk', at: p.at + k * gap + jitter, amp: p.amp * 0.6 * (1 - 0.22 * k), tau: p.tau * 4, f0: p.f0 * 1.3, f1: p.f0 }, rnd);
    }
    return;
  }
  const start = Math.round(p.at * sr);
  let ph = 0;
  for (let i = start; i < out.length; i++) {
    const t = (i - start) / sr;
    const env = Math.exp(-t / p.tau) * Math.min(1, t / 0.0008);
    if (env < 1e-5 && t > 0.01) break;
    const f = p.kind === 'thunk' ? (p.f1 ?? p.f0) + (p.f0 - (p.f1 ?? p.f0)) * Math.exp(-t / (p.tau * 0.6)) : p.f0;
    ph += TAU * f / sr;
    // Thunks get a little second harmonic, so they still read on small speakers.
    const s = p.kind === 'thunk' ? Math.sin(ph) + 0.35 * Math.sin(2 * ph + 0.4) : Math.sin(ph) + 0.4 * Math.sin(2.76 * ph);
    out[i]! += s * env * p.amp;
  }
}

/** Short fades and a peak target, so nothing clicks or clips. */
function finish(chs: Channels, sr: number, peak: number): Channels {
  let pk = 1e-9;
  for (const c of chs) {
    const fade = Math.round(0.02 * sr);
    for (let i = 0; i < fade && i < c.length; i++) c[c.length - 1 - i]! *= i / fade;
    for (const v of c) pk = Math.max(pk, Math.abs(v));
  }
  const g = peak / pk;
  for (const c of chs) for (let i = 0; i < c.length; i++) c[i]! *= g;
  return chs;
}

/** The gear change of one gearbox, up or down. */
export function gearShift(sr: number, kind: ShiftKind, up: boolean, seed: number): Channels {
  const rnd = mulberry32(seed);
  const r = RECIPES[`${kind}_${up ? 'up' : 'dn'}`];
  const out = new Float32Array(Math.round(r.length * sr));
  for (const p of r.parts) addPart(out, sr, p, rnd);
  return finish([out], sr, 0.75);
}

/**
 * Boost ignition: a low thump, a stereo whoosh that opens upwards and a hard
 * exhaust crack, so pressing boost lands like a kick in the back.
 */
export function boostIgnite(sr: number, seed: number): Channels {
  const rnd = mulberry32(seed);
  const n = Math.round(0.9 * sr);
  const chs = [new Float32Array(n), new Float32Array(n)];
  addPart(chs[0]!, sr, { kind: 'thunk', at: 0, amp: 0.9, tau: 0.09, f0: 110, f1: 42 }, rnd);
  chs[1]!.set(chs[0]!);
  for (let c = 0; c < 2; c++) {
    const out = chs[c]!;
    let lp = 0, lp2 = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      // The whoosh rises from 500 Hz to 3 kHz; each side has its own noise, so it is wide.
      const k = 1 - Math.exp(-TAU * (500 + 2500 * Math.min(1, t / 0.35)) / sr);
      lp += ((rnd() * 2 - 1) - lp) * k; lp2 += (lp - lp2) * k;
      const env = Math.min(1, t / 0.05) * Math.exp(-t / 0.28);
      out[i]! += (lp - lp2) * env * 1.6;
    }
    addNoise(out, sr, { kind: 'noise', at: c * 0.0007, amp: 0.5, tau: 0.01, f0: 1800, q: 0.8, rise: 0.0005 }, rnd);
  }
  return finish(chs, sr, 0.8);
}

/** Boost release: the pressure bleeds off as a falling, widening sigh. */
export function boostTail(sr: number, seed: number): Channels {
  const rnd = mulberry32(seed);
  const n = Math.round(0.8 * sr);
  const chs = [new Float32Array(n), new Float32Array(n)];
  for (let c = 0; c < 2; c++) {
    const out = chs[c]!;
    let lp = 0, lp2 = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const k = 1 - Math.exp(-TAU * (2600 * Math.exp(-t / 0.3) + 300) / sr);
      lp += ((rnd() * 2 - 1) - lp) * k; lp2 += (lp - lp2) * k;
      const env = Math.min(1, t / 0.015) * Math.exp(-t / 0.22);
      out[i]! += (lp - lp2) * env;
    }
  }
  return finish(chs, sr, 0.6);
}
