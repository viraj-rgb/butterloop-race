import { TONE } from './hud-kit.ts';
import { BOOST_A, BOOST_B, blockRpm, blocks, type Face, type Geo, hazard, REV_A, REV_B, SIDE_EM, SLANT } from './hud-dial-faces.ts';

/**
 * Pieces of the dial drawn ahead of time, once per resize: the lit rings with their bloom, the glows,
 * and the quiet instruments at the side. The live layer only stamps and clips these.
 */

const TAU = Math.PI * 2;

/** A canvas for a square around the dial, in the live canvas's CSS pixels. */
function square(geo: Geo, dpr: number, k: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas'), size = geo.R * k * 2; c.width = c.height = Math.max(1, Math.ceil(size * dpr));
  const g = c.getContext('2d')!; g.setTransform(dpr, 0, 0, dpr, -(geo.cx - geo.R * k) * dpr, -(geo.cy - geo.R * k) * dpr); return [c, g];
}

/** A soft round glow, drawn with a gradient so no blur is ever needed. */
function dot(colour: string, px: number, dpr: number, core = 0.18): HTMLCanvasElement {
  const c = document.createElement('canvas'), n = Math.max(2, Math.ceil(px * 2 * dpr)); c.width = c.height = n;
  const g = c.getContext('2d')!, r = n / 2, l = g.createRadialGradient(r, r, 0, r, r, r);
  // White first, then tinted in place, so the edge fades in the colour itself and never through grey.
  l.addColorStop(0, 'rgba(255, 255, 255, 0.9)'); l.addColorStop(core, 'rgba(255, 255, 255, 0.75)'); l.addColorStop(0.5, 'rgba(255, 255, 255, 0.22)'); l.addColorStop(1, 'rgba(255, 255, 255, 0)');
  g.fillStyle = l; g.fillRect(0, 0, n, n); g.globalCompositeOperation = 'source-in'; g.fillStyle = colour; g.fillRect(0, 0, n, n); return c;
}

/** Bloom: the same blocks a few times, wider and fainter. */
function bloom(g: CanvasRenderingContext2D, geo: Geo, r0: number, r1: number, a: number, b: number, n: number, fill: (i: number) => string | null, k: number): void {
  if (k <= 0) return;
  for (const [e, al] of [[0.075, 0.05], [0.05, 0.07], [0.03, 0.1], [0.014, 0.14]] as const) {
    g.globalAlpha = al * k; blocks(g, geo, r0 - e * geo.R, r1 + e * geo.R, a, b, n, fill);
  }
  g.globalAlpha = 1;
}

/** Revs at which a block turns amber, then red. */
const litColour = (geo: Geo, face: Face, rpm: number): string => (rpm >= geo.red - 1 ? TONE.red : rpm >= geo.red * 0.9 ? TONE.amber : face.lit);

export class Sprites {
  /** Square sprites start at this corner and are this wide, CSS px. */
  ox = 0; oy = 0; size = 0;
  lit: HTMLCanvasElement | null = null; boost: HTMLCanvasElement | null = null; boostGlow: HTMLCanvasElement | null = null; rim: HTMLCanvasElement | null = null;
  edge: HTMLCanvasElement | null = null; hot: HTMLCanvasElement | null = null; lamps: HTMLCanvasElement[] = []; big: HTMLCanvasElement | null = null;
  /** Tyre colours from grip to sliding, and pedal geometry. */
  readonly tyre: string[] = [];

  constructor() {
    // Grip is dim white, sliding goes through amber to red.
    const stops = [[246, 242, 233], [255, 176, 46], [255, 70, 50]] as const;
    for (let i = 0; i <= 15; i++) {
      const f = (i / 15) * 2, k = Math.min(1, Math.floor(f)), t = f - k, a = stops[k]!, b = stops[Math.min(2, k + 1)]!;
      const c = (j: number): number => Math.round(a[j]! + (b[j]! - a[j]!) * t);
      this.tyre.push(`rgba(${c(0)}, ${c(1)}, ${c(2)}, ${(0.34 + 0.66 * Math.min(1, (i / 15) * 1.6)).toFixed(2)})`);
    }
  }

  build(geo: Geo, face: Face, dpr: number, lamp: Path2D | undefined): void {
    const k = 1.25, { cx, cy, R } = geo, mid = 0.86 * R, half = (face.band / 2) * R;
    this.ox = cx - R * k; this.oy = cy - R * k; this.size = R * k * 2;
    this.lit = null; this.big = null;
    if (face.per500) {
      const [c, g] = square(geo, dpr, k), fill = (i: number): string => litColour(geo, face, blockRpm(geo, i));
      bloom(g, geo, mid - half, mid + half, REV_A, REV_B, geo.blocks, fill, face.bloom);
      blocks(g, geo, mid - half, mid + half, REV_A, REV_B, geo.blocks, fill);
      if (face.zone === 'hazard') hazard(g, geo, mid - half, mid + half, 'rgba(10, 8, 8, 0.82)');
      this.lit = c;
    }
    const [b, bg] = square(geo, dpr, k), [bl, blg] = square(geo, dpr, k), cyan = (): string => face.boost;
    blocks(bg, geo, mid - half, mid + half, BOOST_A, BOOST_B, geo.boostBlocks, cyan);
    bloom(blg, geo, mid - half, mid + half, BOOST_A, BOOST_B, geo.boostBlocks, cyan, 1.4);
    this.boost = b; this.boostGlow = bl;
    const [r, rg] = square(geo, dpr, k);
    for (const [e, al] of [[0.05, 0.08], [0.03, 0.14], [0.012, 0.3], [0, 0.9]] as const) {
      rg.globalAlpha = al; rg.strokeStyle = TONE.boost; rg.lineWidth = Math.max(1, R * (e * 2 + 0.01)); rg.beginPath(); rg.arc(cx, cy, R, 0, TAU); rg.stroke();
    }
    this.rim = r;
    this.edge = dot(face.needle ?? '#ffffff', R * 0.11, dpr, 0.12); this.hot = dot('#ffffff', R * 0.12, dpr, 0.2);
    this.lamps = face.lamps.map((c) => dot(c, R * 0.085, dpr, 0.15));
    if (face.lamps.length === 1 && lamp) {
      // The single big lamp blooms along its own shape.
      const [l, lg] = square(geo, dpr, k); lg.strokeStyle = face.lamps[0]!; lg.lineJoin = 'round';
      for (const [wd, al] of [[0.12, 0.06], [0.08, 0.09], [0.045, 0.14], [0.02, 0.22]] as const) { lg.globalAlpha = al; lg.lineWidth = wd * R; lg.stroke(lamp); }
      this.big = l;
    }
  }
}

/** Where the pedals and tyres sit, left of the dial. */
export interface Side { x: number; top: number; bottom: number; bar: number; tyreX: number; tyreTop: number; tyreW: number; tyreH: number; track: number; base: number }
export function sideLayout(geo: Geo): Side {
  const e = geo.em, bottom = geo.cy + geo.R * 0.82, top = bottom - 4.2 * e;
  const tyreH = 0.9 * e, base = 2.1 * e;
  return { x: (SIDE_EM - 4.6) * e, top, bottom, bar: 0.4 * e, tyreX: 2.2 * e, tyreTop: top + (4.2 * e - base - tyreH) / 2, tyreW: 0.42 * e, tyreH, track: 1.25 * e, base };
}

/** A slanted box from y0 (bottom) up to y1, leaning like everything else about the pivot line. Path only. */
export function quad(g: CanvasRenderingContext2D, x: number, w: number, y0: number, y1: number, pivot: number): void {
  const l0 = (pivot - y0) * SLANT, l1 = (pivot - y1) * SLANT;
  g.beginPath(); g.moveTo(x + l0, y0); g.lineTo(x + w + l0, y0); g.lineTo(x + w + l1, y1); g.lineTo(x + l1, y1); g.closePath();
}

/** Tyre i (front left, front right, rear left, rear right) as a path. */
export function tyre(g: CanvasRenderingContext2D, s: Side, i: number): void {
  const x = s.x + s.tyreX + (i & 1 ? s.track : 0), y1 = s.tyreTop + (i > 1 ? s.base : 0);
  quad(g, x, s.tyreW, y1 + s.tyreH, y1, s.bottom);
}

/** Tracks of the pedals, and the tyres on a faint chassis, for the still layer. */
export function drawSideStill(g: CanvasRenderingContext2D, geo: Geo): void {
  const s = sideLayout(geo), b = s.bottom, x2 = s.x + s.bar * 1.9;
  g.fillStyle = 'rgba(8, 9, 12, 0.5)';
  quad(g, s.x - 1, s.bar + 2, b + 1, s.top - 1, b); g.fill(); quad(g, x2 - 1, s.bar + 2, b + 1, s.top - 1, b); g.fill();
  g.fillStyle = 'rgba(246, 242, 233, 0.13)';
  quad(g, s.x, s.bar, b, s.top, b); g.fill(); quad(g, x2, s.bar, b, s.top, b); g.fill();
  const lx = s.x + s.tyreX + s.tyreW, rx = s.x + s.tyreX + s.track, yf = s.tyreTop + s.tyreH / 2, yr = yf + s.base, m = (lx + rx) / 2;
  const at = (x: number, y: number): [number, number] => [x + (b - y) * SLANT, y];
  g.strokeStyle = 'rgba(8, 9, 12, 0.5)'; g.lineWidth = 3;
  for (let pass = 0; pass < 2; pass++) {
    g.beginPath();
    for (const [x0, y0, x1, y1] of [[lx, yf, rx, yf], [lx, yr, rx, yr], [m, yf, m, yr]] as const) { g.moveTo(...at(x0, y0)); g.lineTo(...at(x1, y1)); }
    g.stroke(); g.strokeStyle = 'rgba(246, 242, 233, 0.22)'; g.lineWidth = 1;
  }
  g.fillStyle = 'rgba(8, 9, 12, 0.6)';
  for (let i = 0; i < 4; i++) { tyre(g, s, i); g.fill(); }
}
