import { clamp } from '../core/math.ts';
import type { Track } from '../core/track.ts';
import type { SimCar } from './sim-car.ts';

/**
 * Barriers are a limit on lateral offset, so a car can never pass through one:
 * every step each corner of the car is pushed fully back inside and the
 * velocity at that corner gets an impulse with restitution and friction.
 * Car-to-car contact uses oriented boxes (separating axis test).
 */

export interface Contact {
  car: SimCar; other: SimCar | null; force: number; x: number; y: number; z: number; scrape: boolean;
}
export type ContactSink = (c: Contact) => void;

const WALL_RESTITUTION = 0.2;
const WALL_FRICTION = 0.32;
const CAR_RESTITUTION = 0.25;
const CAR_FRICTION = 0.12;
/** Share of the angular response kept in car-to-car hits (mild spin). */
const CAR_ANGULAR = 0.25;
/** Largest yaw-rate change one contact can cause, rad/s. */
const MAX_SPIN_KICK = 0.7;
const WALL_ANGULAR = 0.7;
/** Corners closer than this to a barrier are projected exactly. */
const NEAR_WALL = 3.2;
/** Corner signs: forward, right. */
const CORNERS: readonly (readonly [number, number])[] = [[1, -1], [1, 1], [-1, -1], [-1, 1]];

/** Apply impulse (jx, jz) at world offset (rx, rz) from the CG. */
function applyImpulse(c: SimCar, jx: number, jz: number, rx: number, rz: number, angular: number): void {
  const p = c.phys;
  p.vx += jx / p.v.mass;
  p.vz += jz / p.v.mass;
  p.yawRate += clamp(((jx * rz - jz * rx) / p.v.yawInertia) * angular, -MAX_SPIN_KICK, MAX_SPIN_KICK);
}

/** Velocity of the body point at offset (rx, rz) from the CG. */
const pointVx = (c: SimCar, rz: number): number => c.phys.vx + c.phys.yawRate * rz;
const pointVz = (c: SimCar, rx: number): number => c.phys.vz - c.phys.yawRate * rx;

/** Resolve one penetrating corner against a wall with inward normal (nx, nz). */
function wallImpulse(c: SimCar, rx: number, rz: number, nx: number, nz: number): { vn: number; vt: number } {
  const V = c.phys.v, vx = pointVx(c, rz), vz = pointVz(c, rx);
  const vn = vx * nx + vz * nz;
  const tx = -nz, tz = nx;
  const vt = vx * tx + vz * tz;
  if (vn >= 0) return { vn: 0, vt };
  const rn = nx * rz - nz * rx, rt = tx * rz - tz * rx;
  const kn = 1 / V.mass + (rn * rn * WALL_ANGULAR) / V.yawInertia;
  const kt = 1 / V.mass + (rt * rt * WALL_ANGULAR) / V.yawInertia;
  const jn = (-(1 + WALL_RESTITUTION) * vn) / kn;
  const jt = clamp(-vt / kt, -WALL_FRICTION * jn, WALL_FRICTION * jn);
  applyImpulse(c, nx * jn + tx * jt, nz * jn + tz * jt, rx, rz, WALL_ANGULAR);
  return { vn: -vn, vt };
}

/**
 * Keep all four corners inside the barriers. car.s / car.d must be current.
 * Returns the largest push applied (metres).
 */
export function collideWalls(c: SimCar, track: Track, sink: ContactSink): number {
  const car = c.state, p = c.phys, V = p.v;
  let pushed = 0;
  for (let pass = 0; pass < 2; pass++) {
    const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw), rx = -fz, rz = fx;
    const cx = p.cx + fx * V.centreAhead, cz = p.cz + fz * V.centreAhead;
    let worst = 0, wi = -1, wSide = 0, wS = 0;
    for (let i = 0; i < 4; i++) {
      const a = CORNERS[i]![0] * V.halfLength, b = CORNERS[i]![1] * V.halfWidth;
      const x = cx + fx * a + rx * b, z = cz + fz * a + rz * b;
      const pr = track.project(x, z, car.s, 12);
      const left = track.sample(track.wallL, pr.s), right = track.sample(track.wallR, pr.s);
      const over = pr.d > 0 ? pr.d - right : -left - pr.d;
      if (over > worst) { worst = over; wi = i; wSide = pr.d > 0 ? 1 : -1; wS = pr.s; }
      if (!hasDivider(track, pr.s)) continue;
      // The wall in the middle keeps a car on the side it is on.
      const side = car.d >= 0 ? 1 : -1, across = track.def.divider!.half - pr.d * side;
      if (across > worst) { worst = across; wi = i; wSide = -side; wS = pr.s; }
    }
    if (wi < 0) break;
    const a = CORNERS[wi]![0] * V.halfLength, b = CORNERS[wi]![1] * V.halfWidth;
    let tx = track.sample(track.tx, wS), tz = track.sample(track.tz, wS);
    const tl = Math.hypot(tx, tz) || 1;
    tx /= tl; tz /= tl;
    // Inward normal: against the side that was hit.
    const nx = tz * wSide, nz = -tx * wSide;
    p.cx += nx * (worst + 0.002); p.cz += nz * (worst + 0.002);
    pushed = Math.max(pushed, worst);
    const ox = fx * (a + V.centreAhead) + rx * b, oz = fz * (a + V.centreAhead) + rz * b;
    const hit = wallImpulse(c, ox, oz, nx, nz);
    car.d -= wSide * worst;
    if (hit.vn > 0 || pass === 0) {
      sink({ car: c, other: null, force: hit.vn, x: p.cx + ox, y: car.y + 0.4, z: p.cz + oz, scrape: hit.vn < 3 || (hit.vn < 6 && Math.abs(hit.vt) > 2.5 * hit.vn) });
    }
  }
  return pushed;
}

/** Cheap check: is any corner within NEAR_WALL of a barrier? */
const hasDivider = (track: Track, s: number): boolean => {
  const w = track.def.divider; return w !== undefined && (w.from <= w.to ? s >= w.from && s <= w.to : s >= w.from || s <= w.to);
};
export function nearWall(c: SimCar, track: Track): boolean {
  const car = c.state;
  const reach = c.phys.v.halfLength + NEAR_WALL;
  if (hasDivider(track, car.s) && Math.abs(car.d) - reach < track.def.divider!.half) return true;
  return car.d + reach > track.sample(track.wallR, car.s) || car.d - reach < -track.sample(track.wallL, car.s);
}

interface Box { hl: number; hw: number; cx: number; cz: number; fx: number; fz: number; rx: number; rz: number }
const boxA: Box = { hl: 0, hw: 0, cx: 0, cz: 0, fx: 0, fz: 0, rx: 0, rz: 0 };
const boxB: Box = { hl: 0, hw: 0, cx: 0, cz: 0, fx: 0, fz: 0, rx: 0, rz: 0 };

function toBox(c: SimCar, out: Box): Box {
  const p = c.phys;
  out.hl = p.v.halfLength; out.hw = p.v.halfWidth;
  out.fx = -Math.sin(p.yaw); out.fz = -Math.cos(p.yaw);
  out.rx = -out.fz; out.rz = out.fx;
  out.cx = p.cx + out.fx * p.v.centreAhead; out.cz = p.cz + out.fz * p.v.centreAhead;
  return out;
}

const radiusOn = (b: Box, ax: number, az: number): number =>
  b.hl * Math.abs(b.fx * ax + b.fz * az) + b.hw * Math.abs(b.rx * ax + b.rz * az);

/** Deepest corner of box `b` along direction (nx, nz) (most negative). */
function supportCorner(b: Box, nx: number, nz: number, out: { x: number; z: number }): void {
  let best = Infinity;
  for (const [sa, sw] of CORNERS) {
    const a = sa * b.hl, w = sw * b.hw;
    const x = b.cx + b.fx * a + b.rx * w, z = b.cz + b.fz * a + b.rz * w;
    const d = x * nx + z * nz;
    if (d < best) { best = d; out.x = x; out.z = z; }
  }
}
const corner = { x: 0, z: 0 };

/** Oriented-box contact between two cars. Returns true when they touched. */
export function collideCars(c1: SimCar, c2: SimCar, sink: ContactSink): boolean {
  const dx0 = c2.phys.cx - c1.phys.cx, dz0 = c2.phys.cz - c1.phys.cz;
  const V1 = c1.phys.v, V2 = c2.phys.v, reach = Math.hypot(V1.halfLength, V1.halfWidth) + Math.hypot(V2.halfLength, V2.halfWidth);
  if (dx0 * dx0 + dz0 * dz0 > reach * reach) return false;
  const a = toBox(c1, boxA), b = toBox(c2, boxB);
  const dx = b.cx - a.cx, dz = b.cz - a.cz;
  let minO = Infinity, nx = 0, nz = 0, fromA = true;
  const axes = [a.fx, a.fz, a.rx, a.rz, b.fx, b.fz, b.rx, b.rz];
  for (let k = 0; k < 4; k++) {
    const ax = axes[k * 2]!, az = axes[k * 2 + 1]!;
    const dist = dx * ax + dz * az;
    const o = radiusOn(a, ax, az) + radiusOn(b, ax, az) - Math.abs(dist);
    if (o <= 0) return false;
    if (o < minO) { minO = o; const sg = dist < 0 ? -1 : 1; nx = ax * sg; nz = az * sg; fromA = k < 2; }
  }
  // Normal points from car 1 to car 2. Contact: deepest corner of the other box.
  if (fromA) supportCorner(b, nx, nz, corner);
  else supportCorner(a, -nx, -nz, corner);
  // The heavier car gives way less.
  const apart = Math.max(0, minO - 0.005), p1 = (apart * V2.mass) / (V1.mass + V2.mass), p2 = apart - p1;
  c1.phys.cx -= nx * p1; c1.phys.cz -= nz * p1;
  c2.phys.cx += nx * p2; c2.phys.cz += nz * p2;

  const r1x = corner.x - c1.phys.cx, r1z = corner.z - c1.phys.cz;
  const r2x = corner.x - c2.phys.cx, r2z = corner.z - c2.phys.cz;
  const rvx = pointVx(c2, r2z) - pointVx(c1, r1z), rvz = pointVz(c2, r2x) - pointVz(c1, r1x);
  const vn = rvx * nx + rvz * nz;
  if (vn < 0) {
    const rn1 = nx * r1z - nz * r1x, rn2 = nx * r2z - nz * r2x;
    const k = 1 / V1.mass + 1 / V2.mass + (rn1 * rn1 * CAR_ANGULAR) / V1.yawInertia + (rn2 * rn2 * CAR_ANGULAR) / V2.yawInertia;
    const jn = (-(1 + CAR_RESTITUTION) * vn) / k;
    const tx = -nz, tz = nx;
    const vt = rvx * tx + rvz * tz;
    const jt = clamp((-vt / k) * 0.5, -CAR_FRICTION * jn, CAR_FRICTION * jn);
    const jx = nx * jn + tx * jt, jz = nz * jn + tz * jt;
    applyImpulse(c2, jx, jz, r2x, r2z, CAR_ANGULAR);
    applyImpulse(c1, -jx, -jz, r1x, r1z, CAR_ANGULAR);
  }
  const force = Math.max(0, -vn);
  const y = (c1.state.y + c2.state.y) / 2 + 0.45;
  const scrape = force < 2.5;
  sink({ car: c1, other: c2, force, x: corner.x, y, z: corner.z, scrape });
  return true;
}
