import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../src/core/math.ts';
import { Bench, input } from '../src/sim/bench.ts';
import { physIsFinite } from '../src/sim/sim-car.ts';
import { track } from './helpers.ts';

const kmh = (v: number): number => v * 3.6;

describe('vehicle on a flat road', () => {
  it('sits perfectly still at rest, with no jitter', () => {
    const b = new Bench();
    b.run(input({}), 1);
    const { x, y, z, yaw } = b.car.state;
    let drift = 0;
    b.run(input({}), 5, (k) => {
      const s = k.car.state;
      drift = Math.max(drift, Math.abs(s.x - x), Math.abs(s.y - y), Math.abs(s.z - z), Math.abs(s.yaw - yaw));
      return false;
    });
    expect(drift).toBeLessThan(1e-6);
    expect(Math.abs(b.car.state.pitch)).toBeLessThan(1e-3);
    for (const w of b.car.state.wheels) expect(Math.abs(w.travel)).toBeLessThan(0.01);
  });

  it('reaches 100 km/h in about 3 s without spinning from the line', () => {
    const b = new Bench();
    let maxSlip = 0;
    const t = b.run(input({ throttle: 1 }), 6, (k) => {
      maxSlip = Math.max(maxSlip, Math.abs(k.car.phys.bodySlip));
      return kmh(k.car.state.speed) >= 100;
    });
    expect(t).toBeGreaterThan(2.6);
    expect(t).toBeLessThan(3.4);
    expect(maxSlip).toBeLessThan(0.05);
  });

  it('tops out near 290 km/h, and near 320 km/h on boost', () => {
    const top = (boost: boolean): number => {
      const b = new Bench(undefined, 0, 0, 75);
      let best = 0;
      b.run((k) => { if (boost) k.car.state.boost = 1; return input({ throttle: 1, boost }); }, 60, (k) => {
        best = Math.max(best, k.car.state.speed);
        return false;
      });
      return kmh(best);
    };
    const plain = top(false), boosted = top(true);
    expect(plain).toBeGreaterThan(280);
    expect(plain).toBeLessThan(300);
    expect(boosted).toBeGreaterThan(310);
    expect(boosted).toBeLessThan(335);
  });

  it('brakes at about 1.6 g', () => {
    const b = new Bench(undefined, 0, 0, 100 / 3.6);
    const s0 = b.car.state.s;
    const t = b.run(input({ brake: 1 }), 5, (k) => k.car.state.speed < 0.2);
    const dist = b.car.state.s - s0;
    const g = 100 / 3.6 / t / 9.81;
    expect(g).toBeGreaterThan(1.45);
    expect(g).toBeLessThan(1.85);
    expect(dist).toBeGreaterThan(21);
    expect(dist).toBeLessThan(30);
  });

  it('reverses when the brake is held at a standstill, and throttle brakes while rolling back', () => {
    const b = new Bench();
    b.run(input({ brake: 1 }), 2);
    expect(b.car.state.gear).toBe(-1);
    expect(b.car.state.speed).toBeLessThan(-2);
    b.run(input({ throttle: 1 }), 1.5);
    expect(b.car.state.speed).toBeGreaterThan(-0.5);
  });

  it('stays stable with full lock at speed, braking or not', () => {
    for (const v of [15, 30, 50, 70]) {
      for (const brake of [0, 0.5, 1]) {
        const b = new Bench(undefined, 0, 0, v);
        let maxSlip = 0;
        b.run(input({ steer: 1, brake }), 3, (k) => { maxSlip = Math.max(maxSlip, Math.abs(k.car.phys.bodySlip)); return false; });
        expect(maxSlip, `v=${v} brake=${brake}`).toBeLessThan(0.65);
      }
    }
  });

  it('corners at 1.5-1.7 g at low speed and more with downforce', () => {
    const lat = (v: number): number => {
      const b = new Bench(undefined, 0, 0, v);
      let g = 0;
      b.run((k) => input({ steer: 1, throttle: k.car.state.speed < v ? 0.8 : 0.2 }), 6, (k) => {
        if (k.time > 3) g = Math.max(g, Math.abs(k.car.phys.ay) / 9.81);
        return false;
      });
      return g;
    };
    const slow = lat(22), fast = lat(55);
    expect(slow).toBeGreaterThan(1.4);
    expect(slow).toBeLessThan(1.8);
    expect(fast).toBeGreaterThan(slow);
  });

  it('holds a handbrake drift on the throttle and recovers when straightened', () => {
    const b = new Bench(undefined, 0, 0, 25);
    b.run(input({ steer: 1, handbrake: true, throttle: 0.3 }), 0.35);
    let held = 0, maxBeta = 0;
    b.run((k) => {
      const e = Math.abs(k.car.phys.rearSlip) - 0.45;
      return input({ steer: Math.max(-1, Math.min(1, -e * 5)), throttle: 1 });
    }, 3, (k) => {
      if (Math.abs(k.car.phys.rearSlip) > 0.25) held += 1 / 120;
      maxBeta = Math.max(maxBeta, Math.abs(k.car.phys.bodySlip));
      return false;
    });
    expect(held).toBeGreaterThan(2);
    expect(maxBeta).toBeLessThan(0.9);
    expect(b.car.state.speed).toBeGreaterThan(15);
    const t = b.run(input({ throttle: 0.4 }), 4, (k) => Math.abs(k.car.phys.rearSlip) < 0.06 && Math.abs(k.car.state.yawRate) < 0.15);
    expect(t).toBeLessThan(2);
  });

  it('shows squat, dive and roll', () => {
    const b = new Bench();
    let squat = 0, dive = 0, roll = 0;
    b.run(input({ throttle: 1 }), 1.5, (k) => { squat = Math.max(squat, k.car.state.pitch); return false; });
    b.run(input({ throttle: 1 }), 2);
    b.run(input({ brake: 1 }), 1, (k) => { dive = Math.min(dive, k.car.state.pitch); return false; });
    const c = new Bench(undefined, 0, 0, 30);
    c.run(input({ steer: 0.6, throttle: 0.4 }), 3, (k) => { roll = Math.max(roll, k.car.state.roll); return false; });
    expect(squat).toBeGreaterThan(0.01);
    expect(dive).toBeLessThan(-0.02);
    expect(roll).toBeGreaterThan(0.02); // right turn rolls toward the left: right side up
    for (const w of c.car.state.wheels) expect(Math.abs(w.travel)).toBeLessThanOrEqual(0.09);
  });
});

describe('vehicle on the circuit', () => {
  it('matches the road slope and bank at rest', () => {
    for (const s of [900, 1400, 2500]) {
      const b = new Bench(track, s, 0, 0);
      b.run(input({}), 1.5);
      const grade = (track.surfaceHeight(s + 1, 0) - track.surfaceHeight(s - 1, 0)) / 2;
      expect(Math.abs(b.car.state.pitch - Math.atan(grade))).toBeLessThan(0.01);
      expect(Math.abs(b.car.state.roll - track.sample(track.bank, s))).toBeLessThan(0.01);
      expect(Math.abs(b.car.state.speed)).toBeLessThan(1e-6);
    }
  });

  it('never produces NaN under random inputs', () => {
    const rnd = mulberry32(42);
    for (let run = 0; run < 6; run++) {
      const b = new Bench(track, rnd() * track.length, (rnd() - 0.5) * 8, rnd() * 70, run);
      let inp = input({});
      for (let i = 0; i < 1200; i++) {
        if (i % 20 === 0) {
          inp = input({ steer: rnd() * 2 - 1, throttle: rnd() < 0.6 ? 1 : rnd(), brake: rnd() < 0.2 ? rnd() : 0, handbrake: rnd() < 0.15, boost: rnd() < 0.2 });
          if (rnd() < 0.05) b.car.state.boost = 1;
        }
        b.step(inp);
        expect(physIsFinite(b.car.phys)).toBe(true);
      }
      const s = b.car.state;
      for (const v of [s.x, s.y, s.z, s.yaw, s.pitch, s.roll, s.vx, s.vz, s.rpm, s.s, s.d]) expect(Number.isFinite(v)).toBe(true);
      expect(Math.abs(s.roll)).toBeLessThan(0.3);
      expect(Math.abs(s.pitch)).toBeLessThan(0.3);
    }
  });
});
