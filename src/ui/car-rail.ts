import { byClass, CAR_CLASSES, CAR_IDS, type CarClass, CARS, type CarId } from '../core/cars.ts';
import { carPic, two } from './art.ts';
import { h } from './dom.ts';
import { EDGE_EVENT, PICK_EVENT, tabRow } from './kit.ts';
import type { Dir } from './nav.ts';
import { Rail } from './rail.ts';

/**
 * The rail of car pictures. More cars than fit side by side are sorted into tabs by class, and one class
 * is on show at a time. Left and right run on through the classes, so the arrows alone reach every car.
 */

/** Up to this many cars stand in one row without tabs. */
const ONE_ROW = 6;

export class CarRail {
  readonly el: HTMLDivElement;
  private readonly rail: Rail<CarId>;
  private readonly tabs = new Map<CarClass, HTMLButtonElement>();
  private readonly tabRow = tabRow('Car class', 'dp-tabs--cars');
  private offered: readonly CarId[] = byClass(CAR_IDS);
  private shown: CarClass | null = null;
  private chosen: CarId = 'sports';

  constructor(label: string, preview: (id: CarId) => void, choose: (id: CarId) => void, touch: () => boolean, sound: () => void) {
    this.rail = new Rail<CarId>(label, this.offered.map((id) => ({ id, pic: carPic(id), num: '', title: CARS[id].name, sub: CARS[id].kind })), { preview, choose, touch });
    for (const k of CAR_CLASSES) {
      const b = h('button', { type: 'button', class: 'dp-f dp-tab', 'aria-pressed': 'false', 'data-class': k }, h('span', { class: 'dp-tab__text', text: k }), h('span', 'dp-tab__n'));
      b.addEventListener('click', () => { if (k !== this.shown) sound(); this.turn(k); });
      b.addEventListener(PICK_EVENT, () => this.turn(k));
      this.tabs.set(k, b); this.tabRow.lastElementChild!.before(b);
    }
    this.el = this.rail.el; this.el.prepend(this.tabRow); this.el.addEventListener(EDGE_EVENT, this.edge);
    this.only(CAR_IDS);
  }

  /** Offers only these cars. */
  only(ids: readonly CarId[]): void {
    this.offered = byClass(ids);
    const classes = this.classes(), tabbed = this.offered.length > ONE_ROW && classes.length > 1; this.tabRow.hidden = !tabbed;
    for (const [k, b] of this.tabs) { b.hidden = !classes.includes(k); b.lastElementChild!.textContent = String(this.of(k).length); }
    this.shown = null; if (!tabbed) this.rail.only(this.offered);
  }

  select(id: CarId): void { this.chosen = id; this.rail.select(id); this.open(CARS[id].class); }
  current(): HTMLButtonElement | undefined { return this.rail.current(); }
  card(id: CarId): HTMLButtonElement | undefined { return this.rail.card(id); }
  resetPreview(): void { this.rail.resetPreview(); }
  /** The number on the card, counted through the classes. */
  numberOf(id: CarId): string { return two(this.offered.indexOf(id) + 1); }

  private classes(): CarClass[] { return CAR_CLASSES.filter((k) => this.of(k).length > 0); }
  private of(k: CarClass): CarId[] { return this.offered.filter((id) => CARS[id].class === k); }

  /** Puts the cards of one class on the rail. */
  private open(k: CarClass): void {
    if (this.tabRow.hidden || k === this.shown) return;
    this.shown = k; const cars = this.of(k), most = Math.max(...this.classes().map((x) => this.of(x).length));
    this.rail.only(cars, this.offered.indexOf(cars[0]!) + 1, most);
    for (const [x, b] of this.tabs) b.setAttribute('aria-pressed', String(x === k));
  }

  /** Another class by its tab: its chosen car or else its first is on show. */
  private turn(k: CarClass): void {
    if (k === this.shown) return;
    const inRow = this.el.querySelector('.dp-rail__list')!.contains(document.activeElement), cars = this.of(k), id = cars.includes(this.chosen) ? this.chosen : cars[0]!;
    this.open(k); this.rail.rest(id); if (inRow) this.rail.card(id)?.focus({ preventScroll: true }); else this.rail.preview(id);
  }

  private readonly edge = (e: Event): void => {
    const dir = (e as CustomEvent<Dir>).detail, at = e.target as HTMLElement; if (this.tabRow.hidden || !this.shown) return;
    if (this.tabRow.contains(at)) { if (dir === 'down') this.land(e, this.rail.resting()); return; }
    if (dir === 'up') { this.land(e, this.tabs.get(this.shown)); return; }
    if (dir === 'down') return;
    const cars = this.of(this.shown), last = this.rail.card(dir === 'right' ? cars.at(-1)! : cars[0]!); if (at !== last) return;
    const next = this.offered[this.offered.indexOf(dir === 'right' ? cars.at(-1)! : cars[0]!) + (dir === 'right' ? 1 : -1)];
    if (next) { this.open(CARS[next].class); this.rail.rest(next); this.land(e, this.rail.card(next)); }
  };
  private land(e: Event, to: HTMLElement | undefined): void { if (!to) return; e.preventDefault(); to.focus({ preventScroll: true }); to.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
}
