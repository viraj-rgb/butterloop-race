import './ui.css';
import './menus.css';
import './play.css';
import './touch.css';
import './online.css';
import './theme.css';
import { clamp01 } from '../core/math.ts';
import type { CarId } from '../core/cars.ts';
import type { Conditions } from '../core/conditions.ts';
import { MAPS, MODES, type MapId, type ModeId } from '../core/modes.ts';
import type { Best, RaceState, RaceConfig, ResultRow, SaveData, Settings, SimEvent } from '../core/types.ts';
import type { InputAction } from '../input/keymap.ts';
import { adjustableOf } from './controls.ts';
import { CAR_COUNT, glyph, type HintDevice } from './copy.ts';
import { h, reducedMotion, svg } from './dom.ts';
import { fitConfig, raceConfig, type SetupConfig } from './flow.ts';
import { formatClock, ordinal } from './format.ts';
import { OnlineScreens } from './ghost-screens.ts';
import type { GhostInfo } from '../game/ghost-run.ts';
import { Times } from '../net/times.ts';
import { GarageScreen } from './garage.ts';
import type { MapTrack } from './gauges.ts';
import { Hud } from './hud.ts';
import { btn, EDGE_EVENT, PICK_EVENT, reveal, screen, type Sound } from './kit.ts';
import { buildMenu, buildPause, buildTitle, type MenuScreen, type PauseScreen, type TitleScreen } from './menu.ts';
import { cycle, pickNext } from './nav.ts';
import { PlayScreen } from './play.ts';
import { RecordsScreen } from './records.ts';
import { LiveRoom, type RoomTrouble } from '../net/live-room.ts';
import { RoomScreens } from './rooms.ts';
import { ResultsScreen, type ResultInfo } from './results.ts';
import { buildControls, buildCredits, buildError, buildSettings, LoadingScreen, type ControlsScreen, type CreditsScreen, type ErrorScreen, type SettingsScreen } from './system.ts';

export { RACE_COUNTDOWN } from './flow.ts';
export { formatTime } from './format.ts';
export type { HintDevice } from './copy.ts';

export type ScreenName = 'loading' | 'title' | 'menu' | 'play' | 'garage' | 'records' | 'race' | 'settings' | 'controls' | 'pause' | 'results' | 'credits' | 'boards' | 'link' | 'friends' | 'room' | 'unsupported';

export interface UiCallbacks {
  onStart(config: RaceConfig): void;
  onResume(): void;
  onRestart(): void;
  onQuit(): void;
  onSettings(s: Settings): void;
  /** Show this car in the 3D view. Fired when entering the garage or the car step, and while browsing. */
  /** Resolves to false when the car could not be fetched. */
  onCar(id: CarId): Promise<boolean> | void;
  onColour(car: CarId, index: number): void;
  onSound(kind: Sound): void;
  /** Lets the renderer move its camera. */
  onScreen(screen: ScreenName): void;
  /** Every tap, click or key press, inside the event so sound may start. Can fire before anything has loaded. */
  onGesture(): void;
  /** Something now hides the road mid-race, such as the turn-your-phone notice. */
  onCovered(): void;
  /** The player confirmed "Reset best times". Persist the cleared records. */
  onResetBest(): void;
  /** The player's own laps and what the leaderboard knows. */
  times?: Times;
  /** courseHash() of a place, to tell whether a shared lap still fits its road. */
  onCourse?(map: MapId): number;
  /** This device's place in a live room. */
  live?: LiveRoom;
}

const MENU_SCREENS: ReadonlySet<ScreenName> = new Set(['title', 'menu', 'play', 'garage', 'records', 'settings', 'controls', 'pause', 'results', 'credits', 'boards', 'link', 'friends', 'room']);
/** Swallows the press that left the title so it does not also press Play. */
const TITLE_SWALLOW_MS = 300;
/** Car previews settle for this long before the 3D view is asked to change. */
const CAR_DEBOUNCE_MS = 110;
/** How long a notice stays up. */
const NOTICE_MS = 6000;

export class GameUi {
  private _screen: ScreenName = 'loading';
  private readonly root: HTMLDivElement;
  private readonly screens = new Map<ScreenName, HTMLElement>();
  private readonly lastFocus = new Map<ScreenName, HTMLElement>();
  private readonly hud: Hud;
  private readonly loading = new LoadingScreen();
  private readonly title: TitleScreen;
  private readonly menu: MenuScreen;
  private readonly play: PlayScreen;
  private readonly garage: GarageScreen;
  private readonly records: RecordsScreen;
  private readonly results: ResultsScreen;
  private readonly pause: PauseScreen;
  private readonly settingsScreen: SettingsScreen;
  private readonly controls: ControlsScreen;
  private readonly credits: CreditsScreen;
  private readonly error: ErrorScreen;
  readonly online: OnlineScreens;
  readonly rooms: RoomScreens;
  private readonly footer: HTMLDivElement;
  private readonly portrait: HTMLDivElement;
  private readonly notice = h('div', { class: 'dp-notice', role: 'status', 'aria-live': 'polite', hidden: true });
  private noticeTimer = 0;
  private readonly portraitMq: MediaQueryList | null;
  private save: SaveData;
  private settings: Settings;
  private device: HintDevice = 'keyboard';
  private returnTo: ScreenName = 'menu';
  private beforeLoading: ScreenName = 'menu';
  private loadKind: 'boot' | 'place' = 'boot';
  private loaded = false;
  private portraitDismissed = false;
  private lastState: RaceState | null = null;
  private ignoreUntil = 0;
  private mouseX = -1; private mouseY = -1;
  private tinted: MapId | null = null;
  private carShown: CarId | null = null;
  private carTimer = 0;

  constructor(host: HTMLElement, save: SaveData, private readonly cb: UiCallbacks) {
    this.save = save;
    this.settings = { ...save.settings };
    this.root = h('div', { class: 'dp-ui', 'data-screen': 'loading' });
    const sound = (k: Sound): void => this.cb.onSound(k);
    const touch = (): boolean => this.device === 'touch';
    const colour = (car: CarId, i: number): void => this.setColour(car, i);
    const units = (): 'kmh' | 'mph' => this.settings.units;

    this.title = buildTitle(() => this.leaveTitle());
    this.menu = buildMenu([
      { label: 'Play', sub: 'Choose a mode, a place and a car', run: () => this.openPlay() },
      { label: 'With friends', sub: 'A live race on your own screens', run: () => this.openFriends() },
      { label: 'Garage', sub: `${CAR_COUNT} cars and their finishes`, run: () => this.openGarage() },
      { label: 'Records', sub: 'Your best laps, times and scores', run: () => this.openRecords() },
      { label: 'Leaderboards', sub: 'The fastest laps of everybody', run: () => this.openBoards() },
      { label: 'Settings', sub: 'Picture, driving and sound', run: () => this.open('settings') },
      { label: 'Controls', sub: 'Keyboard, gamepad and touch', run: () => this.open('controls') },
      { label: 'Credits', sub: 'Who made what', run: () => this.go('credits') },
    ], () => this.startRace(fitConfig(this.save.config)));
    const online = this.online = new OnlineScreens(cb.times ?? new Times(), {
      sound, tint: (m) => this.tint(m), notify: (t) => this.notify(t), back: () => this.back(), openBoards: () => this.openBoards(), course: (m) => cb.onCourse?.(m) ?? null,
      race: (cfg) => this.startRace({ ...this.save.config, ...cfg }), config: () => this.save.config, state: () => this.lastState,
    });
    this.rooms = new RoomScreens(cb.live ?? new LiveRoom(), (cb.times ?? new Times()).player, {
      sound, tint: (m) => this.tint(m), car: (id) => this.showCar(id), back: () => this.back(), colours: () => this.save.colours, colour, favourite: () => this.save.config.car,
      enter: () => this.show('room'), left: () => { this.rooms.prepare(); this.showCar(this.save.config.car); this.show('friends'); },
    });
    this.play = new PlayScreen({
      sound, units, colour, touch,
      colours: () => this.save.colours, best: () => this.save.best,
      tint: (m) => this.tint(m), car: (id) => this.showCar(id),
      start: (cfg) => this.startRace(cfg), exit: () => { this.showCar(this.save.config.car); this.show('menu'); },
      gears: () => this.settings.dragGears, setGears: (g) => { this.setSettings({ ...this.settings, dragGears: g }); this.cb.onSettings(this.settings); }, ghost: online.setup,
    }, this.save.config);
    this.garage = new GarageScreen({ sound, units, colour, touch, colours: () => this.save.colours, car: (id) => this.showCar(id), done: () => this.back() });
    this.records = new RecordsScreen(sound, () => this.back(), () => this.openBoards(), online.share);
    this.results = new ResultsScreen(() => (this.rooms.inRoom ? this.quit('room') : this.restart()), () => this.changeSetup(), () => this.quit('menu'), online.post.el);
    this.pause = buildPause([
      ['Resume', () => this.resume()],
      ['Restart', () => this.restart()],
      ['Settings', () => this.open('settings')],
      ['Controls', () => this.open('controls')],
      ['Quit to menu', () => this.quit(this.rooms.inRoom ? 'room' : 'menu')],
    ]);
    this.settingsScreen = buildSettings(sound, this.settings, (s) => this.applySettings(s), () => this.resetBest(), () => this.back(), online.settings.el);
    this.controls = buildControls(() => this.back());
    this.credits = buildCredits((import.meta.env?.BASE_URL as string | undefined) ?? '/', () => this.back());
    this.error = buildError();
    this.hud = new Hud(this.settings, this.device);

    for (const [name, el] of [['loading', this.loading.el], ['title', this.title.el], ['menu', this.menu.el], ['play', this.play.el], ['garage', this.garage.el],
      ['records', this.records.el], ['settings', this.settingsScreen.el], ['controls', this.controls.el], ['credits', this.credits.el], ['pause', this.pause.el],
      ['results', this.results.el], ['unsupported', this.error.el], ['boards', online.boards.el], ['link', online.link.el], ['friends', this.rooms.friends], ['room', this.rooms.lobby], ['race', screen('race', 'Race')]] as const) {
      this.screens.set(name, el);
    }
    this.footer = h('div', { class: 'dp-footer', 'aria-hidden': 'true' });
    this.portrait = this.buildPortrait();
    this.root.append(this.hud.el, ...this.screens.values(), this.footer, this.notice, this.portrait);
    host.append(this.root);

    this.root.addEventListener('pointerover', this.hover);
    window.addEventListener('pointermove', this.track, { capture: true, passive: true });
    window.addEventListener('pointerdown', this.gesture, { capture: true });
    window.addEventListener('keydown', this.gesture, { capture: true });
    this.portraitMq = typeof window.matchMedia === 'function' ? window.matchMedia('(orientation: portrait) and (max-width: 600px)') : null;
    this.portraitMq?.addEventListener('change', this.updatePortrait);

    this.menu.refresh(this.save);
    this.tint(this.save.config.map);
    this.loading.boot();
    this.setDevice(this.device);
    this.activate('loading');
  }

  get screen(): ScreenName { return this._screen; }

  show(name: ScreenName): void {
    if (name === this._screen) return;
    this.activate(name);
    this.cb.onScreen(name);
  }

  setLoading(fraction: number, label: string): void {
    this.loading.progress(Number.isFinite(fraction) ? clamp01(fraction) : 0, label);
  }

  /** The first load is done: on to the title. A place load waits for show('race') or hideLoading(). */
  setLoaded(): void {
    this.setLoading(1, 'Ready');
    if (this.loadKind !== 'boot') return;
    this.loaded = true;
    this.loading.stop();
    if (this._screen === 'loading') this.show('title');
  }

  /** A race needs another place: show its loading screen until the game calls show('race') or hideLoading(). */
  showLoading(map: MapId, mode: ModeId, look?: Conditions): void {
    if (this._screen !== 'loading') this.beforeLoading = this.rooms.inRoom ? 'room' : this._screen === 'race' || this._screen === 'pause' || this._screen === 'results' ? 'menu' : this._screen;
    this.loadKind = 'place';
    this.loading.place(map, mode, look);
    this.tint(map);
    this.show('loading');
  }

  hideLoading(): void {
    if (this._screen !== 'loading') return;
    this.show(this.loaded ? this.beforeLoading : 'title');
  }

  /** A short plain message over any screen, such as a place that could not be fetched. */
  notify(text: string): void {
    window.clearTimeout(this.noticeTimer);
    this.notice.textContent = text;
    this.notice.hidden = !text;
    if (!text) return;
    this.noticeTimer = window.setTimeout(() => { this.notice.hidden = true; }, NOTICE_MS);
  }

  showError(title: string, detail: string): void {
    this.error.set(title, detail);
    this.show('unsupported');
  }

  /** The course for the minimap and the live delta. Safe to call at any time. */
  setTrack(track: MapTrack): void { this.hud.setTrack(track); }

  updateHud(state: RaceState, dt: number, extra: { fps: number; best: Best | null; ghost?: GhostInfo | null }): void {
    this.lastState = state;
    if (this._screen !== 'race' && this._screen !== 'pause') return;
    if (state.config.map !== this.tinted) this.tint(state.config.map);
    this.hud.update(state, dt, extra);
  }

  handleEvents(events: readonly SimEvent[], state: RaceState): void {
    if (events.length) this.hud.handleEvents(events, state);
  }

  showResults(rows: ResultRow[], info: ResultInfo, state: RaceState): void {
    this.lastState = state;
    this.results.show(rows, info, state, this.settings.units); if (info.online || state.drag) this.online.post.el.hidden = true; else this.online.results(state);
    this.show('results');
  }

  /** The game persisted something: records, counters or colours. */
  setSave(save: SaveData): void {
    this.save = save;
    this.menu.refresh(save);
    if (this._screen === 'records') this.records.open(save.best, this.save.config.mode);
  }

  /** Reflects a setting changed outside the menus, such as the camera key. */
  setSettings(s: Settings): void {
    this.settings = s;
    this.save = { ...this.save, settings: s };
    this.settingsScreen.set(s);
    this.hud.setSettings(s);
  }

  action(a: InputAction): void {
    this.cb.onGesture(); // a gamepad press is the only gesture some players make
    if (performance.now() < this.ignoreUntil) return;
    const s = this._screen;
    if (s === 'loading') return;
    if (s === 'title') { if (a === 'confirm' || a === 'pause' || a === 'back') this.leaveTitle(); return; }
    if (s === 'race') { if (a === 'pause') this.show('pause'); return; }
    switch (a) {
      case 'up': case 'down': case 'left': case 'right': this.navigate(a); return;
      case 'prev': case 'next': this.flip(a === 'next' ? 1 : -1); return;
      case 'confirm': { const el = this.focused(); if (el) { this.root.classList.add('dp-nav'); el.click(); } return; }
      case 'back': this.back(); return;
      case 'pause': if (s === 'pause') this.resume(); return;
      default: return;
    }
  }

  setDevice(d: HintDevice): void {
    this.device = d;
    this.root.dataset.device = d;
    this.hud.setDevice(d);
    this.controls.setDevice(d);
    this.title.setDevice(d);
    this.renderFooter();
  }

  dispose(): void {
    this.loading.stop();
    window.clearTimeout(this.carTimer);
    window.clearTimeout(this.noticeTimer);
    window.removeEventListener('pointerdown', this.gesture, { capture: true });
    window.removeEventListener('pointermove', this.track, { capture: true });
    window.removeEventListener('keydown', this.gesture, { capture: true });
    this.portraitMq?.removeEventListener('change', this.updatePortrait);
    this.hud.dispose();
    document.documentElement.classList.remove('dp-racing');
    this.root.remove();
  }

  // Flow ---------------------------------------------------------------------

  private activate(name: ScreenName): void {
    const prev = this._screen, active = document.activeElement;
    if (active instanceof HTMLElement && this.screens.get(prev)?.contains(active)) this.lastFocus.set(prev, active);
    this._screen = name;
    this.root.dataset.screen = name;
    for (const [n, el] of this.screens) el.hidden = n !== name;
    this.root.classList.toggle('dp-show-hud', name === 'race' || name === 'pause');
    this.root.classList.toggle('dp-in-menu', MENU_SCREENS.has(name));
    // Nothing on the road is clicked, so the pointer goes the moment a race starts, restarts or carries on.
    document.documentElement.classList.toggle('dp-racing', name === 'race');
    if (name === 'pause') this.updatePauseStatus();
    if (name === 'credits') this.credits.load();
    this.online.moved(name); this.rooms.moved(name);
    if (name === 'menu') { this.tint(this.save.config.map); this.menu.refresh(this.save); }
    this.updatePortrait();
    this.renderFooter();
    if (MENU_SCREENS.has(name) || name === 'unsupported') reveal(this.focusFor(name, prev));
    else if (active instanceof HTMLElement && active !== document.body) active.blur();
  }

  private focusFor(name: ScreenName, prev: ScreenName): HTMLElement | null | undefined {
    if (name === 'play') return this.play.focusTarget();
    if (name === 'garage') return this.garage.focusTarget();
    if (name === 'records') return this.records.focusTarget();
    if (name === 'results') return this.results.again;
    if (name === 'boards') return this.online.boards.focusTarget();
    if (name === 'link') return this.online.link.focusTarget();
    if (name === 'friends') return this.rooms.focusFriends();
    if (name === 'room') { this.rooms.update(); return this.rooms.focusRoom(); }
    const remembered = this.lastFocus.get(name);
    if (name === 'menu' && (prev === 'title' || prev === 'results' || prev === 'pause' || !remembered)) return this.save.races > 0 ? this.menu.quick : this.menu.first;
    if (remembered && remembered.isConnected && !remembered.closest('[hidden]')) return remembered;
    return this.focusables()[0];
  }

  private go(name: ScreenName): void { this.cb.onSound('select'); this.show(name); }

  /** Settings and controls remember where they were opened from. */
  private open(name: 'settings' | 'controls'): void {
    this.returnTo = this._screen === 'pause' ? 'pause' : 'menu';
    this.go(name);
  }

  private leaveTitle(): void {
    if (this._screen !== 'title') return;
    this.ignoreUntil = performance.now() + TITLE_SWALLOW_MS;
    if (this.rooms.invited) { this.openFriends(); return; }
    this.go(this.online.hasLink ? 'link' : 'menu');
  }

  private openBoards(): void { this.boardsFrom = this._screen === 'records' || this._screen === 'results' ? this._screen : 'menu'; this.online.openBoards(this._screen === 'results'); this.go('boards'); }
  private boardsFrom: ScreenName = 'menu';

  private openPlay(): void {
    this.play.open(this.save.config, 'mode');
    this.go('play');
  }

  private openFriends(): void { this.rooms.prepare(); this.go('friends'); }
  /** The room is gone: closed, full of trouble, or the connection did not come back. */
  roomLost(why: RoomTrouble): void { this.rooms.closed(); this.rooms.prepare(why); this.showCar(this.save.config.car); this.show('friends'); }
  /** From a race or its results back to the room. */
  toRoom(): void { this.show('room'); }
  /** Starts the display afresh for a race that begins without a press of a button here. */
  freshRace(): void { window.clearTimeout(this.carTimer); this.hud.reset(); }

  private openGarage(): void {
    this.garage.open(this.save.config.car);
    this.go('garage');
  }

  private openRecords(): void {
    this.records.open(this.save.best, this.save.config.mode);
    this.go('records');
  }

  private back(): void {
    const s = this._screen;
    if (s === 'play') { this.play.back(); return; }
    if (s === 'pause') { this.resume(); return; }
    if (s === 'results') { this.quit(this.rooms.inRoom ? 'room' : 'menu'); return; }
    if (s === 'room') { this.rooms.escape(); return; }
    let to: ScreenName | null = null;
    if (s === 'settings' || s === 'controls') to = this.returnTo;
    else if (s === 'garage' || s === 'records' || s === 'credits') to = 'menu';
    else if (s === 'boards') { to = this.boardsFrom; this.tint(this.lastState?.config.map ?? this.save.config.map); }
    else if (s === 'link' || s === 'friends') to = 'menu';
    else if (s === 'menu') to = 'title';
    if (!to) return;
    if (s === 'garage') this.showCar(this.save.config.car);
    this.cb.onSound('back');
    this.show(to);
  }

  private resume(): void {
    this.cb.onSound('select');
    this.show('race');
    this.cb.onResume();
  }

  private restart(): void {
    window.clearTimeout(this.carTimer);
    this.cb.onSound('start');
    this.hud.reset();
    this.cb.onRestart();
    if (this._screen !== 'loading') this.show('race');
  }

  private quit(to: ScreenName): void {
    this.cb.onSound('back');
    this.cb.onQuit();
    this.showCar(to === 'room' ? this.rooms.ownCar ?? this.save.config.car : this.save.config.car);
    this.show(to);
  }

  private changeSetup(): void {
    this.cb.onSound('back');
    this.cb.onQuit();
    this.play.open(this.save.config, 'race');
    this.show('play');
  }

  private startRace(cfg: SetupConfig): void {
    window.clearTimeout(this.carTimer);
    const fitted = fitConfig(cfg);
    this.save = { ...this.save, config: fitted };
    this.tint(fitted.map);
    this.cb.onSound('start');
    this.hud.reset();
    this.cb.onStart(raceConfig(fitted, this.save.colours));
    // The game may have switched to a place loading screen inside onStart.
    if (this._screen !== 'loading') this.show('race');
  }

  private applySettings(s: Settings): void {
    this.settings = s;
    this.save = { ...this.save, settings: s };
    this.hud.setSettings(s);
    this.cb.onSettings(s);
  }

  private resetBest(): void {
    this.save = { ...this.save, best: {} };
    this.cb.onResetBest();
  }

  private setColour(car: CarId, i: number): void {
    if (this.save.colours[car] === i) return;
    this.save = { ...this.save, colours: { ...this.save.colours, [car]: i } };
    this.cb.onColour(car, i);
  }

  /** The 3D view follows the browsed car after a short settle, so fast scrolling does not load every model. */
  private showCar(id: CarId): void {
    window.clearTimeout(this.carTimer);
    if (id === this.carShown) return;
    this.carTimer = window.setTimeout(() => {
      this.carShown = id;
      void this.cb.onCar(id)?.then((ok) => {
        if (ok || this.carShown !== id) return;
        this.carShown = null; // so choosing it again tries again
        this.notify('Could not load that car. Check your connection.');
      });
    }, CAR_DEBOUNCE_MS);
  }

  private tint(map: MapId): void {
    this.tinted = map;
    this.root.dataset.place = map;
  }

  private updatePauseStatus(): void {
    const st = this.lastState; this.pause.online(this.rooms.inRoom);
    if (!st) { this.pause.status.textContent = ''; return; }
    const p = st.player, c = st.config;
    if (st.drag) { const w = st.drag.wins; this.pause.status.textContent = `${MODES[c.mode].name}, ${MAPS[c.map].name}. Run ${st.drag.run} of ${st.drag.of}. You ${w[0]}, ${st.cars[1]?.name ?? 'rival'} ${w[1] ?? 0}.`; return; }
    const place = c.rivals > 0 && MODES[c.mode].rank === 'position' ? `, ${ordinal(p.place)} of ${st.cars.length}` : '';
    this.pause.status.textContent = `${MODES[c.mode].name}, ${MAPS[c.map].name}. Lap ${Math.min(c.laps, p.lap + 1)} of ${c.laps}${place}. This lap ${formatClock(p.lapTime)}.`;
  }

  // Navigation ---------------------------------------------------------------

  private focusables(): HTMLElement[] {
    const s = this.screens.get(this._screen);
    if (!s) return [];
    return Array.from(s.querySelectorAll<HTMLElement>('.dp-f')).filter((e) => !e.closest('[hidden]') && !(e as HTMLButtonElement).disabled && e.offsetParent !== null);
  }

  private focused(): HTMLElement | null {
    const a = document.activeElement, s = this.screens.get(this._screen);
    return a instanceof HTMLElement && s?.contains(a) ? a : null;
  }

  private navigate(dir: 'up' | 'down' | 'left' | 'right'): void {
    this.root.classList.add('dp-nav');
    const cur = this.focused(), list = this.focusables();
    if (!cur) { list[0]?.focus({ preventScroll: true }); return; }
    if ((dir === 'left' || dir === 'right') && cur.hasAttribute('data-adjust')) {
      adjustableOf(cur)?.adjust(dir === 'left' ? -1 : 1);
      return;
    }
    if (!cur.dispatchEvent(new CustomEvent(EDGE_EVENT, { detail: dir, bubbles: true, cancelable: true }))) { this.cb.onSound('move'); return; }
    const others = list.filter((e) => e !== cur);
    const i = pickNext(cur.getBoundingClientRect(), others.map((e) => e.getBoundingClientRect()), dir);
    let next = i >= 0 ? others[i]! : null;
    if (cur && (dir === 'up' || dir === 'down') && this.scrollBody(dir, next)) return;
    // Passing into the finishes lands on the current one, so moving through never repaints the car.
    if (next?.classList.contains('dp-swatch') && !cur.classList.contains('dp-swatch')) next = next.parentElement?.querySelector<HTMLElement>('[aria-pressed="true"]') ?? next;
    // Vertical lists wrap around.
    if (!next && (dir === 'up' || dir === 'down') && list.length > 1) next = dir === 'down' ? list[0]! : list[list.length - 1]!;
    if (!next || next === cur) return;
    next.focus({ preventScroll: true });
    next.dispatchEvent(new CustomEvent(PICK_EVENT));
    next.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' });
    this.cb.onSound('move');
  }

  /** The next or the previous tab of this screen, wherever the focus is. */
  private flip(dir: -1 | 1): void {
    const tabs = this.focusables().filter((e) => e.classList.contains('dp-tab')), at = tabs.findIndex((e) => e.getAttribute('aria-pressed') === 'true'); if (tabs.length < 2) return;
    this.root.classList.add('dp-nav'); const next = tabs[cycle(at, dir, tabs.length)]!, onTab = document.activeElement?.classList.contains('dp-tab'); next.click(); if (onTab) next.focus({ preventScroll: true });
  }

  /** Scrolls text that holds nothing to focus (results, records, controls) before the focus leaves it. */
  private scrollBody(dir: 'up' | 'down', next: HTMLElement | null): boolean {
    const body = this.screens.get(this._screen)?.querySelector<HTMLElement>('.dp-sheet__body');
    if (!body || (next && (body.contains(next) || body.querySelector('.dp-f')))) return false;
    const room = dir === 'down' ? body.scrollHeight - body.clientHeight - body.scrollTop : body.scrollTop;
    if (room < 2) return false;
    body.scrollBy({ top: (dir === 'down' ? 0.6 : -0.6) * body.clientHeight, behavior: reducedMotion() ? 'auto' : 'smooth' });
    return true;
  }

  private readonly track = (e: PointerEvent): void => { this.mouseX = e.clientX; this.mouseY = e.clientY; };

  private readonly hover = (e: PointerEvent): void => {
    if (e.pointerType !== 'mouse') return;
    // Content that appears or scrolls under a resting mouse is not a hover.
    if (e.clientX === this.mouseX && e.clientY === this.mouseY) return;
    this.track(e);
    this.root.classList.remove('dp-nav');
    const t = (e.target as Element | null)?.closest<HTMLElement>('.dp-f');
    if (!t || t === document.activeElement || !this.screens.get(this._screen)?.contains(t)) return;
    t.focus({ preventScroll: true });
    this.cb.onSound('move');
  };

  private readonly gesture = (e: Event): void => {
    if (e instanceof KeyboardEvent && (e.ctrlKey || e.metaKey || e.altKey)) return;
    this.cb.onGesture();
    if (e instanceof KeyboardEvent && this._screen === 'title') this.leaveTitle();
  };

  // Chrome -------------------------------------------------------------------

  private renderFooter(): void {
    const s = this._screen, show = MENU_SCREENS.has(s) && s !== 'title' && this.device !== 'touch';
    this.footer.hidden = !show;
    if (!show) return;
    const d = this.device, items: [string, string][] = [[glyph(d, 'confirm'), 'Select'], [glyph(d, 'back'), 'Back']];
    if (s === 'play' || s === 'garage' || s === 'records' || s === 'settings' || s === 'boards') items.push([`${glyph(d, 'left')} ${glyph(d, 'right')}`, s === 'settings' ? 'Change' : 'Browse']);
    this.footer.replaceChildren(...items.map(([k, l]) => h('span', 'dp-hint', h('kbd', { text: k }), l)));
  }

  private buildPortrait(): HTMLDivElement {
    const icon = svg('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect x="22" y="8" width="20" height="36"/><path d="M14 50a22 22 0 0 0 36 0M50 50l-1-7M50 50l-7 1"/></svg>', 'dp-portrait__icon');
    const b = btn('Continue in portrait', () => { this.portraitDismissed = true; this.updatePortrait(); }, 'dp-btn dp-btn--go');
    b.classList.remove('dp-f');
    return h('div', { class: 'dp-portrait', role: 'dialog', 'aria-label': 'Turn your phone', hidden: true },
      icon, h('h2', { class: 'dp-h', text: 'Turn your phone' }), h('p', { text: 'Dragon Pass plays best in landscape.' }), b);
  }

  private readonly updatePortrait = (): void => {
    const coarse = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
    const on = !this.portraitDismissed && coarse && !!this.portraitMq?.matches && this._screen !== 'loading' && this._screen !== 'unsupported';
    this.portrait.hidden = !on;
    // After the current screen change has been announced, or the pause would be undone by it.
    if (on && this._screen === 'race') queueMicrotask(() => this.cb.onCovered());
  };
}
