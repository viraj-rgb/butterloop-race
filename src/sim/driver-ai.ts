import { clamp, lerp, mod, smoothstep } from '../core/math.ts';
import type { Track } from '../core/track.ts';
import type { ControlInput } from '../core/types.ts';
import type { FireBook } from './dragon-fire-rules.ts';
import type { DriverSkill } from './drivers.ts';
import type { LineBounds } from './racing-line.ts';
import type { SimCar } from './sim-car.ts';
import { maxSteerAngle } from './vehicle.ts';

/**
 * Computer driver. It produces a ControlInput exactly like a player would and
 * drives the same physics. Steering is pure pursuit on the racing line plus a
 * lateral offset used for overtaking and avoiding side contact; speed follows a
 * per-driver profile.
 */

export interface AIWorld {
  track: Track;
  line: Float32Array;
  bounds: LineBounds;
  cars: readonly SimCar[];
  /** Raw distance of the human player, for mild rubber-banding (null: none). */
  playerRaw: number | null;
  /** The dragon's fire, if this race can have any. */
  fire: FireBook | null;
}

type Mistake = 'none' | 'late' | 'wide' | 'lift';

const CRUISE_SPEED = 28;
/** How much faster than alone a driver dares to go in a full tow, or while the slingshot lasts. */
const TOW_PACE = 0.12;
/** Clear metres at which a driver leaves the tow, plus this much per m/s of closing speed: the time it takes to move over. */
const PULL_OUT = 5, PULL_OUT_TIME = 1.4;
/** Share of the front grip lost in dirty air that is taken off the cornering speed. */
const DIRTY_CARE = 0.6;
/** Below this there is no tow to speak of, m/s. */
const TOW_SPEED = 25;
/** Room to leave between two cars side by side, on top of their widths. */
const SIDE_ROOM = 0.5;
/** Kept between the car's middle and the edges of the lane beside the dragon's fire. */
const LANE_ROOM = 1.5;
/** Speed along the nose the physics uses. `state.speed` follows the drawn nose, which a drifting rival swings far off its path. */
const forwardSpeed = (c: SimCar): number => -Math.sin(c.phys.yaw) * c.phys.vx - Math.cos(c.phys.yaw) * c.phys.vz;
const gapTo = (a: SimCar, b: SimCar): number => a.phys.v.halfWidth + b.phys.v.halfWidth + SIDE_ROOM;

export class DriverAI {
  readonly skill: DriverSkill;
  profile: Float32Array;
  private readonly rnd: () => number;
  private offset = 0;
  private stuck = 0;
  private reverse = 0;
  private mistake: Mistake = 'none';
  private mistakeTime = 0;
  private wideSide = 1;
  private boostHold = 0;
  /** Calm cruise after the finish. */
  cruise = false;

  constructor(skill: DriverSkill, profile: Float32Array, rnd: () => number) {
    this.skill = skill;
    this.profile = profile;
    this.rnd = rnd;
  }

  reset(): void { this.offset = 0; this.stuck = 0; this.reverse = 0; this.mistake = 'none'; this.mistakeTime = 0; }

  control(me: SimCar, w: AIWorld, dt: number, out: ControlInput): ControlInput {
    const car = me.state, track = w.track;
    const u = forwardSpeed(me);
    this.updateMistakes(dt);
    const cap = this.traffic(me, w, dt);
    const lineD = track.sample(w.line, car.s) + this.skill.lineBias;
    const target = Math.min(this.targetSpeed(me, w, u), cap);

    out.steer = this.steer(me, w, u);
    out.handbrake = false;
    if (target > u + 0.4) {
      out.throttle = clamp(0.35 + (target - u) * 0.35, 0, 1);
      out.brake = 0;
    } else if (u > target + 1.2) {
      out.throttle = 0;
      out.brake = clamp((u - target) * 0.22, 0.1, 1);
    } else {
      out.throttle = clamp(0.3 + (target - u) * 0.2, 0, 0.6);
      out.brake = 0;
    }
    if (this.mistake === 'lift') out.throttle = Math.min(out.throttle, 0.3);
    out.boost = this.wantsBoost(me, w, u, target, Math.abs(car.d - lineD));
    this.unstick(me, dt, out);
    return out;
  }

  private targetSpeed(me: SimCar, w: AIWorld, u: number): number {
    const s = me.state.s;
    const p = this.profile, track = w.track;
    let v = Math.min(track.sample(p, s), track.sample(p, s + Math.max(0, u) * 0.22 + 2));
    let pace = this.skill.speed;
    if (this.mistake === 'late') pace *= 1.05;
    if (w.playerRaw !== null && !this.cruise) {
      const gap = me.race.raw - w.playerRaw;
      pace *= 1 - this.skill.ease * smoothstep(80, 400, gap) + this.skill.chase * smoothstep(80, 400, -gap);
    }
    v *= pace;
    const air = me.phys.air;
    if (air.relief > 0.02 && this.straightAhead(w, s, u)) v *= 1 + TOW_PACE * Math.min(1, air.relief * 3);
    else v *= 1 - DIRTY_CARE * (1 - air.front);
    if (this.cruise) v = Math.min(v * 0.75, CRUISE_SPEED);
    return v;
  }

  /** Nothing to brake or turn for within the next couple of seconds. */
  private straightAhead(w: AIWorld, s: number, u: number): boolean {
    const track = w.track, now = track.sample(this.profile, s);
    for (const t of [0.4, 1.1, 1.8, 2.6]) { const at = s + u * t; if (Math.abs(track.sample(track.curvature, at)) > 1 / 260 || track.sample(this.profile, at) < now * 0.97) return false; }
    return true;
  }

  /** Reference lateral offset the driver aims for at lap distance s. */
  private aim(w: AIWorld, s: number, id: number): number {
    const track = w.track;
    let side = track.sample(w.line, s) + this.skill.lineBias + this.offset;
    if (this.mistake === 'wide') side += this.wideSide * 1.1;
    side = clamp(side, track.sample(w.bounds.lo, s) - 0.3, track.sample(w.bounds.hi, s) + 0.3);
    const fire = w.fire, open = fire?.visit, k = open ? fire.weight(id, s) : 0;
    return open && k > 0 ? lerp(side, clamp(side, open.open0 + LANE_ROOM, open.open1 - LANE_ROOM), k) : side;
  }

  /**
   * Stanley-style steering: curvature feed-forward of the line ahead, plus
   * heading and lateral error at the front axle.
   */
  private steer(me: SimCar, w: AIWorld, u: number): number {
    const car = me.state, p = me.phys, track = w.track;
    const sp = car.s + Math.max(0, u) * 0.12;
    const ref = this.aim(w, sp, car.id);
    const slope = (this.aim(w, sp + 2, car.id) - this.aim(w, sp - 2, car.id)) / 4;
    let tx = track.sample(track.tx, sp), tz = track.sample(track.tz, sp);
    const tl = Math.hypot(tx, tz) || 1;
    tx /= tl; tz /= tl;
    const nx = -tz, nz = tx;
    const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
    const heading = Math.atan2(fx * nx + fz * nz, fx * tx + fz * tz) - Math.atan(slope);
    const err = car.d - ref + p.v.cgToFront * Math.sin(heading);
    const k = this.curvature(w, sp + Math.max(0, u) * 0.18, car.id);
    const ff = Math.atan(p.v.wheelbase * k * 1.08);
    const speed = Math.max(Math.abs(u), 1);
    let delta = ff - heading * 0.9 - Math.atan((1.6 * err) / (speed + 4));
    delta -= (p.yawRate + speed * k) * 0.012;
    const help = u > 0 ? p.v.counterSteer * smoothstep(3, 10, u) * clamp(p.bodySlip, -0.7, 0.7) : 0;
    delta = clamp(delta, -0.6, 0.6);
    return clamp((delta - help) / maxSteerAngle(p.v, u), -1, 1);
  }

  /** Curvature of the aimed path (line plus offset) at s. */
  private curvature(w: AIWorld, s: number, id: number): number {
    const track = w.track;
    const kRoad = track.sample(track.curvature, s);
    const d0 = this.aim(w, s - 4, id), d1 = this.aim(w, s, id), d2 = this.aim(w, s + 4, id);
    return kRoad * (1 + kRoad * d1) + (d2 - 2 * d1 + d0) / 16;
  }

  /** Adjusts the lateral offset for traffic and returns a speed cap behind a car that cannot be passed. */
  private traffic(me: SimCar, w: AIWorld, dt: number): number {
    const car = me.state, L = w.track.length;
    let cap = Infinity, push = 0, wantOffset = 0, blocked = false;
    const lineD = w.track.sample(w.line, car.s) + this.skill.lineBias, u = forwardSpeed(me), tows = this.straightAhead(w, car.s, u);
    for (const o of w.cars) {
      if (o === me) continue;
      const ds = mod(o.race.raw - me.race.raw + L / 2, L) - L / 2;
      const dd = o.state.d - car.d, gap = gapTo(me, o), near = me.phys.v.halfLength + o.phys.v.halfLength + 1.6;
      if (ds > -near && ds < near && Math.abs(dd) < gap + 0.3) push -= Math.sign(dd || 1) * (gap + 0.3 - Math.abs(dd));
      if (ds <= 2 || ds > 45 || Math.abs(dd) > gap) continue;
      const theirs = forwardSpeed(o), closing = u - theirs;
      if (closing < -1 && ds > 12) continue;
      blocked = true;
      // On a straight the hole behind a car is worth more than the open road, until it is time to go by.
      if (tows && theirs > TOW_SPEED && ds - near + 1.6 > PULL_OUT + Math.max(0, closing) * PULL_OUT_TIME) { wantOffset = o.state.d - lineD; continue; }
      const pass = this.passOffset(me, o, w);
      if (pass !== null && this.skill.aggression > 0.2) wantOffset = pass;
      else cap = Math.min(cap, theirs + Math.max(0, ds - near - 3) * 0.35);
    }
    const target = blocked ? wantOffset : 0;
    const rate = (blocked ? 2.2 : 1.1) * dt;
    this.offset += clamp(target - this.offset, -rate, rate) + clamp(push, -1, 1) * 1.6 * dt;
    const lo = w.track.sample(w.bounds.lo, car.s), hi = w.track.sample(w.bounds.hi, car.s);
    this.offset = clamp(this.offset, lo - lineD, hi - lineD);
    return cap;
  }

  /** Offset from the line that puts this car beside `o`, or null when there is no room. */
  private passOffset(me: SimCar, o: SimCar, w: AIWorld): number | null {
    const s = me.state.s, track = w.track;
    const lineD = track.sample(w.line, s) + this.skill.lineBias;
    let lo = track.sample(w.bounds.lo, s), hi = track.sample(w.bounds.hi, s);
    // Beside the fire only the open lane counts as room.
    if (w.fire?.visit && w.fire.weight(me.state.id, s + 20) > 0.3) { lo = Math.max(lo, w.fire.visit.open0 + LANE_ROOM); hi = Math.min(hi, w.fire.visit.open1 - LANE_ROOM); }
    const gap = gapTo(me, o), roomLeft = o.state.d - gap - lo, roomRight = hi - (o.state.d + gap);
    const preferRight = me.state.d >= o.state.d;
    const order = preferRight ? [1, -1] : [-1, 1];
    for (const side of order) {
      const room = side > 0 ? roomRight : roomLeft;
      if (room > 0) return o.state.d + side * gap - lineD;
    }
    return null;
  }

  private wantsBoost(me: SimCar, w: AIWorld, u: number, target: number, offLine: number): boolean {
    const car = me.state;
    if (this.cruise || car.boost < 0.2 || u < me.phys.v.capability.topSpeed * 0.3 || offLine > 2.5) { this.boostHold = 0; return false; }
    const ahead = w.track.sample(this.profile, car.s + 90);
    const straight = Math.abs(w.track.sample(w.track.curvature, car.s + 40)) < 1 / 300;
    if (this.boostHold > 0 || (straight && ahead > u + 6 && target > u + 2)) {
      this.boostHold = this.boostHold > 0 ? this.boostHold : 1.6;
      return true;
    }
    return false;
  }

  private updateMistakes(dt: number): void {
    this.boostHold = Math.max(0, this.boostHold - dt);
    if (this.mistake !== 'none') {
      this.mistakeTime -= dt;
      if (this.mistakeTime <= 0) this.mistake = 'none';
      return;
    }
    if (this.cruise || this.rnd() > (this.skill.mistakes / 60) * dt) return;
    const r = this.rnd();
    this.mistake = r < 0.4 ? 'late' : r < 0.75 ? 'wide' : 'lift';
    this.mistakeTime = this.mistake === 'lift' ? 0.8 : 2.2;
    this.wideSide = this.rnd() < 0.5 ? -1 : 1;
  }

  private unstick(me: SimCar, dt: number, out: ControlInput): void {
    const u = forwardSpeed(me);
    if (this.reverse > 0) {
      this.reverse -= dt;
      out.steer = -out.steer;
      out.throttle = 0; out.brake = 1; out.boost = false;
      if (this.reverse <= 0) this.stuck = 0;
      return;
    }
    if (Math.abs(u) < 2 && out.throttle > 0.3) this.stuck += dt;
    else this.stuck = Math.max(0, this.stuck - dt * 2);
    if (this.stuck > 1.3) this.reverse = 1.5;
  }
}
