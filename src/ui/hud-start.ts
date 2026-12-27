import './hud-start.css';
import type { RaceState, SimEvent } from '../core/types.ts';
import { Flag, h, reducedMotion } from './dom.ts';
import { HiDpiCanvas } from './gauges.ts';
import { TONE, type HudEnv, type HudPart } from './hud-kit.ts';

/** The start: a tall count that lands each second inside a ring that closes round it, then Go. A Grand Prix has five red lamps instead. */

const GO_SECONDS = 1.1, LAMPS = 5, RING_STEPS = 120;
/** What the count shows: nothing, Ready, a number 1 to 3, Go. */
const NONE = -1, READY = 0, GO = 4;
const WORDS = ['Ready', '1', '2', '3', 'Go'];
const EASE = 'cubic-bezier(.2,.8,.2,1)';

/** The ring behind the count: a dark disc for contrast, a faint track and an arc that closes as the second runs out. */
class Ring extends HiDpiCanvas {
  private step = -1; private tone: string = TONE.white;
  private disc: CanvasGradient | null = null;

  constructor() { super('rh-start__ring'); }

  /** @param f 0 to 1 of the ring closed */
  set(f: number, tone: string): void {
    const q = Math.round(Math.min(1, Math.max(0, f)) * RING_STEPS);
    if (q === this.step && tone === this.tone) return;
    this.step = q; this.tone = tone; this.draw();
  }

  protected onResize(): void {
    const g = this.ctx, r = Math.min(this.w, this.h) / 2;
    this.disc = g.createRadialGradient(this.w / 2, this.h / 2, 0, this.w / 2, this.h / 2, r * 0.86);
    this.disc.addColorStop(0, 'rgba(11, 12, 15, .7)'); this.disc.addColorStop(1, 'rgba(11, 12, 15, .58)');
    this.draw();
  }

  private draw(): void {
    const g = this.ctx, w = this.w, hh = this.h;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); g.clearRect(0, 0, w, hh);
    if (w < 2 || this.step < 0) return;
    const cx = w / 2, cy = hh / 2, r = Math.min(w, hh) / 2, band = r * 0.05, at = r * 0.86;
    if (this.disc) { g.fillStyle = this.disc; g.beginPath(); g.arc(cx, cy, at, 0, Math.PI * 2); g.fill(); }
    g.lineCap = 'butt';
    g.strokeStyle = 'rgba(246, 242, 233, .24)'; g.lineWidth = band;
    g.beginPath(); g.arc(cx, cy, at, 0, Math.PI * 2); g.stroke();
    if (this.step === 0) return;
    const start = -Math.PI / 2, end = start + (this.step / RING_STEPS) * Math.PI * 2;
    g.strokeStyle = this.tone; g.lineWidth = band;
    g.beginPath(); g.arc(cx, cy, at, start, end); g.stroke();
    if (this.step === RING_STEPS) return;
    // A bright head where the ring is closing.
    g.fillStyle = TONE.white; g.save(); g.translate(cx, cy); g.rotate(end);
    g.fillRect(at - band * 0.9, -Math.max(1, band * 0.28), band * 1.8, Math.max(2, band * 0.56)); g.restore();
  }
}

export class StartSignal implements HudPart {
  readonly el: HTMLDivElement;
  private readonly ring = new Ring();
  private readonly word = h('span', 'rh-start__word');
  private readonly count: HTMLDivElement; private readonly gantry: HTMLDivElement;
  private readonly fCount: Flag; private readonly fGantry: Flag; private readonly fGo: Flag;
  private readonly cols: Flag[] = [];
  private time = 0; private goAt = -1; private shown = -2; private lit = -2;

  constructor(_env: HudEnv) {
    this.count = h('div', 'rh-start__count', this.ring.el, this.word);
    const row = h('div', 'rh-gp__row');
    for (let i = 0; i < LAMPS; i++) {
      const col = h('div', 'rh-gp__col', h('i', 'rh-gp__lamp'), h('i', 'rh-gp__lamp'));
      row.append(col); this.cols.push(new Flag(col, 'is-lit'));
    }
    this.gantry = h('div', 'rh-gp', h('div', 'rh-gp__beam'), row);
    this.el = h('div', { class: 'rh-start', 'aria-hidden': 'true' }, this.count, this.gantry);
    this.fCount = new Flag(this.count, 'is-on'); this.fGantry = new Flag(this.gantry, 'is-on'); this.fGo = new Flag(this.count, 'is-go');
  }

  configure(state: RaceState): void { this.el.hidden = state.config.mode === 'drag'; }

  reset(): void { this.time = 0; this.goAt = -1; this.shown = -2; this.lit = -2; this.fCount.set(false); this.fGantry.set(false); }

  handle(e: SimEvent): void { if (e.type === 'go') this.goAt = this.time; }

  update(state: RaceState, dt: number): void {
    if (this.el.hidden) return;
    this.time += dt;
    const gp = state.config.mode === 'grandprix', total = Math.max(0.5, state.config.countdown);
    let lit = -2, show = NONE, f = 0;
    if (state.phase === 'idle' || state.phase === 'countdown') {
      const left = state.phase === 'idle' ? total : Math.max(0, state.countdown);
      if (gp) lit = Math.min(LAMPS, Math.max(0, Math.floor(((total - left) / total) * (LAMPS + 1))));
      else if (left > 3) show = READY;
      else { const n = Math.max(1, Math.ceil(left)); show = n; f = n - left; }
    } else if (this.goAt >= 0 && this.time - this.goAt < GO_SECONDS) {
      if (gp) lit = -1; else { show = GO; f = 1; }
    }
    this.showCount(show);
    if (show > READY) this.ring.set(f, show === GO ? TONE.gain : TONE.white);
    this.fGantry.set(gp && lit !== -2);
    if (lit !== this.lit) { this.lit = lit; for (let i = 0; i < LAMPS; i++) this.cols[i]!.set(i < lit); }
  }

  dispose(): void { this.ring.dispose(); }

  /** A new number lands; through its second it thins out, so the next one reads as the next beat. */
  private showCount(show: number): void {
    if (show === this.shown) return;
    this.shown = show;
    this.fCount.set(show !== NONE); this.fGo.set(show === GO);
    this.count.dataset.kind = show === READY ? 'ready' : show === GO ? 'go' : 'num';
    if (show === NONE) return;
    this.word.textContent = WORDS[show]!;
    if (show === READY) this.ring.set(0, TONE.white);
    for (const a of this.word.getAnimations()) a.cancel();
    if (reducedMotion()) return;
    this.word.animate(show === GO || show === READY
      ? [{ opacity: 0, transform: 'scale(1.3)', easing: EASE }, { opacity: 1, transform: 'scale(1)', offset: 0.18 }, { opacity: 1, transform: 'scale(1)' }]
      : [
        { opacity: 0, transform: 'scale(1.32)', easing: EASE }, { opacity: 1, transform: 'scale(1)', offset: 0.18 },
        { opacity: 1, transform: 'scale(1)', offset: 0.5, easing: 'ease-in' }, { opacity: 0.32, transform: 'scale(.92)' },
      ], { duration: 1000, fill: 'forwards' });
  }
}
