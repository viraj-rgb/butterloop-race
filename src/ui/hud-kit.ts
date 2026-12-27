import type { Best, RaceState, Settings, SimEvent } from '../core/types.ts';
import type { GhostInfo } from '../game/ghost-run.ts';
import type { HintDevice } from './copy.ts';
import { h } from './dom.ts';
import type { MapTrack } from './gauges.ts';
import type { PaceBook } from './race-pace.ts';

/** What every part of the race display shares: colours, faces, even-width digits and the contract with src/ui/hud.ts. */

/** The same values as the custom properties in hud.css, for the parts drawn on canvas. */
export const TONE = {
  ink: '#0b0c0f', white: '#f6f2e9', dim: 'rgba(246, 242, 233, 0.62)', faint: 'rgba(246, 242, 233, 0.16)',
  red: '#ff4632', amber: '#ffb02e', boost: '#3ddcff', best: '#b872ff', own: '#2fdc8b', slow: '#ffcb3d', gain: '#2fdc8b', loss: '#ff5a47',
} as const;
export const FACE = "'Big Shoulders', 'Arial Narrow', sans-serif", TEXT = "Geist, 'Segoe UI', sans-serif";

export interface HudExtra { fps: number; best: Best | null; ghost?: GhostInfo | null }
export interface HudEnv { settings: Settings; device: HintDevice; readonly pace: PaceBook }

/** One block of the display. `update` runs every frame: write only what changed, never read layout, allocate nothing. */
export interface HudPart {
  readonly el: HTMLElement;
  /** Once per race, before the first update. */
  configure(state: RaceState): void;
  update(state: RaceState, dt: number, extra: HudExtra): void;
  handle?(e: SimEvent, state: RaceState): void;
  setTrack?(t: MapTrack | null): void;
  /** Units or the input device changed; both are in HudEnv. */
  refresh?(): void;
  /** A new race or a restart. */
  reset(): void;
  dispose(): void;
}

/** Moves a value towards a target at a rate per second, the same at any frame rate. */
export const approach = (value: number, target: number, rate: number, dt: number): number => target + (value - target) * Math.exp(-rate * dt);

/**
 * Text in cells of even width, because the digits of Big Shoulders are not (a 1 is half a 0).
 * Right-aligned: cells are counted from the end and only the ones that changed are written.
 */
export class Digits {
  readonly el: HTMLSpanElement;
  private last = '\u0000'; private readonly cells: HTMLSpanElement[] = [];
  constructor(cls = '') { this.el = h('span', `rh-num ${cls}`.trim()); }
  set(text: string): void {
    if (text === this.last) return;
    this.last = text;
    while (this.cells.length < text.length) { const c = h('span', 'rh-num__c'); this.cells.push(c); this.el.prepend(c); }
    for (let i = 0; i < this.cells.length; i++) {
      const cell = this.cells[i]!, ch = i < text.length ? text[text.length - 1 - i]! : '';
      if (cell.textContent === ch) continue;
      cell.textContent = ch; cell.className = ch === '' ? 'rh-num__c is-none' : ch === ':' || ch === '.' ? 'rh-num__c is-mark' : 'rh-num__c';
    }
  }
}

/** Even-width digits on canvas. `x` is the left, middle or right of the whole text. Set font, fill and baseline first. */
export function fillDigits(g: CanvasRenderingContext2D, text: string, x: number, y: number, advance: number, align: 'left' | 'center' | 'right' = 'center'): void {
  const w = text.length * advance; let at = align === 'left' ? x : align === 'right' ? x - w : x - w / 2;
  g.textAlign = 'center';
  for (let i = 0; i < text.length; i++, at += advance) g.fillText(text[i]!, at + advance / 2, y);
}
