import { byClass, CARS, type CarId } from '../core/cars.ts';
import { type MapId, MAPS, type ModeId, MODES } from '../core/modes.ts';
import { isOnlineBuild } from '../net/config.ts';
import { type LiveRoom, roomLink, type RoomTrouble, roomTroubleText } from '../net/live-room.ts';
import type { Player } from '../net/player.ts';
import { CODE_LENGTH, fitColour, fitRoomCar, fitSettings, ROOM_MODES, ROOM_PLAYERS, roomCars, type RoomPlayer, type RoomSettings, tidyCode } from '../net/room-wire.ts';
import { hourLabel, offersConditions, timeOptions, weatherOptions } from './conditions-copy.ts';
import { Choice, ON_OFF, row } from './controls.ts';
import { h } from './dom.ts';
import { formatPoints, formatTime, lapsLabel } from './format.ts';
import { carDot, CopyLink, NameForm, suggestName } from './ghost-parts.ts';
import { btn, reveal, type Sound, screen, sheet, spec } from './kit.ts';

/** Racing with friends: the way into a live room, and the room itself. */

export interface RoomCtx {
  sound(k: Sound): void; tint(m: MapId): void; car(id: CarId): void; back(): void; enter(): void; left(): void;
  colours(): Readonly<Record<CarId, number>>; colour(car: CarId, i: number): void; favourite(): CarId;
}
const ROOT = (import.meta.env?.BASE_URL as string | undefined) ?? '/';
const address = (path: string): void => { try { history.replaceState(null, '', ROOT + path + location.search); } catch { /* a sandboxed frame keeps its address */ } };
/** After a change here, the room's answers are ignored this long so that quick presses do not jump back. */
const HOLD_MS = 700;

export class RoomScreens {
  readonly friends: HTMLElement; readonly lobby: HTMLElement;
  private readonly live: LiveRoom; private readonly player: Player; private readonly ctx: RoomCtx;
  // The way in
  private readonly who = h('span', 'dp-online__name'); private readonly nameRow: HTMLElement; private readonly names: NameForm; private readonly fault = h('p', { class: 'dp-room__fault', role: 'alert' });
  private readonly code = h('input', { class: 'dp-f dp-field dp-room__code', type: 'text', maxlength: 12, autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', enterkeyhint: 'go', 'aria-label': `Room code, ${CODE_LENGTH} letters`, placeholder: 'ABCDE' });
  private readonly open: HTMLButtonElement; private readonly join: HTMLButtonElement; private readonly backButton: HTMLButtonElement;
  private busy = false; private wanted: string | null = null; private after: (() => void) | null = null;
  // The room
  private readonly list = h('ol', 'dp-room__list'); private readonly title: HTMLElement; private readonly status = h('p', { class: 'dp-room__status', role: 'status' }); private readonly link = new CopyLink('Copy invite link', 'dp-btn dp-btn--go');
  private readonly rules = h('dl', 'dp-specs dp-specs--wide'); private readonly hostRows: HTMLElement; private readonly timeRow: HTMLElement; private readonly weatherRow: HTMLElement; private readonly fireRow: HTMLElement; private readonly carRow: HTMLElement;
  private readonly go: HTMLButtonElement; private readonly leaveButton: HTMLButtonElement;
  private readonly car: Choice<CarId>; private readonly colour: Choice<number>; private readonly mode: Choice<ModeId>; private readonly map: Choice<MapId>; private readonly time: Choice<RoomSettings['time']>; private readonly weather: Choice<RoomSettings['weather']>; private readonly laps: Choice<number>; private readonly same: Choice<boolean>; private readonly fire: Choice<boolean>;
  private settings: RoomSettings = fitSettings({}); private touched = 0; private later = 0; private was = ''; private shown: CarId | null = null;

  constructor(live: LiveRoom, player: Player, ctx: RoomCtx) {
    this.live = live; this.player = player; this.ctx = ctx; const { sound } = ctx, move = (): void => sound('move');

    // The way in ---------------------------------------------------------------
    this.names = new NameForm('dp-room-name', 'Use it', 'Cancel', (name) => { sound('select'); player.setName(name); this.showName(false); const go = this.after; this.after = null; if (go) go(); else reveal(this.open); }, () => { this.after = null; this.showName(false); reveal(this.open); });
    this.nameRow = row('Your name', h('span', 'dp-online__side', this.who, btn('Change', () => { sound('select'); this.askName(null); }, 'dp-btn dp-btn--small')));
    this.open = btn('Open a room', () => void this.enter(null), 'dp-btn dp-btn--go'); this.join = btn('Join', () => void this.enter(this.code.value), 'dp-btn'); this.backButton = btn('Main menu', ctx.back, 'dp-btn');
    this.code.addEventListener('input', () => { this.code.value = tidyCode(this.code.value); this.fault.textContent = ''; });
    this.code.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); void this.enter(this.code.value); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); ctx.back(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); reveal(this.open); } else if (e.key === 'ArrowDown') { e.preventDefault(); reveal(this.join); }
    });
    const way = sheet('Race with friends', 'Race with friends', 'dp-sheet--form');
    if (isOnlineBuild()) way.body.append(
      h('p', { class: 'dp-lede', text: `Up to ${ROOM_PLAYERS} people on one road, each on their own screen. Open a room and send the link, or type the code you were given.` }),
      this.nameRow, this.names.el, h('div', 'dp-room__way', this.open),
      h('div', 'dp-room__join', h('span', { class: 'dp-cap', text: 'Have a code?' }), h('div', 'dp-namef__row', this.code, this.join)), this.fault);
    else way.body.append(h('p', { class: 'dp-lede', text: roomTroubleText('off') }));
    way.foot.append(this.backButton); this.friends = screen('friends', 'Race with friends', way.el);

    // The room -----------------------------------------------------------------
    const send = (patch: Partial<RoomSettings>): void => { this.settings = fitSettings({ ...this.settings, ...patch }); this.hold(); live.setSettings(this.settings); this.fillHost(); ctx.tint(this.settings.map); };
    const s = this.settings;
    this.mode = new Choice('Mode', ROOM_MODES.map((value) => ({ value, label: MODES[value].name })), s.mode, (mode) => send({ mode, laps: MODES[mode].defaultLaps }), move);
    this.map = new Choice('Place', [{ value: s.map, label: MAPS[s.map].name }], s.map, (map) => send({ map, time: undefined, weather: undefined }), move);
    this.time = new Choice('Time', timeOptions(), s.time, (time) => send({ time }), move); this.weather = new Choice('Weather', weatherOptions(s.map, s.time), s.weather, (weather) => send({ weather }), move);
    this.laps = new Choice('Laps', [{ value: s.laps, label: String(s.laps) }], s.laps, (laps) => send({ laps }), move);
    this.same = new Choice('Same car for all', ON_OFF, s.sameCar, (sameCar) => send({ sameCar }), move); this.fire = new Choice('Dragon fire', ON_OFF, s.dragonFire, (dragonFire) => send({ dragonFire }), move);
    this.timeRow = row('Time', this.time.el); this.weatherRow = row('Weather', this.weather.el); this.fireRow = row('Dragon fire', this.fire.el);
    this.hostRows = h('div', 'dp-rows', row('Mode', this.mode.el), row('Place', this.map.el), this.timeRow, this.weatherRow, row('Laps', this.laps.el), row('Same car for all', this.same.el), this.fireRow);
    this.car = new Choice<CarId>('Car', [{ value: 'sports', label: '' }], 'sports', (id) => { const c = fitColour(id, ctx.colours()[id]); this.hold(); live.setCar(id, c); this.fillCar(id, c); ctx.car(id); }, move);
    this.colour = new Choice('Finish', [{ value: 0, label: '' }], 0, (i) => { const id = this.car.value; this.hold(); ctx.colour(id, i); live.setCar(id, i); }, move);
    this.carRow = row('Car', this.car.el);
    this.go = btn('Ready', () => this.press(), 'dp-btn dp-btn--go dp-btn--start'); this.leaveButton = btn('Leave room', () => this.leave(), 'dp-btn');
    const room = sheet('Live room', '', 'dp-sheet--form dp-sheet--room'); this.title = room.title; this.title.classList.add('dp-room__title');
    room.title.after(h('div', 'dp-room__share', this.link.el));
    room.body.append(this.list, h('div', 'dp-rows', this.carRow, row('Finish', this.colour.el)), this.hostRows, this.rules);
    room.foot.append(this.status, this.go, this.leaveButton); this.lobby = screen('room', 'Live room', room.el);
  }

  // The way in -----------------------------------------------------------------

  get ownCar(): CarId | null { return this.live.me?.car ?? null; }
  get inRoom(): boolean { return this.live.state !== 'none'; }
  /** The page was opened with an invitation. */
  invite(code: string | null): void { this.wanted = code; if (code) this.code.value = code; }
  get invited(): boolean { return this.wanted !== null; }
  /** The way-in screen is about to be shown. */
  prepare(trouble: RoomTrouble | null = null): void { this.busy = false; this.lock(); this.fault.textContent = trouble ? roomTroubleText(trouble) : ''; this.after = null; this.showName(false); if (this.wanted) this.open.classList.remove('dp-btn--go'); this.join.classList.toggle('dp-btn--go', this.wanted !== null); this.open.classList.toggle('dp-btn--go', this.wanted === null); }
  focusFriends(): HTMLElement { return !isOnlineBuild() ? this.backButton : this.wanted ? this.join : this.open; }
  focusRoom(): HTMLElement { return this.go.disabled ? this.link.el.querySelector<HTMLElement>('.dp-f')! : this.go; }
  moved(to: string): void { if (to === 'menu' && this.wanted) { this.wanted = null; address(''); } }

  private showName(form: boolean): void { this.names.el.hidden = !form; this.nameRow.hidden = form || !this.player.name; this.who.textContent = this.player.name ?? ''; }
  private askName(then: (() => void) | null): void { this.after = then; this.names.open(this.player.name ?? suggestName()); this.showName(true); this.names.input.focus({ preventScroll: true }); this.names.input.select(); }
  private lock(): void { for (const b of [this.open, this.join]) b.disabled = this.busy; }

  /** Opens a room, or joins one. */
  private async enter(typed: string | null): Promise<void> {
    if (this.busy) return; const code = typed === null ? null : tidyCode(typed);
    if (code !== null && code.length < CODE_LENGTH) { this.fault.textContent = `A room code has ${CODE_LENGTH} letters.`; this.code.focus(); return; }
    const { name } = this.player; if (!name) { this.askName(() => void this.enter(typed)); return; }
    this.ctx.sound('select'); this.busy = true; this.lock(); this.fault.textContent = code ? 'Joining...' : 'Opening a room...';
    const car = this.ctx.favourite(), who = { name, car, colour: fitColour(car, this.ctx.colours()[car]) }, why = await (code ? this.live.enter(code, who) : this.live.create(who));
    this.busy = false; this.lock(); this.fault.textContent = why ? roomTroubleText(why) : '';
    if (why || !this.live.room) return;
    this.wanted = null; this.was = ''; this.touched = 0; address(`r/${this.live.room.code}`); this.update(); this.ctx.enter(); this.ctx.tint(this.live.room.settings.map); if (this.live.me) this.ctx.car(this.live.me.car);
  }

  // The room -------------------------------------------------------------------

  /** Out of the room, by choice or not. */
  closed(): void { address(''); this.leaveButton.firstElementChild!.textContent = 'Leave room'; }
  /** Escape points at the way out instead of taking it. */
  escape(): void { this.leaveButton.focus({ preventScroll: true }); this.ctx.sound('move'); }
  private leave(): void { this.ctx.sound('back'); this.live.leave(); this.closed(); this.ctx.left(); }
  private press(): void {
    const { me } = this.live; if (!me) return; this.ctx.sound('select');
    if (me.host) this.live.send({ t: 'go' }); else this.live.send({ t: 'ready', on: !me.ready });
  }
  private hold(): void { this.touched = performance.now(); window.clearTimeout(this.later); this.later = window.setTimeout(() => this.update(), HOLD_MS + 20); }

  /** Shows the room as it is now. */
  update(): void {
    const { room, me } = this.live; if (!room || !me) return;
    const held = performance.now() - this.touched < HOLD_MS, others = room.players.filter((p) => p.id !== me.id && p.online), waiting = others.filter((p) => !p.ready), again = this.live.state === 'again';
    this.title.textContent = room.code; this.title.setAttribute('aria-label', `Room ${[...room.code].join(' ')}`);
    const link = roomLink(room.code, location.origin, ROOT); if (link !== this.was) { this.was = link; this.link.set(link); }
    this.list.replaceChildren(...room.players.map((p) => this.line(p, room.phase === 'lobby')), ...(room.players.length < 2 ? [h('li', { class: 'dp-room__empty', text: 'Nobody else yet' })] : []));
    if (!held) { this.settings = room.settings; this.fillCar(me.car, me.colour); this.fillHost(); if (!this.lobby.hidden) this.ctx.tint(room.settings.map); }
    if (me.car !== this.shown) { this.shown = me.car; if (!this.lobby.hidden) this.ctx.car(me.car); }
    this.car.el.disabled = room.settings.sameCar && !me.host; this.hostRows.hidden = !me.host; this.rules.hidden = me.host; if (!me.host) this.fillRules(room.settings);
    const start = me.host && others.length > 0 && !waiting.length; this.go.disabled = again || room.phase !== 'lobby' || (me.host && !start);
    this.go.firstElementChild!.textContent = me.host ? 'Start race' : me.ready ? 'Not ready' : 'Ready'; this.go.classList.toggle('dp-btn--go', me.host || !me.ready);
    const names = waiting.map((p) => p.name), and = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0];
    this.status.textContent = again ? 'Connection lost. Getting back in.' : room.phase !== 'lobby' ? 'A race is on. You are in the next one.' : !others.length ? 'Send the link or the code to a friend.' : waiting.length && (me.host || me.ready) ? `Waiting for ${and} to be ready.` : me.host ? 'Everybody is ready.' : me.ready ? 'Waiting for the host to start.' : 'Press Ready when you are.';
    if (!this.lobby.hidden && document.activeElement === document.body) reveal(this.focusRoom());
  }

  private line(p: RoomPlayer, lobby: boolean): HTMLElement {
    const { room } = this.live, last = p.slot >= 0 && (p.finish || p.out), byScore = room !== null && MODES[room.settings.mode].rank === 'score';
    const note = !p.online ? 'Connection lost' : !lobby ? (p.slot < 0 ? 'Next race' : p.finish ? 'Finished' : p.out ? 'Out' : 'Racing') : p.host ? 'Host' : p.ready ? 'Ready' : 'Not ready';
    const result = lobby && last ? (p.finish ? (byScore && p.finish.score > 0 ? `${formatPoints(p.finish.score)} pts` : formatTime(p.finish.time)) : 'Did not finish') : '';
    return h('li', { class: `dp-room__who${p.id === this.live.you ? ' is-me' : ''}${p.ready || p.host ? ' is-ready' : ''}${p.online ? '' : ' is-gone'}` },
      carDot(p.car, p.colour), h('span', { class: 'dp-room__name', text: p.name }), h('span', { class: 'dp-room__car', text: CARS[p.car].name }), h('span', { class: 'dp-room__last', text: result, title: result ? 'Last race' : '' }), h('span', { class: 'dp-room__note', text: note }));
  }

  private fillCar(car: CarId, colour: number): void {
    const all = byClass(roomCars(this.settings.mode)), id = fitRoomCar(this.settings.mode, car);
    this.car.setOptions(all.map((value) => ({ value, label: CARS[value].name })), id); this.colour.setOptions(CARS[id].colours.map((c, value) => ({ value, label: c.name })), colour);
  }
  private fillHost(): void {
    const s = this.settings, m = MODES[s.mode], open = offersConditions(s.map); this.mode.set(s.mode); this.map.setOptions(m.maps.map((value) => ({ value, label: MAPS[value].name })), s.map);
    this.time.set(s.time); this.weather.setOptions(weatherOptions(s.map, s.time), s.weather); this.timeRow.hidden = this.weatherRow.hidden = !open; this.laps.setOptions(m.laps.map((value) => ({ value, label: String(value) })), s.laps);
    this.same.set(s.sameCar); this.fire.set(s.dragonFire); this.fireRow.hidden = s.map !== 'dragon';
  }
  private fillRules(s: RoomSettings): void {
    this.rules.replaceChildren(spec('Mode', MODES[s.mode].name), spec('Place', MAPS[s.map].name), spec('Conditions', hourLabel(s.map, s)), spec('Laps', lapsLabel(s.laps)), ...(s.sameCar ? [spec('Cars', 'Same for all')] : []));
  }
}
