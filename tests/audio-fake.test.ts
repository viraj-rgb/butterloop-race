/** A small fake Web Audio implementation for the GameAudio tests (plus a sanity test of the fake itself). */
import { expect, test } from 'vitest';

export class FakeParam {
  value: number;
  readonly calls: Array<[string, number]> = [];
  constructor(v = 0) { this.value = v; }
  private check(name: string, v: number): void {
    if (!Number.isFinite(v)) throw new TypeError(`non-finite value reached ${name}`);
    this.calls.push([name, v]);
  }
  setTargetAtTime(v: number, t: number, tc: number): this { this.check('target', v); this.check('t', t); this.check('tc', tc); this.value = v; return this; }
  setValueAtTime(v: number, t: number): this { this.check('set', v); this.check('t', t); this.value = v; return this; }
  linearRampToValueAtTime(v: number, t: number): this { this.check('lin', v); this.check('t', t); this.value = v; return this; }
  setValueCurveAtTime(c: Float32Array, t: number, d: number): this { for (const v of c) this.check('curve', v); this.check('t', t); this.check('d', d); this.value = c[c.length - 1]!; return this; }
  cancelScheduledValues(t: number): this { this.check('cancel', t); return this; }
}

export const live = new Set<FakeNode>();
export let created = 0;
export function resetCounters(): void { live.clear(); created = 0; }

export class FakeNode {
  connected = new Set<unknown>();
  constructor(readonly ctx: FakeContext) { created++; }
  connect(n: unknown): unknown { this.connected.add(n); live.add(this); return n; }
  disconnect(): void { this.connected.clear(); live.delete(this); }
}

export class FakeBuffer {
  readonly duration: number;
  private data: Float32Array[];
  constructor(readonly numberOfChannels: number, readonly length: number, readonly sampleRate: number) {
    this.duration = length / sampleRate;
    this.data = Array.from({ length: numberOfChannels }, () => new Float32Array(length));
  }
  getChannelData(i: number): Float32Array { return this.data[i]!; }
  copyToChannel(src: Float32Array, i: number): void { this.data[i]!.set(src); }
}

export class FakeSource extends FakeNode {
  buffer: FakeBuffer | null = null;
  loop = false; loopStart = 0; loopEnd = 0;
  playbackRate = new FakeParam(1);
  onended: (() => void) | null = null;
  started = false; stopped = false;
  start(when = 0, offset = 0): void {
    if (!Number.isFinite(when) || !Number.isFinite(offset)) throw new TypeError('bad start');
    if (this.started) throw new Error('started twice');
    this.started = true;
  }
  stop(): void { this.stopped = true; }
  /** Test helper: finish now. */
  end(): void { this.onended?.(); }
}

class Gain extends FakeNode { gain = new FakeParam(1); }
class Filter extends FakeNode { type = 'lowpass'; frequency = new FakeParam(350); Q = new FakeParam(1); }
class Compressor extends FakeNode { threshold = new FakeParam(); knee = new FakeParam(); ratio = new FakeParam(); attack = new FakeParam(); release = new FakeParam(); }
class Analyser extends FakeNode { fftSize = 2048; getFloatTimeDomainData(a: Float32Array): void { a.fill(0.25); } }
class Convolver extends FakeNode { buffer: FakeBuffer | null = null; normalize = true; }
class StereoPanner extends FakeNode { pan = new FakeParam(0); }
class Shaper extends FakeNode { curve: Float32Array | null = null; oversample = 'none'; }
class Delay extends FakeNode { delayTime = new FakeParam(0); }
export class FakeOsc extends FakeNode {
  type = 'sine'; frequency = new FakeParam(440); detune = new FakeParam(0);
  started = false;
  start(): void { if (this.started) throw new Error('started twice'); this.started = true; }
  stop(): void { /* ok */ }
}

export class FakeContext {
  static instances: FakeContext[] = [];
  state: 'suspended' | 'running' | 'closed' = 'suspended';
  currentTime = 0;
  readonly sampleRate = 48000;
  readonly destination = new FakeNode(this);
  readonly sources: FakeSource[] = [];
  workletModules: string[] = [];
  readonly audioWorklet: { addModule: (url: string) => Promise<void> } | undefined;
  constructor(withWorklet = false) {
    FakeContext.instances.push(this);
    this.audioWorklet = withWorklet ? { addModule: async (url: string) => { this.workletModules.push(url); } } : undefined;
  }
  resume(): Promise<void> { if (this.state !== 'closed') this.state = 'running'; return Promise.resolve(); }
  suspend(): Promise<void> { if (this.state !== 'closed') this.state = 'suspended'; return Promise.resolve(); }
  close(): Promise<void> { this.state = 'closed'; return Promise.resolve(); }
  readonly gains: Gain[] = [];
  createGain(): Gain { const g = new Gain(this); this.gains.push(g); return g; }
  createBiquadFilter(): Filter { return new Filter(this); }
  createDynamicsCompressor(): Compressor { return new Compressor(this); }
  createAnalyser(): Analyser { return new Analyser(this); }
  createConvolver(): Convolver { return new Convolver(this); }
  createStereoPanner(): StereoPanner { return new StereoPanner(this); }
  createWaveShaper(): Shaper { return new Shaper(this); }
  createDelay(): Delay { return new Delay(this); }
  createChannelMerger(): FakeNode { return new FakeNode(this); }
  readonly oscillators: FakeOsc[] = [];
  createOscillator(): FakeOsc { const o = new FakeOsc(this); this.oscillators.push(o); return o; }
  createBuffer(ch: number, len: number, sr: number): FakeBuffer { return new FakeBuffer(ch, len, sr); }
  createBufferSource(): FakeSource { const s = new FakeSource(this); this.sources.push(s); return s; }
  decodeAudioData(data: ArrayBuffer, ok?: (b: FakeBuffer) => void, fail?: () => void): Promise<FakeBuffer> {
    const bytes = new Uint8Array(data);
    if (bytes[0] === 0xff) { fail?.(); return Promise.reject(new Error('bad data')); }
    const b = new FakeBuffer(1, this.sampleRate * 2, this.sampleRate);
    ok?.(b);
    return Promise.resolve(b);
  }
}

export class FakeWorkletNode extends FakeNode {
  readonly parameters = new Map<string, FakeParam>(['rpm', 'throttle', 'load', 'crackle', 'limiter', 'speed'].map((n) => [n, new FakeParam()]));
  static last: FakeWorkletNode | null = null;
  readonly options: unknown;
  readonly port = { messages: [] as unknown[], postMessage(m: unknown): void { this.messages.push(m); } };
  constructor(ctx: FakeContext, _name?: string, options?: unknown) { super(ctx); this.options = options; FakeWorkletNode.last = this; }
}

/** fetch stand-in: files in `missing` 404, `broken` decode fails. */
export function fakeFetch(missing: Set<string> = new Set(), broken: Set<string> = new Set()) {
  const requested: string[] = [];
  const fn = async (url: string): Promise<{ ok: boolean; arrayBuffer(): Promise<ArrayBuffer> }> => {
    requested.push(url);
    const name = url.split('/').pop()!;
    if (missing.has(name)) return { ok: false, arrayBuffer: async () => new ArrayBuffer(0) };
    return { ok: true, arrayBuffer: async () => new Uint8Array([broken.has(name) ? 0xff : 1, 2, 3]).buffer };
  };
  return { fn, requested };
}

test('fake params reject non-finite values', () => {
  const p = new FakeParam();
  expect(() => p.setTargetAtTime(NaN, 0, 0.1)).toThrow();
  expect(() => p.setTargetAtTime(1, 0, 0.1)).not.toThrow();
});
