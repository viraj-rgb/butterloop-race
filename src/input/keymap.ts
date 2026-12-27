/** Pure keyboard mapping. Uses KeyboardEvent.code so layouts like AZERTY drive by position. */

export type InputAction = 'pause' | 'reset' | 'camera' | 'mute' | 'confirm' | 'back' | 'up' | 'down' | 'left' | 'right' | 'prev' | 'next';

export type DriveKey = 'left' | 'right' | 'throttle' | 'brake' | 'handbrake' | 'boost';

const DRIVE: Readonly<Record<string, DriveKey>> = {
  ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right',
  ArrowUp: 'throttle', KeyW: 'throttle',
  ArrowDown: 'brake', KeyS: 'brake',
  Space: 'handbrake',
  ShiftLeft: 'boost', ShiftRight: 'boost',
};

export function driveKey(code: string): DriveKey | null {
  return Object.prototype.hasOwnProperty.call(DRIVE, code) ? DRIVE[code]! : null;
}

/** Gears on the drag strip: E or Space up, Q down. */
export const shiftKey = (code: string): -1 | 0 | 1 => (code === 'KeyE' || code === 'Space' ? 1 : code === 'KeyQ' ? -1 : 0);

/**
 * The action a key press means. Escape pauses while racing and goes back in menus.
 * Arrows and WASD navigate menus; Space confirms in menus but is the handbrake on track.
 */
export function keyAction(code: string, racing: boolean): InputAction | null {
  switch (code) {
    case 'Escape': return racing ? 'pause' : 'back';
    case 'KeyP': return 'pause';
    case 'KeyR': return 'reset';
    case 'KeyC': return 'camera';
    case 'KeyM': return 'mute';
    case 'Enter': case 'NumpadEnter': return 'confirm';
    case 'Space': return racing ? null : 'confirm';
    case 'Backspace': return racing ? null : 'back';
    // Between the tabs of a menu.
    case 'KeyQ': return racing ? null : 'prev';
    case 'KeyE': return racing ? null : 'next';
    case 'ArrowUp': case 'KeyW': return 'up';
    case 'ArrowDown': case 'KeyS': return 'down';
    case 'ArrowLeft': case 'KeyA': return 'left';
    case 'ArrowRight': case 'KeyD': return 'right';
    default: return null;
  }
}

/** Navigation actions may repeat while a key is held; commands fire once per press. */
export const isRepeatable = (a: InputAction): boolean => a === 'up' || a === 'down' || a === 'left' || a === 'right';

/** Keys whose browser default (scrolling, button activation) the game takes over. */
export function shouldPrevent(code: string, racing: boolean): boolean {
  if (racing) return driveKey(code) !== null || code === 'Enter' || code === 'Tab' || code === 'Backspace';
  return code.startsWith('Arrow') || code === 'Space' || code === 'Enter' || code === 'NumpadEnter' || code === 'Backspace';
}

export interface DriveKeys { left: boolean; right: boolean; throttle: boolean; brake: boolean; handbrake: boolean; boost: boolean }

export const emptyDriveKeys = (): DriveKeys => ({ left: false, right: false, throttle: false, brake: false, handbrake: false, boost: false });

/** Digital steer from held keys: both held cancel out. */
export const keySteer = (k: DriveKeys): number => (k.right ? 1 : 0) - (k.left ? 1 : 0);
