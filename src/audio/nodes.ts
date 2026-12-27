/** Small Web Audio helpers that keep NaN out of AudioParams and never throw. */
import { finite } from './mix.ts';
import { LOOP_PAD } from './manifest.ts';

/** Smoothly approach a value. Non-finite values are dropped, never scheduled. */
export function ramp(param: AudioParam | null | undefined, value: number, now: number, timeConstant = 0.04): void {
  if (!param || typeof value !== 'number' || !Number.isFinite(value)) return;
  const t = finite(now, 0);
  const tc = Math.max(0.001, finite(timeConstant, 0.04));
  try {
    param.setTargetAtTime(value, t, tc);
  } catch {
    try { param.value = value; } catch { /* the param is gone; nothing to do */ }
  }
}

/** Jump to a value now (only for nodes that are not yet audible). */
export function setNow(param: AudioParam | null | undefined, value: number, now: number): void {
  if (!param || !Number.isFinite(value)) return;
  try {
    param.cancelScheduledValues(finite(now, 0));
    param.setValueAtTime(value, finite(now, 0));
  } catch {
    try { param.value = value; } catch { /* ignore */ }
  }
}

/** Equal-power fade between gains, with a fallback for browsers that refuse curves. */
export function fadeCurve(param: AudioParam, from: number, to: number, now: number, seconds: number): void {
  const a = finite(from, 0), b = finite(to, 0), dur = Math.max(0.02, finite(seconds, 1));
  const n = 32;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    // Rising uses sin, falling uses cos: together they keep constant power.
    curve[i] = b >= a ? a + (b - a) * Math.sin(t * Math.PI / 2) : b + (a - b) * Math.cos(t * Math.PI / 2);
  }
  try {
    param.cancelScheduledValues(now);
    param.setValueAtTime(a, now);
    param.setValueCurveAtTime(curve, now, dur);
  } catch {
    ramp(param, b, now, dur / 4);
  }
}

export function disconnect(node: AudioNode | null | undefined): void {
  if (!node) return;
  try { node.disconnect(); } catch { /* already disconnected */ }
}

export function stopSource(src: AudioScheduledSourceNode | null | undefined, when = 0): void {
  if (!src) return;
  try { src.stop(when); } catch { /* never started or already stopped */ }
}

/**
 * A looping source over a baked gapless loop file (see LOOP_PAD), or over a
 * whole generated buffer when `loopLength` is undefined.
 */
export function loopSource(ctx: BaseAudioContext, buffer: AudioBuffer, dest: AudioNode, loopLength?: number, offsetFraction = 0): AudioBufferSourceNode | null {
  try {
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    let start = 0;
    if (loopLength !== undefined && buffer.duration > LOOP_PAD + loopLength) {
      src.loopStart = LOOP_PAD;
      src.loopEnd = LOOP_PAD + loopLength;
      start = LOOP_PAD + loopLength * Math.max(0, Math.min(0.999, offsetFraction));
    } else {
      start = buffer.duration * Math.max(0, Math.min(0.999, offsetFraction));
    }
    src.connect(dest);
    src.start(ctx.currentTime, start);
    return src;
  } catch {
    return null;
  }
}

export function makeBuffer(ctx: BaseAudioContext, channels: Float32Array[]): AudioBuffer | null {
  try {
    const len = channels[0]?.length ?? 0;
    if (len === 0) return null;
    const buf = ctx.createBuffer(channels.length, len, ctx.sampleRate);
    channels.forEach((ch, i) => {
      if (typeof buf.copyToChannel === 'function') buf.copyToChannel(ch as Float32Array<ArrayBuffer>, i);
      else buf.getChannelData(i).set(ch);
    });
    return buf;
  } catch {
    return null;
  }
}
