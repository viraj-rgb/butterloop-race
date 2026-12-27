import { CARS } from '../core/cars.ts';
import { fitConditions } from '../core/conditions.ts';
import { BURNOUT_BACK, type DragSlip, type DragStage, type DragState, LANE_OFFSET, SIXTY_FEET } from '../core/drag.ts';
import { clamp, clamp01, mod, mulberry32, smoothstep } from '../core/math.ts';
import type { Track } from '../core/track.ts';
import type { ControlInput, RaceState, ResultRow, SimEvent } from '../core/types.ts';
import { DragDriver, type DragHands } from './drag-driver.ts';
import { type Bite, gradeLaunch, gradeShift, LAUNCHES, launchBand, launchBite, type Launch, shiftBand, shiftSeconds } from './drag-gears.ts';
import { ambersAt, bestRun, judgeMatch, judgeRun, type LaneClock, planTree, timeLane, type TreePlan, winsNeeded } from './drag-rules.ts';
import { stepPhysics, type PhysicsContext } from './physics-step.ts';
import { followS, initBook } from './race-book.ts';
import { placeCar, type SimCar } from './sim-car.ts';
import { maxSteerAngle } from './vehicle.ts';

/**
 * A match on the drag strip, from the burnout box to the last time slip. It drives the ordinary car physics:
 * nothing here moves a car except the roll from the box to the beams, which must stop on a centimetre.
 */

/** Burnout: seconds on the throttle to warm cold tyres, the longest it may take, and what is left of the warmth next run. */
const WARM_SECONDS = 1.9, BURNOUT_LIMIT = 5.5, IDLE_LIMIT = 2.2, WARMTH_KEPT = 0.55, COLD_BITE = 0.88;
const ROLL_SPEED = 4.6, ROLL_BRAKE = 3.2;
/** A driver asleep at green is sent off after this long with the throttle down, and is out after the longer one. */
const WAKE = 1.1, ASLEEP = 7;
/** The automatic leaves by itself this long after green when the pedal was never lifted. */
const AUTO_LEAVES = 0.4;
/** Longest run, longest wait for the slower car, and standstill that ends a run, seconds. */
const RUN_LIMIT = 40, WAIT_FOR_OTHER = 9, STOPPED = 3.5;
const SLIP_SECONDS = 5, SLIP_SKIP = 1.3;
/** The boost charge lasts this long. */
export const DRAG_BOOST_SECONDS = 2;
/** Beyond this from the middle of the lane the rubber ends and the tyres bite less. */
const GROOVE = [1.3, 2.7] as const, OFF_GROOVE = 0.07;
/** Cars come to rest before the net at the end of the runway. */
const STOP_AT = 880;

interface Lane {
  readonly car: SimCar; readonly side: -1 | 1; readonly nose: number; readonly driver: DragDriver; readonly bite: Bite; readonly hands: DragHands;
  clock: LaneClock; launch: Launch | null; launchedAt: number; stopped: number; done: boolean; firing: boolean; pedalDown: boolean; lifted: boolean; pull: number;
}

export interface MatchContext {
  readonly track: Track; readonly state: RaceState; readonly physics: PhysicsContext; readonly dt: number;
  push(e: SimEvent): void;
  /** The whole match is over: the race may be settled. */
  finished(): void;
}

export class DragMatch {
  readonly state: DragState;
  private readonly lanes: Lane[]; private readonly c: MatchContext; private readonly inputs: ControlInput[]; private readonly rnd: () => number;
  private tree: TreePlan = { wait: 1, step: 0.5, green: 2.5 }; private lit = 0; private runClock = 0; private readonly seed: number; private autopilot = false; private autoDriver: DragDriver;

  /** @param seed decides the lights and the rival. The same seed gives the same match for the same driving. */
  constructor(cars: readonly SimCar[], inputs: ControlInput[], context: MatchContext, seed: number) {
    const cfg = context.state.config, gears = cfg.gears ?? 'manual';
    this.c = context; this.inputs = inputs; this.seed = seed; this.rnd = mulberry32(seed);
    this.lanes = cars.map((car, i): Lane => {
      const V = car.phys.v;
      car.phys.strip = { held: true, bite: 1, power: 1, spin: 0, burn: 0 };
      return {
        car, side: i % 2 === 0 ? -1 : 1, nose: CARS[car.state.car].shape.frontAxle, driver: new DragDriver(cfg.difficulty, V, cfg.car, mulberry32(seed * 7 + i + 11)), bite: { bite: 1, power: 1, spin: 0 },
        hands: { throttle: 0, launch: false, shift: 0, boost: false }, clock: { left: null }, launch: null, launchedAt: 0, stopped: 0, done: false, firing: false, pedalDown: false, lifted: false, pull: 0,
      };
    });
    this.autoDriver = new DragDriver('autopilot', cars[0]!.phys.v, cfg.car, mulberry32(seed + 5));
    const n = cars.length, off = (): boolean[] => Array.from({ length: n }, () => false), V = cars[0]!.phys.v, first = shiftBand(V, 1);
    this.state = {
      stage: 'burnout', since: 0, run: 1, of: cfg.laps, wins: Array.from({ length: n }, () => 0), pre: off(), staged: off(), ambers: 0, green: false, red: off(), heat: Array.from({ length: n }, () => 0),
      history: [], slips: [], gears, launchBand: launchBand(V, cfg.car), shiftGood: first.good, shiftBest: first.best, launched: false, armed: false, winner: null,
    };
    this.line(1);
  }

  setAutopilot(on: boolean): void { this.autopilot = on; }
  /** Metres the front wheels are past the beams. */
  private front(l: Lane): number { return l.car.race.raw + l.nose; }
  private hand(l: Lane): boolean { return !l.car.state.isPlayer || this.autopilot || this.state.gears === 'manual'; }

  /** Puts both cars at the burnout box for run `n`. */
  private line(n: number): void {
    const st = this.state, { track } = this.c;
    st.run = n; st.ambers = 0; st.green = false; st.launched = false; st.armed = false; this.lit = 0; this.runClock = 0;
    this.tree = planTree(this.rnd); st.slips = [];
    for (const l of this.lanes) {
      const { car } = l, s = mod(-BURNOUT_BACK - l.nose, track.length), id = car.state.id;
      placeCar(car, track, s, l.side * LANE_OFFSET, 0); initBook(car.race, s, track.length); car.state.progress = car.race.raw;
      car.phys.pt.gear = 0; car.phys.pt.hand = { auto: !this.hand(l), request: 0, seconds: shiftSeconds(car.phys.v, 'auto'), onLimiter: 0 };
      Object.assign(car.phys.strip!, { held: true, bite: 1, power: 1, spin: 0, burn: 0 });
      Object.assign(l, { clock: { left: null }, launch: null, launchedAt: 0, stopped: 0, done: false, firing: false, pedalDown: false, lifted: false, pull: (this.rnd() - 0.5) * 2 });
      car.state.boost = 1; car.state.boosting = false; car.state.lapTime = 0;
      st.pre[id] = false; st.staged[id] = false; st.red[id] = false; st.heat[id] = n === 1 ? 0 : st.heat[id]! * WARMTH_KEPT;
      st.slips.push(this.blank(l)); (this.autopilot && car.state.isPlayer ? this.autoDriver : l.driver).plan(this.rollSeconds(car));
    }
    this.enter('burnout');
  }

  private blank(l: Lane): DragSlip {
    const c = l.car.state;
    return { car: c.id, name: c.name, isPlayer: c.isPlayer, model: c.car, colour: c.colour, lane: l.side, reaction: null, red: false, sixty: null, eighth: null, et: null, eighthSpeed: null, trap: null, launch: null, shifts: 0, perfectShifts: 0 };
  }
  /** Seconds a car needs to clear the stage beam from a standstill, for the rival's timing. */
  private rollSeconds(c: SimCar): number { return Math.sqrt(0.6 / (0.62 * c.phys.v.mu * this.c.track.grip * 9.81)); }
  /** Seconds since green, negative while the lights are still coming down. */
  private sinceGreen(): number {
    const st = this.state;
    return st.green ? this.runClock : st.stage === 'tree' ? this.tree.wait + st.since - this.tree.green : st.stage === 'staged' ? st.since - this.tree.green : -99;
  }
  private enter(stage: DragStage): void { this.state.stage = stage; this.state.since = 0; }

  step(input: ControlInput, shift: -1 | 0 | 1): void {
    const { c, state: st } = this, dt = c.dt, before = st.stage;
    st.since += dt;
    if (st.stage === 'run' || st.green) this.runClock += dt;
    this.prepare(input, shift);
    c.physics.held = false; stepPhysics(this.cars(), this.inputs, c.physics);
    this.follow();
    this.advance(shift);
    if (before === st.stage) return;
    if (st.stage === 'slip') this.enterSlip();
  }
  private readonly simCars: SimCar[] = [];
  private cars(): readonly SimCar[] { if (!this.simCars.length) for (const l of this.lanes) this.simCars.push(l.car); return this.simCars; }

  // Hands and feet ------------------------------------------------------------

  private prepare(input: ControlInput, shift: -1 | 0 | 1): void {
    for (let i = 0; i < this.lanes.length; i++) {
      const l = this.lanes[i]!, out = this.inputs[i]!, human = l.car.state.isPlayer && !this.autopilot;
      if (human) this.readPlayer(l, input, shift); else this.askDriver(l);
      out.handbrake = false; out.boost = false; out.brake = 0; out.throttle = l.hands.throttle; out.steer = this.laneSteer(l);
      switch (this.state.stage) {
        case 'burnout': this.burnout(l); break;
        case 'roll': l.car.phys.strip!.burn = 0; this.roll(l); break;
        default: this.launchOrDrive(l, out, human ? input : null);
      }
    }
  }

  private readPlayer(l: Lane, input: ControlInput, shift: -1 | 0 | 1): void {
    const h = l.hands, throttle = Number.isFinite(input.throttle) ? clamp01(input.throttle) : 0, st = this.state;
    h.throttle = throttle; h.shift = shift; h.boost = !!input.boost; h.launch = false;
    if (l.launch || (st.stage !== 'staged' && st.stage !== 'tree' && st.stage !== 'run')) { l.lifted = false; return; }
    if (throttle < 0.2) l.lifted = true;
    if (shift > 0) h.launch = true;
    else if (st.gears === 'auto') h.launch = throttle > 0.5 && (l.lifted || this.runClock > AUTO_LEAVES);
    else h.launch = throttle > 0.3 && this.runClock > WAKE;
  }

  private askDriver(l: Lane): void {
    const st = this.state, car = l.car.state, d = car.isPlayer ? this.autoDriver : l.driver, h = l.hands, pt = l.car.phys.pt;
    if (st.stage === 'burnout') { h.throttle = st.since > 0.35 && st.heat[car.id]! < 1 ? 1 : 0; h.launch = false; h.shift = 0; h.boost = false; return; }
    if (st.stage === 'roll' && st.since < 1.2) { h.throttle = 0; h.launch = false; h.shift = 0; h.boost = false; return; }
    if (l.launch) d.drive(pt.rpm, pt.gear, pt.shiftTimer > 0, this.armed(l), this.c.dt, h);
    else d.wait(pt.rpm, this.sinceGreen(), h);
    if (!car.isPlayer) h.throttle *= l.launch ? d.power : 1;
  }

  // Stages --------------------------------------------------------------------

  private burnout(l: Lane): void {
    const st = this.state, id = l.car.state.id, on = l.hands.throttle, grip = l.car.phys.strip!;
    grip.held = true; grip.burn += ((on > 0.3 ? 1 : 0) - grip.burn) * Math.min(1, this.c.dt * 9);
    st.heat[id] = clamp01(st.heat[id]! + (this.c.dt / WARM_SECONDS) * smoothstep(0.3, 0.9, on));
    this.freeze(l);
  }
  private freeze(l: Lane): void { const p = l.car.phys; p.vx = 0; p.vz = 0; p.yawRate = 0; }

  /** From the box to the beams at walking pace, stopping with the front wheels exactly on the stage beam. */
  private roll(l: Lane): void {
    const p = l.car.phys, gap = -this.front(l), v = gap > 0.004 ? Math.min(ROLL_SPEED, 1.2 + this.state.since * 6, Math.max(0.12, Math.sqrt(2 * ROLL_BRAKE * gap))) : 0, fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
    p.vx = fx * v; p.vz = fz * v; p.yawRate = 0;
    // The last centimetres are placed, not driven: some cars would rather stand than creep.
    if (gap < 0.04) { p.cx += fx * gap; p.cz += fz * gap; p.vx = 0; p.vz = 0; }
  }

  private launchOrDrive(l: Lane, out: ControlInput, human: ControlInput | null): void {
    const st = this.state, { car } = l, p = car.phys, grip = p.strip!, box = p.pt.hand!, V = p.v, cfg = this.c.state.config;
    if (!l.launch) {
      grip.held = true; this.freeze(l);
      if (!l.hands.launch || l.done || st.stage === 'slip' || st.stage === 'over') return;
      l.launch = this.hand(l) ? gradeLaunch(V, cfg.car, p.pt.rpm) : { grade: 'auto', off: 0 }; l.launchedAt = 0; grip.held = false; p.pt.gear = 1; p.pt.targetGear = 1;
      st.slips[car.state.id]!.launch = l.launch.grade; if (car.state.isPlayer) st.launched = true;
      this.c.push({ type: 'launch', car: car.state.id, grade: l.launch.grade });
      return;
    }
    if (l.done) { this.shutDown(l, out); return; }
    // Lifting ends wheelspin sooner.
    l.launchedAt += this.c.dt * (l.launch.grade === 'spin' && l.hands.throttle < 0.6 ? 2.4 : 1);
    const b = launchBite(cfg.car, l.launch, l.launchedAt, l.bite), off = Math.abs(car.state.d - l.side * LANE_OFFSET);
    grip.bite = b.bite * (COLD_BITE + (1 - COLD_BITE) * st.heat[car.state.id]!) * (1 - OFF_GROOVE * smoothstep(GROOVE[0], GROOVE[1], off));
    grip.power = b.power * LAUNCHES[cfg.car].pace * (car.state.isPlayer ? 1 : l.driver.power);
    // A short chirp from the tyres on the first quick shifts.
    grip.spin = Math.max(b.spin, grip.spin - this.c.dt * 5);
    p.yawRate += Math.sin(l.launchedAt * 9 + l.pull * 5) * l.pull * b.spin * this.c.dt * 1.3 + l.pull * 0.035 * this.c.dt * smoothstep(8, 30, car.state.speed);
    this.gears(l, box);
    if (human) this.playerSteer(out, human);
    this.boost(l);
  }

  private gears(l: Lane, box: NonNullable<SimCar['phys']['pt']['hand']>): void {
    const { car } = l, V = car.phys.v, pt = car.phys.pt, slip = this.state.slips[car.state.id]!, player = car.state.isPlayer;
    if (player) { const b = shiftBand(V, Math.max(1, pt.shiftTimer > 0 ? pt.targetGear : pt.gear)); this.state.shiftGood = b.good; this.state.shiftBest = b.best; }
    const wish = l.hands.shift;
    if (box.auto) { box.seconds = shiftSeconds(V, 'auto'); return; }
    if (wish === 0 || pt.shiftTimer > 0 || pt.gear < 1) return;
    if (wish > 0 && pt.gear < V.engine.ratios.length - 1) {
      const grade = gradeShift(shiftBand(V, pt.gear), pt.rpm, box.onLimiter);
      box.seconds = shiftSeconds(V, grade); slip.shifts++; if (grade === 'perfect') slip.perfectShifts++;
      if ((grade === 'perfect' || grade === 'good') && pt.gear < 3) car.phys.strip!.spin = 0.75;
      this.c.push({ type: 'shiftgrade', car: car.state.id, grade });
    }
    box.request = wish; box.onLimiter = 0;
  }

  private armed(l: Lane): boolean { return l.launch !== null && !l.done && l.car.state.boost > 0 && this.front(l) >= SIXTY_FEET; }
  /** One charge a run. Once lit it burns out. */
  private boost(l: Lane): void {
    const car = l.car.state, armed = this.armed(l);
    if (car.isPlayer) this.state.armed = armed;
    if (!l.firing && armed && l.hands.boost) l.firing = true;
    const on = l.firing && armed;
    if (on) car.boost = Math.max(0, car.boost - this.c.dt / DRAG_BOOST_SECONDS);
    if (on !== car.boosting) { car.boosting = on; this.c.push({ type: 'boost', car: car.id, on }); }
  }

  /** Past the finish the car looks after itself: brake, stay in the lane, stop before the net. */
  private shutDown(l: Lane, out: ControlInput): void {
    const car = l.car.state, grip = l.car.phys.strip!, left = Math.max(1, STOP_AT - this.front(l)), v = Math.max(0, car.speed);
    Object.assign(grip, { bite: 1, power: 1, spin: 0, burn: 0 });
    if (car.boosting) { car.boosting = false; this.c.push({ type: 'boost', car: car.id, on: false }); }
    out.throttle = 0; out.brake = v < 7 && left > 60 ? 0 : clamp(Math.max(0.3 * smoothstep(0, 0.8, l.stopped), (v * v) / (2 * left) / (l.car.phys.v.brakeForce / l.car.phys.v.mass)), 0, 1);
    l.stopped += this.c.dt; if (v < 7 && left > 60) out.throttle = v < 5.5 ? 0.15 : 0;
  }

  // Steering --------------------------------------------------------------------

  /** Steers back to the middle of the lane. */
  private laneSteer(l: Lane): number {
    const { car } = l, p = car.phys, s = car.state.s, { track } = this.c, u = Math.max(0, car.state.speed);
    const tx = track.sample(track.tx, s), tz = track.sample(track.tz, s), fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
    const heading = Math.atan2(fz * tx - fx * tz, fx * tx + fz * tz), err = car.state.d - l.side * LANE_OFFSET + p.v.cgToFront * Math.sin(heading);
    const delta = -heading * 0.9 - Math.atan((1.3 * err) / (u + 5)) - p.yawRate * 0.02;
    return clamp((delta - p.v.counterSteer * smoothstep(3, 10, u) * clamp(p.bodySlip, -0.7, 0.7)) / maxSteerAngle(p.v, u), -1, 1);
  }
  /** Light but alive: the car wanders a little and the player keeps it on the rubber. With the assist on, hands off is safe. */
  private playerSteer(out: ControlInput, input: ControlInput): void {
    const steer = Number.isFinite(input.steer) ? clamp(input.steer, -1, 1) : 0, idle = Math.abs(steer) < 0.05;
    out.steer = this.c.physics.assist ? clamp(steer * 0.55 + out.steer * (idle ? 0.7 : 0.2), -1, 1) : steer * 0.7;
  }

  // Clock and rules ---------------------------------------------------------------

  private follow(): void {
    const st = this.state, { track, dt } = this.c;
    for (const l of this.lanes) {
      const car = l.car.state, b = l.car.race, slip = st.slips[car.id]!, before = b.raw + l.nose;
      followS(b, car.s, track.length); const after = this.front(l); car.progress = b.raw;
      if (st.stage === 'roll') { st.pre[car.id] = after > -0.32; st.staged[car.id] = after > -0.02; }
      if (!l.launch || l.done) continue;
      const wasRed = slip.red, t0 = this.sinceGreen() - dt;
      timeLane(slip, l.clock, before, after, Math.max(0, car.speed), t0, dt);
      if (after > 0.3) { st.staged[car.id] = false; st.pre[car.id] = false; }
      if (slip.red && !wasRed) { st.red[car.id] = true; this.c.push({ type: 'redlight', car: car.id }); }
      car.lapTime = l.clock.left === null ? 0 : slip.et ?? Math.max(0, t0 + dt - l.clock.left);
      if (slip.et !== null) { l.done = true; l.stopped = 0; if (car.isPlayer) st.armed = false; continue; }
      l.stopped = car.speed < 0.8 ? l.stopped + dt : 0;
      if (l.stopped > STOPPED) l.done = true;
    }
    this.places();
  }

  private places(): void {
    const [a, b] = this.lanes; if (!a || !b || this.state.stage !== 'run') return;
    const ahead = a.car.race.raw + a.nose >= b.car.race.raw + b.nose; if (a.done || b.done) return;
    a.car.state.place = ahead ? 1 : 2; b.car.state.place = ahead ? 2 : 1;
  }

  private advance(shift: -1 | 0 | 1): void {
    const st = this.state, { heat } = st;
    switch (st.stage) {
      case 'burnout': {
        const warm = this.lanes.every((l) => heat[l.car.state.id]! >= 1), me = this.lanes[0]!, touched = me.pedalDown ||= me.hands.throttle > 0.3;
        if ((warm && st.since > 0.6) || st.since > (touched ? BURNOUT_LIMIT : IDLE_LIMIT) || (touched && me.hands.throttle < 0.1 && heat[me.car.state.id]! > 0.6 && st.since > 1)) this.enter('roll');
        return;
      }
      case 'roll':
        if (this.lanes.every((l) => st.staged[l.car.state.id]) && st.since > 0.5) { this.enter('staged'); this.c.push({ type: 'tree', light: 'staged' }); }
        return;
      case 'staged': if (st.since >= this.tree.wait) { this.enter('tree'); this.bulbs(this.tree.wait); } return;
      case 'tree': this.bulbs(this.tree.wait + st.since); return;
      case 'run': if (this.runDone()) this.enter('slip'); return;
      case 'slip':
        if (st.since < SLIP_SECONDS && !(shift > 0 && st.since > SLIP_SKIP)) return;
        this.line(st.run + 1); this.c.push({ type: 'dragreset', run: st.run });
        return;
      default:
    }
  }

  private bulbs(t: number): void {
    const st = this.state, n = ambersAt(this.tree, t);
    if (t >= this.tree.green) {
      st.ambers = 0; st.green = true; this.runClock = t - this.tree.green; this.enter('run'); this.c.push({ type: 'tree', light: 'green' });
      const race = this.c.state; if (race.phase === 'countdown') { race.phase = 'racing'; race.countdown = 0; this.c.push({ type: 'go' }); }
      return;
    }
    st.ambers = n; if (n > this.lit) { this.lit = n; this.c.push({ type: 'tree', light: n as 1 | 2 | 3 }); }
  }

  private runDone(): boolean {
    const t = this.runClock, st = this.state;
    for (const l of this.lanes) if (!l.launch && t > ASLEEP) l.done = true;
    if (t > RUN_LIMIT) return true;
    const first = Math.min(...st.slips.map((s) => (s.et === null || s.reaction === null ? Infinity : s.reaction + s.et)));
    return this.lanes.every((l) => l.done) || t > first + WAIT_FOR_OTHER;
  }

  private enterSlip(): void {
    const st = this.state, [a, b] = this.lanes, cfg = this.c.state.config; for (const l of this.lanes) { l.done = true; l.stopped = 0; }
    st.armed = false;
    const sa = st.slips[a!.car.state.id]!, sb = b ? st.slips[b.car.state.id]! : null;
    const v = sb ? judgeRun(sa, sb, this.front(a!), this.front(b!)) : { winner: sa.car, reason: 'finish' as const, margin: null };
    st.wins[v.winner]!++;
    st.history.push({ run: st.run, slips: st.slips.map((s) => ({ ...s })), winner: v.winner, reason: v.reason, margin: v.margin, gears: st.gears, ...fitConditions(cfg.map, cfg.time, cfg.weather) });
    st.winner = judgeMatch(st.wins, st.of);
    for (const l of this.lanes) l.car.state.place = l.car.state.id === v.winner ? 1 : 2;
    this.c.push({ type: 'dragrun', run: st.history[st.history.length - 1]! });
    if (st.winner === null && st.run >= st.of) st.winner = st.wins[0]! >= (st.wins[1] ?? 0) ? 0 : 1;
    if (st.winner !== null) { this.enter('over'); this.finish(); }
  }

  private finish(): void {
    const st = this.state;
    for (const l of this.lanes) {
      const car = l.car.state, best = bestRun(st.history.flatMap((r) => r.slips.filter((s) => s.car === car.id)));
      car.finished = true; car.finishTime = best?.et ?? 0; car.place = st.winner === car.id ? 1 : 2;
      this.c.push({ type: 'finish', car: car.id, place: car.place, time: car.finishTime });
    }
    this.c.finished();
  }

  /** The final table: winner first, each with the best legal run of the match. */
  results(): ResultRow[] {
    const st = this.state, lead = st.winner ?? (st.wins[0]! >= (st.wins[1] ?? 0) ? 0 : 1);
    return this.lanes.map((l): ResultRow => {
      const c = l.car.state, best = bestRun(st.history.flatMap((r) => r.slips.filter((s) => s.car === c.id)));
      return { id: c.id, name: c.name, colour: c.colour, isPlayer: c.isPlayer, car: c.car, place: c.id === lead ? 1 : 2, time: best?.et ?? 0, estimated: best === null, bestLap: best?.et ?? null, score: st.wins[c.id]! };
    }).sort((x, y) => x.place - y.place);
  }
  get needed(): number { return winsNeeded(this.state.of); }
  /** Marks the seed this match was drawn from, so two machines can run the same lights. */
  get drawnFrom(): number { return this.seed; }
}
