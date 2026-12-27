import { clamp, clamp01 } from '../core/math.ts';

/** Pure maths for analogue inputs: stick and trigger shaping, touch and tilt steering, menu repeat. */

export const STICK_DEAD_ZONE = 0.14;
export const STICK_CURVE = 1.6;
export const TRIGGER_DEAD_ZONE = 0.05;

/** Radial-ish dead zone on one axis, rescaled so the output still reaches 1, then a response curve. */
export function shapeAxis(v: number, dead = STICK_DEAD_ZONE, curve = STICK_CURVE): number {
  if (!Number.isFinite(v)) return 0;
  const a = Math.abs(v);
  if (a <= dead) return 0;
  const t = clamp01((a - dead) / (1 - dead));
  return Math.sign(v) * Math.pow(t, curve);
}

export function shapeTrigger(v: number, dead = TRIGGER_DEAD_ZONE): number {
  if (!Number.isFinite(v) || v <= dead) return 0;
  return clamp01((v - dead) / (1 - dead));
}

/**
 * Touch steering pad: one wide strip split into a left and a right zone.
 * Resting a thumb anywhere in the outer part of a zone is full lock, sliding
 * towards the middle eases off, and the centre is a small dead band.
 */
export const TOUCH_CENTRE_DEAD = 0.08;
export const TOUCH_FULL_LOCK = 0.6;

export function touchSteer(x: number, left: number, width: number): number {
  if (!(width > 0)) return 0;
  const v = clamp(((x - left) / width) * 2 - 1, -1, 1);
  const a = Math.abs(v);
  if (a <= TOUCH_CENTRE_DEAD) return 0;
  return Math.sign(v) * clamp01((a - TOUCH_CENTRE_DEAD) / (TOUCH_FULL_LOCK - TOUCH_CENTRE_DEAD));
}

export const TILT_FULL_LOCK_DEG = 28;
export const TILT_DEAD_DEG = 2;

/**
 * Steering from device orientation, holding the phone like a wheel.
 * World "up" in device axes is (-sin g cos b, sin b, cos b cos g) for beta b and gamma g.
 * Rotating it into screen axes by the screen orientation angle gives the wheel angle,
 * which is independent of how far the phone is tipped back.
 * Returns the wheel angle in degrees, positive when turned clockwise (right),
 * or null when the phone lies too flat to tell.
 */
export function tiltAngle(betaDeg: number, gammaDeg: number, screenAngleDeg: number): number | null {
  if (!Number.isFinite(betaDeg) || !Number.isFinite(gammaDeg)) return null;
  const r = Math.PI / 180;
  const b = betaDeg * r, g = gammaDeg * r, th = (Number.isFinite(screenAngleDeg) ? screenAngleDeg : 0) * r;
  const ux = -Math.sin(g) * Math.cos(b), uy = Math.sin(b);
  const sx = ux * Math.cos(th) - uy * Math.sin(th);
  const sy = ux * Math.sin(th) + uy * Math.cos(th);
  if (Math.hypot(sx, sy) < 0.2) return null;
  return Math.atan2(-sx, sy) / r;
}

/** Wheel angle (minus the player's chosen centre) to steer, -1..1. */
export function tiltSteer(angleDeg: number | null, centreDeg = 0): number {
  if (angleDeg === null) return 0;
  let deg = angleDeg - centreDeg;
  deg = ((deg + 540) % 360) - 180;
  const a = Math.abs(deg);
  if (a <= TILT_DEAD_DEG) return 0;
  return Math.sign(deg) * clamp01((a - TILT_DEAD_DEG) / (TILT_FULL_LOCK_DEG - TILT_DEAD_DEG));
}

/** Held-direction repeat for menus: first step at once, then after a delay, then at a steady rate. */
export const REPEAT_DELAY = 0.42;
export const REPEAT_RATE = 0.11;

export class Repeater {
  private held: string | null = null;
  private next = 0;
  private hushed = false;

  /** Feed the currently held direction (or null) and the time in seconds; returns a direction to emit. */
  update(dir: string | null, now: number): string | null {
    if (this.hushed) {
      this.held ??= dir;
      if (dir !== null && dir === this.held) return null;
      this.hushed = false;
    }
    if (dir !== this.held) {
      this.held = dir;
      if (dir === null) return null;
      this.next = now + REPEAT_DELAY;
      return dir;
    }
    if (dir !== null && now >= this.next) {
      this.next = Math.max(this.next + REPEAT_RATE, now + REPEAT_RATE * 0.5);
      return dir;
    }
    return null;
  }

  clear(): void { this.held = null; }
  /** Whatever is held now stays silent until it is let go or turned another way. */
  hush(): void { this.held = null; this.hushed = true; }
}

/** Direction of a stick or D-pad for menus, with a firm threshold so a resting stick never scrolls. */
export function menuDirection(x: number, y: number, threshold = 0.55): 'up' | 'down' | 'left' | 'right' | null {
  const ax = Math.abs(x), ay = Math.abs(y);
  if (Math.max(ax, ay) < threshold) return null;
  if (ax > ay) return x < 0 ? 'left' : 'right';
  return y < 0 ? 'up' : 'down';
}
