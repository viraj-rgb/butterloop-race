import { type Conditions, NATIVE } from '../core/conditions.ts';
import { MAPS, MODES, type MapId, type ModeId } from '../core/modes.ts';
import type { Settings } from '../core/types.ts';
import { CAMERA_OPTIONS, QUALITY_OPTIONS } from '../core/save.ts';
import { brandMark, mapPic } from './art.ts';
import { Choice, ON_OFF, Slider, row, type Option } from './controls.ts';
import { BUILT_IN_CREDITS, CAR_COUNT, CONTROL_ROWS, GENERAL_TIPS, MODE_TIPS, type Credit, type HintDevice } from './copy.ts';
import { hourLabel } from './conditions-copy.ts';
import { h } from './dom.ts';
import { DRAG_ROWS } from './drag-copy.ts';
import { btn, screen, sheet, type Sound } from './kit.ts';

/** Loading, settings, controls, credits and the error screen. */

// Loading ---------------------------------------------------------------------

const TIP_SECONDS = 4.5;

export class LoadingScreen {
  readonly el: HTMLElement;
  private readonly art = h('div', 'dp-load__art');
  private readonly kicker = h('p', 'dp-load__kicker');
  private readonly word = h('h1', 'dp-word dp-word--load');
  private readonly sub = h('p', 'dp-load__sub');
  private readonly pct = h('span', 'dp-load__pct');
  private readonly label = h('span', 'dp-load__label');
  private readonly fill = h('span', 'dp-load__fill');
  private readonly bar: HTMLElement;
  private readonly tip = h('p', 'dp-load__tip');
  private fraction = 0;
  private timer = 0;
  private tipIndex = 0;

  constructor() {
    this.bar = h('div', { class: 'dp-load__bar', role: 'progressbar', 'aria-label': 'Loading', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': 0 }, this.fill);
    const panel = h('div', 'dp-load__panel', this.kicker, this.word, this.sub,
      h('div', 'dp-load__meter', this.pct, this.label), this.bar, this.tip);
    this.el = screen('loading', 'Loading', this.art, panel);
  }

  /** The first load: the brand, rotating tips. */
  boot(): void {
    this.el.dataset.kind = 'boot';
    this.art.replaceChildren(h('div', 'dp-livery', h('span', 'dp-livery__a'), h('span', 'dp-livery__b'), h('span', 'dp-livery__c'), brandMark()));
    this.kicker.textContent = 'A Butterloop game';
    this.word.replaceChildren(h('span', { text: 'Dragon' }), h('span', { text: 'Pass' }));
    this.sub.textContent = `${CAR_COUNT} cars, six places, eight ways to race.`;
    this.reset();
    this.tipIndex = Math.floor(Math.random() * GENERAL_TIPS.length);
    this.nextTip();
    window.clearInterval(this.timer);
    this.timer = window.setInterval(() => this.nextTip(), TIP_SECONDS * 1000);
  }

  /** Loading a place: its picture, its name and one tip for the mode. */
  place(map: MapId, mode: ModeId, look: Conditions = NATIVE[map]): void {
    window.clearInterval(this.timer);
    const p = MAPS[map], tips = MODE_TIPS[mode];
    this.el.dataset.kind = 'place';
    this.el.dataset.place = map;
    this.art.replaceChildren(mapPic(map, 'dp-load__pic'));
    this.kicker.textContent = MODES[mode].name;
    this.word.replaceChildren(h('span', { text: p.name }));
    this.sub.textContent = `${p.place}, ${hourLabel(map, look).toLowerCase()}. ${MODES[mode].goal}`;
    this.tip.textContent = tips[Math.floor(Math.random() * tips.length)] ?? '';
    this.reset();
  }

  progress(f: number, label: string): void {
    if (f > this.fraction) {
      this.fraction = f;
      const p = Math.floor(f * 100);
      this.pct.textContent = String(p);
      this.bar.setAttribute('aria-valuenow', String(p));
      this.fill.style.transform = `scaleX(${f})`;
    }
    if (label) this.label.textContent = label;
  }

  stop(): void { window.clearInterval(this.timer); }

  private reset(): void {
    this.fraction = 0;
    this.pct.textContent = '0';
    this.label.textContent = 'Loading';
    this.fill.style.transform = 'scaleX(0)';
    this.bar.setAttribute('aria-valuenow', '0');
  }

  private nextTip(): void {
    this.tip.textContent = GENERAL_TIPS[this.tipIndex % GENERAL_TIPS.length]!;
    this.tipIndex++;
  }
}

// Settings --------------------------------------------------------------------

export interface SettingsScreen { el: HTMLElement; set(s: Settings): void }

export const GEAR_OPTIONS: readonly Option<Settings['dragGears']>[] = [{ value: 'manual', label: 'By hand' }, { value: 'auto', label: 'Automatic' }];
const QUALITY_LABEL: Record<string, string> = { auto: 'Auto', low: 'Low', medium: 'Medium', high: 'High', ultra: 'Ultra' };
const CAMERA_LABEL: Record<string, string> = { chase: 'Chase', far: 'Far', bonnet: 'Bonnet' };

export function buildSettings(sound: (k: Sound) => void, initial: Settings, onChange: (s: Settings) => void, onResetBest: () => void, onBack: () => void, online: HTMLElement | null = null): SettingsScreen {
  let cur: Settings = { ...initial };
  const move = (): void => sound('move');
  const upd = <K extends keyof Settings>(k: K) => (v: Settings[K]): void => { cur = { ...cur, [k]: v }; onChange(cur); };
  const opts = <T extends string>(vals: readonly T[], labels: Record<string, string>): Option<T>[] => vals.map((v) => ({ value: v, label: labels[v]! }));

  const quality = new Choice('Quality', opts(QUALITY_OPTIONS, QUALITY_LABEL), cur.quality, upd('quality'), move);
  const fps = new Choice('Show frame rate', ON_OFF, cur.showFps, upd('showFps'), move);
  const blur = new Choice('Motion blur', ON_OFF, cur.motionBlur, upd('motionBlur'), move);
  const shake = new Choice('Camera shake', ON_OFF, cur.cameraShake, upd('cameraShake'), move);
  const camera = new Choice('Camera', opts(CAMERA_OPTIONS, CAMERA_LABEL), cur.camera, upd('camera'), move);
  const units = new Choice('Speed', [{ value: 'kmh', label: 'km/h' }, { value: 'mph', label: 'mph' }] as Option<Settings['units']>[], cur.units, upd('units'), move);
  const assist = new Choice('Steering assist', ON_OFF, cur.steeringAssist, upd('steeringAssist'), move);
  const touch = new Choice('Touch steering', [{ value: 'buttons', label: 'Buttons' }, { value: 'tilt', label: 'Tilt' }] as Option<Settings['touchSteer']>[], cur.touchSteer, upd('touchSteer'), move);
  const gears = new Choice('Drag strip gears', GEAR_OPTIONS, cur.dragGears, upd('dragGears'), move);
  const dragon = new Choice('Dragon fire', ON_OFF, cur.dragonFire, upd('dragonFire'), move);
  const master = new Slider('Master volume', cur.masterVolume, upd('masterVolume'), move);
  const music = new Slider('Music', cur.musicVolume, upd('musicVolume'), move);
  const effects = new Slider('Effects', cur.effectsVolume, upd('effectsVolume'), move);
  const mute = new Choice('Mute', ON_OFF, cur.muted, upd('muted'), move);

  const confirmBox = h('div', { class: 'dp-confirm', role: 'alertdialog', 'aria-label': 'Reset best times', hidden: true });
  const resetBtn = btn('Reset best times', () => {
    sound('select');
    confirmBox.hidden = false;
    resetBtn.hidden = true;
    keep.focus({ preventScroll: true });
    confirmBox.scrollIntoView({ block: 'nearest' });
  }, 'dp-btn dp-btn--quiet');
  const yes = btn('Reset', () => { sound('select'); onResetBest(); closeConfirm('Records cleared.'); }, 'dp-btn dp-btn--danger');
  const keep = btn('Keep', () => { sound('back'); closeConfirm(''); }, 'dp-btn');
  const doneNote = h('span', { class: 'dp-row__note dp-done', role: 'status' });
  const closeConfirm = (msg: string): void => {
    confirmBox.hidden = true;
    resetBtn.hidden = false;
    doneNote.textContent = msg;
    resetBtn.focus({ preventScroll: true });
  };
  confirmBox.append(h('p', { text: 'Clear every best lap, race time and drift score on this device? This cannot be undone.' }), h('div', 'dp-actions', yes, keep));

  const group = (title: string, ...rows: HTMLElement[]): HTMLElement =>
    h('div', { class: 'dp-group', role: 'group', 'aria-label': title }, h('h3', { class: 'dp-group__title', text: title }), ...rows);

  const s = sheet('Settings', 'Settings', 'dp-sheet--form');
  s.body.append(
    group('Picture', row('Quality', quality.el, 'Auto adapts to your device'), row('Motion blur', blur.el), row('Camera shake', shake.el), row('Show frame rate', fps.el)),
    group('Driving', row('Camera', camera.el), row('Speed', units.el), row('Steering assist', assist.el), row('Touch steering', touch.el, 'Tilt asks for motion access'), row('Dragon fire', dragon.el, 'On Dragon Pass, in the last lap'), row('Drag strip gears', gears.el, 'By hand is quicker, once you can')),
    group('Sound', row('Master volume', master.el), row('Music', music.el), row('Effects', effects.el), row('Mute', mute.el, 'M on a keyboard')),
    ...(online ? [online] : []),
    group('Records', h('div', 'dp-row dp-row--wide', resetBtn, doneNote), confirmBox));
  s.foot.append(btn('Back', onBack, 'dp-btn'));
  return {
    el: screen('settings', 'Settings', s.el),
    set(v: Settings): void {
      cur = { ...v };
      quality.set(v.quality); fps.set(v.showFps); blur.set(v.motionBlur); shake.set(v.cameraShake);
      camera.set(v.camera); units.set(v.units); assist.set(v.steeringAssist); touch.set(v.touchSteer); dragon.set(v.dragonFire); gears.set(v.dragGears);
      master.set(v.masterVolume); music.set(v.musicVolume); effects.set(v.effectsVolume); mute.set(v.muted);
    },
  };
}

// Controls --------------------------------------------------------------------

export interface ControlsScreen { el: HTMLElement; setDevice(d: HintDevice): void }

export function buildControls(onBack: () => void): ControlsScreen {
  const head = h('tr', null, h('th', { scope: 'col', text: 'Action' }),
    h('th', { scope: 'col', 'data-col': 'keyboard', text: 'Keyboard' }), h('th', { scope: 'col', 'data-col': 'gamepad', text: 'Gamepad' }), h('th', { scope: 'col', 'data-col': 'touch', text: 'Touch' }));
  const body = [...CONTROL_ROWS, ...DRAG_ROWS].map((r) => h('tr', null, h('th', { scope: 'row', text: r.action }),
    h('td', { 'data-col': 'keyboard', text: r.keyboard || '\u2013' }), h('td', { 'data-col': 'gamepad', text: r.gamepad || '\u2013' }), h('td', { 'data-col': 'touch', text: r.touch || '\u2013' })));
  const table = h('table', 'dp-table dp-keys', h('thead', null, head), h('tbody', null, ...body));
  const s = sheet('How to drive', 'Controls', 'dp-sheet--form');
  s.body.append(table);
  s.foot.append(btn('Back', onBack, 'dp-btn'));
  return { el: screen('controls', 'Controls', s.el), setDevice: (d) => { table.dataset.device = d; } };
}

// Credits ---------------------------------------------------------------------

export function parseCredits(raw: unknown): Credit[] | null {
  if (!Array.isArray(raw)) return null;
  const out: Credit[] = [];
  for (const item of raw.slice(0, 200)) {
    if (typeof item !== 'object' || item === null) continue;
    const o = item as Record<string, unknown>;
    const str = (k: string): string => (typeof o[k] === 'string' ? (o[k] as string).slice(0, 200) : '');
    let url = str('url');
    try { const u = new URL(url); if (u.protocol !== 'https:' && u.protocol !== 'http:') url = ''; } catch { url = ''; }
    const c = { title: str('title'), author: str('author'), licence: str('licence'), url };
    if (c.title) out.push(c);
  }
  return out;
}

export interface CreditsScreen { el: HTMLElement; load(): void }

export function buildCredits(baseUrl: string, onBack: () => void): CreditsScreen {
  const list = h('ul', 'dp-credits');
  const render = (items: readonly Credit[]): void => {
    const hadFocus = list.contains(document.activeElement);
    list.replaceChildren(...items.map((c) => h('li', 'dp-credit',
      c.url ? h('a', { class: 'dp-f dp-credit__title', href: c.url, target: '_blank', rel: 'noopener noreferrer', text: c.title }) : h('span', { class: 'dp-credit__title', text: c.title }),
      h('span', { class: 'dp-credit__meta', text: [c.author, c.licence].filter(Boolean).join('. ') }))));
    // A fresh list replaces the focused link; keep keyboard focus on the screen.
    if (hadFocus) list.querySelector<HTMLElement>('.dp-f')?.focus({ preventScroll: true });
  };
  render(BUILT_IN_CREDITS);
  let loaded = false;
  const s = sheet('With thanks', 'Credits', 'dp-sheet--form');
  s.body.append(h('p', { class: 'dp-lede', text: 'Dragon Pass is a Butterloop game, made with these and with thanks to their authors.' }), list);
  s.foot.append(btn('Back', onBack, 'dp-btn'));
  return {
    el: screen('credits', 'Credits', s.el),
    load(): void {
      if (loaded) return;
      loaded = true;
      fetch(`${baseUrl}credits.json`, { cache: 'no-cache' })
        .then((r) => (r.ok ? r.json() : null))
        .then((j: unknown) => { const items = parseCredits(j); if (items && items.length) render(items); })
        .catch(() => { loaded = false; /* keep the built-in list, try again next visit */ });
    },
  };
}

// Problem ---------------------------------------------------------------------

export interface ErrorScreen { el: HTMLElement; set(title: string, detail: string): void }

export function buildError(): ErrorScreen {
  const s = sheet('Something went wrong', 'This browser cannot run Dragon Pass', 'dp-sheet--form dp-sheet--error');
  const detail = h('p', 'dp-lede');
  s.body.append(detail);
  s.foot.append(btn('Reload', () => location.reload(), 'dp-btn dp-btn--go'),
    h('a', { class: 'dp-f dp-btn dp-btn--quiet', href: 'https://butterloop.com', text: 'Back to Butterloop' }));
  return { el: screen('unsupported', 'Problem', s.el), set: (t, d) => { s.title.textContent = t; detail.textContent = d; } };
}
