import { CAR_CLASSES, type CarClass, CARS, CARS_BY_CLASS, type CarId } from '../core/cars.ts';
import { isIndoor, type SurfaceClass, surfaceClass, type WeatherId } from '../core/conditions.ts';
import { MAPS, type MapId, MODES } from '../core/modes.ts';
import { fetchLaps } from '../net/boards.ts';
import { type Trouble, troubleText } from '../net/config.ts';
import type { Player } from '../net/player.ts';
import type { Board, LapRow } from '../net/wire.ts';
import { Choice } from './controls.ts';
import { h } from './dom.ts';
import { formatDelta, formatTime, ordinal } from './format.ts';
import { carDot, conditionsLabel, SURFACE_LABEL } from './ghost-parts.ts';
import { btn, masthead, screen, type Sound } from './kit.ts';

/** Leaderboards: the best lap of every driver by place, car and surface. */

export interface BoardsCtx { sound(k: Sound): void; player: Player; tint(m: MapId): void; /** Fetches this lap and starts a race against it. Resolves when that has worked or failed. */ race(row: LapRow): Promise<void>; back(): void }
export interface BoardFilter { place: MapId; car: CarId; surface: SurfaceClass }

/** Left and right may be held down: only the last choice is asked for. */
const SETTLE_MS = 220;
const SURFACES: readonly SurfaceClass[] = ['dry', 'wet', 'snow'];
const opts = <T extends string>(ids: readonly T[], label: (v: T) => string): { value: T; label: string }[] => ids.map((value) => ({ value, label: label(value) }));
const th = (text: string, cls = ''): HTMLElement => h('th', { scope: 'col', class: cls || null, text });

export class BoardsScreen {
  readonly el: HTMLElement;
  private f: BoardFilter = { place: 'dragon', car: 'sports', surface: 'dry' };
  private readonly place: Choice<MapId>; private readonly group: Choice<CarClass>; private readonly car: Choice<CarId>; private readonly surface: Choice<SurfaceClass>;
  private readonly count = h('p', { class: 'dp-boards__count', role: 'status' }); private readonly body = h('div', 'dp-boards__body');
  private timer = 0; private stop: AbortController | null = null; private busy = false;

  constructor(private readonly ctx: BoardsCtx) {
    const move = (): void => ctx.sound('move');
    this.place = new Choice<MapId>('Place', opts(MODES.trial.maps, (m) => MAPS[m].name), 'dragon', (place) => this.patch({ place }), move);
    this.group = new Choice<CarClass>('Class', opts(CAR_CLASSES, (k) => k), 'Sports', (k) => this.patch({ car: CARS_BY_CLASS[k][0]! }), move);
    this.car = new Choice<CarId>('Car', opts(CARS_BY_CLASS.Sports, (c) => CARS[c].name), 'sports', (car) => this.patch({ car }), move);
    this.surface = new Choice<SurfaceClass>('Surface', opts(SURFACES, (s) => SURFACE_LABEL[s]), 'dry', (surface) => this.patch({ surface }), move);
    const box = (label: string, c: { el: HTMLElement }): HTMLElement => h('div', 'dp-boards__filter', h('span', { class: 'dp-cap', text: label }), c.el);
    const sheetEl = h('div', 'dp-sheet dp-sheet--wide', masthead('Leaderboards'), h('div', 'dp-boards__top', h('h2', { class: 'dp-h', text: 'Leaderboards' }), this.count),
      h('div', 'dp-boards__filters', box('Place', this.place), box('Class', this.group), box('Car', this.car), box('Surface', this.surface)), h('div', 'dp-sheet__body', this.body), h('div', 'dp-sheet__foot', btn('Back', () => ctx.back(), 'dp-btn')));
    this.el = screen('boards', 'Leaderboards', sheetEl);
  }

  open(from: Partial<Omit<BoardFilter, 'surface'>> & { weather?: WeatherId }): void {
    const place = from.place && MODES.trial.maps.includes(from.place) ? from.place : this.f.place;
    this.f = this.fit({ place, car: from.car && MODES.trial.cars.includes(from.car) ? from.car : this.f.car, surface: from.weather ? surfaceClass(from.weather) : this.f.surface });
    this.render(); this.load(0);
  }
  close(): void { window.clearTimeout(this.timer); this.stop?.abort(); this.stop = null; }
  focusTarget(): HTMLElement { return this.place.el; }

  private fit(f: BoardFilter): BoardFilter { return isIndoor(f.place) ? { ...f, surface: 'dry' } : f; }
  private patch(p: Partial<BoardFilter>): void { this.f = this.fit({ ...this.f, ...p }); this.render(); this.load(SETTLE_MS); }

  private render(): void {
    const { f } = this; this.place.set(f.place); this.group.set(CARS[f.car].class); this.car.setOptions(opts(CARS_BY_CLASS[CARS[f.car].class], (c) => CARS[c].name), f.car); this.surface.setOptions(opts(isIndoor(f.place) ? ['dry'] : SURFACES, (s) => SURFACE_LABEL[s]), f.surface); this.ctx.tint(f.place);
  }

  private load(after: number): void {
    this.close(); const { f } = this, stop = this.stop = new AbortController(), secret = this.ctx.player.secret; this.count.textContent = '';
    // The old rows stay, greyed, until the new ones are here: less flicker than an empty sheet.
    if (this.body.querySelector('table')) this.body.classList.add('is-old'); else this.message('Reading the board', '');
    this.timer = window.setTimeout(() => {
      void fetchLaps({ place: f.place, car: f.car, surface: f.surface }, secret, { signal: stop.signal }).then((r) => {
        if (stop.signal.aborted) return; this.body.classList.remove('is-old');
        if (!r.ok) { this.trouble(r.error); return; }
        if (!r.data.total) { this.message('Nobody yet', `No lap of ${MAPS[f.place].name} in the ${CARS[f.car].name} so far. Drive a time trial and the top row is yours.`); return; }
        this.count.textContent = `${r.data.total} ${r.data.total === 1 ? 'driver' : 'drivers'}${r.data.me ? `, you are ${ordinal(r.data.me.rank)}` : ''}`;
        this.body.replaceChildren(this.table(r.data));
      });
    }, after);
  }

  private message(big: string, text: string, ...more: HTMLElement[]): void { this.body.classList.remove('is-old'); this.body.replaceChildren(h('div', 'dp-empty', h('p', { class: 'dp-empty__big', text: big }), h('p', { text }), ...more)); }
  private trouble(e: Trouble): void {
    if (e === 'off') { this.message('Not available', `${troubleText(e)} Your own best times are under Records.`); return; }
    this.message(e === 'offline' ? 'No connection' : 'No answer', troubleText(e), h('div', 'dp-actions', btn('Try again', () => { this.ctx.sound('select'); this.load(0); this.focusTarget().focus({ preventScroll: true }); }, 'dp-btn')));
  }

  private driver(r: LapRow, me: boolean): HTMLElement { return h('td', null, h('span', 'dp-table__name', carDot(this.f.car, r.colour), h('span', { text: r.name }), me ? h('span', { class: 'dp-table__car', text: 'You' }) : null)); }

  /** Rows, then the player's own below a gap when it stands further down. */
  private table(b: Board<LapRow>): HTMLElement {
    const first = b.rows[0]?.micros ?? 0, head = [th('', 'n'), th('Driver'), th('Lap', 'n'), th('Gap', 'n'), th('Conditions', 'dp-boards__cond'), th('')];
    const row = (r: LapRow, me: boolean): HTMLElement => {
      const go = btn('Race', () => void this.race(r, go), 'dp-btn dp-boards__race'); go.setAttribute('aria-label', `Race the ghost of ${r.name}, ${formatTime(r.micros / 1e6)}`);
      return h('tr', { class: me ? 'is-me' : null }, h('td', { class: 'n dp-table__pos', text: String(r.rank) }), this.driver(r, me), h('td', { class: 'n dp-mono', text: formatTime(r.micros / 1e6) }), h('td', { class: 'n dp-mono dp-table__gap', text: r.micros === first ? '' : formatDelta((r.micros - first) / 1e6, 3) }), h('td', { class: 'dp-boards__cond', text: conditionsLabel(r.time, r.weather) }), h('td', 'n', go));
    };
    const mine = b.me?.rank, body = b.rows.map((r) => row(r, r.rank === mine));
    if (b.me && !b.rows.some((r) => r.rank === mine)) body.push(h('tr', { class: 'dp-boards__gap', 'aria-hidden': 'true' }, h('td', { colspan: head.length })), row(b.me, true));
    return h('table', 'dp-table dp-boards__laps', h('thead', null, h('tr', null, ...head)), h('tbody', null, ...body));
  }

  private async race(row: LapRow, b: HTMLButtonElement): Promise<void> {
    if (this.busy) return; this.busy = true; const text = b.firstElementChild!; text.textContent = 'Fetching';
    try { await this.ctx.race(row); } finally { this.busy = false; text.textContent = 'Race'; }
  }
}
