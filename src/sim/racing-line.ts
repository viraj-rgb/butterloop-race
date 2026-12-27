import { clamp, mod } from '../core/math.ts';
import { KERB_WIDTH, type Track } from '../core/track.ts';
import { maxDriveForce } from './powertrain.ts';
import { G, type VehicleSpec } from './specs.ts';

/**
 * Racing line by iterative curvature minimisation inside the road (using a
 * little of the kerbs), and a speed profile built from the car's real
 * capability: a lateral limit with downforce and bank, then forward
 * (acceleration) and backward (braking) passes on the friction circle.
 */

const EDGE_MARGIN = 0.3;
const KERB_USE = 0.55 * KERB_WIDTH;
const SPANS = [48, 24, 12, 6, 3, 2, 1];
const ITERATIONS = 60;

export interface LineBounds { lo: Float32Array; hi: Float32Array }

export function lineBounds(track: Track, halfWidth: number): LineBounds {
  const n = track.count, lo = new Float32Array(n), hi = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const h = track.half[i]! - EDGE_MARGIN - halfWidth;
    lo[i] = -(h + (track.kerbL[i]! > 0.5 ? KERB_USE : 0));
    hi[i] = h + (track.kerbR[i]! > 0.5 ? KERB_USE : 0);
  }
  return { lo, hi };
}

/** Lateral offset of the minimum-curvature line at every track sample. */
export function computeLine(track: Track, bounds: LineBounds): Float32Array {
  const n = track.count;
  const d = new Float32Array(n);
  const nx = new Float32Array(n), nz = new Float32Array(n);
  for (let i = 0; i < n; i++) { nx[i] = -track.tz[i]!; nz[i] = track.tx[i]!; }
  const px = (i: number): number => track.px[i]! + nx[i]! * d[i]!;
  const pz = (i: number): number => track.pz[i]! + nz[i]! * d[i]!;
  for (const span of SPANS) {
    for (let it = 0; it < ITERATIONS; it++) {
      for (let i = 0; i < n; i++) {
        const a = mod(i - span, n), b = mod(i + span, n);
        const tx = (px(a) + px(b)) / 2 - px(i), tz = (pz(a) + pz(b)) / 2 - pz(i);
        const nd = d[i]! + (tx * nx[i]! + tz * nz[i]!) * 0.8;
        d[i] = clamp(nd, bounds.lo[i]!, bounds.hi[i]!);
      }
    }
  }
  return d;
}

/** Signed curvature of the line (1/m, positive bending right) and the spacing between samples. */
export function lineGeometry(track: Track, d: Float32Array): { curvature: Float32Array; spacing: Float32Array } {
  const n = track.count;
  const x = new Float32Array(n), z = new Float32Array(n);
  for (let i = 0; i < n; i++) { x[i] = track.px[i]! - track.tz[i]! * d[i]!; z[i] = track.pz[i]! + track.tx[i]! * d[i]!; }
  const curvature = new Float32Array(n), spacing = new Float32Array(n);
  const k = 3;
  for (let i = 0; i < n; i++) {
    const a = mod(i - k, n), b = mod(i + k, n), j = (i + 1) % n;
    const ax = x[i]! - x[a]!, az = z[i]! - z[a]!, bx = x[b]! - x[i]!, bz = z[b]! - z[i]!;
    const cross = ax * bz - az * bx;
    const la = Math.hypot(ax, az), lb = Math.hypot(bx, bz), lc = Math.hypot(x[b]! - x[a]!, z[b]! - z[a]!);
    curvature[i] = (2 * cross) / Math.max(1e-6, la * lb * lc);
    spacing[i] = Math.hypot(x[j]! - x[i]!, z[j]! - z[i]!);
  }
  return { curvature, spacing };
}

export interface ProfileOptions {
  /** Share of the measured grip the driver uses (1 = the car's limit). */
  grip: number;
  /** Share of braking capability used. */
  braking: number;
  /** Cap on speed, m/s. */
  topSpeed: number;
  /** True for a driver who plans the straights with the boost burning. */
  boost?: boolean;
}

function lateralLimit(V: VehicleSpec, grip: number, k: number, bank: number, opt: ProfileOptions): number {
  const mu = V.capability.lateralMu * grip * opt.grip;
  const into = clamp(-Math.sign(k) * bank, -0.1, 0.1);
  const base = G * (mu + into);
  const aero = (mu * V.downforce) / V.mass;
  const ak = Math.abs(k);
  if (ak - aero <= 1e-6) return opt.topSpeed;
  return Math.min(opt.topSpeed, Math.sqrt(base / (ak - aero)));
}

/** Share of the usual grip a driver counts on where a ramp may have the car in the air or just landing. */
const LANDING_GRIP = 0.4, LANDING_ROOM = 34;

function landingGrip(track: Track): Float32Array {
  const g = new Float32Array(track.count).fill(1);
  for (const f of track.features) {
    if (f.kind === 'cars' && !track.parkedCars) continue;
    const from = f.s + f.up * 0.6, to = f.s + f.up + f.flat + f.down + LANDING_ROOM * Math.min(1, f.height / 1.5);
    for (let i = Math.floor(from / track.step); i <= to / track.step; i++) g[mod(i, track.count)] = LANDING_GRIP;
  }
  return g;
}

/** Target speed at every sample for a driver. */
export function speedProfile(track: Track, d: Float32Array, V: VehicleSpec, opt: ProfileOptions): Float32Array {
  const { lateralMu, brakeMu, tractionMu } = V.capability, surface = V.surfaceGrip[track.surface] * track.grip;
  const n = track.count, landing = landingGrip(track);
  const { curvature, spacing } = lineGeometry(track, d);
  const v = new Float32Array(n);
  const aLatMax = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    v[i] = lateralLimit(V, surface * landing[i]!, curvature[i]!, track.bank[i]!, opt);
    aLatMax[i] = landing[i]! * G * surface * lateralMu * opt.grip + (landing[i]! * surface * lateralMu * V.downforce * v[i]! * v[i]!) / V.mass;
  }
  const grade = (i: number): number => (track.py[(i + 1) % n]! - track.py[i]!) / track.step;
  const circle = (i: number, sp: number): number => {
    const used = (sp * sp * Math.abs(curvature[i]!)) / Math.max(1, aLatMax[i]!);
    return Math.sqrt(Math.max(0.05, 1 - used * used));
  };
  for (let pass = 0; pass < 2; pass++) {
    for (let k = 0; k < n; k++) {
      const i = mod(k, n), j = (i + 1) % n, sp = v[i]!;
      const thrust = opt.boost ? Math.min(V.boostMaxForce, V.boostPower / Math.max(sp, 1)) : 0;
      const power = (maxDriveForce(V, sp) + thrust - V.drag * sp * sp) / V.mass;
      const acc = Math.min(power, G * surface * tractionMu * circle(i, sp)) - G * grade(i);
      v[j] = Math.min(v[j]!, Math.sqrt(Math.max(1, sp * sp + 2 * spacing[i]! * acc)));
    }
    for (let k = n - 1; k >= 0; k--) {
      const i = mod(k, n), j = (i + 1) % n, sp = v[j]!;
      const brake = landing[i]! * (G * surface * brakeMu * opt.braking + (V.drag + V.downforce * surface * brakeMu) * sp * sp / V.mass) * circle(j, sp);
      const dec = brake + G * grade(i);
      v[i] = Math.min(v[i]!, Math.sqrt(Math.max(1, sp * sp + 2 * spacing[i]! * dec)));
    }
  }
  return v;
}
