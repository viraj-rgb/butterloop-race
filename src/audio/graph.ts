/**
 * The fixed mixing graph.
 *
 *   music > musicBus > duck > pauseFilter ───────────────┐
 *   player engine, rivals > carEngine > engineDuck > engineBus ─┤
 *   tyres, wind, boost, scrape > carFx > fxBus ──────────────────┤
 *   one-shots (world) > fxBus                                    ├> master > limiter > safety clip > out
 *   race cues (beeps, chimes) > cueBus ──────────────────────────┤                       └> analyser
 *   ambience, crowd > ambBus ────────────────────────────────────┤
 *   interface > uiBus ───────────────────────────────────────────┘
 *   engineBus + fxBus > reverbSend > convolver (tunnel or hall) > master
 *   engineBus + fxBus > echoSend > two delays with feedback (left, right) > master
 *
 * engineDuck dips the cars under race cues, so a beep is never masked.
 */
import type { EchoSpec } from './map-audio.ts';
import { ramp, setNow } from './nodes.ts';

export interface Graph {
  master: GainNode; limiter: DynamicsCompressorNode; clipIn: GainNode; clip: WaveShaperNode | null; analyser: AnalyserNode | null;
  musicBus: GainNode; duck: GainNode; pauseFilter: BiquadFilterNode;
  engineBus: GainNode; engineDuck: GainNode; carEngine: GainNode;
  fxBus: GainNode; carFx: GainNode; cueBus: GainNode;
  ambBus: GainNode; uiBus: GainNode;
  reverbSend: GainNode; convolver: ConvolverNode | null;
  echoSend: GainNode; echoL: DelayNode | null; echoR: DelayNode | null; echoFbL: GainNode; echoFbR: GainNode; echoLpL: BiquadFilterNode; echoLpR: BiquadFilterNode;
}

/** Safety clip after the limiter: linear to 0.85, then a soft knee that never exceeds 1. */
export function safetyCurve(points = 2049): Float32Array {
  const c = new Float32Array(points);
  for (let i = 0; i < points; i++) {
    // The input is pre-scaled by 0.5, so the curve covers -2..2.
    const x = (i / (points - 1)) * 4 - 2, a = Math.abs(x);
    const y = a < 0.85 ? a : 0.85 + 0.15 * Math.tanh((a - 0.85) / 0.15);
    c[i] = Math.sign(x) * y;
  }
  return c;
}

export function buildGraph(ctx: AudioContext): Graph {
  const gain = (v: number): GainNode => { const g = ctx.createGain(); g.gain.value = v; return g; };
  const master = gain(0);
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -4; limiter.knee.value = 2; limiter.ratio.value = 20;
  limiter.attack.value = 0.002; limiter.release.value = 0.12;
  master.connect(limiter);
  const clipIn = gain(0.5);
  let clip: WaveShaperNode | null = null;
  let out: AudioNode = limiter;
  try {
    clip = ctx.createWaveShaper();
    clip.curve = safetyCurve() as Float32Array<ArrayBuffer>;
    clip.oversample = 'none';
    limiter.connect(clipIn); clipIn.connect(clip);
    out = clip;
  } catch { clip = null; out = limiter; }
  out.connect(ctx.destination);
  let analyser: AnalyserNode | null = null;
  try { analyser = ctx.createAnalyser(); analyser.fftSize = 2048; out.connect(analyser); } catch { analyser = null; }
  const musicBus = gain(0), duck = gain(1);
  const pauseFilter = ctx.createBiquadFilter();
  pauseFilter.type = 'lowpass'; pauseFilter.frequency.value = 20000; pauseFilter.Q.value = 0.5;
  musicBus.connect(duck); duck.connect(pauseFilter); pauseFilter.connect(master);
  const engineBus = gain(0), engineDuck = gain(1), carEngine = gain(0);
  carEngine.connect(engineDuck); engineDuck.connect(engineBus); engineBus.connect(master);
  const fxBus = gain(0), carFx = gain(0), cueBus = gain(0);
  carFx.connect(engineDuck); fxBus.connect(master); cueBus.connect(master);
  const ambBus = gain(0); ambBus.connect(master);
  const uiBus = gain(0); uiBus.connect(master);
  const reverbSend = gain(0);
  let convolver: ConvolverNode | null = null;
  try {
    convolver = ctx.createConvolver();
    convolver.normalize = true;
    engineBus.connect(reverbSend); fxBus.connect(reverbSend);
    reverbSend.connect(convolver); convolver.connect(master);
  } catch { convolver = null; }
  const echoSend = gain(0), echoFbL = gain(0.2), echoFbR = gain(0.2);
  const echoLpL = ctx.createBiquadFilter(), echoLpR = ctx.createBiquadFilter();
  echoLpL.type = 'lowpass'; echoLpR.type = 'lowpass';
  let echoL: DelayNode | null = null, echoR: DelayNode | null = null;
  try {
    echoL = ctx.createDelay(1); echoR = ctx.createDelay(1);
    echoL.delayTime.value = 0.08; echoR.delayTime.value = 0.1;
    engineBus.connect(echoSend); fxBus.connect(echoSend);
    const merger = ctx.createChannelMerger(2);
    echoSend.connect(echoL); echoL.connect(echoLpL); echoLpL.connect(echoFbL); echoFbL.connect(echoL); echoLpL.connect(merger, 0, 0);
    echoSend.connect(echoR); echoR.connect(echoLpR); echoLpR.connect(echoFbR); echoFbR.connect(echoR); echoLpR.connect(merger, 0, 1);
    merger.connect(master);
  } catch { echoL = null; echoR = null; }
  return { master, limiter, clipIn, clip, analyser, musicBus, duck, pauseFilter, engineBus, engineDuck, carEngine, fxBus, carFx, cueBus, ambBus, uiBus, reverbSend, convolver, echoSend, echoL, echoR, echoFbL, echoFbR, echoLpL, echoLpR };
}

/** Set the echo for a place. Only call while the send is silent: delay changes would bend pitch. */
export function setEcho(g: Graph, spec: EchoSpec, now: number): void {
  setNow(g.echoL?.delayTime, spec.left, now);
  setNow(g.echoR?.delayTime, spec.right, now);
  ramp(g.echoFbL.gain, spec.feedback, now, 0.05);
  ramp(g.echoFbR.gain, spec.feedback, now, 0.05);
  ramp(g.echoLpL.frequency, spec.cutoff, now, 0.05);
  ramp(g.echoLpR.frequency, spec.cutoff, now, 0.05);
}

/** Dip the cars for a moment so a race cue is never masked. */
export function dipEngine(g: Graph, now: number, depth = 0.42, hold = 0.28): void {
  const p = g.engineDuck.gain;
  try {
    p.cancelScheduledValues(now);
    p.setTargetAtTime(depth, now, 0.012);
    p.setTargetAtTime(1, now + hold, 0.12);
  } catch { /* ignore */ }
}
