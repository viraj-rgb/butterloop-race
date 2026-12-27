import type { CarId } from '../core/cars.ts';
import type { Projection, Track, TrackPoint } from '../core/track.ts';
import { NEUTRAL_INPUT, type ControlInput, type SimEvent, type SurfaceKind } from '../core/types.ts';
import { collideWalls, nearWall } from './collisions.ts';
import { mulberry32 } from '../core/math.ts';
import { newCarState, newSimCar, placeCar, syncState, type SimCar } from './sim-car.ts';
import { stepVehicle, type VehicleContext } from './vehicle.ts';

/**
 * Single-car test bench for tuning and tests. FLAT is an endless flat road
 * heading north (-z), so straight-line and skidpad numbers are not limited by
 * the circuit's length.
 */

const one = (v: number): Float32Array => new Float32Array([v, v]);

class FlatRoad {
  readonly grip = 1; readonly length = 1e7; readonly count = 1; readonly step = 1e7;
  readonly tx = one(0); readonly tz = one(-1); readonly curvature = one(0); readonly bank = one(0);
  readonly half = one(500); readonly wallL = one(1e4); readonly wallR = one(1e4);
  readonly px = one(0); readonly py = one(0); readonly pz = one(0);
  readonly kerbL = one(0); readonly kerbR = one(0);
  sample(arr: Float32Array): number { return arr[0]!; }
  surfaceHeight(): number { return 0; }
  surfaceAt(): SurfaceKind { return 'road'; }
  project(x: number, z: number): Projection { return { s: -z, d: x }; }
  pointAt(s: number, d = 0): TrackPoint { return { x: d, y: 0, z: -s, tx: 0, tz: -1 }; }
}

export const FLAT = new FlatRoad() as unknown as Track;

export class Bench {
  readonly car: SimCar;
  readonly track: Track;
  readonly events: SimEvent[] = [];
  time = 0;
  assist = false;
  private readonly ctx: VehicleContext;

  constructor(track: Track = FLAT, s = 0, d = 0, speed = 0, seed = 7, id: CarId = 'sports') {
    this.track = track;
    this.car = newSimCar(newCarState(0, 'Bench', true, 0, id));
    placeCar(this.car, track, s, d, speed);
    const push = (e: SimEvent): void => { if (this.events.length < 2000) this.events.push(e); };
    this.ctx = {
      track, dt: 1 / 120, assist: false, held: false, rnd: mulberry32(seed),
      events: {
        shift: (gear, up) => push({ type: 'shift', car: 0, gear, up }),
        backfire: () => push({ type: 'backfire', car: 0 }),
        land: (force) => push({ type: 'land', car: 0, force }),
      },
    };
  }

  step(input: ControlInput = NEUTRAL_INPUT): void {
    const c = this.car;
    c.state.boosting = input.boost && c.state.boost > 0;
    if (c.state.boosting) c.state.boost = Math.max(0, c.state.boost - this.ctx.dt / 3.5);
    this.ctx.assist = this.assist;
    stepVehicle(c.state, c.phys, input, this.ctx);
    const fx = -Math.sin(c.phys.yaw), fz = -Math.cos(c.phys.yaw);
    const pr = this.track.project(c.phys.cx + fx * c.phys.v.centreAhead, c.phys.cz + fz * c.phys.v.centreAhead, c.state.s);
    c.state.s = pr.s; c.state.d = pr.d;
    if (this.track !== FLAT && nearWall(c, this.track)) {
      collideWalls(c, this.track, (ct) => {
        if (this.events.length < 2000) this.events.push({ type: 'impact', car: 0, other: null, force: ct.force, x: ct.x, y: ct.y, z: ct.z, scrape: ct.scrape });
      });
    }
    syncState(c, this.ctx.dt);
    this.time += this.ctx.dt;
  }

  /** Step with `input` until `until` returns true or `seconds` pass. Returns elapsed seconds. */
  run(input: ControlInput | ((b: Bench) => ControlInput), seconds: number, until?: (b: Bench) => boolean): number {
    const start = this.time;
    while (this.time - start < seconds) {
      this.step(typeof input === 'function' ? input(this) : input);
      if (until?.(this)) break;
    }
    return this.time - start;
  }
}

export const input = (o: Partial<ControlInput>): ControlInput => ({ ...NEUTRAL_INPUT, ...o });
