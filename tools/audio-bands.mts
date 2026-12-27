/**
 * Compares rendered WAVs band by band: where the energy sits, how much lies above
 * the half-rate core's Nyquist (images and aliasing), and the biggest sample step.
 *
 *   FFMPEG_DIR=<dir> node tools/audio-bands.mts <dirA> <dirB> <name...>
 */
import { decode, spectrum } from './audio-lib.mts';

const SR = 48000, N = 4096;
const EDGES = [0, 150, 900, 4000, 12500, 24000];
const [dirA, dirB, ...names] = process.argv.slice(2);
if (!dirA || !dirB || names.length === 0) { console.error('usage: node tools/audio-bands.mts <dirA> <dirB> <name...>'); process.exit(2); }

function bands(path: string): { db: number[]; step: number } {
  const x = decode(path, SR, 1)[0]!;
  const e = new Array<number>(EDGES.length - 1).fill(0);
  let frames = 0;
  for (let at = 0; at + N <= x.length; at += N) {
    const mag = spectrum(x, at, N);
    for (let k = 1; k < mag.length; k++) {
      const hz = k * SR / N;
      const b = EDGES.findIndex((edge, i) => hz >= edge && hz < EDGES[i + 1]!);
      if (b >= 0) e[b]! += mag[k]! * mag[k]!;
    }
    frames++;
  }
  const total = e.reduce((a, v) => a + v, 0) || 1e-30;
  let step = 0;
  for (let i = 1; i < x.length; i++) step = Math.max(step, Math.abs(x[i]! - x[i - 1]!));
  return { db: e.map((v) => 10 * Math.log10(v / total + 1e-30)), step: frames > 0 ? step : 0 };
}

console.log(`file            band share dB: <150 | 150-900 | 0.9-4k | 4-12.5k | >12.5k   (A -> B)`);
for (const n of names) {
  const a = bands(`${dirA}/${n}.wav`), b = bands(`${dirB}/${n}.wav`);
  const cells = a.db.map((v, i) => `${v.toFixed(1)}>${b.db[i]!.toFixed(1)}`).join(' | ');
  console.log(`${n.padEnd(16)} ${cells}  step ${a.step.toFixed(3)}>${b.step.toFixed(3)}`);
}
