import { CARS } from '../core/cars.ts';
import { surfaceClass, type SurfaceClass, type TimeId, type WeatherId } from '../core/conditions.ts';
import { cleanName, NAME_FAULTS, NAME_MAX } from '../net/names.ts';
import { h } from './dom.ts';
import { btn, reveal } from './kit.ts';

/** Pieces shared by everything about ghosts and leaderboards. */

export const SURFACE_LABEL: Readonly<Record<SurfaceClass, string>> = { dry: 'Dry', wet: 'Wet', snow: 'Snow' };
const TIME_LABEL: Readonly<Record<TimeId, string>> = { dawn: 'Dawn', day: 'Day', sunset: 'Sunset', night: 'Night' };
const WEATHER_LABEL: Readonly<Record<WeatherId, string>> = { clear: 'clear', rain: 'rain', fog: 'fog', snow: 'snow' };
export const conditionsLabel = (time: TimeId, weather: WeatherId): string => `${TIME_LABEL[time]}, ${WEATHER_LABEL[weather]}`;
export const surfaceOf = (w: WeatherId): string => SURFACE_LABEL[surfaceClass(w)];
export const carDot = (car: keyof typeof CARS, colour: number): HTMLElement => h('span', { class: 'dp-dot', style: `--c:${(CARS[car].colours[colour] ?? CARS[car].colours[0]!).body}`, 'aria-hidden': 'true' });

const COPIED_MS = 2200;

/** Copies a link. Where the browser forbids that, the link appears next to the button to be copied by hand. */
export class CopyLink {
  readonly el = h('span', 'dp-copy');
  private readonly button: HTMLButtonElement; private readonly by = h('input', { class: 'dp-field dp-copy__field', type: 'text', readonly: true, 'aria-label': 'Link', hidden: true });
  private link = ''; private timer = 0;
  constructor(private readonly label = 'Copy link', cls = 'dp-btn') { this.button = btn(label, () => void this.copy(), cls); this.el.append(this.button, this.by); this.el.hidden = true; }
  set(link: string | null): void { this.link = link ?? ''; this.el.hidden = !link; this.by.hidden = true; this.say(this.label); }
  private say(text: string): void { window.clearTimeout(this.timer); this.button.firstElementChild!.textContent = text; }
  private async copy(): Promise<void> {
    try { await navigator.clipboard.writeText(this.link); this.say('Link copied'); this.timer = window.setTimeout(() => this.say(this.label), COPIED_MS); }
    catch { this.by.hidden = false; this.by.value = this.link; this.by.focus(); this.by.select(); this.say('Copy it from here'); }
  }
}

const FIRST = ['Late', 'Flat Out', 'Apex', 'Night', 'Gravel', 'Rapid', 'Lucky', 'Silent'], LAST = ['Braker', 'Fox', 'Hunter', 'Heron', 'Comet', 'Otter', 'Lark', 'Badger'];
const pick = (a: readonly string[]): string => a[Math.floor(Math.random() * a.length)]!;
/** A ready-made name, so that nobody needs a keyboard to have one. */
export const suggestName = (): string => { const n = `${pick(FIRST)} ${pick(LAST)}`; return n.length <= NAME_MAX ? n : pick(LAST); };

/** One line to type a nickname in. Enter sends it, Escape puts it away. */
export class NameForm {
  readonly el: HTMLElement; readonly input: HTMLInputElement;
  private readonly fault = h('p', { class: 'dp-namef__fault', role: 'alert' });
  constructor(id: string, go: string, cancel: string, onName: (name: string) => void, onCancel: () => void) {
    this.input = h('input', { class: 'dp-f dp-field', id, type: 'text', maxlength: NAME_MAX * 2, autocomplete: 'off', autocapitalize: 'words', spellcheck: 'false', enterkeyhint: 'done' });
    const send = (): void => { const { name, fault } = cleanName(this.input.value); this.fault.textContent = name === null ? NAME_FAULTS[fault!] : ''; if (name === null) this.input.focus(); else onName(name); };
    this.input.addEventListener('input', () => { this.fault.textContent = ''; });
    this.input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); send(); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onCancel(); } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); this.leave(e.key === 'ArrowDown' ? 1 : -1); } });
    this.el = h('div', 'dp-namef', h('label', { class: 'dp-cap', for: id, text: `Nickname, 2 to ${NAME_MAX} characters. Everybody sees it.` }),
      h('div', 'dp-namef__row', this.input, btn(go, send, 'dp-btn dp-btn--go'), btn(cancel, onCancel, 'dp-btn dp-btn--quiet')), this.fault);
  }
  /** The menus do not see keys pressed in a text field, so the way out of it is here. */
  private leave(by: 1 | -1): void { const all = [...this.input.closest('.dp-screen')!.querySelectorAll<HTMLElement>('.dp-f')].filter((e) => e.offsetParent !== null); reveal(all[(all.indexOf(this.input) + by + all.length) % all.length]); }
  open(name: string): void { this.input.value = name; this.fault.textContent = ''; }
}
