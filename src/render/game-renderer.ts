import { CubeCamera, FogExp2, HalfFloatType, LinearMipmapLinearFilter, PCFShadowMap, PerspectiveCamera, Scene, SpotLight, type Texture, Vector3, WebGLCubeRenderTarget, WebGLRenderer } from 'three';
import { clamp01, damp, lerp, smoothstep, wrapAngle } from '../core/math.ts';
import { CARS, type CarId } from '../core/cars.ts';
import { type Conditions, NATIVE } from '../core/conditions.ts';
import { Terrain } from '../core/terrain.ts';
import type { DragState } from '../core/drag.ts';
import type { Track } from '../core/track.ts';
import { type CameraMode, type CarState, impactLevel, landingLevel, type QualityTier, type RaceState, type SimEvent } from '../core/types.ts';
import { AssetLoader } from './assets.ts';
import { loadCar } from './car-model.ts';
import { crowdCheer } from './buildings.ts';
import { type CarAssets, CarModel } from './car-model.ts';
import { ChaseCamera } from './chase-camera.ts';
import type { DragonNow, RaceView } from './dragon/director.ts';
import { Effects } from './effects.ts';
import type { GhostPose } from '../core/ghost-player.ts';
import { GhostCar } from './ghost-car.ts';
import { conditions, FAR_PLANE, MIRRORED_LAYER, mood, MOOD_UNIFORMS, NEAR_PLANE, REFLECTED_LAYER, setMood } from './environment.ts';
import { PostChain } from './post.ts';
import { QUALITY, type QualityProfile } from './quality.ts';
import { installShaderChunks } from './shader-chunks.ts';
import { stripShow } from './strip-show.ts';
import { SunShadows } from './sun-shadows.ts';
import { Storm } from './storm.ts';
import { Fall } from './weather-fall.ts';
import { WetMirror } from './wet-mirror.ts';
import { EarlyShaders, warming } from './early-shaders.ts';
import { fetchWorld, placeSpots, prepareWorld, World } from './world.ts';

export interface Pose { x: number; y: number; z: number; yaw: number; pitch: number; roll: number }
export type View = { kind: 'menu' } | { kind: 'garage' } | { kind: 'intro'; f: number } | { kind: 'race'; mode: CameraMode; lookBack: boolean; /** Where the player turned the camera, in radians off its own aim. */ look?: { readonly yaw: number; readonly pitch: number } | null } | { kind: 'victory' };
/** Another lap's car, and how much of it shows. */
export interface GhostView { readonly pose: Readonly<GhostPose>; readonly show: number }
export interface FrameInput { ghost?: GhostView | null; cars: readonly CarState[]; previous: (id: number) => Readonly<Pose>; alpha: number; view: View; dt: number; moving: boolean; /** Lights and boards of the drag strip. */ drag?: DragState | null; /** Lets scenery follow the race: the dragon needs it. */ race?: RaceState }

const LAMP_SPACING = 9, PROBE_SIZE = 128;
/** Size of the wet road's mirror, relative to the picture. */
const MIRROR_SCALE: Readonly<Record<QualityTier, number>> = { low: 0.25, medium: 0.33, high: 0.45, ultra: 0.6 };

/** Owns the canvas. Draws whatever the simulation says, at whatever quality the machine can hold. */
export class GameRenderer {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(60, 1, NEAR_PLANE, FAR_PLANE);
  readonly rig: ChaseCamera;
  /** Overrides the camera for screenshots. */
  pose: ((camera: PerspectiveCamera) => void) | null = null;
  private track: Track | null = null; private _terrain: Terrain | null = null; private readonly loader: AssetLoader; private readonly garage = new Map<CarId, CarAssets>(); private readonly mirror = new WetMirror(); private readonly canvas: HTMLCanvasElement; private readonly shadows: SunShadows;
  private quality: QualityProfile = QUALITY.high; private tier: QualityTier = 'high'; private scale = 1;
  private post: PostChain | null = null; private world: World | null = null; private effects: Effects | null = null;
  private models: { car: CarId; model: CarModel }[] = []; private poses: Pose[] = [];
  private readonly probe: WebGLCubeRenderTarget; private readonly probeCam: CubeCamera; private probeFace = 0; private drawnAt = 0; private probeReady = 0; private probeTick = false;
  /** Always in the scene: a changing number of lights would recompile every material. */
  private readonly headlight = new SpotLight(0xffe6c4, 0, 75, 0.46, 0.65, 1.35);
  private time = 0; private indoor = 0; private exposure = 0.95; private boost = 0; private fade = 1; private fadeTo = 1; private cut = true; private lastView = '';
  private readonly subject = new Vector3(); private _blur = true;

  constructor(canvas: HTMLCanvasElement, base: string, sizes: Record<string, number>) {
    installShaderChunks();
    this.canvas = canvas;
    this.renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, depth: false });
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = PCFShadowMap; this.renderer.info.autoReset = false;
    this.renderer.debug.checkShaderErrors = false;
    this.loader = new AssetLoader(base, this.renderer, sizes);
    this.scene.fog = new FogExp2(0xffffff, mood.hazeDensity);
    this.scene.matrixWorldAutoUpdate = false; this.headlight.layers.enable(REFLECTED_LAYER); this.headlight.layers.enable(MIRRORED_LAYER); this.scene.add(this.headlight, this.headlight.target);
    this.shadows = new SunShadows(this.scene); this.rig = new ChaseCamera(this.camera);
    this.probe = new WebGLCubeRenderTarget(PROBE_SIZE, { type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter }); this.probeCam = new CubeCamera(0.5, 3000, this.probe); for (const c of this.probeCam.children) c.layers.set(REFLECTED_LAYER);
  }

  /** The land of the loaded map. */
  get terrain(): Terrain { if (!this._terrain) throw new Error('No map is loaded'); return this._terrain; }
  get qualityTier(): QualityTier { return this.tier; }
  get motionBlur(): boolean { return this._blur; }
  set motionBlur(on: boolean) { this._blur = on; if (this.post) this.post.blurEnabled = on; }

  setQuality(tier: QualityTier): void {
    const replant = this.world !== null && QUALITY[tier] !== this.quality;
    this.tier = tier; this.quality = QUALITY[tier]; this.loader.setAnisotropy(this.quality.anisotropy);
    this.shadows.configure({ sizes: this.quality.shadowSizes, halves: this.quality.shadowHalves, soft: this.quality.softShadows });
    this.post?.dispose(); this.post = new PostChain(this.renderer, this.scene, this.camera, this.quality); this.post.blurEnabled = this._blur;
    if (replant) { this.world!.replant(this.quality); this.makeEffects(); }
    this.cut = true; this.resize();
  }
  /** Fine control used by the frame-rate governor: 0.6..1 of the tier's resolution. */
  setResolutionScale(k: number): void { if (Math.abs(k - this.scale) < 0.01) return; this.scale = k; this.resize(); }
  get resolutionScale(): number { return this.scale; }

  resize(): void {
    const w = Math.max(1, this.canvas.clientWidth), h = Math.max(1, this.canvas.clientHeight);
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, this.quality.pixelRatio) * this.scale); this.renderer.setSize(w, h, false);
    this.post?.setSize(w, h); const k = this.renderer.getPixelRatio(); this.mirror.setSize(w * k, h * k, MIRROR_SCALE[this.tier]); this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }

  /** The time and weather on screen. */
  get conditions(): Conditions { return conditions; }
  /** This place is on screen in these conditions. */
  shows(track: Track, look: Conditions): boolean { return track === this.track && this.world !== null && look.time === conditions.time && look.weather === conditions.weather; }

  /** Fetches the cars and the map that are not here yet, and swaps the world if the map or its conditions change. Call setCars afterwards. */
  async load(track: Track, line: Float32Array, cars: readonly CarId[], onProgress: (f: number, label: string) => void, look: Conditions = NATIVE[track.def.id]): Promise<void> {
    const fresh = !this.shows(track, look), share = fresh ? 0.62 : 1, map = track.def.id, before = this.track?.def.id, lookBefore = conditions;
    if (fresh) setMood(map, look); // the files to fetch depend on it
    try {
      if (fresh) this.post?.prepare(this.renderer);
      this.loader.begin((f) => onProgress(f * share, 'Downloading'));
      const [files, puffs] = await Promise.all([fresh ? fetchWorld(this.loader, map) : null, this.loader.texture('tex/smoke.webp', { srgb: false, repeat: false }), fresh ? prepareWorld(this.renderer, map) : null, ...cars.map((id) => this.fetchCar(id))]);
      if (!files) return;
      this.puffs = puffs;
      const step = async (f: number, label: string) => { onProgress(share + f * (1 - share), label); await new Promise<void>((r) => setTimeout(r, 0)); };
      this.clearCars(); this.world?.dispose(); this.world = null; this.effects?.dispose(); this.effects = null;
      this.track = track; this._terrain = new Terrain(track); this.rig.terrain = this._terrain; (this.scene.fog as FogExp2).density = mood.hazeDensity; this.shadows.aim(); this.exposure = mood.exposure;
      this.makeEffects(); this.understudies = cars.map((id, i) => new CarModel(this.garage.get(id)!, i === 0));
      this.world = await World.build(this.renderer, this.scene, this.camera, this.probe, this.shadows, track, this._terrain, files, line, this.quality, [...this.understudies.map((m) => m.root), this.effects!.group, ...(this.fall ? [this.fall.group] : [])], step);
      this.cut = true;
    } catch (e) { this.dismiss(); if (fresh && before && this.world && this.track?.def.id === before) setMood(before, lookBefore); throw e; }
  }
  async fetchCar(id: CarId): Promise<void> { if (!this.garage.has(id)) this.garage.set(id, await loadCar(this.loader, id)); }
  has(cars: readonly CarId[]): boolean { return cars.every((id) => this.garage.has(id)); }
  /** Models fetched so far. */
  get cars(): readonly CarId[] { return [...this.garage.keys()]; }
  /** A complete place is on screen. */
  get ready(): boolean { return this.world !== null; }
  private shapes() { return this.models.map((m) => CARS[m.car].shape); }
  private makeEffects(): void { this.effects?.dispose(); this.effects = new Effects(this.terrain, this.quality, this.headlight, this.puffs); this.scene.add(this.effects.group); this.effects.reset(this.shapes()); this.storm?.dispose(this.scene); this.storm = mood.rain ? new Storm((delay, power) => this.onThunder?.(delay, power)) : null; this.fall?.dispose(); this.fall = mood.rain || mood.snow ? new Fall(this.quality) : null; if (this.fall) this.scene.add(this.fall.group); }
  /** Pictures of smoke, for everything that hangs in the air. */
  private puffs: Texture | null = null;
  private fall: Fall | null = null; private storm: Storm | null = null;
  /** Lightning was seen: thunder follows after `delay` seconds, `power` 0..1. */
  onThunder: ((delay: number, power: number) => void) | null = null;
  private clearCars(): void { for (const m of this.models) { m.model.root.removeFromParent(); m.model.dispose(); } this.models = []; this.poses = []; }

  /** Cars that only keep their shaders alive until the real ones are on the grid. */
  private understudies: CarModel[] = [];
  private dismiss(): void { for (const m of this.understudies) m.dispose(); this.understudies = []; }
  /** Shaders were just compiled: the next frame does the shadow maps' ones too. */
  private fresh = false;
  /** Hands every shader to the driver at once so they build side by side. */
  async compile(): Promise<void> {
    await new EarlyShaders(this.renderer, this.scene, this.camera, this.probe).send(this.scene); this.dismiss(); this.fresh = true; // the probe has the output format of the main pass
  }

  async warmUp(frame: () => FrameInput, onProgress: (f: number) => void): Promise<void> {
    await this.compile();
    const spots = placeSpots(this.terrain.track.def.id);
    warming.now = true;
    try { for (const [i, s] of spots.entries()) { this.debugCamera(s, 0, 2.2, 0, 0); this.draw(frame(), 1 / 60); onProgress((i + 1) / spots.length); await new Promise<void>((r) => setTimeout(r, 0)); } } finally { warming.now = false; }
    this.cut = true;
  }

  /** Average milliseconds to finish a frame at the busiest view, with the GPU drained. */
  async benchmark(frame: () => FrameInput): Promise<number> {
    const gl = this.renderer.getContext(), px = new Uint8Array(4), times: number[] = [];
    for (let i = 0; i < 9; i++) { const t = performance.now(); this.render(frame()); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); times.push(performance.now() - t); await new Promise<void>((r) => setTimeout(r, 0)); }
    this.rig.cut(); this.cut = true; return times.slice(3).sort((a, b) => a - b)[2]!;
  }

  setCars(cars: readonly CarState[]): void {
    if (!this.world) return;
    const spare = [...this.models];
    this.models = cars.map((c) => {
      const at = spare.findIndex((m) => m.car === c.car && m.model.isPlayer === c.isPlayer); if (at >= 0) return spare.splice(at, 1)[0]!;
      const assets = this.garage.get(c.car); if (!assets) throw new Error(`Car not loaded: ${c.car}`);
      const model = new CarModel(assets, c.isPlayer); model.root.traverse((o) => { o.layers.enable(MIRRORED_LAYER); if (!c.isPlayer) o.layers.enable(REFLECTED_LAYER); });
      this.scene.add(model.root); return { car: c.car, model };
    });
    for (const m of spare) { m.model.root.removeFromParent(); m.model.dispose(); }
    cars.forEach((c, i) => { const { model } = this.models[i]!; model.setColour(c.colour); model.uniforms.uNight.value = mood.night; model.uniforms.uWet.value = mood.wet; });
    this.poses = cars.map((c) => ({ x: c.x, y: c.y, z: c.z, yaw: c.yaw, pitch: c.pitch, roll: c.roll }));
    this.effects?.reset(this.shapes()); this.cut = true; this.rig.cut(); this.probeReady = 0;
  }
  /** The see-through car of a recorded lap; null takes it away. Compile afterwards. */
  setGhost(car: { readonly car: CarId; readonly colour: number } | null): void {
    const assets = car && this.garage.get(car.car); if (car && assets && this.ghost?.assets === assets) { this.ghost.setColour(car.colour); return; }
    this.ghost?.dispose(); this.ghost = car && assets ? new GhostCar(assets, car.colour, MIRRORED_LAYER) : null; if (this.ghost) this.scene.add(this.ghost.root);
  }
  private ghost: GhostCar | null = null;
  setPlayerColour(index: number): void { this.models.find((m) => m.model.isPlayer)?.model.setColour(index); }
  handleEvents(events: readonly SimEvent[], cars: readonly CarState[]): void {
    this.effects?.handle(events, cars, this.camera.position);
    for (const e of events) {
      const mine = 'car' in e && cars[e.car]?.isPlayer;
      if (mine && e.type === 'impact') this.rig.hit(e.scrape ? 0.06 : 0.1 + impactLevel(e.force) * 0.8); else if (mine && e.type === 'land') this.rig.hit(landingLevel(e.force) * 0.55); else if (mine && e.type === 'reset') { this.cut = true; this.rig.cut(); }
      else if (mine && e.type === 'launch') this.rig.hit(e.grade === 'bog' ? 0.12 : 0.34); else if (mine && e.type === 'shiftgrade' && e.grade === 'perfect') this.rig.hit(0.16);
      else if (e.type === 'tree' && e.light === 'green') this.cheer = 1;
      // Back at the start line for the next run: a hard cut through black.
      else if (e.type === 'dragreset') { this.cut = true; this.rig.cut(); this.fade = 0; this.fadeTo = 1; }
    }
  }
  /** Extra noise in the stands, dying away. */
  private cheer = 0;
  /** Dips to black; resolves while the screen is dark. unblink() brings the picture back. */
  async blink(ms = 220): Promise<void> { this.fadeTo = 0; await new Promise((r) => setTimeout(r, ms)); }
  unblink(): void { this.fadeTo = 1; }

  render(input: FrameInput): void {
    const { view, dt } = input; if (!this.world) return;
    this.interpolate(input);
    const i = Math.max(0, input.cars.findIndex((c) => c.isPlayer)), player = input.cars[i], pose = this.poses[i];
    if (player && pose) {
      const size = CARS[player.car].shape.cameraScale;
      if (view.kind !== this.lastView) { if (!(this.lastView === 'intro' && view.kind === 'race') && !(this.lastView === 'race' && view.kind === 'victory')) { this.rig.cut(); this.cut = true; } this.lastView = view.kind; }
      switch (view.kind) {
        case 'menu': this.rig.orbit(pose, this.time, dt, false, size); break;
        case 'garage': this.rig.orbit(pose, this.time, dt, true, size); break;
        case 'intro': this.rig.intro(pose, view.f, size); break;
        case 'race': this.rig.follow(player, pose, view.mode, dt, view.lookBack, view.look); break;
        case 'victory': this.rig.victory(pose, this.time, dt, size); break;
      }
      this.rig.rise(view.kind === 'garage' ? 0.35 : view.kind === 'menu' ? 0.27 : 0, view.kind === 'garage' ? 0.12 : 0);
    }
    this.pose?.(this.camera);
    this.draw(input, dt);
  }

  private interpolate({ cars, previous, alpha }: FrameInput): void {
    cars.forEach((c, i) => {
      const p = previous(c.id), o = this.poses[i]; if (!o) return;
      o.x = lerp(p.x, c.x, alpha); o.y = lerp(p.y, c.y, alpha); o.z = lerp(p.z, c.z, alpha); o.yaw = p.yaw + wrapAngle(c.yaw - p.yaw) * alpha; o.pitch = lerp(p.pitch, c.pitch, alpha); o.roll = lerp(p.roll, c.roll, alpha);
    });
  }

  private depthInTunnel(s: number): number { const { from, to } = this.terrain.tunnel; return smoothstep(from - 6, from + 14, s) * (1 - smoothstep(to - 14, to + 6, s)); }

  private draw(input: FrameInput, dt: number): void {
    const { cars, moving, view } = input, step = Math.min(dt, 0.1), cam = this.camera; this.time += step; MOOD_UNIFORMS.uClock.value = this.time % 3600;
    const pi = Math.max(0, cars.findIndex((c) => c.isPlayer)), player = cars[pi], pose = this.poses[pi];
    cam.updateMatrixWorld();
    if (pose) this.subject.set(pose.x, pose.y + 0.5, pose.z);
    const lit = player ? this.depthInTunnel(player.s) : 0; this.indoor = this.cut ? lit : damp(this.indoor, lit, 6, step);
    this.exposure = damp(this.exposure, mood.exposure * (1 + 0.5 * this.indoor), 2.2, step); this.boost = damp(this.boost, player?.boosting && moving ? 1 : 0, 6, step); const now = performance.now(); this.fade = damp(this.fade, this.fadeTo, 14, Math.min(0.1, (now - this.drawnAt) / 1000)); this.drawnAt = now; // keeps going while paused
    this.cheer = Math.max(0, this.cheer - step / 9);
    crowdCheer.value = Math.max(this.cheer, view.kind === 'race' ? 0.5 : view.kind === 'victory' ? 0.95 : 0.22);
    cars.forEach((c, i) => this.models[i]?.model.update(c, this.poses[i]!, step, cam.position, this.depthInTunnel(c.s), c.s / LAMP_SPACING, this.quality.lod));
    const own = this.models[pi]?.model;
    stripShow.state = input.drag ?? null; this.world?.update({ camera: cam, time: this.time, dt: step, cut: this.cut, warming: warming.now, race: this.raceView(input, player) });
    if (this.ghost) if (input.ghost) this.ghost.update(input.ghost.pose, input.ghost.show, cam.position, pose); else this.ghost.root.visible = false;
    this.lampLight(cars);
    this.effects?.update(cars, this.poses, cam.position, this.time, step, this.indoor, moving);
    this.fall?.update(cam, this.time, step, this.cut, this.headlight); this.storm?.update(step, this.scene);
    if (this.cut) { this.shadows.invalidate(); this.post?.cut(); this.cut = false; }
    const warmed = this.fresh ? this.shadows.warm() : null; this.fresh = false;
    this.scene.updateMatrixWorld(); this.shadows.update(cam, this.subject);
    this.renderer.info.reset();
    if (mood.wet > 0 && this.world?.mirrors && player) this.mirror.render(this.renderer, this.scene, cam, this.terrain.track.surfaceHeight(player.s, player.d)); else this.mirror.off();
    this.post?.render(dt, cam, this.subject, { hot: this.effects?.hot, boost: this.boost, time: this.time, exposure: this.exposure, fade: clamp01(this.fade) });
    this.reflect(own); warmed?.();
  }

  private raceView({ race, view }: FrameInput, player: CarState | undefined): RaceView | null {
    return race && player ? { phase: race.phase, clock: race.clock, laps: race.config.laps, player, fire: race.fire, idle: view.kind === 'menu' || view.kind === 'garage' } : null;
  }
  /** The living dragon, while a place that has one is loaded. */
  get dragon(): DragonNow | null { return this.world?.dragon ?? null; }

  /** Baked lamps also fall on moving cars: looked up where each one stands. */
  private lampLight(cars: readonly CarState[]): void {
    const field = this.world?.lamps; if (!field?.lamps.length) return;
    cars.forEach((_, i) => { const p = this.poses[i], m = this.models[i]?.model; if (p && m) { field.at(p.x, p.y + 0.8, p.z, 0, 0.5, 0, this.glow, 1); m.uniforms.uGlow.value.setRGB(...this.glow); } });
  }
  private readonly glow: [number, number, number] = [0, 0, 0];

  /** Live reflections on the player's paint: one face of a small cube per frame. */
  private reflect(own: CarModel | undefined): void {
    if (!own || !this.quality.reflections) { own?.setProbe(null, 0); return; }
    const cam = this.probeCam; cam.position.copy(this.subject); cam.position.y += 0.35; cam.updateMatrixWorld();
    const target = this.renderer.getRenderTarget();
    const children = cam.children as PerspectiveCamera[]; if (cam.coordinateSystem !== this.renderer.coordinateSystem) { cam.coordinateSystem = this.renderer.coordinateSystem; cam.updateCoordinateSystem(); }
    const faces = this.probeReady < 6 ? 6 : 1; if (faces === 1 && (this.probeTick = !this.probeTick)) return;
    for (let k = 0; k < faces; k++) { const f = this.probeFace; this.probe.texture.generateMipmaps = f === 5 || (faces === 1 && f % 3 === 2); this.renderer.setRenderTarget(this.probe, f); this.renderer.clear(); this.renderer.render(this.scene, children[f]!); this.probeFace = (f + 1) % 6; this.probeReady++; }
    this.renderer.setRenderTarget(target);
    own.setProbe(this.probe.texture, 1);
  }

  private debugCamera(s: number, d: number, height: number, yawDeg: number, pitchDeg: number): void {
    const p = this.terrain.track.pointAt(s, d), a = (yawDeg * Math.PI) / 180, fx = p.tx * Math.cos(a) - p.tz * Math.sin(a), fz = p.tz * Math.cos(a) + p.tx * Math.sin(a);
    this.camera.position.set(p.x, p.y + height, p.z); this.camera.up.set(0, 1, 0); this.camera.lookAt(p.x + fx, p.y + height + Math.tan((pitchDeg * Math.PI) / 180), p.z + fz); this.cut = true;
  }
  /** Screenshot hook: a free camera beside the road, with frame statistics. */
  debugView(input: FrameInput, s: number, d: number, height: number, yaw: number, pitch: number): unknown {
    this.interpolate(input); this.debugCamera(s, d, height, yaw, pitch); const t = performance.now();
    for (let i = 0; i < 3; i++) this.draw(input, 1 / 60);
    this.renderer.getContext().finish();
    return { ms: ((performance.now() - t) / 3).toFixed(1), calls: this.renderer.info.render.calls, tris: this.renderer.info.render.triangles };
  }
}
