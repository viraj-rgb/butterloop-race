import { CARS, type CarDef } from '../core/cars.ts';
import { tachoTicks } from './format.ts';
import { HiDpiCanvas } from './gauges.ts';
import { FACE, fillDigits, TONE } from './hud-kit.ts';

/** Same slant as the rest of the display: 12 degrees, leaning right. */
const LEAN = Math.tan((12 * Math.PI) / 180);
const CELLS = 72, LAMPS = 15;
const GREEN = '#2fdc8b';

/** What the band shows: the window to leave in while staged, the window to shift in afterwards. rpm. */
export interface RevZones { lo: number; bestLo: number; bestHi: number; hi: number }

/**
 * The big rev band of the drag strip: a row of lamps over slanted blocks, with the window to hit painted on the blocks.
 * Two still pictures of it, unlit and lit, are drawn once; a frame shows the lit one up to the needle.
 */
export class RevBand extends HiDpiCanvas {
  private car: CarDef = CARS.sports; private top = 8000;
  private dark: HTMLCanvasElement | null = null; private lit: HTMLCanvasElement | null = null;
  private readonly zones: RevZones = { lo: 0, bestLo: 0, bestHi: 0, hi: 0 };
  private lastX = -1; private lastLamps = -1; private lastBlink = false;

  constructor() { super('rh-drev__band'); document.fonts?.ready.then(() => this.onResize(), () => undefined); }

  setCar(car: CarDef): void { this.car = car; this.top = Math.max(1, Math.ceil(car.redlineRpm / 1000)) * 1000; this.zones.hi = -1; this.onResize(); }

  /** Moves the painted window. Cheap when nothing changed. */
  setZones(lo: number, bestLo: number, bestHi: number, hi: number): void {
    const z = this.zones;
    if (Math.abs(z.lo - lo) < 20 && Math.abs(z.bestLo - bestLo) < 20 && Math.abs(z.bestHi - bestHi) < 20 && Math.abs(z.hi - hi) < 20) return;
    z.lo = lo; z.bestLo = bestLo; z.bestHi = bestHi; z.hi = hi; this.onResize();
  }

  protected onResize(): void {
    this.lastX = -1;
    if (this.w < 40 || this.h < 24) { this.dark = null; this.lit = null; return; }
    this.dark = this.picture(this.dark, false); this.lit = this.picture(this.lit, true);
  }

  /** @param now is seconds, for the flash at the limiter */
  draw(rpm: number, now: number, lampsOn: boolean): void {
    if (!this.dark || !this.lit) return;
    const { ctx, dpr, h } = this, z = this.zones, red = this.car.redlineRpm, from = z.bestLo - red * 0.3;
    const x = Math.round(this.x(Math.min(this.top, Math.max(0, rpm))) * dpr) / dpr;
    const lamps = !lampsOn ? 0 : rpm >= z.bestLo ? LAMPS + 1 : Math.max(0, Math.ceil(((rpm - from) / (z.bestLo - from)) * LAMPS)), blink = lamps > LAMPS && rpm > red * 0.985 && (now * 10) % 1 < 0.5;
    if (x === this.lastX && lamps === this.lastLamps && blink === this.lastBlink) return;
    this.lastX = x; this.lastLamps = lamps; this.lastBlink = blink;
    const { y0, y1 } = this.band, tilt = (y1 - y0) * LEAN;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, this.el.width, this.el.height); ctx.drawImage(this.dark, 0, 0);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.save(); ctx.beginPath(); ctx.moveTo(-2, y0 - 6); ctx.lineTo(x + tilt, y0 - 6); ctx.lineTo(x, y1 + 1); ctx.lineTo(-2, y1 + 1); ctx.closePath(); ctx.clip();
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(this.lit, 0, 0); ctx.restore();
    ctx.fillStyle = rpm >= red ? TONE.red : TONE.white; this.slant(ctx, x - 1.5, 3.5, y0 - 4, y1 + 4);
    const lh = h * 0.12, gap = (this.w - lh * LEAN) / LAMPS;
    for (let i = 0; i < lamps && i < LAMPS; i++) {
      ctx.fillStyle = lamps > LAMPS ? (blink ? TONE.red : GREEN) : i < LAMPS * 0.6 ? TONE.white : TONE.amber;
      this.slant(ctx, i * gap + 1.5, gap - 3, 0, lh);
    }
  }

  // Still pictures -------------------------------------------------------------

  private get band(): { y0: number; y1: number } { return { y0: Math.round(this.h * 0.24), y1: Math.round(this.h * 0.66) }; }
  /** Left edge, at the foot of the band, of an engine speed. */
  private x(rpm: number): number { const { y0, y1 } = this.band; return (rpm / this.top) * (this.w - (y1 - y0) * LEAN - 1); }

  /** A bar with slanted sides. `x` is its lower left corner. */
  private slant(g: CanvasRenderingContext2D, x: number, width: number, top: number, foot: number): void {
    const t = (foot - top) * LEAN; g.beginPath(); g.moveTo(x + t, top); g.lineTo(x + t + width, top); g.lineTo(x + width, foot); g.lineTo(x, foot); g.closePath(); g.fill();
  }

  private picture(old: HTMLCanvasElement | null, lit: boolean): HTMLCanvasElement {
    const { w, h, dpr } = this, c = old ?? document.createElement('canvas'), g = c.getContext('2d')!; c.width = this.el.width; c.height = this.el.height;
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
    const { y0, y1 } = this.band, z = this.zones, red = this.car.redlineRpm, cell = this.x(this.top) / CELLS;
    for (let i = 0; i < CELLS; i++) {
      const rpm = ((i + 0.5) / CELLS) * this.top, best = z.hi > z.lo && rpm >= z.bestLo && rpm <= z.bestHi, near = z.hi > z.lo && rpm >= z.lo && rpm <= z.hi;
      g.globalAlpha = lit ? 1 : best ? 0.62 : near ? 0.4 : rpm >= red ? 0.42 : 0.15;
      g.fillStyle = best ? GREEN : rpm >= red ? TONE.red : near ? TONE.amber : TONE.white;
      this.slant(g, i * cell + 0.75, cell - 1.75, best ? y0 - 3 : y0, y1);
    }
    g.globalAlpha = 1; if (lit) return c;
    const lh = h * 0.12, gap = (w - lh * LEAN) / LAMPS; g.fillStyle = TONE.faint;
    for (let i = 0; i < LAMPS; i++) this.slant(g, i * gap + 1.5, gap - 3, 0, lh);
    const size = Math.max(11, h * 0.2), ticks = tachoTicks(red); g.font = `800 ${size}px ${FACE}`; g.textBaseline = 'alphabetic';
    for (let r = 0; r <= this.top; r += 500) {
      const major = r % 1000 === 0, x = this.x(r); g.fillStyle = r >= red ? TONE.red : major ? TONE.white : TONE.dim; g.fillRect(Math.round(x), y1 + 3, major ? 2 : 1, h * (major ? 0.07 : 0.04));
      if (!major || !ticks.includes(r / 1000)) continue;
      g.fillStyle = r >= red ? TONE.red : TONE.white; fillDigits(g, String(r / 1000), r === 0 ? x : r === this.top ? x + 2 : x + 1, h - 1, size * 0.5, r === 0 ? 'left' : r === this.top ? 'right' : 'center');
    }
    return c;
  }
}
