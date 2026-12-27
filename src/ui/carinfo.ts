import { CARS, type CarId, type CarStats } from '../core/cars.ts';
import { two } from './art.ts';
import { Bar, h } from './dom.ts';
import { displaySpeed, unitLabel } from './format.ts';
import { PICK_EVENT, spec, type Sound } from './kit.ts';

/** The car sheet used by the garage and the car step: name, numbers, bars, specs and finishes. */

const STAT_ROWS: readonly [keyof CarStats, string][] = [['speed', 'Top speed'], ['launch', 'Launch'], ['grip', 'Grip'], ['drift', 'Drift'], ['offroad', 'Off-road']];

export interface CarInfoCtx {
  sound(k: Sound): void;
  units(): 'kmh' | 'mph';
  colour(car: CarId, index: number): void;
}

export class CarInfo {
  readonly el: HTMLDivElement;
  readonly swatches: HTMLButtonElement[];
  private readonly kind = h('p', 'dp-car__kind');
  private readonly group = h('p', 'dp-car__class');
  private readonly blurb = h('p', 'dp-car__blurb');
  private readonly bars: Bar[] = [];
  private readonly barVals: HTMLSpanElement[] = [];
  private readonly specs = h('dl', 'dp-specs');
  private readonly finish = h('span', 'dp-swatches__name');
  private car: CarId = 'sports';
  private colourIndex = 0;

  constructor(private readonly ctx: CarInfoCtx) {
    const stats = h('div', { class: 'dp-stats', role: 'list', 'aria-label': 'Handling' }, ...STAT_ROWS.map(([, label]) => {
      const fill = h('span', 'dp-stat__fill'), val = h('span', 'dp-stat__val');
      this.bars.push(new Bar(fill, 20)); this.barVals.push(val);
      return h('div', { class: 'dp-stat', role: 'listitem' }, h('span', { class: 'dp-stat__k', text: label }), h('span', 'dp-stat__track', fill), val);
    }));
    this.swatches = Array.from({ length: 8 }, (_, i) => {
      const b = h('button', { type: 'button', class: 'dp-f dp-swatch', 'aria-pressed': 'false' }, h('span', 'dp-swatch__chip'));
      b.addEventListener('click', () => { ctx.sound('select'); this.setColour(i, true); });
      b.addEventListener(PICK_EVENT, () => this.setColour(i, true)); // arrows try each finish on as they pass
      return b;
    });
    this.el = h('div', 'dp-car',
      h('div', 'dp-car__head', this.kind, this.group),
      this.blurb, stats, this.specs,
      h('div', 'dp-swatches', h('div', 'dp-swatches__head', h('span', { class: 'dp-swatches__k', text: 'Finish' }), this.finish),
        h('div', { class: 'dp-swatches__row', role: 'group', 'aria-label': 'Finish' }, ...this.swatches)));
  }

  get id(): CarId { return this.car; }

  show(id: CarId, colour: number): void {
    const c = CARS[id];
    this.car = id;
    this.kind.textContent = `${c.kind}, ${c.year.toLowerCase()}`;
    this.group.textContent = c.class; this.blurb.textContent = c.blurb;
    STAT_ROWS.forEach(([k], i) => { this.bars[i]!.set(c.stats[k]); this.barVals[i]!.textContent = String(Math.round(c.stats[k] * 10)); });
    const u = this.ctx.units();
    this.specs.replaceChildren(
      spec('Engine', c.engine), spec('Power', c.power), spec('Weight', c.weight),
      spec('Drive', c.drive === 'AWD' ? 'All-wheel drive' : 'Rear-wheel drive'),
      spec('Top speed', `${displaySpeed(c.topSpeed, u)} ${unitLabel(u)}`),
      spec('Gearbox', c.gears === 1 ? `None, motors to ${(c.redlineRpm / 1000).toFixed(1)}k` : `${c.gears} speed, red line ${(c.redlineRpm / 1000).toFixed(1)}k`));
    c.colours.forEach((f, i) => {
      const s = this.swatches[i]!;
      s.style.setProperty('--body', f.body); s.style.setProperty('--accent', f.accent);
      s.setAttribute('aria-label', `${f.name} finish`);
    });
    this.colourIndex = -1;
    this.setColour(colour, false);
  }

  setColour(i: number, user: boolean): void {
    const f = CARS[this.car].colours[i];
    if (!f || i === this.colourIndex) return;
    this.colourIndex = i;
    this.finish.textContent = `${two(i + 1)} ${f.name}`;
    this.swatches.forEach((s, j) => s.setAttribute('aria-pressed', String(j === i)));
    if (user) this.ctx.colour(this.car, i);
  }

  swatch(): HTMLButtonElement { return this.swatches[Math.max(0, this.colourIndex)]!; }
}
