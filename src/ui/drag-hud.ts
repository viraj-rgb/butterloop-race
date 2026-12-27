import './drag.css';
import { CARS } from '../core/cars.ts';
import { type DragRun, type DragSlip, type DragState, EIGHTH_MILE, QUARTER_MILE, SIXTY_FEET } from '../core/drag.ts';
import type { CarState, RaceState, SimEvent } from '../core/types.ts';
import { boostLabel, LAUNCH_CALL, sayNow, SHIFT_CALL, slipTime } from './drag-copy.ts';
import { RevBand } from './drag-gauge.ts';
import { Bar, Flag, h, reducedMotion, Slot } from './dom.ts';
import { displaySpeed, estimateGap, formatDelta, gearLabel, unitLabel } from './format.ts';
import { Digits, type HudEnv } from './hud-kit.ts';
import type { Banner, Callout } from './hud-moments.ts';

const span = (cls: string, text = ''): HTMLSpanElement => h('span', { class: cls, text });
const TREE_AFTER_GREEN = 1.4, DASH = '\u2013';

/** One number of the time slip in both lanes. The quicker one is marked once both are in. */
class SlipRow {
  readonly el: HTMLDivElement; private readonly a = new Digits('rh-dslip__v'); private readonly b = new Digits('rh-dslip__v'); private readonly fA: Flag; private readonly fB: Flag;
  constructor(label: string) {
    this.el = h('div', 'rh-dslip__row', this.a.el, span('rh-cap', label), this.b.el); this.fA = new Flag(this.a.el, 'is-best'); this.fB = new Flag(this.b.el, 'is-best');
  }
  set(a: number | null, b: number | null, text: (v: number | null) => string, more = false, judged = true): void {
    this.a.set(text(a)); this.b.set(text(b)); const both = judged && a !== null && b !== null;
    this.fA.set(both && (more ? a > b : a < b)); this.fB.set(both && (more ? b > a : b < a));
  }
}

/** The display of a drag race: the light tree, the big rev band, both time slips, and who is ahead. */
export class DragHud {
  readonly el: HTMLDivElement;
  private readonly fTree: Flag; private readonly ambers: Flag[] = []; private readonly greens: Flag[] = []; private readonly reds: Flag[] = []; private readonly pre: Flag[] = []; private readonly staged: Flag[] = [];
  private readonly band = new RevBand(); private readonly speed = new Digits('rh-drev__speed'); private readonly unit: Slot; private readonly gear: Slot; private readonly fShift: Flag;
  private readonly boost: Bar; private readonly boostText: Slot; private readonly fArmed: Flag; private readonly fBurning: Flag;
  private readonly run: Slot; private readonly wins = [span('rh-dmatch__wins'), span('rh-dmatch__wins')] as const; private readonly names: [Slot, Slot]; private readonly bars = [span('rh-dmatch__car'), span('rh-dmatch__car')] as const; private readonly slipNames: [Slot, Slot]; private shownWins = '';
  private readonly rows = { reaction: new SlipRow('Reaction'), sixty: new SlipRow('60 ft'), eighth: new SlipRow('1/8 mile'), et: new SlipRow('1/4 mile'), trap: new SlipRow('Speed') };
  private readonly dots = [span('rh-dlane__car is-me'), span('rh-dlane__car')] as const; private readonly dotAt = [-1, -1]; private readonly gap = new Digits('rh-dlane__gap'); private readonly fAhead: Flag; private readonly fBehind: Flag;
  private readonly say: Slot; private readonly heat: Bar; private readonly fHeat: Flag; private readonly fSay: Flag; private readonly grade = span('rh-drag__grade');
  private car = ''; private clock = 0; private slow = 0;
  private readonly trapText = (v: number | null): string => (v === null ? DASH : String(displaySpeed(v, this.env.settings.units)));

  constructor(private readonly env: HudEnv, private readonly banner: Banner, private readonly callout: Callout) {
    const lamp = (kind: string, into: Flag[]): HTMLSpanElement => { const e = span(`rh-lamp rh-lamp--${kind}`); into.push(new Flag(e, 'is-lit')); return e; };
    const pair = (kind: string, into: Flag[]): HTMLElement => h('span', `rh-dtree__pair rh-dtree__pair--${kind}`, lamp(kind, into), lamp(kind, into));
    const tree = h('div', { class: 'rh-dtree', 'aria-hidden': 'true' }, pair('pre', this.pre), pair('stage', this.staged), pair('amber', this.ambers), pair('amber', this.ambers), pair('amber', this.ambers), pair('green', this.greens), pair('red', this.reds));
    this.fTree = new Flag(tree, 'is-on');

    const unit = span('rh-cap', unitLabel(env.settings.units)), gear = span('rh-drev__gearn'), fill = span('rh-dboost__fill'), state = span('rh-dboost__state');
    const boost = h('div', 'rh-dboost', span('rh-cap', 'Boost'), h('span', 'rh-dboost__track', fill), state);
    const rev = h('div', 'rh-drev', h('div', 'rh-drev__gear', gear), h('div', 'rh-drev__dial', this.band.el, boost), h('div', 'rh-drev__num', this.speed.el, unit));
    this.unit = new Slot(unit); this.gear = new Slot(gear); this.fShift = new Flag(rev, 'is-shift');
    this.boost = new Bar(fill, 60); this.boostText = new Slot(state); this.fArmed = new Flag(boost, 'is-ready'); this.fBurning = new Flag(boost, 'is-on');

    const run = span('rh-dmatch__runt'), n0 = span('rh-dmatch__name'), n1 = span('rh-dmatch__name'); this.names = [new Slot(n0), new Slot(n1)]; this.run = new Slot(run);
    const match = h('div', 'rh-dmatch', h('div', 'rh-dmatch__run', run), h('div', 'rh-dmatch__row is-me', this.bars[0], n0, this.wins[0]), h('div', 'rh-dmatch__row', this.bars[1], n1, this.wins[1]));

    const s0 = span('rh-dslip__who is-me'), s1 = span('rh-dslip__who'), r = this.rows; this.slipNames = [new Slot(s0), new Slot(s1)];
    const slip = h('div', 'rh-dslip', h('div', 'rh-dslip__head', s0, s1), r.reaction.el, r.sixty.el, r.eighth.el, r.et.el, r.trap.el);

    this.fAhead = new Flag(this.gap.el, 'is-ahead'); this.fBehind = new Flag(this.gap.el, 'is-behind');
    const mark = (m: number): HTMLSpanElement => h('span', { class: 'rh-dlane__mark', style: `left:${(m / QUARTER_MILE) * 100}%` });
    const lane = h('div', { class: 'rh-dlane', 'aria-hidden': 'true' }, h('div', 'rh-dlane__road', mark(SIXTY_FEET), mark(EIGHTH_MILE), h('span', 'rh-dlane__line', this.dots[0]), h('span', 'rh-dlane__line', this.dots[1])), this.gap.el);

    const say = span('rh-dsay__text'), hot = span('rh-dboost__fill'), heat = h('span', 'rh-dboost__track rh-dsay__heat', hot), sayBox = h('div', { class: 'rh-dsay', role: 'status', 'aria-live': 'polite' }, say, heat);
    this.say = new Slot(say); this.heat = new Bar(hot, 50); this.fHeat = new Flag(heat, 'is-on'); this.fSay = new Flag(sayBox, 'is-on');
    this.el = h('div', { class: 'rh-drag', hidden: true }, h('div', 'rh-drag__tl', match), h('div', 'rh-drag__tr', slip), h('div', 'rh-drag__top', lane), tree, h('div', 'rh-drag__mid', banner.el, callout.el), h('div', 'rh-drag__low', sayBox, this.grade, rev));
  }

  refresh(): void { this.unit.set(unitLabel(this.env.settings.units)); }
  reset(): void { this.car = ''; this.shownWins = ''; this.dotAt.fill(-1); this.grade.getAnimations().forEach((a) => a.cancel()); this.banner.hide(); }
  dispose(): void { this.band.dispose(); }

  update(state: RaceState, dt: number): void {
    const d = state.drag, me = state.player, rival = state.cars[1]; if (!d) return;
    if (me.car !== this.car) { this.car = me.car; this.band.setCar(CARS[me.car]); state.cars.slice(0, 2).forEach((c, i) => { const colour = CARS[c.car].colours[c.colour]?.body ?? '#f6f2e9'; this.bars[i]!.style.background = colour; this.dots[i]!.style.setProperty('--car', colour); }); }
    this.clock += dt;
    this.lamps(d);
    const waiting = !d.launched, b = d.launchBand, red = CARS[me.car].redlineRpm, box = me.gear > 0 && me.gear < CARS[me.car].gears;
    if (waiting && d.gears === 'manual') this.band.setZones(b[0], b[1], b[2], b[3]); else if (box) this.band.setZones(d.shiftGood, d.shiftBest, red, red); else this.band.setZones(0, red, red, 0);
    this.band.draw(me.rpm, this.clock, !waiting && box && !me.shifting);
    this.speed.set(String(displaySpeed(Math.max(0, me.speed), this.env.settings.units))); this.gear.set(gearLabel(me.gear, CARS[me.car].gears)); this.fShift.set(!waiting && box && !me.shifting && me.rpm >= d.shiftBest);
    this.boost.set(me.boost); this.fArmed.set(d.armed && !me.boosting); this.fBurning.set(me.boosting);
    if (rival) this.lane(d, me, rival);
    this.slow += dt; if (this.slow < 0.05 && dt > 0) return; this.slow = 0;
    this.words(d, me); this.slips(d, state);
  }

  handleEvents(events: readonly SimEvent[], state: RaceState): void {
    const me = state.player.id;
    for (const e of events) {
      if (e.type === 'launch' && e.car === me) { const [big, small] = LAUNCH_CALL[e.grade]; this.callout.show(big, small, e.grade === 'perfect' ? 'bank' : e.grade === 'bog' || e.grade === 'spin' ? 'lost' : 'reset'); }
      else if (e.type === 'shiftgrade' && e.car === me) this.flashGrade(e.grade, SHIFT_CALL[e.grade]);
      else if (e.type === 'redlight') { if (e.car === me) this.banner.show('Red light', 'You left before green', 'red', 2200); else this.callout.show('Red light', `${state.cars[e.car]?.name ?? 'Rival'} jumped`, 'lost'); }
      else if (e.type === 'dragrun') this.verdict(e.run, state);
      else if (e.type === 'dragreset') { this.banner.hide(); this.dotAt.fill(-1); }
    }
  }

  // Parts ---------------------------------------------------------------------

  private verdict(run: DragRun, state: RaceState): void {
    const me = state.player.id, won = run.winner === me, over = state.drag?.winner ?? null, mine = run.slips.find((s) => s.car === me)!, by = run.margin !== null ? `by ${run.margin.toFixed(3)} s` : '';
    const why = run.reason === 'red' ? (won ? 'Red light in the other lane' : 'You left before green') : run.reason === 'out' ? (won ? 'The other lane never got there' : 'Did not finish') : by;
    const title = over !== null ? (over === me ? 'You win' : 'You lose') : won ? 'You take the run' : `${state.cars[run.winner]?.name ?? 'Rival'} takes the run`;
    this.banner.show(title, mine.et !== null && run.reason === 'finish' ? `${slipTime(mine.et)} s, ${why}` : why, won ? 'finish' : 'lap', 3600);
  }

  private lamps(d: DragState): void {
    this.fTree.set(d.stage === 'roll' || d.stage === 'staged' || d.stage === 'tree' || (d.stage === 'run' && d.since < TREE_AFTER_GREEN));
    for (let i = 0; i < 2; i++) {
      this.pre[i]!.set(d.pre[i] ?? false); this.staged[i]!.set(d.staged[i] ?? false); this.reds[i]!.set(d.red[i] ?? false); this.greens[i]!.set(d.green && !(d.red[i] ?? false));
      for (let k = 0; k < 3; k++) this.ambers[k * 2 + i]!.set(d.ambers === k + 1 && !(d.red[i] ?? false));
    }
  }

  private lane(d: DragState, me: CarState, rival: CarState): void {
    for (let i = 0; i < 2; i++) {
      const c = i === 0 ? me : rival, f = Math.round(Math.min(1, Math.max(0, (c.progress + CARS[c.car].shape.frontAxle) / QUARTER_MILE)) * 400);
      if (f !== this.dotAt[i]) { this.dotAt[i] = f; this.dots[i]!.style.transform = `translate3d(${f / 4}%, 0, 0)`; }
    }
    const run = d.stage === 'run' && d.launched, t = run ? estimateGap(me.progress - rival.progress, me.speed, rival.speed) : 0, ahead = me.progress >= rival.progress;
    this.gap.set(run && me.speed > 6 ? formatDelta(ahead ? -Math.abs(t) : Math.abs(t), 2) : ''); this.fAhead.set(run && ahead); this.fBehind.set(run && !ahead);
  }

  private words(d: DragState, me: CarState): void {
    const text = sayNow(d, me.id, this.env.device); this.say.set(text); this.fSay.set(text !== '');
    this.fHeat.set(d.stage === 'burnout'); this.heat.set(d.heat[me.id] ?? 0); this.boostText.set(boostLabel(d, me.boost, me.boosting, this.env.device));
    this.run.set(d.of === 1 ? 'One run' : `Run ${d.run} of ${d.of}`);
    const key = d.wins.join(); if (key === this.shownWins) return; this.shownWins = key;
    const need = Math.floor(d.of / 2) + 1; this.wins.forEach((el, i) => el.replaceChildren(...Array.from({ length: need }, (_, k) => span(`rh-dmatch__pip${k < (d.wins[i] ?? 0) ? ' is-won' : ''}`))));
  }

  private slips(d: DragState, state: RaceState): void {
    const a = d.slips[0], b = d.slips[1]; if (!a || !b) return;
    for (const slots of [this.names, this.slipNames]) { slots[0].set('You'); slots[1].set(b.name); }
    const r = this.rows, live = (s: DragSlip): number | null => s.et ?? (state.cars[s.car]!.lapTime > 0 && d.stage === 'run' ? Math.floor(state.cars[s.car]!.lapTime * 10) / 10 : null), done = a.et !== null && b.et !== null;
    r.reaction.set(a.red ? null : a.reaction, b.red ? null : b.reaction, a.red || b.red ? (v) => (v === null ? 'Red' : slipTime(v)) : slipTime);
    r.sixty.set(a.sixty, b.sixty, slipTime); r.eighth.set(a.eighth, b.eighth, slipTime);
    r.et.set(live(a), live(b), done ? slipTime : (v) => (v === null ? DASH : v === a.et || v === b.et ? slipTime(v) : v.toFixed(1)), false, done); r.trap.set(a.trap, b.trap, this.trapText, true);
  }

  private flashGrade(kind: string, text: string): void {
    const g = this.grade; g.textContent = text; g.dataset.kind = kind; g.getAnimations().forEach((x) => x.cancel());
    g.animate(reducedMotion() ? [{ opacity: 1 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }] : [{ opacity: 0, transform: 'translate3d(0, 8px, 0)' }, { opacity: 1, transform: 'none', offset: 0.12 }, { opacity: 1, transform: 'none', offset: 0.75 }, { opacity: 0, transform: 'none' }], { duration: 850, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'forwards' });
  }
}
