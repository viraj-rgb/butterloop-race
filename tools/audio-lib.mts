/** Shared helpers for the audio tools: WAV I/O, ffmpeg decode, simple measurements. */
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

export function writeWav(path: string, channels: Float32Array[], sampleRate: number): void {
  const nch = channels.length;
  const len = channels[0]!.length;
  const buf = Buffer.alloc(44 + len * nch * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + len * nch * 2, 4); buf.write('WAVE', 8);
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(nch, 22);
  buf.writeUInt32LE(sampleRate, 24); buf.writeUInt32LE(sampleRate * nch * 2, 28); buf.writeUInt16LE(nch * 2, 32);
  buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(len * nch * 2, 40);
  let o = 44;
  for (let i = 0; i < len; i++) {
    for (let c = 0; c < nch; c++) {
      const v = Math.max(-1, Math.min(1, channels[c]![i]!));
      buf.writeInt16LE(Math.round(v * 32767), o); o += 2;
    }
  }
  writeFileSync(path, buf);
}

export function ffmpegBin(name: 'ffmpeg' | 'ffprobe'): string {
  const dir = process.env.FFMPEG_DIR;
  return dir ? `${dir.replace(/[\\/]$/, '')}/${name}` : name;
}

/** Decode any file to interleaved float32 at the given rate. */
export function decode(path: string, sampleRate: number, channels: number): Float32Array[] {
  const r = spawnSync(ffmpegBin('ffmpeg'), ['-v', 'error', '-i', path, '-f', 'f32le', '-acodec', 'pcm_f32le', '-ac', String(channels), '-ar', String(sampleRate), '-'], { maxBuffer: 1 << 30 });
  if (r.status !== 0) throw new Error(`ffmpeg failed on ${path}: ${r.stderr?.toString()}`);
  const all = new Float32Array(r.stdout.buffer, r.stdout.byteOffset, r.stdout.byteLength / 4);
  const n = Math.floor(all.length / channels);
  const out: Float32Array[] = [];
  for (let c = 0; c < channels; c++) {
    const ch = new Float32Array(n);
    for (let i = 0; i < n; i++) ch[i] = all[i * channels + c]!;
    out.push(ch);
  }
  return out;
}

export function runFfmpeg(args: string[]): void {
  const r = spawnSync(ffmpegBin('ffmpeg'), ['-v', 'error', '-y', ...args], { maxBuffer: 1 << 28 });
  if (r.status !== 0) throw new Error(`ffmpeg ${args.join(' ')} failed: ${r.stderr?.toString()}`);
}

/** Integrated loudness (LUFS) via ffmpeg's ebur128 filter. */
export function loudness(path: string): number {
  const r = spawnSync(ffmpegBin('ffmpeg'), ['-hide_banner', '-nostats', '-i', path, '-af', 'ebur128', '-f', 'null', '-'], { maxBuffer: 1 << 28 });
  // The summary at the end repeats "I: <value> LUFS"; take the last one.
  const all = [...r.stderr.toString().matchAll(/I:\s+(-?[\d.]+|-inf) LUFS/g)];
  const last = all[all.length - 1];
  return last && last[1] !== '-inf' ? Number(last[1]) : -Infinity;
}

export function peakOf(chs: Float32Array[]): number {
  let p = 0;
  for (const ch of chs) for (let i = 0; i < ch.length; i++) { const a = Math.abs(ch[i]!); if (a > p) p = a; }
  return p;
}

export function rmsOf(ch: Float32Array, from = 0, to = ch.length): number {
  let s = 0;
  for (let i = from; i < to; i++) s += ch[i]! * ch[i]!;
  return Math.sqrt(s / Math.max(1, to - from));
}

export function meanOf(ch: Float32Array): number {
  let s = 0;
  for (let i = 0; i < ch.length; i++) s += ch[i]!;
  return s / Math.max(1, ch.length);
}

/**
 * Loop seam discontinuity: the jump from the sample before loopEnd to the
 * sample at loopStart, relative to the typical sample-to-sample step near the
 * seam. Around 1 means seamless; large values mean a click.
 */
export function seamRatio(ch: Float32Array, loopStart: number, loopEnd: number): number {
  const a = Math.max(1, Math.round(loopStart)), b = Math.min(ch.length - 1, Math.round(loopEnd));
  const jump = Math.abs(ch[a]! - ch[b - 1]!);
  let sum = 0, n = 0;
  for (let i = Math.max(1, b - 64); i < b; i++) { sum += Math.abs(ch[i]! - ch[i - 1]!); n++; }
  for (let i = a + 1; i < Math.min(ch.length, a + 64); i++) { sum += Math.abs(ch[i]! - ch[i - 1]!); n++; }
  const typical = sum / Math.max(1, n);
  return typical < 1e-6 ? (jump < 1e-4 ? 1 : 99) : jump / typical;
}

/** Magnitude spectrum of a window (Hann), naive radix-2 FFT. */
export function spectrum(x: Float32Array, from: number, size: number): Float64Array {
  const re = new Float64Array(size), im = new Float64Array(size);
  for (let i = 0; i < size; i++) re[i] = (x[from + i] ?? 0) * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / (size - 1)));
  for (let i = 1, j = 0; i < size; i++) {
    let bit = size >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j]!, re[i]!]; [im[i], im[j]] = [im[j]!, im[i]!]; }
  }
  for (let len = 2; len <= size; len <<= 1) {
    const ang = -2 * Math.PI / len;
    for (let i = 0; i < size; i += len) {
      for (let k = 0; k < len / 2; k++) {
        const wr = Math.cos(ang * k), wi = Math.sin(ang * k);
        const ur = re[i + k]!, ui = im[i + k]!;
        const vr = re[i + k + len / 2]! * wr - im[i + k + len / 2]! * wi;
        const vi = re[i + k + len / 2]! * wi + im[i + k + len / 2]! * wr;
        re[i + k] = ur + vr; im[i + k] = ui + vi;
        re[i + k + len / 2] = ur - vr; im[i + k + len / 2] = ui - vi;
      }
    }
  }
  const mag = new Float64Array(size / 2);
  for (let i = 0; i < size / 2; i++) mag[i] = Math.hypot(re[i]!, im[i]!);
  return mag;
}

export function centroid(mag: Float64Array, sampleRate: number): number {
  const df = sampleRate / (mag.length * 2);
  let num = 0, den = 0;
  for (let i = 1; i < mag.length; i++) { num += mag[i]! * i * df; den += mag[i]!; }
  return den > 0 ? num / den : 0;
}

export interface EngineCtl { rpm: number; thr: number; load: number; crackle: number; limiter: number; speed: number }

/** Offline render through the shipped EngineCore, in 128-sample blocks like a worklet. */
export async function renderEngine(voice: import('../src/audio/engine-core.ts').EngineVoiceParams, sampleRate: number, seconds: number, control: (t: number) => EngineCtl, seed = 7): Promise<Float32Array> {
  const { EngineCore } = await import('../src/audio/engine-core.ts');
  const core = new EngineCore(sampleRate, voice, seed);
  const n = Math.floor(seconds * sampleRate / 128) * 128;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i += 128) {
    const c = control(i / sampleRate);
    core.setTargets(c.rpm, c.thr, c.load, c.crackle, c.limiter, c.speed);
    core.render(out, i, 128);
  }
  return out;
}

/** Grey-scale log spectrogram as a PNG (low frequencies at the bottom). */
export async function spectrogramPng(path: string, x: Float32Array, sampleRate: number, maxHz = 8000, width = 900, height = 360): Promise<void> {
  const sharp = (await import('sharp')).default;
  const size = 4096;
  const bins = Math.floor(maxHz / (sampleRate / size));
  const img = Buffer.alloc(width * height);
  const hop = Math.max(1, Math.floor((x.length - size) / width));
  for (let col = 0; col < width; col++) {
    const mag = spectrum(x, col * hop, size);
    for (let row = 0; row < height; row++) {
      // Log frequency axis from 30 Hz to maxHz.
      const f = 40 * Math.pow(maxHz / 40, row / (height - 1));
      const b = Math.min(bins, Math.round(f / (sampleRate / size)));
      const db = 20 * Math.log10(mag[b]! + 1e-9);
      img[(height - 1 - row) * width + col] = Math.max(0, Math.min(255, Math.round((db + 40) * 3)));
    }
  }
  await sharp(img, { raw: { width, height, channels: 1 } }).png().toFile(path);
}
