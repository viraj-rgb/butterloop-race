import './hud-score.css';
import { CARS } from '../core/cars.ts';
import { DRIFT_MEDALS, MODES, type Medal } from '../core/modes.ts';
import type { CarState, RaceState } from '../core/types.ts';
import { Bar, Flag, h, Slot } from './dom.ts';
import { formatPoints, GROUP } from './format.ts';
import { Digits, type HudEnv, type HudPart } from './hud-kit.ts';

/** Top left in the modes ranked by points: the score in a flag, the way to the next medal, and in a battle the table of scores. */

const MEDALS: readonly Medal[] = ['bronze', 'silver', 'gold'];
const MEDAL_WORD: Readonly<Record<Medal, string>> = { bronze: 'bronze', silver: 'silver', gold: 'gold' };
const BOARD_ROWS = 4, BOARD_REFRESH = 0.25;
const PLACES = ['1', '2', '3', '4', '5', '6', '7', '8'];

const span = (cls: string, text = ''): HTMLSpanElement => h('span', { class: cls, text });
/** Digits shows every cell at full width; a thousands gap should be as narrow as a point. */
function narrowGroups(d: Digits): void {
  const kids = d.el.children;
  for (let i = 0; i < kids.length; i++) if (kids[i]!.textContent === GROUP) kids[i]!.classList.add('is-mark');
}

interface Row { el: HTMLLIElement; pos: Slot; bar: HTMLSpanElement; name: Slot; pts: Digits; me: Flag; id: number; score: number }
interface Segment { fill: Bar; won: Flag }

export class ScorePanel implements HudPart {
  readonly el: HTMLDivElement;
  private readonly total = new Digits('rh-score__total');
  private readonly sideCap: Slot; private readonly sideNum = new Digits('rh-score__num'); private readonly sideWord: Slot;
  private readonly medals: HTMLDivElement; private readonly segs: Segment[] = [];
  private readonly board = h('ol', 'rh-score__board');
  private readonly sideEl: HTMLDivElement;
  private readonly rows: Row[] = [];
  private readonly order: CarState[] = [];
  private readonly targets = [0, 0, 0];
  private hasMedals = false; private solo = true;
  private last = -1; private place = -1; private slow = BOARD_REFRESH;

  constructor(_env: HudEnv) {
    const cap = span('rh-cap rh-score__cap'), word = span('rh-score__word');
    this.sideCap = new Slot(cap); this.sideWord = new Slot(word);
    this.medals = h('div', 'rh-score__medals');
    for (const m of MEDALS) {
      const fill = span('rh-score__fill'), seg = h('span', { class: 'rh-score__seg', 'data-medal': m }, fill);
      this.medals.append(seg); this.segs.push({ fill: new Bar(fill, 80), won: new Flag(seg, 'is-won') });
    }
    for (let i = 0; i < BOARD_ROWS; i++) {
      const pos = span('rh-score__pos'), bar = span('rh-score__bar'), name = span('rh-score__name'), pts = new Digits('rh-score__pts');
      const el = h('li', 'rh-score__row', pos, bar, name, pts.el);
      this.board.append(el);
      this.rows.push({ el, pos: new Slot(pos), bar, name: new Slot(name), pts, me: new Flag(el, 'is-me'), id: -1, score: -1 });
    }
    this.sideEl = h('div', 'rh-score__side', cap, h('span', 'rh-score__val', this.sideNum.el, word));
    this.el = h('div', { class: 'rh-score', 'aria-hidden': 'true' },
      h('div', 'rh-score__head', h('div', 'rh-score__flag', this.total.el, span('rh-score__unit', 'pts')), this.sideEl),
      this.medals, this.board);
  }

  configure(state: RaceState): void {
    const cfg = state.config, m = DRIFT_MEDALS[cfg.map], laps = Math.max(1, cfg.laps);
    this.el.hidden = MODES[cfg.mode].rank !== 'score';
    this.solo = cfg.rivals === 0 || state.cars.length <= 1;
    this.hasMedals = this.solo && !!m;
    for (let k = 0; k < MEDALS.length; k++) this.targets[k] = m ? m[MEDALS[k]!] * laps : 0;
    this.medals.hidden = !this.hasMedals; this.board.hidden = this.solo; this.sideEl.hidden = this.solo && !this.hasMedals;
    this.reset();
  }

  reset(): void {
    this.last = -1; this.place = -1; this.slow = BOARD_REFRESH;
    for (const r of this.rows) { r.id = -1; r.score = -1; }
  }

  update(state: RaceState, dt: number): void {
    if (this.el.hidden) return;
    const s = Math.max(0, Math.round(state.player.score));
    if (s !== this.last) {
      this.last = s; this.total.set(formatPoints(s)); narrowGroups(this.total);
      if (this.hasMedals) this.showMedals(s);
    }
    if (this.solo) return;
    this.slow += dt;
    if (this.slow < BOARD_REFRESH) return;
    this.slow = 0;
    this.showBoard(state);
  }

  dispose(): void { /* nothing held */ }

  private side(cap: string, num: string, word: string): void {
    this.sideCap.set(cap); this.sideNum.set(num); narrowGroups(this.sideNum); this.sideWord.set(word);
  }

  /** Three segments, one per medal, each filling from the one before it. */
  private showMedals(s: number): void {
    let next = -1;
    for (let k = 0; k < MEDALS.length; k++) {
      const from = k === 0 ? 0 : this.targets[k - 1]!, to = this.targets[k]!, seg = this.segs[k]!;
      seg.fill.set(to > from ? (s - from) / (to - from) : 0); seg.won.set(s >= to);
      if (next < 0 && s < to) next = k;
    }
    if (next < 0) this.side('Medal', '', 'Gold');
    else this.side(`To ${MEDAL_WORD[MEDALS[next]!]}`, formatPoints(this.targets[next]! - s), '');
  }

  /** The top of the table by points, with the player always on it. */
  private showBoard(state: RaceState): void {
    const o = this.order;
    o.length = 0;
    for (let i = 0; i < state.cars.length; i++) o.push(state.cars[i]!);
    for (let i = 1; i < o.length; i++) { // insertion sort: tiny lists, no allocation
      const c = o[i]!; let j = i - 1;
      while (j >= 0 && o[j]!.score < c.score) { o[j + 1] = o[j]!; j--; }
      o[j + 1] = c;
    }
    let mine = 0;
    for (let i = 0; i < o.length; i++) if (o[i]!.isPlayer) mine = i;
    if (mine !== this.place) { this.place = mine; this.side('Place', `${mine + 1}/${o.length}`, ''); }
    for (let r = 0; r < BOARD_ROWS; r++) {
      const i = r === BOARD_ROWS - 1 && mine >= BOARD_ROWS ? mine : r, row = this.rows[r]!, c = o[i];
      row.el.hidden = !c;
      if (!c) continue;
      row.pos.set(PLACES[i] ?? String(i + 1));
      if (c.id !== row.id) {
        row.id = c.id; row.score = -1; row.name.set(c.name); row.me.set(c.isPlayer);
        row.bar.style.background = (CARS[c.car].colours[c.colour] ?? CARS[c.car].colours[0]!).body;
      }
      const pts = Math.max(0, Math.round(c.score));
      if (pts !== row.score) { row.score = pts; row.pts.set(formatPoints(pts)); narrowGroups(row.pts); }
    }
  }
}
