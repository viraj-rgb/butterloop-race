import { COLOURS_PER_CAR } from './cars.ts';
import { TIME_IDS, WEATHER_IDS } from './conditions.ts';
import { type Ghost, GHOST_CARS, GHOST_HZ, GHOST_PLACES, type GhostMeta, type GhostTrace, MAX_GHOST_BYTES, MAX_LAP_SECONDS, MAX_SAMPLES, newTrace, samplesFor, timeIndex, validFlags, weatherIndex } from './ghost-format.ts';

/**
 * The ghost file. An 18-byte header, then every sample's change against what the last ones
 * predict, in as few bits as each channel needs (adaptive Rice codes), then a checksum.
 * The reader trusts nothing: sizes are checked before anything is allocated.
 */

const MAGIC_0 = 0x44, MAGIC_1 = 0x47, VERSION = 1, HEADER = 18, TAIL = 4;
const SLOWEST_LAP = MAX_LAP_SECONDS * 1e6, SHORTEST_LAP = 1e6;

/** Steps per metre, per radian and so on. */
const POS = 100, ANGLE = 4096 / (2 * Math.PI), LEAN = 2048 / (2 * Math.PI), SPEED = 10, STEER = 64, BRAKE = 8;
/** Nothing in the game is further from the middle than this, in centimetres. */
const FAR = 2_000_000, SPUN = 4096 * 200;

const X = 0, Y = 1, Z = 2, YAW = 3, PITCH = 4, ROLL = 5, SPD = 6, STR = 7, BRK = 8, FLG = 9, CHANNELS = 10;
const LIMIT = [FAR, FAR, FAR, SPUN, 2048, 2048, 4000, 256, 8, 15];

const CRC = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function crc32(b: Uint8Array, end: number): number {
  let c = 0xffffffff;
  for (let i = 0; i < end; i++) c = CRC[(c ^ b[i]!) & 255]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Picks the Rice parameter of a channel from the sizes seen lately. Writer and reader keep the same one. */
class Rate {
  private sum = 4; private n = 1;
  get k(): number { let k = 0; while (this.n << k < this.sum && k < 20) k++; return k; }
  saw(v: number): void { this.sum += Math.min(v, 0xffff); if (++this.n === 24) { this.sum >>= 1; this.n >>= 1; } }
}
/** This many ones in a row mean that the number follows in full. */
const ESCAPE = 18, FULL_BITS = 24;
const FULL = 2 ** FULL_BITS;

class BitWriter {
  private acc = 0; private bits = 0; at: number; readonly out: Uint8Array;
  constructor(out: Uint8Array, at: number) { this.out = out; this.at = at; }
  private put(v: number, n: number): void {
    for (let i = n - 1; i >= 0; i--) {
      this.acc = (this.acc << 1) | ((v >>> i) & 1);
      if (++this.bits === 8) { if (this.at >= this.out.length) throw new RangeError('Ghost too large'); this.out[this.at++] = this.acc; this.acc = 0; this.bits = 0; }
    }
  }
  value(v: number, r: Rate): void {
    const u = v >= 0 ? v * 2 : -v * 2 - 1, k = r.k, q = Math.floor(u / 2 ** k);
    if (u >= FULL) throw new RangeError('Ghost out of range');
    if (q < ESCAPE) { for (let i = 0; i < q; i++) this.put(1, 1); this.put(0, 1); if (k) this.put(u & ((1 << k) - 1), k); }
    else { this.put(2 ** ESCAPE - 1, ESCAPE); this.put(u, FULL_BITS); }
    r.saw(u);
  }
  flush(): void { if (this.bits) this.put(0, 8 - this.bits); }
}

class BitReader {
  /** Up to 32 bits waiting, the next one highest. */
  private acc = 0; private have = 0; private at: number; private readonly b: Uint8Array; private readonly end: number;
  constructor(b: Uint8Array, at: number, end: number) { this.b = b; this.at = at; this.end = end; }
  private fill(): void { while (this.have <= 24 && this.at < this.end) { this.acc |= this.b[this.at++]! << (24 - this.have); this.have += 8; } }
  private drop(n: number): void { if (n > this.have) throw new RangeError('Ghost ends early'); this.acc = n === 32 ? 0 : this.acc << n; this.have -= n; }
  private take(n: number): number { if (!n) return 0; this.fill(); const v = this.acc >>> (32 - n); this.drop(n); return v; }
  value(r: Rate): number {
    this.fill();
    const k = r.k, ones = Math.min(ESCAPE, Math.clz32(~this.acc));
    this.drop(ones < ESCAPE ? ones + 1 : ESCAPE);
    const u = ones < ESCAPE ? ones * 2 ** k + this.take(k) : this.take(FULL_BITS);
    r.saw(u);
    return u & 1 ? -(u + 1) / 2 : u / 2;
  }
  /** Only the padding of the last byte may be left. */
  get done(): boolean { return this.at === this.end && this.have < 8; }
}

/** Whole-number history of each channel, and what it says the next value will be. */
class Predictor {
  private readonly a = new Int32Array(CHANNELS); private readonly b = new Int32Array(CHANNELS); private seen = 0;
  next(c: number, cur: Int32Array): number {
    const a = this.a[c]!, b = this.b[c]!;
    if (!this.seen) return 0;
    if (c === SPD) { const dx = cur[X]! - this.a[X]!, dz = cur[Z]! - this.a[Z]!; return Math.min(4000, Math.round((Math.sqrt(dx * dx + dz * dz) * GHOST_HZ * SPEED) / POS)); }
    return c > ROLL || this.seen === 1 ? a : 2 * a - b;
  }
  push(cur: Int32Array): void { this.b.set(this.a); this.a.set(cur); this.seen++; }
}

function quantise(t: GhostTrace, i: number, out: Int32Array): void {
  const q = (v: number, scale: number, c: number): void => { const n = Number.isFinite(v) ? Math.round(v * scale) : 0; out[c] = Math.max(-LIMIT[c]!, Math.min(LIMIT[c]!, n)); };
  q(t.x[i]!, POS, X); q(t.y[i]!, POS, Y); q(t.z[i]!, POS, Z); q(t.yaw[i]!, ANGLE, YAW); q(t.pitch[i]!, LEAN, PITCH); q(t.roll[i]!, LEAN, ROLL);
  q(t.speed[i]!, SPEED, SPD); q(t.steer[i]!, STEER, STR); q(t.brake[i]!, BRAKE, BRK); out[FLG] = validFlags(t.flags[i]!);
}

/** Null when the lap cannot be kept: too long, or not the length its time says. */
export function encodeGhost(meta: GhostMeta, micros: number, trace: GhostTrace): Uint8Array | null {
  const place = GHOST_PLACES.indexOf(meta.place), car = GHOST_CARS.indexOf(meta.car);
  if (place < 0 || car < 0 || !Number.isInteger(micros) || micros < SHORTEST_LAP || micros > SLOWEST_LAP || trace.count !== samplesFor(micros) || trace.count > MAX_SAMPLES) return null;
  const buf = new Uint8Array(MAX_GHOST_BYTES), view = new DataView(buf.buffer);
  buf.set([MAGIC_0, MAGIC_1, VERSION, place, car, timeIndex(meta.time) | (weatherIndex(meta.weather) << 4), meta.colour & 15, Math.min(255, meta.cuts)]);
  view.setUint32(8, meta.course, true); view.setUint32(12, micros, true); view.setUint16(16, trace.count, true);
  const w = new BitWriter(buf, HEADER), rates = Array.from({ length: CHANNELS }, () => new Rate()), past = new Predictor(), cur = new Int32Array(CHANNELS);
  try {
    for (let i = 0; i < trace.count; i++) {
      quantise(trace, i, cur);
      for (let c = 0; c < CHANNELS; c++) w.value(cur[c]! - past.next(c, cur), rates[c]!);
      past.push(cur);
    }
    w.flush();
  } catch { return null; }
  if (w.at + TAIL > MAX_GHOST_BYTES) return null;
  view.setUint32(w.at, crc32(buf, w.at), true);
  return buf.slice(0, w.at + TAIL);
}

/** The facts at the front of a file, without reading the samples. Null when it is not a ghost of ours. */
export function readGhostHeader(b: Uint8Array): { meta: GhostMeta; micros: number; count: number } | null {
  if (b.length < HEADER + TAIL + 1 || b.length > MAX_GHOST_BYTES || b[0] !== MAGIC_0 || b[1] !== MAGIC_1 || b[2] !== VERSION) return null;
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength), place = GHOST_PLACES[b[3]!], car = GHOST_CARS[b[4]!], time = TIME_IDS[b[5]! & 15], weather = WEATHER_IDS[b[5]! >> 4], colour = b[6]!;
  const micros = view.getUint32(12, true), count = view.getUint16(16, true);
  if (!place || !car || !time || !weather || colour >= COLOURS_PER_CAR || micros < SHORTEST_LAP || micros > SLOWEST_LAP || count !== samplesFor(micros)) return null;
  // Every sample takes at least one bit per channel.
  if (count * CHANNELS > (b.length - HEADER - TAIL) * 8) return null;
  return { meta: { place, car, time, weather, colour, cuts: b[7]!, course: view.getUint32(8, true) }, micros, count };
}

/** Null for anything that is not a complete, undamaged ghost. Never throws. */
export function decodeGhost(b: Uint8Array): Ghost | null {
  const head = readGhostHeader(b); if (!head) return null;
  const end = b.length - TAIL, view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (view.getUint32(end, true) !== crc32(b, end)) return null;
  const { count } = head, t = newTrace(count), r = new BitReader(b, HEADER, end), rates = Array.from({ length: CHANNELS }, () => new Rate()), past = new Predictor(), cur = new Int32Array(CHANNELS);
  try {
    for (let i = 0; i < count; i++) {
      for (let c = 0; c < CHANNELS; c++) { const v = past.next(c, cur) + r.value(rates[c]!); if (v > LIMIT[c]! || v < (c === BRK || c === FLG ? 0 : -LIMIT[c]!)) return null; cur[c] = v; }
      past.push(cur);
      t.x[i] = cur[X]! / POS; t.y[i] = cur[Y]! / POS; t.z[i] = cur[Z]! / POS; t.yaw[i] = cur[YAW]! / ANGLE; t.pitch[i] = cur[PITCH]! / LEAN; t.roll[i] = cur[ROLL]! / LEAN;
      t.speed[i] = cur[SPD]! / SPEED; t.steer[i] = cur[STR]! / STEER; t.brake[i] = cur[BRK]! / BRAKE; t.flags[i] = cur[FLG]!;
    }
  } catch { return null; }
  return r.done ? { meta: head.meta, micros: head.micros, trace: t } : null;
}

// Text form, for links and JSON -----------------------------------------------

const DIGITS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const VALUE = new Int8Array(128).fill(-1); for (let i = 0; i < 64; i++) VALUE[DIGITS.charCodeAt(i)] = i;
export const MAX_GHOST_TEXT = Math.ceil((MAX_GHOST_BYTES * 4) / 3);

export function bytesToText(b: Uint8Array): string {
  const parts: string[] = []; let s = '';
  for (let i = 0; i < b.length; i += 3) {
    const v = (b[i]! << 16) | ((b[i + 1] ?? 0) << 8) | (b[i + 2] ?? 0), n = Math.min(3, b.length - i);
    s += DIGITS[v >>> 18]! + DIGITS[(v >>> 12) & 63]! + (n > 1 ? DIGITS[(v >>> 6) & 63]! : '') + (n > 2 ? DIGITS[v & 63]! : '');
    if (s.length > 4096) { parts.push(s); s = ''; }
  }
  return parts.join('') + s;
}
export function textToBytes(s: string): Uint8Array | null {
  if (s.length > MAX_GHOST_TEXT || s.length % 4 === 1) return null;
  const out = new Uint8Array(Math.floor((s.length * 3) / 4)); let acc = 0, bits = 0, at = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i), v = c < 128 ? VALUE[c]! : -1; if (v < 0) return null;
    acc = ((acc << 6) | v) & 0xffffff; bits += 6;
    if (bits >= 8) { bits -= 8; out[at++] = (acc >>> bits) & 255; }
  }
  return out;
}
