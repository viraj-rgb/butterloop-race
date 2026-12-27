import type { GameAudio } from '../audio/audio.ts';
import type { CarId } from '../core/cars.ts';
import { fitConditions, type TimeId, type WeatherId } from '../core/conditions.ts';
import { bestKey, clearBestTimes, loadSave, storeSave } from '../core/save.ts';
import type { Track } from '../core/track.ts';
import { type CameraMode, impactLevel, landingLevel, NEUTRAL_INPUT, type QualityTier, type RaceConfig, type SaveData, type Settings, type SimEvent } from '../core/types.ts';
import { InputManager } from '../input/input.ts';
import type { InputAction } from '../input/keymap.ts';
import { GameRenderer, type FrameInput, type View } from '../render/game-renderer.ts';
import type { Simulation } from '../sim/simulation.ts';
import { GameUi, type ScreenName } from '../ui/ui.ts';
import { courseHash } from '../core/ghost-format.ts';
import { Times } from '../net/times.ts';
import { LiveRoom, type LinkState, type RoomTrouble } from '../net/live-room.ts';
import type { RoomView } from '../net/room-wire.ts';
import { OnlineRace } from './online-race.ts';
import { Courses } from './courses.ts';
import { GhostRun } from './ghost-run.ts';
import { Governor, guessTier, tierFromBenchmark } from './governor.ts';
import { type Outcome, RaceSession } from './session.ts';
import { surroundings } from './surroundings.ts';

const CAMERAS: readonly CameraMode[] = ['chase', 'far', 'bonnet'];
const INTRO_SECONDS = 2.4, VICTORY_SECONDS = 3.4, MAX_FRAME = 0.25, FADE_MS = 200;
const RACING: ReadonlySet<ScreenName> = new Set(['race']);

const lookOf = (c: RaceConfig): { time: TimeId; weather: WeatherId } => fitConditions(c.map, c.time, c.weather);

export interface GameParts { canvas: HTMLCanvasElement; root: HTMLElement; base: string; sizes: Record<string, number> }

/** Connects simulation, picture, sound, input and interface. Holds no rules of its own. */
export class Game {
  private readonly courses = new Courses((Date.now() & 0xffff) || 1);
  /** The simulation of the place on screen. */
  sim: Simulation;
  readonly renderer: GameRenderer; readonly ui: GameUi; readonly input: InputManager;
  audio: GameAudio | null = null;
  save: SaveData = loadSave();
  readonly times = new Times(); private readonly ghosts = new GhostRun(this.times);
  readonly live = new LiveRoom(); /** The live race on screen, from its loading until the player is back in the room. */ private online: OnlineRace | null = null; private outcome: Outcome | null = null;
  private readonly governor = new Governor(); private readonly parts: GameParts;
  private session: RaceSession | null = null; private last = 0; private fps = 60; private frameMs = 16.7; private introTime = 0; private racing = false; private paused = false; private changing = false; private loading = false; private showcase = 0; /** Newest car asked for in the garage. */ private wanted = 0; private dead = false; private autoTier: QualityTier = 'medium'; private ready = false; private raf = 0;

  constructor(parts: GameParts) {
    this.parts = parts;
    this.sim = this.courses.get(this.save.config.map).sim;
    this.renderer = new GameRenderer(parts.canvas, `${parts.base}assets/`, parts.sizes);
    this.input = new InputManager(parts.root);
    this.ui = new GameUi(parts.root, this.save, {
      onStart: (c) => { this.keep({ ...this.save, config: { mode: c.mode, map: c.map, car: c.car, ...fitConditions(c.map, c.time, c.weather), laps: c.laps, rivals: c.rivals, difficulty: c.difficulty } }); this.input.setTouchSteer(this.save.settings.touchSteer); void this.startRace(c); },
      onResume: () => {}, onRestart: () => void this.startRace(this.sim.state.config), onQuit: () => { this.leaveOnline(); void this.toMenu(); }, live: this.live,
      onSettings: (s) => this.applySettings(s), onCar: (id) => this.showCar(id), onColour: (car, i) => this.setColour(car, i), onSound: (k) => this.audio?.ui(k), onScreen: (s) => this.onScreen(s), onGesture: () => void this.audio?.unlock(), onCovered: () => this.blur(),
      onResetBest: () => { this.keep(clearBestTimes(this.save)); void this.times.clearOwn(); },
      times: this.times, onCourse: (map) => courseHash(this.courses.get(map).track),
    });
    this.live.onRoom = (room) => this.onRoom(room); this.live.onState = (s, why) => this.onLink(s, why); this.live.onShot = (s) => this.online?.shot(s); this.live.onFire = (race, cue) => { if (this.online?.race === race) this.online.fire(cue); };
    this.input.onAction((a) => this.action(a)); this.input.onDevice((d) => { this.ui.setDevice(d); this.frameForThumbs(); }); this.ui.setDevice(this.input.device); this.frameForThumbs();
    // A saved tilt setting is applied from the Race button: iPhones only allow motion access inside a tap.
  }

  get track(): Track { return this.sim.track; }
  private keep(save: SaveData): void { this.save = save; storeSave(save); }

  // Loading ------------------------------------------------------------------

  async load(): Promise<void> {
    const { ui, renderer, sim } = this, s = this.save.settings, { map, car } = this.save.config, look = fitConditions(map, this.save.config.time, this.save.config.weather);
    renderer.renderer.domElement.addEventListener('webglcontextlost', this.lost); document.addEventListener('visibilitychange', this.visibility);
    const gl = renderer.renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info'), gpu = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
    const touch = this.input.device === 'touch';
    this.autoTier = guessTier(gpu, touch, navigator.hardwareConcurrency || 4);
    renderer.setQuality(s.quality === 'auto' ? this.autoTier : s.quality); renderer.motionBlur = s.motionBlur; renderer.rig.shakeEnabled = s.cameraShake; sim.setSteeringAssist(s.steeringAssist);
    renderer.onThunder = (delay, power) => this.audio?.thunder(delay, power);
    const sound = import('../audio/audio.ts').then(({ GameAudio }) => { const a = new GameAudio(`${this.parts.base}assets/audio/`); a.applySettings(this.save.settings); a.setScene('menu'); a.setRace({ car, map, rivals: [], ...look }); this.audio = a; return a.preload(); }).catch((e: unknown) => { console.warn('Sound is unavailable', e); });
    await renderer.load(sim.track, sim.racingLine().d, [car], (f, label) => ui.setLoading(f * 0.92, label), look);
    ui.setTrack(sim.track); this.resetMenuCars(car);
    await renderer.warmUp(() => this.frameInput({ kind: 'menu' }, 1 / 60), (f) => ui.setLoading(0.92 + f * 0.07, 'Warming the tyres'));
    await this.measure();
    await Promise.race([sound, new Promise((r) => setTimeout(r, 4000))]);
    if (this.dead) return;
    this.ready = true; ui.setLoaded(); void this.times.sendAll(); // whatever could not be sent last time
    window.addEventListener('resize', this.resize); window.addEventListener('blur', this.blur);
    this.resize(); // the window may have turned while loading
    this.last = performance.now(); this.raf = requestAnimationFrame(this.frame);
  }

  /** Times this place on this machine and lowers the detail if it is too much. Only while the player has left quality to the game. */
  private async measure(): Promise<void> {
    if (this.save.settings.quality !== 'auto') return;
    const { renderer } = this, tier = renderer.qualityTier, ms = await renderer.benchmark(() => this.frameInput({ kind: 'race', mode: 'chase', lookBack: false }, 1 / 60)), measured = tierFromBenchmark(tier, ms);
    this.governor.expectedMs = ms;
    if (measured !== tier) { this.autoTier = measured; renderer.setQuality(measured); await renderer.compile(); }
  }

  private readonly resize = (): void => { this.renderer.resize(); this.frameForThumbs(); };
  private frameForThumbs(): void { const portrait = innerHeight > innerWidth; this.renderer.rig.lift = this.input.device !== 'touch' ? 0 : portrait ? 0.7 : innerHeight < 560 ? 0.95 : 0; }
  private readonly lost = (e: Event): void => { e.preventDefault(); this.dead = true; this.showcase++; this.wanted++; cancelAnimationFrame(this.raf); this.audio?.suspend(); this.ui.showError('The graphics driver restarted', 'Reload the page to get back on the road. Your best times are saved.'); };
  private readonly blur = (): void => { if (!this.online && this.ui.screen === 'race' && !this.session?.playerFinished) this.ui.action('pause'); };
  private readonly visibility = (): void => {
    if (document.hidden) { this.blur(); this.audio?.suspend(); } else { this.last = performance.now(); this.audio?.resume(); }
  };

  // Flow ---------------------------------------------------------------------

  private keepRecordLap(): void { const kept = this.session?.abandon(this.save); if (kept && kept !== this.save) { this.keep(kept); this.ui.setSave(kept); } }
  /** One car alone on the grid, for the menus. */
  private resetMenuCars(car: CarId): void {
    this.keepRecordLap(); this.ghosts.stop(); this.renderer.setGhost(null);
    this.sim.setAutopilot(false); this.sim.setup({ ...this.save.config, ...this.renderer.conditions, mode: 'trial', car, laps: 3, rivals: 0, playerColour: this.save.colours[car], countdown: 4 });
    this.renderer.setCars(this.sim.state.cars); this.racing = false; this.session = null;
  }
  private async change(swap: () => void | Promise<void>): Promise<void> {
    const mine = this.showcase; this.changing = true;
    // Whoever started a newer change also ends it.
    try { await this.renderer.blink(FADE_MS); if (mine === this.showcase) await swap(); } finally { if (mine === this.showcase) { this.renderer.unblink(); this.changing = false; } }
  }

  /** Fetches whatever this race still needs behind a loading screen, then sets it up. */
  private async startRace(config: RaceConfig): Promise<void> {
    if (this.loading || this.dead) return;
    this.wanted++;
    const mine = ++this.showcase, { track, sim } = this.courses.get(config.map), current = (): boolean => mine === this.showcase;
    this.keepRecordLap(); this.session = null; this.changing = true;
    try {
      // The course on screen is only rearranged in the dark.
      if (track === this.track) { await this.renderer.blink(FADE_MS); if (!current()) return; }
      sim.setSteeringAssist(this.save.settings.steeringAssist); sim.setAutopilot(false); sim.setup({ ...config, dragonFire: this.save.settings.dragonFire, gears: this.save.settings.dragGears }); this.input.setStrip(config.mode === 'drag', this.save.settings.dragGears === 'manual');
      const ghost = this.ghosts.prepare(sim.state.config, sim);
      const cars = [...new Set(sim.state.cars.map((c) => c.car))], away = !this.renderer.shows(track, lookOf(config)) || !this.renderer.has(cars);
      if (away) { if (!await this.travel(config, sim, cars) || !current()) return; } else this.renderer.setCars(sim.state.cars);
      this.ui.setTrack(track); this.audio?.setRace({ car: sim.state.player.car, map: config.map, rivals: sim.state.cars.slice(1).map((c) => c.car), ...lookOf(config) });
      const note = await ghost; if (!current()) return; if (note) this.ui.notify(note); this.renderer.setGhost(this.ghosts.car);
      await this.renderer.compile(); if (!current()) return;
      this.session = new RaceSession(sim, VICTORY_SECONDS); this.introTime = 0; this.racing = true; sim.start(); this.ghosts.start();
      if (away) { this.ui.show('race'); if (!document.hasFocus()) this.blur(); }
    } finally { if (current()) { this.changing = false; this.renderer.unblink(); } }
  }

  // Live rooms ---------------------------------------------------------------

  private onRoom(room: RoomView): void {
    this.ui.rooms.update(); const { me } = this.live, on = this.online; if (!me) return;
    if (on?.race === room.race) {
      on.update(room);
      if (this.outcome) this.showOnline(this.outcome); else if (on.over && this.racing && on === this.online && !this.sim.state.player.finished) this.finishOnline();
      return;
    }
    if (me.slot < 0 || me.out || me.finish) return;
    if (room.phase === 'loading') void this.startOnline(room);
    else if (room.phase === 'racing') this.live.send({ t: 'quit' }); // the page was reloaded in the middle of a race
  }
  private onLink(state: LinkState, why: RoomTrouble | null): void {
    this.ui.rooms.update();
    if (state === 'again' && this.online) this.ui.notify('Connection lost. Getting back in.');
    if (state === 'none' && why && this.ui.screen !== 'friends') { this.online?.stop(); this.online = null; this.outcome = null; void this.toMenu(); this.ui.roomLost(why); }
  }
  private leaveOnline(): void { const on = this.online; if (!on) return; this.online = null; this.outcome = null; if (!on.over && !this.sim.state.player.finished) this.live.send({ t: 'quit' }); on.stop(); }

  /** Loads a race of the room, reports back, and waits for the common start. */
  private async startOnline(room: RoomView): Promise<void> {
    if (this.dead) return;
    this.wanted++; const { track, sim } = this.courses.get(room.settings.map), on = new OnlineRace(this.live, room, sim), mine = ++this.showcase, current = (): boolean => mine === this.showcase && this.online === on, { config } = on;
    this.keepRecordLap(); this.ghosts.stop(); this.session = null; this.outcome = null; this.racing = false; this.online = on; this.changing = true;
    this.ui.freshRace(); this.ui.showLoading(config.map, config.mode, lookOf(config)); let go = false;
    try {
      if (track === this.track) { await this.renderer.blink(FADE_MS); if (!current()) return; }
      sim.setSteeringAssist(this.save.settings.steeringAssist); sim.setAutopilot(false); sim.setup(config, on.field); this.input.setStrip(false, false); if (this.live.room) on.update(this.live.room);
      const cars = [...new Set(sim.state.cars.map((c) => c.car))];
      if (!this.renderer.shows(track, lookOf(config)) || !this.renderer.has(cars)) { if (!await this.travel(config, sim, cars)) { if (current()) this.leaveOnline(); return; } if (!current()) return; } else this.renderer.setCars(sim.state.cars);
      this.ui.setTrack(track); this.audio?.setRace({ car: config.car, map: config.map, rivals: on.field.others.map((o) => o.car), ...lookOf(config) }); this.renderer.setGhost(null);
      await this.renderer.compile(); if (!current()) return;
      this.ui.setLoading(1, 'Waiting for the other drivers'); go = await on.loaded(); if (!current()) return;
      if (!go) { this.leaveOnline(); this.ui.toRoom(); this.ui.notify('That race started without you. You are in the next one.'); return; }
      this.session = new RaceSession(sim, VICTORY_SECONDS, false); this.introTime = 0; this.racing = true; this.paused = false; sim.start(); this.ui.show('race');
    } finally {
      if (mine === this.showcase) { this.changing = false; this.renderer.unblink(); if (!go) void this.toMenu(); }
    }
  }
  /** The room ended the race while this player was still driving. */
  private finishOnline(): void {
    const rows = this.sim.results(); this.session = null; this.racing = false;
    this.showOnline({ save: this.save, rows, place: rows.find((r) => r.isPlayer)?.place ?? rows.length, newBestLap: false, newBestTime: false, newBestScore: false });
  }
  /** Shown again whenever another driver comes home. */
  private showOnline(o: Outcome): void {
    const rows = this.sim.results(), place = rows.find((r) => r.isPlayer)?.place ?? o.place; this.outcome = { ...o, rows, place };
    this.ui.showResults(rows, { ...this.outcome, online: { open: !this.online?.over && rows.some((r) => r.estimated && !r.retired) } }, this.sim.state);
  }

  /** Swaps the place and cars on screen. False when a file could not be fetched; the old place stays. */
  private async travel(config: RaceConfig, sim: Simulation, cars: readonly CarId[]): Promise<boolean> {
    const { ui, renderer } = this, look = lookOf(config), fresh = !renderer.shows(sim.track, look); this.loading = true; this.racing = false;
    ui.showLoading(config.map, config.mode, look); ui.setLoading(0, 'Packing the trailer');
    try {
      await renderer.load(sim.track, sim.racingLine().d, cars, (f, label) => ui.setLoading(f * 0.9, label), look);
      this.sim = sim; renderer.setCars(sim.state.cars);
      if (fresh) await renderer.warmUp(() => this.frameInput({ kind: 'menu' }, 1 / 60), (f) => ui.setLoading(0.9 + f * 0.1, 'Warming the tyres')); else await renderer.compile();
      this.governor.reset(); renderer.setResolutionScale(1); await this.measure();
      return true;
    } catch (e) {
      console.warn('Could not load the race', e); if (this.dead) return false;
      if (!renderer.ready) { ui.showError('The place could not be loaded', 'Check your connection and reload the page.'); return false; }
      this.resetMenuCars(renderer.has([this.save.config.car]) ? this.save.config.car : this.shown); ui.hideLoading(); ui.notify('Could not load that race. Check your connection and try again.');
      return false;
    } finally { this.loading = false; this.last = performance.now(); }
  }
  private get shown(): CarId { return this.renderer.cars[0] ?? 'sports'; }

  private async toMenu(): Promise<void> { if (this.dead) return; this.wanted++; this.showcase++; return this.change(() => { const car = this.live.me?.car ?? this.save.config.car; this.resetMenuCars(this.renderer.has([car]) ? car : this.shown); }); }

  /** The garage browses cars: fetch the model, then swap it in unless the player has moved on. False when it could not be fetched. */
  private async showCar(id: CarId): Promise<boolean> {
    if (this.racing || this.loading || this.dead) return true;
    const want = ++this.wanted;
    try { await this.renderer.fetchCar(id); } catch (e) { console.warn('Car did not load', e); return want !== this.wanted; }
    if (want !== this.wanted || this.racing || this.loading) return true;
    // Also when this car is on screen already: a change to another one may be under way.
    if (this.sim.state.player.car === id && !this.changing) return true;
    this.showcase++; await this.change(async () => { this.resetMenuCars(id); await this.renderer.compile(); });
    return true;
  }

  private onScreen(screen: ScreenName): void {
    this.input?.setRacing(RACING.has(screen)); this.paused = !this.online && (screen === 'pause' || (this.paused && (screen === 'settings' || screen === 'controls')));
    this.audio?.setScene(screen === 'race' ? 'race' : this.paused || (this.online && screen !== 'results' && screen !== 'loading') ? 'paused' : screen === 'results' ? 'results' : 'menu');
  }

  private action(a: InputAction): void {
    if (a === 'mute') { this.changeSettings({ muted: !this.save.settings.muted }); return; }
    if (this.ui.screen === 'race') {
      if (a === 'reset') { this.sim.requestReset(); return; }
      if (a === 'camera') { const i = CAMERAS.indexOf(this.save.settings.camera); this.changeSettings({ camera: CAMERAS[(i + 1) % CAMERAS.length]! }); this.renderer.rig.cut(); return; }
    }
    if (this.ui.screen === 'race' && this.session?.playerFinished) return; // the results are seconds away
    this.ui.action(a);
  }

  private setColour(car: CarId, i: number): void {
    this.keep({ ...this.save, colours: { ...this.save.colours, [car]: i } });
    if (this.sim.state.player.car === car) { this.sim.state.player.colour = i; this.renderer.setPlayerColour(i); }
  }
  private changeSettings(patch: Partial<Settings>): void { const s = { ...this.save.settings, ...patch }; this.ui.setSettings(s); this.applySettings(s); }
  private applySettings(s: Settings): void {
    const old = this.save.settings; this.save = { ...this.save, settings: s }; storeSave(this.save);
    this.audio?.applySettings(s); this.renderer.motionBlur = s.motionBlur; this.renderer.rig.shakeEnabled = s.cameraShake; this.sim.setSteeringAssist(s.steeringAssist);
    if (s.touchSteer !== old.touchSteer) this.input.setTouchSteer(s.touchSteer);
    if (s.quality !== old.quality) { this.governor.reset(); this.renderer.setResolutionScale(1); this.governor.expectedMs = 0; this.renderer.setQuality(s.quality === 'auto' ? this.autoTier : s.quality); }
  }

  // Frame --------------------------------------------------------------------

  private view(dt = 0): View {
    if (this.racing) {
      const done = this.session?.playerFinished, intro = this.sim.state.phase === 'countdown' && this.introTime < INTRO_SECONDS, mode = this.save.settings.camera, look = this.input.look(dt, done || intro ? null : mode);
      if (done) return { kind: 'victory' };
      if (intro) return { kind: 'intro', f: this.introTime / INTRO_SECONDS };
      return { kind: 'race', mode, lookBack: false, look };
    }
    return this.ui.screen === 'garage' || this.ui.screen === 'play' || this.ui.screen === 'room' ? { kind: 'garage' } : { kind: 'menu' };
  }
  private frameInput(view: View, dt: number, alpha = 1): FrameInput {
    return { cars: this.sim.state.cars, previous: (id) => this.sim.previousPose(id), alpha, view, dt, ghost: this.ghosts.view(this.sim.state, alpha, dt), moving: this.racing && !this.paused, drag: this.sim.state.drag ?? null, race: this.sim.state };
  }

  private readonly frame = (now: number): void => {
    this.raf = requestAnimationFrame(this.frame);
    const ms = Math.max(0, now - this.last); this.last = now;
    this.tick(Math.min(MAX_FRAME, ms / 1000), ms);
  };

  /** One frame. Public so tests can drive the game without a display. */
  tick(dt: number, ms = dt * 1000): void {
    if (this.loading) { this.hear(dt); return; }
    const { sim, ui, renderer } = this, state = sim.state, live = this.racing && !this.paused && !this.changing; let alpha = 1;
    if (live) {
      this.introTime += dt;
      const raw = this.input.sample(dt), input = this.introTime < 0.2 || ui.screen !== 'race' ? NEUTRAL_INPUT : raw;
      if (this.online) { let left = this.online.pace(dt); do { alpha = sim.advance(Math.min(left, 0.1), input); left -= 0.1; } while (left > 0); } else alpha = sim.advance(dt, input);
      const events = sim.drainEvents();
      if (events.length) {
        ui.handleEvents(events, state); renderer.handleEvents(events, state.cars); this.session?.observe(events); this.ghosts.observe(events);
        if (ui.screen === 'race') this.audio?.handleEvents(events, state.cars, state.player.id);
        if (ui.screen === 'race') this.rumble(events);
      }
      this.online?.report(dt); this.settle();
    }
    if (ms > 0 && ms < 1000) { this.frameMs += (ms - this.frameMs) * 0.06; this.fps = 1000 / this.frameMs; }
    this.govern(ms); // before drawing: a new size empties the canvas
    renderer.render(this.frameInput(this.view(this.paused ? 0 : dt), this.paused ? 0 : dt, alpha));
    ui.updateHud(state, live ? dt : 0, { fps: this.fps, best: this.save.best[bestKey(state.config.mode, state.config.map, state.config.car, state.config.weather)] ?? null, ghost: this.ghosts.status(state) });
    this.hear(dt);
  }

  private rumble(events: readonly SimEvent[]): void {
    const me = this.sim.state.player.id;
    for (const e of events) {
      if (!('car' in e) || e.car !== me) continue;
      if (e.type === 'impact' && !e.scrape) this.input.rumble(Math.min(1, 0.2 + impactLevel(e.force)), 160);
      else if (e.type === 'smash') this.input.rumble(0.8, 220);
      else if (e.type === 'burn') this.input.rumble(0.7, 420);
      else if (e.type === 'land' && landingLevel(e.force) > 0.4) this.input.rumble(landingLevel(e.force) * 0.6, 120);
    }
  }

  private settle(): void {
    const done = this.session?.settle(this.save); if (!done) return;
    this.keep(done.save); this.ui.setSave(this.save); if (this.online) { this.showOnline(done); return; }
    this.ui.showResults(done.rows, done, this.sim.state);
  }

  private hear(dt: number): void {
    const a = this.audio, p = this.sim.state.player; if (!a) return;
    const m = this.renderer.camera.matrixWorld.elements;
    a.update(dt, this.racing ? this.sim.state.cars : [], p, { x: m[12]!, y: m[13]!, z: m[14]!, rightX: m[0]!, rightZ: m[2]!, vx: p.vx, vy: p.vy, vz: p.vz }, surroundings(this.track, p.s, this.renderer.terrain.tunnel));
    a.hearDragon(this.renderer.dragon, dt);
  }

  private govern(ms: number): void {
    if (this.save.settings.quality !== 'auto' || document.hidden || this.changing || this.loading) return;
    const advice = this.governor.sample(ms, this.renderer.qualityTier, !this.racing || this.paused); if (!advice) return;
    const { scale, tier } = advice; if (!tier) { this.renderer.setResolutionScale(scale); return; }
    this.showcase++; void this.change(async () => { this.autoTier = tier; this.renderer.setQuality(tier); this.renderer.setResolutionScale(scale); await this.renderer.compile(); });
  }

  get debug(): Record<string, unknown> { return { fps: this.fps, tier: this.renderer.qualityTier, scale: this.renderer.resolutionScale, ready: this.ready, screen: this.ui.screen, phase: this.sim.state.phase, audio: this.audio?.debug ?? null }; }
}
