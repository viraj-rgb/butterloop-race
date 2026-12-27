/**
 * The living dragon, heard: breath while it sleeps, wing strokes and the rush
 * of its body when it flies, growls, roars, and the fire with the crackle it
 * leaves behind. Four persistent voices and single sounds, placed in 3D like
 * the rival cars but carrying much further. Built only on the dragon's map.
 * The voice, wings and fire are files (tools/dragon-voice.mts); a sound whose
 * file has not arrived is left out.
 */
import { clamp01, mod, smoothstep } from '../core/math.ts';
import { dipEngine, type Graph } from './graph.ts';
import { LEVEL } from './levels.ts';
import { finite, finiteClamp, type Listener } from './mix.ts';
import { WORLD_ASSETS } from './manifest.ts';
import { disconnect, loopSource, ramp, stopSource } from './nodes.ts';
import type { OneShots } from './one-shots.ts';
import type { SoundMade, SoundOrder } from './dragon-worker.ts';

interface Spot { readonly x: number; readonly y: number; readonly z: number }
/** What the sound needs to know about the dragon. The renderer's DragonNow fits as it is. */
export interface DragonHeard { readonly mouth: Spot; readonly aim: Spot; readonly breath: number; readonly asleep: number; readonly speed: number; readonly flame: number; readonly roars: number; readonly roarPower: number; readonly wing: number }

export const DRAGON_SYNTH: readonly string[] = ['dragonRush', 'dragonEmbers', 'dragonIgnite'];

/** Loudness by distance for something huge: full inside `near`, then falling, gone at `far`. */
export function carry(distance: number, near: number, far: number): number {
  const d = Math.max(0, finite(distance, far)); return clamp01(near / Math.max(near, d)) * (1 - smoothstep(far * 0.55, far, d));
}
/** Where a sound sits: pan from the listener's right vector, narrow when it is close. */
export function place(l: Listener, p: Spot): { distance: number; pan: number; cutoff: number } {
  const dx = finite(p.x, 0) - l.x, dy = finite(p.y, 0) - l.y, dz = finite(p.z, 0) - l.z, flat = Math.hypot(dx, dz), distance = Math.hypot(flat, dy);
  return { distance, pan: finiteClamp(flat > 0.01 ? ((dx * l.rightX + dz * l.rightZ) / flat) * 0.8 * smoothstep(2, 22, flat) : 0, -1, 1, 0), cutoff: finiteClamp(15000 / (1 + distance / 60), 900, 15000, 4000) };
}

type Place = ReturnType<typeof place>;
interface Voice { src: AudioBufferSourceNode | null; filter: BiquadFilterNode; pan: StereoPannerNode | null; gain: GainNode }
export interface DragonKit { ctx: AudioContext; g: Graph; shots: OneShots; get(key: string): AudioBuffer | undefined; /** Makes a sound here and now. */ make(key: string): void; /** Takes one made elsewhere. */ put(key: string, channels: Float32Array[]): void; busy(): boolean; rand(): number }

const LOOPS = { breath: 'dragon_breath', rush: 'dragonRush', torrent: 'dragon_fire', embers: 'dragonEmbers' } as const;
const PERIOD: Readonly<Record<string, number | undefined>> = Object.fromEntries(WORLD_ASSETS.map((a) => [a.id, a.loop]));
/** Seconds from the start of a wing's sound to its hardest push. */
const WING_LEAD = 0.36;
/** Between two growls, seconds, and how close the dragon has to be. */
const GROWL_EVERY = 6, GROWL_REACH = 130;
type LoopName = keyof typeof LOOPS;

export class DragonSounds {
  private readonly voices = new Map<LoopName, Voice>(); private roars = -1; private flame = 0; private heat = 0; private readonly fireAt = { x: 0, y: 0, z: 0 };
  private wing = 0; private struck = 9; private patience = GROWL_EVERY;

  private timer: ReturnType<typeof setTimeout> | null = null; private worker: Worker | null = null;

  constructor(private readonly kit: DragonKit) { const keys = DRAGON_SYNTH.filter((k) => !kit.get(k)); if (keys.length > 0 && !this.order(keys)) this.prepare(keys); }
  get count(): number { return this.voices.size; }

  /** Makes the voices whose sound is ready. Safe to call again. */
  build(): void {
    const { ctx, g } = this.kit;
    for (const name of Object.keys(LOOPS) as LoopName[]) {
      const buf = this.kit.get(LOOPS[name]); if (!buf || this.voices.has(name)) continue;
      const gain = ctx.createGain(), filter = ctx.createBiquadFilter(), pan = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null; gain.gain.value = 0; filter.type = 'lowpass'; filter.frequency.value = 3000; filter.Q.value = 0.5;
      filter.connect(gain); if (pan) { gain.connect(pan); pan.connect(g.fxBus); } else gain.connect(g.fxBus);
      this.voices.set(name, { src: loopSource(ctx, buf, filter, PERIOD[LOOPS[name]], this.kit.rand()), filter, pan, gain });
    }
  }

  /** Has the sounds made by a worker, so that no frame waits for them. False where that is not possible. */
  private order(keys: readonly string[]): boolean {
    if (typeof Worker === 'undefined') return false;
    const left = new Set(keys), fallBack = (): void => { this.dismiss(); this.prepare([...left]); };
    try {
      const w = new Worker(new URL('./dragon-worker.ts', import.meta.url), { type: 'module' }), order: SoundOrder = { keys, sampleRate: this.kit.ctx.sampleRate }; this.worker = w;
      w.onmessage = (e: MessageEvent<SoundMade>) => { this.kit.put(e.data.key, e.data.channels); left.delete(e.data.key); if (left.size === 0) this.dismiss(); };
      w.onerror = fallBack; w.postMessage(order); return true;
    } catch { this.dismiss(); return false; }
  }
  private dismiss(): void { this.worker?.terminate(); this.worker = null; }

  /** Without a worker: one per task, and never before the race's own short ones. */
  private prepare(keys: readonly string[]): void {
    this.timer = keys.length === 0 ? null : setTimeout(() => { if (this.kit.busy()) { this.prepare(keys); return; } this.kit.make(keys[0]!); this.prepare(keys.slice(1)); }, 60);
  }

  private set(name: LoopName, at: { distance: number; pan: number; cutoff: number }, level: number, cut: number, now: number, tc: number): void {
    const v = this.voices.get(name); if (!v) return; ramp(v.gain.gain, level, now, tc); ramp(v.filter.frequency, Math.min(cut, at.cutoff), now, tc); ramp(v.pan?.pan, at.pan, now, 0.08);
  }

  update(d: DragonHeard, l: Listener, dt: number, now: number): void {
    if (this.roars < 0) this.roars = d.roars; this.build();
    const mouth = place(l, d.mouth), flame = finiteClamp(d.flame, 0, 1, 0), asleep = finiteClamp(d.asleep, 0, 1, 0);
    // Breath: long and rumbling out, softer and airier in. It follows the chest that the eye sees.
    const swell = Math.sin(finite(d.breath, 0)), out = Math.max(0, -Math.cos(finite(d.breath, 0))), into = Math.max(0, Math.cos(finite(d.breath, 0)));
    this.set('breath', mouth, LEVEL.dragonBreath * carry(mouth.distance, 26, 190) * (0.25 + 0.75 * asleep) * (0.10 + 0.95 * out ** 1.4 + 0.42 * into * into), 420 + 900 * into + 260 * out + 80 * swell, now, 0.10);
    const air = smoothstep(8, 60, Math.abs(finite(d.speed, 0))) * (1 - asleep);
    this.set('rush', mouth, LEVEL.dragonRush * carry(mouth.distance, 24, 240) * air, 900 + 60 * Math.abs(finite(d.speed, 0)), now, 0.12);
    if (flame > 0.05) { this.heat = 1; this.fireAt.x = finite(d.aim.x, 0); this.fireAt.y = finite(d.aim.y, 0); this.fireAt.z = finite(d.aim.z, 0); } else this.heat = Math.max(0, this.heat - finiteClamp(dt, 0, 0.25, 0) / 7);
    const fire = place(l, this.fireAt);
    this.set('torrent', flame > 0.05 && fire.distance < mouth.distance ? fire : mouth, LEVEL.dragonTorrent * flame * Math.max(carry(mouth.distance, 30, 380), carry(fire.distance, 30, 380)), 9000, now, flame > this.flame ? 0.05 : 0.16);
    this.set('embers', fire, LEVEL.dragonEmbers * this.heat * this.heat * carry(fire.distance, 16, 150), 12000, now, 0.12);
    if (flame > 0.05 && this.flame <= 0.05) this.kit.shots.play(this.kit.get('dragon_ignite'), this.kit.g.fxBus, LEVEL.dragonIgnite * carry(mouth.distance, 45, 420), { pan: mouth.pan, cutoff: mouth.cutoff, rate: 0.94 + this.kit.rand() * 0.12 });
    this.flame = flame;
    if (d.roars !== this.roars) { this.roars = d.roars; this.roar(finiteClamp(d.roarPower, 0, 1, 1), mouth, now); }
    this.beat(finite(d.wing, 0), asleep, Math.abs(finite(d.speed, 0)), mouth, finiteClamp(dt, 0, 0.25, 0));
    this.mutter(asleep < 0.3 && flame < 0.05, mouth, finiteClamp(dt, 0, 0.25, 0));
  }

  /** One stroke per beat, begun early so that its push falls on the wings' own. Hanging in the air takes more than gliding. */
  private beat(phase: number, asleep: number, speed: number, at: Place, dt: number): void {
    const step = mod(phase - this.wing, Math.PI * 2), was = this.wing; this.wing = phase; this.struck += dt; if (step <= 0 || step > 1 || dt <= 0 || asleep > 0.5) return;
    const lead = Math.min(2.4, (step / dt) * WING_LEAD), from = mod(was + lead - Math.PI, Math.PI * 2), to = from + step; if (to < Math.PI * 2 || this.struck < 0.6) return; this.struck = 0;
    const effort = 1 - 0.45 * smoothstep(8, 40, speed);
    this.kit.shots.play(this.kit.get(this.kit.rand() < 0.5 ? 'dragon_wing1' : 'dragon_wing2'), this.kit.g.fxBus, LEVEL.dragonWing * effort * (1 - asleep) * carry(at.distance, 48, 320), { rate: 0.88 + this.kit.rand() * 0.16, pan: at.pan, cutoff: at.cutoff });
  }

  /** Awake and near, it grumbles to itself now and then. */
  private mutter(may: boolean, at: Place, dt: number): void {
    this.patience -= dt; if (!may || at.distance > GROWL_REACH || this.patience > 0) return; this.patience = GROWL_EVERY * (1 + this.kit.rand());
    this.kit.shots.play(this.kit.get(this.kit.rand() < 0.5 ? 'dragon_growl1' : 'dragon_growl2'), this.kit.g.fxBus, LEVEL.dragonGrowl * carry(at.distance, 55, GROWL_REACH * 1.6), { rate: 0.9 + this.kit.rand() * 0.18, pan: at.pan, cutoff: at.cutoff });
  }

  /** Heard all over the valley; close by it leans on everything else for a moment. */
  private roar(power: number, at: { distance: number; pan: number; cutoff: number }, now: number): void {
    const near = carry(at.distance, 90, 1600), level = LEVEL.dragonRoar * power * (0.34 + 0.66 * near);
    // Waking it is proud, landing to burn the road it is angry, flying along it calls from deep down.
    const voice = power > 0.95 ? 'dragon_roar1' : power > 0.8 ? 'dragon_roar2' : 'dragon_roar3'; this.patience = GROWL_EVERY;
    this.kit.shots.play(this.kit.get(voice), this.kit.g.fxBus, level, { rate: 0.96 + this.kit.rand() * 0.08, pan: at.pan * 0.6, cutoff: Math.max(2200, at.cutoff * 1.6) });
    if (near > 0.3) { dipEngine(this.kit.g, now, 1 - 0.45 * power * near, 1.1); }
  }

  /** Nothing to hear: another place, a menu or a pause. */
  quiet(now: number, tc = 0.2): void { this.flame = 0; this.heat = 0; for (const v of this.voices.values()) ramp(v.gain.gain, 0, now, tc); }
  dispose(): void { this.dismiss(); if (this.timer) clearTimeout(this.timer); this.timer = null; for (const v of this.voices.values()) { stopSource(v.src); disconnect(v.src); disconnect(v.filter); disconnect(v.gain); disconnect(v.pan); } this.voices.clear(); this.roars = -1; }
}
