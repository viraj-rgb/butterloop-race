/**
 * Builds public/assets/audio/ from the raw downloads and the engine synth.
 *
 *   FFMPEG_DIR=<dir with ffmpeg> node tools/audio-build.mts <rawDir> [id...]
 *   FFMPEG_DIR=<dir with ffmpeg> node tools/audio-build.mts --engines [id...]   (engine loops only, no downloads needed)
 *   FFMPEG_DIR=<dir with ffmpeg> node tools/audio-build.mts --world [id...]   (synthesised ambience, weather, horns, smashes, hall)
 *
 * <rawDir> holds the untouched downloads listed in CREDITS-audio.md (they are
 * not committed): fs/fs_<freesound id>.mp3 (Freesound HQ previews) and
 * music/<OpenGameArt file>. Every step is deterministic: cut, mono or stereo,
 * crossfade into a seamless loop where needed, normalise, wrap with LOOP_PAD
 * of periodic material on both sides (gapless whatever the mp3 decoder
 * delay), encode mp3. Engine loops are rendered offline by the same EngineCore
 * class that runs in the AudioWorklet.
 */
import { mkdirSync, rmSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { EngineCore } from '../src/audio/engine-core.ts';
import type { EngineVoiceParams } from '../src/audio/engine-core.ts';
import { ENGINE_LOOP, LOOP_PAD, MENU_TRACK, PLAYER_BANDS, RACE_TRACKS, VOICE_LIST, voiceBands, voiceCar } from '../src/audio/manifest.ts';
import type { EngineBand } from '../src/audio/manifest.ts';
import { voiceFor } from '../src/audio/voices.ts';
import { WORLD_ASSETS } from '../src/audio/manifest.ts';
import * as dragon from './dragon-voice.mts';
import * as world from '../src/audio/synth-world.ts';
import * as ev from '../src/audio/synth-events.ts';
import * as weather from '../src/audio/synth-weather.ts';
import { decode, loudness, peakOf, runFfmpeg, writeWav } from './audio-lib.mts';

const SR = 44100;
const raw = process.argv[2];
if (!raw) { console.error('usage: node tools/audio-build.mts <rawDir> [id...] | --engines'); process.exit(2); }
const enginesOnly = raw === '--engines';
const worldOnly = raw === '--world';
const OUT = resolve('public/assets/audio');
mkdirSync(OUT, { recursive: true });
const TMP = join(tmpdir(), `dp-audio-build-${process.pid}`);
mkdirSync(TMP, { recursive: true });

interface Spec {
  id: string; src: string; start: number;
  /** Loop period (s), or one-shot length when `oneShot`. */
  length: number;
  oneShot?: boolean;
  channels: 1 | 2;
  /** Target integrated loudness, or 'peak' to peak-normalise one-shots. */
  lufs: number | 'peak';
  xfade?: number;
  fadeOut?: number;
  /** For music the source is already one exact loop period: no crossfade. */
  exactLoop?: boolean;
  kbps: number;
}

const SPECS: Spec[] = [
  { id: 'tyre_squeal', src: 'fs/fs_614627.mp3', start: 3.75, length: 2, channels: 1, lufs: -20, xfade: 0.3, kbps: 96 },
  { id: 'tyre_scrub', src: 'fs/fs_850041.mp3', start: 4.5, length: 3, channels: 1, lufs: -20, xfade: 0.4, kbps: 96 },
  { id: 'gravel', src: 'fs/fs_251661.mp3', start: 2, length: 3, channels: 1, lufs: -20, xfade: 0.4, kbps: 96 },
  { id: 'scrape', src: 'fs/fs_534853.mp3', start: 1, length: 3, channels: 1, lufs: -20, xfade: 0.4, kbps: 96 },
  { id: 'impact_1', src: 'fs/fs_807438.mp3', start: 0, length: 0.6, oneShot: true, channels: 1, lufs: 'peak', fadeOut: 0.05, kbps: 112 },
  { id: 'impact_2', src: 'fs/fs_151624.mp3', start: 0, length: 0.54, oneShot: true, channels: 1, lufs: 'peak', fadeOut: 0.05, kbps: 112 },
  { id: 'impact_3', src: 'fs/fs_237375.mp3', start: 0, length: 1.6, oneShot: true, channels: 1, lufs: 'peak', fadeOut: 0.5, kbps: 112 },
  { id: 'amb_crowd', src: 'fs/fs_868982.mp3', start: 20, length: 12, channels: 2, lufs: -24, xfade: 1, kbps: 96 },
  { id: 'amb_birds', src: 'fs/fs_826326.mp3', start: 10, length: 12, channels: 2, lufs: -24, xfade: 1, kbps: 96 },
  { id: 'amb_water', src: 'fs/fs_568819.mp3', start: 10, length: 10, channels: 2, lufs: -24, xfade: 1, kbps: 96 },
];

const MUSIC_SRC: Record<string, string> = {
  music_menu: 'music/a_chill_fever.mp3',
  music_race_1: 'music/pure_raceway_bpm160_0.ogg',
  music_race_2: 'music/darkness_road_remake_bpm165_0.ogg',
  music_race_3: 'music/neon_sign_circuit_bpm145.flac',
};
for (const t of [MENU_TRACK, ...RACE_TRACKS]) {
  // The menu mp3 still carries the LAME encoder delay (1105 samples); the others are exact.
  SPECS.push({ id: t.id, src: MUSIC_SRC[t.id]!, start: t.id === 'music_menu' ? 1105 / SR : 0, length: t.loop, channels: 2, lufs: -16, exactLoop: true, kbps: 128 });
}

const PEAK_LIMIT = 0.85; // -1.4 dBFS before encoding; mp3 overshoot stays under -0.5 dBFS.

/** Seamless loop of n samples from at least n + f samples: the tail is blended into the head. */
function crossfadeLoop(x: Float32Array, n: number, f: number, equalPower: boolean): Float32Array {
  const y = x.slice(0, n);
  for (let i = 0; i < f; i++) {
    const t = i / f;
    const a = equalPower ? Math.sin(t * Math.PI / 2) : t;
    const b = equalPower ? Math.cos(t * Math.PI / 2) : 1 - t;
    y[i] = x[i]! * a + x[n + i]! * b;
  }
  return y;
}

/** One period plus LOOP_PAD of wrapped material on each side. */
function wrapPad(y: Float32Array): Float32Array {
  const n = y.length, p = Math.round(LOOP_PAD * SR);
  const out = new Float32Array(n + 2 * p);
  for (let i = 0; i < out.length; i++) out[i] = y[((i - p) % n + n) % n]!;
  return out;
}

function encode(id: string, chs: Float32Array[], kbps: number): void {
  const wav = join(TMP, `${id}.wav`);
  writeWav(wav, chs, SR);
  runFfmpeg(['-i', wav, '-c:a', 'libmp3lame', '-b:a', `${kbps}k`, '-ar', String(SR), join(OUT, `${id}.mp3`)]);
}

function gainAll(chs: Float32Array[], g: number): void {
  for (const ch of chs) for (let i = 0; i < ch.length; i++) ch[i]! *= g;
}

function buildSpec(s: Spec): void {
  const src = join(raw!, s.src);
  const all = decode(src, SR, s.channels);
  const a = Math.round(s.start * SR);
  const n = Math.round(s.length * SR);
  const f = Math.round((s.xfade ?? 0) * SR);
  let chs: Float32Array[];
  if (s.oneShot) {
    chs = all.map((ch) => ch.slice(a, a + n));
    const fo = Math.round((s.fadeOut ?? 0.02) * SR);
    for (const ch of chs) {
      for (let i = 0; i < Math.min(fo, ch.length); i++) ch[ch.length - 1 - i]! *= i / fo;
      for (let i = 0; i < Math.min(32, ch.length); i++) ch[i]! *= i / 32;
    }
  } else if (s.exactLoop) {
    chs = all.map((ch) => {
      const y = new Float32Array(n);
      y.set(ch.subarray(a, Math.min(a + n, ch.length)));
      // 8 ms blend across the seam hides any tiny step the composer left.
      const b = Math.round(0.008 * SR);
      const jump = y[0]! - y[n - 1]!;
      for (let i = 0; i < b; i++) y[n - b + i]! += jump * (i / b) * 0.5;
      for (let i = 0; i < b; i++) y[i]! -= jump * (1 - i / b) * 0.5;
      return wrapPad(y);
    });
  } else {
    chs = all.map((ch) => wrapPad(crossfadeLoop(ch.subarray(a), n, f, true)));
  }
  // Remove DC (whole periods, so subtracting the mean keeps the loop seamless).
  for (const ch of chs) { let m = 0; for (let i = 0; i < ch.length; i++) m += ch[i]!; m /= ch.length; for (let i = 0; i < ch.length; i++) ch[i]! -= m; }
  // Normalise.
  const tmp = join(TMP, `${s.id}-measure.wav`);
  if (s.lufs === 'peak') {
    gainAll(chs, PEAK_LIMIT / Math.max(1e-6, peakOf(chs)));
  } else {
    writeWav(tmp, chs.map((c) => Float32Array.from(c, (v) => v * 0.5)), SR);
    const measured = loudness(tmp) + 6.02;
    let g = Math.pow(10, (s.lufs - measured) / 20);
    const pk = peakOf(chs) * g;
    if (pk > PEAK_LIMIT) g *= PEAK_LIMIT / pk;
    gainAll(chs, g);
  }
  encode(s.id, chs, s.kbps);
}

function renderBand(b: EngineBand, voice: EngineVoiceParams, seed: number): Float32Array {
  const core = new EngineCore(SR, voice, seed);
  const n = Math.round(ENGINE_LOOP * SR), f = Math.round(0.15 * SR), settle = Math.round(1 * SR);
  const total = settle + n + f;
  const out = new Float32Array(total);
  for (let i = 0; i < total; i += 128) {
    // Rivals are heard at a steady road speed, so gear whine and harvest sit at one pitch.
    core.setTargets(b.rpm, b.load, b.load, 0, 0, 30);
    core.render(out, i, Math.min(128, total - i));
  }
  // Linear crossfade: the periodic part is phase-aligned (whole cycles), so it adds coherently.
  return wrapPad(crossfadeLoop(out.subarray(settle), n, f, false));
}

/**
 * Random bangs (anti-lag, crackle) can land right at a loop seam, so a few seeds
 * are tried and the one whose level matches best across the seam is kept.
 */
function bestSeam(b: EngineBand, voice: EngineVoiceParams, seed: number): Float32Array {
  const a = Math.round(LOOP_PAD * SR), e = Math.round((LOOP_PAD + ENGINE_LOOP) * SR), w = Math.round(0.05 * SR);
  const rms = (x: Float32Array, from: number, to: number): number => { let s2 = 0; for (let i = from; i < to; i++) s2 += x[i]! * x[i]!; return Math.sqrt(s2 / (to - from)) + 1e-9; };
  let best = renderBand(b, voice, seed), bestJump = Infinity;
  for (let k = 0; k < 6; k++) {
    const x = k === 0 ? best : renderBand(b, voice, seed + 10 * k);
    const jump = Math.abs(20 * Math.log10(rms(x, e - w, e) / rms(x, a, a + w)));
    if (jump < bestJump) { best = x; bestJump = jump; }
    if (jump < 0.5) break;
  }
  return best;
}

/** Synthesised world sounds, all made for this game (no recordings). */
const WORLD_SYNTH: Record<string, (sr: number) => Float32Array[]> = {
  amb_rain: (sr) => world.rainLoop(sr, 3, 8), amb_harbour: (sr) => world.harbourHum(sr, 4, 6), amb_pa: (sr) => world.paMurmur(sr, 5, 10),
  amb_breeze: (sr) => world.windLoop(sr, 6, 8, 0.4, 0), amb_desertWind: (sr) => world.windLoop(sr, 7, 10, 0.8, 0.5), amb_insects: (sr) => world.insectsLoop(sr, 8, 6),
  shipHorn: (sr) => world.shipHorn(sr, 8), stadiumHorn: (sr) => world.stadiumHorn(sr, 4), hall: (sr) => world.hallImpulse(sr, 31),
  amb_rainCar: (sr) => weather.rainOnCar(sr, 5), thunder_1: (sr) => weather.thunder(sr, 11), thunder_2: (sr) => weather.thunder(sr, 29),
  dragon_roar1: dragon.roarProud, dragon_roar2: dragon.roarAngry, dragon_roar3: dragon.roarDeep, dragon_growl1: (sr) => dragon.growl(sr, 5, 62), dragon_growl2: (sr) => dragon.growl(sr, 29, 78),
  dragon_wing1: (sr) => dragon.wing(sr, 3), dragon_wing2: (sr) => dragon.wing(sr, 17), dragon_breath: dragon.breath, dragon_fire: dragon.fire, dragon_ignite: dragon.ignite,
  smash_crunch: (sr) => ev.smash(sr, 101, 'crunch'), smash_glass: (sr) => ev.smash(sr, 202, 'glass'), smash_burst: (sr) => ev.smash(sr, 303, 'burst'),
};

function buildWorld(): void {
  const ids = process.argv.slice(3);
  for (const a of WORLD_ASSETS) {
    if (ids.length && !ids.includes(a.id)) continue;
    const chs = WORLD_SYNTH[a.id]!(SR);
    if (a.loop !== undefined) {
      // Ambience to -24 LUFS like the recorded beds; the generator already made one seamless period.
      const tmp = join(TMP, `${a.id}-measure.wav`);
      writeWav(tmp, chs.map((c) => Float32Array.from(c, (v) => v * 0.5)), SR);
      let g = Math.pow(10, ((a.id === 'dragon_fire' ? -15 : a.id === 'dragon_breath' ? -20 : -24) - (loudness(tmp) + 6.02)) / 20);
      const pk = peakOf(chs) * g;
      if (pk > PEAK_LIMIT) g *= PEAK_LIMIT / pk;
      gainAll(chs, g);
      const padded = chs.map((c) => wrapPad(c));
      runEncode(a.file, padded, a.id === 'dragon_fire' ? 112 : a.channels === 2 ? 80 : 64);
    } else {
      // Saturated tones overshoot in mp3, so one-shots stop a little lower.
      if (a.id !== 'hall') gainAll(chs, (a.id === 'dragon_ignite' ? 0.52 : 0.72) / Math.max(1e-6, peakOf(chs)));
      runEncode(a.file, chs, a.id === 'hall' || a.id.startsWith('dragon_') ? 96 : 80);
    }
    console.log(`made ${a.file}`);
  }
}

function runEncode(file: string, chs: Float32Array[], kbps: number): void {
  const wav = join(TMP, `${file}.wav`);
  writeWav(wav, chs, SR);
  runFfmpeg(['-i', wav, '-c:a', 'libmp3lame', '-b:a', `${kbps}k`, '-ar', String(SR), join(OUT, file)]);
}

const only = worldOnly ? [] : process.argv.slice(3);
const want = (id: string): boolean => only.length === 0 || only.includes(id);
if (worldOnly) { buildWorld(); rmSync(TMP, { recursive: true, force: true }); process.exit(0); }
if (!enginesOnly) for (const s of SPECS) if (want(s.id)) { buildSpec(s); console.log(`built ${s.id}`); }
// The player bands are only the no-worklet fallback, so they stay lighter than the rival voices.
for (const b of PLAYER_BANDS) if (want(b.id)) { encode(b.id, [renderBand(b, voiceFor('sports'), 7)], 80); console.log(`baked ${b.id}`); }
for (const v of VOICE_LIST) {
  const voice = voiceFor(voiceCar(v));
  voiceBands(v).forEach((b, i) => { if (want(b.id)) { encode(b.id, [bestSeam(b, voice, 3 + i)], 112); console.log(`baked ${b.id} at ${b.rpm} rpm`); } });
}
rmSync(TMP, { recursive: true, force: true });
let total = 0;
for (const s of [...SPECS.map((x) => x.id), ...PLAYER_BANDS.map((b) => b.id), ...VOICE_LIST.flatMap((v) => voiceBands(v).map((b) => b.id))]) {
  try { total += statSync(join(OUT, `${s}.mp3`)).size; } catch { /* not built */ }
}
console.log(`total ${(total / 1024).toFixed(0)} KiB in ${OUT}`);
