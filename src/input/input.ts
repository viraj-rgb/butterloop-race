import { clamp, clamp01, damp } from '../core/math.ts';
import type { CameraMode, ControlInput, Settings } from '../core/types.ts';
import { Repeater, tiltAngle, tiltSteer } from './analog.ts';
import { padCommands, padDrive, padLook, padMenuDirection, padShift, padStripBoost, PadUse } from './gamepad.ts';
import type { PadLike } from './gamepad.ts';
import { driveKey, emptyDriveKeys, isRepeatable, keyAction, keySteer, shiftKey, shouldPrevent } from './keymap.ts';
import type { DriveKeys, InputAction } from './keymap.ts';
import { type Look, LookState, MouseLook } from './look.ts';
import { TouchControls } from './touch.ts';

export type { InputAction } from './keymap.ts';
export type InputDevice = 'keyboard' | 'gamepad' | 'touch';

/** How long tilt may stay silent after permission before we give up on it. */
const TILT_TIMEOUT_MS = 1600;
const TILT_SMOOTHING = 16;
const PAD_POLL_MS = 16;

interface OrientationPermission { requestPermission?: () => Promise<'granted' | 'denied' | 'default'> }
interface Rumbler { playEffect?: (type: string, params: Record<string, number>) => Promise<unknown> }

const isEditable = (t: EventTarget | null): boolean =>
  t instanceof HTMLElement && (t.isContentEditable || t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement);

function prefersTouch(): boolean {
  try { return window.matchMedia('(hover: none) and (pointer: coarse)').matches; } catch { return false; }
}

/**
 * Keyboard, gamepad and touch, merged into one ControlInput for the simulation
 * and a stream of menu and command actions for everything else.
 */
export class InputManager {
  private _device: InputDevice = prefersTouch() ? 'touch' : 'keyboard';
  private racing = false;
  private staleKeys = false;
  /** On the drag strip some controls shift gears instead. */
  private strip = false;
  private shiftWish: -1 | 0 | 1 = 0;
  private keys: DriveKeys = emptyDriveKeys();
  private readonly actionCbs = new Set<(a: InputAction) => void>();
  private readonly deviceCbs = new Set<(d: InputDevice) => void>();
  private readonly touch: TouchControls;
  private readonly padPrev = new Map<number, boolean[]>();
  private readonly padRepeat = new Map<number, Repeater>();
  private readonly padUse = new PadUse();
  private padTimer = 0;
  private touchSteerMode: Settings['touchSteer'] = 'buttons';
  private tiltOn = false;
  private tiltRaw: number | null = null;
  private tiltSeen = false;
  private tiltCentre = 0;
  private tiltValue = 0;
  private tiltTimer = 0;
  private disposed = false;
  private readonly looking = new LookState();
  private readonly mouse: MouseLook;

  constructor(private readonly root: HTMLElement) {
    this.touch = new TouchControls((a) => this.emit(a), () => { this.tiltCentre = this.tiltRaw ?? 0; }, () => { if (this.strip) this.shiftWish = 1; });
    root.append(this.touch.el);
    this.mouse = new MouseLook(root, this.looking, () => this.emit('pause'));
    window.addEventListener('keydown', this.keydown, { capture: true });
    window.addEventListener('keyup', this.keyup, { capture: true });
    window.addEventListener('blur', this.clearHeld);
    document.addEventListener('visibilitychange', this.visibility);
    window.addEventListener('pointerdown', this.pointer, { capture: true, passive: true });
    window.addEventListener('gamepadconnected', this.padConnected);
    window.addEventListener('gamepaddisconnected', this.padDisconnected);
    this.startPadLoop();
  }

  get device(): InputDevice { return this._device; }

  onAction(cb: (a: InputAction) => void): () => void {
    this.actionCbs.add(cb);
    return () => { this.actionCbs.delete(cb); };
  }

  onDevice(cb: (d: InputDevice) => void): () => void {
    this.deviceCbs.add(cb);
    return () => { this.deviceCbs.delete(cb); };
  }

  /** Call once per frame while driving. Keys give a digital -1/0/1 steer; the sim smooths it. */
  sample(dt: number): ControlInput {
    const pads = this.pollPads();
    let padSteer = 0, padThrottle = 0, padBrake = 0, padHand = false, padBoost = false;
    for (const p of pads) {
      const d = padDrive(p);
      if (Math.abs(d.steer) > Math.abs(padSteer)) padSteer = d.steer;
      padThrottle = Math.max(padThrottle, d.throttle);
      padBrake = Math.max(padBrake, d.brake);
      padHand ||= d.handbrake;
      padBoost ||= this.strip ? padStripBoost(p) : d.boost;
    }
    const t = this.touch;
    let touchSteer = t.steer;
    if (this.tiltOn) {
      this.tiltValue = damp(this.tiltValue, tiltSteer(this.tiltRaw, this.tiltCentre), TILT_SMOOTHING, clamp(dt, 0, 0.1));
      touchSteer = this.tiltValue;
    }
    const k = this.keys;
    const ks = keySteer(k);
    const steer = ks !== 0 ? ks : Math.abs(padSteer) >= Math.abs(touchSteer) ? padSteer : touchSteer;
    const shift = this.shiftWish; this.shiftWish = 0;
    return {
      shift: this.strip ? shift : 0,
      steer: clamp(steer, -1, 1),
      throttle: clamp01(Math.max(k.throttle ? 1 : 0, padThrottle, t.throttle)),
      brake: clamp01(Math.max(k.brake ? 1 : 0, padBrake, t.brake)),
      handbrake: !this.strip && (k.handbrake || padHand || t.handbrake),
      boost: k.boost || padBoost || t.boost,
    };
  }

  /** Where the player looks, moved on by one frame. `mode` is null while the camera is not theirs. */
  look(dt: number, mode: CameraMode | null): Look | null {
    if (!mode) { this.looking.reset(); return null; }
    let x = 0, y = 0;
    for (const p of this.rawPads()) { const s = padLook(p); if (Math.abs(s.x) > Math.abs(x)) x = s.x; if (Math.abs(s.y) > Math.abs(y)) y = s.y; }
    this.looking.update(dt, mode, x, y);
    return this.looking.active ? this.looking : null;
  }

  /** Touch controls appear only on touch devices while racing; driving keys stop scrolling the page. */
  setRacing(on: boolean): void {
    const ended = this.racing && !on;
    this.racing = on;
    if (!on) this.clearHeld();
    // Steering held over the line must not walk through the results.
    if (ended) { this.staleKeys = true; for (const r of this.padRepeat.values()) r.hush(); }
    this.updateTouchVisibility();
    this.mouse.setRacing(on);
  }

  /** Drag racing: gears take the place of the handbrake. Call before setRacing. */
  setStrip(on: boolean, manual: boolean): void { this.strip = on; this.shiftWish = 0; this.touch.setStrip(on, manual); }

  setTouchSteer(mode: Settings['touchSteer']): void {
    this.touchSteerMode = mode;
    if (mode === 'buttons') { this.stopTilt(); return; }
    this.startTilt();
  }

  rumble(strength: number, ms: number): void {
    const s = clamp01(strength), dur = clamp(Math.round(ms), 0, 2000);
    if (s <= 0 || dur <= 0) return;
    if (this._device === 'gamepad') {
      for (const p of this.rawPads()) {
        const act = (p as unknown as { vibrationActuator?: Rumbler }).vibrationActuator;
        act?.playEffect?.('dual-rumble', { startDelay: 0, duration: dur, strongMagnitude: s, weakMagnitude: clamp01(s * 0.7 + 0.1) })
          ?.catch(() => undefined);
      }
    } else if (this._device === 'touch' && s > 0.45 && typeof navigator.vibrate === 'function') {
      try { navigator.vibrate(Math.min(dur, 120)); } catch { /* not allowed before a gesture */ }
    }
  }

  dispose(): void {
    this.disposed = true;
    window.clearInterval(this.padTimer);
    window.removeEventListener('keydown', this.keydown, { capture: true });
    window.removeEventListener('keyup', this.keyup, { capture: true });
    window.removeEventListener('blur', this.clearHeld);
    document.removeEventListener('visibilitychange', this.visibility);
    window.removeEventListener('pointerdown', this.pointer, { capture: true });
    window.removeEventListener('gamepadconnected', this.padConnected);
    window.removeEventListener('gamepaddisconnected', this.padDisconnected);
    this.stopTilt();
    this.touch.dispose();
    this.mouse.dispose();
    this.actionCbs.clear();
    this.deviceCbs.clear();
  }

  // Internals ---------------------------------------------------------------

  private emit(a: InputAction): void {
    for (const cb of [...this.actionCbs]) cb(a);
  }

  private setDevice(d: InputDevice): void {
    if (d === this._device) return;
    this._device = d;
    this.updateTouchVisibility();
    for (const cb of [...this.deviceCbs]) cb(d);
  }

  private updateTouchVisibility(): void {
    this.touch.setVisible(this.racing && this._device === 'touch');
    this.root.classList.toggle('dp-touch-racing', this.racing && this._device === 'touch');
  }

  private readonly keydown = (e: KeyboardEvent): void => {
    if (e.ctrlKey || e.metaKey || e.altKey || isEditable(e.target)) return;
    this.setDevice('keyboard');
    if (shouldPrevent(e.code, this.racing)) e.preventDefault();
    const dk = driveKey(e.code);
    if (dk) this.keys = { ...this.keys, [dk]: true };
    if (!e.repeat) this.staleKeys = false;
    if (this.strip && this.racing && !e.repeat && shiftKey(e.code) !== 0) this.shiftWish = shiftKey(e.code);
    const a = this.staleKeys ? null : keyAction(e.code, this.racing);
    if (a && (!e.repeat || isRepeatable(a))) this.emit(a);
  };

  private readonly keyup = (e: KeyboardEvent): void => {
    const dk = driveKey(e.code);
    if (dk) this.keys = { ...this.keys, [dk]: false };
    // Releasing either shift key while the other is held keeps boost alive.
    if (dk === 'boost' && e.shiftKey) this.keys = { ...this.keys, boost: true };
  };

  private readonly clearHeld = (): void => {
    this.keys = emptyDriveKeys();
    this.touch.releaseAll();
    for (const r of this.padRepeat.values()) r.clear();
  };

  private readonly visibility = (): void => {
    if (document.visibilityState !== 'visible') this.clearHeld();
  };

  private readonly pointer = (e: PointerEvent): void => {
    if (e.pointerType === 'touch' || e.pointerType === 'pen') this.setDevice('touch');
    else if (e.pointerType === 'mouse' && this._device === 'touch') this.setDevice('keyboard');
  };

  // Gamepads ----------------------------------------------------------------

  private rawPads(): Gamepad[] {
    try {
      const list = navigator.getGamepads?.() ?? [];
      return Array.from(list).filter((p): p is Gamepad => p !== null && p.connected);
    } catch {
      return [];
    }
  }

  private readonly padConnected = (): void => { this.startPadLoop(); };
  private readonly padDisconnected = (e: GamepadEvent): void => {
    this.padPrev.delete(e.gamepad.index);
    this.padUse.forget(e.gamepad.index);
    this.padRepeat.delete(e.gamepad.index);
  };

  /**
   * Polls while any pad is connected, so menus work without the game loop. A timer rather than
   * requestAnimationFrame keeps menu repeat steady even where frames are throttled.
   */
  private startPadLoop(): void {
    if (this.padTimer || this.disposed) return;
    this.padTimer = window.setInterval(() => {
      if (this.disposed || this.pollPads().length === 0) { window.clearInterval(this.padTimer); this.padTimer = 0; }
    }, PAD_POLL_MS);
  }

  /** Reads every pad, fires edge-triggered commands and repeated menu moves. Safe to call more than once a frame. */
  private pollPads(): PadLike[] {
    const pads = this.rawPads();
    const now = performance.now() / 1000;
    for (const p of pads) {
      if (this.padUse.check(p.index, p)) this.setDevice('gamepad');
      const prev = this.padPrev.get(p.index) ?? [];
      const cur = p.buttons.map((b) => b.pressed);
      for (const [btn, action] of padCommands(this.racing)) {
        if (cur[btn] && !prev[btn]) this.emit(action);
      }
      if (this.strip && this.racing) this.shiftWish = padShift(p, prev) || this.shiftWish;
      this.padPrev.set(p.index, cur);
      let rep = this.padRepeat.get(p.index);
      if (!rep) { rep = new Repeater(); this.padRepeat.set(p.index, rep); }
      const dir = this.racing ? null : padMenuDirection(p);
      const fire = rep.update(dir, now);
      if (fire) this.emit(fire as InputAction);
    }
    return pads;
  }

  // Tilt --------------------------------------------------------------------

  private startTilt(): void {
    if (this.tiltOn) return;
    const DOE = (globalThis as { DeviceOrientationEvent?: OrientationPermission }).DeviceOrientationEvent;
    if (!DOE) { this.tiltFailed(); return; }
    const begin = (): void => {
      if (this.touchSteerMode !== 'tilt') return;
      this.tiltOn = true;
      this.tiltRaw = null;
      this.tiltSeen = false;
      this.touch.setTiltMode(true);
      window.addEventListener('deviceorientation', this.orientation);
      window.clearTimeout(this.tiltTimer);
      this.tiltTimer = window.setTimeout(() => { if (!this.tiltSeen) this.tiltFailed(); }, TILT_TIMEOUT_MS);
    };
    if (typeof DOE.requestPermission === 'function') {
      // iOS: must be called from a tap or click. The settings toggle is one.
      DOE.requestPermission().then((r) => (r === 'granted' ? begin() : this.tiltFailed())).catch(() => this.tiltFailed());
    } else {
      begin();
    }
  }

  private tiltFailed(): void {
    this.stopTilt();
    this.touch.showNote('Tilt is not available here. Using touch steering.');
  }

  private stopTilt(): void {
    window.clearTimeout(this.tiltTimer);
    window.removeEventListener('deviceorientation', this.orientation);
    this.tiltOn = false;
    this.tiltValue = 0;
    this.touch.setTiltMode(false);
  }

  private readonly orientation = (e: DeviceOrientationEvent): void => {
    if (e.beta === null || e.gamma === null) return;
    this.tiltSeen = true;
    this.tiltRaw = tiltAngle(e.beta, e.gamma, screen.orientation?.angle ?? 0);
  };
}
