/**
 * The player car's continuous sounds: tyres per surface, musical squeal,
 * road roar, wet hiss and spray, kerbs, verge, gravel, dirt, stones, tread
 * hum, wind, air rush, boost and scrape. Fixed node count: every layer is
 * built once and only its gain, filter and rate move.
 */
import type { CarState } from '../core/types.ts';
import type { CarId } from '../core/cars.ts';
import type { MapId } from '../core/modes.ts';
import { clamp } from '../core/math.ts';
import { LEVEL } from './levels.ts';
import { finite, windMix } from './mix.ts';
import { SFX_ASSETS } from './manifest.ts';
import { disconnect, loopSource, ramp, stopSource } from './nodes.ts';
import type { OneShots } from './one-shots.ts';
import type { SurfaceClass } from '../core/conditions.ts';
import { airRush, surfaceMix } from './surface-mix.ts';

interface Layer { gain: GainNode; filter: BiquadFilterNode | null; src: AudioBufferSourceNode | null; target: number }

export interface CarKit {
  ctx: AudioContext;
  dest: AudioNode;
  get(key: string): AudioBuffer | undefined;
  shots: OneShots;
  shotDest: AudioNode;
  rand(): number;
}

/** Ratio of the tyre's second carcass mode to the squeal note. */
const MODE_RATIO = 1.47;

type FilterSpec = { type: BiquadFilterType; f: number; q: number };

export class CarSounds {
  private layers = new Map<string, Layer>();
  private noise = new Map<string, AudioBufferSourceNode>();
  private oscs: OscillatorNode[] = [];
  private extra: AudioNode[] = [];
  private toneFilter: BiquadFilterNode | null = null;
  private humOsc: OscillatorNode | null = null;
  // Second carcass mode of the tyre: an inharmonic partial, so the howl is not one synth note.
  private modeOsc: OscillatorNode | null = null;
  private modeFilter: BiquadFilterNode | null = null;
  private wander = 0; private judder = 0;
  private pingDebt = 0;
  private airTime = 0;
  private beat = 0;
  private boostOn = false;
  private vib = 0;

  constructor(private readonly kit: CarKit) {}

  get active(): number { let n = 0; for (const l of this.layers.values()) if (l.target > 0.001) n++; return n; }

  /** Build every layer whose sound is available. Safe to call again after more files decode. */
  build(): void {
    const { ctx } = this.kit;
    const asset = (id: string): number | undefined => SFX_ASSETS.find((a) => a.id === id)?.loop;
    const add = (key: string, buf: AudioBuffer | undefined, loop: number | undefined, f?: FilterSpec): void => {
      if (this.layers.has(key) || !buf) return;
      const l = this.layer(key, f);
      l.src = loopSource(ctx, buf, l.filter ?? l.gain, loop, this.kit.rand());
    };
    add('squeal', this.kit.get('tyre_squeal'), asset('tyre_squeal'));
    add('scrub', this.kit.get('tyre_scrub'), asset('tyre_scrub'), { type: 'lowpass', f: 2500, q: 0.7 });
    add('gravel', this.kit.get('gravel'), asset('gravel'), { type: 'lowpass', f: 4000, q: 0.6 });
    add('scrape', this.kit.get('scrape'), asset('scrape'));
    add('kerb', this.kit.get('kerb'), undefined, { type: 'lowpass', f: 1800, q: 0.7 });
    add('thump', this.kit.get('kerb'), undefined, { type: 'lowpass', f: 160, q: 0.8 });
    // Noise-fed layers share two noise sources.
    this.fan('noiseA', [
      ['roar', { type: 'lowpass', f: 400, q: 0.7 }], ['verge', { type: 'bandpass', f: 900, q: 0.6 }],
      ['dirtSlide', { type: 'bandpass', f: 1100, q: 0.9 }], ['wind', { type: 'lowpass', f: 400, q: 0.6 }],
    ]);
    this.fan('noiseB', [
      ['hiss', { type: 'bandpass', f: 4200, q: 0.8 }], ['spray', { type: 'highpass', f: 2200, q: 0.7 }],
      ['airRush', { type: 'bandpass', f: 600, q: 1.2 }], ['boost', { type: 'bandpass', f: 400, q: 1.4 }],
    ]);
    this.buildOscillators();
  }

  private layer(key: string, f?: FilterSpec): Layer {
    const ctx = this.kit.ctx;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.connect(this.kit.dest);
    let filter: BiquadFilterNode | null = null;
    if (f) {
      filter = ctx.createBiquadFilter();
      filter.type = f.type; filter.frequency.value = f.f; filter.Q.value = f.q;
      filter.connect(gain);
    }
    const l: Layer = { gain, filter, src: null, target: 0 };
    this.layers.set(key, l);
    return l;
  }

  private fan(noiseKey: string, outs: Array<[string, FilterSpec]>): void {
    if (this.noise.has(noiseKey)) return;
    const buf = this.kit.get(noiseKey);
    if (!buf) return;
    const ctx = this.kit.ctx;
    const split = ctx.createGain();
    const src = loopSource(ctx, buf, split, undefined, this.kit.rand());
    if (!src) { disconnect(split); return; }
    this.noise.set(noiseKey, src);
    this.extra.push(split);
    for (const [key, f] of outs) { const l = this.layer(key, f); split.connect(l.filter!); }
  }

  private buildOscillators(): void {
    if (this.oscs.length || typeof this.kit.ctx.createOscillator !== 'function') return;
    const ctx = this.kit.ctx;
    try {
      // Musical squeal: two detuned triangles through a resonant band-pass.
      const tone = this.layer('tone');
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass'; bp.frequency.value = 1000; bp.Q.value = 3;
      bp.connect(tone.gain);
      this.toneFilter = bp;
      for (const cents of [-7, 7]) {
        const o = ctx.createOscillator();
        o.type = 'triangle'; o.frequency.value = 1000; o.detune.value = cents;
        o.connect(bp); o.start();
        this.oscs.push(o);
      }
      const bp2 = ctx.createBiquadFilter();
      bp2.type = 'bandpass'; bp2.frequency.value = MODE_RATIO * 1000; bp2.Q.value = 5;
      const g2 = ctx.createGain(); g2.gain.value = 0.45;
      bp2.connect(g2); g2.connect(tone.gain);
      const o2 = ctx.createOscillator();
      o2.type = 'sine'; o2.frequency.value = MODE_RATIO * 1000;
      o2.connect(bp2); o2.start();
      this.oscs.push(o2); this.modeOsc = o2; this.modeFilter = bp2; this.extra.push(bp2, g2);
      // Monster tread hum.
      const hum = this.layer('hum', { type: 'lowpass', f: 320, q: 0.9 });
      const h = ctx.createOscillator();
      h.type = 'sawtooth'; h.frequency.value = 60;
      h.connect(hum.filter!); h.start();
      this.oscs.push(h);
      this.humOsc = h;
    } catch { /* oscillators are optional */ }
  }

  private set(key: string, level: number, now: number, tc = 0.05): void {
    const l = this.layers.get(key);
    if (!l) return;
    const v = Math.max(0, finite(level, 0));
    l.target = v;
    ramp(l.gain.gain, v, now, tc);
  }

  private rate(key: string, r: number, now: number, tc = 0.08): void {
    const src = this.layers.get(key)?.src;
    if (src) ramp(src.playbackRate, clamp(finite(r, 1), 0.1, 4), now, tc);
  }

  private cut(key: string, f: number, now: number, tc = 0.1): void {
    ramp(this.layers.get(key)?.filter?.frequency, finite(f, 1000), now, tc);
  }

  update(player: CarState, carId: CarId, map: MapId, dt: number, now: number, scrapeLevel: number, ground?: SurfaceClass): void {
    const m = surfaceMix(player, carId, map, ground);
    const speed = Math.abs(finite(player.speed, 0));
    // Rubber lets go and grabs again: the harder the slide, the deeper and quicker the stutter.
    this.judder += finite(dt, 0) * (7 + 6 * m.tone + this.kit.rand() * 5);
    const grab = 1 - (0.1 + 0.2 * m.tone) * (0.5 + 0.5 * Math.sin(this.judder * Math.PI * 2));
    this.set('squeal', m.squeal * grab * LEVEL.squeal, now, 0.02); this.rate('squeal', m.squealRate, now);
    this.set('scrub', m.scrub * LEVEL.scrub, now);
    this.set('roar', (m.roar + 0.45 * m.tone) * LEVEL.roar, now, 0.08); this.cut('roar', m.roarCut, now);
    this.set('hiss', m.hiss * LEVEL.hiss, now, 0.1);
    this.set('spray', m.spray * LEVEL.spray, now, 0.08);
    this.set('kerb', m.kerb * LEVEL.kerb, now, 0.03); this.rate('kerb', m.kerbRate, now, 0.05);
    this.set('verge', m.verge * LEVEL.verge, now);
    this.set('gravel', m.gravel * LEVEL.gravel, now); this.rate('gravel', m.gravelRate, now, 0.1); this.cut('gravel', m.gravelCut, now, 0.2);
    this.set('dirtSlide', m.dirtSlide * LEVEL.dirtSlide, now);
    this.set('hum', m.hum * LEVEL.hum, now, 0.1);
    this.set('thump', m.thump * LEVEL.thump, now, 0.1); this.rate('thump', m.thumpRate, now, 0.1);
    // The squeal's musical layer, with a little vibrato from the slide.
    this.vib += finite(dt, 0) * 5.5;
    // A slow random wander on top of the vibrato keeps the pitch from sitting still like a loop.
    this.wander += ((this.kit.rand() - 0.5) * 0.03 - this.wander) * Math.min(1, finite(dt, 0) * 3);
    const f = m.toneHz * (1 + 0.006 * Math.sin(this.vib * Math.PI * 2) + this.wander + (this.kit.rand() - 0.5) * 0.004);
    for (let i = 0; i < 2; i++) ramp(this.oscs[i]?.frequency, f, now, 0.03);
    ramp(this.toneFilter?.frequency, f, now, 0.05);
    ramp(this.modeOsc?.frequency, f * MODE_RATIO * (1 - 0.6 * this.wander), now, 0.04);
    ramp(this.modeFilter?.frequency, f * MODE_RATIO, now, 0.06);
    this.set('tone', m.tone * grab * LEVEL.tone, now, 0.025);
    ramp(this.humOsc?.frequency, m.humHz, now, 0.08);
    // Stones on the floor pan, at a random rate set by the surface.
    this.pingDebt += m.pings * finite(dt, 0);
    while (this.pingDebt > 1) {
      this.pingDebt -= 1 + this.kit.rand();
      const k = ['ping1', 'ping2', 'ping3'][Math.floor(this.kit.rand() * 3)]!;
      this.kit.shots.play(this.kit.get(k), this.kit.shotDest, LEVEL.ping * (0.4 + 0.6 * this.kit.rand()), { rate: 0.85 + this.kit.rand() * 0.3, pan: (this.kit.rand() - 0.5) * 0.6 });
    }
    // Wind and air rush.
    const airborne = player.airborne === true;
    this.airTime = airborne ? this.airTime + finite(dt, 0) : 0;
    this.beat = (this.beat + finite(dt, 0)) % 1000; const torn = finite(player.dirtyAir, 0);
    // Two slow rates that never line up, so the buffet has no rhythm.
    const w = windMix(speed, finite(player.draft, 0), torn, Math.sin(this.beat * 41) * 0.6 + Math.sin(this.beat * 67.3) * 0.4);
    this.set('wind', w.gain * LEVEL.wind * (airborne ? 1.25 : 1), now, torn > 0.05 ? 0.03 : 0.15); this.cut('wind', w.cutoff, now, torn > 0.05 ? 0.05 : 0.2);
    const a = airRush(airborne, this.airTime, speed);
    this.set('airRush', a.gain * LEVEL.airRush, now, 0.12); this.cut('airRush', a.cutoff, now, 0.15);
    // Boost: the state is the truth.
    const boosting = player.boosting === true;
    if (boosting !== this.boostOn) this.setBoost(boosting, now);
    this.set('scrape', scrapeLevel * LEVEL.scrape, now, 0.04);
    this.rate('scrape', 0.85 + speed / 120, now, 0.1);
  }

  setBoost(on: boolean, now: number): void {
    this.boostOn = on;
    const l = this.layers.get('boost');
    if (!l) return;
    l.target = on ? LEVEL.boost : 0;
    // Ignition: fast up and bright. Tail: the filter falls and the level decays over about a second.
    ramp(l.gain.gain, l.target, now, on ? 0.04 : 0.3);
    ramp(l.filter?.frequency, on ? 2300 : 350, now, on ? 0.12 : 0.35);
  }

  silence(now: number): void {
    for (const key of this.layers.keys()) this.set(key, 0, now, 0.05);
    this.boostOn = false;
  }

  dispose(): void {
    for (const l of this.layers.values()) { stopSource(l.src); disconnect(l.src); disconnect(l.filter); disconnect(l.gain); }
    for (const s of this.noise.values()) { stopSource(s); disconnect(s); }
    for (const o of this.oscs) { try { o.stop(); } catch { /* ignore */ } disconnect(o); }
    disconnect(this.toneFilter);
    for (const n of this.extra) disconnect(n);
    this.layers.clear(); this.noise.clear(); this.oscs = []; this.extra = []; this.modeOsc = null; this.modeFilter = null;
  }
}
