/**
 * Renders and measures every engine voice through the shipped EngineCore.
 *
 *   FFMPEG_DIR=<dir with ffmpeg> node tools/audio-voices.mts <outDir> [carId...]
 *
 * Per car: cost in ns per sample, steady probes (idle, cruise, full, overrun)
 * with level, crest factor, spectral centroid and integrated loudness, the
 * firing-frequency check (rpm x cylinders / 120), a 12 s drive (start, idle,
 * blip, run through every gear, limiter, lift-off crackle) as WAV and as a
 * spectrogram PNG, and the spectral distance between voices.
 */
import { mkdirSync } from 'node:fs';
import { CARS, CAR_IDS } from '../src/core/cars.ts';
import type { CarId } from '../src/core/cars.ts';
import { EngineCore } from '../src/audio/engine-core.ts';
import { firingHz, voiceFor } from '../src/audio/voices.ts';
import { centroid, loudness, peakOf, renderEngine, rmsOf, spectrogramPng, spectrum, writeWav } from './audio-lib.mts';
import type { EngineCtl } from './audio-lib.mts';

const SR = 48000;
const outDir = process.argv[2];
if (!outDir) { console.error('usage: node tools/audio-voices.mts <outDir> [carId...]'); process.exit(2); }
mkdirSync(outDir, { recursive: true });
const cars = (process.argv.length > 3 ? process.argv.slice(3) : CAR_IDS) as CarId[];

const steady = (rpm: number, load: number, speed: number, crackle = 0): ((t: number) => EngineCtl) => () => ({ rpm, thr: load, load, crackle, limiter: 0, speed });

function bench(car: CarId): number {
  const core = new EngineCore(SR, voiceFor(car), 3);
  const out = new Float32Array(128);
  const v = voiceFor(car), rpm = v.idleRpm + 0.85 * (v.redlineRpm - v.idleRpm);
  for (let i = 0; i < 3000; i++) { core.setTargets(rpm, 1, 1, 0.3, 0, 50); core.render(out, 0, 128); }
  const blocks = Math.round(SR * 4 / 128);
  const t0 = process.hrtime.bigint();
  for (let i = 0; i < blocks; i++) { core.setTargets(rpm, 1, 1, 0.3, 0, 50); core.render(out, 0, 128); }
  return Number(process.hrtime.bigint() - t0) / (blocks * 128);
}

/** A drive: cranking, catch, idle, a blip, full throttle through every gear, limiter, lift-off. */
function drive(car: CarId): (t: number) => EngineCtl {
  const def = CARS[car], v = voiceFor(car);
  const idle = def.idleRpm, red = def.redlineRpm, gears = def.gears;
  const ratios = Array.from({ length: gears }, (_, g) => 3.4 * Math.pow(0.78, g));
  let rpm = idle, gear = 0, cut = 0, last = 0, crackle = 0, speed = 0;
  return (t: number): EngineCtl => {
    const dt = t - last; last = t;
    if (t < 0.5) return { rpm: idle * 0.28, thr: 0.1, load: 0.1, crackle: 0, limiter: 0, speed: 0 };
    if (t < 0.8) { rpm = idle * (1 + 1.2 * Math.sin(Math.PI * (t - 0.5) / 0.3)); return { rpm, thr: 0.4, load: 0.4, crackle: 0, limiter: 0, speed: 0 }; }
    if (t < 2.5) return { rpm: idle, thr: 0, load: 0.04, crackle: 0, limiter: 0, speed: 0 };
    if (t < 2.85) { rpm = Math.min(idle + 0.6 * (red - idle), rpm + (red - idle) * 2.2 * dt); return { rpm, thr: 1, load: 0.9, crackle: 0, limiter: 0, speed: 0 }; }
    if (t < 3.6) { rpm = Math.max(idle, rpm - (red - idle) * 1.2 * dt); return { rpm, thr: 0, load: 0, crackle: t < 2.9 ? 0.7 : crackle, limiter: 0, speed: 0 }; }
    if (t < 10) {
      if (t < 3.65) rpm = idle + 0.35 * (red - idle);
      speed = Math.min(def.topSpeed, speed + 9 * dt / (1 + gear * 0.4));
      if (cut > 0) { cut -= dt; return { rpm, thr: 1, load: v.shiftCut, crackle: 0, limiter: 0, speed }; }
      rpm += ((red - idle) * 0.9 / ratios[gear]!) * dt;
      if (rpm > red - 150 && gear < gears - 1) { rpm = (red - 150) * ratios[gear + 1]! / ratios[gear]!; gear++; cut = 0.09; }
      rpm = Math.min(rpm, red);
      return { rpm, thr: 1, load: 1, crackle: 0, limiter: 0, speed };
    }
    if (t < 10.8) return { rpm: red - 60 + 70 * Math.sin(t * 90), thr: 1, load: 1, crackle: 0, limiter: 1, speed };
    if (t < 10.85) crackle = 1;
    crackle = Math.max(0, crackle - dt * 0.6);
    rpm = Math.max(idle + 0.3 * (red - idle), Math.min(rpm, red) - (red - idle) * 0.3 * dt);
    return { rpm, thr: 0, load: 0, crackle, limiter: 0, speed };
  };
}

function bandsDb(x: Float32Array): number[] {
  // Third-octave bands from 31.5 Hz to 12.5 kHz, averaged over 6 windows.
  const size = 8192, df = SR / size;
  const acc = new Float64Array(size / 2);
  for (let w = 0; w < 6; w++) { const m = spectrum(x, w * size, size); for (let i = 0; i < m.length; i++) acc[i]! += m[i]! * m[i]!; }
  const out: number[] = [];
  for (let k = 0; k < 27; k++) {
    const fc = 31.5 * Math.pow(2, k / 3), lo = Math.floor(fc / Math.pow(2, 1 / 6) / df), hi = Math.ceil(fc * Math.pow(2, 1 / 6) / df);
    let e = 0; for (let i = lo; i <= hi && i < acc.length; i++) e += acc[i]!;
    out.push(10 * Math.log10(e + 1e-12));
  }
  const mean = out.reduce((a, b) => a + b, 0) / out.length;
  return out.map((d) => d - mean);
}

const shapes = new Map<CarId, number[]>();
const loud = new Map<string, number>();
const rows: string[] = [];
for (const car of cars) {
  const v = voiceFor(car), span = v.redlineRpm - v.idleRpm;
  const ns = bench(car);
  const probes: Array<[string, number, number, number, number]> = [
    ['idle', v.idleRpm, 0.04, 0, 0], ['cruise', v.idleRpm + 0.45 * span, 0.35, 30, 0], ['full', v.idleRpm + 0.85 * span, 1, 50, 0], ['overrun', v.idleRpm + 0.7 * span, 0, 40, 0.7],
  ];
  const parts: string[] = [];
  for (const [name, rpm, load, speed, crackle] of probes) {
    const a = await renderEngine(v, SR, 4.5, steady(rpm, load, speed, crackle));
    const seg = a.subarray(Math.floor(0.5 * SR));
    const rms = rmsOf(seg), pk = peakOf([seg]);
    let c = 0; for (let w = 0; w < 8; w++) c += centroid(spectrum(seg, w * 4096, 4096), SR) / 8;
    const path = `${outDir}/${car}-${name}.wav`;
    writeWav(path, [seg], SR);
    const lufs = loudness(path);
    parts.push(`${name} ${(20 * Math.log10(rms)).toFixed(1)}dB pk${(20 * Math.log10(pk)).toFixed(1)} crest${(pk / rms).toFixed(1)} c${c.toFixed(0)}Hz ${lufs.toFixed(1)}LUFS`);
    if (name === 'full') {
      shapes.set(car, bandsDb(seg));
      const f = firingHz(rpm, v.cylinders), size = 32768, df = SR / size;
      const m = spectrum(seg, 0, size);
      let best = 0, bestI = 0, all = 0;
      for (let i = Math.floor(f * 0.94 / df); i <= Math.ceil(f * 1.06 / df); i++) if (m[i]! > best) { best = m[i]!; bestI = i; }
      for (let i = Math.floor(f * 0.4 / df); i <= Math.ceil(f * 2.2 / df); i++) all = Math.max(all, m[i]!);
      parts.push(`firing ${f.toFixed(1)}Hz found ${(bestI * df).toFixed(1)}Hz (${(100 * (bestI * df / f - 1)).toFixed(2)}%) rel ${(best / all).toFixed(2)}`);
    }
  }
  // Loudness over a slow sweep from idle to redline: cruise (load 0.35) and full throttle.
  const sweepLufs: string[] = [];
  let flat = '';
  for (const load of [0.35, 1]) {
    const a = await renderEngine(v, SR, 8, (t) => ({ rpm: v.idleRpm + span * Math.min(1, t / 8), thr: load, load, crackle: 0, limiter: 0, speed: 20 + 4 * t }));
    const path = `${outDir}/${car}-sweep-${load}.wav`;
    writeWav(path, [a], SR);
    const lufs = loudness(path);
    sweepLufs.push(`${load === 1 ? 'full' : 'cruise'} ${lufs.toFixed(1)}`);
    if (load === 1) {
      const lv: number[] = [];
      for (let k = 1; k < 16; k++) lv.push(20 * Math.log10(rmsOf(a, Math.floor(k * a.length / 16), Math.floor((k + 1) * a.length / 16))));
      flat = `rpm flatness ${(Math.max(...lv) - Math.min(...lv)).toFixed(1)} dB`;
    }
    loud.set(`${car}-${load}`, lufs);
  }
  parts.push(`sweep LUFS ${sweepLufs.join(' ')} | ${flat}`);
  const d = await renderEngine(v, SR, 12, drive(car));
  writeWav(`${outDir}/${car}-drive.wav`, [d], SR);
  await spectrogramPng(`${outDir}/${car}-drive.png`, d, SR, car === 'formula' ? 12000 : 8000);
  rows.push(`${car.padEnd(8)} ${v.cylinders}cyl ${ns.toFixed(1)} ns/sample | drive peak ${(20 * Math.log10(peakOf([d]))).toFixed(1)} dBFS\n   ${parts.join('\n   ')}`);
}
console.log(rows.join('\n'));
const vals = [...loud.values()];
const mean = vals.reduce((a, b) => a + b, 0) / Math.max(1, vals.length);
console.log(`\nsweep loudness, dB from the mean ${mean.toFixed(1)} LUFS (cruise / full):`);
for (const car of cars) console.log(`  ${car.padEnd(8)} ${((loud.get(`${car}-0.35`) ?? 0) - mean).toFixed(1).padStart(5)} ${((loud.get(`${car}-1`) ?? 0) - mean).toFixed(1).padStart(5)}`);
const ids = [...shapes.keys()];
console.log('\nspectral distance (rms dB over third-octave shape, full throttle)');
console.log(`         ${ids.map((i) => i.padStart(8)).join('')}`);
for (const a of ids) {
  const line = ids.map((b) => { const x = shapes.get(a)!, y = shapes.get(b)!; let s = 0; for (let k = 0; k < x.length; k++) s += (x[k]! - y[k]!) ** 2; return Math.sqrt(s / x.length).toFixed(1).padStart(8); });
  console.log(`${a.padEnd(9)}${line.join('')}`);
}
