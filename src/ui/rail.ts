import { h } from './dom.ts';
import { PICK_EVENT } from './kit.ts';

/**
 * A row of picture cards along the bottom edge. Focus previews a card, choosing it
 * commits. On touch the first tap previews and the second commits, because there
 * is no hover to preview with.
 */

export interface RailItem<T extends string> { id: T; pic: HTMLElement; num: string; title: string; sub: string; place?: string }

export interface RailHandlers<T extends string> {
  preview(id: T): void;
  choose(id: T): void;
  touch(): boolean;
}

export class Rail<T extends string> {
  readonly el: HTMLDivElement;
  private readonly list: HTMLDivElement;
  private readonly cards = new Map<T, HTMLButtonElement>();
  private chosen: T | null = null;
  private previewed: T | null = null;
  /** The card a mouse that leaves the row goes back to, when the chosen one is not on show. */
  private home: T | null = null;
  /** Whether the card under the current tap was already previewed before the tap began. */
  private tapOnPreviewed = true;

  constructor(label: string, items: readonly RailItem<T>[], private readonly on: RailHandlers<T>) {
    const list = h('div', { class: 'dp-rail__list', role: 'group', 'aria-label': label });
    items.forEach((it, i) => {
      const b = h('button', { type: 'button', class: 'dp-f dp-card', 'aria-pressed': 'false' },
        it.pic,
        h('span', 'dp-card__cap', h('span', { class: 'dp-card__num', text: it.num, 'aria-hidden': 'true', 'data-num': '' }), h('span', { class: 'dp-card__title', text: it.title }), h('span', { class: 'dp-card__sub', text: it.sub })));
      b.dataset.card = it.id; if (it.place) b.dataset.place = it.place;
      b.style.setProperty('--i', String(i));
      b.addEventListener('focus', () => this.preview(it.id));
      b.addEventListener(PICK_EVENT, () => this.preview(it.id));
      b.addEventListener('pointerdown', (e) => { this.tapOnPreviewed = e.pointerType !== 'touch' || this.previewed === it.id; });
      b.addEventListener('click', () => {
        const first = this.on.touch() && !this.tapOnPreviewed;
        this.tapOnPreviewed = true;
        if (first) { this.preview(it.id); return; }
        this.on.choose(it.id);
      });
      this.cards.set(it.id, b);
      list.append(b);
    });
    list.style.setProperty('--n', String(items.length));
    // Hovering only previews: leaving the row goes back to the chosen card.
    list.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && list.offsetParent) this.resting()?.focus({ preventScroll: true }); });
    list.addEventListener('wheel', (e) => { if (e.deltaX || list.scrollWidth <= list.clientWidth) return; e.preventDefault(); list.scrollLeft += e.deltaY; }, { passive: false });
    this.list = list;
    this.el = h('div', 'dp-rail', list);
  }

  /** Shows only these ids, in their original order, numbered from `first` and sized as if there were `n`. */
  only(ids: readonly T[], first = 1, n = ids.length): void {
    let k = first - 1;
    for (const [id, b] of this.cards) {
      b.hidden = !ids.includes(id);
      // Number the cards on show 01, 02, 03… so a filtered rail never skips a number.
      if (!b.hidden) b.querySelector('[data-num]')!.textContent = String(++k).padStart(2, '0');
    }
    this.list.style.setProperty('--n', String(n)); this.list.scrollLeft = 0;
  }

  select(id: T): void {
    this.chosen = id; this.home = null;
    for (const [k, b] of this.cards) {
      b.setAttribute('aria-pressed', String(k === id));
      b.classList.toggle('is-chosen', k === id);
    }
  }

  card(id: T): HTMLButtonElement | undefined { return this.cards.get(id); }

  /** The chosen card, for focus when the step opens. */
  current(): HTMLButtonElement | undefined { return this.chosen ? this.cards.get(this.chosen) : undefined; }

  /** Until the next choice this is where the row rests. */
  rest(id: T): void { this.home = id; }
  resting(): HTMLButtonElement | undefined { const c = this.current(); return c && !c.hidden ? c : this.home ? this.cards.get(this.home) : undefined; }

  /** Forget the preview so a fresh tap previews again. */
  resetPreview(): void { this.previewed = null; }

  /** Shows a card as if it had been pointed at. */
  preview(id: T): void {
    if (this.previewed === id) return;
    this.previewed = id;
    for (const [k, b] of this.cards) b.classList.toggle('is-preview', k === id);
    this.on.preview(id);
  }
}
