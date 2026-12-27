import { describe, expect, it } from 'vitest';
import { REPEAT_DELAY, REPEAT_RATE, Repeater, menuDirection, shapeAxis, shapeTrigger, tiltAngle, tiltSteer, touchSteer } from '../src/input/analog.ts';
import { BTN, padCommands, padDrive, padMenuDirection, PadUse } from '../src/input/gamepad.ts';
import type { PadLike } from '../src/input/gamepad.ts';
import { driveKey, emptyDriveKeys, isRepeatable, keyAction, keySteer, shouldPrevent } from '../src/input/keymap.ts';

describe('keyboard', () => {
  it('maps arrows and WASD by position', () => {
    expect(driveKey('KeyA')).toBe('left');
    expect(driveKey('ArrowRight')).toBe('right');
    expect(driveKey('KeyW')).toBe('throttle');
    expect(driveKey('ArrowDown')).toBe('brake');
    expect(driveKey('Space')).toBe('handbrake');
    expect(driveKey('ShiftRight')).toBe('boost');
    expect(driveKey('KeyQ')).toBeNull();
    expect(driveKey('constructor')).toBeNull();
  });

  it('gives digital steer and cancels opposite keys', () => {
    const k = emptyDriveKeys();
    expect(keySteer(k)).toBe(0);
    expect(keySteer({ ...k, left: true })).toBe(-1);
    expect(keySteer({ ...k, right: true })).toBe(1);
    expect(keySteer({ ...k, left: true, right: true })).toBe(0);
  });

  it('chooses actions by context', () => {
    expect(keyAction('Escape', true)).toBe('pause');
    expect(keyAction('Escape', false)).toBe('back');
    expect(keyAction('KeyP', false)).toBe('pause');
    expect([keyAction('KeyQ', false), keyAction('KeyE', false), keyAction('KeyQ', true), keyAction('KeyE', true)]).toEqual(['prev', 'next', null, null]);
    expect(keyAction('Space', true)).toBeNull();
    expect(keyAction('Space', false)).toBe('confirm');
    expect(keyAction('Enter', true)).toBe('confirm');
    expect(keyAction('KeyR', true)).toBe('reset');
    expect(keyAction('KeyC', true)).toBe('camera');
    expect(keyAction('KeyM', false)).toBe('mute');
    expect(keyAction('KeyS', false)).toBe('down');
    expect(isRepeatable('down')).toBe(true);
    expect(isRepeatable('confirm')).toBe(false);
  });

  it('stops scrolling keys while racing and leaves Tab alone in menus', () => {
    expect(shouldPrevent('ArrowUp', true)).toBe(true);
    expect(shouldPrevent('Space', true)).toBe(true);
    expect(shouldPrevent('Tab', false)).toBe(false);
    expect(shouldPrevent('KeyF', true)).toBe(false);
    expect(shouldPrevent('Enter', false)).toBe(true);
  });
});

describe('analogue shaping', () => {
  it('applies a dead zone and still reaches full scale', () => {
    expect(shapeAxis(0.1)).toBe(0);
    expect(shapeAxis(-0.1)).toBe(0);
    expect(shapeAxis(1)).toBeCloseTo(1);
    expect(shapeAxis(-1)).toBeCloseTo(-1);
    expect(shapeAxis(0.5)).toBeGreaterThan(0);
    expect(shapeAxis(0.5)).toBeLessThan(0.5); // response curve softens the centre
    expect(shapeAxis(Number.NaN)).toBe(0);
  });

  it('shapes triggers', () => {
    expect(shapeTrigger(0.02)).toBe(0);
    expect(shapeTrigger(1)).toBe(1);
    expect(shapeTrigger(0.5)).toBeGreaterThan(0.45);
  });

  it('touch steering has a centre dead band and full lock in each outer zone', () => {
    expect(touchSteer(150, 0, 300)).toBe(0);
    expect(touchSteer(0, 0, 300)).toBe(-1);
    expect(touchSteer(60, 0, 300)).toBe(-1);
    expect(touchSteer(300, 0, 300)).toBe(1);
    const mid = touchSteer(200, 0, 300);
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(1);
    expect(touchSteer(900, 0, 300)).toBe(1); // a slide past the pad keeps full lock
    expect(touchSteer(10, 0, 0)).toBe(0);
  });

  it('tilt: upright landscape is centred and turning clockwise steers right', () => {
    // Landscape, device x axis pointing up: up vector (1, 0, 0) means gamma -90, beta 0.
    expect(tiltAngle(0, -90, 90)).toBeCloseTo(0);
    const right = tiltAngle(0, -80, 90);
    const flat = tiltAngle(0, 0, 0);
    expect(flat).toBeNull();
    expect(tiltSteer(null)).toBe(0);
    expect(tiltSteer(1)).toBe(0);
    expect(tiltSteer(40)).toBe(1);
    expect(tiltSteer(-40)).toBe(-1);
    expect(tiltSteer(15, 15)).toBe(0); // calibrated centre
    expect(typeof right).toBe('number');
    // Portrait, held upright (beta 90): rolling the top to the right is a right turn.
    const p = tiltAngle(80, 10, 0)!;
    expect(p).toBeGreaterThan(0);
  });

  it('menu repeat: first press at once, then delay, then steady rate', () => {
    const r = new Repeater();
    expect(r.update('down', 0)).toBe('down');
    expect(r.update('down', REPEAT_DELAY - 0.01)).toBeNull();
    expect(r.update('down', REPEAT_DELAY + 0.001)).toBe('down');
    expect(r.update('down', REPEAT_DELAY + REPEAT_RATE * 0.5)).toBeNull();
    expect(r.update('down', REPEAT_DELAY + REPEAT_RATE + 0.002)).toBe('down');
    expect(r.update(null, 2)).toBeNull();
    expect(r.update('up', 2.01)).toBe('up');
  });

  it('a direction held across the finish stays silent until it is let go or changed', () => {
    const r = new Repeater();
    r.hush();
    expect(r.update('right', 1)).toBeNull();
    expect(r.update('right', 9)).toBeNull();
    expect(r.update('down', 9.1)).toBe('down');
    r.hush();
    expect(r.update('down', 10)).toBeNull();
    expect(r.update(null, 10.1)).toBeNull();
    expect(r.update('down', 10.2)).toBe('down');
  });

  it('menu direction needs a firm push', () => {
    expect(menuDirection(0.3, 0.2)).toBeNull();
    expect(menuDirection(-0.9, 0.2)).toBe('left');
    expect(menuDirection(0.1, 0.8)).toBe('down');
    expect(menuDirection(0, -0.8)).toBe('up');
  });
});

describe('gamepad', () => {
  const pad = (over: Partial<Record<number, number>> = {}, axes: number[] = [0, 0, 0, 0], mapping = 'standard'): PadLike => ({
    mapping,
    axes,
    buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: (over[i] ?? 0) > 0.5, value: over[i] ?? 0 })),
  });

  it('reads pedals from the triggers and steer from the stick or D-pad', () => {
    const d = padDrive(pad({ [BTN.rt]: 1, [BTN.lt]: 0.03 }, [-1, 0]));
    expect(d.throttle).toBe(1);
    expect(d.brake).toBe(0);
    expect(d.steer).toBeCloseTo(-1);
    expect(padDrive(pad({ [BTN.right]: 1 }, [-1, 0])).steer).toBe(1); // D-pad wins
    expect(padDrive(pad({ [BTN.a]: 1, [BTN.x]: 1 })).handbrake).toBe(true);
    expect(padDrive(pad({ [BTN.rb]: 1 })).boost).toBe(true);
  });

  it('falls back to face buttons on non-standard pads', () => {
    const d = padDrive(pad({ [BTN.a]: 1 }, [0, 0], ''));
    expect(d.throttle).toBe(1);
    expect(d.handbrake).toBe(false);
  });

  it('maps commands per context and reads menu directions', () => {
    expect(padCommands(true).get(BTN.start)).toBe('pause');
    expect(padCommands(true).get(BTN.a)).toBeUndefined();
    expect(padCommands(false).get(BTN.a)).toBe('confirm');
    expect(padCommands(false).get(BTN.b)).toBe('back');
    expect([padCommands(false).get(BTN.lb), padCommands(false).get(BTN.rb), padCommands(true).get(BTN.lb), padCommands(true).get(BTN.rb)]).toEqual(['prev', 'next', undefined, undefined]);
    expect(padMenuDirection(pad({ [BTN.up]: 1 }))).toBe('up');
    expect(padMenuDirection(pad({}, [0, 0.9]))).toBe('down');
    expect(padMenuDirection(pad())).toBeNull();
    const use = new PadUse();
    expect(use.check(0, pad())).toBe(false);
    expect(use.check(0, pad({}, [0.6, 0]))).toBe(true);
    expect(use.check(0, pad({}, [0.6, 0]))).toBe(false);
    expect(use.check(1, pad({}, [0, 0, -1, 1]))).toBe(false); // pedals at rest
    expect(use.check(1, pad({}, [0, 0, 0.2, 1]))).toBe(true);
  });
});
