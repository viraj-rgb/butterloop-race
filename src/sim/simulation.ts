import { clamp, mulberry32 } from '../core/math.ts';
import type { Track } from '../core/track.ts';
import { CARS, type CarId, COLOURS_PER_CAR, isTruck } from '../core/cars.ts';
import { fitConditions, gripFactor } from '../core/conditions.ts';
import { fitMode, MODES, type ModeId } from '../core/modes.ts';
import { DIFFICULTIES } from '../core/save.ts';
import { NEUTRAL_INPUT, type CarState, type ControlInput, type RaceConfig, type RaceState, type ResultRow, type SimEvent } from '../core/types.ts';
import { DragMatch } from './drag-match.ts';
import type { FireCue } from './dragon-fire.ts';
import { FireBook } from './dragon-fire-rules.ts';
import { DriverAI, type AIWorld } from './driver-ai.ts';
import { AUTOPILOT_SKILL, DRIVER_NAMES, driverSkill } from './drivers.ts';
import { EventQueue } from './events.ts';
import { stepPhysics, type PhysicsContext } from './physics-step.ts';
import { buildResults, findResetSpot, gridSlot, rowSlot, updatePlaces } from './race.ts';
import { crossings, followS, initBook, updateStuck, updateWrongWay, type LapRules } from './race-book.ts';
import { type OnlineField, RemoteCar, sendAway, shotOf } from './remote-cars.ts';
import type { CarShot } from '../net/car-wire.ts';
import type { Finish } from '../net/room-wire.ts';
import { computeLine, lineBounds, speedProfile, type LineBounds } from './racing-line.ts';
import { leadCar, rivalCars } from './rivals.ts';
import { bankChain, CHAIN_BREAK_FORCE, CrushBook, driftPose, jumpBoost, loseChain, newDriftBook, stepDrift } from './rules.ts';
import { balancedTo, evenedTo, SPECS, type VehicleSpec } from './specs.ts';
import { newCarState, newSimCar, placeCar, type Pose, type SimCar } from './sim-car.ts';
import { hasAir, updateAir } from './air.ts';
import { updateBoost } from './boost.ts';

/** Fixed simulation step, seconds. */
export const FIXED_DT = 1 / 120;
/** Longest stretch of simulation one advance() call will catch up. */
const MAX_CATCH_UP = 0.1;
const RESET_COOLDOWN = 1.5;
/** No resets in the first seconds: the rolling restart would beat a standing start. */
const RESET_FROM = 3;
const RESET_SPEED = 12;

export const DEFAULT_CONFIG: RaceConfig = { mode: 'race', map: 'dragon', car: 'sports', laps: 3, rivals: 7, difficulty: 'medium', playerColour: 0, countdown: 3.6 };

interface TrackData { line: Float32Array; bounds: LineBounds; ideal: Float32Array }
/** Lines are worked out once per course and car, ideal speeds also per grip. */
const trackCache = new WeakMap<Track, Map<CarId, TrackData & { grip: number }>>();

function trackData(track: Track, car: CarId): TrackData {
  let byCar = trackCache.get(track);
  if (!byCar) trackCache.set(track, byCar = new Map());
  let data = byCar.get(car);
  if (!data || data.grip !== track.grip) {
    const V = SPECS[car], bounds = data?.bounds ?? lineBounds(track, V.halfWidth), line = data?.line ?? computeLine(track, bounds);
    data = { line, bounds, grip: track.grip, ideal: speedProfile(track, line, V, { grip: 1, braking: 1, topSpeed: V.capability.topSpeed }) };
    byCar.set(car, data);
  }
  return data;
}

/** Points a computer driver earns for the same slide, by difficulty. */
const DRIFT_WORTH = { easy: 0.2, medium: 0.34, hard: 0.55, extreme: 0.8 } as const;
/** How far past its usual top speed a driver who counts on the boost plans to go. */
const BOOSTED_TOP = 1.06;
function sanitiseConfig(c: RaceConfig): RaceConfig {
  const n = (v: number, lo: number, hi: number, dflt: number): number => (Number.isFinite(v) ? clamp(Math.round(v), lo, hi) : dflt);
  const mode: ModeId = c.mode in MODES ? c.mode : 'race';
  return {
    mode, ...fitMode(mode, c.map, c.car),
    laps: n(c.laps, 1, 99, 3),
    rivals: n(c.rivals, 0, 7, 7),
    difficulty: DIFFICULTIES.includes(c.difficulty) ? c.difficulty : 'medium',
    playerColour: n(c.playerColour, 0, COLOURS_PER_CAR - 1, 0),
    countdown: Number.isFinite(c.countdown) ? clamp(c.countdown, 0, 30) : 3.6,
    dragonFire: c.dragonFire !== false,
    gears: c.gears === 'auto' ? 'auto' : 'manual',
  };
}

/**
 * The race simulation. Deterministic for a seed and an input sequence.
 *
 * Yaw in CarState and previousPose() is continuous (never wrapped), so the
 * renderer can interpolate yaw between the two poses with a plain lerp.
 */
export class Simulation {
  readonly track: Track;
  readonly state: RaceState;
  /** Called after every step, for whoever has to see each one (the ghost recorder). */
  onStep: (() => void) | null = null;
  private readonly seed: number;
  private rnd: () => number;
  private cars: SimCar[] = [];
  private ais: (DriverAI | null)[] = [];
  private playerAI!: DriverAI;
  private readonly events = new EventQueue(256);
  private data: TrackData;
  private world: AIWorld;
  private readonly order: SimCar[] = [];
  private readonly inputs: ControlInput[] = [];
  private readonly rules: LapRules;
  private readonly crush: CrushBook;
  private readonly fire = new FireBook();
  /** Online races: make no plan here, only report the cue in `ownFireCue` and wait for setFireCue. */
  waitForFireCue = false;
  ownFireCue: FireCue | null = null;
  /** Other people's cars by car id, empty offline. */
  private remotes: (RemoteCar | null)[] = [];
  private online = false; private over = false;
  /** The strip runs its own match on top of the same cars. */
  private match: DragMatch | null = null;
  private shift: -1 | 0 | 1 = 0;
  private drifting = false;
  private byScore = false;
  /** Cars disturb the air for each other. */
  private windy = false;
  private readonly push = (e: SimEvent): void => {
    if (e.type === 'impact' && !e.scrape && e.force > CHAIN_BREAK_FORCE) { this.breakChain(e.car); if (e.other !== null) this.breakChain(e.other); }
    if (e.type === 'jump') { const car = this.cars[e.car]!.state; car.boost = Math.min(1, car.boost + jumpBoost(e.seconds)); }
    this.events.push(e);
  };
  private readonly physics: PhysicsContext;
  private acc = 0;
  private assist = false;
  private autopilot = false;
  private resetRequested = false;
  private lastReset = -99;
  private finishedCount = 0;
  private readonly finishing: CarState[] = [];
  /** Mixed into the seed, so running the same race again brings a new grid. The rivals' car models stay, they are already downloaded. */
  private raceNumber = -1;

  constructor(track: Track, seed = 1) {
    this.track = track;
    this.seed = seed >>> 0;
    this.rnd = mulberry32(this.seed);
    this.data = trackData(track, 'sports');
    this.crush = new CrushBook(track);
    this.world = { track, line: this.data.line, bounds: this.data.bounds, cars: this.cars, playerRaw: null, fire: this.fire };
    this.physics = {
      track, dt: FIXED_DT, online: false, assist: false, held: true, rnd: this.rnd, clock: 0,
      push: this.push, resetCar: (c) => this.resetCar(c),
    };
    this.rules = {
      length: track.length, checkpoints: track.checkpoints, laps: 3,
      push: this.push,
      finish: (car, t) => this.finishCar(car, t),
    };
    this.state = { phase: 'idle', clock: 0, countdown: 0, config: DEFAULT_CONFIG, cars: [], player: newCarState(0, 'You', true, 0), fire: null };
    this.setup(DEFAULT_CONFIG);
  }

  /** `field` makes it an online race: the other cars are driven by the reports of their owners. */
  setup(config: RaceConfig, field: OnlineField | null = null): void {
    const { id, grip, surface } = this.track.def, cfg = { ...sanitiseConfig(field ? { ...config, rivals: field.others.length } : config), map: id, ...fitConditions(id, config.time, config.weather) };
    this.track.grip = grip * gripFactor(id, surface, cfg.weather);
    this.data = trackData(this.track, cfg.car);
    this.world = { ...this.world, line: this.data.line, bounds: this.data.bounds };
    this.byScore = MODES[cfg.mode].rank === 'score'; this.drifting = this.byScore;
    this.windy = hasAir(cfg.mode, cfg.rivals + 1);
    this.track.parkedCars = isTruck(cfg.car); this.crush.reset();
    const seed = field ? field.seed : this.seed + ++this.raceNumber * 104729;
    this.online = field !== null; this.physics.online = this.online; this.over = false; this.waitForFireCue = this.online; this.remotes = field ? [null, ...field.others.map((o) => new RemoteCar(o))] : [];
    this.rnd = mulberry32(seed);
    this.cars.length = 0; this.ais = []; this.inputs.length = 0;
    this.finishedCount = 0; this.finishing.length = 0; this.acc = 0; this.resetRequested = false; this.lastReset = -99;
    this.events.drain();
    this.rules.laps = cfg.laps;
    const total = cfg.rivals + 1;
    const slots = this.shuffledSlots(total - 1);
    const lead = SPECS[leadCar(cfg.mode, [cfg.car, ...(field?.others ?? []).map((o) => o.car)])];
    const evenly = (id: CarId): VehicleSpec => evenedTo(SPECS[id], lead);
    const spec = field ? evenly(cfg.car) : SPECS[cfg.car], player = newSimCar(newCarState(0, 'You', true, cfg.playerColour, cfg.car), spec), top = CARS[cfg.car].topSpeed;
    const models = rivalCars(cfg.mode, cfg.car, cfg.rivals, mulberry32(this.seed));
    this.cars.push(player); this.ais.push(null);
    for (const o of field?.others ?? []) { this.ais.push(null); this.cars.push(newSimCar(newCarState(this.cars.length, o.name, false, o.colour, o.car), evenly(o.car))); }
    for (let i = 0; i < cfg.rivals && !field; i++) {
      const c = newSimCar(newCarState(i + 1, DRIVER_NAMES[i]!, false, (cfg.playerColour + i + 1) % COLOURS_PER_CAR, models[i]!), cfg.mode === 'drag' ? spec : balancedTo(SPECS[models[i]!], spec));
      const skill = driverSkill(i, cfg.difficulty, this.rnd);
      const profile = speedProfile(this.track, this.data.line, spec, { grip: skill.grip, braking: skill.braking, topSpeed: skill.boostFill > 0 ? top * BOOSTED_TOP : top, boost: skill.boostFill > 0 });
      this.cars.push(c);
      this.ais.push(new DriverAI(skill, profile, mulberry32(seed * 31 + i * 7919 + 1)));
    }
    this.playerAI = new DriverAI(AUTOPILOT_SKILL, speedProfile(this.track, this.data.line, spec, { grip: AUTOPILOT_SKILL.grip, braking: AUTOPILOT_SKILL.braking, topSpeed: top }), mulberry32(seed + 99));
    const { halfWidth, halfLength } = field ? this.largest() : spec;
    this.cars.forEach((c, i) => {
      const slot = field ? (i === 0 ? field.slot : field.others[i - 1]!.slot) : i === 0 ? total - 1 : slots[i - 1]!;
      const { show } = this.track.def, g = show && cfg.mode === 'trial' ? { s: this.track.length + show.s, d: show.d } : field ? rowSlot(this.track, slot, total, halfWidth, halfLength) : gridSlot(this.track, slot, halfWidth, halfLength);
      placeCar(c, this.track, g.s, g.d, 0);
      c.phys.pt.gear = 0;
      initBook(c.race, g.s, this.track.length);
      c.state.progress = c.race.raw;
      this.inputs.push({ ...NEUTRAL_INPUT });
    });
    const st = this.state;
    st.phase = 'idle'; st.clock = 0; st.countdown = cfg.countdown; st.config = cfg;
    st.cars = this.cars.map((c) => c.state);
    st.player = player.state; st.fire = null; this.ownFireCue = null;
    this.fire.reset(this.track, cfg, seed, this.idealLap(), total);
    updatePlaces(this.cars, this.order, () => {}, this.byScore);
    this.match = cfg.mode === 'drag' ? new DragMatch(this.cars, this.inputs, { track: this.track, state: st, physics: this.physics, dt: FIXED_DT, push: this.push, finished: () => { st.phase = 'finished'; } }, seed) : null;
    this.match?.setAutopilot(this.autopilot);
    st.drag = this.match?.state ?? null; this.shift = 0;
    this.events.drain();
  }

  /** Size of the widest and of the longest car here: every device comes to the same one. */
  private largest(): { halfWidth: number; halfLength: number } {
    return { halfWidth: Math.max(...this.cars.map((c) => c.phys.v.halfWidth)), halfLength: Math.max(...this.cars.map((c) => c.phys.v.halfLength)) };
  }
  private shuffledSlots(n: number): number[] {
    const slots = Array.from({ length: n }, (_, i) => i);
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(this.rnd() * (i + 1));
      [slots[i], slots[j]] = [slots[j]!, slots[i]!];
    }
    return slots;
  }

  start(): void {
    if (this.state.phase !== 'idle') return;
    this.state.phase = 'countdown';
    this.state.countdown = this.state.config.countdown;
    if (this.state.countdown <= 0 && !this.match) this.goGreen();
  }

  setSteeringAssist(on: boolean): void { this.assist = !!on; }
  setAutopilot(on: boolean): void {
    if (this.autopilot !== !!on) this.playerAI.reset();
    this.autopilot = !!on; this.match?.setAutopilot(this.autopilot);
  }
  requestReset(): void { this.resetRequested = true; }

  advance(dt: number, input: ControlInput): number {
    this.acc += Number.isFinite(dt) && dt > 0 ? dt : 0;
    const max = Math.round(MAX_CATCH_UP / FIXED_DT);
    let steps = 0;
    // A gear is asked for once a frame and answered by the first step of the next one that runs.
    if (input.shift) this.shift = input.shift;
    while (this.acc >= FIXED_DT - 1e-9 && steps < max) {
      this.step(input);
      this.acc -= FIXED_DT;
      steps++;
    }
    if (steps === max && this.acc >= FIXED_DT) this.acc %= FIXED_DT;
    this.acc = Math.max(0, this.acc);
    return clamp(this.acc / FIXED_DT, 0, 1);
  }

  previousPose(id: number): Readonly<Pose> {
    const c = this.cars[id];
    if (!c) throw new RangeError(`No car with id ${id}`);
    return c.prev;
  }

  drainEvents(): SimEvent[] { return this.events.drain(); }

  /** Hands this race the dragon's cue: the same cue gives the same fire on every device. */
  setFireCue(cue: FireCue): void { this.fire.begin(cue); this.state.fire = this.fire.plan; }
  /** Seconds a perfect lap takes the player's car. */
  private idealLap(): number { let t = 0; for (const v of this.data.ideal) t += this.track.step / Math.max(1, v); return t; }

  results(): ResultRow[] {
    if (this.match) return this.match.results();
    return buildResults(this.cars, this.state.config.laps, this.track.length, this.state.clock, this.byScore, this.over);
  }

  // Online -------------------------------------------------------------------

  /** Seconds on the race clock, negative before the green light. */
  get raceTime(): number { const st = this.state; return st.phase === 'racing' || st.phase === 'finished' ? st.clock : -st.countdown; }
  /** Lets the clock run on without driving, after the page was asleep. The car stays where it is. */
  skip(seconds: number): void {
    const st = this.state; if (!(seconds > 0) || st.phase === 'idle') return;
    if (st.phase !== 'countdown') { st.clock += seconds; return; }
    if (seconds < st.countdown) { st.countdown -= seconds; return; }
    const rest = seconds - st.countdown; this.goGreen(); st.clock = rest;
  }
  private remoteIndex(player: number): number { return this.remotes.findIndex((r) => r?.driver.id === player); }
  /** What the others need to know about this device's car. */
  ownShot(): CarShot { return shotOf(this.cars[0]!, this.inputs[0]!, this.state.clock); }
  takeShot(shot: CarShot): void { const i = this.remoteIndex(shot.from); if (i > 0 && !this.cars[i]!.away) this.remotes[i]!.take(shot); }
  /** Another player crossed the line. */
  finishRemote(player: number, f: Finish): void {
    const i = this.remoteIndex(player), c = this.cars[i]; if (i < 1 || !c || c.state.finished) return;
    const car = c.state; car.finished = true; car.finishTime = f.time; car.score = f.score; car.lapTimes = f.best === null ? [] : [f.best]; car.progress = this.state.config.laps * this.track.length;
    this.rankFinishers(); this.events.push({ type: 'finish', car: car.id, place: c.race.finishOrder + 1, time: f.time });
  }
  removeRemote(player: number): void { const c = this.cars[this.remoteIndex(player)]; if (c && !c.away) sendAway(c); }
  isAway(id: number): boolean { return this.cars[id]?.away ?? true; }
  /** The room has called the race: whoever is still out does not finish. */
  endOnline(): void { this.over = true; }

  racingLine(): { d: Float32Array; speed: Float32Array } {
    return { d: this.data.line, speed: this.data.ideal };
  }

  step(input: ControlInput): void {
    const st = this.state;
    if (this.match) { this.dragStep(input); return; }
    const t0 = st.clock;
    this.advanceClock();
    const racing = st.phase === 'racing' || st.phase === 'finished';
    if (racing && this.resetRequested && st.clock > RESET_FROM && st.clock - this.lastReset > RESET_COOLDOWN && !st.player.finished) {
      this.lastReset = st.clock;
      this.resetCar(this.cars[0]!);
    }
    this.resetRequested = false;
    this.fire.look(st.clock);
    this.gatherInputs(input, racing);
    const ctx = this.physics;
    ctx.assist = this.assist; ctx.held = !racing; ctx.rnd = this.rnd; ctx.clock = st.clock;
    if (this.drifting) for (let i = 1; i < this.cars.length; i++) { const c = this.cars[i]!, ai = this.ais[i]; if (ai) c.pose = driftPose(c.state, this.track, c.pose, ai.skill.aggression, FIXED_DT); }
    if (this.online && racing) for (let i = 1; i < this.cars.length; i++) if (!this.cars[i]!.away) this.remotes[i]!.guide(this.cars[i]!, this.track, st.clock, FIXED_DT);
    stepPhysics(this.cars, this.inputs, ctx);
    if (racing && this.windy) updateAir(this.cars, this.track.length, FIXED_DT);
    for (let i = 0; i < this.cars.length; i++) updateBoost(this.cars[i]!, this.inputs[i]!, racing, FIXED_DT, this.push, this.ais[i]?.skill.boostFill);
    if (racing) { this.fireRules(); this.raceRules(t0); }
    this.onStep?.();
  }

  private dragStep(input: ControlInput): void {
    const st = this.state, ctx = this.physics, shift = this.shift; this.shift = 0;
    if (st.phase === 'racing' || st.phase === 'finished') st.clock += FIXED_DT;
    ctx.assist = this.assist; ctx.rnd = this.rnd; ctx.clock = this.dragClock += FIXED_DT; this.resetRequested = false;
    if (st.phase === 'idle') { ctx.held = true; stepPhysics(this.cars, this.inputs, ctx); } else this.match!.step(input, shift);
    this.onStep?.();
  }
  private dragClock = 0;

  private advanceClock(): void {
    const st = this.state;
    if (st.phase === 'countdown') {
      const before = st.countdown;
      st.countdown = Math.max(0, st.countdown - FIXED_DT);
      for (const v of [3, 2, 1] as const) if (before > v && st.countdown <= v) this.events.push({ type: 'countdown', value: v });
      if (st.countdown <= 0) this.goGreen();
    } else if (st.phase === 'racing' || st.phase === 'finished') st.clock += FIXED_DT;
  }

  private goGreen(): void {
    this.state.phase = 'racing';
    this.state.clock = 0;
    this.state.countdown = 0;
    this.events.push({ type: 'go' });
  }

  private gatherInputs(input: ControlInput, racing: boolean): void {
    const st = this.state;
    const human = !this.autopilot && !st.player.finished;
    this.world.playerRaw = human ? this.cars[0]!.race.raw : null;
    for (let i = 0; i < this.cars.length; i++) {
      const c = this.cars[i]!, out = this.inputs[i]!;
      if (i === 0 && human) { copyInput(input, out); continue; }
      const remote = this.remotes[i]; if (remote) { remote.drive(st.clock, racing, out); continue; }
      const ai = i === 0 ? this.playerAI : this.ais[i]!;
      ai.cruise = c.state.finished;
      if (!racing) {
        out.steer = 0; out.throttle = 0; out.brake = 0; out.handbrake = false; out.boost = false;
        continue;
      }
      ai.control(c, this.world, FIXED_DT, out);
    }
  }

  private breakChain(id: number): void {
    const c = this.cars[id];
    if (this.drifting && c && !c.state.finished) loseChain(c.state, c.drift, this.push);
  }

  private readonly loseChainOf = (id: number): void => this.breakChain(id);
  private fireRules(): void {
    if (this.fire.plan) { this.fire.step(this.cars, this.state.clock, FIXED_DT, this.push, this.loseChainOf); return; }
    const cue = this.ownFireCue ? null : this.fire.watch(this.cars, this.state.config.laps, this.state.clock); if (!cue) return;
    this.ownFireCue = cue; if (!this.waitForFireCue) this.setFireCue(cue);
  }

  private modeRules(): void {
    this.crush.step(this.cars, FIXED_DT, this.push);
    if (!this.drifting) return;
    const worth = DRIFT_WORTH[this.state.config.difficulty];
    for (const c of this.cars) if (!c.state.finished && c.race.started && !this.remotes[c.state.id]) stepDrift(c.state, c.drift, this.track, FIXED_DT, this.push, c.state.isPlayer ? 1 : worth);
  }

  private raceRules(t0: number): void {
    this.modeRules();
    const L = this.track.length;
    for (let i = 0; i < this.cars.length; i++) {
      const c = this.cars[i]!, car = c.state, b = c.race;
      const before = b.raw;
      if (c.away) continue;
      followS(b, car.s, L);
      // Laps and the flag of somebody else's car are its owner's to report.
      if (this.remotes[i]) { if (!car.finished) car.progress = b.raw; continue; }
      crossings(car, b, before, t0, FIXED_DT, this.rules);
      if (!car.finished) car.progress = b.raw;
      car.lapTime = b.started && !car.finished ? this.state.clock - b.lapStartTime : car.lapTime;
      const tx = this.track.sample(this.track.tx, car.s), tz = this.track.sample(this.track.tz, car.s);
      const along = -Math.sin(car.yaw) * tx - Math.cos(car.yaw) * tz;
      updateWrongWay(car, b, along / (Math.hypot(tx, tz) || 1), FIXED_DT);
      const wall = this.facingWall(c);
      if (updateStuck(car, b, this.inputs[i]!.throttle, wall, FIXED_DT)) this.resetCar(c);
    }
    this.placeFinishers();
    updatePlaces(this.cars, this.order, this.push, this.byScore);
  }

  /** Cars that crossed the line within one step are placed by the exact moment, not by their number. */
  private placeFinishers(): void {
    if (!this.finishing.length) return;
    for (const car of this.finishing.sort((a, b) => a.finishTime! - b.finishTime!)) {
      const c = this.cars[car.id]!;
      if (this.online) this.rankFinishers(); else c.race.finishOrder = this.finishedCount++;
      this.events.push({ type: 'finish', car: car.id, place: c.race.finishOrder + 1, time: car.finishTime! });
    }
    this.finishing.length = 0;
  }

  /** Online the news of a finish comes late, so the order goes by the times, not by the arrival. */
  private rankFinishers(): void {
    this.cars.filter((c) => c.state.finished).sort((a, b) => a.state.finishTime - b.state.finishTime).forEach((c, i) => { c.race.finishOrder = i; });
  }

  /** Nose pointing into a nearby barrier. */
  private facingWall(c: SimCar): boolean {
    const car = c.state, track = this.track;
    const right = track.sample(track.wallR, car.s), left = track.sample(track.wallL, car.s);
    const near = car.d > right - 3 ? 1 : car.d < -left + 3 ? -1 : 0;
    if (near === 0) return false;
    const tx = track.sample(track.tx, car.s), tz = track.sample(track.tz, car.s);
    const fx = -Math.sin(car.yaw), fz = -Math.cos(car.yaw);
    const toward = (fx * -tz + fz * tx) * near;
    return toward > 0.5;
  }

  private resetCar(c: SimCar): void {
    const spot = findResetSpot(c, this.cars, this.track, this.data.line);
    this.breakChain(c.state.id); c.drift = newDriftBook();
    placeCar(c, this.track, spot.s, spot.d, RESET_SPEED);
    followS(c.race, spot.s, this.track.length);
    c.race.noProgress = 0; c.race.facingWall = 0; c.race.bestRaw = c.race.raw;
    c.state.wrongWay = false; c.race.wrongTimer = 0;
    (c.state.id === 0 ? this.playerAI : this.ais[c.state.id])?.reset();
    this.events.push({ type: 'reset', car: c.state.id });
  }

  private finishCar(car: CarState, t: number): void {
    const c = this.cars[car.id]!;
    if (this.drifting) bankChain(car, c.drift, this.push);
    car.finished = true;
    car.finishTime = t;
    car.lapTime = car.lapTimes[car.lapTimes.length - 1] ?? 0;
    car.progress = this.state.config.laps * this.track.length;
    this.finishing.push(car);
    if (car.isPlayer) this.state.phase = 'finished';
  }
}

function copyInput(src: ControlInput, out: ControlInput): void {
  const f = (v: number, lo: number, hi: number): number => (Number.isFinite(v) ? clamp(v, lo, hi) : 0);
  out.steer = f(src.steer, -1, 1);
  out.throttle = f(src.throttle, 0, 1);
  out.brake = f(src.brake, 0, 1);
  out.handbrake = !!src.handbrake;
  out.boost = !!src.boost;
}

