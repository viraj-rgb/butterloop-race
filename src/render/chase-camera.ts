import { MathUtils, type PerspectiveCamera, Vector3 } from 'three';
import { clamp, clamp01, damp, lerp, smoothstep, wrapAngle } from '../core/math.ts';
import type { Terrain } from '../core/terrain.ts';
import { CARS } from '../core/cars.ts';
import type { CameraMode, CarState } from '../core/types.ts';

/** How a surface shakes the camera: how hard, and how many bumps go by per metre. */
const RUMBLE: Readonly<Partial<Record<CarState['wheels'][0]['surface'], readonly [number, number]>>> = { kerb: [0.13, 0.42], gravel: [0.1, 0.33], verge: [0.09, 0.2], dirt: [0.035, 0.16] };
/** Bumps come no faster than this, rad/s: past it a camera only blurs. */
const RUMBLE_MOST = 74;
/** Nearest a turned camera comes to the middle of the car, times its size, m. */
const LOOK_NEAREST = 2.7;
const UP = new Vector3(0, 1, 0), STRAIGHT = { yaw: 0, pitch: 0 } as const;

interface Pose { x: number; y: number; z: number; yaw: number; pitch: number; roll: number }

/** Follows the car like an operator would: a little late, wider with speed, never inside scenery. */
export class ChaseCamera {
  readonly camera: PerspectiveCamera;
  terrain: Terrain | null = null;
  private heading = 0; private distance = 6; private height = 2; private fov = 60; private roll = 0; private y = 0; private swing = 0; private accel = 0; private lastSpeed = 0;
  private trauma = 0; private time = 0; private fresh = true; private rough = 0; private bumps = 0; private pace = 0.2; private lean = 0; private dirty = 0;
  shakeEnabled = true;
  /** 0..1: aims lower so the car sits higher, clear of thumbs and gauges on small touch screens. */
  lift = 0;
  private readonly look = new Vector3(); private readonly eye = new Vector3();

  constructor(camera: PerspectiveCamera) { this.camera = camera; }
  cut(): void { this.fresh = true; }
  hit(force: number): void { this.trauma = Math.min(1, this.trauma + force); }

  /** Race view. */
  follow(car: CarState, pose: Pose, mode: CameraMode, dt: number, lookBack: boolean, turned: { readonly yaw: number; readonly pitch: number } | null = null): void {
    const { yaw: around, pitch: tilt } = turned ?? STRAIGHT;
    const v = Math.hypot(car.vx, car.vz), fast = clamp01(v / 78), rush = clamp01((v - 80) / 34), step = Math.min(dt, 0.1); this.time += step;
    // Aim between the nose and the direction of travel, so a slide shows its angle.
    let aim = pose.yaw;
    if (v > 6 && car.speed > 0) { const travel = Math.atan2(-car.vx, -car.vz); aim += clamp(wrapAngle(travel - pose.yaw), -0.7, 0.7) * 0.52 * smoothstep(6, 18, v); }
    if (this.fresh) { this.heading = aim; this.y = pose.y; this.lastSpeed = car.speed; this.accel = 0; this.fov = 60; this.roll = 0; this.swing = 0; this.lean = 0; this.rough = 0; }
    this.heading += wrapAngle(aim - this.heading) * (1 - Math.exp(-step * lerp(5.2, 8.5, fast)));
    this.y = damp(this.y, pose.y, 16, step);
    const a = step > 0 ? clamp((car.speed - this.lastSpeed) / step, -30, 30) : 0; this.lastSpeed = car.speed;
    this.accel = damp(this.accel, a, 3.2, step);
    const cam = this.camera, boost = car.boosting ? 1 : 0, sling = car.sling ?? 0, { bonnet, cameraScale: size } = CARS[car.car].shape;

    if (mode === 'bonnet' && !lookBack) {
      const f = [-Math.sin(pose.yaw), -Math.cos(pose.yaw)] as const;
      // Just past the foot of the windscreen, so the bonnet fills the bottom of the frame.
      cam.position.set(pose.x - f[0] * bonnet[1], pose.y + bonnet[0] - Math.sin(pose.pitch) * bonnet[1], pose.z - f[1] * bonnet[1]);
      this.fov = damp(this.fov, 68 + 12 * fast + 2.5 * rush + 7 * boost + 2 * sling, 4, step);
      this.look.set(cam.position.x + f[0] * 10, cam.position.y + Math.tan(pose.pitch) * 10 - 0.9 - this.lift, cam.position.z + f[1] * 10);
      cam.up.set(0, 1, 0); cam.lookAt(this.look); cam.rotateZ(pose.roll * 0.8);
      if (around !== 0) cam.rotateOnWorldAxis(UP, around);
      if (tilt !== 0) cam.rotateX(-tilt);
    } else {
      const far = mode === 'far' ? 1 : 0, back = lookBack ? Math.PI : 0;
      this.distance = damp(this.fresh ? (6.1 + far * 2) * size : this.distance, 5.7 * size + far * 2.2 + 0.75 * fast + 0.4 * rush + clamp(this.accel * 0.028, -0.5, 0.55) + boost * 0.35 + sling * 0.25 - car.draft * 0.2, 5, step);
      this.height = 1.98 * size + far * 0.8 - 0.18 * fast;
      this.swing = damp(this.swing, clamp(car.steerAngle * 0.5, -0.2, 0.2) * fast, 3, step);
      // Weight on the camera too: it dips a little under braking and is left behind to the outside of a corner.
      this.lean = damp(this.lean, clamp(car.yawRate * v * 0.012, -0.24, 0.24), 3, step);
      const h = this.heading + back - this.swing * 0.35 + around; let dist = this.distance, high = this.height;
      if (tilt !== 0) { const pivot = 0.98 * size, r = Math.hypot(dist, high - pivot), a = Math.atan2(high - pivot, dist) + tilt; dist = r * Math.cos(a); high = pivot + r * Math.sin(a); }
      this.eye.set(pose.x + Math.sin(h) * dist + Math.cos(h) * this.lean, this.y + high, pose.z + Math.cos(h) * dist - Math.sin(h) * this.lean);
      this.keepClear(car.s);
      // Pressed against a wall there is no room beside the car, so the camera goes up and looks over it.
      if (around !== 0) { const near = LOOK_NEAREST * size, off = Math.hypot(this.eye.x - pose.x, this.eye.z - pose.z); if (off < near) this.eye.y = Math.max(this.eye.y, this.y + 0.98 * size + Math.sqrt(near * near - off * off)); }
      cam.position.copy(this.eye);
      const lead = (2.6 + 2.4 * fast) * (1 - smoothstep(0.1, 0.9, Math.abs(tilt))) * (0.35 + 0.65 * Math.max(0, Math.cos(around))); this.look.set(pose.x - Math.sin(h) * lead, this.y + 0.98 * size + far * 0.1 - this.lift + clamp(this.accel * 0.006, -0.1, 0.04), pose.z - Math.cos(h) * lead);
      this.fov = damp(this.fov, 57 + 15 * fast * fast + 4 * rush + 9 * boost + far * 2 + 2.5 * sling, 3.4, step);
      cam.up.set(0, 1, 0); cam.lookAt(this.look);
      this.roll = damp(this.roll, clamp(car.yawRate * 0.022 * fast, -0.035, 0.035), 4, step); cam.rotateZ(this.roll);
    }
    this.shake(step, fast, rush, car, boost);
    const fov = this.portrait(this.fov); if (Math.abs(cam.fov - fov) > 0.01) { cam.fov = fov; cam.updateProjectionMatrix(); }
    this.fresh = false;
  }

  /** On tall screens, hold the horizontal view instead of the vertical one. */
  private portrait(fov: number): number {
    const a = this.camera.aspect; if (a >= 1.25) return fov;
    const h = 2 * Math.atan(Math.tan(MathUtils.degToRad(fov) / 2) * 1.25); return clamp(MathUtils.radToDeg(2 * Math.atan(Math.tan(h / 2) / a)), fov, 98);
  }

  /** Stay above the ground, inside the tunnel, and on the road side of rock faces. */
  private keepClear(hint: number): void {
    const t = this.terrain; if (!t) return; const track = t.track, e = this.eye, p = track.project(e.x, e.z, hint, 24), wall = track.sample(p.d < 0 ? track.wallL : track.wallR, p.s), zone = track.zone[track.index(p.s)]!, closed = t.inTunnel(p.s, 2);
    const limit = wall + (closed ? -0.35 : zone === 'cliff' && p.d > 0 ? 0.4 : zone === 'village' || zone === 'market' || zone === 'stacks' ? 0.5 : zone === 'canyon' || zone === 'arch' ? -0.4 : zone === 'yard' ? 0.8 : 2.6);
    if (Math.abs(p.d) > limit) { const q = track.pointAt(p.s, Math.sign(p.d) * limit); e.x = q.x; e.z = q.z; }
    const road = track.surfaceHeight(p.s, clamp(p.d, -wall, wall)), ground = closed || Math.abs(p.d) <= wall + 0.6 ? road : Math.max(road, t.height(e.x, e.z));
    e.y = Math.max(e.y, ground + 0.75); if (closed) e.y = Math.min(e.y, road + 4.4);
  }

  private shake(dt: number, fast: number, rush: number, car: CarState, boost: number): void {
    this.trauma = Math.max(0, this.trauma - dt * 1.7); this.dirty = damp(this.dirty, (car.dirtyAir ?? 0) * fast * fast, 4, dt);
    if (!this.shakeEnabled) return;
    let rough = 0, wave = 0, left = 0;
    if (!car.airborne) for (let i = 0; i < car.wheels.length; i++) { const r = RUMBLE[car.wheels[i]!.surface]; if (r) { rough += r[0]; wave += r[0] * r[1]; left += i % 2 === 0 ? r[0] : -r[0]; } }
    // The pitch of the bumps follows the road and the speed; the strength comes and goes softly.
    if (rough > 0) this.pace = damp(this.pace, wave / rough, 10, dt);
    this.rough = damp(this.rough, rough * Math.min(1, fast * 3), rough > this.rough ? 22 : 9, dt);
    this.bumps = (this.bumps + dt * Math.min(RUMBLE_MOST, this.pace * fast * 78 * Math.PI * 2)) % (Math.PI * 200);
    const n = (f: number, p: number): number => Math.sin(this.time * f + p) * 0.6 + Math.sin(this.time * f * 1.73 + p * 2.1) * 0.4, cam = this.camera;
    // In the tow the air is still; right behind another car it is not.
    const k = this.trauma * this.trauma * 0.055 + (fast ** 3 * 0.0021 + rush * 0.0011) * (1 - 0.6 * car.draft) + boost * 0.0026, gusts = this.dirty * 0.0055;
    if (k > 1e-5) { cam.rotateX(n(41, 0.3) * k); cam.rotateY(n(37, 1.7) * k * 0.8); cam.rotateZ(n(29, 4.1) * k * 0.7); }
    if (gusts > 1e-5) { cam.rotateZ(n(11, 2.2) * gusts); cam.rotateY(n(8.3, 0.9) * gusts * 0.8); cam.rotateX(n(13, 5) * gusts * 0.5); }
    if (this.rough > 1e-4) { const b = Math.sin(this.bumps) * 0.7 + Math.sin(this.bumps * 1.62 + 1.3) * 0.3; cam.position.y += b * this.rough * 0.028; cam.rotateX(b * this.rough * 0.0085); cam.rotateZ(Math.sin(this.bumps * 0.5) * clamp(left, -0.2, 0.2) * 0.012); }
  }

  /** Slides the picture up by a share of its height, clear of what stands along the bottom: a sheet on a tall screen, the car pictures on a wide one. */
  rise(tall: number, wide = 0): void {
    const cam = this.camera, k = cam.aspect < 1 ? tall : wide;
    if (k > 0) cam.setViewOffset(cam.aspect * 1000, 1000, 0, 1000 * k, cam.aspect * 1000, 1000); else if (cam.view?.enabled) cam.clearViewOffset();
  }

  /** Slow showroom circle used behind the menu, or a close three-quarter view for the garage. */
  orbit(pose: Pose, time: number, dt: number, garage: boolean, size = 1): void {
    const cam = this.camera, wide = cam.aspect > 1.1; let a: number, r: number, h: number, side = 0;
    if (garage) { a = pose.yaw + 2.62 + Math.sin(time * 0.16) * 0.5; r = 6.4; h = 1.3; side = wide ? 0.75 : 0; }
    else { a = pose.yaw + 2.5 + Math.sin(time * 0.055) * 0.62; r = 7.2 + Math.sin(time * 0.08) * 0.6; h = 0.92 + 0.3 * Math.sin(time * 0.07 + 1); side = wide ? 1.0 : 0; }
    if (!wide) r *= 1.15;
    r *= size; h *= size ** 1.4; side *= size;
    this.eye.set(pose.x + Math.sin(a) * r, pose.y + h, pose.z + Math.cos(a) * r);
    // `side` slides the car to the right of the frame, leaving room for the menu.
    const rx = Math.cos(a), rz = -Math.sin(a); this.look.set(pose.x - rx * side, pose.y + (wide ? 0.62 : 1.15) * size, pose.z - rz * side);
    const k = this.fresh ? 1 : 1 - Math.exp(-dt * 3.2);
    cam.position.lerp(this.eye, k); cam.up.set(0, 1, 0);
    cam.lookAt(this.look); const fov = this.portrait(garage ? 40 : 38); cam.fov = lerp(cam.fov, fov, k); cam.updateProjectionMatrix(); this.fresh = false;
  }

  /** Fly-past before the start, `f` from 0 to 1. Ends where the chase view begins. */
  intro(pose: Pose, f: number, size = 1): void {
    const e = f * f * (3 - 2 * f), a = pose.yaw + lerp(2.35, 0, e), r = lerp(4.4, 6.1, e) * size, h = lerp(0.65, 1.98, e) * size, cam = this.camera;
    cam.position.set(pose.x + Math.sin(a) * r, pose.y + h, pose.z + Math.cos(a) * r); const lead = 2.6 * e;
    cam.up.set(0, 1, 0); cam.lookAt(pose.x - Math.sin(pose.yaw) * lead, pose.y + lerp(0.6, 0.98, e) * size, pose.z - Math.cos(pose.yaw) * lead);
    const fov = this.portrait(lerp(44, 57, e)); cam.fov = fov; cam.updateProjectionMatrix(); this.fresh = true;
  }

  /** After the flag: circle the car as it rolls on. */
  victory(pose: Pose, time: number, dt: number, size = 1): void { this.orbit({ ...pose, yaw: pose.yaw + time * 0.32 }, 0, dt * 0.8, false, size); }
}
