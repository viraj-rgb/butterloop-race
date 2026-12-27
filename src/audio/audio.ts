/**
 * Game audio. One AudioContext, created on the first user gesture. The graph
 * is in graph.ts, the player's tyres and wind in car-sounds.ts, the place in
 * world-sounds.ts, race events in race-events.ts.
 *
 * Every parameter change is ramped and passes a finite-number guard. Node
 * counts are fixed (persistent layers, three rival voices, capped one-shots).
 * Files for the cars and place in a race are fetched only when setRace names
 * them; a file that fails is skipped and something else plays, or nothing.
 */
import type { CarState, Settings, SimEvent } from '../core/types.ts';
import { CARS } from '../core/cars.ts';
import type { CarId, EngineVoiceId } from '../core/cars.ts';
import { MAPS } from '../core/modes.ts';
import type { MapId } from '../core/modes.ts';
import { clamp01 } from '../core/math.ts';
import { AssetLoader } from './loader.ts';
import type { FetchFn } from './loader.ts';
import { MENU_TRACK, PLAYER_BANDS, RACE_TRACKS, SFX_ASSETS, VOICE_LIST, WORLD_ASSETS, voiceBands } from './manifest.ts';
import { type Conditions, fitConditions, NATIVE, surfaceClass, type TimeId, type WeatherId } from '../core/conditions.ts';
import { worldFiles } from './weather-audio.ts';
import type { AudioAsset, EngineBand } from './manifest.ts';
import { EngineController, assignSlots, busGains, finite, finiteClamp, musicDuck, nearestRivals, spatialise } from './mix.ts';
import type { BusGains, EngineDrive, Listener } from './mix.ts';
import { MusicPlayer } from './music.ts';
import { disconnect, makeBuffer, ramp } from './nodes.ts';
import { LoopEngine, RivalVoice, WorkletEngine, loadEngineWorklet } from './engine-voice.ts';
import type { PlayerEngine } from './engine-voice.ts';
import { buildGraph, dipEngine } from './graph.ts';
import type { Graph } from './graph.ts';
import { LEVEL, MAX_ONE_SHOTS, MAX_RIVALS } from './levels.ts';
import { mapAudio } from './map-audio.ts';
import { OneShots } from './one-shots.ts';
import type { ShotOptions } from './one-shots.ts';
import { CarSounds } from './car-sounds.ts';
import { WorldSounds } from './world-sounds.ts';
import { DragonSounds, type DragonHeard } from './dragon-sounds.ts';
import type { AudioEnv } from './world-sounds.ts';
import { RaceEvents } from './race-events.ts';
import { DEFERRED_SYNTH, LAYER_SYNTH, STARTUP_SYNTH } from './synth-keys.ts';
import { voiceFor } from './voices.ts';
import type * as synth from './synth-sfx.ts';

export type AudioScene = 'menu' | 'race' | 'paused' | 'results';
export type UiSoundName = synth.UiSound;
export type { AudioEnv } from './world-sounds.ts';
export { MAX_ONE_SHOTS, MAX_RIVALS } from './levels.ts';

export interface RaceInfo { car: CarId; map: MapId; rivals: readonly CarId[]; look: Conditions }

type AudioContextCtor = new (options?: AudioContextOptions) => AudioContext;

function contextCtor(): AudioContextCtor | null {
  if (typeof globalThis === 'undefined') return null;
  const g = globalThis as unknown as { AudioContext?: AudioContextCtor; webkitAudioContext?: AudioContextCtor };
  return g.AudioContext ?? g.webkitAudioContext ?? null;
}

const isCar = (c: unknown): c is CarId => typeof c === 'string' && Object.prototype.hasOwnProperty.call(CARS, c);
const isMap = (m: unknown): m is MapId => typeof m === 'string' && Object.prototype.hasOwnProperty.call(MAPS, m);

/** Master fade on hide and show, so a tab switch never clicks. */
const HIDE_FADE = 0.06;
/** How long the player's car may fade out before it is unplugged. */
const REST_MS = 600, REST_AFTER_RACE_MS = 3200;

export class GameAudio {
  private readonly loader: AssetLoader;
  private ctx: AudioContext | null = null;
  private graph: Graph | null = null;
  private unlockPromise: Promise<void> | null = null;
  private disposed = false;
  private appSuspended = false;
  private restTimer: ReturnType<typeof setTimeout> | null = null;
  /** The car whose fallback loops are on their way. */
  private loadingCar: CarId | null = null;
  private readonly decoding = new Map<string, Promise<void>>();
  private settings: Partial<Settings> = {};
  private scene: AudioScene = 'menu';
  private race: RaceInfo = { car: 'sports', map: 'dragon', rivals: [], look: NATIVE.dragon };
  private readonly raceCount = new Map<MapId, number>();
  private readonly buffers = new Map<string, AudioBuffer>();
  private readonly synthBuffers = new Map<string, AudioBuffer>();
  private music: MusicPlayer | null = null;
  private engine: PlayerEngine | null = null;
  private engineKind: 'none' | 'worklet' | 'loops' = 'none';
  private engineCar: CarId = 'sports';
  private readonly controller = new EngineController('sports');
  private lastDrive: EngineDrive = { rpm: 950, throttle: 0, load: 0, crackle: 0, limiter: 0, speed: 0 };
  private rivals: RivalVoice[] = [];
  private slots: (number | null)[] = [null, null, null];
  private rivalCtl = new Map<number, EngineController>();
  private readonly wantedVoices = new Set<EngineVoiceId>();
  private shots: OneShots | null = null;
  private car: CarSounds | null = null;
  private world: WorldSounds | null = null;
  private events: RaceEvents | null = null;
  private dragon: DragonSounds | null = null;
  private worldMap: MapId | null = null; private worldLook: Conditions = NATIVE.dragon;
  private listener: Listener = { x: 0, y: 0, z: 0, rightX: 1, rightZ: 0, vx: 0, vy: 0, vz: 0 };
  private rng = 0x2545f491;
  private gestureHandler: (() => void) | null = null;
  private preloadDone: Promise<void> | null = null;
  private suspendTimer: ReturnType<typeof setTimeout> | null = null;
  private synthPending = -1;

  constructor(assetBase: string, fetchFn?: FetchFn) {
    this.loader = new AssetLoader(typeof assetBase === 'string' ? assetBase : '', fetchFn);
  }

  // ---------------------------------------------------------------- lifecycle

  unlock(): Promise<void> {
    if (this.disposed) return Promise.resolve();
    if (this.unlockPromise) {
      // Later gestures: wake a context that iOS interrupted or that failed to start.
      if (this.ctx && this.ctx.state !== 'running') this.wake();
      return this.unlockPromise;
    }
    this.unlockPromise = this.doUnlock().catch(() => undefined);
    return this.unlockPromise;
  }

  private async doUnlock(): Promise<void> {
    const Ctor = contextCtor();
    if (!Ctor) return;
    let ctx: AudioContext;
    try {
      ctx = new Ctor({ latencyHint: 'interactive' });
    } catch {
      try { ctx = new Ctor(); } catch { return; }
    }
    this.ctx = ctx;
    // Resume inside the gesture, and play one silent sample: iOS needs both.
    const resumed = ctx.resume().catch(() => undefined);
    try {
      const b = ctx.createBuffer(1, 1, ctx.sampleRate);
      const s = ctx.createBufferSource();
      s.buffer = b; s.connect(ctx.destination); s.start(0);
      s.onended = (): void => disconnect(s);
    } catch { /* ignore */ }
    this.installGestureResume();
    const g = buildGraph(ctx);
    this.graph = g;
    this.music = new MusicPlayer(ctx, g.musicBus, this.loader);
    this.shots = new OneShots(ctx, MAX_ONE_SHOTS);
    const get = (k: string): AudioBuffer | undefined => this.synthBuffers.get(k) ?? this.buffers.get(k);
    const rand = (): number => this.rand();
    this.car = new CarSounds({ ctx, dest: g.carFx, get, shots: this.shots, shotDest: g.fxBus, rand });
    this.world = new WorldSounds({ ctx, g, get, shots: this.shots, rand });
    this.events = new RaceEvents({ ctx, g, get, shots: this.shots, world: this.world, rand, engine: () => this.engine, listener: () => this.listener });
    this.makeSynth(ctx, STARTUP_SYNTH);
    this.applySettings(this.settings as Settings);
    await resumed;
    const workletOk = await loadEngineWorklet(ctx);
    if (this.disposed) return;
    if (workletOk) {
      try {
        const e = new WorkletEngine(ctx, voiceFor(this.race.car), 7);
        this.engine = e;
        this.engineKind = 'worklet';
        this.engineCar = this.race.car;
        this.controller.setCar(this.race.car);
        e.output.connect(g.carEngine);
        ramp(e.output.gain, LEVEL.engine, ctx.currentTime, 0.05);
      } catch { this.engine = null; }
    }
    await this.decodeKnown(ctx);
    if (this.disposed) return;
    if (!this.engine) await this.startFallbackEngine(ctx, this.race.car);
    this.car.build();
    this.world.buildRecorded();
    this.rivals = [0, 1, 2].map((i) => new RivalVoice(ctx, i));
    for (const r of this.rivals) r.output.connect(g.carEngine);
    this.applyRace();
    for (const v of this.wantedVoices) void this.loadVoice(v);
    this.setScene(this.scene, true);
    this.deferSynth(ctx, [...DEFERRED_SYNTH]);
  }

  private installGestureResume(): void {
    if (typeof document === 'undefined' || this.gestureHandler) return;
    this.gestureHandler = (): void => { if (this.ctx && this.ctx.state !== 'running') this.wake(); };
    for (const ev of ['pointerdown', 'keydown', 'touchend']) document.addEventListener(ev, this.gestureHandler, { capture: true, passive: true });
  }

  /** Starts the context if it sleeps and brings the sound back up, unless the game was hidden in the meantime. */
  private wake(): void {
    const ctx = this.ctx;
    if (!ctx || this.appSuspended || ctx.state === 'closed') return;
    const up = (): void => {
      if (this.appSuspended) { ctx.suspend().catch(() => undefined); return; }
      if (this.graph) ramp(this.graph.master.gain, busGains(this.settings).master, ctx.currentTime, HIDE_FADE / 3);
    };
    if (ctx.state === 'running') up(); else ctx.resume().then(up, () => undefined); // refused: the next gesture tries again
  }

  /** Hidden tab or lost device: fade the master out, then suspend the context. */
  suspend(): void {
    const ctx = this.ctx;
    if (!ctx || this.appSuspended) return;
    this.appSuspended = true;
    if (this.graph) ramp(this.graph.master.gain, 0, ctx.currentTime, HIDE_FADE / 4);
    if (this.suspendTimer) clearTimeout(this.suspendTimer);
    this.suspendTimer = setTimeout(() => {
      this.suspendTimer = null;
      if (this.appSuspended && this.ctx === ctx && ctx.state === 'running') ctx.suspend().catch(() => undefined);
    }, HIDE_FADE * 1000 + 20);
  }

  resume(): void {
    if (!this.ctx || !this.appSuspended) return;
    this.appSuspended = false;
    if (this.suspendTimer) { clearTimeout(this.suspendTimer); this.suspendTimer = null; }
    this.wake();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.suspendTimer) clearTimeout(this.suspendTimer);
    if (this.restTimer) clearTimeout(this.restTimer);
    if (this.gestureHandler && typeof document !== 'undefined') {
      for (const ev of ['pointerdown', 'keydown', 'touchend']) document.removeEventListener(ev, this.gestureHandler, { capture: true });
    }
    this.gestureHandler = null;
    this.shots?.dispose(); this.shots = null;
    this.car?.dispose(); this.car = null;
    this.world?.dispose(); this.world = null;
    this.dragon?.dispose(); this.dragon = null;
    for (const r of this.rivals) r.dispose();
    this.rivals = [];
    this.engine?.dispose();
    this.engine = null;
    this.music?.dispose();
    this.music = null;
    if (this.graph) for (const n of Object.values(this.graph)) disconnect(n as AudioNode | null);
    this.graph = null;
    const ctx = this.ctx;
    this.ctx = null;
    if (ctx && ctx.state !== 'closed') ctx.close().catch(() => undefined);
    this.buffers.clear();
    this.synthBuffers.clear();
  }

  // ---------------------------------------------------------------- loading

  /** Fetches (and decodes, once there is a context) the effects needed to race. Never rejects. */
  preload(onProgress?: (f: number) => void): Promise<void> {
    if (this.preloadDone) return this.preloadDone.then(() => this.report(onProgress, 1));
    const files = SFX_ASSETS.filter((a) => a.group === 'race');
    let done = 0;
    this.report(onProgress, 0);
    this.preloadDone = Promise.all(files.map(async (a) => {
      const ctx = this.ctx;
      if (ctx) await this.decodeAsset(ctx, a);
      else await this.loader.fetchBytes(a.file);
      done++;
      this.report(onProgress, done / files.length);
    })).then(() => undefined, () => undefined);
    return this.preloadDone;
  }

  private report(cb: ((f: number) => void) | undefined, f: number): void {
    if (!cb) return;
    try { cb(clamp01(f)); } catch { /* a throwing callback must not break loading */ }
  }

  /** Decodes once, however many ask: decoding uses up the downloaded bytes. */
  private decodeAsset(ctx: BaseAudioContext, a: AudioAsset): Promise<void> {
    if (this.buffers.has(a.id)) return Promise.resolve();
    let job = this.decoding.get(a.id);
    if (!job) {
      job = this.loader.decode(ctx, a.file).then((buf) => { if (buf && !this.disposed) this.buffers.set(a.id, buf); }).finally(() => this.decoding.delete(a.id));
      this.decoding.set(a.id, job);
    }
    return job;
  }

  /** After unlock: decode whatever preload already fetched (or fetch it now). */
  private async decodeKnown(ctx: AudioContext): Promise<void> {
    await Promise.all(SFX_ASSETS.filter((a) => a.group === 'race').map((a) => this.decodeAsset(ctx, a)));
  }

  private bandsOf(voice: EngineVoiceId): EngineBand[] { return voiceBands(voice); }

  /** Fetch (before unlock) or decode (after) one voice's loops. Never rejects. */
  private async loadVoice(voice: EngineVoiceId): Promise<void> {
    const ids = new Set(this.bandsOf(voice).map((b) => b.id));
    const assets = SFX_ASSETS.filter((a) => ids.has(a.id));
    const ctx = this.ctx;
    try {
      await Promise.all(assets.map((a) => (ctx ? this.decodeAsset(ctx, a) : this.loader.fetchBytes(a.file))));
    } catch { /* a missing voice falls back to another */ }
  }

  private wantVoice(voice: EngineVoiceId | undefined): void {
    if (!voice || this.wantedVoices.has(voice)) return;
    this.wantedVoices.add(voice);
    void this.loadVoice(voice);
  }

  /** Loops for a voice, or the nearest voice that did load, or nothing. */
  private loadedBands(voice: EngineVoiceId): { key: string; bands: EngineBand[] } | null {
    const has = (v: EngineVoiceId): boolean => this.bandsOf(v).some((b) => this.buffers.has(b.id));
    if (has(voice)) return { key: voice, bands: this.bandsOf(voice) };
    for (const v of VOICE_LIST) if (has(v)) return { key: v, bands: this.bandsOf(v) };
    return null;
  }

  private async startFallbackEngine(ctx: AudioContext, car: CarId): Promise<void> {
    if (car === this.loadingCar) return;
    this.loadingCar = car;
    const voice = CARS[car].voice;
    const ten = voice === 'v10';
    if (ten) await Promise.all(SFX_ASSETS.filter((a) => a.group === 'fallback').map((a) => this.decodeAsset(ctx, a)));
    else await this.loadVoice(voice);
    if (this.disposed || !this.graph || this.engineKind === 'worklet' || this.loadingCar !== car) return;
    let bands: readonly EngineBand[] = ten ? PLAYER_BANDS : this.bandsOf(voice);
    if (!bands.some((b) => this.buffers.has(b.id))) bands = this.loadedBands(voice)?.bands ?? [];
    const e = new LoopEngine(ctx, this.buffers, bands);
    if (!e.ready) { e.dispose(); return; }
    const old = this.engine;
    this.engine = e;
    this.engineKind = 'loops';
    this.engineCar = car;
    e.output.connect(this.graph.carEngine);
    ramp(e.output.gain, LEVEL.engine, ctx.currentTime, 0.05);
    if (old) { ramp(old.output.gain, 0, ctx.currentTime, 0.03); setTimeout(() => old.dispose(), 200); }
  }

  /** Synthesised buffers, made now. */
  private makeSynth(ctx: BaseAudioContext, keys: readonly string[]): void {
    for (const key of keys) {
      if (this.synthBuffers.has(key)) continue;
      const gen = LAYER_SYNTH[key];
      if (!gen) continue;
      try {
        const b = makeBuffer(ctx, gen(ctx.sampleRate));
        if (b) this.synthBuffers.set(key, b);
      } catch { /* a missing sound is fine */ }
    }
  }

  /** The rest, one per task, so a slow machine never stalls a frame. */
  private deferSynth(ctx: BaseAudioContext, keys: string[]): void {
    this.synthPending = keys.length;
    const next = keys.shift();
    if (next === undefined || this.disposed) return;
    setTimeout(() => {
      if (this.disposed) return;
      this.makeSynth(ctx, [next]);
      if (next === 'noiseA' || next === 'noiseB' || next === 'kerb') this.car?.build();
      if (next === 'ir') this.world?.refresh(ctx.currentTime);
      this.deferSynth(ctx, keys);
    }, 0);
  }

  // ---------------------------------------------------------------- race

  /** Which car, place and rivals the next race has. Safe before unlock; files load lazily. */
  setRace(info: { car: CarId; map: MapId; rivals: readonly CarId[]; time?: TimeId; weather?: WeatherId }): void {
    if (this.disposed || !info || typeof info !== 'object') return;
    const car = isCar(info.car) ? info.car : this.race.car;
    const map = isMap(info.map) ? info.map : this.race.map;
    const rivals = Array.isArray(info.rivals) ? info.rivals.filter(isCar).slice(0, 16) : [];
    this.race = { car, map, rivals, look: fitConditions(map, info.time, info.weather) };
    for (const r of rivals) this.wantVoice(CARS[r].voice);
    if (!this.ctx) void this.loadWorld(map, this.race.look);
    this.applyRace();
  }

  private applyRace(): void {
    const ctx = this.ctx;
    if (!ctx || !this.graph || this.disposed) return;
    this.useCar(this.race.car);
    const { map, look } = this.race;
    if (this.world && (this.worldMap !== map || this.worldLook.time !== look.time || this.worldLook.weather !== look.weather)) {
      this.worldMap = map; this.worldLook = look;
      // Forget the last place's files, fetch this one's; layers appear as they decode.
      const keep = new Set(worldFiles(map, look).map((a) => a.id));
      for (const a of WORLD_ASSETS) if (!keep.has(a.id)) this.buffers.delete(a.id);
      this.world.setMap(map, ctx.currentTime, look);
      if (this.scene !== 'race') this.world.menu(ctx.currentTime);
      void this.loadWorld(map, look);
      this.useDragon(map === 'dragon');
    }
  }

  /** The dragon's sounds exist only on its own map, and are made after the short ones. */
  private useDragon(on: boolean): void {
    const ctx = this.ctx, g = this.graph, shots = this.shots;
    if (!on || !ctx || !g || !shots) { this.dragon?.dispose(); this.dragon = null; return; }
    this.dragon ??= new DragonSounds({ ctx, g, shots, get: (k) => this.synthBuffers.get(k) ?? this.buffers.get(k), make: (k) => this.makeSynth(ctx, [k]), put: (k, channels) => { const b = makeBuffer(ctx, channels); if (b) this.synthBuffers.set(k, b); }, busy: () => this.synthPending !== 0, rand: () => this.rand() });
  }

  /** What the dragon is doing, every frame. Null where there is none. */
  hearDragon(d: DragonHeard | null, dt: number): void {
    const ctx = this.ctx; if (!ctx || !this.dragon || this.disposed) return;
    if (!d || this.scene === 'menu' || this.scene === 'paused') this.dragon.quiet(ctx.currentTime, 0.12); else this.dragon.update(d, this.listener, dt, ctx.currentTime);
  }

  private async loadWorld(map: MapId, look: Conditions): Promise<void> {
    const ctx = this.ctx;
    if (!ctx) { await Promise.all(worldFiles(map, look).map((a) => this.loader.fetchBytes(a.file))); return; }
    await Promise.all(worldFiles(map, look).map((a) => this.decodeAsset(ctx, a).catch(() => undefined)));
    if (this.disposed || this.worldMap !== map || this.worldLook !== look || !this.ctx) return;
    this.world?.refresh(this.ctx.currentTime);
    if (this.scene !== 'race') this.world?.menu(this.ctx.currentTime);
  }

  /** Switch the player's engine to a car's voice. */
  private useCar(car: CarId): void {
    if (car === this.engineCar && this.engineKind !== 'none') { this.controller.setCar(car); return; }
    this.controller.setCar(car);
    const ctx = this.ctx;
    if (this.engine instanceof WorkletEngine) { this.engine.setVoice(voiceFor(car)); this.engineCar = car; }
    else if (ctx && this.engineKind === 'loops') void this.startFallbackEngine(ctx, car);
    if (this.engineKind === 'loops') this.wantVoice(CARS[car].voice);
  }

  // ---------------------------------------------------------------- settings and scenes

  applySettings(s: Settings): void {
    if (s && typeof s === 'object') this.settings = { ...s };
    const g = this.graph, ctx = this.ctx;
    if (!g || !ctx) return;
    const b: BusGains = busGains(this.settings);
    const now = ctx.currentTime;
    if (!this.appSuspended) ramp(g.master.gain, b.master, now, 0.06);
    ramp(g.musicBus.gain, b.music, now, 0.08);
    ramp(g.engineBus.gain, b.effects, now, 0.06);
    ramp(g.fxBus.gain, b.effects, now, 0.06);
    ramp(g.cueBus.gain, b.effects, now, 0.06);
    ramp(g.ambBus.gain, b.effects * this.ambScale(), now, 0.08);
    ramp(g.uiBus.gain, b.ui, now, 0.06);
  }

  private ambScale(): number { return this.scene === 'race' ? 1 : this.scene === 'menu' ? 0.35 : 0.3; }

  /** Unplugs the player's engine and tyres once they have faded out, so menus do not pay for silent sound. */
  private restCar(rest: boolean, afterMs: number): void {
    if (this.restTimer) { clearTimeout(this.restTimer); this.restTimer = null; }
    const g = this.graph;
    if (!g) return;
    if (!rest) { g.carEngine.connect(g.engineDuck); g.carFx.connect(g.fxBus); return; }
    this.restTimer = setTimeout(() => { this.restTimer = null; disconnect(g.carEngine); disconnect(g.carFx); }, afterMs);
  }

  setScene(scene: AudioScene, force = false): void {
    if (scene !== 'menu' && scene !== 'race' && scene !== 'paused' && scene !== 'results') return;
    const prev = this.scene;
    if (prev === scene && !force) return;
    this.scene = scene;
    const g = this.graph, ctx = this.ctx;
    if (!g || !ctx) return;
    const now = ctx.currentTime;
    const carOn = scene === 'race';
    this.restCar(!carOn, scene === 'results' ? REST_AFTER_RACE_MS : REST_MS);
    ramp(g.carEngine.gain, carOn ? 1 : 0, now, scene === 'paused' ? 0.03 : scene === 'results' ? 0.6 : 0.08);
    ramp(g.carFx.gain, carOn ? 1 : 0, now, scene === 'paused' ? 0.03 : 0.3);
    ramp(g.ambBus.gain, busGains(this.settings).effects * this.ambScale(), now, 0.5);
    ramp(g.pauseFilter.frequency, scene === 'paused' ? 900 : 20000, now, 0.15);
    ramp(g.duck.gain, scene === 'paused' ? 0.55 : 1, now, 0.15);
    if (!carOn) {
      for (const r of this.rivals) r.release(now);
      this.slots = this.slots.map(() => null);
      this.car?.silence(now);
      ramp(g.reverbSend.gain, 0, now, 0.1);
      ramp(g.echoSend.gain, 0, now, 0.1);
    }
    if (scene === 'menu' || scene === 'results') {
      this.music?.play(MENU_TRACK);
      this.world?.menu(now);
    } else if (scene === 'race' && (prev !== 'paused' || this.music?.currentId === MENU_TRACK.id || force)) {
      const order = mapAudio(this.race.map).music;
      let n = this.raceCount.get(this.race.map) ?? -1;
      if (prev !== 'paused' || n < 0) { n++; this.raceCount.set(this.race.map, n); }
      const id = order[n % order.length];
      this.music?.play(RACE_TRACKS.find((t) => t.id === id) ?? RACE_TRACKS[0]!);
    }
    if (scene === 'race' && (prev === 'menu' || prev === 'results')) {
      // A fresh race: the engine starts, the rivals and events forget the last race.
      this.controller.start();
      this.rivalCtl.clear();
      this.events?.reset();
      if (this.engine) this.events?.starter(this.race.car);
    }
  }

  /** Lightning was seen; its thunder arrives after `delay` seconds. */
  thunder(delay: number, power: number): void { if (this.scene === 'race') this.world?.thunder(delay, power); }

  // ---------------------------------------------------------------- per frame

  update(dt: number, cars: readonly CarState[], player: CarState, listener: Listener, env: AudioEnv): void {
    const ctx = this.ctx, g = this.graph;
    if (!ctx || !g || this.disposed) return;
    const step = finiteClamp(dt, 0, 0.25, 0);
    const now = ctx.currentTime;
    if (listener && typeof listener === 'object') {
      this.listener = {
        x: finite(listener.x, this.listener.x), y: finite(listener.y, this.listener.y), z: finite(listener.z, this.listener.z),
        rightX: finite(listener.rightX, 1), rightZ: finite(listener.rightZ, 0),
        vx: finite(listener.vx, 0), vy: finite(listener.vy, 0), vz: finite(listener.vz, 0),
      };
    }
    this.shots?.prune(now);
    if (this.scene !== 'race' || !player) return;
    if (isCar(player.car) && player.car !== this.engineCar) this.useCar(player.car);

    const drive = this.controller.update(player, step);
    this.lastDrive = drive;
    this.engine?.set(drive, now);
    const rpmN = (drive.rpm - this.controller.idleRpm) / Math.max(1, this.controller.redlineRpm - this.controller.idleRpm);
    ramp(g.duck.gain, musicDuck(drive.load, rpmN, true), now, 0.25);

    const scrape = this.events?.stepScrape(step) ?? 0;
    this.car?.update(player, this.engineCar, this.world?.map ?? this.race.map, step, now, scrape, finite(env?.tunnel, 0) > 0.6 ? 'dry' : this.world ? surfaceClass(this.world.look.weather) : undefined);
    this.world?.update(env, finite(player.s, 0), finite(player.speed, 0), step, now);
    this.events?.watchChain(player);
    this.updateRivals(cars, player, step, now);
  }

  private updateRivals(cars: readonly CarState[], player: CarState, step: number, now: number): void {
    if (!Array.isArray(cars) || this.rivals.length === 0) return;
    const wanted = nearestRivals(cars, player.id, this.listener, MAX_RIVALS);
    const next = assignSlots(this.slots, wanted);
    next.forEach((id, i) => {
      const voice = this.rivals[i];
      if (!voice) return;
      if (id === null) { voice.release(now); return; }
      const car = cars.find((c) => c && c.id === id);
      if (!car) { voice.release(now); return; }
      const carId: CarId = isCar(car.car) ? car.car : this.race.car;
      this.wantVoice(CARS[carId].voice);
      const set = this.loadedBands(CARS[carId].voice);
      let ctl = this.rivalCtl.get(id);
      if (!ctl) { ctl = new EngineController(carId); this.rivalCtl.set(id, ctl); }
      const d = ctl.update(car, step);
      if (!set || !voice.assign(id, set.key, set.bands, this.buffers, now)) return;
      const sp = spatialise(this.listener, car.x, car.y + 0.5, car.z, car.vx, car.vy, car.vz);
      voice.set(d, sp.gain * LEVEL.rival * (0.55 + 0.45 * d.load), sp.pan, sp.doppler, sp.air * (0.45 + 0.55 * d.load), now);
    });
    this.slots = next;
  }

  // ---------------------------------------------------------------- events

  /** Every SimEvent is accepted; unknown or malformed ones are ignored. */
  handleEvents(events: readonly SimEvent[], cars: readonly CarState[], playerId: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.graph || this.disposed || !Array.isArray(events) || !this.events) return;
    const carList = Array.isArray(cars) ? cars : [];
    for (const e of events) {
      if (!e || typeof e !== 'object') continue;
      try { this.events.handle(e, carList, playerId, ctx.currentTime, this.scene === 'race'); } catch { /* one bad event must not stop the rest */ }
    }
  }

  ui(sound: UiSoundName): void {
    const g = this.graph;
    if (!g || !this.ctx || !this.shots) return;
    const key = sound === 'move' || sound === 'select' || sound === 'back' || sound === 'start' ? `ui_${sound}` : null;
    if (!key) return;
    this.shots.play(this.synthBuffers.get(key), g.uiBus, 1, {} as ShotOptions);
    if (this.scene === 'race' || this.scene === 'paused') dipEngine(g, this.ctx.currentTime, 0.7, 0.15);
  }

  private rand(): number {
    let x = this.rng;
    x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0;
    this.rng = x || 1;
    return x / 4294967296;
  }

  // ---------------------------------------------------------------- debug

  get debug(): { contextState: string; engine: { rpm: number; load: number }; activeVoices: number; peak: number; engineKind: string; scene: AudioScene; music: string | null; car: CarId; map: MapId; rivalVoices: (string | null)[]; synthPending: number } {
    const ctx = this.ctx;
    let peak = 0;
    const an = this.graph?.analyser;
    if (an) {
      try {
        const data = new Float32Array(an.fftSize);
        an.getFloatTimeDomainData(data);
        for (let i = 0; i < data.length; i++) peak = Math.max(peak, Math.abs(data[i]!));
      } catch { peak = 0; }
    }
    const rivalsOn = this.slots.filter((s) => s !== null).length;
    return {
      contextState: ctx ? ctx.state : this.disposed ? 'disposed' : 'none',
      engine: { rpm: this.lastDrive.rpm, load: this.lastDrive.load },
      activeVoices: (this.shots?.count ?? 0) + (this.car?.active ?? 0) + rivalsOn + (this.music?.voices ?? 0) + (this.engine && this.scene === 'race' ? 1 : 0),
      peak,
      engineKind: this.engineKind,
      scene: this.scene,
      music: this.music?.currentId ?? null,
      car: this.engineCar,
      map: this.race.map,
      rivalVoices: this.rivals.map((r) => (r.carId === null ? null : r.voiceKey)),
      synthPending: this.synthPending,
    };
  }
}

