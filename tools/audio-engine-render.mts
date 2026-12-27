/**
 * Offline render of the engine synth for analysis, through the exact class that
 * ships in the AudioWorklet.
 *
 *   node tools/audio-engine-render.mts <outDir> [carId]
 *
 * (tools/audio-voices.mts measures every voice; this one is the detailed V10 check.)
 * Writes sweep.wav (10 s: idle, free rev, full-throttle run through four gears
 * with shift cuts, rev limiter, lift-off with overrun crackle) and probe.wav
 * (steady states), and prints per-probe level, crest factor and spectral
 * centroid, plus the largest sample-to-sample step around each gear shift.
 */
import { mkdirSync } from 'node:fs';
import { EngineCore } from '../src/audio/engine-core.ts';
import { voiceFor } from '../src/audio/voices.ts';
import type { CarId } from '../src/core/cars.ts';
import { writeWav, spectrum, centroid, rmsOf, peakOf, meanOf } from './audio-lib.mts';

const SR = 48000;
const BLOCK = 128;
const outDir = process.argv[2];
if (!outDir) { console.error('usage: node tools/audio-engine-render.mts <outDir>'); process.exit(2); }
mkdirSync(outDir, { recursive: true });

interface Ctl { rpm: number; thr: number; load: number; crackle: number; limiter: number; }
const carId = (process.argv[3] ?? 'sports') as CarId;

function render(seconds: number, control: (t: number) => Ctl, car: CarId = carId, seed = 7): Float32Array {
  const core = new EngineCore(SR, voiceFor(car), seed);
  const n = Math.floor(seconds * SR / BLOCK) * BLOCK;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i += BLOCK) {
    const c = control(i / SR);
    core.setTargets(c.rpm, c.thr, c.load, c.crackle, c.limiter, 30);
    core.render(out, i, BLOCK);
  }
  return out;
}

// A small drivetrain so the sweep looks like a real run.
const ratios = [3.2, 2.2, 1.65, 1.3, 1.08];
const shifts: number[] = [];
function sweepControl(): (t: number) => Ctl {
  let rpm = 950, gear = 0, cut = 0, lastT = 0, crackle = 0;
  return (t: number): Ctl => {
    const dt = t - lastT; lastT = t;
    if (t < 1) return { rpm: 950, thr: 0, load: 0.05, crackle: 0, limiter: 0 };
    if (t < 1.35) { rpm = Math.min(5200, rpm + 13000 * dt); return { rpm, thr: 1, load: 0.9, crackle: 0, limiter: 0 }; }
    if (t < 2) { rpm = Math.max(1100, rpm - 7000 * dt); return { rpm, thr: 0, load: 0, crackle: 0.25, limiter: 0 }; }
    if (t < 8) {
      if (t < 2.05) rpm = 3200;
      if (cut > 0) {
        cut -= dt;
        return { rpm, thr: 0.2, load: 0.04, crackle: 0, limiter: 0 };
      }
      rpm += (5200 / ratios[gear]!) * dt * 1.25;
      if (rpm > 8350 && gear < ratios.length - 1) {
        rpm = 8350 * ratios[gear + 1]! / ratios[gear]!;
        gear++; cut = 0.09; shifts.push(t);
      }
      rpm = Math.min(rpm, 8600);
      return { rpm, thr: 1, load: 1, crackle: 0, limiter: 0 };
    }
    if (t < 8.7) return { rpm: 8550 + 80 * Math.sin(t * 90), thr: 1, load: 1, crackle: 0, limiter: 1 };
    if (t < 8.75) crackle = 1;
    crackle = Math.max(0, crackle - dt * 0.6);
    rpm = Math.max(3500, Math.min(rpm, 8600) - 2600 * dt);
    return { rpm, thr: 0, load: 0, crackle, limiter: 0 };
  };
}

const sweep = render(10, sweepControl());
writeWav(`${outDir}/sweep.wav`, [sweep], SR);

const probes: Array<[number, number]> = [[1500, 0], [1500, 1], [4000, 0], [4000, 1], [7000, 0], [7000, 1], [8400, 0.5], [8400, 1]];
const probeAudio = new Float32Array(probes.length * SR);
console.log('probe rpm load | rmsDb peakDb crest centroidHz');
probes.forEach(([rpm, load], i) => {
  const a = render(1.5, () => ({ rpm, thr: load, load, crackle: 0, limiter: 0 }));
  const seg = a.subarray(Math.floor(0.5 * SR), Math.floor(1.5 * SR));
  probeAudio.set(seg, i * SR);
  const rms = rmsOf(seg), pk = peakOf([seg]);
  let c = 0;
  for (let w = 0; w < 8; w++) c += centroid(spectrum(seg, w * 4096, 4096), SR) / 8;
  console.log(`${rpm} ${load} | ${(20 * Math.log10(rms)).toFixed(1)} ${(20 * Math.log10(pk)).toFixed(1)} ${(pk / rms).toFixed(2)} ${c.toFixed(0)}`);
});
writeWav(`${outDir}/probe.wav`, [probeAudio], SR);

const rivals = render(3, (t) => ({ rpm: 3000 + 1800 * t, thr: 1, load: 1, crackle: 0, limiter: 0 }), 'vintage', 3);
writeWav(`${outDir}/v8.wav`, [rivals], SR);

let worst = 0;
for (const t of shifts) {
  const at = Math.floor(t * SR);
  let maxStep = 0, ref = 0;
  for (let i = at - 2400; i < at + 4800; i++) maxStep = Math.max(maxStep, Math.abs(sweep[i]! - sweep[i - 1]!));
  for (let i = at - 24000; i < at - 2400; i++) ref = Math.max(ref, Math.abs(sweep[i]! - sweep[i - 1]!));
  worst = Math.max(worst, maxStep / ref);
}
console.log(`sweep peak ${(20 * Math.log10(peakOf([sweep]))).toFixed(2)} dBFS, dc ${meanOf(sweep).toExponential(2)}, shifts at ${shifts.map((s) => s.toFixed(2)).join(' ')}, worst step ratio at shift ${worst.toFixed(2)} (<= ~1.5 means no click)`);
