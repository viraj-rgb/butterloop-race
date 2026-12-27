import { brandMark } from './art.ts';
import { h } from './dom.ts';

/** Building blocks shared by every menu screen. */

export type Sound = 'move' | 'select' | 'back' | 'start';

/** Sent to a control the player moved to with arrows or a pad. Plain focus and hover must not change anything. */
export const PICK_EVENT = 'dp-pick';
/** Sent to the focused element before the focus moves on. `detail` is the direction; whoever cancels it has moved the focus itself. */
export const EDGE_EVENT = 'dp-edge';

/** A row of tabs. The keys that flip through them stand at its ends; which ones is a matter of style, by device. */
export const tabRow = (label: string, cls = ''): HTMLDivElement => h('div', { class: `dp-tabs ${cls}`.trim(), role: 'group', 'aria-label': label }, h('kbd', { class: 'dp-tabs__key dp-tabs__key--prev', 'aria-hidden': 'true' }), h('kbd', { class: 'dp-tabs__key dp-tabs__key--next', 'aria-hidden': 'true' }));

export function screen(name: string, label: string, ...children: (Node | null)[]): HTMLElement {
  const s = h('section', { class: `dp-screen dp-screen--${name}`, 'data-screen': name, 'aria-label': label, hidden: true });
  for (const c of children) if (c) s.append(c);
  return s;
}

/** A focusable button. `cls` sets the look: dp-btn, dp-btn dp-btn--go, dp-item and so on. */
export function btn(label: string, onClick: () => void, cls = 'dp-btn', sub?: string): HTMLButtonElement {
  const base = cls.split(' ')[0]!;
  const b = h('button', { type: 'button', class: `dp-f ${cls}` }, h('span', { class: `${base}__text`, text: label }), sub ? h('span', { class: `${base}__sub`, text: sub }) : null);
  b.addEventListener('click', onClick);
  return b;
}

/** The small brand line at the top of every sheet: mark, name and the section. */
export function masthead(section: string): HTMLElement {
  return h('div', 'dp-mast', h('span', 'dp-mast__brand', brandMark(), h('span', { text: 'Dragon Pass' })), h('span', { class: 'dp-mast__sec', text: section }));
}

export interface SheetParts { el: HTMLElement; body: HTMLElement; foot: HTMLElement; title: HTMLElement }

/** A printed sheet that hugs the left edge, leaving the car in view. */
export function sheet(section: string, title: string, cls = ''): SheetParts {
  const t = h('h2', { class: 'dp-h', text: title });
  const body = h('div', 'dp-sheet__body');
  const foot = h('div', 'dp-sheet__foot');
  const el = h('div', `dp-sheet ${cls}`.trim(), masthead(section), t, body, foot);
  return { el, body, foot, title: t };
}

/** A label and value pair for spec lists. */
export const spec = (k: string, v: string): HTMLElement => h('div', 'dp-spec', h('dt', { text: k }), h('dd', { text: v }));

/** Focuses something and brings it into view, without the browser's own jump. */
export function reveal(el: HTMLElement | null | undefined): void {
  el?.focus({ preventScroll: true });
  el?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
