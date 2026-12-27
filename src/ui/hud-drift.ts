import './hud-drift.css';
import { MODES } from '../core/modes.ts';
import type { RaceState } from '../core/types.ts';
import { Bar, Flag, h } from './dom.ts';
import { formatMultiplier, formatPoints, GROUP } from './format.ts';
import { HiDpiCanvas } from './gauges.ts';
import { Digits, FACE, fillDigits, TONE, type HudEnv, type HudPart } from './hud-kit.ts';

/** Top middle in the modes ranked by points: the chain in progress, its multiplier, a bar that drains before it banks and the angle of the slide. */

const MAX_DEG = 60, HOT = 0.35;
const DEGS = Array.from({ length: MAX_DEG + 1 }, (_, i) => String(i));

/** Digits shows every cell at full width; a thousands gap should be as narrow as a point. */
function narrowGroups(d: Digits): void {
  const kids = d.el.children;
  for (let i = 0; i < kids.length; i++) if (kids[i]!.textContent === GROUP) kids[i]!.classList.add('is-mark');
}

/** A half-dial from 0 to 60 degrees. The scale is drawn once per size; a frame only draws when the whole degree changes. */
class AngleDial extends HiDpiCanvas {
  private base: HTMLCanvasElement | null = null;
  private deg = -1; private cx = 0; private cy = 0; private r = 0; private font = ''; private small = '';

  constructor() { super('rh-drift__dial'); }

  set(deg: number): void {
    const d = Math.round(Math.min(MAX_DEG, Math.max(0, deg)));
    if (d === this.deg) return;
    this.deg = d; this.draw();
  }

  protected onResize(): void {
    if (this.w < 2) return;
    const cx = (this.cx = this.w / 2), cy = (this.cy = this.h * 0.94), r = (this.r = Math.min(this.w / 2, this.h * 0.94) * 0.94);
    this.font = `800 ${Math.round(r * 0.5)}px ${FACE}`; this.small = `800 ${Math.round(r * 0.3)}px ${FACE}`;
    const c = this.base ?? document.createElement('canvas'), g = c.getContext('2d')!;
    c.width = this.el.width; c.height = this.el.height; this.base = c;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.lineCap = 'butt'; g.strokeStyle = TONE.faint; g.lineWidth = r * 0.11;
    g.beginPath(); g.arc(cx, cy, r * 0.9, Math.PI, Math.PI * 2); g.stroke();
    for (let d = 5; d < MAX_DEG; d += 5) {
      const a = Math.PI + (d / MAX_DEG) * Math.PI, major = d % 30 === 0, ten = d % 10 === 0;
      g.strokeStyle = major ? TONE.white : ten ? 'rgba(246, 242, 233, .55)' : 'rgba(246, 242, 233, .28)'; g.lineWidth = Math.max(1, r * (major ? 0.035 : 0.022));
      const r0 = r * (major ? 0.64 : ten ? 0.7 : 0.74), r1 = r * 0.79;
      g.beginPath(); g.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); g.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); g.stroke();
    }
    this.draw();
  }

  private draw(): void {
    const g = this.ctx;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, this.el.width, this.el.height);
    if (!this.base || this.deg < 0) return;
    g.drawImage(this.base, 0, 0);
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const cx = this.cx, cy = this.cy, r = this.r, a = Math.PI + (this.deg / MAX_DEG) * Math.PI;
    g.lineCap = 'butt'; g.strokeStyle = TONE.white; g.lineWidth = r * 0.11;
    g.beginPath(); g.arc(cx, cy, r * 0.9, Math.PI, a); g.stroke();
    // A floating needle from the scale outwards, so it never crosses the number.
    g.strokeStyle = TONE.white; g.lineWidth = Math.max(1.5, r * 0.045);
    g.beginPath(); g.moveTo(cx + Math.cos(a) * r * 0.5, cy + Math.sin(a) * r * 0.5); g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); g.stroke();
    // The number centred on the hub, the degree sign hung small after it.
    const text = DEGS[this.deg]!, adv = r * 0.25, right = cx + (text.length * adv) / 2, base = cy - r * 0.04;
    g.fillStyle = TONE.white; g.font = this.font; g.textBaseline = 'alphabetic';
    fillDigits(g, text, cx, base, adv, 'center');
    g.font = this.small; g.fillStyle = TONE.dim; g.textAlign = 'left'; g.fillText('\u00b0', right + r * 0.02, base - r * 0.16);
  }
}

export class DriftPanel implements HudPart {
  readonly el: HTMLDivElement;
  private readonly dial = new AngleDial();
  private readonly pts = new Digits('rh-drift__pts');
  private readonly mult = new Digits('rh-drift__mult');
  private readonly hold: Bar;
  private readonly fOn: Flag; private readonly fHot: Flag;
  private lastPts = -1; private lastMult = -1;

  constructor(_env: HudEnv) {
    const fill = h('span', 'rh-drift__fill');
    this.el = h('div', { class: 'rh-drift', 'aria-hidden': 'true' },
      h('div', 'rh-drift__row',
        h('div', 'rh-drift__side rh-drift__side--l', h('span', 'rh-cap rh-drift__cap', 'Chain'), this.pts.el),
        this.dial.el,
        h('div', 'rh-drift__side rh-drift__side--r', h('span', 'rh-drift__plate', this.mult.el))),
      h('div', 'rh-drift__hold', fill));
    this.hold = new Bar(fill, 120); this.fOn = new Flag(this.el, 'is-on'); this.fHot = new Flag(this.el, 'is-hot');
  }

  configure(state: RaceState): void { this.el.hidden = MODES[state.config.mode].rank !== 'score'; this.reset(); }

  reset(): void { this.lastPts = -1; this.lastMult = -1; this.fOn.set(false); }

  update(state: RaceState): void {
    if (this.el.hidden) return;
    const c = state.player.chain, live = c.points > 0;
    this.fOn.set(live);
    if (!live) return;
    const p = Math.round(c.points), m = Math.round(c.multiplier * 10);
    if (p !== this.lastPts) { this.lastPts = p; this.pts.set(formatPoints(p)); narrowGroups(this.pts); }
    if (m !== this.lastMult) { this.lastMult = m; this.mult.set(formatMultiplier(m / 10)); }
    this.hold.set(c.hold); this.fHot.set(c.hold < HOT);
    this.dial.set(Math.abs(c.angle));
  }

  dispose(): void { this.dial.dispose(); }
}
