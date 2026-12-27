import { wrapAngle } from './math.ts';
import { FLAG_AIR, FLAG_BOOST, FLAG_CUT, FLAG_HANDBRAKE, GHOST_HZ, type GhostTrace, MAX_LAP_SECONDS, MAX_SAMPLES, newTrace, samplesFor } from './ghost-format.ts';
import type { CarState } from './types.ts';

export interface RecordedLap { readonly micros: number; readonly cuts: number; readonly trace: GhostTrace }

/** No car moves this far in one step of the simulation, so it was picked up and put down. */
const JUMP = 2;
const VALUES = 10, X = 0, Y = 1, Z = 2, YAW = 3, PITCH = 4, ROLL = 5, SPEED = 6, STEER = 7, BRAKE = 8, FLAGS = 9;

/**
 * Records one car, lap by lap. Call `step` after every simulation step: samples are taken at
 * exact moments counted from the line, which nearly always lie between two steps.
 */
export class GhostRecorder {
  private readonly buf = newTrace(MAX_SAMPLES);
  private readonly prev = new Float64Array(VALUES); private readonly cur = new Float64Array(VALUES);
  private count = 0; private laps = 0; private cuts = 0; private pendingCut = false; private running = false; private stopped = false; private seen = false;
  private readonly onLap: (lap: RecordedLap) => void;

  constructor(onLap: (lap: RecordedLap) => void) { this.onLap = onLap; }

  /** `clock` is the race time after the step, `dt` its length. */
  step(car: CarState, clock: number, dt: number): void {
    if (this.stopped) return;
    this.read(car);
    if (!this.seen) { this.prev.set(this.cur); this.seen = true; this.laps = car.lapTimes.length; }
    if (Math.hypot(this.cur[X]! - this.prev[X]!, this.cur[Z]! - this.prev[Z]!) > JUMP) {
      if (this.running) { this.cuts++; this.pendingCut = true; }
      this.prev.set(this.cur);
    }
    // Seconds since the car crossed the line it crossed last.
    const since = car.finished ? clock - (car.finishTime ?? clock) : car.lapTime;
    if (this.running && car.lapTimes.length > this.laps) this.finish(car.lapTimes[car.lapTimes.length - 1]!, since, dt);
    if (!this.running && !car.finished && since > 0) this.begin();
    this.laps = car.lapTimes.length;
    if (this.running) this.sampleUpTo(since, since, dt);
    if (car.finished) { this.stopped = true; this.running = false; }
    this.prev.set(this.cur);
  }

  private begin(): void { this.running = true; this.count = 0; this.cuts = 0; this.pendingCut = false; }

  private read(car: CarState): void {
    const c = this.cur;
    c[X] = car.x; c[Y] = car.y; c[Z] = car.z; c[YAW] = car.yaw; c[PITCH] = car.pitch; c[ROLL] = car.roll; c[SPEED] = car.speed; c[STEER] = car.steerAngle; c[BRAKE] = car.brake;
    c[FLAGS] = (car.boosting ? FLAG_BOOST : 0) | (car.airborne ? FLAG_AIR : 0) | (car.handbrake ? FLAG_HANDBRAKE : 0);
  }

  /** Takes every sample due up to `until`, both counted from the line; the car is where it is now at `now`. */
  private sampleUpTo(until: number, now: number, dt: number): void {
    while (this.running) {
      const t = this.count / GHOST_HZ;
      if (t > until) return;
      if (t > MAX_LAP_SECONDS) { this.running = false; return; }
      this.take(1 - (now - t) / dt);
    }
  }

  private take(f: number): void {
    const { prev, cur, buf } = this, i = this.count++, k = Math.min(1, Math.max(0, f)), at = (c: number): number => prev[c]! + (cur[c]! - prev[c]!) * k;
    buf.x[i] = at(X); buf.y[i] = at(Y); buf.z[i] = at(Z); buf.yaw[i] = at(YAW); buf.pitch[i] = at(PITCH); buf.roll[i] = at(ROLL);
    buf.speed[i] = at(SPEED); buf.steer[i] = at(STEER); buf.brake[i] = at(BRAKE);
    buf.flags[i] = cur[FLAGS]! | (this.pendingCut ? FLAG_CUT : 0); this.pendingCut = false;
  }

  private finish(time: number, since: number, dt: number): void {
    const micros = Math.round(time * 1e6), count = samplesFor(micros), now = time + since;
    this.sampleUpTo(time - 1e-9, now, dt);
    if (this.running && count <= MAX_SAMPLES) {
      // Rounding can leave one sample too many or too few when a lap ends right on a tick.
      while (this.count < count - 1) this.take(1 - since / dt);
      this.count = count - 1; this.take(1 - since / dt);
      this.onLap({ micros, cuts: this.cuts, trace: this.copy(count) });
    }
    this.begin();
  }

  private copy(count: number): GhostTrace {
    const b = this.buf, cut = (a: Float32Array): Float32Array => a.slice(0, count), yaw = cut(b.yaw);
    // The heading adds up over a race; a lap on its own starts within half a turn.
    const turns = yaw[0]! - wrapAngle(yaw[0]!); for (let i = 0; i < count; i++) yaw[i]! -= turns;
    return { count, x: cut(b.x), y: cut(b.y), z: cut(b.z), yaw, pitch: cut(b.pitch), roll: cut(b.roll), speed: cut(b.speed), steer: cut(b.steer), brake: cut(b.brake), flags: b.flags.slice(0, count) };
  }
}
