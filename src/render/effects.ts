import { Group, Mesh, type SpotLight, type Texture, Vector3, type Material } from 'three';
import { clamp01, damp, mod, smoothstep } from '../core/math.ts';
import { CARS, type CarId, type CarShape } from '../core/cars.ts';
import type { MapId } from '../core/modes.ts';
import type { Terrain } from '../core/terrain.ts';
import { type CarState, impactLevel, landingLevel, type SimEvent } from '../core/types.ts';
import { AirLines } from './air-lines.ts';
import { DriftingLeaves } from './drifting-leaves.ts';
import { mood } from './environment.ts';
import { type Flame, makeFlame } from './flames.ts';
import { Litter } from './litter.ts';
import { Look, Particles, type Stirrer } from './particles.ts';
import type { QualityProfile } from './quality.ts';
import { SkidMarks } from './skid-marks.ts';
import { Vapour } from './vapour.ts';

const R = Math.random, spread = (k: number) => (R() - 0.5) * 2 * k;
const VISIBLE_RANGE = 130;
/** Beyond this, clouds are made of half as many puffs. */
const NEAR_RANGE = 55;
/** Wings that spin vapour off their tips: how readily, and where the tips are (share of the half width, height, share of the half length). */
const WINGS: Readonly<Partial<Record<CarId, readonly [number, number, number, number]>>> = { formula: [1, 0.5, 0.9, 0.93], fground: [1, 0.5, 0.9, 0.93], fv10: [0.9, 0.5, 0.9, 0.93], fv8: [1, 0.5, 0.85, 0.93], gt3: [0.75, 0.86, 1.22, 0.93],
  hyper: [0.6, 0.8, 1.02, 0.92], trackcar: [0.95, 0.9, 1.08, 0.95], proto: [0.95, 0.9, 1.0, 0.96] };
/** The flat floor of a formula car carries skids that strike sparks where the road has a bump. */
const SKIDS: ReadonlySet<CarId> = new Set<CarId>(['formula', 'fground', 'fv10', 'fv8', 'trackcar', 'proto']);
/** Metres of road per bump, and the share of them hard enough to touch the floor. */
const BUMP_LENGTH = 13, BUMP_SHARE = 0.36;
const bumpAt = (s: number): number => { const v = Math.sin(Math.floor(s / BUMP_LENGTH) * 127.1) * 43758.5453; return v - Math.floor(v); };
type Tint = readonly [number, number, number];
/** Dust and crumbs thrown up by each place's loose ground, and what a gravel trap throws. */
const GROUND: Readonly<Record<MapId, { dust: Tint; crumb: Tint }>> = {
  dragon: { dust: [0.62, 0.50, 0.34], crumb: [0.14, 0.14, 0.05] }, ring: { dust: [0.52, 0.45, 0.34], crumb: [0.10, 0.16, 0.04] }, docks: { dust: [0.5, 0.5, 0.5], crumb: [0.1, 0.1, 0.1] },
  mesa: { dust: [0.92, 0.54, 0.32], crumb: [0.34, 0.15, 0.07] }, arena: { dust: [0.66, 0.40, 0.26], crumb: [0.16, 0.075, 0.035] }, strip: { dust: [0.42, 0.38, 0.32], crumb: [0.06, 0.07, 0.04] },
};
/** The same ground soaked: mud, so darker, and what a tyre lifts is spray rather than dust. */
const soak = (t: Tint): Tint => [t[0] * 0.46, t[1] * 0.44, t[2] * 0.44];
const MUD = Object.fromEntries(Object.entries(GROUND).map(([id, g]) => [id, { dust: soak(g.dust), crumb: soak(g.crumb) }])) as Record<MapId, { dust: Tint; crumb: Tint }>;
const earth = (id: MapId): { dust: Tint; crumb: Tint } => (mood.wet > 0.3 ? MUD : GROUND)[id];
const WATER: Tint = [0.56, 0.60, 0.65];
const TYRE_SMOKE: Tint = [0.93, 0.94, 0.97];
/** Loose snow replaces whatever dust the ground would give. */
const SNOW: { dust: Tint; crumb: Tint } = { dust: [1.05, 1.08, 1.14], crumb: [0.8, 0.84, 0.92] };
const GRAVEL: { dust: Tint; crumb: Tint } = { dust: [0.80, 0.72, 0.58], crumb: [0.36, 0.32, 0.26] };

/** Turns car state and race events into smoke, marks, sparks, flames and light. */
export class Effects {
  readonly group = new Group();
  readonly particles: Particles;
  private readonly marks = new SkidMarks(); private readonly leaves: DriftingLeaves; private readonly terrain: Terrain; private readonly q: QualityProfile;
  private readonly flames: Flame[] = []; private readonly debt = new Map<number, number>();
  private readonly headlight: SpotLight; /** Lowered beam behind another car, 0..1. */ private dip = 0;
  private readonly tmp = new Vector3(); private readonly tail = new Vector3(); private readonly nose = new Vector3(); private readonly ahead = { x: 0, z: 0 };
  private readonly vapour = new Vapour(); private readonly lines: AirLines; private readonly litter: Litter;
  /** Cars that move the air this frame, out of a pool that never grows after the first race. */
  private readonly stirring: Stirrer[] = []; private readonly pool: Stirrer[] = [];
  /** Hot air behind the two nearest cars, for the picture to bend. */
  readonly hot = [{ at: new Vector3(), heat: 0 }, { at: new Vector3(), heat: 0 }];
  /** Fewer puffs on slower machines, so each one has to hide more. */
  private readonly body: number; private readonly dome: boolean; private room = 1; private readonly cap: number;

  constructor(terrain: Terrain, q: QualityProfile, headlight: SpotLight, puffs: Texture | null) {
    this.headlight = headlight;
    this.terrain = terrain; this.q = q;
    this.dome = terrain.track.def.id === 'arena'; this.cap = Math.round(1400 * q.particles) + 160; this.body = Math.max(1, q.particles ** -0.4); this.particles = new Particles(this.cap, puffs);
    const desert = terrain.track.def.id === 'mesa', air = this.dome ? 0.12 : mood.rain ? 1.9 : desert ? 2.4 : 1; this.particles.low = desert ? 1 : 0; this.particles.wind.x = 1.25 * air; this.particles.wind.z = 0.7 * air;
    this.lines = new AirLines(Math.round(18 + 16 * Math.min(1, q.particles))); this.litter = new Litter(Math.round(110 * Math.min(1, q.particles)), terrain.track);
    this.leaves = new DriftingLeaves(Math.round(1500 * q.particles), terrain.track.def.id);
    this.particles.floor = (x, z) => terrain.height(x, z);
    this.group.add(this.marks.mesh, this.litter.mesh, this.leaves.mesh, this.particles.mesh, this.vapour.mesh, this.lines.mesh);
  }

  reset(shapes: readonly CarShape[]): void {
    this.particles.clear(); this.marks.clear(); this.debt.clear(); this.vapour.clear(); this.lines.clear(); this.litter.clear();
    shapes.forEach((shape, i) => {
      const old = this.flames[i]; if (old?.shape === shape) return;
      if (old) { old.group.removeFromParent(); disposeMeshes(old.group); }
      const f = makeFlame(shape); this.group.add(f.group); this.flames[i] = f;
    });
    for (const f of this.flames) { f.level = 0; f.group.visible = false; }
  }

  /** How many to make now, at `perSecond`. Clouds pass `room`, so a full pool thins out instead of dropping old puffs. */
  private emit(key: number, perSecond: number, dt: number, room = 1, most = 8): number {
    const have = (this.debt.get(key) ?? 0) + perSecond * this.q.particles * room * Math.min(dt, 0.05), n = Math.floor(have); this.debt.set(key, have - n); return Math.min(n, most);
  }
  /** Tyre smoke: thrown up hot and thick, then it hangs, spreads and drifts off. */
  private smoke(x: number, y: number, z: number, vx: number, vz: number, k: number, tint: Tint, size = 1): void {
    this.particles.spawn({ x: x + spread(0.12), y: y + 0.12, z: z + spread(0.12), vx: vx + spread(1.3), vy: 0.5 + R() * 1.0, vz: vz + spread(1.3), life: 1.5 + R() * 2.0, size: (0.24 + R() * 0.14) * size, grow: (1.5 + R() * 1.1) * size, r: tint[0], g: tint[1], b: tint[2], a: Math.min(0.92, 0.62 * k * this.body), look: Look.Smoke, drag: 1.5, gravity: -0.16, ground: y });
  }
  /** Dust off loose ground: wider, thinner, and it stays in the air much longer. The dome is watered clay, so little hangs there. */
  private dust(x: number, y: number, z: number, vx: number, vz: number, k: number, tint: Tint, size = 1, up = 1): void {
    this.particles.spawn({ x: x + spread(0.25), y: y + 0.12, z: z + spread(0.25), vx: vx + spread(1.5), vy: (0.5 + R() * 1.5) * up, vz: vz + spread(1.5), life: (1.7 + R() * 2.3) * (this.dome ? 0.6 : 1), size: (0.30 + R() * 0.22) * size, grow: (1.7 + R() * 1.5) * size, r: tint[0], g: tint[1], b: tint[2], a: Math.min(0.92, (this.dome ? 0.42 : 0.62) * k * this.body), look: Look.Dust, drag: 1.35, gravity: 0.05, ground: y });
  }
  /** Stones, clods and snow thrown off a tyre: backwards from the car, so slower than it over the ground. */
  private stone(x: number, y: number, z: number, c: CarState, crumb: Tint, big: number): void {
    const k = 0.25 + R() * 0.45, side = spread(1.6); this.particles.spawn({ x: x + spread(0.12), y: y + 0.06, z: z + spread(0.12), vx: c.vx * k + side, vy: 1.4 + R() * 3.6, vz: c.vz * k + spread(1.6), life: 0.6 + R() * 0.6, size: (0.016 + R() * R() * 0.045) * big, grow: 0, r: crumb[0], g: crumb[1], b: crumb[2], a: 1, look: Look.Debris, drag: 0.35, gravity: 9.8 });
  }

  update(cars: readonly CarState[], poses: readonly { x: number; y: number; z: number; yaw: number; pitch: number }[], camera: Vector3, time: number, dt: number, indoor: number, moving: boolean): void {
    const track = this.terrain.track, snow = mood.snow ?? 0, wet = mood.wet, own = snow ? SNOW : earth(track.def.id), slick = Math.max(wet, snow), player = cars.find((c) => c.isPlayer) ?? cars[0];
    this.stir(cars, poses, camera); this.room = clamp01(((this.cap - this.particles.size) / this.cap) * 3);
    cars.forEach((c, i) => {
      const shape = CARS[c.car].shape, big = shape.radiusRear / 0.36, p = poses[i]!, fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw), rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw), v = Math.hypot(c.vx, c.vz), away = Math.hypot(p.x - camera.x, p.z - camera.z), near = away < VISIBLE_RANGE, room = this.room * (away > NEAR_RANGE ? 0.5 : 1);
      if (moving) c.wheels.forEach((w, k) => {
        const key = c.id * 4 + k, paved = w.surface === 'road' || w.surface === 'kerb', slide = clamp01((w.slide - 0.18) / 0.7) * smoothstep(1.5, 7, Math.max(v, Math.abs(w.spinSpeed) * shape.radiusRear * 0.6)), width = (k > 1 ? shape.tyreRear : shape.tyreFront) / 2;
        this.marks.lay(key, w.x, w.y, w.z, c.vx, c.vz, w.surface === 'air' ? 0 : paved ? slide * (k > 1 ? 1 : 0.8) * (1 - 0.65 * slick) : w.surface === 'dirt' ? 0.12 + 0.3 * slide : 0, width);
        if (!near || w.surface === 'air') return;
        if (paved) {
          for (let n = this.emit(key, 62 * slide * slide * (k > 1 ? 1 : 0.55) * (1 - 0.3 * slick), dt, room); n > 0; n--) this.smoke(w.x, w.y, w.z, c.vx * 0.24, c.vz * 0.24, (0.35 + 0.65 * slide) * (1 - 0.3 * slick), TYRE_SMOKE);
          // Snow lifts off the road in puffs, more of it off the cleared line and in a slide.
          if (snow && v > 6) for (let n = this.emit(500 + key, Math.min(26, (v - 6) * 0.6 + 26 * slide) * (k > 1 ? 1 : 0.35), dt, room); n > 0; n--) this.dust(w.x, w.y, w.z, c.vx * 0.42, c.vz * 0.42, 0.55 + 0.45 * slide, SNOW.dust, 0.95 * Math.sqrt(big));
          if (wet > 0.1 && v > 9) for (let n = this.emit(500 + key, wet * Math.min(34, (v - 9) * 0.8) * (k > 1 ? 1 : 0.35), dt, room); n > 0; n--) this.spray(w.x, w.y, w.z, c.vx, c.vz, v, big * (k > 1 ? 1 : 0.8));
          if (k < 2 && c.brake > 0.65 && v > 34 && slick < 0.3) for (let n = this.emit(900 + key, 13, dt, room); n > 0; n--) this.particles.spawn({ x: w.x, y: w.y + shape.radiusFront, z: w.z, vx: c.vx * 0.7 + spread(0.8), vy: 0.1 + R() * 0.4, vz: c.vz * 0.7 + spread(0.8), life: 0.5 + R() * 0.5, size: 0.14, grow: 0.9, r: 0.30, g: 0.26, b: 0.24, a: 0.16, look: Look.Dust, drag: 2.2, gravity: 0.1, ground: w.y });
        }
        else {
          const g = snow ? SNOW : w.surface === 'gravel' ? GRAVEL : own, dirt = w.surface === 'dirt', muddy = wet > 0.3 && !snow, dry = (muddy ? 0 : 1) * (w.surface === 'verge' && !snow ? 0.45 : 1) * (this.dome ? 0.45 : 1);
          for (let n = this.emit(key, dry * Math.min(38, v * (dirt ? 0.72 : 0.9) + 34 * slide) * (k > 1 ? 1 : 0.4), dt, room); n > 0; n--) this.dust(w.x, w.y, w.z, c.vx * 0.32, c.vz * 0.32, (dirt ? 0.62 : 0.8) + 0.3 * slide, g.dust, Math.sqrt(big) * (dirt ? 1.15 : 0.95) * (this.dome ? 0.6 : 1), (1 + slide) * (this.dome ? 0.6 : 1));
          if (muddy && v > 6) for (let n = this.emit(500 + key, Math.min(30, (v - 6) * 0.7 + 22 * slide) * (k > 1 ? 1 : 0.35), dt, room); n > 0; n--) this.spray(w.x, w.y, w.z, c.vx, c.vz, v * 0.55, big, g.dust);
          for (let n = this.emit(700 + key, Math.min(46, v * (dirt ? 0.35 : 1.0) + 40 * slide) * (k > 1 ? 1 : 0.4), dt); n > 0; n--) this.stone(w.x, w.y, w.z, c, g.crumb, big);
        }
      });
      if (moving && near) this.airborne(c, i, p, fx, fz, rx, rz, v, dt); if (moving && near && SKIDS.has(c.car)) this.skids(c, p, fx, fz, rx, rz, v, dt);
      const f = this.flames[i]; if (!f) return;
      f.level = damp(f.level, c.boosting ? 1 : 0, c.boosting ? 18 : 9, dt); f.group.visible = f.level > 0.02 && near;
      if (f.group.visible) { f.group.position.set(p.x, p.y, p.z); f.group.rotation.set(p.pitch, p.yaw, 0, 'YXZ'); for (const m of f.mats) { m.uniforms.uT!.value = time % 100; m.uniforms.uK!.value = f.level; } }
      const pipe = shape.exhausts[Math.floor(R() * shape.exhausts.length)];
      if (pipe && c.boosting && near) for (let n = this.emit(1000 + i, 40, dt); n > 0; n--) this.particles.spawn({ x: p.x - fx * (pipe[2] + 0.3) + rx * (pipe[0] + spread(0.06)), y: p.y + pipe[1] - Math.sin(p.pitch) * pipe[2], z: p.z - fz * (pipe[2] + 0.3) + rz * (pipe[0] + spread(0.06)), vx: c.vx * 0.6 - fx * 6 + spread(1.4), vy: 0.5 + spread(1.2), vz: c.vz * 0.6 - fz * 6 + spread(1.4), life: 0.35 + R() * 0.3, size: 0.012, grow: 0, r: 4, g: 1.5, b: 0.35, a: 1, look: Look.Spark, drag: 1.2, gravity: 1 });
    });
    if (player) {
      const { shape } = CARS[player.car], nose = shape.halfLength - 0.3, lamp = Math.min(1.5, shape.height * 0.62), p = poses[cars.indexOf(player)]!, fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
      // Out in the open at night the lamps are all there is: a wider, stronger pool, thrown from a little higher so that it lies on the road.
      const open = mood.lamps === undefined ? 0 : mood.night * (1 - indoor);
      let gap = 40; // to the next car in the beam: dip for it, or its tail glows white
      if (open > 0) for (let i = 0; i < cars.length; i++) { const dx = poses[i]!.x - p.x, dz = poses[i]!.z - p.z, ahead = dx * fx + dz * fz; if (ahead > 2 && ahead < gap && Math.abs(dx * fz - dz * fx) < 2.5 + ahead * 0.35) gap = ahead; }
      this.dip = damp(this.dip, open * (1 - smoothstep(6, 40, gap)), 6, dt);
      this.headlight.angle = 0.46 + 0.13 * open; this.headlight.distance = 75 + 45 * open;
      this.headlight.position.set(p.x + fx * nose, p.y + lamp + 1.1 * open, p.z + fz * nose); this.headlight.target.position.set(p.x + fx * 26, p.y - 0.9 + Math.sin(p.pitch) * 24, p.z + fz * 26); this.headlight.target.updateMatrixWorld();
      this.headlight.intensity = 55 + 330 * Math.max(indoor, mood.night) + (620 - 860 * this.dip) * open;
      this.leaves.update(time, dt, track.zone[track.index(player.s)]!, this.tmp.set(0, track.surfaceHeight(player.s, 0), 0).y, { x: p.x, y: p.y, z: p.z, speed: player.speed }, 1);
    }
    if (player) { const q = poses[cars.indexOf(player)]!; this.particles.carAt = Math.hypot(q.x - camera.x, q.y - camera.y, q.z - camera.z); }
    this.heat(cars, poses, camera, dt); if (player) this.tow(cars, poses, player, moving ? dt : 0);
    this.marks.flush(); this.vapour.flush(); this.particles.update(moving ? dt : 0, indoor, camera, this.headlight, this.stirring);
  }

  /** The player's pipes and those of the nearest other car. Speed blows the heat away. */
  private heat(cars: readonly CarState[], poses: readonly { x: number; y: number; z: number; yaw: number }[], camera: Vector3, dt: number): void {
    let near = -1, best = 40;
    cars.forEach((c, i) => { const p = poses[i]!, d = Math.hypot(p.x - camera.x, p.z - camera.z); if (!c.isPlayer && d < best) { best = d; near = i; } });
    for (let j = 0; j < 2; j++) {
      const i = j ? near : cars.findIndex((c) => c.isPlayer), h = this.hot[j]!, c = cars[i], pipe = c && CARS[c.car].shape.exhausts[0]; if (!c || !pipe) { h.heat = 0; continue; }
      const p = poses[i]!, l = pipe[2] + 0.55; h.at.set(p.x + Math.sin(p.yaw) * l, p.y + pipe[1] + 0.14, p.z + Math.cos(p.yaw) * l);
      h.heat = damp(h.heat, (0.3 + 0.7 * c.throttle) * (1 - 0.75 * smoothstep(8, 60, c.speed)) * (1 - 0.6 * mood.wet), 3, dt);
    }
  }

  /** Cars close enough to the camera for their wake to show. */
  private stir(cars: readonly CarState[], poses: readonly { x: number; y: number; z: number }[], camera: Vector3): void {
    this.stirring.length = 0;
    cars.forEach((c, i) => {
      const p = poses[i]!; if (Math.hypot(c.vx, c.vz) < 6 || Math.hypot(p.x - camera.x, p.z - camera.z) > 80) return;
      const o = (this.pool[this.stirring.length] ??= { x: 0, y: 0, z: 0, vx: 0, vz: 0, reach: 1 }); o.x = p.x; o.y = p.y; o.z = p.z; o.vx = c.vx; o.vz = c.vz; o.reach = CARS[c.car].shape.halfWidth + 1.3; this.stirring.push(o);
    });
  }

  /** Vapour off the wing tips: in fast corners and under hard braking, sooner in damp air. */
  private airborne(c: CarState, i: number, p: { x: number; y: number; z: number; pitch: number }, fx: number, fz: number, rx: number, rz: number, v: number, dt: number): void {
    const wing = WINGS[c.car]; if (!wing || i >= 8) return;
    const [ready, wide, high, back] = wing, shape = CARS[c.car].shape, damp = Math.min(1, 0.42 + 0.6 * Math.max(mood.wet, mood.fog ?? 0)), load = Math.abs(c.yawRate) * v / 9.8, k = ready * damp * smoothstep(38, 62, v) * Math.max(smoothstep(1.5, 3.2, load), 0.75 * smoothstep(0.5, 1, c.brake) * smoothstep(55, 75, v));
    for (const side of [-1, 1]) { const out = side * shape.halfWidth * wide, l = shape.halfLength * back; this.vapour.tip(i * 2 + (side > 0 ? 1 : 0), p.x - fx * l + rx * out, p.y + high - Math.sin(p.pitch) * l, p.z - fz * l + rz * out, k * (side * c.yawRate > 0 ? 1 : 0.75), dt); }
  }

  /** The floor touches down: a sheet of sparks out from under the car, always at the same bumps, and over kerbs. */
  private skids(c: CarState, p: { x: number; y: number; z: number }, fx: number, fz: number, rx: number, rz: number, v: number, dt: number): void {
    const kerb = c.wheels.some((w) => w.surface === 'kerb'), bump = bumpAt(c.s) < BUMP_SHARE ? Math.sin(Math.PI * mod(c.s, BUMP_LENGTH) / BUMP_LENGTH) : 0, hit = Math.max(bump * smoothstep(56, 74, v), kerb ? 0.7 * smoothstep(28, 50, v) : 0) * (1 - 0.75 * mood.wet);
    if (c.airborne || hit < 0.05) return;
    for (let n = this.emit(1200 + c.id, 620 * hit, dt, 1, 16); n > 0; n--) { const out = spread(0.32), l = 0.4 + R() * 1.6, k = 0.62 + R() * 0.3; this.particles.spawn({ x: p.x - fx * l + rx * out, y: p.y + 0.04, z: p.z - fz * l + rz * out, vx: c.vx * k + rx * out * 4 + spread(1.2), vy: 0.4 + R() * R() * 4.2, vz: c.vz * k + rz * out * 4 + spread(1.2), life: 0.3 + R() * 0.9, size: 0.011 + R() * 0.013, grow: 0, r: 13, g: 6.6, b: 1.8, a: 1, look: Look.Spark, drag: 0.7, gravity: 9.8 }); }
  }

  /** Threads of air between the player and the car whose hole they sit in, and leaves that follow the traffic. */
  private tow(cars: readonly CarState[], poses: readonly { x: number; y: number; z: number; yaw: number }[], player: CarState, dt: number): void {
    const track = this.terrain.track, p = poses[cars.indexOf(player)]!, mine = CARS[player.car].shape; this.ahead.x = -Math.sin(p.yaw); this.ahead.z = -Math.cos(p.yaw); let lead: CarState | null = null, gap = 90;
    for (const c of cars) { const ds = mod(c.s - player.s + track.length / 2, track.length) - track.length / 2; if (c !== player && ds > 2 && ds < gap && Math.abs(c.d - player.d) < 1.8) { gap = ds; lead = c; } }
    const shape = lead ? CARS[lead.car].shape : mine, want = clamp01((player.draft - 0.12) * 1.5);
    if (lead) { const q = poses[cars.indexOf(lead)]!; const bx = Math.sin(q.yaw), bz = Math.cos(q.yaw), far = Math.max(4, gap - shape.halfLength); this.tail.set(q.x + bx * shape.halfLength, q.y, q.z + bz * shape.halfLength); this.nose.set(q.x + bx * far, p.y, q.z + bz * far); }
    this.lines.update(dt, want, player.dirtyAir ?? 0, player.speed, lead && want > 0 ? this.tail : null, this.nose, shape.halfWidth, shape.height);
    this.litter.update(dt, player.s, this.ahead, p, this.stirring, this.particles.floor);
  }

  handle(events: readonly SimEvent[], cars: readonly CarState[], camera: Vector3): void {
    for (const e of events) {
      if (e.type === 'impact') {
        if (Math.hypot(e.x - camera.x, e.z - camera.z) > VISIBLE_RANGE) continue;
        const c = cars[e.car]; if (!c) continue;
        const n = Math.min(26, Math.round((e.scrape ? 4 : 4 + impactLevel(e.force) * 30) * this.q.particles) + 1);
        for (let i = 0; i < n; i++) this.particles.spawn({ x: e.x, y: e.y + 0.15 + R() * 0.45, z: e.z, vx: c.vx * (0.35 + R() * 0.4) + spread(3.5), vy: 0.6 + R() * 3.6, vz: c.vz * (0.35 + R() * 0.4) + spread(3.5), life: 0.35 + R() * 0.6, size: 0.012 + R() * 0.012, grow: 0, r: 8, g: 4.2, b: 1.2, a: 1, look: Look.Spark, drag: 0.5, gravity: 9.8 });
        if (this.terrain.track.def.surface === 'dirt') for (let i = 0; i < (e.scrape ? 1 : 5); i++) this.dust(e.x, e.y + 0.2, e.z, c.vx * 0.3, c.vz * 0.3, 0.7, earth(this.terrain.track.def.id).dust, 1.3);
        if (!e.scrape && impactLevel(e.force) > 0.4) for (let i = 0; i < 4; i++) this.dust(e.x, e.y + 0.3, e.z, c.vx * 0.2, c.vz * 0.2, 0.6, [0.8, 0.76, 0.7], 0.8);
      } else if (e.type === 'backfire') {
        const c = cars[e.car]; if (!c || Math.hypot(c.x - camera.x, c.z - camera.z) > 60) continue;
        const fx = -Math.sin(c.yaw), fz = -Math.cos(c.yaw), rx = Math.cos(c.yaw), rz = -Math.sin(c.yaw);
        for (const [ox, oy, oz] of CARS[c.car].shape.exhausts) {
          const x = c.x - fx * (oz + 0.08) + rx * ox, y = c.y + oy, z = c.z - fz * (oz + 0.08) + rz * ox;
          // Unburnt fuel goes off behind the pipe: a white-blue core, a ragged orange tongue, and a wisp of soot.
          for (let i = 0; i < 6; i++) { const core = i < 2, out = core ? 0.8 : 1.5 + i * 0.9; this.particles.spawn({ x: x + spread(0.02), y: y + spread(0.02), z: z + spread(0.02), vx: c.vx - fx * out + spread(0.7), vy: 0.15 + R() * 0.5, vz: c.vz - fz * out + spread(0.7), life: core ? 0.06 + R() * 0.03 : 0.08 + R() * 0.10, size: core ? 0.06 : 0.07 + R() * 0.06, grow: core ? 0.6 : 1.5, r: core ? 7 : 6.5, g: core ? 6 : 1.9 + R() * 1.4, b: core ? 9 : 0.4, a: 0.8, look: Look.Flame, drag: 0.5, gravity: -0.6 }); }
          if (R() < 0.6) this.particles.spawn({ x, y, z, vx: c.vx * 0.86 - fx * 2, vy: 0.4, vz: c.vz * 0.86 - fz * 2, life: 0.7, size: 0.09, grow: 0.9, r: 0.16, g: 0.15, b: 0.15, a: 0.3, look: Look.Smoke, drag: 2.4, gravity: -0.3, ground: c.y });
        }
      } else if (e.type === 'land' && landingLevel(e.force) > 0.35) { const c = cars[e.car], dirt = this.terrain.track.def.surface === 'dirt', big = c ? CARS[c.car].shape.radiusRear / 0.36 : 1; if (c) for (const w of c.wheels) for (let i = 0; i < (dirt ? 5 : 3); i++) this.dust(w.x, w.y, w.z, c.vx * 0.3 + spread(dirt ? 3 : 0.5), c.vz * 0.3 + spread(dirt ? 3 : 0.5), 0.7, dirt ? earth(this.terrain.track.def.id).dust : [0.75, 0.68, 0.58], Math.sqrt(big) * 1.2); }
      else if (e.type === 'smash') this.wreck(e, cars[e.car], camera);
      else if (e.type === 'burn') this.scorch(cars[e.car], camera);
    }
  }

  /** Water lifted off a soaked road, brown where the road is earth: a wall of mist that hangs behind the car and hides whoever drives there, and drops that fall out of it. */
  private spray(x: number, y: number, z: number, vx: number, vz: number, v: number, big: number, tint: Tint = WATER): void {
    const k = Math.min(1, v / 55), keep = 0.42 + R() * 0.25, size = 0.75 + 0.25 * big;
    this.particles.spawn({ x: x + spread(0.18), y: y + 0.15, z: z + spread(0.18), vx: vx * keep + spread(1.5), vy: 0.7 + R() * 3.4 * k, vz: vz * keep + spread(1.5), life: 0.9 + R() * 1.4 * (0.5 + 0.5 * k), size: (0.22 + R() * 0.12) * size, grow: (2.0 + 2.2 * k + R()) * size, r: tint[0], g: tint[1], b: tint[2], a: Math.min(0.8, (0.18 + 0.38 * k) * this.body), look: Look.Mist, drag: 1.3, gravity: 0.7, ground: y });
    if (R() < 0.5) this.particles.spawn({ x, y: y + 0.05, z, vx: vx * 0.6 + spread(1.8), vy: 1 + R() * 2.6 * k, vz: vz * 0.6 + spread(1.8), life: 0.45, size: 0.006, grow: 0, r: 0.45, g: 0.52, b: 0.62, a: 0.5, look: Look.Spark, drag: 0.8, gravity: 9.8 });
  }

  /** Into the dragon's fire: embers torn off the bodywork and a gulp of black smoke. */
  private scorch(c: CarState | undefined, camera: Vector3): void {
    if (!c || Math.hypot(c.x - camera.x, c.z - camera.z) > VISIBLE_RANGE) return;
    for (let i = Math.round(24 * this.q.particles) + 4; i > 0; i--) this.particles.spawn({ x: c.x + spread(1), y: c.y + 0.3 + R() * 0.9, z: c.z + spread(1), vx: c.vx * 0.75 + spread(3), vy: 1 + R() * 3, vz: c.vz * 0.75 + spread(3), life: 0.6 + R() * 0.8, size: 0.014 + R() * 0.012, grow: 0, r: 7, g: 2.4, b: 0.4, a: 1, look: Look.Spark, drag: 0.9, gravity: 2.5 });
    for (let i = 0; i < 5; i++) this.smoke(c.x + spread(0.9), c.y + 0.6, c.z + spread(0.9), c.vx * 0.6, c.vz * 0.6, 0.8, [0.10, 0.09, 0.085], 1.3);
  }

  /** A parked car goes flat: glass, trim and a burst of dust. */
  private wreck(e: { x: number; y: number; z: number }, by: CarState | undefined, camera: Vector3): void {
    if (Math.hypot(e.x - camera.x, e.z - camera.z) > VISIBLE_RANGE) return;
    const vx = (by?.vx ?? 0) * 0.35, vz = (by?.vz ?? 0) * 0.35, n = Math.round(46 * this.q.particles) + 6;
    for (let i = 0; i < n; i++) { const glass = R() < 0.55, t = R(); this.particles.spawn({ x: e.x + spread(1), y: e.y + 0.8 + R() * 0.5, z: e.z + spread(1), vx: vx + spread(6), vy: 1.5 + R() * 5.5, vz: vz + spread(6), life: 0.9 + R() * 0.9, size: glass ? 0.016 + R() * 0.02 : 0.03 + R() * 0.07, grow: 0, r: glass ? 1.4 : 0.1 + t * 0.5, g: glass ? 1.7 : 0.1 + t * 0.1, b: glass ? 1.8 : 0.08, a: 1, look: Look.Debris, drag: 0.3, gravity: 9.8 }); }
    for (let i = 0; i < 12; i++) this.particles.spawn({ x: e.x + spread(1), y: e.y + 0.7, z: e.z + spread(1), vx: vx + spread(5), vy: 1 + R() * 3, vz: vz + spread(5), life: 0.4 + R() * 0.5, size: 0.015, grow: 0, r: 7, g: 3.2, b: 0.9, a: 1, look: Look.Spark, drag: 0.5, gravity: 9.8 });
    for (let i = 0; i < 6; i++) this.dust(e.x + spread(1.2), e.y + 0.4, e.z + spread(1.2), vx * 0.5, vz * 0.5, 0.7, earth(this.terrain.track.def.id).dust, 1.5);
  }

  dispose(): void { this.group.removeFromParent(); disposeMeshes(this.group); }
}

function disposeMeshes(root: Group): void { root.traverse((o) => { if (o instanceof Mesh) { o.geometry.dispose(); (o.material as Material).dispose(); } }); }
