import { CARS } from '../core/cars.ts';
import { MAPS, MODE_IDS, MODES, type ModeId } from '../core/modes.ts';
import type { Best } from '../core/types.ts';
import { h } from './dom.ts';
import { etLabel } from './drag-copy.ts';
import { recordCount, recordRows } from './flow.ts';
import { formatPoints, formatTime, lapsLabel } from './format.ts';
import type { ShareList } from './ghost-share.ts';
import { recordNote } from './conditions-copy.ts';
import { btn, masthead, PICK_EVENT, screen, tabRow, type Sound } from './kit.ts';

/** Records: best lap, race time and drift score, by mode, place and car. */

export class RecordsScreen {
  readonly el: HTMLElement;
  private readonly tabs = new Map<ModeId, HTMLButtonElement>();
  private readonly body = h('div', 'dp-recs');
  private mode: ModeId = 'race';
  private best: Readonly<Record<string, Best>> = {};

  constructor(private readonly sound: (k: Sound) => void, onBack: () => void, onBoards: (() => void) | null = null, private readonly share: ShareList | null = null) {
    const tabs = tabRow('Mode');
    for (const id of MODE_IDS) {
      const b = h('button', { type: 'button', class: 'dp-f dp-tab', 'aria-pressed': 'false' }, h('span', { class: 'dp-tab__text', text: MODES[id].name }), h('span', 'dp-tab__n'));
      b.addEventListener('click', () => { this.sound('select'); this.select(id); });
      b.addEventListener(PICK_EVENT, () => this.select(id));
      this.tabs.set(id, b);
      tabs.lastElementChild!.before(b);
    }
    const sheetEl = h('div', 'dp-sheet dp-sheet--wide',
      masthead('Records'), h('h2', { class: 'dp-h', text: 'Records' }),
      h('p', { class: 'dp-lede', text: 'Your best on this device, for every mode, place and car.' }),
      tabs, h('div', 'dp-sheet__body', this.body, share?.el ?? null),
      h('div', 'dp-sheet__foot', btn('Back', onBack, 'dp-btn'), onBoards ? btn('Leaderboards', onBoards, 'dp-btn dp-btn--quiet') : null));
    this.el = screen('records', 'Records', sheetEl);
  }

  open(best: Readonly<Record<string, Best>>, mode: ModeId): void {
    this.best = best;
    for (const [id, b] of this.tabs) {
      const n = recordCount(best, id);
      b.lastElementChild!.textContent = n ? String(n) : '';
    }
    this.select(mode, true);
  }

  focusTarget(): HTMLElement | null { return this.tabs.get(this.mode) ?? null; }

  private select(id: ModeId, force = false): void {
    if (id === this.mode && !force) return;
    this.mode = id;
    void this.share?.show(id === 'trial');
    for (const [k, b] of this.tabs) b.setAttribute('aria-pressed', String(k === id));
    const m = MODES[id], rows = recordRows(this.best, id);
    if (!rows.length) {
      this.body.replaceChildren(h('div', 'dp-empty',
        h('p', { class: 'dp-empty__big', text: 'Nothing here yet' }),
        h('p', { text: `Finish a ${m.name.toLowerCase()} and your best ${m.rank === 'score' ? 'scores' : 'times'} land here.` })));
      return;
    }
    const score = m.rank === 'score';
    const head = h('tr', null, h('th', { scope: 'col', text: 'Place' }), h('th', { scope: 'col', text: 'Car' }),
      h('th', { scope: 'col', class: 'n', text: id === 'drag' ? 'Best run' : 'Best lap' }), h('th', { scope: 'col', class: 'n', text: id === 'drag' ? '' : score ? 'Best score' : 'Best race' }));
    const body = rows.map((r) => {
      const list = score ? r.scores.map(([l, v]) => `${formatPoints(v)} (${lapsLabel(l)})`) : r.times.map(([l, v]) => `${formatTime(v)} (${lapsLabel(l)})`);
      return h('tr', { 'data-place': r.map },
        h('th', { scope: 'row' }, h('span', { class: 'dp-swatchdot', 'aria-hidden': 'true' }), MAPS[r.map].name, r.surface ? h('small', { class: 'dp-row__note', text: recordNote(r.surface) }) : null),
        h('td', { text: CARS[r.car].name }),
        h('td', { class: 'n dp-mono', text: id === 'drag' ? etLabel(r.lap) : formatTime(r.lap) }),
        h('td', { class: 'n dp-mono dp-recs__multi' }, ...(list.length ? list.map((t) => h('span', { text: t })) : [h('span', { text: id === 'drag' ? '' : '\u2013' })])));
    });
    this.body.replaceChildren(h('table', 'dp-table', h('thead', null, head), h('tbody', null, ...body)));
  }
}
