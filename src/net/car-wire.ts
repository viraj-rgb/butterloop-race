import { clamp, wrapAngle } from '../core/math.ts';

/**
 * One car at one moment, as sent between players about ten times a second: 48 bytes.
 * The pedals travel along with the movement, so the receiving side can drive the car on with real physics.
 */
export const CAR_BYTES = 48;
export interface CarShot {
  /** Id of the player. The server writes it, whatever the sender claims. */
  from: number;
  /** Race clock of the sender, seconds. */
  clock: number;
  x: number; y: number; z: number; vx: number; vy: number; vz: number; yaw: number; yawRate: number;
  steer: number; throttle: number; brake: number; handbrake: boolean; boosting: boolean; finished: boolean;
  boost: number; lap: number; raw: number; score: number;
}

const i16 = (v: number, scale: number): number => clamp(Math.round(v * scale), -32767, 32767);
const u8 = (v: number): number => clamp(Math.round(v * 255), 0, 255);

export function packCar(c: CarShot): ArrayBuffer {
  const b = new ArrayBuffer(CAR_BYTES), d = new DataView(b);
  d.setUint8(0, c.from); d.setUint8(1, (c.handbrake ? 1 : 0) | (c.boosting ? 2 : 0) | (c.finished ? 4 : 0)); d.setUint8(2, clamp(c.lap, 0, 255)); d.setUint8(3, u8(c.boost));
  d.setFloat32(4, c.clock); d.setFloat32(8, c.x); d.setFloat32(12, c.y); d.setFloat32(16, c.z); d.setFloat32(20, c.raw);
  d.setInt16(24, i16(c.vx, 200)); d.setInt16(26, i16(c.vy, 200)); d.setInt16(28, i16(c.vz, 200)); d.setInt16(30, i16(wrapAngle(c.yaw), 10000)); d.setInt16(32, i16(c.yawRate, 2000));
  d.setInt8(34, clamp(Math.round(c.steer * 127), -127, 127)); d.setUint8(35, u8(c.throttle)); d.setUint8(36, u8(c.brake)); d.setUint32(40, clamp(Math.round(c.score), 0, 4e9));
  return b;
}

/** Null for anything that is not a sane car: one broken sender must not break the others. */
export function unpackCar(b: ArrayBuffer): CarShot | null {
  if (b.byteLength !== CAR_BYTES) return null;
  const d = new DataView(b), f = d.getUint8(1);
  const c: CarShot = {
    from: d.getUint8(0), lap: d.getUint8(2), boost: d.getUint8(3) / 255, handbrake: (f & 1) > 0, boosting: (f & 2) > 0, finished: (f & 4) > 0,
    clock: d.getFloat32(4), x: d.getFloat32(8), y: d.getFloat32(12), z: d.getFloat32(16), raw: d.getFloat32(20),
    vx: d.getInt16(24) / 200, vy: d.getInt16(26) / 200, vz: d.getInt16(28) / 200, yaw: d.getInt16(30) / 10000, yawRate: d.getInt16(32) / 2000,
    steer: d.getInt8(34) / 127, throttle: d.getUint8(35) / 255, brake: d.getUint8(36) / 255, score: d.getUint32(40),
  };
  for (const v of [c.clock, c.x, c.y, c.z, c.raw]) if (!Number.isFinite(v) || Math.abs(v) > 1e6) return null;
  return c;
}
