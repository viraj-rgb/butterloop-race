import { CARS, type CarId } from '../core/cars.ts';
import type { SurfaceClass } from '../core/conditions.ts';
import { MAPS, type MapId } from '../core/modes.ts';
import type { Times } from '../net/times.ts';
import { h } from './dom.ts';
import { formatTime } from './format.ts';
import { CopyLink, SURFACE_LABEL } from './ghost-parts.ts';

/** Under the time trial records: every lap kept on this device, each with a link to send. */
export class ShareList {
  readonly el = h('section', { class: 'dp-share', 'aria-label': 'Laps to send', hidden: true });
  private turn = 0;
  constructor(private readonly times: Times, private readonly link: (key: string) => Promise<string | null>) {}

  async show(on: boolean): Promise<void> {
    const turn = ++this.turn; if (!on) { this.el.hidden = true; return; }
    const rows: HTMLElement[] = [];
    for (const key of await this.times.store.keys('best')) {
      const [place, car, surface] = key.split('|') as [MapId, CarId, SurfaceClass], own = await this.times.own('best', key), url = await this.link(key); if (!own || !MAPS[place] || !CARS[car]) continue;
      const copy = new CopyLink('Copy link', 'dp-btn dp-btn--quiet'); copy.set(url);
      rows.push(h('tr', { 'data-place': place }, h('th', { scope: 'row' }, h('span', { class: 'dp-swatchdot', 'aria-hidden': 'true' }), MAPS[place].name), h('td', { text: CARS[car].name }), h('td', { text: SURFACE_LABEL[surface] ?? '' }), h('td', { class: 'n dp-mono', text: formatTime(own.micros / 1e6) }),
        h('td', 'n', url ? copy.el : h('span', { class: 'dp-table__car', text: 'Too long for a link' }))));
    }
    if (turn !== this.turn) return;
    this.el.hidden = !rows.length; if (!rows.length) return;
    this.el.replaceChildren(h('h3', { class: 'dp-group__title', text: 'Laps to send' }), h('p', { class: 'dp-lede', text: 'Whoever opens the link can race your ghost.' }),
      h('table', 'dp-table', h('thead', null, h('tr', null, ...['Place', 'Car', 'Surface'].map((text) => h('th', { scope: 'col', text })), h('th', { scope: 'col', class: 'n', text: 'Lap' }), h('th', { scope: 'col' }))), h('tbody', null, ...rows)));
  }
}
