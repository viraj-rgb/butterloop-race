/**
 * Runs the real GameAudio in installed Chrome (headless) and records what it plays.
 *
 *   node tools/audio-browser-check.mts <scratchDir> [dev|build|fallback|nogesture] [carId] [mapId]
 *
 * dev:   a Vite dev server on port 5296 serves a generated test page.
 * build: the same page is built by Vite with base './' (minified, as in
 *        production) and served by `vite preview` on port 5296.
 * The page drives ~10 s of racing (rpm sweep through gears with shift cuts,
 * limiter, lift-off crackle, boost, tyre slide, verge, kerb, impacts, scrape,
 * landing, tunnel, two rivals passing, countdown, lap and position sounds),
 * taps the limiter output with a recording AudioWorklet and returns the audio.
 * fallback:  dev server, with AudioWorkletNode hidden, so the loop engine plays.
 * nogesture: dev server, Chrome's normal autoplay policy, preload only and
 *            no unlock: there must be no AudioContext and no console warning.
 * Writes <scratchDir>/browser-<mode>.wav and prints console messages, debug
 * state and level statistics. The generated page is deleted afterwards.
 */
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createServer, build, preview } from 'vite';
import { chromium } from 'playwright-core';
import { writeWav } from './audio-lib.mts';

const scratch = process.argv[2];
const mode = (process.argv[3] ?? 'dev') as 'dev' | 'build' | 'fallback' | 'nogesture';
const carArg = process.argv[4] ?? 'sports';
const mapArg = process.argv[5] ?? 'dragon';
if (!scratch) { console.error('usage: node tools/audio-browser-check.mts <scratchDir> [dev|build]'); process.exit(2); }
const PORT = 5296;
const project = resolve('.');
const pageDir = join(resolve(scratch), `audio-page-${mode}`);
rmSync(pageDir, { recursive: true, force: true });
mkdirSync(join(pageDir, 'public', 'assets'), { recursive: true });
cpSync(join(project, 'public', 'assets', 'audio'), join(pageDir, 'public', 'assets', 'audio'), { recursive: true });
const audioModule = join(project, 'src', 'audio', 'audio.ts').replace(/\\/g, '/');

writeFileSync(join(pageDir, 'index.html'), '<!doctype html><meta charset="utf-8"><title>audio check</title><script type="module" src="./main.ts"></script>');
writeFileSync(join(pageDir, 'main.ts'), `
import { GameAudio } from '${audioModule}';
const RECORDER = \`class R extends AudioWorkletProcessor { process(i) { const a = i[0]; if (a && a[0]) this.port.postMessage([a[0].slice(0), (a[1] || a[0]).slice(0)]); return true; } } registerProcessor('rec', R);\`;
const tapped: AudioNode[] = [];
const origConnect = AudioNode.prototype.connect as (this: AudioNode, d: AudioNode | AudioParam, ...r: number[]) => AudioNode | void;
(AudioNode.prototype as unknown as { connect: typeof origConnect }).connect = function (this: AudioNode, d: AudioNode | AudioParam, ...r: number[]) {
  if (d instanceof AudioDestinationNode && (this instanceof DynamicsCompressorNode || this instanceof WaveShaperNode)) tapped.push(this);
  return origConnect.call(this, d, ...r);
};
const wheels = (slide: number, surface: string) => [0, 1, 2, 3].map(() => ({ travel: 0, spin: 0, spinSpeed: 0, slide, surface, x: 0, y: 0, z: 0 }));
function mkCar(id: number, car = 'sports') {
  return { id, name: 'c' + id, isPlayer: id === 0, colour: 0, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, vx: 0, vy: 0, vz: 0, yawRate: 0,
    speed: 0, lateralSpeed: 0, steerAngle: 0, throttle: 0, brake: 0, handbrake: false, rpm: 950, gear: 1, shifting: false, boost: 0, boosting: false,
    drifting: false, draft: 0, airborne: false, wheels: wheels(0, 'road'), s: 3300, d: 0, lap: 0, progress: 0, place: 3, finished: false, finishTime: 0,
    lapTimes: [], lapTime: 0, wrongWay: false, car, score: 0, chain: { points: 0, multiplier: 1, hold: 0, angle: 0 }, smashed: 0 };
}
const AWN = window.AudioWorkletNode;
(window as unknown as { preloadOnly: () => Promise<unknown> }).preloadOnly = async () => {
  const audio = new GameAudio(import.meta.env.BASE_URL + 'assets/audio/');
  let last = 0;
  await audio.preload((f) => { last = f; });
  audio.setScene('race');
  audio.update(0.016, [], mkCar(0) as never, { x: 0, y: 0, z: 0, rightX: 1, rightZ: 0, vx: 0, vy: 0, vz: 0 }, { tunnel: 0, village: 0, water: 0, crowd: 0, echo: 0 });
  audio.ui('select');
  return { progress: last, state: audio.debug.contextState };
};
(window as unknown as { runCheck: (fallback: boolean, carId: string, mapId: string) => Promise<unknown> }).runCheck = async (fallback: boolean, carId: string, mapId: string) => {
  const log: unknown[] = [];
  if (fallback) (window as unknown as { AudioWorkletNode?: unknown }).AudioWorkletNode = undefined;
  const audio = new GameAudio(import.meta.env.BASE_URL + 'assets/audio/');
  audio.setRace({ car: carId as never, map: mapId as never, rivals: ['vintage', 'formula'] as never });
  const pre = audio.preload();
  await audio.unlock();
  await pre;
  audio.applySettings({ quality: 'auto', camera: 'chase', units: 'kmh', masterVolume: 0.8, musicVolume: 0.7, effectsVolume: 0.9, muted: false,
    motionBlur: false, cameraShake: false, steeringAssist: false, touchSteer: 'buttons', showFps: false });
  const node = tapped[0]!;
  const ctx = node.context as AudioContext;
  const url = URL.createObjectURL(new Blob([RECORDER], { type: 'application/javascript' }));
  await ctx.audioWorklet.addModule(url);
  const rec = new AWN(ctx, 'rec', { numberOfInputs: 1, numberOfOutputs: 0, channelCount: 2, channelCountMode: 'explicit' });
  const chunks: Float32Array[][] = [];
  let recording = false;
  rec.port.onmessage = (e) => { if (recording) chunks.push(e.data); };
  node.connect(rec);
  audio.setScene('menu');
  await new Promise((r) => setTimeout(r, 300));
  recording = true;
  const player = mkCar(0, carId), r1 = mkCar(1, 'vintage'), r2 = mkCar(2, 'formula');
  const cars = [player, r1, r2];
  audio.setScene('race');
  const ratios = [3.2, 2.2, 1.65, 1.3, 1.08];
  let gear = 0, cut = 0, rpm = 950, t = 0, last = performance.now(), fired = new Set<string>();
  const once = (k: string, cond: boolean, ev: unknown[]) => { if (cond && !fired.has(k)) { fired.add(k); audio.handleEvents(ev as never, cars as never, 0); log.push([t.toFixed(2), k]); } };
  let maxVoices = 0;
  await new Promise<void>((done) => {
    const tick = () => {
      const now = performance.now();
      const dt = Math.min(0.1, (now - last) / 1000); last = now; t += dt;
      let thr = 0; player.shifting = false; player.boosting = false;
      if (t < 2) { rpm = 950; }
      else if (t < 8) {
        if (cut > 0) { cut -= dt; player.shifting = true; thr = 1; }
        else { thr = 1; rpm += (5200 / ratios[gear]!) * dt * 1.25; if (rpm > 8350 && gear < 4) { rpm = 8350 * ratios[gear + 1]! / ratios[gear]!; gear++; cut = 0.09;
          audio.handleEvents([{ type: 'shift', car: 0, gear: gear + 1, up: true }] as never, cars as never, 0); log.push([t.toFixed(2), 'shift']); } }
        rpm = Math.min(rpm, 8600);
      } else if (t < 8.6) { thr = 1; rpm = 8550 + 80 * Math.sin(t * 90); }
      else { thr = 0; rpm = Math.max(3500, Math.min(rpm, 8600) - 2600 * dt); }
      player.rpm = rpm; player.throttle = thr; player.gear = gear + 1;
      player.speed = t < 2 ? 0 : Math.min(75, (t - 2) * 11);
      player.vz = -player.speed;
      player.boosting = t > 3 && t < 4.5;
      player.wheels = (t > 5 && t < 6 ? wheels(0.75, 'road') : t > 6.5 && t < 7 ? wheels(0, 'verge') : t > 7 && t < 7.5 ? wheels(0.1, 'kerb') : wheels(0.05, 'road')) as never;
      player.s = 3300 + player.speed * t;
      // Rival 1 passes from behind on the left, rival 2 sits ahead on the right.
      r1.x = -3; r1.z = 60 - (t - 2) * 18; r1.vz = -18 - player.speed; r1.rpm = 7000; r1.throttle = 1;
      r2.x = 6; r2.z = -25 + Math.sin(t) * 5; r2.vz = 0; r2.rpm = 5500 + 1500 * Math.sin(t * 0.7); r2.throttle = 0.8;
      for (const c of [r1, r2]) { c.vx = 0; c.vz += player.vz; c.vz -= player.vz; }
      const tunnel = t > 6.5 && t < 8 ? 1 : 0;
      player.chain = t > 8 && t < 9 ? { points: 300 + (t - 8) * 3000, multiplier: 1 + Math.floor((t - 8) * 4), hold: 1, angle: 30 } : { points: 0, multiplier: 1, hold: 0, angle: 0 };
      player.airborne = t > 7.2 && t < 7.6;
      audio.update(dt, cars as never, player as never, { x: 0, y: 1, z: 4, rightX: 1, rightZ: 0, vx: 0, vy: 0, vz: player.vz }, { tunnel, village: 0, water: t < 3 ? 1 : 0, crowd: t > 2 && t < 4.5 ? 1 : 0.2, echo: t > 5 && t < 6.5 ? 1 : 0 });
      once('cd3', t > 0.5, [{ type: 'countdown', value: 3 }]);
      once('cd2', t > 1.0, [{ type: 'countdown', value: 2 }]);
      once('cd1', t > 1.5, [{ type: 'countdown', value: 1 }]);
      once('go', t > 2.0, [{ type: 'go' }]);
      once('boost', t > 3.0, [{ type: 'boost', car: 0, on: true }]);
      once('boostoff', t > 4.5, [{ type: 'boost', car: 0, on: false }]);
      once('impact', t > 4.0, [{ type: 'impact', car: 0, other: 1, force: 18, x: 0, y: 0, z: 0, scrape: false }]);
      once('place', t > 5.5, [{ type: 'place', car: 0, from: 3, to: 2 }]);
      for (let k = 0; k < 8; k++) once('scrape' + k, t > 6 + k * 0.05, [{ type: 'impact', car: 0, other: null, force: 6, x: 0, y: 0, z: 0, scrape: true }]);
      once('land', t > 7.6, [{ type: 'land', car: 0, force: 12 }, { type: 'jump', car: 0, seconds: 0.4, metres: 14 }]);
      once('smash', t > 5.0, [{ type: 'smash', car: 0, id: 1, x: 3, y: 0, z: -4 }]);
      once('drift', t > 9.05, [{ type: 'drift', car: 0, points: 3300, multiplier: 4, lost: false }]);
      once('bf1', t > 8.8, [{ type: 'backfire', car: 0 }]);
      once('bf2', t > 9.1, [{ type: 'backfire', car: 0 }]);
      once('lap', t > 9.4, [{ type: 'lap', car: 0, lap: 1, time: 80, best: true }]);
      maxVoices = Math.max(maxVoices, audio.debug.activeVoices);
      if (t < 10.2) setTimeout(tick, 16); else done();
    };
    tick();
  });
  recording = false;
  const dbg = audio.debug;
  const n = chunks.reduce((s, c) => s + c[0]!.length, 0);
  const L = new Float32Array(n), R = new Float32Array(n);
  let o = 0;
  for (const c of chunks) { L.set(c[0]!, o); R.set(c[1]!, o); o += c[0]!.length; }
  audio.suspend(); await new Promise((r) => setTimeout(r, 200)); const suspended = audio.debug.contextState; audio.resume();
  await new Promise((r) => setTimeout(r, 200));
  const resumed = audio.debug.contextState;
  audio.dispose();
  const b64 = (a: Float32Array) => { const u = new Uint8Array(a.buffer); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
  return { sampleRate: ctx.sampleRate, L: b64(L), R: b64(R), log, maxVoices, dbg, suspended, resumed };
};
`);

let server: { close(): Promise<void> } | null = null;
let browser: Awaited<ReturnType<typeof chromium.launch>> | null = null;
try {
  if (mode !== 'build') {
    const s = await createServer({ root: pageDir, configFile: false, logLevel: 'error', server: { port: PORT, strictPort: true, fs: { allow: [pageDir, project] } } });
    await s.listen();
    server = s;
  } else {
    await build({ root: pageDir, configFile: false, base: './', logLevel: 'error', build: { outDir: join(pageDir, 'dist'), emptyOutDir: true } });
    const p = await preview({ root: pageDir, configFile: false, base: './', logLevel: 'error', build: { outDir: join(pageDir, 'dist') }, preview: { port: PORT, strictPort: true } });
    server = { close: () => new Promise<void>((r) => p.httpServer.close(() => r())) };
  }
  browser = await chromium.launch({ channel: 'chrome', headless: true, args: mode === 'nogesture' ? [] : ['--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage();
  const messages: string[] = [];
  page.on("console", (m) => messages.push(`${m.type()}: ${m.text()} @ ${m.location().url}`));
  page.on('pageerror', (e) => messages.push(`pageerror: ${e.message}`));
  page.on('response', (r) => { if (r.status() >= 400) messages.push(`http ${r.status()}: ${r.url()}`); });
  await page.goto(`http://localhost:${PORT}/`);
  await page.waitForFunction(() => 'runCheck' in window);
  if (mode === 'nogesture') {
    const r = await page.evaluate(() => (window as unknown as { preloadOnly: () => Promise<unknown> }).preloadOnly());
    await page.waitForTimeout(800);
    console.log(JSON.stringify(r));
    console.log(`console (${messages.length}):\n  ${messages.join('\n  ')}`);
    process.exitCode = messages.some((m) => /AudioContext|autoplay|warning/i.test(m)) ? 1 : 0;
  } else {
  const res = await page.evaluate(([fb, c, m]) => (window as unknown as { runCheck: (f: boolean, c: string, m: string) => Promise<unknown> }).runCheck(fb as boolean, c as string, m as string), [mode === 'fallback', carArg, mapArg] as const) as {
    sampleRate: number; L: string; R: string; log: unknown[]; maxVoices: number; dbg: unknown; suspended: string; resumed: string;
  };
  const dec = (s: string): Float32Array => { const b = Buffer.from(s, 'base64'); return new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4).slice(); };
  const L = dec(res.L), R = dec(res.R);
  writeWav(join(scratch, `browser-${mode}-${carArg}-${mapArg}.wav`), [L, R], res.sampleRate);
  let peak = 0, clip = 0, sum = 0, sq = 0;
  for (const ch of [L, R]) for (let i = 0; i < ch.length; i++) { const a = Math.abs(ch[i]!); peak = Math.max(peak, a); if (a > 0.999) clip++; sum += ch[i]!; sq += ch[i]! * ch[i]!; }
  console.log(JSON.stringify({ mode, seconds: L.length / res.sampleRate, sampleRate: res.sampleRate, peakDb: 20 * Math.log10(peak), clipped: clip,
    dc: sum / (2 * L.length), rmsDb: 10 * Math.log10(sq / (2 * L.length)), maxVoices: res.maxVoices, debugAtEnd: res.dbg, suspended: res.suspended, resumed: res.resumed }, null, 1));
  console.log('events:', JSON.stringify(res.log));
  console.log(`console (${messages.length}):\n  ${messages.join('\n  ')}`);
  }
} finally {
  await browser?.close();
  await server?.close();
  rmSync(pageDir, { recursive: true, force: true });
}
