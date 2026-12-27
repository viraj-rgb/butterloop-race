import { CARS } from '../core/cars.ts';
import type { DragRun, DragSlip } from '../core/drag.ts';
import type { RaceState, Settings } from '../core/types.ts';
import { bestRun, totalTime } from '../sim/drag-rules.ts';
import { LAUNCH_CALL, slipTime } from './drag-copy.ts';
import { h } from './dom.ts';
import { displaySpeed, unitLabel } from './format.ts';

/** Results of a drag race: every run as a printed time slip, both lanes side by side. */

export interface DragResultView { big: string; verdict: string; body: HTMLElement[] }

const colourOf = (s: Readonly<DragSlip>): string => CARS[s.model].colours[s.colour]?.body ?? '#888';
const REASON: Readonly<Record<DragRun['reason'], string>> = { finish: '', red: 'Red light', out: 'Did not finish' };

export function dragResults(state: RaceState, units: Settings['units']): DragResultView {
  const d = state.drag!, me = state.player.id, mine = d.wins[me] ?? 0, theirs = d.wins.reduce((n, w, i) => (i === me ? n : n + w), 0), best = bestRun(d.history.flatMap((r) => r.slips.filter((s) => s.car === me)));
  const rival = state.cars.find((c) => c.id !== me)?.name ?? 'Rival';
  return {
    big: `${mine}\u2013${theirs}`,
    verdict: `${d.winner === me ? 'You won.' : `${rival} won.`}${best ? ` Best run ${slipTime(best.et)} at ${displaySpeed(best.trap ?? 0, units)} ${unitLabel(units)}.` : ' No legal run.'}`,
    body: [h('div', 'dp-tickets', ...d.history.map((r) => ticket(r, me, units, best)))],
  };
}

function ticket(run: DragRun, me: number, units: Settings['units'], best: Readonly<DragSlip> | null): HTMLElement {
  const a = run.slips.find((s) => s.car === me)!, b = run.slips.find((s) => s.car !== me), sides = b ? [a, b] : [a];
  const line = (label: string, pick: (s: Readonly<DragSlip>) => number | null, text: (v: number) => string = slipTime, more = false): HTMLElement => {
    const v = sides.map(pick), quick = v.length === 2 && v[0] != null && v[1] != null ? (more ? v[0] > v[1] : v[0] < v[1]) ? 0 : 1 : -1;
    return h('tr', null, h('th', { scope: 'row', text: label }), ...v.map((x, i) => h('td', { class: `n dp-mono${i === quick ? ' is-fastest' : ''}`, text: x === null ? '\u2013' : text(x) })));
  };
  const won = run.winner === me, launch = (s: Readonly<DragSlip>): string => (s.red ? 'Red light' : s.launch ? LAUNCH_CALL[s.launch][0].replace(' launch', '') : 'Never left');
  return h('section', { class: `dp-ticketslip${won ? ' is-won' : ''}`, 'aria-label': `Run ${run.run}` },
    h('header', 'dp-ticketslip__head', h('span', { class: 'dp-ticketslip__run', text: `Run ${run.run}` }), h('span', { class: 'dp-ticketslip__won', text: `${won ? 'Won' : 'Lost'}${run.margin !== null && run.reason === 'finish' ? ` by ${run.margin.toFixed(3)}` : ''}` })),
    h('table', 'dp-table dp-ticketslip__table',
      h('thead', null, h('tr', null, h('td', { text: REASON[run.reason] }), ...sides.map((s) => h('th', { scope: 'col', class: 'n' }, h('span', { class: 'dp-dot', style: `--c:${colourOf(s)}`, 'aria-hidden': 'true' }), s.isPlayer ? 'You' : s.name)))),
      h('tbody', null,
        line('Reaction', (s) => s.reaction), line('60 ft', (s) => s.sixty), line('1/8 mile', (s) => s.eighth),
        h('tr', { class: a === best || (best !== null && a.et === best.et) ? 'dp-ticketslip__et is-record' : 'dp-ticketslip__et' }, ...line('1/4 mile', (s) => s.et).childNodes),
        line(unitLabel(units), (s) => s.trap, (v) => String(displaySpeed(v, units)), true), line('Green to finish', (s) => totalTime(s)),
        h('tr', null, h('th', { scope: 'row', text: 'Launch' }), ...sides.map((s) => h('td', { class: 'n', text: launch(s) }))),
        h('tr', null, h('th', { scope: 'row', text: 'Perfect shifts' }), ...sides.map((s) => h('td', { class: 'n dp-mono', text: s.launch === 'auto' ? 'Auto' : `${s.perfectShifts}/${s.shifts}` }))))));
}
