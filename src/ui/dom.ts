/** Tiny DOM helpers. All text goes through textContent, never innerHTML, except our own static SVG. */

type Attrs = Record<string, string | number | boolean | null | undefined>;
type Child = Node | string | null | undefined | false;

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs | string | null = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  const a: Attrs = typeof attrs === 'string' ? { class: attrs } : attrs ?? {};
  for (const [k, v] of Object.entries(a)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'text') el.textContent = String(v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children) if (c) el.append(c);
  return el;
}

export function svg(markup: string, cls?: string): SVGSVGElement {
  const t = document.createElement('template');
  t.innerHTML = markup.trim();
  const s = t.content.firstElementChild as SVGSVGElement;
  if (cls) s.setAttribute('class', cls);
  s.setAttribute('aria-hidden', 'true');
  s.setAttribute('focusable', 'false');
  return s;
}

/** A text node that is only written when its value changes. */
export class Slot {
  private last = '\u0000';
  constructor(readonly el: HTMLElement) {}
  set(v: string): void {
    if (v === this.last) return;
    this.last = v;
    this.el.textContent = v;
  }
}

/** A number shown as text. Formats (and so allocates) only when the number changes. */
export class NumSlot {
  /** Undefined until the first write, so a first value of NaN (a blank) is still shown. */
  private last: number | undefined = undefined;
  constructor(readonly el: HTMLElement, private readonly fmt: (v: number) => string = String) {}
  set(v: number): void {
    if (this.last !== undefined && (v === this.last || (Number.isNaN(v) && Number.isNaN(this.last)))) return;
    this.last = v;
    this.el.textContent = this.fmt(v);
  }
  reset(): void { this.last = undefined; }
}

/** A class flag that is only toggled when it changes. */
export class Flag {
  private last: boolean | null = null;
  constructor(readonly el: Element, readonly cls: string) {}
  set(on: boolean): void {
    if (on === this.last) return;
    this.last = on;
    this.el.classList.toggle(this.cls, on);
  }
}

/** A horizontal fill moved with a transform, quantised so it writes at most `steps` times across its range. */
export class Bar {
  private last = -1;
  constructor(readonly el: HTMLElement, private readonly steps = 100) {}
  set(f: number): void {
    const q = Math.round(Math.min(1, Math.max(0, f)) * this.steps);
    if (q === this.last) return;
    this.last = q;
    this.el.style.transform = `scaleX(${q / this.steps})`;
  }
}

export const reducedMotion = (): boolean => {
  try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
};
