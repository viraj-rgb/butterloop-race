import { clamp, clamp01, damp, lerp, mod, smoothstep } from '../../core/math.ts';
import type { Terrain } from '../../core/terrain.ts';
import type { CarState, RacePhase } from '../../core/types.ts';
import { type FirePlan, type FireVisit, type FireZone, SLEEP_SECONDS, visitAt, zoneAt } from '../../sim/dragon-fire.ts';
import { progress, Route } from './flight.ts';
import { bed, landAt, perch, ring, wayTo } from './haunts.ts';
import { girths, Spine, type Vec, unit, vec } from './spine.ts';

/** Decides what the dragon does from moment to moment, and moves it. Everything visible or audible is read from `now`. */

export interface RaceView { readonly phase: RacePhase; readonly clock: number; readonly laps: number; readonly player: CarState; readonly fire: FirePlan | null; /** Menu and garage: nobody is racing. */ readonly idle: boolean }

export interface DragonNow {
  readonly spine: Spine;
  /** 0 shut .. 1 wide open. */ jaw: number; /** 0 shut .. 1 open. */ lids: number; /** Glow of the eyes, throat and mane tips. */ glow: number;
  /** Radians: slow asleep, faster awake. */ breath: number; asleep: number;
  /** 0 legs folded back .. 1 reaching. */ reach: number;
  speed: number;
  /** 0 none .. 1 a full torrent, and where it lands. */ flame: number; readonly aim: Vec; readonly mouth: Vec;
  /** Goes up by one with every roar. */ roars: number; roarPower: number;
  /** Radians of the wing beat, set by whoever draws the wings; they press down hardest at half a turn. */ wing: number;
  zone: FireZone | null; clock: number;
}

type Act = 'bed' | 'ring' | 'travel' | 'perch' | 'escort' | 'arrive';
/** How the dragon flies ahead of the player: seconds, metres ahead, metres right of the road (times side), metres above it. */
type Leg = readonly [number, number, number, number];
const OVER_LAKE: readonly Leg[] = [[0, 170, 95, 40], [2.2, 118, 34, 20], [4, 92, -6, 12.5], [5.6, 86, 9, 12], [7.2, 88, -7, 12.5], [9, 118, 24, 20], [11.6, 180, 95, 46]];
const OVER_CLIFF: readonly Leg[] = [[0, 180, 80, 34], [2, 130, 26, 18], [3.6, 98, -4, 13], [5.4, 90, 8, 13.5], [7, 105, -4, 20], [9, 160, 0, 46]];
const OVER_BRIDGE: readonly Leg[] = [[0, 10, 0, 46], [1.8, 30, 8, 50], [3.8, 72, 12, 30], [5.4, 86, -8, 14], [7, 84, 9, 12.5], [8.6, 88, -8, 13.5], [10.2, 120, 14, 24], [12.4, 180, 90, 50]];
const PAST_WINNER: readonly Leg[] = [[0, -10, 14, 18], [1.4, 58, 6, 12], [3, 108, -5, 14], [5, 135, 8, 24], [8, 210, 70, 50]];
/** High behind the player down the home straight, so that it is there when the flag falls. */
const AWAIT_WINNER: readonly Leg[] = [[0, -55, 46, 46], [60, -55, 46, 46]];

const CRUISE = 34, HURRY = 105;
const ROAR_SECONDS = 2.8;
/** Player lap distances where the dragon joins in: from its bed over the bridge, along the lake, along the cliff. */
const JOIN_BRIDGE = 2058, JOIN_LAKE = 140, JOIN_CLIFF = 1590, JOIN_ROOM = 160, HOME_STRAIGHT = 430;

export class Director {
  readonly now: DragonNow;
  private readonly terrain: Terrain; private readonly spine = new Spine(); private readonly radius = girths();
  private readonly home: { body: Vec[]; look: Vec }; private readonly lake: Route; private readonly gorge: Route; private readonly show: Route;
  private act: Act = 'bed'; private route: Route | null = null; private gone = 0; private t = 0; private span = 1; private v0 = 0; private v1 = 0; private next: Act = 'ring'; private circle: Route;
  private readonly head = vec(); private readonly heading = vec(0, 0, 1); private readonly vel = vec(); private readonly look = vec(0, 0, 1); private lookWeight = 0;
  private legs: readonly Leg[] = OVER_LAKE; private side = -1; private roar = -9; private lastClock = 0; private visit: FireVisit | null = null; private stop: FireVisit | null = null; private flown = ''; private wasIdle: boolean | null = null; private passed = false;
  private swimSide = 0; private swimLift = 0; private swim = 0; private plan: FirePlan | null = null;
  private readonly want = vec(); private readonly scratch = vec(); private readonly eyeTo = vec();

  constructor(terrain: Terrain) {
    this.terrain = terrain; this.home = bed(terrain); const t = terrain.track, a = t.pointAt(330, -165), b = t.pointAt(1880, -150);
    this.lake = ring(terrain, a.x, a.z, 92, 40); this.gorge = ring(terrain, b.x, b.z, 80, b.y + 22); this.circle = this.lake;
    // In the menus it circles where the camera by the grid is looking: behind the car, off to its left.
    const g = terrain.track.pointAt(terrain.track.length - 25, 0), turn = 2.38, lx = g.tx * Math.cos(turn) + g.tz * Math.sin(turn), lz = g.tz * Math.cos(turn) - g.tx * Math.sin(turn); this.show = ring(terrain, g.x + lx * 165, g.z + lz * 165, 66, g.y + 32, 6);
    this.now = { spine: this.spine, jaw: 0, lids: 0, glow: 0, breath: 0, asleep: 1, reach: 0, speed: 0, flame: 0, aim: vec(), mouth: vec(), roars: 0, roarPower: 0, wing: 0, zone: null, clock: 0 };
    this.sleep();
  }

  /** Back to bed at once. */
  private sleep(): void { this.act = 'bed'; this.route = null; this.spine.lay(this.home.body); const p = this.home.body[this.home.body.length - 1]!; Object.assign(this.head, p); Object.assign(this.look, this.home.look); this.lookWeight = 1; this.now.asleep = 1; this.now.lids = 0; this.now.flame = 0; this.flown = ''; this.passed = false; this.stop = null; this.swimSide = this.swimLift = 0; this.now.speed = 0; }
  /** Circling at once, as if it had always been there. */
  private hang(route: Route): void { this.circle = route; this.act = 'ring'; this.gone = route.length * 0.55; const body: Vec[] = []; for (let u = 170; u >= 0; u -= 2) { const p = vec(); route.place(mod(this.gone - u, route.length), p); body.push(p); } this.spine.lay(body); Object.assign(this.head, body[body.length - 1]!); this.lookWeight = 0; this.now.asleep = 0; this.now.lids = 1; this.now.speed = 15; }

  update(view: RaceView, dt: number): void {
    const { now } = this, back = view.clock < this.lastClock - 0.5; this.lastClock = view.clock; now.clock = view.clock;
    if (this.wasIdle !== view.idle || back) { this.wasIdle = view.idle; if (view.idle) this.hang(this.show); else this.sleep(); }
    if (dt <= 0) return;
    this.visit = view.fire ? visitAt(view.fire, view.clock) : null; now.zone = this.visit ? zoneAt(this.visit, view.clock) : null;
    if (view.fire !== this.plan) { this.plan = view.fire; if (view.fire && view.clock > SLEEP_SECONDS - 8) this.cry(1); }
    if (!view.idle && view.phase !== 'idle') this.decide(view);
    this.t += dt; this.move(view, dt); this.pose(view, dt);
  }

  private cry(power: number): void { this.now.roars++; this.now.roarPower = power; this.roar = 0; }

  private decide(view: RaceView): void {
    const { player, clock } = view, L = this.terrain.track.length, v = this.visit;
    // Over the line, the fire behind no longer matters to this player: the dragon comes along for the finish.
    if (player.finished) { if (!this.passed) { this.passed = true; this.stop = null; this.join(PAST_WINNER, 1); this.cry(0.7); } return; }
    if (this.legs === AWAIT_WINNER && this.act === 'escort') return;
    if (player.lap >= view.laps && player.s > L - HOME_STRAIGHT && !view.fire?.visits.some((stop) => stop.s0 > L - HOME_STRAIGHT)) { this.stop = null; this.join(AWAIT_WINNER, 1); return; }
    if (v) {
      if (this.stop === v) return;
      const left = v.arrive - clock, far = Math.hypot(this.head.x - this.at(v.s1, 0).x, this.head.z - this.at(v.s1, 0).z);
      // Leave in time to get there at a brisk pace, never before the first half minute is over.
      if (this.act === 'escort' && left > 7) return;
      if (left < clamp(far / 62, 3.6, 8) && clock > SLEEP_SECONDS - 7) { this.land(v, left, view); return; }
      if (this.act !== 'bed' && this.act !== 'ring' && !(this.act === 'travel' && this.next === 'ring')) this.circleOver(v);
      return;
    }
    if (this.stop && view.fire) { this.stop = null; this.goRound(this.lake); }
    if (view.phase !== 'racing' || clock < SLEEP_SECONDS || view.fire) return;
    const at = (from: number): boolean => { const d = mod(player.s - from, L); return d < JOIN_ROOM; }, key = (n: string): string => `${player.lap}${n}`;
    if (this.act === 'escort') return;
    if (this.act === 'bed') { if (at(JOIN_BRIDGE)) { this.flown = key('b'); this.join(OVER_BRIDGE, 1); this.cry(0.55); } return; }
    if (at(JOIN_LAKE) && this.flown !== key('l')) { this.flown = key('l'); this.join(OVER_LAKE, -1); } else if (at(JOIN_CLIFF) && this.flown !== key('c')) { this.flown = key('c'); this.join(OVER_CLIFF, -1); }
  }

  private at(s: number, d: number): Vec { return this.terrain.track.pointAt(s, d); }
  private join(legs: readonly Leg[], side: number): void { this.legs = legs; this.side = side; this.act = 'escort'; this.t = 0; }

  private land(v: FireVisit, left: number, view: RaceView): void {
    this.stop = v; const { way } = perch(this.terrain, v);
    if (left < 1.2) { // too late to fly there: already in place
      this.spine.lay(way); Object.assign(this.head, way[way.length - 1]!); this.act = 'perch'; this.t = 9; return;
    }
    this.route = wayTo(this.terrain, this.head, this.heading, this.now.speed, way); this.gone = 0; this.t = 0; this.span = left; this.v0 = Math.max(this.now.speed, 6); this.v1 = 0; this.act = 'arrive'; void view;
  }
  private circleOver(v: FireVisit): void { const p = this.at(v.s1 + 50, v.side * 105); this.goRound(ring(this.terrain, p.x, p.z, 62, p.y + 44)); }
  private goRound(circle: Route): void {
    this.circle = circle; const to = vec(), ahead: Vec[] = [], s = circle.nearest(this.head); for (const k of [18, 36, 54]) { circle.place(mod(s + k, circle.length), to); ahead.push(vec(to.x, to.y, to.z)); }
    this.route = wayTo(this.terrain, this.head, this.heading, Math.max(12, this.now.speed), ahead); this.t = 0; this.act = 'travel'; this.next = 'ring'; this.v0 = Math.max(9, this.now.speed); this.v1 = 20; this.span = Math.max(2.2, this.route.length / lerp(CRUISE, 58, clamp01(this.route.length / 700)));
  }

  private move(view: RaceView, dt: number): void {
    const { head, want } = this; Object.assign(want, head);
    if (this.act === 'ring') { const pace = view.idle ? 15 : 21; this.gone += dt * pace; this.circle.place(mod(this.gone, this.circle.length), want); }
    else if (this.act === 'travel' || this.act === 'arrive') {
      const r = this.route!, f = this.t / this.span; r.place(progress(f, r.length, this.span, this.v0, this.v1), want);
      if (f >= 1) { if (this.act === 'arrive') { this.act = 'perch'; this.t = 0; } else { this.act = 'ring'; this.gone = this.circle.nearest(want); } }
    } else if (this.act === 'escort') { this.fly(view, dt); return; }
    const vx = (want.x - head.x) / dt, vy = (want.y - head.y) / dt, vz = (want.z - head.z) / dt; this.go(want, vx, vy, vz, dt);
  }
  private go(to: Vec, vx: number, vy: number, vz: number, dt: number): void {
    const { head, vel, heading, now } = this; vel.x = vx; vel.y = vy; vel.z = vz; const v = Math.hypot(vx, vy, vz); now.speed = damp(now.speed, v, 9, dt);
    if (v > 1.5) { heading.x = vx / v; heading.y = vy / v; heading.z = vz / v; }
    Object.assign(head, to); this.spine.advance(to.x, to.y, to.z);
  }

  /** Ahead of the player, over the road: a spring pulls the head to its place, which moves with the car. */
  private fly(view: RaceView, dt: number): void {
    const { legs, want, head, vel, terrain } = this, { player } = view, track = terrain.track; let i = 0; while (i < legs.length - 2 && legs[i + 1]![0] < this.t) i++;
    const a = legs[i]!, b = legs[i + 1]!, f = smoothstep(0, 1, clamp01((this.t - a[0]) / (b[0] - a[0]))), ahead = lerp(a[1], b[1], f), s = player.s + ahead * clamp(player.speed / 42, 0.55, 1.15), d = lerp(a[2], b[2], f) * this.side, p = track.pointAt(s, clamp(d, -28, 28)), wide = d - clamp(d, -28, 28);
    want.x = p.x - p.tz * wide; want.z = p.z + p.tx * wide; want.y = Math.max(p.y + lerp(a[3], b[3], f), landAt(terrain, want.x, want.z) + 5.5);
    const w = 2.3, ff = Math.max(0, player.speed), ax = (want.x - head.x) * w * w + (p.tx * ff - vel.x) * 2 * w, ay = (want.y - head.y) * w * w - vel.y * 2 * w, az = (want.z - head.z) * w * w + (p.tz * ff - vel.z) * 2 * w;
    let vx = vel.x + ax * dt, vy = vel.y + ay * dt, vz = vel.z + az * dt; const v = Math.hypot(vx, vy, vz), k = v > HURRY ? HURRY / v : v < 13 && v > 0.01 ? 13 / v : 1; vx *= k; vy *= k; vz *= k;
    want.x = head.x + vx * dt; want.y = Math.max(head.y + vy * dt, landAt(terrain, head.x, head.z) + 3.2); want.z = head.z + vz * dt; this.go(want, vx, (want.y - head.y) / dt, vz, dt);
    if (this.t > legs[legs.length - 1]![0]) this.goRound(mod(s, track.length) > 900 && mod(s, track.length) < 1800 ? this.gorge : mod(s, track.length) < 900 ? this.gorge : this.lake);
  }

  /** Face, breath, legs and fire. */
  private pose(view: RaceView, dt: number): void {
    const { now, look, spine, eyeTo } = this, clock = view.clock, asleep = this.act === 'bed', z = now.zone, here = this.act === 'perch' ? this.stop : null; this.roar += dt;
    now.asleep = damp(now.asleep, asleep ? 1 : 0, 1.6, dt); now.breath = (now.breath + dt * lerp(2.6, 0.95, now.asleep)) % (Math.PI * 2000);
    const { player } = view, near = Math.hypot(player.x - this.head.x, player.z - this.head.z);
    // Asleep, one eye follows whoever goes by.
    now.lids = damp(now.lids, asleep ? 0.62 * smoothstep(150, 95, near) : 1, asleep ? 2.6 : 5, dt);
    let weight = asleep ? 1 : 0, roaring = smoothstep(0, 0.22, this.roar) * (1 - smoothstep(ROAR_SECONDS - 0.7, ROAR_SECONDS, this.roar)), flame = 0;
    Object.assign(eyeTo, asleep ? this.home.look : this.heading);
    if (here) {
      const burst = z && z.visit === here.index ? z : here.zones[here.zones.length - 1]!, f = clamp01((clock - burst.burnFrom) / (burst.burnTo - burst.burnFrom)), T = this.terrain.track;
      // The stream sweeps down the lane and back while it burns.
      const s = lerp(here.s1 - 5, here.s0 + 7, clock < burst.burnFrom ? 0.25 : 0.5 - 0.5 * Math.cos(f * Math.PI * 2 * 1.15 + 0.6)), edge = T.sample(T.half, s), d = here.side * clamp(edge * 0.5 + 1.1, 0, edge) * (1 + 0.16 * Math.sin(clock * 5.1)), p = T.pointAt(s, d);
      now.aim.x = p.x; now.aim.y = p.y; now.aim.z = p.z; flame = smoothstep(burst.burnFrom - 0.42, burst.burnFrom + 0.05, clock) * (1 - smoothstep(burst.burnTo - 0.3, burst.burnTo + 0.12, clock));
      const watch = clock < burst.burnFrom - 0.9; eyeTo.x = (watch ? player.x : p.x) - this.head.x; eyeTo.y = (watch ? player.y + 2 : p.y) - this.head.y - 1.5; eyeTo.z = (watch ? player.z : p.z) - this.head.z; unit(eyeTo);
      if (this.t < dt * 1.5 && clock < burst.burnFrom) this.cry(0.85);
      if (this.roar < ROAR_SECONDS - 0.6 && flame === 0) { eyeTo.y = lerp(eyeTo.y, 0.42, roaring); unit(eyeTo); } // head thrown back
      weight = smoothstep(0, 0.7, this.t);
    } else if (this.act === 'arrive') { weight = smoothstep(0.75, 1, this.t / this.span); const p = this.stop ? this.at(this.stop.s0, 0) : this.head; eyeTo.x = p.x - this.head.x; eyeTo.y = p.y - this.head.y; eyeTo.z = p.z - this.head.z; unit(eyeTo); }
    else if (this.act === 'escort' && this.t > 3.6 && this.t < 7.2 && near > 25) { // a glance back at the driver
      weight = 0.42 * smoothstep(3.6, 4.6, this.t) * (1 - smoothstep(6.2, 7.2, this.t)); const side = Math.sign(this.heading.x * (player.z - this.head.z) - this.heading.z * (player.x - this.head.x)) || 1; eyeTo.x = -this.heading.z * side; eyeTo.z = this.heading.x * side; eyeTo.y = -0.15; unit(eyeTo);
    }
    const quick = here ? 7 : 3.2; look.x = damp(look.x, eyeTo.x, quick, dt); look.y = damp(look.y, eyeTo.y, quick, dt); look.z = damp(look.z, eyeTo.z, quick, dt); Object.assign(this.scratch, look); unit(this.scratch); this.lookWeight = damp(this.lookWeight, weight, 5, dt);
    if (asleep) roaring = 0;
    now.flame = flame; const inhale = here && z ? smoothstep(z.burnFrom - 1.1, z.burnFrom - 0.5, clock) * 0.45 : 0;
    now.jaw = damp(now.jaw, Math.max(flame, roaring, inhale, 0.035 + 0.03 * Math.sin(now.breath)), 11, dt); now.glow = damp(now.glow, Math.max(flame, inhale * 1.5, roaring * 0.35), 6, dt);
    now.reach = damp(now.reach, here || (this.act === 'arrive' && this.t > this.span - 1.1) ? 1 : asleep ? 0.5 : 0, 2.6, dt);
    const still = here ? 1 : 0, moving = smoothstep(4, 16, now.speed); this.swimSide = damp(this.swimSide, asleep ? 0 : 0.9 * still + 2.7 * moving, 1.5, dt); this.swimLift = damp(this.swimLift, asleep ? 0 : 0.7 * still + 1.5 * moving, 1.5, dt);
    this.swim = (this.swim + dt * (asleep ? 0 : 1.5 + Math.min(now.speed, 50) * 0.045)) % (Math.PI * 200000);
    spine.solve(this.scratch, this.lookWeight, { side: this.swimSide, lift: this.swimLift, phase: this.swim }, this.radius);
    // Over the root of the tongue: where flames and breath leave.
    const { joint: j, forward: w, up: u } = spine; now.mouth.x = j.x + w.x * 5.3 - u.x * 1.15; now.mouth.y = j.y + w.y * 5.3 - u.y * 1.15; now.mouth.z = j.z + w.z * 5.3 - u.z * 1.15;
  }
}
