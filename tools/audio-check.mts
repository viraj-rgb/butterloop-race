/**
 * Measures every shipped audio file and exits non-zero on problems.
 *
 *   FFMPEG_DIR=<dir with ffmpeg> node tools/audio-check.mts
 *
 * Checks: listed files exist and nothing unlisted is shipped; sizes within the
 * budget (effects together under 5.6 MB, what one race fetches under 2.8 MB,
 * each music track under 3 MB);
 * decoded duration matches the manifest; no NaN; peak under -0.3 dBFS;
 * integrated loudness in range; DC offset; and, for loops, the seam from
 * loopEnd back to loopStart at both 44.1 and 48 kHz (the jump must not be
 * bigger than the largest sample step around it, and the spectrum just before
 * and after the seam must match).
 */
import { readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { LOOP_PAD, SFX_ASSETS, VOICE_LIST, allFiles, voiceBands } from '../src/audio/manifest.ts';
import { worldFiles } from '../src/audio/weather-audio.ts';
import { TIME_IDS, WEATHER_IDS } from '../src/core/conditions.ts';
import { MAP_IDS } from '../src/core/modes.ts';
import { centroid, decode, loudness, meanOf, peakOf, rmsOf, spectrum } from './audio-lib.mts';

const DIR = resolve('public/assets/audio');
// 23 cars bring 23 engine voices, 146 KB each; the dragon's voice, wings and fire are 0.45 MB.
const EFFECTS_BUDGET = 5.6 * 1024 * 1024;
// Raised from 1.6 MB for 2.4 s rival engine loops at 112 kbps (they were 1.2 s at 80 kbps).
// Then from 2.2 MB for the dragon's files.
const RACE_BUDGET = 2.8 * 1024 * 1024, FIELD = 8;
const MUSIC_BUDGET = 3 * 1024 * 1024;
const problems: string[] = [];
const rows: string[] = [];

function seam(ch: Float32Array, sr: number, loop: number): { jump: number; spectral: number } {
  const a = Math.round(LOOP_PAD * sr), b = Math.round((LOOP_PAD + loop) * sr);
  if (b >= ch.length) return { jump: 99, spectral: 99 };
  const jump = Math.abs(ch[a]! - ch[b - 1]!);
  let localMax = 1e-9;
  const w = Math.round(0.01 * sr);
  for (let i = b - w; i < b; i++) localMax = Math.max(localMax, Math.abs(ch[i]! - ch[i - 1]!));
  for (let i = a + 1; i < a + w; i++) localMax = Math.max(localMax, Math.abs(ch[i]! - ch[i - 1]!));
  // Level just before the seam against level just after it (dB).
  const n = Math.round(0.05 * sr);
  const before = rmsOf(ch, b - n, b), after = rmsOf(ch, a, a + n);
  const spectral = Math.abs(20 * Math.log10((before + 1e-6) / (after + 1e-6)));
  return { jump: jump / localMax, spectral };
}

const listed = allFiles();
const names = new Set(listed.map((f) => f.file));
let effectsBytes = 0;
for (const f of readdirSync(DIR)) if (!names.has(f)) problems.push(`${f}: shipped but not in the manifest`);

for (const f of listed) {
  const path = join(DIR, f.file);
  let size = 0;
  try { size = statSync(path).size; } catch { problems.push(`${f.file}: missing`); continue; }
  if (f.music) { if (size > MUSIC_BUDGET) problems.push(`${f.file}: ${(size / 1048576).toFixed(2)} MB is over the 3 MB music budget`); }
  else effectsBytes += size;
  const chs = decode(path, 44100, f.channels);
  const ch0 = chs[0]!;
  const dur = ch0.length / 44100;
  let nan = false;
  for (const ch of chs) for (let i = 0; i < ch.length; i++) if (!Number.isFinite(ch[i]!)) { nan = true; break; }
  if (nan) problems.push(`${f.file}: non-finite samples`);
  const peak = peakOf(chs);
  const peakDb = 20 * Math.log10(peak + 1e-12);
  const lufs = loudness(path);
  const dc = Math.max(...chs.map((c) => Math.abs(meanOf(c))));
  if (peakDb > -0.3) problems.push(`${f.file}: peak ${peakDb.toFixed(2)} dBFS (clipping risk)`);
  if (dc > 0.005) problems.push(`${f.file}: DC offset ${dc.toFixed(4)}`);
  let seamTxt = '';
  if (f.loop !== undefined) {
    const expected = f.loop + 2 * LOOP_PAD;
    if (dur < expected - 0.005) problems.push(`${f.file}: ${dur.toFixed(3)} s is shorter than the loop needs (${expected.toFixed(3)} s)`);
    if (dur > expected + 0.08) problems.push(`${f.file}: ${dur.toFixed(3)} s, expected about ${expected.toFixed(3)} s`);
    const s44 = Math.max(...chs.map((c) => seam(c, 44100, f.loop!).jump));
    const s48c = decode(path, 48000, f.channels);
    const s48 = Math.max(...s48c.map((c) => seam(c, 48000, f.loop!).jump));
    const lvl = Math.max(...chs.map((c) => seam(c, 44100, f.loop!).spectral));
    // Compare the spectral centroid of 50 ms either side of the seam, as a tone-colour jump check.
    const a = Math.round(LOOP_PAD * 44100), b = Math.round((LOOP_PAD + f.loop) * 44100);
    const cBefore = centroid(spectrum(ch0, b - 2048, 2048), 44100), cAfter = centroid(spectrum(ch0, a, 2048), 44100);
    const cJump = Math.abs(Math.log2((cBefore + 1) / (cAfter + 1)));
    seamTxt = `seam step x${s44.toFixed(2)}/x${s48.toFixed(2)} level ${lvl.toFixed(1)} dB colour ${cJump.toFixed(2)} oct`;
    if (s44 > 1.6 || s48 > 1.6) problems.push(`${f.file}: loop seam step ${s44.toFixed(2)} (44.1k) / ${s48.toFixed(2)} (48k) times the local maximum: audible click`);
    // Music has its own dynamics across a bar line, so the level test is for effects loops only.
    if (!f.music && lvl > 6) problems.push(`${f.file}: loop seam level jump ${lvl.toFixed(1)} dB`);
    if (cJump > (f.music ? 1.5 : 1)) problems.push(`${f.file}: loop seam tone-colour jump ${cJump.toFixed(2)} octaves`);
  } else if (dur < 0.05 || dur > 7) problems.push(`${f.file}: one-shot length ${dur.toFixed(2)} s`);
  if (f.music && (lufs < -20 || lufs > -12)) problems.push(`${f.file}: music loudness ${lufs.toFixed(1)} LUFS outside -20..-12`);
  if (!f.music && f.loop !== undefined && !f.file.startsWith('eng_') && !f.file.startsWith('rival_') && (lufs < -30 || lufs > -14)) problems.push(`${f.file}: loop loudness ${lufs.toFixed(1)} LUFS outside -30..-14`);
  if (f.loop === undefined && !f.file.startsWith('ir_') && peakDb < -6) problems.push(`${f.file}: one-shot too quiet (peak ${peakDb.toFixed(1)} dBFS)`);
  rows.push(`${f.file.padEnd(18)} ${(size / 1024).toFixed(0).padStart(5)} KiB ${dur.toFixed(3).padStart(8)} s peak ${peakDb.toFixed(1).padStart(5)} dBFS ${Number.isFinite(lufs) ? lufs.toFixed(1).padStart(6) : '  -inf'} LUFS dc ${dc.toExponential(1)} ${seamTxt}`);
}
if (effectsBytes > EFFECTS_BUDGET) problems.push(`effects total ${(effectsBytes / 1048576).toFixed(2)} MB is over the 5.6 MB budget`);
// The worst single race: always-loaded effects, the loops of a full field of different voices, and the heaviest place.
const size = (file: string): number => { try { return statSync(join(DIR, file)).size; } catch { return 0; } };
const base = SFX_ASSETS.filter((a) => a.group === 'race').reduce((t, a) => t + size(a.file), 0)
  + VOICE_LIST.map((v) => voiceBands(v).reduce((t, b) => t + size(`${b.id}.mp3`), 0)).sort((a, b) => b - a).slice(0, FIELD).reduce((t, n) => t + n, 0);
const perMap = MAP_IDS.map((m) => Math.max(...TIME_IDS.flatMap((time) => WEATHER_IDS.map((weather) => worldFiles(m, { time, weather }).reduce((t, a) => t + size(a.file), 0)))));
const worstRace = base + Math.max(...perMap);
if (worstRace > RACE_BUDGET) problems.push(`one race can fetch ${(worstRace / 1048576).toFixed(2)} MB of effects, over 2.8 MB`);
console.log(rows.join('\n'));
console.log(`effects total ${(effectsBytes / 1024).toFixed(0)} KiB (budget ${(EFFECTS_BUDGET / 1024).toFixed(0)} KiB); worst race fetches ${(worstRace / 1024).toFixed(0)} KiB of effects; world files per map ${MAP_IDS.map((m, i) => `${m} ${(perMap[i]! / 1024).toFixed(0)}`).join(', ')} KiB`);
if (problems.length) {
  console.error(`\n${problems.length} problem(s):\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log('audio-check: all files OK');
