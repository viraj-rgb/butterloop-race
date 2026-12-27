/**
 * Physically inspired engine synthesiser, driven by a table of voice
 * parameters (src/audio/voices.ts), so every engine shares one code path.
 *
 * IMPORTANT: this class is shipped into an AudioWorklet by stringifying it
 * (`EngineCore.toString()`), so it must stay fully self-contained: no imports,
 * no references to anything outside the class body, only erasable TypeScript.
 * The same class renders offline in Node (tests, loop baking, analysis), so the
 * sound you measure is the sound that ships.
 *
 * Model, per sample:
 *  - A crank phase (one cycle = 720 degrees) fires the cylinders in the voice's
 *    firing order. Each firing opens an exhaust valve: a blowdown pulse (fast
 *    rise, slower fall) with its own random strength, width and timing jitter,
 *    sent to the cylinder's bank. Lumpy idles add a slow rpm lope and misfires.
 *  - Each bank feeds a header waveguide and a tail pipe waveguide (quarter-wave
 *    resonances, lossy inverting open ends). `merge` sets how much the banks
 *    share one collector: separate open pipes keep a cross-plane V8 lumpy.
 *  - A muffler (low-pass plus two resonant chambers plus a straight-through
 *    part), two body formants, and a load and rpm dependent brightness filter.
 *  - Intake: induction pulses excite a resonator plus turbulent noise, scaled
 *    by throttle, so the intake is loud on load and silent on overrun.
 *  - Extras from the table: turbo spool whistle and blow-off (smooth chirp or
 *    fluttering chatter), anti-lag bangs, supercharger whine, straight-cut gear
 *    whine, electric motor whirr, overrun crackle and a rev-limiter cut.
 *  - An electric car swaps the exhaust for motor orders, gear mesh and the
 *    stepped carrier of its inverter.
 *  - Small-speaker bass: the low band is rectified into its own harmonics
 *    (150 to 800 Hz), so a laptop or phone still hears the weight of a V8.
 *  - The soft clip uses first-order antiderivative anti-aliasing (ADAA), and the
 *    half-rate core is brought up with a 6-point half-band interpolator, so the
 *    distortion on load does not fold back as a metallic haze.
 *  - Inputs are smoothed per sample and pulses are tracked as events, so a voice
 *    costs well under 100 ns per sample on a laptop.
 */
export interface EngineVoiceParams {
  cylinders: number;
  /** Firing times within one 720 degree cycle (0..1), in firing order. */
  firing: readonly number[];
  /** Exhaust bank (0 or 1) of each firing. */
  banks: readonly number[];
  idleRpm: number; redlineRpm: number;
  /** Exhaust pulse width as a fraction of the cycle, and its rise fraction. */
  pulse: number; rise: number;
  /** Cycle-to-cycle strength variation at speed and at idle; timing jitter (cycle fraction); misfire chance at idle. */
  sigma: number; sigmaIdle: number; jitter: number; misfire: number;
  /** Static strength spread between cylinders (0.3 is a healthy engine, more is a lumpy old one). */
  spread: number;
  /** Idle rpm wobble (fraction) and its rate. */
  lope: number; lopeHz: number;
  /** Pipe lengths in metres, bank sharing 0..1, reflection strengths. */
  headerA: number; headerB: number; pipeA: number; pipeB: number; merge: number;
  headerRefl: number; pipeRefl: number;
  mufLp: number; open: number;
  ch1: number; ch1Q: number; ch1Gain: number;
  ch2: number; ch2Q: number; ch2Gain: number;
  f1: number; f1Q: number; f1Gain: number;
  f2: number; f2Q: number; f2Gain: number;
  brightBase: number; brightLoad: number; brightRpm: number;
  flow: number;
  intake: number; intakeHz: number; intakeNoiseHz: number;
  drive: number;
  crackle: number; popGain: number; popTone: number; antiLag: number;
  limitHz: number; limitDepth: number;
  turbo: number; spool: number; whistleLo: number; whistleHi: number;
  bov: number; bovHz: number; bovFlutter: number; bovDecay: number;
  blower: number; blowerRatio: number;
  gearWhine: number; gearWhineHz: number;
  electric: number; mguRatio: number; harvestHz: number;
  /** An electric car: the motors take the place of the exhaust. The whine is two orders of the crank and its gear teeth, `inverter` is the song of the power electronics when pulling away. */
  motor: number; motorGear: number; inverter: number;
  /** Load multiplier while a gear change cuts the torque (used by the controller). */
  shiftCut: number;
  /** Output gain that balances loudness between voices. */
  trim: number;
}

export class EngineCore {
  sr: number;
  v: EngineVoiceParams;
  n: number;
  fire: Float64Array; bank: Uint8Array; cylGain: Float64Array;
  next = 0;
  seed: number;
  tRpm = 950; tThr = 0; tLoad = 0; tCrackle = 0; tLimiter = 0; tSpeed = 0;
  rpm = 950; thr = 0; load = 0; crackle = 0; limiter = 0; speed = 0; thrSlow = 0;
  primed = false;
  kRpm: number; kLoad: number; kSlow: number; kCut: number; kSpool: number;
  phase = 0; lopePh = 0; cutPh = 0; cutGain = 1;
  // Active pulses: age (cycle fraction), width, amplitude, bank.
  pAge: Float64Array; pW: Float64Array; pInv: Float64Array; pAmp: Float64Array; pBank: Uint8Array; pNext = 0;
  hA: Float32Array; hB: Float32Array; tA: Float32Array; tB: Float32Array;
  hAi = 0; hBi = 0; tAi = 0; tBi = 0;
  hAl = 0; hBl = 0; tAl = 0; tBl = 0;
  // Biquad coefficients and states, [b0, b1, b2, a1, a2, z1, z2].
  muf: Float64Array; c1: Float64Array; c2: Float64Array; fo1: Float64Array; fo2: Float64Array;
  br1: Float64Array; br2: Float64Array; inR: Float64Array; inN: Float64Array; bovF: Float64Array;
  turb = 0; hissLp = 0; airLp = 0;
  dcX = 0; dcY = 0; dc2X = 0; dc2Y = 0; dcR: number;
  popEnv = 0; popDecay = 0.99; popLp = 0; popBody = 0; extPop = 0; popTone: number;
  boost = 0; bovEnv = 0; bovPh = 0; bovDecay: number; thrPeak = 0;
  whPh = 0; blPh = 0; gwPh = 0; emPh = 0; hvPh = 0;
  moPh = 0; mgPh = 0; mlPh = 0; pwPh = 0; pwHz = 0; moLoad = 0;
  counter = 0;
  outGain: number;
  os: number;
  kHead: number; kTail: number; kTurb: number; kHiss: number; kBody: number;
  scratch: Float32Array;
  tog = 0; h0 = 0; h1 = 0; h2 = 0; h3 = 0; h4 = 0; h5 = 0;
  // Harmonic bass: two low-pass poles, then a band around the rectified harmonics.
  kBass: number; kBhp: number; kBlp: number; bl1 = 0; bl2 = 0; bhp = 0; bhp2 = 0; blp = 0;
  // ADAA state: the previous shaper input and its antiderivative.
  adT = 0; adF = 0;

  constructor(sampleRate: number, voice: EngineVoiceParams, seed = 1) {
    const outSr = sampleRate > 8000 && sampleRate < 400000 ? sampleRate : 48000;
    // At 44.1 kHz and up the model runs at half rate and is interpolated: half the cost, nothing audible lost above 11 kHz.
    this.os = outSr >= 44100 ? 2 : 1;
    this.sr = outSr / this.os;
    this.v = voice;
    const sr = this.sr;
    // One-pole coefficients tuned at 48 kHz, kept at the same cutoff whatever the internal rate.
    const k48 = (k: number): number => 1 - Math.pow(1 - k, 48000 / sr);
    this.kHead = k48(0.35); this.kTail = k48(0.22); this.kTurb = k48(0.5); this.kHiss = k48(0.3); this.kBody = k48(0.05);
    this.scratch = new Float32Array(256);
    const pole = (hz: number): number => 1 - Math.exp(-2 * Math.PI * hz / sr);
    this.kBass = pole(110); this.kBhp = pole(190); this.kBlp = pole(900);
    this.adF = this.shapeF(0);
    this.seed = (seed | 0) || 1;
    const n = Math.max(1, Math.min(16, Math.round(voice.cylinders) || 1));
    this.n = n;
    this.fire = new Float64Array(n); this.bank = new Uint8Array(n); this.cylGain = new Float64Array(n);
    for (let k = 0; k < n; k++) {
      const f = Number(voice.firing[k]);
      // Even firing when the table has no time, plus a few degrees of static scatter.
      this.fire[k] = ((f === f ? f : k / n) + (this.rand() - 0.5) * 0.006 + 1) % 1;
      this.bank[k] = voice.banks[k] === 1 ? 1 : 0;
      this.cylGain[k] = 1 + (this.rand() - 0.5) * (voice.spread > 0 ? voice.spread : 0.3);
    }
    this.kRpm = 1 - Math.exp(-1 / (sr * 0.012));
    this.kLoad = 1 - Math.exp(-1 / (sr * 0.018));
    this.kSlow = 1 - Math.exp(-1 / (sr * 0.06));
    this.kCut = 1 - Math.exp(-1 / (sr * 0.0015));
    this.kSpool = 1 - Math.exp(-1 / (sr * Math.max(0.05, voice.spool || 0.5)));
    this.dcR = Math.exp(-2 * Math.PI * 22 / sr);
    this.popTone = 1 - Math.pow(1 - Math.max(0.05, Math.min(0.9, voice.popTone || 0.38)), 48000 / sr);
    this.bovDecay = Math.exp(-1 / (sr * Math.max(0.02, voice.bovDecay || 0.2)));
    this.pAge = new Float64Array(4).fill(9); this.pW = new Float64Array(4).fill(0.1); this.pInv = new Float64Array(4).fill(10); this.pAmp = new Float64Array(4); this.pBank = new Uint8Array(4);
    // Hot exhaust gas, roughly 520 m/s. Round trip delay = 2 L / c.
    const len = (m: number): Float32Array => new Float32Array(Math.max(4, Math.round(sr * 2 * Math.max(0.05, m) / 520)));
    this.hA = len(voice.headerA); this.hB = len(voice.headerB); this.tA = len(voice.pipeA); this.tB = len(voice.pipeB);
    const st = (): Float64Array => new Float64Array(7);
    this.muf = this.lp(st(), voice.mufLp, 0.6);
    this.c1 = this.bp(st(), voice.ch1, voice.ch1Q);
    this.c2 = this.bp(st(), voice.ch2, voice.ch2Q);
    this.fo1 = this.bp(st(), voice.f1, voice.f1Q);
    this.fo2 = this.bp(st(), voice.f2, voice.f2Q);
    this.br1 = this.lp(st(), 3000, 0.62);
    this.br2 = this.lp(st(), 6000, 0.62);
    this.inR = this.bp(st(), voice.intakeHz, 2.4);
    this.inN = this.bp(st(), voice.intakeNoiseHz, 1.1);
    this.bovF = this.bp(st(), voice.bovHz || 1500, 2.5);
    this.outGain = 0.5 * (voice.trim > 0 ? voice.trim : 1);
  }

  /**
   * Antiderivative of the soft clip f(t) = t (27 + t^2) / (27 + 9 t^2), which is
   * t / 9 + 24 t / (9 t^2 + 27); past |t| = 3 the clip holds at 1, so F grows linearly.
   */
  shapeF(t: number): number {
    const a = t < 0 ? -t : t;
    if (a <= 3) return t * t / 18 + 1.3333333333333333 * Math.log(9 * t * t + 27);
    return 6.742841636165626 + (a - 3);
  }

  /** Uniform 0..1 from xorshift32 (only for rare events; the sample loop inlines its own). */
  rand(): number {
    let x = this.seed;
    x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
    this.seed = x || 1;
    return (x >>> 0) / 4294967296;
  }

  lp(st: Float64Array, f: number, q: number): Float64Array {
    const w = 2 * Math.PI * Math.max(20, Math.min(f || 1000, this.sr * 0.45)) / this.sr;
    const cw = Math.cos(w), al = Math.sin(w) / (2 * q), a0 = 1 + al;
    st[0] = (1 - cw) / 2 / a0; st[1] = (1 - cw) / a0; st[2] = (1 - cw) / 2 / a0;
    st[3] = -2 * cw / a0; st[4] = (1 - al) / a0;
    return st;
  }

  bp(st: Float64Array, f: number, q: number): Float64Array {
    const w = 2 * Math.PI * Math.max(20, Math.min(f || 1000, this.sr * 0.45)) / this.sr;
    const cw = Math.cos(w), al = Math.sin(w) / (2 * Math.max(0.2, q || 1)), a0 = 1 + al;
    st[0] = al / a0; st[1] = 0; st[2] = -al / a0;
    st[3] = -2 * cw / a0; st[4] = (1 - al) / a0;
    return st;
  }

  /** Targets for the next block. Non-finite values are ignored. */
  setTargets(rpm: number, throttle: number, load: number, crackle: number, limiter: number, speed = 0): void {
    const ok = (x: number): boolean => x === x && Math.abs(x) !== Infinity;
    if (ok(rpm)) this.tRpm = Math.max(150, Math.min(20000, rpm));
    if (ok(throttle)) this.tThr = Math.max(0, Math.min(1, throttle));
    if (ok(load)) this.tLoad = Math.max(0, Math.min(1, load));
    if (ok(crackle)) this.tCrackle = Math.max(0, Math.min(1, crackle));
    if (ok(limiter)) this.tLimiter = Math.max(0, Math.min(1, limiter));
    if (ok(speed)) this.tSpeed = Math.max(0, Math.min(120, Math.abs(speed)));
    if (!this.primed) {
      // The first targets are taken as they are, so a fresh voice starts at its rpm.
      this.primed = true;
      this.rpm = this.tRpm; this.thr = this.tThr; this.thrSlow = this.tThr; this.load = this.tLoad; this.speed = this.tSpeed;
    }
  }

  /** An external backfire: a single strong pop. */
  pop(strength: number): void {
    if (strength === strength && strength > 0) this.extPop = Math.min(3, strength);
  }

  /** Called on each firing: pulse strength, misfires, pops. */
  fireOne(k: number, rpmN: number, idleness: number, cutting: boolean): void {
    const v = this.v;
    const g = (this.rand() + this.rand() + this.rand() - 1.5) * 1.15;
    const sigma = v.sigma + (v.sigmaIdle - v.sigma) * idleness;
    let a = this.cylGain[k]! * Math.max(0.05, 1 + sigma * g);
    if (idleness > 0.3 && this.rand() < v.misfire * idleness) a *= 0.15;
    const slot = this.pNext; this.pNext = (slot + 1) & 3;
    this.pAge[slot] = -this.rand() * v.jitter * (0.4 + 0.6 * (1 - rpmN));
    const w = v.pulse * (0.88 + this.rand() * 0.24);
    this.pW[slot] = w; this.pInv[slot] = 1 / w;
    this.pAmp[slot] = a;
    this.pBank[slot] = this.bank[k]!;
    // Overrun crackle, anti-lag bangs and limiter cut pops.
    const offThrottle = this.thr < 0.15 && rpmN > 0.25 ? 1 : 0;
    // Rates in pops per second, turned into a chance per firing.
    const perSecond = this.crackle * v.crackle * 28 + v.antiLag * offThrottle * 9 + (cutting ? 6 * v.crackle + 12 * v.antiLag : 0);
    const p = perSecond * 120 / Math.max(200, this.rpm * this.n);
    if (p > 0 && this.rand() < p) {
      const big = v.antiLag * offThrottle;
      this.popEnv = Math.max(this.popEnv, (0.7 + this.rand() * 1.5) * (1 + big * 0.8));
      this.popDecay = Math.exp(-1 / (this.sr * (0.0012 + this.rand() * 0.004 + big * 0.006)));
    }
  }

  /** Render `count` samples at the output rate. */
  render(out: Float32Array, start: number, count: number): void {
    if (this.os === 1) { this.renderCore(out, start, count); return; }
    const need = Math.floor((count + 1 - this.tog) / 2);
    if (this.scratch.length < need) this.scratch = new Float32Array(need);
    const x = this.scratch;
    if (need > 0) this.renderCore(x, 0, need);
    // 6-point half-band interpolation (Lagrange midpoint): flatter to 9 kHz and about
    // 20 dB more image rejection than 4 points, for three extra multiplies per sample.
    let h0 = this.h0, h1 = this.h1, h2 = this.h2, h3 = this.h3, h4 = this.h4, h5 = this.h5, tog = this.tog, k = 0;
    for (let i = 0; i < count; i++) {
      if (tog === 0) { h0 = h1; h1 = h2; h2 = h3; h3 = h4; h4 = h5; h5 = x[k++]!; out[start + i] = h2; }
      else out[start + i] = (150 * (h2 + h3) - 25 * (h1 + h4) + 3 * (h0 + h5)) * 0.00390625;
      tog ^= 1;
    }
    this.h0 = h0; this.h1 = h1; this.h2 = h2; this.h3 = h3; this.h4 = h4; this.h5 = h5; this.tog = tog;
  }

  renderCore(out: Float32Array, start: number, count: number): void {
    const v = this.v, sr = this.sr, n = this.n, invSr = 1 / sr;
    const kHead = this.kHead, kTail = this.kTail, kTurb = this.kTurb, kHiss = this.kHiss, kBody = this.kBody;
    const fire = this.fire;
    const pAge = this.pAge, pW = this.pW, pInv = this.pInv, pAmp = this.pAmp, pBank = this.pBank;
    const hA = this.hA, hB = this.hB, tA = this.tA, tB = this.tB;
    const hAn = hA.length, hBn = hB.length, tAn = tA.length, tBn = tB.length;
    const kRpm = this.kRpm, kLoad = this.kLoad, kSlow = this.kSlow, kCut = this.kCut, kSpool = this.kSpool;
    const idleRpm = v.idleRpm, span = Math.max(500, v.redlineRpm - v.idleRpm);
    const rise0 = v.rise, flowAmt = v.flow, intakeAmt = v.intake, drive0 = v.drive;
    const hRef = v.headerRefl, tRef = v.pipeRefl, merge = 0.5 * v.merge, keep = 1 - merge;
    const open = v.open, g1 = v.ch1Gain, g2 = v.ch2Gain, gf1 = v.f1Gain, gf2 = v.f2Gain;
    const turbo = v.turbo, blower = v.blower, gearW = v.gearWhine, elec = v.electric, bovAmt = v.bov, motor = v.motor, motorGear = v.motorGear, inverter = v.inverter;
    const popTone = this.popTone, popGain = 0.5 * v.popGain, outGain = this.outGain, dcR = this.dcR;
    const lopeAmt = v.lope, lopeInc = v.lopeHz * invSr, cutInc = v.limitHz * invSr, cutDepth = v.limitDepth;
    const bovFlInc = v.bovFlutter * invSr, bovDecay = this.bovDecay;
    const antiLag = v.antiLag, whLo = v.whistleLo, whSpan = v.whistleHi - v.whistleLo;
    const blInc = v.blowerRatio * invSr / 60, gwInc = v.gearWhineHz * invSr, emInc = v.mguRatio * invSr / 60, hvInc = v.harvestHz * invSr;
    const brBase = v.brightBase, brLoad = v.brightLoad, brRpm = v.brightRpm;
    // Filter coefficients and states into locals.
    const M = this.muf, C1 = this.c1, C2 = this.c2, F1 = this.fo1, F2 = this.fo2, B1 = this.br1, B2 = this.br2, IR = this.inR, IN = this.inN, BV = this.bovF;
    const m0 = M[0]!, m1 = M[1]!, m3 = M[3]!, m4 = M[4]!; let mz1 = M[5]!, mz2 = M[6]!;
    const c10 = C1[0]!, c13 = C1[3]!, c14 = C1[4]!; let c1z1 = C1[5]!, c1z2 = C1[6]!;
    const c20 = C2[0]!, c23 = C2[3]!, c24 = C2[4]!; let c2z1 = C2[5]!, c2z2 = C2[6]!;
    const f10 = F1[0]!, f13 = F1[3]!, f14 = F1[4]!; let f1z1 = F1[5]!, f1z2 = F1[6]!;
    const f20 = F2[0]!, f23 = F2[3]!, f24 = F2[4]!; let f2z1 = F2[5]!, f2z2 = F2[6]!;
    const i0 = IR[0]!, i3 = IR[3]!, i4 = IR[4]!; let iz1 = IR[5]!, iz2 = IR[6]!;
    const j0 = IN[0]!, j3 = IN[3]!, j4 = IN[4]!; let jz1 = IN[5]!, jz2 = IN[6]!;
    const v0 = BV[0]!, v3 = BV[3]!, v4 = BV[4]!; let vz1 = BV[5]!, vz2 = BV[6]!;
    let b10 = B1[0]!, b11 = B1[1]!, b13 = B1[3]!, b14 = B1[4]!, b1z1 = B1[5]!, b1z2 = B1[6]!;
    let b20 = B2[0]!, b21 = B2[1]!, b23 = B2[3]!, b24 = B2[4]!, b2z1 = B2[5]!, b2z2 = B2[6]!;
    let x = this.seed | 0, counter = this.counter;
    let rpm = this.rpm, load = this.load, thr = this.thr, crackle = this.crackle, limiter = this.limiter, speed = this.speed;
    let phase = this.phase, nextK = this.next, cutGain = this.cutGain, cutPh = this.cutPh, lopePh = this.lopePh;
    let hAi = this.hAi, hBi = this.hBi, tAi = this.tAi, tBi = this.tBi, hAl = this.hAl, hBl = this.hBl, tAl = this.tAl, tBl = this.tBl;
    let turb = this.turb, hissLp = this.hissLp, airLp = this.airLp, popEnv = this.popEnv, popLp = this.popLp, popBody = this.popBody;
    let boost = this.boost, bovEnv = this.bovEnv, bovPh = this.bovPh, thrSlow = this.thrSlow, thrPeak = this.thrPeak;
    let moPh = this.moPh, mgPh = this.mgPh, mlPh = this.mlPh, pwPh = this.pwPh, pwHz = this.pwHz, moLoad = this.moLoad;
    let whPh = this.whPh, blPh = this.blPh, gwPh = this.gwPh, emPh = this.emPh, hvPh = this.hvPh;
    let dcX = this.dcX, dcY = this.dcY, dc2X = this.dc2X, dc2Y = this.dc2Y;
    const kBass = this.kBass, kBhp = this.kBhp, kBlp = this.kBlp;
    let bl1 = this.bl1, bl2 = this.bl2, bhp = this.bhp, bhp2 = this.bhp2, blp = this.blp, adT = this.adT, adF = this.adF;
    const tR = this.tRpm, tT = this.tThr, tL = this.tLoad, tC = this.tCrackle, tLim = this.tLimiter, tS = this.tSpeed;
    let rpmN = Math.max(0, Math.min(1, (rpm - idleRpm) / span));
    let idleness = Math.max(0, Math.min(1, 1 - (rpm - idleRpm) / (0.5 * idleRpm + 1)));
    let rise = rise0 * (1.2 - 0.6 * load), amp = 0.22 + 0.78 * load, drive = drive0 * (0.6 + 0.6 * load), cutting = false;
    let invRise = 1 / rise, invFall = 1 / (1 - rise), invDrive = 1 / drive;
    const inv120 = invSr / 120;
    if (this.extPop > 0) { popEnv = Math.max(popEnv, this.extPop); this.popDecay = Math.exp(-1 / (sr * 0.006)); this.extPop = 0; }
    let popDecay = this.popDecay;
    for (let i = 0; i < count; i++) {
      rpm += (tR - rpm) * kRpm; load += (tL - load) * kLoad; thr += (tT - thr) * kLoad;
      crackle += (tC - crackle) * kSlow; limiter += (tLim - limiter) * kSlow; speed += (tS - speed) * kSlow;
      thrSlow += (thr - thrSlow) * kSlow;
      if ((counter++ & 15) === 0) {
        rpmN = Math.max(0, Math.min(1, (rpm - idleRpm) / span));
        idleness = Math.max(0, Math.min(1, 1 - (rpm - idleRpm) / (0.5 * idleRpm + 1)));
        rise = rise0 * (1.2 - 0.6 * load);
        amp = 0.22 + 0.78 * load;
        drive = drive0 * (0.6 + 0.6 * load);
        invRise = 1 / rise; invFall = 1 / (1 - rise); invDrive = 1 / drive;
        if ((counter & 63) === 1) {
          // Brightness opens with load and rpm; two poles keep the overrun dark.
          const fc = brBase + brLoad * load * (0.3 + 0.7 * rpmN) + brRpm * rpmN;
          this.lp(B1, fc * (1 - 0.35 * turbo * boost), 0.62); this.lp(B2, fc * 2.2, 0.62);
          b10 = B1[0]!; b11 = B1[1]!; b13 = B1[3]!; b14 = B1[4]!;
          b20 = B2[0]!; b21 = B2[1]!; b23 = B2[3]!; b24 = B2[4]!;
        }
      }
      // Lumpy idle: the rpm breathes slowly.
      let dph = rpm * inv120;
      if (lopeAmt > 0) {
        lopePh += lopeInc; if (lopePh >= 1) lopePh -= 1;
        const lw = lopePh * 2 - 1;
        dph *= 1 + lopeAmt * idleness * 4 * lw * (1 - Math.abs(lw));
      }
      // Rev limiter: an ignition cut pattern.
      cutPh += cutInc; if (cutPh >= 1) cutPh -= 1;
      cutting = limiter > 0.5 && cutPh < 0.42;
      cutGain += ((cutting ? cutDepth : 1) - cutGain) * kCut;

      const prevPhase = phase;
      phase += dph;
      if (phase >= 1) phase -= 1;
      // Firing events (phase can wrap; handle at most one firing per sample).
      const fk = fire[nextK]!;
      const crossed = prevPhase <= phase ? prevPhase < fk && fk <= phase : prevPhase < fk || fk <= phase;
      if (crossed) {
        // fireOne works on fields: hand it the live values and take its pop back.
        this.seed = x; this.thr = thr; this.rpm = rpm; this.crackle = crackle; this.popEnv = popEnv;
        this.fireOne(nextK, rpmN, idleness, cutting);
        x = this.seed; popEnv = this.popEnv; popDecay = this.popDecay;
        if (++nextK >= n) nextK = 0;
      }
      // Pulses and induction.
      let exA = 0, exB = 0, env = 0, ind = 0;
      for (let s = 0; s < 4; s++) {
        const age = pAge[s]! + dph;
        pAge[s] = age;
        const w = pW[s]!;
        if (age >= 0 && age < w * 1.5) {
          const u = age * pInv[s]!;
          if (u < 1) {
            let sh: number;
            if (u < rise) { const a = u * invRise; sh = a * a; } else { const b = (1 - u) * invFall; sh = b * b * b; }
            const val = sh * pAmp[s]!;
            if (pBank[s] === 0) exA += val; else exB += val;
            env += sh;
          }
          const ui = u * 0.6667;
          ind += 4 * ui * (1 - ui) * pAmp[s]!;
        }
      }
      exA *= amp * cutGain; exB *= amp * cutGain;
      // Random numbers, inline xorshift.
      x ^= x << 13; x ^= x >>> 17; x ^= x << 5; const r1 = x / 2147483648;
      x ^= x << 13; x ^= x >>> 17; x ^= x << 5; const r2 = x / 2147483648;
      x ^= x << 13; x ^= x >>> 17; x ^= x << 5; const r3 = x / 2147483648;
      // Turbulent flow noise shaped by the blowdown envelope, plus a steady part.
      const flow = (env * (0.35 + 0.9 * load) + 0.1 + 0.25 * rpmN * (0.3 + load)) * cutGain * flowAmt;
      turb += (r1 - turb) * kTurb;
      const nA = (r2 + turb) * flow * 0.32, nB = (r3 - turb) * flow * 0.32;
      // Headers, then the tail pipes.
      const dA = hA[hAi]!; hAl += (dA - hAl) * kHead; const yA = exA + nA - hRef * hAl; hA[hAi] = yA; if (++hAi >= hAn) hAi = 0;
      const dB = hB[hBi]!; hBl += (dB - hBl) * kHead; const yB = exB + nB - hRef * hBl; hB[hBi] = yB; if (++hBi >= hBn) hBi = 0;
      const inA = yA * keep + yB * merge, inB = yB * keep + yA * merge;
      const eA = tA[tAi]!; tAl += (eA - tAl) * kTail; const zA = inA - tRef * tAl; tA[tAi] = zA; if (++tAi >= tAn) tAi = 0;
      const eB = tB[tBi]!; tBl += (eB - tBl) * kTail; const zB = inB - tRef * tBl; tB[tBi] = zB; if (++tBi >= tBn) tBi = 0;
      const z = (zA + zB) * 0.5;
      // Muffler: low-pass path, two chambers, straight-through part.
      const ym = m0 * z + mz1; mz1 = m1 * z - m3 * ym + mz2; mz2 = m0 * z - m4 * ym;
      const y1 = c10 * z + c1z1; c1z1 = -c13 * y1 + c1z2; c1z2 = -c10 * z - c14 * y1;
      const y2 = c20 * z + c2z1; c2z1 = -c23 * y2 + c2z2; c2z2 = -c20 * z - c24 * y2;
      const mo = ym + y1 * g1 + y2 * g2 + z * open;
      // Body formants.
      const q1 = f10 * mo + f1z1; f1z1 = -f13 * q1 + f1z2; f1z2 = -f10 * mo - f14 * q1;
      const q2 = f20 * mo + f2z1; f2z1 = -f23 * q2 + f2z2; f2z2 = -f20 * mo - f24 * q2;
      const fm = mo + q1 * gf1 + q2 * gf2;
      const bo = b10 * fm + b1z1; b1z1 = b11 * fm - b13 * bo + b1z2; b1z2 = b10 * fm - b14 * bo;
      let ex = b20 * bo + b2z1; b2z1 = b21 * bo - b23 * ex + b2z2; b2z2 = b20 * bo - b24 * ex;

      // Pops enter after the pipes so they stay sharp: low-passed noise and a low body.
      let pop = 0;
      if (popEnv > 0.001) {
        popLp += (r1 - popLp) * popTone;
        popBody += (popLp - popBody) * kBody;
        pop = (popLp * 1.4 + popBody * 2.5) * popEnv * popGain;
        popEnv *= popDecay;
      } else popEnv = 0;

      // Intake: resonator excited by induction pulses, plus turbulent noise, scaled by throttle.
      const ithr = thr * (0.25 + 0.75 * rpmN) * intakeAmt;
      const xi = ind * ithr * 0.3;
      const yi = i0 * xi + iz1; iz1 = -i3 * yi + iz2; iz2 = -i0 * xi - i4 * yi;
      const xn = r2 * ind * ithr * 0.14;
      const yn = j0 * xn + jz1; jz1 = -j3 * yn + jz2; jz2 = -j0 * xn - j4 * yn;
      // Mechanical hiss: high-passed noise.
      const hn = r3 * (0.0025 + thr * rpmN * 0.01);
      hissLp += (hn - hissLp) * kHiss;
      ex += yi * 0.9 + yn + (hn - hissLp);

      if (turbo > 0 || bovAmt > 0) {
        // Spool follows load and rpm; anti-lag keeps it spinning off throttle.
        const want = Math.max(load * (0.2 + 0.8 * rpmN), antiLag * rpmN * 0.8);
        // A wheel is slow to wake at low revs, eager at high revs, and coasts down on its own.
        boost += (want - boost) * kSpool * (want > boost ? 0.55 + 0.9 * rpmN : 0.7);
        // Blow-off on a sharp lift while spooled.
        if (thr > thrPeak) thrPeak = thr; else thrPeak += (thr - thrPeak) * 0.0005;
        if (thrPeak - thr > 0.4 && boost > 0.3 && bovEnv < 0.05) { bovEnv = boost; thrPeak = thr; }
        if (turbo > 0) {
          const wf = whLo + whSpan * boost;
          whPh += wf * invSr * (1 + r1 * 0.004); if (whPh >= 1) whPh -= 1;
          const wx = whPh * 2 - 1, ws = 4 * wx * (1 - Math.abs(wx));
          // Blade-pass overtone, and intake air as a narrow band of noise that rides on the whistle.
          const p2 = (whPh < 0.5 ? whPh : whPh - 0.5) * 4 - 1, w2 = 4 * p2 * (1 - Math.abs(p2));
          airLp += (r2 - airLp) * 0.045;
          ex += (ws + 0.22 * w2 * boost) * boost * boost * turbo * 0.05 * (0.4 + 0.6 * thr) + airLp * ws * boost * turbo * 0.34 * (0.25 + 0.75 * thr);
        }
        if (bovEnv > 0.002) {
          let fl = 1;
          if (bovFlInc > 0) { bovPh += bovFlInc; if (bovPh >= 1) bovPh -= 1; fl = bovPh < 0.45 ? 1 : 0.12; }
          const xb = r2 * bovEnv * fl;
          const yb = v0 * xb + vz1; vz1 = -v3 * yb + vz2; vz2 = -v0 * xb - v4 * yb;
          ex += yb * bovAmt * 0.6;
          bovEnv *= bovDecay;
        } else bovEnv = 0;
      }
      if (blower > 0) {
        // Supercharger whine locked to the crank, rising with load.
        blPh += rpm * blInc; if (blPh >= 1) blPh -= 1;
        const bx = blPh * 2 - 1, bs = 4 * bx * (1 - Math.abs(bx));
        let b2 = blPh * 2; if (b2 >= 1) b2 -= 1; const cx = b2 * 2 - 1, cs = 4 * cx * (1 - Math.abs(cx));
        ex += (bs + 0.35 * cs) * blower * 0.02 * (0.25 + 0.75 * load) * (0.3 + 0.7 * rpmN);
      }
      if (gearW > 0) {
        // Straight-cut gears whine with road speed, more on overrun.
        gwPh += speed * gwInc; if (gwPh >= 1) gwPh -= 1;
        const gx = gwPh * 2 - 1, gs = 4 * gx * (1 - Math.abs(gx));
        const sp = Math.min(1, speed / 60);
        ex += gs * gearW * 0.012 * sp * (0.6 + 0.6 * (1 - load));
      }
      if (elec > 0) {
        // Motor whirr: deploy follows the crank on load, harvest follows speed off throttle.
        emPh += rpm * emInc; if (emPh >= 1) emPh -= 1;
        hvPh += speed * hvInc; if (hvPh >= 1) hvPh -= 1;
        const ex1 = emPh * 2 - 1, es = 4 * ex1 * (1 - Math.abs(ex1));
        const hx = hvPh * 2 - 1, hs = 4 * hx * (1 - Math.abs(hx));
        const sp = Math.min(1, speed / 70);
        ex += (es * load * (0.3 + 0.7 * rpmN) + hs * (1 - thr) * sp * 0.8) * elec * 0.02;
      }
      if (motor > 0) {
        // Off the throttle the motors turn into generators, quieter and with more of the gears.
        moLoad += ((thr > 0.05 ? load : 0.4 * rpmN) - moLoad) * kSlow;
        const wind = Math.min(1, rpm / 1800);
        moPh += rpm * invSr * 0.1; if (moPh >= 1) moPh -= 1;
        mgPh += rpm * invSr * motorGear / 60; if (mgPh >= 1) mgPh -= 1;
        mlPh += rpm * invSr * 0.025; if (mlPh >= 1) mlPh -= 1;
        const a1 = moPh * 2 - 1, o1 = 4 * a1 * (1 - Math.abs(a1));
        let p2 = moPh * 2; if (p2 >= 1) p2 -= 1; const a2 = p2 * 2 - 1, o2 = 4 * a2 * (1 - Math.abs(a2));
        const a3 = mgPh * 2 - 1, o3 = 4 * a3 * (1 - Math.abs(a3));
        const a4 = mlPh * 2 - 1, o4 = 4 * a4 * (1 - Math.abs(a4));
        // The carrier climbs in steps and drops back, the way trains sing out of a station, then hides behind the whine.
        const r = rpm / 1100, step = Math.floor(r), frac = r - step;
        const want = step < 5 ? 620 * Math.pow(2, (step * 2 + (step > 2 ? 1 : 0)) / 12) * (1 + 0.02 * frac) : 1250 + rpm * 0.16;
        pwHz += (want - pwHz) * kLoad;
        pwPh += pwHz * invSr; if (pwPh >= 1) pwPh -= 1;
        const a5 = pwPh * 2 - 1, o5 = 4 * a5 * (1 - Math.abs(a5));
        const song = inverter * wind * (0.35 + 0.65 * load) * (rpm < 5500 ? 1 : Math.max(0.12, 1 - (rpm - 5500) / 4500));
        ex = ex * 0.03 + motor * wind * (0.22 + 0.78 * moLoad) * (0.085 * o1 * (0.45 + 0.55 * rpmN) + 0.03 * o2 * rpmN + 0.04 * o3 * (1.1 - 0.5 * load) + 0.075 * o4 * (1 - 0.5 * rpmN))
          + song * 0.05 * o5 * (0.7 + 0.3 * o4) + r1 * 0.006 * wind * load;
      }

      // DC blocker, soft clip (rational tanh), second DC blocker.
      const dc = ex - dcX + dcR * dcY; dcX = ex; dcY = dc;
      let t = dc * drive;
      t = t > 12 ? 12 : t < -12 ? -12 : t;
      // ADAA: the mean of the clip over the step from the last input, so harmonics
      // past Nyquist are strongly reduced instead of folding back.
      const fT = this.shapeF(t), dT = t - adT;
      let sh: number;
      if (dT > 1e-5 || dT < -1e-5) sh = (fT - adF) / dT;
      else { let m = 0.5 * (t + adT); m = m > 3 ? 3 : m < -3 ? -3 : m; sh = m * (27 + m * m) / (27 + 9 * m * m); }
      adT = t; adF = fT;
      // Small-speaker bass: the rectified low band carries the firing rhythm as harmonics.
      bl1 += (dc - bl1) * kBass; bl2 += (bl1 - bl2) * kBass;
      // Two high-pass poles keep the new harmonics above the sub-bass that small speakers drop.
      const rect = (bl2 < 0 ? -bl2 : bl2) * 1.25;
      bhp += (rect - bhp) * kBhp; const hp1 = rect - bhp; bhp2 += (hp1 - bhp2) * kBhp;
      blp += ((hp1 - bhp2) - blp) * kBlp;
      // Bangs skip the engine's saturation so they stay sharp; their own soft clip bounds them.
      let pp = pop * 2.2;
      pp = pp > 3 ? 3 : pp < -3 ? -3 : pp;
      const s0 = sh * invDrive + blp + pp * (27 + pp * pp) / (27 + 9 * pp * pp) * 0.3;
      const o = s0 - dc2X + dcR * dc2Y; dc2X = s0; dc2Y = o;
      out[start + i] = o * outGain;
    }
    this.seed = x || 1; this.counter = counter & 0xffff;
    this.rpm = rpm; this.load = load; this.thr = thr; this.crackle = crackle; this.limiter = limiter; this.speed = speed;
    this.phase = phase; this.next = nextK; this.cutGain = cutGain; this.cutPh = cutPh; this.lopePh = lopePh;
    this.hAi = hAi; this.hBi = hBi; this.tAi = tAi; this.tBi = tBi; this.hAl = hAl; this.hBl = hBl; this.tAl = tAl; this.tBl = tBl;
    this.turb = turb; this.hissLp = hissLp; this.airLp = airLp; this.popEnv = popEnv; this.popLp = popLp; this.popBody = popBody; this.popDecay = popDecay;
    this.boost = boost; this.bovEnv = bovEnv; this.bovPh = bovPh; this.thrSlow = thrSlow; this.thrPeak = thrPeak;
    this.whPh = whPh; this.blPh = blPh; this.gwPh = gwPh; this.emPh = emPh; this.hvPh = hvPh;
    this.moPh = moPh; this.mgPh = mgPh; this.mlPh = mlPh; this.pwPh = pwPh; this.pwHz = pwHz; this.moLoad = moLoad;
    this.dcX = dcX; this.dcY = dcY; this.dc2X = dc2X; this.dc2Y = dc2Y;
    // Flush tiny states so long silences cannot slow the worklet with denormals.
    this.bl1 = Math.abs(bl1) < 1e-20 ? 0 : bl1; this.bl2 = Math.abs(bl2) < 1e-20 ? 0 : bl2;
    this.bhp = Math.abs(bhp) < 1e-20 ? 0 : bhp; this.bhp2 = Math.abs(bhp2) < 1e-20 ? 0 : bhp2; this.blp = Math.abs(blp) < 1e-20 ? 0 : blp;
    this.adT = adT; this.adF = adF;
    M[5] = mz1; M[6] = mz2; C1[5] = c1z1; C1[6] = c1z2; C2[5] = c2z1; C2[6] = c2z2;
    F1[5] = f1z1; F1[6] = f1z2; F2[5] = f2z1; F2[6] = f2z2; IR[5] = iz1; IR[6] = iz2; IN[5] = jz1; IN[6] = jz2; BV[5] = vz1; BV[6] = vz2;
    B1[5] = b1z1; B1[6] = b1z2; B2[5] = b2z1; B2[6] = b2z2;
  }
}
