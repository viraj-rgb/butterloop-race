import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { TRACK_DEFS } from '../src/core/maps/index.ts';
import { Terrain } from '../src/core/terrain.ts';
import { Track } from '../src/core/track.ts';
import type { CameraMode, CarState } from '../src/core/types.ts';
import { padLook } from '../src/input/gamepad.ts';
import { LOOK_LIMITS, LookState } from '../src/input/look.ts';
import { ChaseCamera } from '../src/render/chase-camera.ts';
import { DEFAULT_CONFIG, Simulation } from '../src/sim/simulation.ts';

const run = (l: LookState, seconds: number, mode: CameraMode = 'chase', x = 0, y = 0): void => { for (let t = 0; t < seconds; t += 1 / 60) l.update(1 / 60, mode, x, y); };

describe('looking around', () => {
  it('turns with the mouse only while the button is held', () => {
    const l = new LookState(); l.move(200, 0); run(l, 0.5); expect(l.active).toBe(false);
    l.hold(true); l.move(100, 50); run(l, 0.5); expect(l.yaw).toBeCloseTo(-0.32, 2); expect(l.pitch).toBeCloseTo(0.128, 2);
  });
  it('goes all the way round in the chase view and stops at its limits up and down', () => {
    const l = new LookState(); l.hold(true); for (let i = 0; i < 40; i++) { l.move(-150, 150); run(l, 0.05); }
    expect(l.yaw).toBeGreaterThan(Math.PI * 2); expect(l.pitch).toBeLessThanOrEqual(LOOK_LIMITS.chase.down); for (let i = 0; i < 40; i++) { l.move(0, -150); run(l, 0.05); } expect(l.pitch).toBeGreaterThanOrEqual(-LOOK_LIMITS.chase.up);
  });
  it('turns a head only as far as a neck allows', () => { const l = new LookState(); l.hold(true); for (let i = 0; i < 40; i++) { l.move(170, 170); run(l, 0.05, 'bonnet'); } expect(Math.abs(l.yaw)).toBeLessThanOrEqual(LOOK_LIMITS.bonnet.yaw); expect(l.pitch).toBeLessThanOrEqual(LOOK_LIMITS.bonnet.down); });
  it('waits a moment, then comes back softly, the short way, and rests at exactly nothing', () => {
    const l = new LookState(); l.hold(true); for (let i = 0; i < 12; i++) { l.move(-160, 0); run(l, 0.05); } run(l, 0.4); const far = l.yaw; expect(far).toBeGreaterThan(5.5); l.hold(false);
    run(l, 0.5); expect(l.yaw).toBeCloseTo(far, 1); let last = 0, jump = 0; run(l, 0.2); last = l.yaw; expect(Math.abs(last)).toBeLessThan(Math.PI);
    for (let i = 0; i < 180; i++) { l.update(1 / 60, 'chase'); jump = Math.max(jump, Math.abs(l.yaw - last)); last = l.yaw; }
    expect(jump).toBeLessThan(0.1); expect(l.yaw).toBe(0); expect(l.pitch).toBe(0); expect(l.active).toBe(false);
  });
  it('works from the right stick, but not from the pedals of a wheel', () => {
    const l = new LookState(); run(l, 0.5, 'chase', 1, 0); expect(l.yaw).toBeLessThan(-1); run(l, 4); expect(l.active).toBe(false);
    const pad = { buttons: [], axes: [0, 0, 1, -1] }; expect(padLook({ ...pad, mapping: 'standard' })).toEqual({ x: 1, y: -1 }); expect(padLook({ ...pad, mapping: '' })).toEqual({ x: 0, y: 0 });
  });
  it('survives nonsense from the mouse', () => { const l = new LookState(); l.hold(true); l.move(NaN, 1); l.move(9e9, Infinity); l.move(1e7, 0); run(l, 0.4); expect(Math.abs(l.yaw)).toBeLessThan(0.6); });
});

describe('the turned camera', () => {
  const rig = (map: keyof typeof TRACK_DEFS, s: number, d: number) => {
    const track = new Track(TRACK_DEFS[map]), terrain = new Terrain(track), sim = new Simulation(track, 1); sim.setup({ ...DEFAULT_CONFIG, map });
    const p = track.pointAt(s, d), car: CarState = { ...sim.state.player, x: p.x, y: track.surfaceHeight(s, d), z: p.z, s, d, yaw: Math.atan2(-p.tx, -p.tz), speed: 0, vx: 0, vz: 0 };
    const camera = new PerspectiveCamera(60, 16 / 9), chase = new ChaseCamera(camera); chase.terrain = terrain; chase.shakeEnabled = false; return { track, terrain, car, camera, chase };
  };
  const pose = (c: CarState) => ({ x: c.x, y: c.y, z: c.z, yaw: c.yaw, pitch: 0, roll: 0 });

  it('stays out of the ground, the walls, the tunnel roof and the car, wherever it is turned', () => {
    for (const [map, s, d] of [['dragon', 0, 0], ['dragon', 0, 6], ['mesa', 700, -6.5], ['docks', 300, 6], ['ring', 900, 0]] as const) {
      const { terrain, car, camera, chase } = rig(map, s, d), { tunnel } = terrain, places = tunnel.to > tunnel.from && map === 'dragon' ? [s, (tunnel.from + tunnel.to) / 2] : [s];
      for (const at of places) { const r = at === s ? { car, camera, chase, track: terrain.track } : rig(map, at, d);
        for (let yaw = -3; yaw <= 3; yaw += 0.5) for (const pitch of [-0.16, 0, 0.5, 0.95]) for (const mode of ['chase', 'far'] as const) {
          r.chase.cut(); r.chase.follow(r.car, pose(r.car), mode, 1 / 60, false, { yaw, pitch }); const e = r.camera.position, p = r.track.project(e.x, e.z, at, 30);
          expect(Number.isFinite(e.x + e.y + e.z)).toBe(true); expect(e.y - r.track.surfaceHeight(p.s, Math.max(-r.track.sample(r.track.wallL, p.s), Math.min(r.track.sample(r.track.wallR, p.s), p.d)))).toBeGreaterThan(0.6);
          expect(e.distanceTo(new Vector3(r.car.x, r.car.y + 1, r.car.z))).toBeGreaterThan(2.3); if (terrain.inTunnel(p.s, 0)) expect(e.y - r.track.surfaceHeight(p.s, 0)).toBeLessThan(5.2);
        } }
    }
  });
  it('shows the front of the car from half a turn away', () => {
    const { car, camera, chase } = rig('dragon', 0, 0); chase.cut(); chase.follow(car, pose(car), 'chase', 1 / 60, false, { yaw: Math.PI, pitch: 0 });
    const ahead = (camera.position.x - car.x) * -Math.sin(car.yaw) + (camera.position.z - car.z) * -Math.cos(car.yaw); expect(ahead).toBeGreaterThan(4);
  });
  it('is exactly the old view when nobody looks around', () => { const a = rig('dragon', 0, 0), b = rig('dragon', 0, 0); a.chase.follow(a.car, pose(a.car), 'chase', 1 / 60, false); b.chase.follow(b.car, pose(b.car), 'chase', 1 / 60, false, { yaw: 0, pitch: 0 }); expect(a.camera.position.toArray()).toEqual(b.camera.position.toArray()); });
});
