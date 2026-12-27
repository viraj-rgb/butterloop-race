import type { Track } from '../core/track.ts';
import type { ControlInput, SimEvent } from '../core/types.ts';
import { collideCars, collideWalls, nearWall, type Contact } from './collisions.ts';
import { physIsFinite, savePose, syncState, type SimCar } from './sim-car.ts';
import { JUMP_SECONDS } from './rules.ts';
import { stepVehicle, type VehicleContext, type VehicleEvents } from './vehicle.ts';

/**
 * One physics step for all cars: vehicle dynamics, track projection, car-to-car
 * and barrier contacts, NaN recovery and the public state copy.
 */

export interface PhysicsContext {
  track: Track;
  dt: number;
  /** Other people's cars settle contact among themselves on their own devices. */
  online: boolean;
  assist: boolean;
  held: boolean;
  rnd: () => number;
  clock: number;
  push(e: SimEvent): void;
  resetCar(c: SimCar): void;
}

const SCRAPE_INTERVAL = 0.12;
const IMPACT_INTERVAL = 0.08;
const IMPACT_MIN = 1;

/** Reused event adaptor so the hot path does not allocate closures. */
class CarEvents implements VehicleEvents {
  id = 0;
  sink: ((e: SimEvent) => void) | null = null;
  shift(gear: number, up: boolean): void { this.sink?.({ type: 'shift', car: this.id, gear, up }); }
  backfire(): void { this.sink?.({ type: 'backfire', car: this.id }); }
  land(force: number, seconds: number, speed: number): void {
    if (force > 0.8) this.sink?.({ type: 'land', car: this.id, force });
    if (seconds >= JUMP_SECONDS && speed > 6) this.sink?.({ type: 'jump', car: this.id, seconds, metres: seconds * speed });
  }
}
const carEvents = new CarEvents();
let current: PhysicsContext | null = null;
const sink = (ct: Contact): void => { if (current) emitContact(ct, current); };
const vctx: VehicleContext = { track: null as unknown as Track, dt: 0, assist: false, held: false, rnd: () => 0, events: carEvents };

function emitContact(ct: Contact, ctx: PhysicsContext): void {
  const c = ct.car, t = ctx.clock;
  const big = !ct.scrape && ct.force >= IMPACT_MIN;
  if (big ? t - c.lastImpact < IMPACT_INTERVAL : t - c.lastScrape < SCRAPE_INTERVAL) return;
  if (big) c.lastImpact = t; else c.lastScrape = t;
  if (ct.other) { if (big) ct.other.lastImpact = t; else ct.other.lastScrape = t; }
  ctx.push({ type: 'impact', car: c.state.id, other: ct.other ? ct.other.state.id : null, force: ct.force, x: ct.x, y: ct.y, z: ct.z, scrape: !big });
}

function meet(a: SimCar, b: SimCar, online: boolean): void {
  if (!a.solid || !b.solid || (online && !a.state.isPlayer && !b.state.isPlayer)) return;
  collideCars(a, b, sink);
}

export function stepPhysics(cars: readonly SimCar[], inputs: readonly ControlInput[], ctx: PhysicsContext): void {
  const track = ctx.track;
  vctx.track = track; vctx.dt = ctx.dt; vctx.held = ctx.held; vctx.rnd = ctx.rnd;
  carEvents.sink = ctx.push;
  current = ctx;
  for (let i = 0; i < cars.length; i++) {
    const c = cars[i]!; if (c.away) continue;
    savePose(c);
    vctx.assist = ctx.assist && c.state.isPlayer;
    carEvents.id = c.state.id;
    stepVehicle(c.state, c.phys, inputs[i]!, vctx);
    if (!physIsFinite(c.phys)) { recover(c, ctx); continue; }
    const pr = track.project(c.phys.cx - Math.sin(c.phys.yaw) * c.phys.v.centreAhead, c.phys.cz - Math.cos(c.phys.yaw) * c.phys.v.centreAhead, c.state.s);
    c.state.s = pr.s; c.state.d = pr.d;
  }
  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) meet(cars[i]!, cars[j]!, ctx.online);
  }
  for (const c of cars) {
    if (c.away) continue;
    if (nearWall(c, track)) collideWalls(c, track, sink);
    if (!physIsFinite(c.phys)) { recover(c, ctx); continue; }
    syncState(c, ctx.dt);
    const wallR = track.sample(track.wallR, c.state.s), wallL = track.sample(track.wallL, c.state.s);
    if (c.state.d < wallR - 1 && c.state.d > -wallL + 1) { c.safeS = c.state.s; c.safeD = c.state.d; }
  }
}

/** A car whose state went non-finite is put back on the road near where it last was sane. */
function recover(c: SimCar, ctx: PhysicsContext): void {
  c.state.s = c.safeS;
  c.state.d = c.safeD;
  ctx.resetCar(c);
}
