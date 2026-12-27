import { courseLength, courseOutline } from './course-outline.ts';
import { CARS, type CarId } from '../core/cars.ts';
import { MAP_IDS, MAPS, MODE_IDS, MODES, type MapId, type ModeId } from '../core/modes.ts';
import type { Best, Difficulty, Settings } from '../core/types.ts';
import { mapPic, modePic, two } from './art.ts';
import { CarInfo, type CarInfoCtx } from './carinfo.ts';
import { CarRail } from './car-rail.ts';
import type { SurfaceClass, TimeId, WeatherId } from '../core/conditions.ts';
import { bestKey, DIFFICULTIES } from '../core/save.ts';
import type { GhostChoice } from '../net/player.ts';
import { gripLine, groundLabel, hourLabel, offersConditions, recordNote, timeOptions, weatherOptions } from './conditions-copy.ts';
import { Choice, row } from './controls.ts';
import { DIFFICULTY_LABEL, RANK_LABEL } from './copy.ts';
import { h } from './dom.ts';
import { etLabel, lengthWord } from './drag-copy.ts';
import { GEAR_OPTIONS } from './system.ts';
import { carsLabel, fitConfig, nextStep, offersDifficulty, prevStep, rivalsLabel, setupSteps, withMode, withPlace, type SetupConfig, type SetupStep } from './flow.ts';
import { formatPoints, formatTime, lapsLabel } from './format.ts';
import { btn, masthead, reveal, screen, spec } from './kit.ts';
import { Rail } from './rail.ts';

/** Event setup: mode, place, car, then laps, rivals and a big Start. */

export interface PlayCtx extends CarInfoCtx {
  colours(): Readonly<Record<CarId, number>>;
  best(): Readonly<Record<string, Best>>;
  tint(map: MapId): void;
  car(id: CarId): void;
  start(cfg: SetupConfig): void;
  exit(): void;
  touch(): boolean;
  /** Gears on the drag strip, kept in the settings. */
  gears(): Settings['dragGears'];
  setGears(g: Settings['dragGears']): void;
  /** Whose lap to race in a time trial. `rival` is the name of the last one picked for this place, car and surface. */
  ghost: { get(): GhostChoice; set(g: GhostChoice): void; rival(cfg: SetupConfig): Promise<string | null>; online: boolean } | null;
}

const STEP_LABEL: Readonly<Record<SetupStep, string>> = { mode: 'Mode', place: 'Place', car: 'Car', race: 'Race' };
const STEP_ASK: Readonly<Record<SetupStep, string>> = { mode: 'Choose how to race', place: 'Choose a place', car: 'Choose a car', race: 'Set the race' };
const listOf = (xs: readonly string[]): string => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} or ${xs[xs.length - 1]}`);

/** Own best first: it is also what an unknown choice falls back to. */
const ghostOptions = (rival: string | null, online: boolean): { value: GhostChoice; label: string }[] => [{ value: 'mine', label: 'My best' }, ...(rival ? [{ value: 'rival' as const, label: rival }] : []), ...(online ? [{ value: 'top' as const, label: 'The leader' }] : []), { value: 'none', label: 'None' }];

export class PlayScreen {
  readonly el: HTMLElement;
  private cfg: SetupConfig;
  private step: SetupStep = 'mode';
  private shownMode: ModeId = 'race';
  private shownMap: MapId = 'dragon';
  private readonly steps = h('ol', { class: 'dp-steps', 'aria-label': 'Setup steps' });
  private readonly ask = h('p', 'dp-play__ask');
  private readonly num = h('span', { class: 'dp-play__num', 'aria-hidden': 'true' });
  private readonly name = h('h2', 'dp-h dp-play__name');
  private readonly modePane = h('div', 'dp-pane');
  private readonly placePane = h('div', 'dp-pane');
  private readonly racePane = h('div', 'dp-pane');
  private readonly carInfo: CarInfo;
  private readonly modes: Rail<ModeId>;
  private readonly maps: Rail<MapId>;
  private readonly cars: CarRail;
  private readonly next: HTMLButtonElement;
  private readonly laps: Choice<number>;
  private readonly rivals: Choice<number>;
  private readonly difficulty: Choice<Difficulty>;
  private readonly diffRow: HTMLElement; private readonly lapsRow: HTMLElement; private readonly gearRow: HTMLElement; private readonly gears: Choice<Settings['dragGears']>;
  private readonly ghost: Choice<GhostChoice>; private readonly ghostRow: HTMLElement; private ghostTurn = 0;
  private readonly time: Choice<TimeId>; private readonly weather: Choice<WeatherId>; private readonly timeRow: HTMLElement; private readonly weatherRow: HTMLElement;
  /** What the chosen weather does to the driving. */
  private readonly grip = h('small', { class: 'dp-row__note dp-row__note--grip', 'aria-live': 'polite' });
  private readonly ticket = h('div', { class: 'dp-ticket', role: 'group', 'aria-label': 'Your event' });
  private readonly record = h('p', 'dp-record');

  constructor(private readonly ctx: PlayCtx, initial: SetupConfig) {
    this.cfg = fitConfig(initial);
    const touch = (): boolean => ctx.touch();
    this.modes = new Rail<ModeId>('Modes', MODE_IDS.map((id, i) => ({ id, pic: modePic(id), num: two(i + 1), title: MODES[id].name, sub: MODES[id].blurb })),
      { preview: (id) => this.previewMode(id), choose: (id) => this.chooseMode(id), touch });
    this.maps = new Rail<MapId>('Places', MAP_IDS.map((id, i) => ({ id, pic: mapPic(id), num: two(i + 1), title: MAPS[id].name, sub: MAPS[id].time, place: id })),
      { preview: (id) => this.previewMap(id), choose: (id) => this.chooseMap(id), touch });
    this.cars = new CarRail('Cars', (id) => this.previewCar(id), (id) => this.chooseCar(id), touch, () => ctx.sound('select'));
    this.carInfo = new CarInfo(ctx);

    const move = (): void => ctx.sound('move');
    const m0 = MODES[this.cfg.mode];
    this.laps = new Choice<number>('Laps', m0.laps.map((v) => ({ value: v, label: String(v) })), this.cfg.laps, (v) => this.patch({ laps: v }), move);
    this.rivals = new Choice<number>('Rivals', m0.rivals.map((v) => ({ value: v, label: rivalsLabel(v) })), this.cfg.rivals, (v) => this.patch({ rivals: v }), move);
    this.difficulty = new Choice<Difficulty>('Difficulty', DIFFICULTIES.map((v) => ({ value: v, label: DIFFICULTY_LABEL[v] })), this.cfg.difficulty, (v) => this.patch({ difficulty: v }), move);
    this.diffRow = row('Difficulty', this.difficulty.segmented().el); this.diffRow.classList.add('dp-row--words'); this.lapsRow = row('Laps', this.laps.segmented().el);
    this.gears = new Choice<Settings['dragGears']>('Gears', GEAR_OPTIONS, ctx.gears(), (v) => ctx.setGears(v), move); this.gearRow = row('Gears', this.gears.segmented().el);
    this.ghost = new Choice<GhostChoice>('Ghost', ghostOptions(null, false), 'mine', (v) => ctx.ghost?.set(v), move); this.ghostRow = row('Ghost', this.ghost.el);
    this.time = new Choice<TimeId>('Time of day', timeOptions(), this.cfg.time, (v) => this.patch({ time: v }), move); this.timeRow = row('Time', this.time.segmented().el);
    this.weather = new Choice<WeatherId>('Weather', weatherOptions(this.cfg.map, this.cfg.time), this.cfg.weather, (v) => this.patch({ weather: v }), move); this.weatherRow = row('Weather', this.weather.segmented().el);
    this.weatherRow.firstElementChild!.append(this.grip);
    this.time.el.dataset.kind = 'time'; this.weather.el.dataset.kind = 'weather';
    this.timeRow.classList.add('dp-row--tile'); this.weatherRow.classList.add('dp-row--tile');
    this.racePane.append(this.ticket, h('div', 'dp-rows', this.lapsRow, row('Rivals', this.rivals.segmented().el), this.diffRow, this.gearRow, this.ghostRow, this.timeRow, this.weatherRow), this.record);

    const back = btn('Back', () => this.back(), 'dp-btn');
    this.next = btn('Next', () => this.advance(), 'dp-btn dp-btn--go');
    const sheetEl = h('div', 'dp-sheet dp-sheet--play',
      masthead('Event setup'), this.steps,
      h('div', 'dp-play__head', this.num, h('div', null, this.ask, this.name)),
      h('div', 'dp-sheet__body', this.modePane, this.placePane, h('div', 'dp-pane dp-pane--car', this.carInfo.el), this.racePane),
      h('div', 'dp-sheet__foot dp-play__foot', back, this.next));
    const rails = h('div', 'dp-play__rails', this.modes.el, this.maps.el, this.cars.el);
    this.el = screen('play', 'Event setup', sheetEl, rails);
  }

  get config(): SetupConfig { return this.cfg; }
  get current(): SetupStep { return this.step; }

  open(cfg: SetupConfig, step: SetupStep = 'mode'): void {
    this.cfg = fitConfig(cfg);
    this.go(step, false);
  }

  /** Back one step, or out to the menu from the first. */
  back(): void {
    const p = prevStep(this.cfg.mode, this.step);
    this.ctx.sound('back');
    if (p) this.go(p, true); else this.ctx.exit();
  }

  /** What should hold focus when the screen is shown. */
  focusTarget(): HTMLElement | null {
    if (this.step === 'mode') return this.modes.current() ?? null;
    if (this.step === 'place') return this.maps.current() ?? null;
    if (this.step === 'car') return this.cars.current() ?? null;
    return this.next;
  }

  // Steps -------------------------------------------------------------------

  private go(step: SetupStep, focus: boolean): void {
    this.step = setupSteps(this.cfg.mode).includes(step) ? step : 'mode';
    this.el.dataset.step = this.step;
    this.renderSteps();
    this.ask.textContent = STEP_ASK[this.step];
    const nxt = nextStep(this.cfg.mode, this.step);
    this.next.firstElementChild!.textContent = nxt ? `Next: ${STEP_LABEL[nxt].toLowerCase()}` : 'Start race';
    this.next.classList.toggle('dp-btn--start', !nxt);
    this.ctx.tint(this.cfg.map);
    if (this.step === 'mode') { this.modes.select(this.cfg.mode); this.modes.resetPreview(); this.showMode(this.cfg.mode); }
    if (this.step === 'place') { this.maps.only(MODES[this.cfg.mode].maps); this.maps.select(this.cfg.map); this.maps.resetPreview(); this.showMap(this.cfg.map); }
    if (this.step === 'car') { this.cars.only(MODES[this.cfg.mode].cars); this.cars.select(this.cfg.car); this.cars.resetPreview(); this.previewCar(this.cfg.car); }
    if (this.step === 'race') this.showRace();
    if (focus) reveal(this.focusTarget());
  }

  private advance(): void {
    if (this.step === 'mode') this.chooseMode(this.shownMode);
    else if (this.step === 'place') this.chooseMap(this.shownMap);
    else if (this.step === 'car') this.chooseCar(this.carInfo.id);
    else { this.ctx.start(this.cfg); }
  }

  private forward(): void {
    const n = nextStep(this.cfg.mode, this.step);
    this.ctx.sound('select');
    if (n) this.go(n, true);
  }

  private renderSteps(): void {
    const all = setupSteps(this.cfg.mode), at = all.indexOf(this.step);
    this.steps.replaceChildren(...all.map((s, i) => {
      const b = h('button', { type: 'button', class: 'dp-steps__btn', disabled: i > at, tabindex: -1 },
        h('span', { class: 'dp-steps__n', text: String(i + 1) }), h('span', { text: STEP_LABEL[s] }));
      b.addEventListener('click', () => { if (i < at) { this.ctx.sound('back'); this.go(s, true); } });
      return h('li', { class: i < at ? 'is-done' : i === at ? 'is-now' : '', 'aria-current': i === at ? 'step' : null }, b);
    }));
  }

  // Mode --------------------------------------------------------------------

  private previewMode(id: ModeId): void { if (this.step === 'mode') this.showMode(id); }

  private showMode(id: ModeId): void {
    const m = MODES[id];
    this.shownMode = id;
    this.num.textContent = two(MODE_IDS.indexOf(id) + 1);
    this.name.textContent = m.name;
    const rivals = m.rivals.filter((r) => r > 0);
    this.modePane.replaceChildren(
      modePic(id, 'dp-pic--hero'),
      h('p', { class: 'dp-lede', text: m.blurb }),
      h('p', { class: 'dp-goal', text: m.goal }),
      h('dl', 'dp-specs dp-specs--wide',
        spec(m.maps.length === 1 ? 'Place' : 'Places', m.maps.map((p) => MAPS[p].name).join(', ')),
        spec(m.cars.length === 1 ? 'Car' : 'Cars', carsLabel(id)),
        spec(lengthWord(id), id === 'drag' ? `${listOf(m.laps.map(String))} runs` : listOf(m.laps.map(String))),
        spec('Rivals', rivals.length ? listOf(rivals.map(String)) : 'None, just you'),
        spec('Result', id === 'drag' ? 'Most runs won' : RANK_LABEL[m.rank])));
  }

  private chooseMode(id: ModeId): void {
    this.cfg = withMode(this.cfg, id);
    this.ctx.car(this.cfg.car);
    this.forward();
  }

  // Place -------------------------------------------------------------------

  private previewMap(id: MapId): void {
    if (this.step !== 'place') return;
    this.showMap(id);
    this.ctx.tint(id);
  }

  private showMap(id: MapId): void {
    const p = MAPS[id], look = withPlace(this.cfg, id);
    this.shownMap = id;
    this.num.textContent = two(MODES[this.cfg.mode].maps.indexOf(id) + 1);
    this.name.textContent = p.name;
    this.placePane.replaceChildren(
      h('div', 'dp-placehero', mapPic(id, 'dp-pic--hero'), courseOutline(id)),
      h('p', { class: 'dp-lede', text: p.blurb }),
      h('dl', 'dp-specs dp-specs--wide', spec('Setting', p.place), spec('Length', courseLength(id)), spec('Time', hourLabel(id, look)), spec('Surface', groundLabel(id, look.weather))),
      h('p', { class: 'dp-record', text: this.bestAt(this.cfg.mode, id) }));
  }

  private chooseMap(id: MapId): void {
    this.cfg = withPlace(this.cfg, id);
    this.forward();
  }

  // Car ---------------------------------------------------------------------

  private previewCar(id: CarId): void {
    if (this.step !== 'car') return;
    this.num.textContent = this.cars.numberOf(id);
    this.name.textContent = CARS[id].name;
    this.carInfo.show(id, this.ctx.colours()[id] ?? 0);
    this.ctx.car(id);
  }

  private chooseCar(id: CarId): void {
    this.cfg = fitConfig({ ...this.cfg, car: id });
    this.forward();
  }

  // Race --------------------------------------------------------------------

  private showRace(): void {
    const m = MODES[this.cfg.mode], c = this.cfg;
    this.num.textContent = '';
    this.name.textContent = m.name;
    this.laps.label = lengthWord(c.mode); this.lapsRow.firstElementChild!.textContent = lengthWord(c.mode); this.gearRow.hidden = c.mode !== 'drag'; this.gears.set(this.ctx.gears());
    this.laps.setOptions(m.laps.map((v) => ({ value: v, label: String(v) })), c.laps);
    this.rivals.setOptions(m.rivals.map((v) => ({ value: v, label: rivalsLabel(v) })), c.rivals);
    this.difficulty.set(c.difficulty);
    this.diffRow.hidden = !offersDifficulty(c.mode); this.renderConditions(); this.renderGhosts();
    const finish = CARS[c.car].colours[this.ctx.colours()[c.car] ?? 0]?.name ?? '';
    const line = (k: string, v: string, step: SetupStep | null): HTMLElement => {
      if (!step) return h('div', 'dp-ticket__row', h('span', { class: 'dp-ticket__k', text: k }), h('span', { class: 'dp-ticket__v', text: v }));
      const b = h('button', { type: 'button', class: 'dp-f dp-ticket__row', 'aria-label': `${k}: ${v}. Change` },
        h('span', { class: 'dp-ticket__k', text: k }), h('span', { class: 'dp-ticket__v', text: v }), h('span', { class: 'dp-ticket__edit', text: 'Change' }));
      b.addEventListener('click', () => { this.ctx.sound('back'); this.go(step, true); });
      return b;
    };
    this.ticket.replaceChildren(
      line('Mode', m.name, 'mode'),
      line('Place', MAPS[c.map].name, m.maps.length > 1 ? 'place' : null),
      line('Car', `${CARS[c.car].name}, ${finish}`, 'car'));
    this.renderRecord();
  }

  /** The rival's name has to be looked up, so the row is drawn without it first. */
  private renderGhosts(): void {
    const { ghost } = this.ctx, turn = ++this.ghostTurn; this.ghostRow.hidden = !ghost || this.cfg.mode !== 'trial'; if (!ghost || this.ghostRow.hidden) return;
    void ghost.rival(this.cfg).then((name) => { if (turn === this.ghostTurn) this.ghost.setOptions(ghostOptions(name, ghost.online), ghost.get()); });
  }

  private patch(p: Partial<SetupConfig>): void {
    this.cfg = fitConfig({ ...this.cfg, ...p });
    if ('weather' in p) this.renderGhosts();
    if ('weather' in p || 'time' in p) this.renderConditions();
    this.renderRecord();
  }

  private renderConditions(): void {
    const { map, time, weather } = this.cfg, open = offersConditions(map);
    this.timeRow.hidden = this.weatherRow.hidden = !open; if (!open) return;
    this.time.set(time); this.weather.setOptions(weatherOptions(map, time), weather); this.grip.textContent = gripLine(map, weather);
  }

  private renderRecord(): void {
    const c = this.cfg, key = bestKey(c.mode, c.map, c.car, c.weather), kind = key.split('|')[3] as SurfaceClass | undefined, note = kind ? ` ${recordNote(kind)}` : '', b = this.ctx.best()[key], laps = String(c.laps);
    const parts: string[] = [];
    if (MODES[c.mode].rank === 'score') { const s = b?.score[laps]; if (s !== undefined) parts.push(`Best ${lapsLabel(c.laps)} score ${formatPoints(s)}`); }
    else { const t = b?.time[laps]; if (t !== undefined) parts.push(`Best ${lapsLabel(c.laps)} ${formatTime(t)}`); }
    if (b?.lap != null) parts.push(c.mode === 'drag' ? `best run ${etLabel(b.lap)}` : `best lap ${formatTime(b.lap)}`);
    this.record.textContent = parts.length ? `Your record${note}: ${parts.join(', ')}` : 'No record for this setup yet. Set one.';
  }

  private bestAt(mode: ModeId, map: MapId): string {
    let lap: number | null = null, car: CarId | null = null;
    for (const id of MODES[mode].cars) {
      const l = this.ctx.best()[`${mode}|${map}|${id}`]?.lap;
      if (l != null && (lap === null || l < lap)) { lap = l; car = id; }
    }
    return lap !== null && car ? `Your best lap here: ${formatTime(lap)} in the ${CARS[car].name}` : `No laps here in ${MODES[mode].name.toLowerCase()} yet.`;
  }
}
