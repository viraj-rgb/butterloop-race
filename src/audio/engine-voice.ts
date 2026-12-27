/**
 * Engine voices: the player's AudioWorklet synth (or a loop-based fallback),
 * and the cheap loop-based rival voices, each sounding like its own car.
 */
import { EngineCore } from './engine-core.ts';
import type { EngineVoiceParams } from './engine-core.ts';
import { ENGINE_LOOP } from './manifest.ts';
import type { EngineBand } from './manifest.ts';
import { bandRate, bandWeights, equalPower, finite } from './mix.ts';
import type { EngineDrive } from './mix.ts';
import { disconnect, loopSource, ramp, stopSource } from './nodes.ts';
import { voiceMessage } from './voices.ts';

export const ENGINE_PROCESSOR = 'dragon-pass-engine';

/**
 * Worklet module source. The DSP class is inlined from its compiled source
 * text, so the module needs no URL resolution and works the same in Vite dev,
 * in a production build and under any base path. It is loaded from a Blob
 * URL, which a strict Content-Security-Policy would have to allow (blob: in
 * script-src / worker-src); the site sets no CSP today.
 *
 * A 'voice' message swaps the engine: the new core is crossfaded in over
 * about 40 ms, so changing car never clicks.
 */
export function workletSource(): string {
  return `const EngineCore = (${EngineCore.toString()});
const XFADE = 2048;
class DragonPassEngine extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'rpm', defaultValue: 950, minValue: 0, maxValue: 20000, automationRate: 'k-rate' },
      { name: 'throttle', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'load', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'crackle', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'limiter', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'speed', defaultValue: 0, minValue: 0, maxValue: 200, automationRate: 'k-rate' },
    ];
  }
  constructor(options) {
    super();
    const o = (options && options.processorOptions) || {};
    this.seed = o.seed || 1;
    this.core = new EngineCore(sampleRate, o.voice, this.seed);
    this.next = null; this.fade = 0; this.scratch = new Float32Array(128);
    this.alive = true;
    this.port.onmessage = (e) => {
      const d = e.data || {};
      if (d.type === 'stop') this.alive = false;
      else if (d.type === 'pop') this.core.pop(Number(d.strength) || 1);
      else if (d.type === 'voice' && d.voice) { try { this.next = new EngineCore(sampleRate, d.voice, ++this.seed); this.fade = 0; } catch (err) { this.next = null; } }
    };
  }
  process(inputs, outputs, params) {
    const out = outputs[0];
    if (!out || !out[0]) return this.alive;
    const ch = out[0];
    const a = [params.rpm[0], params.throttle[0], params.load[0], params.crackle[0], params.limiter[0], params.speed[0]];
    this.core.setTargets(a[0], a[1], a[2], a[3], a[4], a[5]);
    this.core.render(ch, 0, ch.length);
    if (this.next) {
      if (this.scratch.length !== ch.length) this.scratch = new Float32Array(ch.length);
      const s = this.scratch;
      this.next.setTargets(a[0], a[1], a[2], a[3], a[4], a[5]);
      this.next.render(s, 0, s.length);
      for (let i = 0; i < ch.length; i++) {
        const t = Math.min(1, (this.fade + i) / XFADE);
        ch[i] = ch[i] * Math.cos(t * 1.5707963) + s[i] * Math.sin(t * 1.5707963);
      }
      this.fade += ch.length;
      if (this.fade >= XFADE) { this.core = this.next; this.next = null; }
    }
    for (let c = 1; c < out.length; c++) out[c].set(ch);
    return this.alive;
  }
}
registerProcessor('${ENGINE_PROCESSOR}', DragonPassEngine);
`;
}

const loaded = new WeakSet<BaseAudioContext>();

/** Registers the processor. Resolves false (never rejects) when AudioWorklet is missing or fails. */
export async function loadEngineWorklet(ctx: AudioContext): Promise<boolean> {
  if (loaded.has(ctx)) return true;
  if (!ctx.audioWorklet || typeof AudioWorkletNode === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return false;
  let url = '';
  try {
    url = URL.createObjectURL(new Blob([workletSource()], { type: 'application/javascript' }));
    await ctx.audioWorklet.addModule(url);
    loaded.add(ctx);
    return true;
  } catch {
    return false;
  } finally {
    if (url) try { URL.revokeObjectURL(url); } catch { /* ignore */ }
  }
}

export interface PlayerEngine {
  readonly kind: 'worklet' | 'loops';
  readonly output: GainNode;
  set(d: EngineDrive, now: number): void;
  pop(strength: number): void;
  dispose(): void;
}

export class WorkletEngine implements PlayerEngine {
  readonly kind = 'worklet' as const;
  readonly output: GainNode;
  private node: AudioWorkletNode;

  constructor(ctx: AudioContext, voice: EngineVoiceParams, seed = 7) {
    this.node = new AudioWorkletNode(ctx, ENGINE_PROCESSOR, {
      numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [1],
      processorOptions: { voice: voiceMessage(voice), seed },
    });
    this.output = ctx.createGain();
    this.node.connect(this.output);
  }

  private param(name: string): AudioParam | undefined {
    return this.node.parameters.get(name);
  }

  set(d: EngineDrive, now: number): void {
    // Short time constants: the processor smooths per sample on its own.
    ramp(this.param('rpm'), Math.min(20000, finite(d.rpm, 950)), now, 0.012);
    ramp(this.param('throttle'), finite(d.throttle, 0), now, 0.015);
    ramp(this.param('load'), finite(d.load, 0), now, 0.015);
    ramp(this.param('crackle'), finite(d.crackle, 0), now, 0.03);
    ramp(this.param('limiter'), finite(d.limiter, 0), now, 0.01);
    ramp(this.param('speed'), finite(d.speed, 0), now, 0.05);
  }

  /** Swap the engine to another car's voice without a click. */
  setVoice(voice: EngineVoiceParams): void {
    try { this.node.port.postMessage({ type: 'voice', voice: voiceMessage(voice) }); } catch { /* ignore */ }
  }

  pop(strength: number): void {
    try { this.node.port.postMessage({ type: 'pop', strength: finite(strength, 1) }); } catch { /* ignore */ }
  }

  dispose(): void {
    try { this.node.port.postMessage({ type: 'stop' }); } catch { /* ignore */ }
    disconnect(this.node);
    disconnect(this.output);
  }
}

interface BandVoice { band: EngineBand; src: AudioBufferSourceNode | null; gain: GainNode }

/** Crossfades pitched loops across rpm bands and between on-load and overrun sets. */
export class LoopEngine implements PlayerEngine {
  readonly kind = 'loops' as const;
  readonly output: GainNode;
  private voices: BandVoice[] = [];
  private on: BandVoice[] = [];
  private off: BandVoice[] = [];
  private tone: BiquadFilterNode;

  constructor(ctx: BaseAudioContext, buffers: ReadonlyMap<string, AudioBuffer>, bands: readonly EngineBand[], detune = 1) {
    this.output = ctx.createGain();
    this.tone = ctx.createBiquadFilter();
    this.tone.type = 'lowpass';
    this.tone.frequency.value = 6000;
    this.tone.connect(this.output);
    bands.forEach((band, i) => {
      const buf = buffers.get(band.id);
      if (!buf) return;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      gain.connect(this.tone);
      const src = loopSource(ctx, buf, gain, ENGINE_LOOP, (i * 0.37 * detune) % 1);
      const v = { band, src, gain };
      this.voices.push(v);
      (band.load === 1 ? this.on : this.off).push(v);
    });
  }

  get ready(): boolean { return this.voices.some((v) => v.src !== null); }

  set(d: EngineDrive, now: number): void {
    const rpm = finite(d.rpm, 950);
    const load = finite(d.load, 0);
    const [wOff, wOn] = equalPower(load);
    const apply = (set: BandVoice[], w: number): void => {
      const weights = bandWeights(rpm, set.map((v) => v.band.rpm));
      set.forEach((v, i) => {
        ramp(v.gain.gain, weights[i]! * w, now, 0.03);
        if (v.src) ramp(v.src.playbackRate, bandRate(rpm, v.band.rpm), now, 0.02);
      });
    };
    // With no overrun loop the on-load set plays alone, a little quieter off throttle.
    apply(this.on, this.off.length ? wOn : 0.55 + 0.45 * load);
    if (this.off.length) apply(this.off, wOff);
    ramp(this.tone.frequency, 2500 + 6000 * load, now, 0.05);
  }

  pop(): void { /* the fallback plays the sampled pop only */ }

  dispose(): void {
    for (const v of this.voices) { stopSource(v.src); disconnect(v.src); disconnect(v.gain); }
    disconnect(this.tone);
    disconnect(this.output);
    this.voices = []; this.on = []; this.off = [];
  }
}

/** Seconds a slot stays silent while it changes car, so a swap never clicks. */
export const RIVAL_SWAP = 0.12;

/** One rival car: its own voice's loops, air absorption, distance, pan. */
export class RivalVoice {
  readonly output: AudioNode;
  carId: number | null = null;
  voiceKey: string | null = null;
  private engine: LoopEngine | null = null;
  private air: BiquadFilterNode;
  private level: GainNode;
  private panner: StereoPannerNode | PannerNode | null;
  private fadeUntil = 0;

  constructor(private readonly ctx: BaseAudioContext, private readonly index: number) {
    this.air = ctx.createBiquadFilter();
    this.air.type = 'lowpass';
    this.air.frequency.value = 8000;
    this.level = ctx.createGain();
    this.level.gain.value = 0;
    this.air.connect(this.level);
    this.panner = null;
    try {
      if (typeof ctx.createStereoPanner === 'function') this.panner = ctx.createStereoPanner();
    } catch { this.panner = null; }
    if (!this.panner) {
      try {
        const p = ctx.createPanner();
        p.panningModel = 'equalpower';
        p.distanceModel = 'linear';
        p.rolloffFactor = 0;
        this.panner = p;
      } catch { this.panner = null; }
    }
    if (this.panner) { this.level.connect(this.panner); this.output = this.panner; } else this.output = this.level;
  }

  /**
   * Give the slot a car. Returns true when the car can be heard now. A new car
   * waits until the old one has faded out, then a different voice is built.
   */
  assign(carId: number, voiceKey: string, bands: readonly EngineBand[], buffers: ReadonlyMap<string, AudioBuffer>, now: number): boolean {
    if (this.carId !== carId) {
      if (this.carId !== null) { this.silence(now); this.fadeUntil = now + RIVAL_SWAP; }
      this.carId = carId;
    }
    if (now < this.fadeUntil) return false;
    if (this.voiceKey !== voiceKey || !this.engine) {
      this.engine?.dispose();
      this.engine = null;
      this.voiceKey = voiceKey;
      if (!bands.some((b) => buffers.has(b.id))) return false;
      const e = new LoopEngine(this.ctx, buffers, bands, this.index + 1);
      if (!e.ready) { e.dispose(); return false; }
      e.output.connect(this.air);
      this.engine = e;
    }
    return true;
  }

  /** gain 0 silences the voice; params are always ramped. */
  set(d: EngineDrive, gain: number, pan: number, doppler: number, air: number, now: number): void {
    if (!this.engine) return;
    this.engine.set({ ...d, rpm: finite(d.rpm, 950) * finite(doppler, 1) }, now);
    ramp(this.level.gain, Math.max(0, finite(gain, 0)), now, 0.06);
    ramp(this.air.frequency, finite(air, 8000), now, 0.08);
    const p = Math.max(-1, Math.min(1, finite(pan, 0)));
    if (this.panner && 'pan' in this.panner) ramp(this.panner.pan, p, now, 0.05);
    else if (this.panner && 'positionX' in this.panner && this.panner.positionX) {
      ramp(this.panner.positionX, p, now, 0.05);
      ramp(this.panner.positionZ, -Math.sqrt(Math.max(0, 1 - p * p)), now, 0.05);
    }
  }

  silence(now: number): void { ramp(this.level.gain, 0, now, 0.03); }

  /** Free the slot. */
  release(now: number): void {
    if (this.carId !== null) { this.silence(now); this.fadeUntil = now + RIVAL_SWAP; }
    this.carId = null;
  }

  dispose(): void {
    this.engine?.dispose();
    this.engine = null;
    disconnect(this.air); disconnect(this.level); disconnect(this.panner);
  }
}
