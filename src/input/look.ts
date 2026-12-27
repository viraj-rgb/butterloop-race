import { clamp, damp, smoothstep, wrapAngle } from '../core/math.ts';
import type { CameraMode } from '../core/types.ts';

/**
 * Looking around: hold the right mouse button and move, or use the right stick. The view swings round the car, or
 * turns the driver's head in the bonnet camera, and comes back by itself a moment after it is let go.
 */

/** Added to the camera: yaw positive to the left, pitch positive tips the view down (a chase camera then rises). */
export interface Look { readonly yaw: number; readonly pitch: number }

interface Limits { readonly yaw: number; readonly down: number; readonly up: number }
/** A chase camera goes all the way round but not under the road or over the top; a head turns only so far. */
export const LOOK_LIMITS: Readonly<Record<CameraMode, Limits>> = {
  chase: { yaw: Infinity, down: 0.95, up: 0.16 }, far: { yaw: Infinity, down: 0.95, up: 0.2 }, bonnet: { yaw: 1.8, down: 0.42, up: 0.6 },
};
const PER_PIXEL = 0.0032, STICK_YAW = 3, STICK_PITCH = 1.5;
/** One mouse report never turns further than this: some mice send a jump when the pointer is caught. */
const MOST_PIXELS = 180;
const FOLLOW = 24, WAIT = 0.6, RETURN = 6, RETURN_RAMP = 0.5, HOME = 0.0008;

export class LookState implements Look {
  yaw = 0; pitch = 0;
  private toYaw = 0; private toPitch = 0; private held = false; private idle = 0;

  get active(): boolean { return this.yaw !== 0 || this.pitch !== 0 || this.held; }

  hold(on: boolean): void { this.held = on; this.idle = 0; }

  /** Mouse movement in pixels. Only counts while held. */
  move(dx: number, dy: number): void {
    if (!this.held || !Number.isFinite(dx) || !Number.isFinite(dy)) return;
    this.toYaw -= clamp(dx, -MOST_PIXELS, MOST_PIXELS) * PER_PIXEL; this.toPitch += clamp(dy, -MOST_PIXELS, MOST_PIXELS) * PER_PIXEL * 0.8;
  }

  /** Once a frame, with the right stick (0, 0 at rest; right and down positive). */
  update(dt: number, mode: CameraMode, stickX = 0, stickY = 0): void {
    const step = clamp(dt, 0, 0.1), lim = LOOK_LIMITS[mode], stick = stickX !== 0 || stickY !== 0;
    this.toYaw -= stickX * STICK_YAW * step; this.toPitch += stickY * STICK_PITCH * step;
    this.idle = this.held || stick ? 0 : this.idle + step;
    if (this.idle > WAIT) {
      this.shorten(); const rate = RETURN * smoothstep(0, RETURN_RAMP, this.idle - WAIT);
      this.toYaw = damp(this.toYaw, 0, rate, step); this.toPitch = damp(this.toPitch, 0, rate, step);
    }
    this.toYaw = clamp(this.toYaw, -lim.yaw, lim.yaw); this.toPitch = clamp(this.toPitch, -lim.up, lim.down);
    this.yaw = damp(this.yaw, this.toYaw, FOLLOW, step); this.pitch = damp(this.pitch, this.toPitch, FOLLOW, step);
    if (this.idle > WAIT && Math.abs(this.yaw) < HOME && Math.abs(this.pitch) < HOME) this.reset();
  }

  /** Straight ahead at once. */
  reset(): void { this.yaw = this.pitch = this.toYaw = this.toPitch = 0; }

  /** After turns all the way round, go back the short way. */
  private shorten(): void { const by = wrapAngle(this.toYaw) - this.toYaw; this.toYaw += by; this.yaw += by; }
}

/**
 * The mouse half. The pointer is locked while the button is held, so it cannot leave the window; where that is refused
 * the page still hears a held button move, so looking works all the same.
 */
export class MouseLook {
  private on = false; private held = false; private locked = false;
  /** The browser still has a menu to open for this press: Windows opens it when the button comes up, even if the race is paused by then. */
  private menuDue = false;

  /** `escaped` is called when the player pressed Escape to free the pointer: the browser keeps that key to itself. */
  constructor(private readonly root: HTMLElement, private readonly state: LookState, private readonly escaped: () => void) {
    window.addEventListener('mousedown', this.down, { capture: true }); window.addEventListener('mouseup', this.up, { capture: true });
    window.addEventListener('mousemove', this.move, { capture: true, passive: true }); window.addEventListener('contextmenu', this.menu, { capture: true });
    window.addEventListener('blur', this.release); document.addEventListener('pointerlockchange', this.lockChange);
  }

  setRacing(on: boolean): void { this.on = on; if (!on) this.release(); }

  dispose(): void {
    this.release();
    window.removeEventListener('mousedown', this.down, { capture: true }); window.removeEventListener('mouseup', this.up, { capture: true });
    window.removeEventListener('mousemove', this.move, { capture: true }); window.removeEventListener('contextmenu', this.menu, { capture: true });
    window.removeEventListener('blur', this.release); document.removeEventListener('pointerlockchange', this.lockChange);
  }

  private readonly down = (e: MouseEvent): void => {
    this.menuDue = e.button === 2 && this.on; if (e.button !== 2 || !this.on) return;
    e.preventDefault(); this.held = true; this.state.hold(true); this.lock();
  };
  private readonly up = (e: MouseEvent): void => { if (e.button === 2) this.release(); };
  private readonly move = (e: MouseEvent): void => {
    if (!this.held) return;
    if ((e.buttons & 2) === 0) { this.release(); return; } // let go outside the window
    this.state.move(e.movementX, e.movementY);
  };
  private readonly menu = (e: MouseEvent): void => { if (this.on || this.held || this.menuDue) e.preventDefault(); this.menuDue = false; };

  private lock(): void {
    try { void Promise.resolve(this.root.requestPointerLock?.()).catch(() => undefined); } catch { /* looking works without it */ }
  }
  private readonly release = (): void => {
    if (this.held) { this.held = false; this.state.hold(false); }
    if (document.pointerLockElement === this.root) document.exitPointerLock();
  };
  private readonly lockChange = (): void => {
    const was = this.locked; this.locked = document.pointerLockElement === this.root;
    if (this.locked && !this.held) { this.release(); return; } // the lock came after the button was let go
    if (was && !this.locked && this.held) { this.release(); if (this.on && document.hasFocus()) this.escaped(); }
  };
}
