import { CARS, type CarId } from '../core/cars.ts';
import { CarInfo, type CarInfoCtx } from './carinfo.ts';
import { CarRail } from './car-rail.ts';
import { CAR_COUNT } from './copy.ts';
import { h } from './dom.ts';
import { btn, masthead, screen } from './kit.ts';

/** The garage: every car, its numbers and its eight finishes. Browsing here never changes the race setup. */

export interface GarageCtx extends CarInfoCtx {
  colours(): Readonly<Record<CarId, number>>;
  car(id: CarId): void;
  done(): void;
  touch(): boolean;
}

export class GarageScreen {
  readonly el: HTMLElement;
  private readonly info: CarInfo;
  private readonly rail: CarRail;
  private readonly num = h('span', { class: 'dp-play__num', 'aria-hidden': 'true' });
  private readonly name = h('h2', 'dp-h dp-play__name');

  constructor(private readonly ctx: GarageCtx) {
    this.info = new CarInfo(ctx);
    this.rail = new CarRail('Cars', (id) => this.show(id), (id) => { ctx.sound('select'); this.rail.select(id); this.show(id); this.info.swatch().focus({ preventScroll: true }); this.info.swatch().closest('.dp-swatches')?.scrollIntoView({ block: 'nearest' }); }, () => ctx.touch(), () => ctx.sound('select'));
    const sheetEl = h('div', 'dp-sheet dp-sheet--play dp-sheet--garage',
      masthead('Garage'),
      h('div', 'dp-play__head', this.num, h('div', null, h('p', { class: 'dp-play__ask', text: `${CAR_COUNT} cars, eight finishes each` }), this.name)),
      h('div', 'dp-sheet__body', h('div', 'dp-pane dp-pane--car', this.info.el)),
      h('div', 'dp-sheet__foot dp-play__foot', btn('Done', () => ctx.done(), 'dp-btn')));
    this.el = screen('garage', 'Garage', sheetEl, h('div', 'dp-play__rails', this.rail.el));
    this.el.dataset.step = 'car';
  }

  open(id: CarId): void {
    this.rail.select(id);
    this.rail.resetPreview();
    this.show(id);
  }

  focusTarget(): HTMLElement | null { return this.rail.current() ?? null; }

  private show(id: CarId): void {
    this.num.textContent = this.rail.numberOf(id);
    this.name.textContent = CARS[id].name;
    this.info.show(id, this.ctx.colours()[id] ?? 0);
    this.ctx.car(id);
  }
}
