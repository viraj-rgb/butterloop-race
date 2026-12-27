import { isOnlineBuild, troubleText } from '../net/config.ts';
import type { Times } from '../net/times.ts';
import { h } from './dom.ts';
import { NameForm, suggestName } from './ghost-parts.ts';
import { btn, type Sound } from './kit.ts';

/** The "Online" part of the settings: the nickname and everything the server knows. */
export function buildOnlineGroup(times: Times, sound: (k: Sound) => void): { el: HTMLElement; refresh(): void } {
  const name = h('span', 'dp-online__name'), note = h('p', { class: 'dp-row__note dp-done', role: 'status' }), say = (t: string): void => { note.textContent = t; };
  const change = btn('Change', () => { sound('select'); say(''); form.open(times.player.name ?? suggestName()); swap(true); form.input.focus(); form.input.select(); }, 'dp-btn dp-btn--quiet');
  const form = new NameForm('dp-set-name', 'Save', 'Cancel', (n) => { swap(false); change.focus({ preventScroll: true }); say('Saving.'); void times.rename(n).then((e) => { say(e ? troubleText(e) : 'Saved.'); refresh(); }); refresh(); }, () => { sound('back'); swap(false); change.focus({ preventScroll: true }); });
  const row = h('div', 'dp-row', h('span', 'dp-row__label', 'Nickname', h('small', { class: 'dp-row__note', text: 'Shown beside your times' })), h('span', 'dp-online__side', name, change));
  const swap = (editing: boolean): void => { row.hidden = editing; form.el.hidden = !editing; }; form.el.hidden = true;

  const box = h('div', { class: 'dp-confirm', role: 'alertdialog', 'aria-label': 'Delete my times', hidden: true });
  const wipe = btn('Delete my times', () => { sound('select'); say(''); box.hidden = false; wipe.hidden = true; keep.focus({ preventScroll: true }); box.scrollIntoView({ block: 'nearest' }); }, 'dp-btn dp-btn--quiet');
  const close = (): void => { box.hidden = true; wipe.hidden = false; };
  const yes = btn('Delete', () => { sound('select'); close(); say('Deleting.'); void times.deleteOnline().then((e) => { say(e ? troubleText(e) : 'Your times and your nickname are gone from the leaderboards.'); refresh(); (wipe.hidden ? change : wipe).focus({ preventScroll: true }); }); }, 'dp-btn dp-btn--danger');
  const keep = btn('Keep', () => { sound('back'); close(); wipe.focus({ preventScroll: true }); }, 'dp-btn');
  box.append(h('p', { text: 'Take every lap of yours off the leaderboards, with your nickname? Links to them stop working. Records on this device stay.' }), h('div', 'dp-actions', yes, keep));

  const wipeRow = h('div', 'dp-row dp-row--wide', wipe), online = h('div', null, row, form.el, wipeRow, box, note);
  const el = h('div', { class: 'dp-group', role: 'group', 'aria-label': 'Online' }, h('h3', { class: 'dp-group__title', text: 'Online' }), isOnlineBuild() ? online : h('p', { class: 'dp-lede dp-online__off', text: 'Online times are not available in this version of the game.' }));
  const refresh = (): void => { const n = times.player.name; name.textContent = n ?? 'None yet'; change.firstElementChild!.textContent = n ? 'Change' : 'Choose'; wipeRow.hidden = !n; };
  refresh(); return { el, refresh };
}
