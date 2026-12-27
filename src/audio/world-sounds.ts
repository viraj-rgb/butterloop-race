/**
 * The place around the car: ambience layers per map, the crowd and its
 * swells, reverb and echo sends, and the occasional horn.
 */
import type { MapId } from '../core/modes.ts';
import { clamp01, smoothstep } from '../core/math.ts';
import { dipEngine, setEcho } from './graph.ts';
import type { Graph } from './graph.ts';
import { LEVEL } from './levels.ts';
import { type Conditions, NATIVE } from '../core/conditions.ts';
import { mapAudio } from './map-audio.ts';
import type { AmbLayer } from './map-audio.ts';
import { layerFile, type WeatherAudio, weatherAudio } from './weather-audio.ts';
import { SFX_ASSETS } from './manifest.ts';
import { crowdAmount, finite, finiteClamp } from './mix.ts';
import { disconnect, loopSource, ramp, setNow, stopSource } from './nodes.ts';
import type { OneShots } from './one-shots.ts';

export interface AudioEnv { tunnel: number; village: number; water: number; crowd: number; echo: number }

interface Layer { gain: GainNode; filter: BiquadFilterNode | null; src: AudioBufferSourceNode | null }

export interface WorldKit {
  ctx: AudioContext; g: Graph;
  get(key: string): AudioBuffer | undefined;
  shots: OneShots;
  rand(): number;
}

const RECORDED: Partial<Record<AmbLayer, string>> = { birds: 'amb_birds', water: 'amb_water' };

export class WorldSounds {
  map: MapId = 'dragon';
  /** Time and weather the place is heard in. */
  look: Conditions = NATIVE.dragon;
  private cfg: WeatherAudio = weatherAudio('dragon');
  private roof = 0;
  private rec = new Map<string, Layer>();
  private synth = new Map<AmbLayer, Layer>();
  private ir: 'tunnel' | 'hall' | null = null;
  private swell = 0;
  private hornT = 20;
  private hornCooldown = 0;

  constructor(private readonly kit: WorldKit) {}

  get swellLevel(): number { return this.swell; }
  get layerCount(): number { return this.rec.size + this.synth.size; }

  private layer(dest: AudioNode, buf: AudioBuffer, loop: number | undefined, filter?: { type: BiquadFilterType; f: number; q: number }): Layer {
    const ctx = this.kit.ctx;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.connect(dest);
    let f: BiquadFilterNode | null = null;
    if (filter) {
      f = ctx.createBiquadFilter();
      f.type = filter.type; f.frequency.value = filter.f; f.Q.value = filter.q;
      f.connect(gain);
    }
    return { gain, filter: f, src: loopSource(ctx, buf, f ?? gain, loop, this.kit.rand()) };
  }

  /** The recorded beds (birds, water, crowd and its swell). Safe to call again after more files decode. */
  buildRecorded(): void {
    const loopOf = (id: string): number | undefined => SFX_ASSETS.find((a) => a.id === id)?.loop;
    const add = (key: string, id: string, filter?: { type: BiquadFilterType; f: number; q: number }): void => {
      const buf = this.kit.get(id);
      if (this.rec.has(key) || !buf) return;
      this.rec.set(key, this.layer(this.kit.g.ambBus, buf, loopOf(id), filter));
    };
    add('birds', 'amb_birds'); add('water', 'amb_water');
    add('crowd', 'amb_crowd', { type: 'lowpass', f: 6000, q: 0.6 });
    // The swell is the same crowd, a different moment of it, with the excited voices brought up.
    add('swell', 'amb_crowd', { type: 'bandpass', f: 1600, q: 0.7 });
  }

  /** Switch place: drop the last place's layers, set the echo, then build what has loaded. */
  setMap(map: MapId, now: number, look: Conditions = NATIVE[map]): void {
    this.map = map; this.look = look;
    this.cfg = weatherAudio(map, look);
    for (const [key, l] of this.synth) {
      ramp(l.gain.gain, 0, now, 0.15);
      stopSource(l.src, now + 0.8);
      setTimeout(() => { disconnect(l.src); disconnect(l.filter); disconnect(l.gain); }, 1000);
      this.synth.delete(key);
    }
    const g = this.kit.g;
    setNow(g.echoSend.gain, 0, now);
    setEcho(g, this.cfg.echo, now);
    const [lo, hi] = this.cfg.hornEvery;
    this.hornT = lo + this.kit.rand() * (hi - lo);
    this.swell = 0;
    this.refresh(now);
  }

  /** Build the place's layers and reverb from whatever has decoded so far. Safe to call again. */
  refresh(now: number): void {
    for (const key of Object.keys(this.cfg.layers) as AmbLayer[]) {
      if (RECORDED[key] || this.synth.has(key)) continue;
      const buf = this.kit.get(layerFile(key));
      if (buf) this.synth.set(key, this.layer(this.kit.g.ambBus, buf, undefined, key === 'hush' ? { type: 'lowpass', f: 420, q: 0.5 } : undefined));
    }
    const g = this.kit.g;
    if (this.ir !== this.cfg.ir && g.convolver) {
      const ir = this.kit.get(this.cfg.ir === 'hall' ? 'hall' : 'ir');
      if (ir) {
        // Swap the impulse only while its send is silent.
        setNow(g.reverbSend.gain, 0, now);
        try { g.convolver.buffer = ir; this.ir = this.cfg.ir; } catch { /* keep the old one */ }
      }
    }
  }

  /** A crowd reaction, 0..1. Only crowds that react respond. */
  kick(amount: number): void {
    if (!this.cfg.crowdReacts) return;
    this.swell = clamp01(Math.max(this.swell, finite(amount, 0)));
  }

  /** A far roll of thunder, `delay` seconds after its lightning. */
  thunder(delay: number, power: number): void {
    if (!this.cfg.storm) return;
    const { g, get, shots, rand } = this.kit, p = finiteClamp(power, 0, 1, 0.5);
    shots.play(get(rand() < 0.5 ? 'thunder_1' : 'thunder_2'), g.ambBus, LEVEL.thunder * (0.4 + 0.6 * p) * (1 - 0.8 * this.roof), { delay: finiteClamp(delay, 0, 10, 3), rate: 0.8 + rand() * 0.3, pan: (rand() - 0.5) * 1.2, cutoff: 260 + p * 700, send: { node: g.echoSend, gain: 0.35 } });
  }

  /** The stadium air horn, on big moments, at most every eight seconds. */
  horn(now: number, chance: number): void {
    if (this.cfg.horn !== 'stadium' || this.hornCooldown > 0 || this.kit.rand() > chance) return;
    this.hornCooldown = 8;
    this.kit.shots.play(this.kit.get('stadiumHorn'), this.kit.g.fxBus, LEVEL.horn, { rate: 0.97 + this.kit.rand() * 0.06, pan: (this.kit.rand() - 0.5) * 0.8 });
    dipEngine(this.kit.g, now, 0.8, 0.6);
  }

  private setL(l: Layer | undefined, v: number, now: number, tc: number): void {
    if (l) ramp(l.gain.gain, Math.max(0, finite(v, 0)), now, tc);
  }

  update(env: Partial<AudioEnv> | null | undefined, playerS: number, playerSpeed: number, dt: number, now: number): void {
    const cfg = this.cfg, g = this.kit.g, step = finiteClamp(dt, 0, 0.25, 0);
    const tunnel = finiteClamp(env?.tunnel, 0, 1, 0), village = finiteClamp(env?.village, 0, 1, 0);
    const water = finiteClamp(env?.water, 0, 1, 0), echo = finiteClamp(env?.echo, 0, 1, 0);
    // Without a crowd value the mountain falls back to its grandstand on the straight.
    const crowd = typeof env?.crowd === 'number' && Number.isFinite(env.crowd) ? clamp01(env.crowd) : this.map === 'dragon' ? crowdAmount(playerS) : 0;
    const open = 1 - tunnel; this.roof = tunnel;
    this.swell *= Math.exp(-step / 2.2);
    this.hornCooldown = Math.max(0, this.hornCooldown - step);
    // Grandstands rise as you pass them fast.
    const pass = crowd * smoothstep(20, 70, Math.abs(finite(playerSpeed, 0))) * 0.4;
    const bed = Math.max(cfg.crowdBase, crowd) * cfg.crowdLevel * (1 + pass + 0.5 * this.swell) * (1 - 0.6 * tunnel);
    this.setL(this.rec.get('crowd'), bed, now, 0.4);
    ramp(this.rec.get('crowd')?.filter?.frequency, cfg.crowdCut * (1 + 0.6 * this.swell), now, 0.3);
    this.setL(this.rec.get('swell'), this.swell * LEVEL.swell * (cfg.crowdLevel / 0.3), now, 0.15);
    this.setL(this.rec.get('birds'), (cfg.layers.birds ?? 0) * open * (1 - 0.5 * village), now, 0.8);
    this.setL(this.rec.get('water'), (cfg.layers.water ?? 0) * water * open, now, 0.8);
    for (const [key, l] of this.synth) {
      const base = cfg.layers[key] ?? 0;
      // Under the mountain only the mouth of the tunnel still lets the rain be heard.
      const k = key === 'rain' ? 1 - (cfg.storm ? 0.9 : 0.75) * tunnel : key === 'rainCar' ? open * open * (0.55 + 0.45 * smoothstep(4, 55, Math.abs(finite(playerSpeed, 0)))) : key === 'pa' ? (0.4 + 0.6 * Math.max(crowd, cfg.crowdBase)) * open : open;
      this.setL(l, base * k, now, 0.6);
    }
    ramp(g.reverbSend.gain, (Math.max(tunnel, cfg.indoor) + village * 0.18) * LEVEL.reverb, now, 0.25);
    ramp(g.echoSend.gain, echo * cfg.echo.level * open, now, 0.3);
    if (cfg.horn) {
      this.hornT -= step;
      if (this.hornT <= 0) {
        const [lo, hi] = cfg.hornEvery;
        this.hornT = lo + this.kit.rand() * (hi - lo);
        if (cfg.horn === 'ship') {
          this.kit.shots.play(this.kit.get('shipHorn'), g.ambBus, LEVEL.shipHorn, { rate: 0.94 + this.kit.rand() * 0.1, pan: (this.kit.rand() - 0.5) * 1.4, cutoff: 900, send: { node: g.echoSend, gain: 0.6 } });
        } else this.horn(now, 1);
      }
    }
  }

  /** Menu and results: soft birdsong and water, nothing else. */
  menu(now: number): void {
    const base = mapAudio('dragon').layers.birds ?? 0, hushed = this.look.time === 'night' ? 0 : this.look.weather === 'rain' && this.cfg.storm ? 0.25 : this.look.weather === 'snow' ? 0.15 : 1;
    const plain = this.map === 'arena' || this.cfg.layers === mapAudio(this.map).layers; // the menu keeps its birds where the place is as it was built
    this.setL(this.rec.get('birds'), base * 1.4 * (plain ? 1 : hushed), now, 0.8);
    this.setL(this.rec.get('water'), (mapAudio('dragon').layers.water ?? 0) * 0.5, now, 0.8);
    for (const k of ['crowd', 'swell']) this.setL(this.rec.get(k), 0, now, 0.8);
    for (const [key, l] of this.synth) this.setL(l, !plain && (key === 'rain' || key === 'hush' || key === 'insects') ? (this.cfg.layers[key] ?? 0) * 0.6 : 0, now, 0.8);
    ramp(this.kit.g.echoSend.gain, 0, now, 0.2);
    this.swell = 0;
  }

  dispose(): void {
    for (const l of [...this.rec.values(), ...this.synth.values()]) { stopSource(l.src); disconnect(l.src); disconnect(l.filter); disconnect(l.gain); }
    this.rec.clear(); this.synth.clear();
  }
}
