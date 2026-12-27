import { touchSteer } from './analog.ts';
import type { InputAction } from './keymap.ts';

/**
 * On-screen controls for phones and tablets. One full-screen layer receives every
 * pointer, so several thumbs work at once and a thumb can slide from brake to throttle.
 * Styling lives in src/ui/ui.css (classes dp-touch*).
 */

type Ctl = 'steer' | 'throttle' | 'brake' | 'drift' | 'boost' | 'pause' | 'reset' | 'camera' | 'centre';
const PEDALS: readonly Ctl[] = ['brake', 'throttle'];
const TAPS: readonly Ctl[] = ['pause', 'reset', 'camera', 'centre'];

interface Track { ctl: Ctl; rects: Map<Ctl, DOMRect> | null; steerLeft: number; steerWidth: number; value: number }

const SVG_NS = 'http://www.w3.org/2000/svg';

function icon(path: string): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(SVG_NS, 'path');
  p.setAttribute('d', path);
  svg.append(p);
  return svg;
}

function el(cls: string, ctl?: Ctl, label?: string, text?: string): HTMLDivElement {
  const d = document.createElement('div');
  d.className = cls;
  if (ctl) d.dataset.ctl = ctl;
  if (label) { d.setAttribute('role', 'button'); d.setAttribute('aria-label', label); }
  if (text) { const s = document.createElement('span'); s.className = 'dp-touch__label'; s.textContent = text; d.append(s); }
  return d;
}

const ICONS = {
  left: 'M15 4 7 12l8 8',
  right: 'M9 4l8 8-8 8',
  up: 'M4 15l8-8 8 8',
  pause: 'M8 5v14M16 5v14',
  reset: 'M5 12a7 7 0 1 0 2-5M5 4v4h4',
  camera: 'M3 8h4l2-3h6l2 3h4v11H3zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z',
};

export class TouchControls {
  readonly el: HTMLDivElement;
  steer = 0;
  throttle = 0;
  brake = 0;
  handbrake = false;
  boost = false;
  private readonly pointers = new Map<number, Track>();
  private readonly nodes = new Map<Ctl, HTMLElement>();
  private readonly knob: HTMLDivElement;
  private readonly note: HTMLDivElement;
  private noteTimer = 0;
  private lastKnob = NaN;
  private tilt = false;

  constructor(
    private readonly onAction: (a: InputAction) => void,
    private readonly onCentre: () => void,
    private readonly onShift: () => void,
  ) {
    const root = el('dp-touch');
    root.setAttribute('aria-label', 'Touch driving controls');
    root.hidden = true;

    const steer = el('dp-touch__steer', 'steer', 'Steer. Hold left or right, or slide');
    const l = el('dp-touch__zone dp-touch__zone--l'); l.append(icon(ICONS.left));
    const r = el('dp-touch__zone dp-touch__zone--r'); r.append(icon(ICONS.right));
    this.knob = el('dp-touch__knob');
    steer.append(l, r, this.knob);

    const centre = el('dp-touch__tilt', 'centre', 'Tilt to steer. Tap to set the centre', 'Tilt to steer · tap to centre');

    const brake = el('dp-touch__pedal dp-touch__pedal--brake', 'brake', 'Brake', 'Brake');
    const throttle = el('dp-touch__pedal dp-touch__pedal--gas', 'throttle', 'Accelerate');
    throttle.append(icon(ICONS.up));
    const drift = el('dp-touch__aux dp-touch__aux--drift', 'drift', 'Drift', 'Drift');
    const boost = el('dp-touch__aux dp-touch__aux--boost', 'boost', 'Boost', 'Boost');

    const sys = el('dp-touch__sys');
    const pause = el('dp-touch__btn', 'pause', 'Pause'); pause.append(icon(ICONS.pause));
    const reset = el('dp-touch__btn', 'reset', 'Reset car'); reset.append(icon(ICONS.reset));
    const camera = el('dp-touch__btn', 'camera', 'Change camera'); camera.append(icon(ICONS.camera));
    sys.append(camera, reset, pause);

    this.note = el('dp-touch__note');
    this.note.setAttribute('role', 'status');

    root.append(steer, centre, drift, boost, brake, throttle, sys, this.note);
    for (const n of [steer, centre, brake, throttle, drift, boost, pause, reset, camera]) this.nodes.set(n.dataset.ctl as Ctl, n);
    this.el = root;

    root.addEventListener('pointerdown', this.down);
    root.addEventListener('pointermove', this.move);
    root.addEventListener('pointerup', this.up);
    root.addEventListener('pointercancel', this.cancel);
    root.addEventListener('lostpointercapture', this.cancel);
    root.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  setVisible(on: boolean): void {
    if (this.el.hidden === !on) return;
    this.el.hidden = !on;
    if (!on) this.releaseAll();
  }

  /** Drag racing: the drift button becomes the gear lever, and goes away with an automatic. */
  setStrip(on: boolean, manual: boolean): void {
    const b = this.nodes.get('drift')!, name = on ? 'Shift' : 'Drift';
    b.setAttribute('aria-label', on ? 'Shift up' : name); b.querySelector('.dp-touch__label')!.textContent = name;
    b.hidden = on && !manual; this.el.classList.toggle('is-strip', on);
  }

  setTiltMode(on: boolean): void {
    this.tilt = on;
    this.el.classList.toggle('is-tilt', on);
    if (on) this.releaseCtl('steer');
  }

  showNote(text: string, seconds = 3.5): void {
    this.note.textContent = text;
    this.note.classList.add('is-on');
    window.clearTimeout(this.noteTimer);
    this.noteTimer = window.setTimeout(() => this.note.classList.remove('is-on'), seconds * 1000);
  }

  releaseAll(): void {
    this.pointers.clear();
    this.recompute();
  }

  private releaseCtl(ctl: Ctl): void {
    for (const [id, t] of this.pointers) if (t.ctl === ctl) this.pointers.delete(id);
    this.recompute();
  }

  private readonly down = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const target = (e.target as Element | null)?.closest<HTMLElement>('[data-ctl]');
    const ctl = target?.dataset.ctl as Ctl | undefined;
    e.preventDefault();
    if (!ctl || (ctl === 'steer' && this.tilt)) return;
    try { this.el.setPointerCapture(e.pointerId); } catch { /* capture is a nicety */ }
    const t: Track = { ctl, rects: null, steerLeft: 0, steerWidth: 0, value: 0 };
    if (ctl === 'steer') {
      const r = target!.getBoundingClientRect();
      t.steerLeft = r.left; t.steerWidth = r.width;
    } else if (PEDALS.includes(ctl)) {
      t.rects = new Map(PEDALS.map((p) => [p, this.nodes.get(p)!.getBoundingClientRect()] as const));
    } else if (TAPS.includes(ctl)) {
      t.rects = new Map([[ctl, target!.getBoundingClientRect()]]);
    }
    this.pointers.set(e.pointerId, t);
    if (ctl === 'drift') this.onShift();
    this.update(t, e.clientX, e.clientY);
  };

  private readonly move = (e: PointerEvent): void => {
    const t = this.pointers.get(e.pointerId);
    if (!t) return;
    this.update(t, e.clientX, e.clientY);
  };

  private readonly up = (e: PointerEvent): void => {
    const t = this.pointers.get(e.pointerId);
    if (!t) return;
    this.pointers.delete(e.pointerId);
    if (TAPS.includes(t.ctl)) {
      const r = t.rects?.get(t.ctl);
      if (r && e.clientX >= r.left - 12 && e.clientX <= r.right + 12 && e.clientY >= r.top - 12 && e.clientY <= r.bottom + 12) {
        if (t.ctl === 'centre') this.onCentre();
        else this.onAction(t.ctl as InputAction);
      }
    }
    this.recompute();
  };

  private readonly cancel = (e: PointerEvent): void => {
    if (this.pointers.delete(e.pointerId)) this.recompute();
  };

  /** (x, y) for steering and pedal sliding. */
  private update(t: Track, x: number, y: number): void {
    if (t.ctl === 'steer') t.value = touchSteer(x, t.steerLeft, t.steerWidth);
    else if (PEDALS.includes(t.ctl) && t.rects) {
      // Slide between pedals: whichever pedal the thumb is now over wins; outside both keeps the last one.
      for (const [p, r] of t.rects) if (x >= r.left && x <= r.right && y >= r.top - 40 && y <= r.bottom + 40) t.ctl = p;
    }
    this.recompute();
  }

  private recompute(): void {
    let steer = 0, throttle = 0, brake = 0, handbrake = false, boost = false;
    for (const t of this.pointers.values()) {
      switch (t.ctl) {
        case 'steer': steer = t.value; break;
        case 'throttle': throttle = 1; break;
        case 'brake': brake = 1; break;
        case 'drift': handbrake = true; break;
        case 'boost': boost = true; break;
        default: break;
      }
    }
    this.steer = steer; this.throttle = throttle; this.brake = brake; this.handbrake = handbrake; this.boost = boost;
    const held = new Set<Ctl>();
    for (const t of this.pointers.values()) held.add(t.ctl);
    for (const [ctl, n] of this.nodes) {
      const on = held.has(ctl);
      if (n.classList.contains('is-held') !== on) n.classList.toggle('is-held', on);
    }
    const k = Math.round(steer * 100) / 100;
    if (k !== this.lastKnob) {
      this.lastKnob = k;
      this.knob.style.transform = `translate3d(${(k * 38).toFixed(1)}cqw, 0, 0)`;
      this.nodes.get('steer')!.classList.toggle('is-left', k < 0);
      this.nodes.get('steer')!.classList.toggle('is-right', k > 0);
    }
  }

  dispose(): void {
    window.clearTimeout(this.noteTimer);
    this.el.remove();
  }
}
