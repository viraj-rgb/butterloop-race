import { clamp } from '../core/math.ts';
import { h } from './dom.ts';
import { cycle } from './nav.ts';

/**
 * Menu widgets. Each one is a single focusable element (class dp-f) so keyboard,
 * gamepad and pointer all drive it the same way. Elements with data-adjust take
 * left and right as value changes instead of moving focus.
 */

export interface Adjustable { adjust(dir: -1 | 1): void }
const ADJUST = new WeakMap<Element, Adjustable>();
export const adjustableOf = (el: Element): Adjustable | undefined => ADJUST.get(el);

export interface Option<T> { value: T; label: string }

export class Choice<T> implements Adjustable {
  readonly el: HTMLButtonElement;
  private readonly text: HTMLSpanElement;
  private index = 0;
  private segs: HTMLSpanElement | null = null;

  constructor(
    public label: string,
    private options: readonly Option<T>[],
    value: T,
    private readonly onChange: (v: T) => void,
    private readonly onMove?: () => void,
  ) {
    this.text = h('span', 'dp-choice__value');
    const prev = h('span', { class: 'dp-choice__arrow dp-choice__arrow--prev', 'data-dir': '-1', 'aria-hidden': 'true' });
    const next = h('span', { class: 'dp-choice__arrow dp-choice__arrow--next', 'data-dir': '1', 'aria-hidden': 'true' });
    const icon = h('span', { class: 'dp-choice__icon', 'aria-hidden': 'true' });
    this.el = h('button', { type: 'button', class: 'dp-f dp-choice', 'data-adjust': '' }, prev, icon, this.text, next);
    this.el.addEventListener('click', (e) => {
      const at = (e.target as HTMLElement).closest<HTMLElement>('.dp-seg')?.dataset.at;
      if (at !== undefined) { this.pick(Number(at)); return; }
      const dir = (e.target as HTMLElement).closest<HTMLElement>('[data-dir]')?.dataset.dir === '-1' ? -1 : 1;
      this.adjust(dir);
    });
    ADJUST.set(this.el, this);
    this.set(value);
  }

  get value(): T { return this.options[this.index]!.value; }

  set(v: T): void {
    const i = this.options.findIndex((o) => o.value === v);
    this.index = i < 0 ? 0 : i;
    this.render();
  }

  /** Shows every option side by side instead of one between two arrows. For short lists. */
  segmented(): this {
    this.segs = h('span', { class: 'dp-segs', 'aria-hidden': 'true' });
    this.el.replaceChildren(this.segs); this.el.classList.add('dp-choice--segs');
    this.render();
    return this;
  }

  /** New choices, for example the lap counts of another mode. */
  setOptions(options: readonly Option<T>[], value: T): void {
    this.options = options;
    this.set(value);
  }

  adjust(dir: -1 | 1): void {
    if (this.options.length < 2) return;
    this.pick(cycle(this.index, dir, this.options.length));
  }

  private pick(i: number): void {
    if (i === this.index || !this.options[i]) return;
    this.index = i;
    this.render();
    this.onMove?.();
    this.onChange(this.value);
  }

  private render(): void {
    const o = this.options[this.index];
    if (!o) { this.text.textContent = ''; return; }
    this.text.textContent = o.label;
    this.segs?.replaceChildren(...this.options.map((x, i) => h('span', { class: `dp-seg${i === this.index ? ' is-on' : ''}`, 'data-at': String(i), 'data-value': String(x.value) },
      h('i', 'dp-choice__icon'), h('span', { class: 'dp-seg__text', text: x.label }))));
    this.el.dataset.value = String(o.value);
    this.el.classList.toggle('is-fixed', this.options.length < 2);
    this.el.setAttribute('aria-label', this.options.length < 2 ? `${this.label}: ${o.label}` : `${this.label}: ${o.label}. Left and right to change`);
  }
}

export class Slider implements Adjustable {
  readonly el: HTMLDivElement;
  private readonly fill: HTMLSpanElement;
  private readonly readout: HTMLSpanElement;
  private v: number;

  constructor(
    readonly label: string,
    value: number,
    private readonly onChange: (v: number) => void,
    private readonly onMove?: () => void,
    private readonly step = 0.1,
  ) {
    this.fill = h('span', 'dp-slider__fill');
    const track = h('span', 'dp-slider__track', this.fill);
    this.readout = h('span', 'dp-slider__value');
    this.el = h('div', {
      class: 'dp-f dp-slider', role: 'slider', tabindex: 0, 'data-adjust': '',
      'aria-label': label, 'aria-valuemin': 0, 'aria-valuemax': 100,
    }, track, this.readout);
    ADJUST.set(this.el, this);
    this.v = clamp(value, 0, 1);
    this.render();
    const fromPointer = (e: PointerEvent): void => {
      const r = track.getBoundingClientRect();
      if (r.width <= 0) return;
      this.setValue(Math.round(clamp((e.clientX - r.left) / r.width, 0, 1) * 20) / 20, true);
    };
    this.el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      this.el.focus({ preventScroll: true });
      try { this.el.setPointerCapture(e.pointerId); } catch { /* optional */ }
      fromPointer(e);
    });
    this.el.addEventListener('pointermove', (e) => { if (this.el.hasPointerCapture(e.pointerId)) fromPointer(e); });
  }

  get value(): number { return this.v; }

  set(v: number): void { this.v = clamp(v, 0, 1); this.render(); }

  adjust(dir: -1 | 1): void {
    this.setValue(Math.round(clamp(this.v + dir * this.step, 0, 1) * 100) / 100, true);
  }

  private setValue(v: number, user: boolean): void {
    if (v === this.v) return;
    this.v = v;
    this.render();
    if (user) { this.onMove?.(); this.onChange(v); }
  }

  private render(): void {
    const pct = Math.round(this.v * 100);
    this.fill.style.transform = `scaleX(${this.v})`;
    this.readout.textContent = String(pct);
    this.el.setAttribute('aria-valuenow', String(pct));
  }
}

export const ON_OFF: readonly Option<boolean>[] = [{ value: false, label: 'Off' }, { value: true, label: 'On' }];

/** A labelled settings row. */
export function row(label: string, control: HTMLElement, note?: string): HTMLDivElement {
  return h('div', 'dp-row', h('span', 'dp-row__label', label, note ? h('small', 'dp-row__note', note) : null), control);
}
