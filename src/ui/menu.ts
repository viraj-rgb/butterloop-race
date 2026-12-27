import type { SaveData } from '../core/types.ts';
import { brandMark, mapPic, two } from './art.ts';
import { CAR_COUNT, PRESS_TO_START, type HintDevice } from './copy.ts';
import { h } from './dom.ts';
import { describeConfig, fitConfig } from './flow.ts';
import { formatTime } from './format.ts';
import { btn, masthead, screen } from './kit.ts';

/** Title, main menu and pause. */

export interface TitleScreen { el: HTMLElement; setDevice(d: HintDevice): void }

export function buildTitle(onPress: () => void): TitleScreen {
  const press = h('button', { type: 'button', class: 'dp-f dp-press' }, h('span', { class: 'dp-press__text', text: PRESS_TO_START.keyboard }), h('span', { class: 'dp-press__bar', 'aria-hidden': 'true' }));
  press.addEventListener('click', onPress);
  const word = h('h1', 'dp-word', h('span', { text: 'Dragon' }), h('span', { text: 'Pass' }));
  const block = h('div', 'dp-titleblock',
    h('div', 'dp-titleblock__mark', brandMark()),
    word,
    h('p', { class: 'dp-titleblock__line', text: `${CAR_COUNT} cars, six places, eight ways to race.` }),
    press);
  const el = screen('title', 'Dragon Pass', block, h('p', { class: 'dp-byline', text: 'A Butterloop game' }));
  el.addEventListener('click', (e) => { if (e.target !== press && !press.contains(e.target as Node)) onPress(); });
  return { el, setDevice: (d) => { press.firstElementChild!.textContent = PRESS_TO_START[d]; } };
}

export interface MenuItem { label: string; sub: string; run: () => void }

export interface MenuScreen { el: HTMLElement; quick: HTMLButtonElement; first: HTMLButtonElement; refresh(save: SaveData): void }

export function buildMenu(items: readonly MenuItem[], onQuick: () => void): MenuScreen {
  const buttons = items.map((it, i) => {
    const b = h('button', { type: 'button', class: `dp-f dp-item${i === 0 ? ' dp-item--hero' : ''}` },
      h('span', { class: 'dp-item__num', text: two(i + 1), 'aria-hidden': 'true' }),
      h('span', { class: 'dp-item__text', text: it.label }),
      h('span', { class: 'dp-item__sub', text: it.sub }));
    b.style.setProperty('--i', String(i));
    b.addEventListener('click', it.run);
    return b;
  });
  const quickDesc = h('span', 'dp-quick__desc');
  const quickPic = h('span', { class: 'dp-quick__pic', 'aria-hidden': 'true' });
  const quick = h('button', { type: 'button', class: 'dp-f dp-quick' },
    quickPic, h('span', { class: 'dp-quick__k', text: 'Quick race' }), quickDesc, h('span', { class: 'dp-quick__go', 'aria-hidden': 'true' }));
  quick.addEventListener('click', onQuick);
  const stats = h('p', 'dp-menu__stats');
  const stat = (v: string, k: string): HTMLElement => h('span', 'dp-prof', h('span', { class: 'dp-prof__v', text: v }), h('span', { class: 'dp-prof__k', text: k }));
  const link = h('a', { class: 'dp-f dp-link', href: 'https://butterloop.com', rel: 'noopener', text: 'A Butterloop game' });
  const sheetEl = h('div', 'dp-sheet dp-sheet--menu',
    masthead('Main menu'),
    h('h1', 'dp-word dp-word--menu', h('span', { text: 'Dragon' }), h('span', { text: 'Pass' })),
    h('nav', { class: 'dp-menu', 'aria-label': 'Main menu' }, buttons[0]!, quick, h('div', 'dp-menu__more', ...buttons.slice(1))),
    h('div', 'dp-sheet__foot dp-menu__foot', stats, link));
  const el = screen('menu', 'Main menu', sheetEl);
  return {
    el, quick, first: buttons[0]!,
    refresh(save): void {
      const c = fitConfig(save.config);
      quickDesc.textContent = describeConfig(c);
      quick.setAttribute('aria-label', `Quick race: ${describeConfig(c)}`);
      quickPic.replaceChildren(mapPic(c.map));
      const laps = Object.values(save.best).map((b) => b.lap).filter((l): l is number => l !== null);
      const best = laps.length ? formatTime(Math.min(...laps)) : '--';
      stats.setAttribute('aria-label', save.races === 0 ? 'No races yet' : `${save.races} ${save.races === 1 ? 'race' : 'races'}, ${save.wins} ${save.wins === 1 ? 'win' : 'wins'}, best lap ${best}`);
      stats.replaceChildren(stat(String(save.races), save.races === 1 ? 'Race' : 'Races'), stat(String(save.wins), save.wins === 1 ? 'Win' : 'Wins'), stat(best, 'Best lap'));
    },
  };
}

export interface PauseScreen { el: HTMLElement; status: HTMLElement; title: HTMLElement; /** Online the race goes on, and nobody can restart it. */ online(on: boolean): void }

export function buildPause(actions: readonly [string, () => void][]): PauseScreen {
  const status = h('p', 'dp-lede dp-pause__status');
  const title = h('h2', { class: 'dp-h', text: 'Paused' });
  const buttons = actions.map(([l, fn], i) => { const b = btn(l, fn, 'dp-item'); b.style.setProperty('--i', String(i)); return b; });
  const nav = h('nav', { class: 'dp-menu dp-menu--compact', 'aria-label': 'Pause menu' },
    ...buttons);
  const el = screen('pause', 'Paused', h('div', 'dp-sheet dp-sheet--pause', masthead('Race menu'), title, status, nav)), restart = buttons.find((b) => b.textContent === 'Restart')!, quit = buttons.at(-1)!, quitText = quit.textContent!;
  return { el, status, title, online: (on) => { title.textContent = on ? 'The race goes on' : 'Paused'; restart.hidden = on; quit.firstElementChild!.textContent = on ? 'Leave the race' : quitText; } };
}
