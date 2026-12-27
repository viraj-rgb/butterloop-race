import { CARS } from '../core/cars.ts';
import { MAPS, MODES } from '../core/modes.ts';
import type { RaceState, ResultRow, Settings } from '../core/types.ts';
import { h } from './dom.ts';
import { dragResults } from './drag-results.ts';
import { lengthLabel } from './drag-copy.ts';
import { lapLines, MEDAL_LABEL, medalProgress, positionGaps } from './flow.ts';
import { formatDelta, formatPoints, formatTime, ordinal } from './format.ts';
import { btn, masthead, screen } from './kit.ts';

/** Results, shaped by what decides the mode: finishing order, drift points or the clock. */

export interface ResultInfo { place: number; newBestLap: boolean; newBestTime: boolean; newBestScore: boolean; /** A race in a live room, and whether others are still driving. */ online?: { readonly open: boolean } | null }

const PLACE_WORD = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth'];
const colourOf = (r: ResultRow): string => CARS[r.car]?.colours[r.colour]?.body ?? '#888';

export class ResultsScreen {
  readonly el: HTMLElement;
  readonly again: HTMLButtonElement;
  private readonly kicker = h('p', 'dp-res__kicker');
  private readonly big = h('p', 'dp-res__big');
  private readonly verdict = h('p', 'dp-res__verdict');
  private readonly badges = h('div', 'dp-badges');
  private readonly body = h('div', 'dp-res__body');
  private readonly setup: HTMLButtonElement; private readonly menu: HTMLButtonElement;

  constructor(onAgain: () => void, onSetup: () => void, onMenu: () => void, post: HTMLElement | null = null) {
    this.again = btn('Race again', onAgain, 'dp-btn dp-btn--go');
    this.setup = btn('Change setup', onSetup, 'dp-btn'); this.menu = btn('Main menu', onMenu, 'dp-btn dp-btn--quiet');
    const sheetEl = h('div', 'dp-sheet dp-sheet--wide dp-sheet--results',
      masthead('Result'),
      h('header', 'dp-res__head', this.big, h('div', 'dp-res__side', this.kicker, this.verdict, this.badges)),
      h('div', 'dp-sheet__body', post, this.body),
      h('div', 'dp-sheet__foot', this.again, this.setup, this.menu));
    this.el = screen('results', 'Results', sheetEl);
  }

  show(rows: readonly ResultRow[], info: ResultInfo, state: RaceState, units: Settings['units'] = 'kmh'): void {
    const cfg = state.config, m = MODES[cfg.mode];
    const sorted = [...rows].sort((a, b) => a.place - b.place);
    const solo = sorted.length <= 1;
    this.reset(); const online = info.online ?? null; this.again.firstElementChild!.textContent = online ? 'Back to the room' : 'Race again'; this.setup.hidden = this.menu.hidden = online !== null;
    this.el.dataset.rank = m.rank;
    this.kicker.textContent = `${m.name}, ${MAPS[cfg.map].name}, ${lengthLabel(cfg.mode, cfg.laps)}`;
    const badge = (on: boolean, text: string): HTMLElement | null => (on ? h('span', { class: 'dp-badge', text }) : null);
    this.badges.replaceChildren(...[badge(info.newBestTime, 'New best time'), badge(info.newBestScore, 'New best score'), badge(info.newBestLap, cfg.mode === 'drag' ? 'New best run' : 'New best lap')].filter((b): b is HTMLElement => b !== null));
    if (state.drag) { const v = dragResults(state, units); this.big.textContent = v.big; this.verdict.textContent = v.verdict; this.body.replaceChildren(...v.body); }
    else if (m.rank === 'time' || (solo && m.rank === 'position')) this.showTime(sorted, state);
    else if (m.rank === 'score' && solo) this.showDrift(sorted, state);
    else this.showOrder(sorted, info, m.rank === 'score');
  }

  /** Finishing order: a podium, then the full classification. */
  private showOrder(rows: readonly ResultRow[], info: ResultInfo, byScore: boolean): void {
    const me = rows.find((r) => r.isPlayer);
    this.big.textContent = ordinal(info.place);
    this.verdict.textContent = info.place === 1 ? (byScore ? 'Most points. You won.' : 'You won.') : `You finished ${PLACE_WORD[info.place - 1] ?? ordinal(info.place)}${byScore && me ? ` with ${formatPoints(me.score)} points` : ''}.`;
    const gaps = positionGaps(rows.map((r) => r.time));
    const fastest = rows.reduce<number | null>((x, r) => (r.bestLap !== null && (x === null || r.bestLap < x) ? r.bestLap : x), null);
    const mine = rows.find((r) => r.isPlayer); if (mine?.retired) { this.verdict.textContent = 'The race ended before you were home.'; }
    const open = info.online?.open ?? false, still = (r: ResultRow): string | null => (r.retired ? 'Out' : open && r.estimated ? 'Racing' : null);
    const value = (r: ResultRow, i: number): string => still(r) ?? (byScore ? `${formatPoints(r.score)} pts` : i === 0 ? formatTime(r.time) : formatDelta(gaps[i]!, 3));
    const podium = h('ol', { class: 'dp-podium', 'aria-label': 'Podium' }, ...[1, 0, 2].filter((i) => rows[i]).map((i) => {
      const r = rows[i]!;
      return h('li', { class: `dp-podium__step dp-podium__step--${i + 1}${r.isPlayer ? ' is-me' : ''}` },
        h('span', { class: 'dp-podium__pos', text: String(i + 1) }),
        h('span', { class: 'dp-podium__name', text: r.name }),
        h('span', { class: 'dp-podium__car', text: CARS[r.car]?.name ?? '' }),
        h('span', { class: 'dp-podium__val', text: value(r, i) + (r.estimated && !still(r) ? ' est.' : '') }));
    }));
    const head = h('tr', null, h('th', { scope: 'col', class: 'n', text: 'Pos' }), h('th', { scope: 'col', text: 'Driver' }),
      h('th', { scope: 'col', class: 'n', text: byScore ? 'Points' : 'Time' }), h('th', { scope: 'col', class: 'n', text: byScore ? 'Time' : 'Gap' }), h('th', { scope: 'col', class: 'n', text: 'Best lap' }));
    const body = rows.map((r, i) => h('tr', { class: r.isPlayer ? 'is-me' : '' },
      h('td', { class: 'n dp-table__pos', text: String(r.place) }),
      h('td', null, h('span', 'dp-table__name', h('span', { class: 'dp-dot', style: `--c:${colourOf(r)}`, 'aria-hidden': 'true' }), h('span', { text: r.name }), h('span', { class: 'dp-table__car', text: CARS[r.car]?.name ?? '' }))),
      h('td', { class: 'n dp-mono', text: byScore ? formatPoints(r.score) : still(r) ?? formatTime(r.time) + (r.estimated ? ' est.' : '') }),
      h('td', { class: 'n dp-mono dp-table__gap', text: byScore ? still(r) ?? formatTime(r.time) : gaps[i] === null || still(r) ? '' : formatDelta(gaps[i]!, 3) }),
      h('td', { class: `n dp-mono${r.bestLap !== null && r.bestLap === fastest ? ' is-fastest' : ''}`, text: formatTime(r.bestLap) })));
    this.body.replaceChildren(podium, h('table', 'dp-table', h('thead', null, head), h('tbody', null, ...body)));
  }

  /** A solo drift run: points, the medal, and how far the next one is. */
  private showDrift(rows: readonly ResultRow[], state: RaceState): void {
    const me = rows[0]!, cfg = state.config, p = medalProgress(cfg.map, cfg.laps, me.score);
    this.big.textContent = formatPoints(me.score);
    this.big.classList.add('is-points');
    this.verdict.textContent = p?.medal ? `${MEDAL_LABEL[p.medal]} medal.` : 'No medal this time.';
    const parts: Node[] = [];
    if (p) {
      const marks = (['bronze', 'silver', 'gold'] as const).map((k) => h('span', { class: `dp-medalbar__mark dp-medalbar__mark--${k}${p.medal && p.targets[k] <= me.score ? ' is-won' : ''}`, style: `--at:${(p.targets[k] / p.targets.gold) * 100}%` },
        h('span', { text: `${MEDAL_LABEL[k]} ${formatPoints(p.targets[k])}` })));
      parts.push(h('div', { class: 'dp-medalbar', role: 'img', 'aria-label': `${formatPoints(me.score)} of ${formatPoints(p.targets.gold)} points for gold` },
        h('span', { class: 'dp-medalbar__fill', style: `transform:scaleX(${p.fraction})` }), ...marks));
      parts.push(h('p', { class: 'dp-lede', text: p.next ? `${formatPoints(p.need)} more points for ${MEDAL_LABEL[p.next].toLowerCase()}.` : 'Gold. Nothing left to win here but a higher score.' }));
    }
    parts.push(this.lapTable(state.player.lapTimes));
    this.body.replaceChildren(...parts);
  }

  /** Against the clock: total time and every lap against the best one. */
  private showTime(rows: readonly ResultRow[], state: RaceState): void {
    const me = rows.find((r) => r.isPlayer) ?? rows[0]!;
    this.big.textContent = formatTime(me.time);
    this.big.classList.add('is-time');
    this.verdict.textContent = me.bestLap !== null ? `Best lap ${formatTime(me.bestLap)}.` : 'No full lap set.';
    this.body.replaceChildren(this.lapTable(state.player.lapTimes));
  }

  private lapTable(lapTimes: readonly number[]): HTMLElement {
    const lines = lapLines(lapTimes);
    if (!lines.length) return h('p', { class: 'dp-lede', text: 'No laps completed.' });
    return h('table', 'dp-table dp-table--laps',
      h('thead', null, h('tr', null, h('th', { scope: 'col', class: 'n', text: 'Lap' }), h('th', { scope: 'col', class: 'n', text: 'Time' }), h('th', { scope: 'col', class: 'n', text: 'To best' }))),
      h('tbody', null, ...lines.map((l) => h('tr', { class: l.best ? 'is-me' : '' },
        h('td', { class: 'n dp-table__pos', text: String(l.lap) }),
        h('td', { class: 'n dp-mono', text: formatTime(l.time) }),
        h('td', { class: `n dp-mono${l.best ? ' is-fastest' : ''}`, text: l.best ? 'Best' : formatDelta(l.delta, 3) })))));
  }

  /** Clear per-result styling before the next show. */
  reset(): void { this.big.classList.remove('is-points', 'is-time'); }
}
