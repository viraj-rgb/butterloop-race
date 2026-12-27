import { CARS } from '../core/cars.ts';
import { lapSeconds } from '../core/ghost-format.ts';
import { MAPS } from '../core/modes.ts';
import type { FoundGhost } from '../net/boards.ts';
import { type Trouble, troubleText } from '../net/config.ts';
import { h } from './dom.ts';
import { formatTime, ordinal } from './format.ts';
import { carDot, conditionsLabel } from './ghost-parts.ts';
import { btn, masthead, screen, spec } from './kit.ts';
import { mapPic } from './art.ts';

/** Where a shared link lands: whose lap it is, and a button to race it. */
export class LinkScreen {
  readonly el: HTMLElement;
  private readonly art = h('div', 'dp-link__art'); private readonly title = h('h2', 'dp-h'); private readonly time = h('p', 'dp-link__time'); private readonly body = h('div', 'dp-sheet__body');
  private readonly race: HTMLButtonElement; private readonly again: HTMLButtonElement; private readonly menu: HTMLButtonElement; private found: FoundGhost | null = null;

  constructor(onRace: (g: FoundGhost) => void, onRetry: () => void, onMenu: () => void) {
    this.race = btn('Race this ghost', () => { if (this.found) onRace(this.found); }, 'dp-btn dp-btn--go dp-btn--start'); this.again = btn('Try again', onRetry, 'dp-btn'); this.menu = btn('Main menu', onMenu, 'dp-btn');
    this.el = screen('link', 'A lap to beat', h('div', 'dp-sheet dp-sheet--link', masthead('A lap to beat'), this.title, this.time, this.body, h('div', 'dp-sheet__foot', this.race, this.again, this.menu)), this.art);
    this.wait();
  }

  wait(): void { this.set('Finding the lap', '', [h('p', { class: 'dp-lede', text: 'Asking the leaderboard for it.' })], false, false); }
  fail(error: Trouble | 'broken'): void {
    const text = error === 'broken' ? 'This link is damaged or incomplete. Ask for a new one, and copy all of it.' : error === 'off' ? 'This lap is on the leaderboard, which is not available in this version of the game.' : error === 'not_found' ? 'The driver has taken this lap down, or the link was mistyped.' : troubleText(error);
    this.set('No lap here', '', [h('p', { class: 'dp-lede', text })], false, error !== 'broken' && error !== 'off' && error !== 'not_found');
  }
  /** `stale`: driven on a road that has changed since. */
  show(g: FoundGhost, stale: boolean): void {
    const { meta } = g.ghost, place = MAPS[meta.place], car = CARS[meta.car]; this.el.dataset.place = meta.place;
    this.set(g.name, formatTime(lapSeconds(g.ghost)), [
      h('p', { class: 'dp-lede', text: stale ? 'The road has changed since this lap, so it can no longer be raced.' : `The lap to beat at ${place.name}. You race its ghost in the same car, on the same surface.` }),
      h('dl', 'dp-specs dp-specs--wide', spec('Place', place.name), h('div', 'dp-spec', h('dt', { text: 'Car' }), h('dd', 'dp-table__name', carDot(meta.car, meta.colour), car.name)), spec('Conditions', conditionsLabel(meta.time, meta.weather)),
        g.rank !== null && g.total !== null ? spec('Leaderboard', `${ordinal(g.rank)} of ${g.total}`) : null)], !stale, false);
    this.found = g; this.art.replaceChildren(mapPic(meta.place, 'dp-link__pic'));
  }
  focusTarget(): HTMLElement { return !this.race.hidden ? this.race : !this.again.hidden ? this.again : this.menu; }

  private set(title: string, time: string, body: HTMLElement[], race: boolean, again: boolean): void {
    this.found = null; this.title.textContent = title; this.time.textContent = time; this.time.hidden = !time; this.body.replaceChildren(...body); this.race.hidden = !race; this.again.hidden = !again; this.art.replaceChildren();
  }
}
