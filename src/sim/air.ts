import { clamp01, mod, smoothstep } from '../core/math.ts';
import type { ModeId } from '../core/modes.ts';
import type { SimCar } from './sim-car.ts';
import { G, type VehicleSpec } from './specs.ts';

/**
 * Air between cars: the tow behind another car, the slingshot out of it, the dirty air that robs the front tyres in
 * fast corners, and the slight pull between cars side by side. A car on its own feels none of it: `loneAir` leaves
 * every force exactly as it was.
 */

/** What a car does to the air, and what disturbed air does to it. */
export interface AirTraits {
  /** Size of the hole it punches: how much of a tow it gives, 1 for the Ryu GT. */
  readonly hole: number;
  /** How messy the air behind it is, 0..1. */
  readonly mess: number;
  /** Share of its front downforce lost right behind another car. */
  readonly nerves: number;
}
const traits = (hole: number, mess: number, nerves: number): AirTraits => ({ hole, mess, nerves });
/** Boxes tow best. Wings leave the worst air and miss clean air most, a car that lives off its floor most of all. */
const TRAITS: Readonly<Record<string, AirTraits>> = {
  sports: traits(1, 0.65, 0.14), drift: traits(0.95, 0.5, 0.12), vintage: traits(1.1, 0.6, 0.1), rally: traits(1.05, 0.7, 0.14), monster: traits(1.35, 0.8, 0), formula: traits(0.95, 0.9, 0.24),
  gt3: traits(1.05, 0.85, 0.2), coupe: traits(1, 0.5, 0.1), hatch: traits(1.05, 0.55, 0.12), buggy: traits(1, 0.7, 0.1), van: traits(1.4, 0.85, 0),
  fv10: traits(0.95, 0.95, 0.27), fv8: traits(0.95, 1, 0.25), fground: traits(0.9, 0.7, 0.29), f67: traits(0.8, 0.45, 0),
  hyper: traits(0.95, 0.65, 0.16), trackcar: traits(0.95, 0.9, 0.25), proto: traits(0.95, 0.85, 0.22), electric: traits(0.9, 0.5, 0.13), wedge: traits(0.95, 0.6, 0.12), longtail: traits(0.7, 0.4, 0.1), tuner: traits(1.05, 0.7, 0.14), muscle: traits(1.1, 0.6, 0.08),
};
const PLAIN = traits(1, 0.6, 0.12);
export const airTraits = (car: string): AirTraits => TRAITS[car] ?? PLAIN;

/** The air on one car, ready for the physics. */
export interface AirLoad {
  /** Share of the drag taken away. */
  relief: number;
  /** Scales the grip of the front tyres. */
  front: number;
  /** Sideways pull in m/s², positive to the car's right. */
  side: number;
}
export const loneAir = (): AirLoad => ({ relief: 0, front: 1, side: 0 });
/** What a car remembers about the tow it was in. */
export interface AirBook { charge: number; sling: number }
export const newAirBook = (): AirBook => ({ charge: 0, sling: 0 });

/** Drag taken away in the best spot, and by a full slingshot. */
const TOW_RELIEF = 0.34, SLING_RELIEF = 0.55;
/** A tow this strong winds the slingshot up; below the second one the car has pulled out. */
const TOW_CHARGES = 0.5, PULLED_OUT = 0.3;
const CHARGE_SECONDS = 1.2, SLING_SECONDS = 1.5;
/** Clear metres between two cars within which they feel each other, and the strongest pull, m/s². */
const SIDE_REACH = 1.7, SIDE_PULL = 0.32;
/** Slower than this nobody leaves a wake worth the name, m/s. */
const STILL = 15;

/** Races only: a clock or a quarter mile is run in clean air. */
export const hasAir = (mode: ModeId, cars: number): boolean => cars > 1 && mode !== 'trial' && mode !== 'drag';

/** Metres behind a car that its tow reaches: the hole closes later the faster it was made. */
export const towReach = (speed: number): number => 10 + 0.62 * Math.max(0, speed);
const messReach = (speed: number): number => 6 + 0.45 * Math.max(0, speed);

/** 0..1 tow at `gap` clear metres behind a car and `lane` metres beside its line. */
export function towAt(gap: number, lane: number, speed: number, leader: VehicleSpec): number {
  const reach = towReach(speed); if (gap < -0.5 || gap >= reach || speed < STILL) return 0;
  const hole = airTraits(leader.id).hole, wide = leader.halfWidth * 0.9 + 0.03 * Math.max(0, gap);
  return clamp01(1.25 * hole * (1 - Math.max(0, gap) / reach)) * (1 - smoothstep(wide * 0.7, wide * 2.2, Math.abs(lane))) * smoothstep(STILL, 42, speed);
}

/** 0..1 turbulence at the same spot. It is wider than the tow, so there is no hiding from it half a car to the side. */
export function messAt(gap: number, lane: number, speed: number, leader: VehicleSpec): number {
  const reach = messReach(speed); if (gap < -0.5 || gap >= reach || speed < STILL) return 0;
  const wide = leader.halfWidth + 0.05 * Math.max(0, gap);
  return airTraits(leader.id).mess * (1 - Math.max(0, gap) / reach) ** 1.3 * (1 - smoothstep(wide, wide * 2.4, Math.abs(lane)));
}

/** Front grip left in air this dirty: only what downforce was giving can be lost, so it bites in fast corners. */
export function frontGrip(V: VehicleSpec, speed: number, mess: number): number {
  const wings = (V.downforce * speed * speed) / (V.mass * G);
  return 1 - airTraits(V.id).nerves * clamp01(mess) * (wings / (1 + wings));
}

/** Pull towards a car alongside, m/s². `along` and `lane` are how far ahead and to the right of this one it is. */
export function sidePull(along: number, lane: number, speed: number, me: VehicleSpec, other: VehicleSpec): number {
  const length = me.halfLength + other.halfLength, clear = Math.abs(lane) - me.halfWidth - other.halfWidth;
  if (Math.abs(along) >= length || clear >= SIDE_REACH) return 0;
  return Math.sign(lane) * SIDE_PULL * (1 - Math.max(0, clear) / SIDE_REACH) * (1 - Math.abs(along) / length) * smoothstep(28, 65, speed);
}

/** Works out the air for every car from where all of them are. Call once a step, after the physics. */
export function updateAir(cars: readonly SimCar[], length: number, dt: number): void {
  for (const c of cars) {
    if (c.away) continue;
    const me = c.state, V = c.phys.v, v = me.speed;
    let tow = 0, mess = 0, side = 0;
    if (v >= STILL) for (const o of cars) {
      if (o === c || o.away || o.state.speed < STILL) continue;
      const along = mod(o.race.raw - c.race.raw + length / 2, length) - length / 2, lane = o.state.d - me.d, gap = along - V.halfLength - o.phys.v.halfLength;
      tow = Math.max(tow, towAt(gap, lane, v, o.phys.v)); mess = Math.max(mess, messAt(gap, lane, v, o.phys.v)); side += sidePull(along, lane, v, V, o.phys.v);
    }
    settle(c, tow, mess, side, dt);
  }
}

function settle(c: SimCar, tow: number, mess: number, side: number, dt: number): void {
  const car = c.state, book = c.air, load = c.phys.air;
  car.draft += (tow - car.draft) * Math.min(1, dt * 3);
  car.dirtyAir = (car.dirtyAir ?? 0) + (mess - (car.dirtyAir ?? 0)) * Math.min(1, dt * 5);
  if (tow > TOW_CHARGES) book.charge = Math.min(1, book.charge + dt / CHARGE_SECONDS);
  else if (tow < PULLED_OUT && book.charge > 0.25 && car.speed > STILL) { book.sling = Math.max(book.sling, book.charge); book.charge = 0; }
  else book.charge = Math.max(0, book.charge - dt / CHARGE_SECONDS);
  book.sling = car.brake > 0.2 ? 0 : Math.max(0, book.sling - dt / SLING_SECONDS);
  car.sling = book.sling;
  load.relief = Math.max(TOW_RELIEF * car.draft, SLING_RELIEF * book.sling);
  load.front = frontGrip(c.phys.v, car.speed, car.dirtyAir);
  load.side = side;
}

/** Forgets the air, for a car that was just put somewhere else. */
export function clearAir(c: SimCar): void {
  c.air.charge = c.air.sling = 0; c.state.draft = c.state.dirtyAir = c.state.sling = 0;
  c.phys.air.relief = 0; c.phys.air.front = 1; c.phys.air.side = 0;
}
