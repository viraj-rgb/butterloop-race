import type { CarDef, CarId } from '../core/cars.ts';
import { tachoTicks } from './format.ts';
import { FACE, TEXT, TONE } from './hud-kit.ts';

/**
 * The dial's faces: one family of instruments, one look per car. The data comes first,
 * then the geometry they share and the still layer, which is drawn only on resize, a new car or new units.
 */

export interface Face {
  /** Disc colour at the middle and at the edge. */
  readonly disc: readonly [string, string];
  readonly rim: 'machined' | 'chrome' | 'heavy' | 'carbon';
  /** Numerals, ticks, and numerals from the red line up. */
  readonly ink: string; readonly tick: string; readonly hot: string;
  /** Rev blocks per 500 rpm (0: a needle only), their thickness in R, unlit and lit colour. */
  readonly per500: number; readonly band: number; readonly unlit: string; readonly lit: string;
  readonly zone: 'solid' | 'hazard';
  /** How strongly lit blocks bloom, 0 to 1. */
  readonly bloom: number;
  readonly needle: string | null;
  /** A marker that holds the highest revs for a moment, as tuner gauges do. */
  readonly peak: boolean;
  /** Shift lamps from the first to the last; empty for none. One entry is the single big lamp. */
  readonly lamps: readonly string[];
  /** Numeral cap height in R, 0 for none; tick weight. */
  readonly numerals: number; readonly weight: number;
  readonly speed: string; readonly unit: string;
  /** Gear plate fill and the gear on it; an empty plate means the gear stands free. */
  readonly plate: string; readonly plateInk: string;
  /** Formula: the gear is the largest thing, the speed above it. */
  readonly gearFirst: boolean;
  /** Revs at the start of the arc. */
  readonly floor: number;
  readonly boost: string; readonly boostTrack: string;
}

const W = TONE.white, A = TONE.amber, RD = TONE.red;
const LED_G = '#3be070', LED_R = '#ff3b30', LED_V = '#7b68ff';
const rep = (c: string, n: number): string[] => Array.from({ length: n }, () => c);

export const FACES: Readonly<Record<CarId, Face>> = {
  sports: {
    disc: ['#17191e', '#08090b'], rim: 'machined', ink: W, tick: 'rgba(246, 242, 233, 0.86)', hot: RD,
    per500: 3, band: 0.085, unlit: 'rgba(246, 242, 233, 0.12)', lit: W, zone: 'solid', bloom: 0.5, needle: null, peak: false,
    lamps: [...rep(W, 4), ...rep(A, 4), ...rep(RD, 4)], numerals: 0.15, weight: 1, speed: W, unit: TONE.dim,
    plate: W, plateInk: TONE.ink, gearFirst: false, floor: 0, boost: TONE.boost, boostTrack: 'rgba(61, 220, 255, 0.16)',
  },
  drift: {
    disc: ['#1d150d', '#090705'], rim: 'machined', ink: '#ffb24a', tick: 'rgba(255, 178, 74, 0.85)', hot: '#ff5a2a',
    per500: 3, band: 0.05, unlit: 'rgba(255, 170, 70, 0.14)', lit: '#ffd59a', zone: 'solid', bloom: 0.9, needle: '#ff6418', peak: true,
    lamps: [...rep(A, 8), ...rep(RD, 4)], numerals: 0.14, weight: 0.9, speed: '#ffe6c4', unit: 'rgba(255, 190, 110, 0.7)',
    plate: '#ffb24a', plateInk: '#160f08', gearFirst: false, floor: 0, boost: TONE.boost, boostTrack: 'rgba(61, 220, 255, 0.16)',
  },
  vintage: {
    disc: ['#f1e9d4', '#d8cba8'], rim: 'chrome', ink: '#1f1b16', tick: '#1f1b16', hot: '#b8281c',
    per500: 0, band: 0.05, unlit: 'rgba(31, 27, 22, 0.1)', lit: '#1f1b16', zone: 'solid', bloom: 0, needle: '#c8261a', peak: false,
    lamps: [], numerals: 0.16, weight: 1, speed: '#1f1b16', unit: 'rgba(31, 27, 22, 0.62)',
    plate: '#1f1b16', plateInk: '#f1e9d4', gearFirst: false, floor: 0, boost: '#0a9fcf', boostTrack: 'rgba(10, 120, 160, 0.16)',
  },
  rally: {
    disc: ['#1c1d1f', '#09090a'], rim: 'machined', ink: '#ffd21a', tick: 'rgba(246, 242, 233, 0.8)', hot: RD,
    per500: 3, band: 0.085, unlit: 'rgba(246, 242, 233, 0.12)', lit: W, zone: 'solid', bloom: 0.5, needle: null, peak: false,
    lamps: [RD], numerals: 0.19, weight: 1.3, speed: W, unit: TONE.dim,
    plate: '#ffd21a', plateInk: '#121212', gearFirst: false, floor: 0, boost: TONE.boost, boostTrack: 'rgba(61, 220, 255, 0.16)',
  },
  monster: {
    disc: ['#25282d', '#0c0d0f'], rim: 'heavy', ink: W, tick: W, hot: RD,
    per500: 2, band: 0.11, unlit: 'rgba(246, 242, 233, 0.13)', lit: W, zone: 'hazard', bloom: 0.4, needle: null, peak: false,
    lamps: [], numerals: 0.18, weight: 2.1, speed: W, unit: TONE.dim,
    plate: W, plateInk: TONE.ink, gearFirst: false, floor: 0, boost: TONE.boost, boostTrack: 'rgba(61, 220, 255, 0.16)',
  },
  formula: {
    disc: ['#141518', '#060607'], rim: 'carbon', ink: W, tick: 'rgba(246, 242, 233, 0.7)', hot: RD,
    per500: 3, band: 0.07, unlit: 'rgba(246, 242, 233, 0.11)', lit: W, zone: 'solid', bloom: 0.45, needle: null, peak: false,
    lamps: [...rep(LED_G, 5), ...rep(LED_R, 5), ...rep(LED_V, 5)], numerals: 0, weight: 0.8, speed: W, unit: TONE.dim,
    plate: '', plateInk: W, gearFirst: true, floor: 4000, boost: TONE.boost, boostTrack: 'rgba(61, 220, 255, 0.16)',
  },
  gt3: {
    disc: ['#101a17', '#050807'], rim: 'carbon', ink: W, tick: 'rgba(246, 242, 233, 0.8)', hot: RD,
    per500: 3, band: 0.1, unlit: 'rgba(120, 255, 190, 0.1)', lit: '#8dffc4', zone: 'solid', bloom: 0.55, needle: null, peak: false,
    lamps: [...rep(LED_G, 4), ...rep(A, 4), ...rep(RD, 4)], numerals: 0.13, weight: 0.9, speed: W, unit: TONE.dim,
    plate: '#8dffc4', plateInk: '#06120c', gearFirst: false, floor: 0, boost: TONE.boost, boostTrack: 'rgba(61, 220, 255, 0.16)',
  },
  coupe: {
    disc: ['#1b1c1a', '#0b0b0a'], rim: 'chrome', ink: '#f3e6c6', tick: '#f3e6c6', hot: '#ff6a3a',
    per500: 0, band: 0.05, unlit: 'rgba(243, 230, 198, 0.12)', lit: '#f3e6c6', zone: 'solid', bloom: 0, needle: '#ff7a2a', peak: false,
    lamps: [], numerals: 0.17, weight: 1, speed: '#f3e6c6', unit: 'rgba(243, 230, 198, 0.62)',
    plate: '#f3e6c6', plateInk: '#1b1c1a', gearFirst: false, floor: 0, boost: TONE.boost, boostTrack: 'rgba(61, 220, 255, 0.16)',
  },
  hatch: {
    disc: ['#15171b', '#08090b'], rim: 'machined', ink: '#ff6a55', tick: 'rgba(255, 120, 100, 0.85)', hot: W,
    per500: 2, band: 0.06, unlit: 'rgba(255, 110, 90, 0.14)', lit: '#ff8a74', zone: 'solid', bloom: 0.7, needle: W, peak: false,
    lamps: [A], numerals: 0.15, weight: 1.1, speed: '#ffd9d1', unit: 'rgba(255, 150, 130, 0.72)',
    plate: '#ff6a55', plateInk: '#160806', gearFirst: false, floor: 0, boost: TONE.boost, boostTrack: 'rgba(61, 220, 255, 0.16)',
  },
  buggy: {
    disc: ['#d9c39a', '#b89c6c'], rim: 'heavy', ink: '#20180e', tick: '#20180e', hot: '#b3261a',
    per500: 0, band: 0.05, unlit: 'rgba(32, 24, 14, 0.12)', lit: '#20180e', zone: 'hazard', bloom: 0, needle: '#20180e', peak: false,
    lamps: [], numerals: 0.19, weight: 1.5, speed: '#20180e', unit: 'rgba(32, 24, 14, 0.68)',
    plate: '#20180e', plateInk: '#e8d6b0', gearFirst: false, floor: 0, boost: '#0a7ea6', boostTrack: 'rgba(10, 90, 120, 0.2)',
  },
  van: {
    disc: ['#4a0c10', '#1e0406'], rim: 'heavy', ink: '#f6dfa8', tick: '#f6dfa8', hot: W,
    per500: 2, band: 0.1, unlit: 'rgba(246, 223, 168, 0.15)', lit: '#f6dfa8', zone: 'hazard', bloom: 0.3, needle: null, peak: false,
    lamps: [], numerals: 0.19, weight: 1.9, speed: '#fff3d6', unit: 'rgba(246, 223, 168, 0.75)',
    plate: '#f6dfa8', plateInk: '#3a080b', gearFirst: false, floor: 0, boost: TONE.boost, boostTrack: 'rgba(61, 220, 255, 0.18)',
  },
  fv10: {
    disc: ['#10131c', '#05060a'], rim: 'carbon', ink: '#ffe14a', tick: 'rgba(255, 225, 74, 0.7)', hot: RD,
    per500: 2, band: 0.08, unlit: 'rgba(255, 225, 74, 0.12)', lit: '#ffe14a', zone: 'solid', bloom: 0.6, needle: null, peak: false,
    lamps: [...rep(LED_G, 3), ...rep(A, 3), ...rep(LED_R, 3)], numerals: 0, weight: 0.9, speed: '#ffe14a', unit: 'rgba(255, 225, 74, 0.7)',
    plate: '', plateInk: '#ffe14a', gearFirst: true, floor: 4000, boost: TONE.boost, boostTrack: 'rgba(61, 220, 255, 0.16)',
  },
  fv8: {
    disc: ['#0d1a22', '#04090c'], rim: 'carbon', ink: '#9fe6ff', tick: 'rgba(159, 230, 255, 0.7)', hot: RD,
    per500: 2, band: 0.07, unlit: 'rgba(159, 230, 255, 0.12)', lit: '#d6f4ff', zone: 'solid', bloom: 0.5, needle: null, peak: false,
    lamps: [...rep(LED_G, 5), ...rep(LED_R, 5), ...rep('#3a9bff', 3)], numerals: 0, weight: 0.8, speed: W, unit: 'rgba(159, 230, 255, 0.7)',
    plate: '', plateInk: '#d6f4ff', gearFirst: true, floor: 4000, boost: '#ffb52a', boostTrack: 'rgba(255, 181, 42, 0.18)',
  },
  fground: {
    disc: ['#1a1016', '#080506'], rim: 'carbon', ink: W, tick: 'rgba(246, 242, 233, 0.7)', hot: '#ff4fa0',
    per500: 3, band: 0.09, unlit: 'rgba(246, 242, 233, 0.1)', lit: W, zone: 'solid', bloom: 0.55, needle: null, peak: false,
    lamps: [...rep('#37d0f0', 5), ...rep(LED_V, 5), ...rep('#ff4fa0', 5)], numerals: 0, weight: 0.8, speed: W, unit: TONE.dim,
    plate: '', plateInk: W, gearFirst: true, floor: 3000, boost: TONE.boost, boostTrack: 'rgba(61, 220, 255, 0.16)',
  },
  f67: {
    disc: ['#0f1011', '#060606'], rim: 'chrome', ink: W, tick: W, hot: RD,
    per500: 0, band: 0.05, unlit: 'rgba(246, 242, 233, 0.12)', lit: W, zone: 'solid', bloom: 0, needle: W, peak: true,
    lamps: [], numerals: 0.14, weight: 0.9, speed: W, unit: TONE.dim,
    plate: W, plateInk: TONE.ink, gearFirst: false, floor: 0, boost: TONE.boost, boostTrack: 'rgba(61, 220, 255, 0.16)',
  },
  hyper: {
    disc: ['#121a2b', '#05070d'], rim: 'machined', ink: '#e8d3a4', tick: 'rgba(232, 211, 164, 0.8)', hot: '#ff5b36',
    per500: 3, band: 0.1, unlit: 'rgba(232, 211, 164, 0.12)', lit: '#ffdf9c', zone: 'solid', bloom: 0.75, needle: null, peak: true,
    lamps: [...rep('#e8d3a4', 5), ...rep(RD, 5)], numerals: 0.13, weight: 0.8, speed: '#fff4da', unit: 'rgba(232, 211, 164, 0.7)',
    plate: '#e8c57a', plateInk: '#10131c', gearFirst: false, floor: 0, boost: TONE.boost, boostTrack: 'rgba(61, 220, 255, 0.16)',
  },
  trackcar: {
    disc: ['#11160c', '#050703'], rim: 'carbon', ink: '#c8f04a', tick: 'rgba(200, 240, 74, 0.75)', hot: RD,
    per500: 2, band: 0.09, unlit: 'rgba(200, 240, 74, 0.11)', lit: '#d6ff52', zone: 'solid', bloom: 0.65, needle: null, peak: false,
    lamps: [...rep('#c8f04a', 6), ...rep(A, 3), ...rep(LED_R, 3)], numerals: 0, weight: 0.9, speed: W, unit: 'rgba(200, 240, 74, 0.7)',
    plate: '', plateInk: '#d6ff52', gearFirst: true, floor: 3000, boost: TONE.boost, boostTrack: 'rgba(61, 220, 255, 0.16)',
  },
  proto: {
    disc: ['#1a0f0e', '#080404'], rim: 'carbon', ink: '#ff8b5e', tick: 'rgba(255, 139, 94, 0.72)', hot: W,
    per500: 3, band: 0.075, unlit: 'rgba(255, 139, 94, 0.13)', lit: '#ff9f70', zone: 'solid', bloom: 0.6, needle: null, peak: false,
    lamps: [...rep(LED_G, 4), ...rep(LED_R, 4), ...rep('#3a9bff', 4)], numerals: 0, weight: 0.8, speed: '#ffe3d4', unit: 'rgba(255, 159, 112, 0.72)',
    plate: '', plateInk: '#ffe3d4', gearFirst: true, floor: 2000, boost: TONE.boost, boostTrack: 'rgba(61, 220, 255, 0.16)',
  },
  electric: {
    disc: ['#0b1b1e', '#03090b'], rim: 'machined', ink: '#8ff5e2', tick: 'rgba(143, 245, 226, 0.55)', hot: '#ff6a4a',
    per500: 1, band: 0.13, unlit: 'rgba(143, 245, 226, 0.09)', lit: '#7ff7df', zone: 'solid', bloom: 0.95, needle: null, peak: false,
    lamps: [], numerals: 0, weight: 0.7, speed: '#e9fffa', unit: 'rgba(143, 245, 226, 0.7)',
    plate: '#7ff7df', plateInk: '#06201c', gearFirst: false, floor: 0, boost: '#ffc44a', boostTrack: 'rgba(255, 196, 74, 0.17)',
  },
  wedge: {
    disc: ['#0e0d0c', '#050504'], rim: 'heavy', ink: '#ff9a2e', tick: 'rgba(255, 154, 46, 0.85)', hot: '#ff3a24',
    per500: 2, band: 0.12, unlit: 'rgba(255, 154, 46, 0.13)', lit: '#ffab42', zone: 'solid', bloom: 0.85, needle: null, peak: false,
    lamps: [RD], numerals: 0.15, weight: 1.2, speed: '#ffb95e', unit: 'rgba(255, 154, 46, 0.75)',
    plate: '#ff9a2e', plateInk: '#140b02', gearFirst: false, floor: 0, boost: '#4be07a', boostTrack: 'rgba(75, 224, 122, 0.16)',
  },
  longtail: {
    disc: ['#101510', '#060806'], rim: 'chrome', ink: '#d9f0c0', tick: '#d9f0c0', hot: '#ff5038',
    per500: 0, band: 0.045, unlit: 'rgba(217, 240, 192, 0.12)', lit: '#d9f0c0', zone: 'solid', bloom: 0, needle: '#ffd23a', peak: true,
    lamps: [], numerals: 0.15, weight: 1.2, speed: '#eaf8da', unit: 'rgba(217, 240, 192, 0.65)',
    plate: '#ffd23a', plateInk: '#12140c', gearFirst: false, floor: 0, boost: TONE.boost, boostTrack: 'rgba(61, 220, 255, 0.16)',
  },
  tuner: {
    disc: ['#e9ecee', '#c3c9ce'], rim: 'machined', ink: '#15181c', tick: '#15181c', hot: '#d21f1a',
    per500: 0, band: 0.06, unlit: 'rgba(21, 24, 28, 0.1)', lit: '#15181c', zone: 'solid', bloom: 0, needle: '#e2261c', peak: true,
    lamps: [A, RD], numerals: 0.17, weight: 1.1, speed: '#15181c', unit: 'rgba(21, 24, 28, 0.64)',
    plate: '#d21f1a', plateInk: '#ffffff', gearFirst: false, floor: 0, boost: '#1477c9', boostTrack: 'rgba(20, 119, 201, 0.2)',
  },
  muscle: {
    disc: ['#1c1713', '#0a0806'], rim: 'chrome', ink: '#ff7a3a', tick: '#f3ead8', hot: RD,
    per500: 0, band: 0.07, unlit: 'rgba(243, 234, 216, 0.12)', lit: '#f3ead8', zone: 'hazard', bloom: 0, needle: '#ff7a3a', peak: false,
    lamps: [A], numerals: 0.2, weight: 1.6, speed: '#fff0e2', unit: 'rgba(243, 234, 216, 0.66)',
    plate: '#ff7a3a', plateInk: '#170c06', gearFirst: false, floor: 0, boost: TONE.boost, boostTrack: 'rgba(61, 220, 255, 0.16)',
  },
};

const DEG = Math.PI / 180, TAU = Math.PI * 2;
/** Revs from 150 to 390 degrees, boost from 142 back to 38, clockwise from the right as in canvas. */
export const REV_A = 150 * DEG, REV_B = 390 * DEG, BOOST_A = 142 * DEG, BOOST_B = 38 * DEG;
export const SLANT = Math.tan(12 * DEG);

/** Everything the layers share, worked out once per resize. Lengths in CSS px. */
export interface Geo {
  w: number; h: number; em: number; cx: number; cy: number; R: number; side: boolean;
  floor: number; top: number; red: number; blocks: number; boostBlocks: number; gap: number;
  /** Text: font, digit advance, middle of the cap height (from cy) and cap height. */
  speedFont: string; speedAdv: number; speedY: number; speedCap: number; gearFont: string; gearAdv: number; gearY: number; gearCap: number;
  unitFont: string; unitY: number; capFont: string; boltY: number; numFont: string; numCap: number; numR: number;
  plateY: number; plateW: number; plateH: number;
}

/** Em sizes of the canvas; they match hud-dial.css. */
export const DIAL_EM = 16.8, SIDE_EM = 4.9, TOP_EM = 1.7;

export function layout(g: CanvasRenderingContext2D, w: number, h: number, side: boolean, car: CarDef, face: Face): Geo {
  const em = h / (DIAL_EM + (side ? TOP_EM : 0)), R = 7.3 * em, cx = w - (DIAL_EM / 2) * em, cy = h - (DIAL_EM / 2) * em;
  const top = Math.max(1, Math.ceil(car.redlineRpm / 1000)) * 1000, floor = Math.min(face.floor, top - 1000);
  const steps = (top - floor) / 500, blocks = steps * face.per500, pitch = (REV_B - REV_A) / Math.max(1, blocks || steps * 3);
  const cap = (px: number): number => { g.font = `800 ${px}px ${FACE}`; return g.measureText('8').actualBoundingBoxAscent || px * 0.7; };
  const size = (capR: number): number => { const k = cap(100) / 100; return (capR * R) / k; };
  const adv = (font: string): number => { g.font = font; return g.measureText('0').width * 0.96; };
  const speedCap = (face.gearFirst ? 0.17 : 0.38) * R, gearCap = (face.gearFirst ? 0.52 : 0.15) * R;
  const speedFont = `800 ${size(speedCap / R).toFixed(1)}px ${FACE}`, gearFont = `800 ${size(gearCap / R).toFixed(1)}px ${FACE}`;
  const unitPx = Math.max(11, R * 0.092), speedY = face.gearFirst ? -0.47 * R : 0.06 * R, gearY = face.gearFirst ? 0.1 * R : -0.34 * R;
  return {
    w, h, em, cx, cy, R, side, floor, top, red: car.redlineRpm, blocks, boostBlocks: Math.round((BOOST_A - BOOST_B) / pitch), gap: Math.max(1, R * 0.011),
    speedFont, speedAdv: adv(speedFont), speedY, speedCap, gearFont, gearAdv: adv(gearFont), gearY, gearCap,
    unitFont: `600 ${unitPx.toFixed(1)}px ${TEXT}`, unitY: face.gearFirst ? speedY + speedCap / 2 + 0.045 * R + unitPx / 2 : 0.39 * R, capFont: `600 ${Math.max(11, R * 0.072).toFixed(1)}px ${TEXT}`,
    boltY: 0.64 * R, plateY: -0.34 * R, plateW: 0.3 * R, plateH: 0.21 * R,
    numFont: `800 ${size(face.numerals || 0.15).toFixed(1)}px ${FACE}`, numCap: (face.numerals || 0.15) * R,
    numR: (face.per500 ? 0.86 - face.band / 2 - 0.12 - face.numerals * 0.45 : 0.69) * R,
  };
}

/** Angle on the rev arc for some revs. */
export const revAngle = (geo: Geo, rpm: number): number => REV_A + (REV_B - REV_A) * Math.min(1, Math.max(0, (rpm - geo.floor) / (geo.top - geo.floor)));
/** Angle on the boost arc for a charge of 0 to 1. */
export const boostAngle = (f: number): number => BOOST_A - (BOOST_A - BOOST_B) * Math.min(1, Math.max(0, f));

/** One ring segment, as a path. */
export function segment(g: CanvasRenderingContext2D, cx: number, cy: number, r0: number, r1: number, a: number, b: number): void {
  g.beginPath(); g.arc(cx, cy, r1, a, b); g.arc(cx, cy, r0, b, a, true); g.closePath();
}

/** A slanted plate centred on x, y. */
export function slab(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  const s = (h / 2) * SLANT;
  g.beginPath(); g.moveTo(x - w / 2 + s, y - h / 2); g.lineTo(x + w / 2 + s, y - h / 2); g.lineTo(x + w / 2 - s, y + h / 2); g.lineTo(x - w / 2 - s, y + h / 2); g.closePath();
}

/** Blocks of an arc from a to b, cut by hairline gaps; `fill` picks each block's colour, or null to skip it. */
export function blocks(g: CanvasRenderingContext2D, geo: Geo, r0: number, r1: number, a: number, b: number, n: number, fill: (i: number) => string | null): void {
  const step = (b - a) / n, half = geo.gap / 2 / ((r0 + r1) / 2) * Math.sign(step);
  for (let i = 0; i < n; i++) {
    const c = fill(i); if (!c) continue;
    const s = a + step * i, e = s + step;
    g.fillStyle = c; g.beginPath(); g.arc(geo.cx, geo.cy, r1, s + half, e - half, step < 0); g.arc(geo.cx, geo.cy, r0, e - half, s + half, step > 0); g.closePath(); g.fill();
  }
}

/** Rpm at the start of rev block i. */
export const blockRpm = (geo: Geo, i: number): number => geo.floor + ((geo.top - geo.floor) * i) / geo.blocks;

/** Lightning bolt, about 0.1 R tall, centred on x, y. */
export function bolt(g: CanvasRenderingContext2D, x: number, y: number, s: number): void {
  g.beginPath(); g.moveTo(x + 0.18 * s, y - 0.5 * s); g.lineTo(x - 0.3 * s, y + 0.08 * s); g.lineTo(x - 0.02 * s, y + 0.08 * s);
  g.lineTo(x - 0.16 * s, y + 0.5 * s); g.lineTo(x + 0.32 * s, y - 0.1 * s); g.lineTo(x + 0.04 * s, y - 0.1 * s); g.closePath();
}


/** The shift lamps as paths, built once per resize: a row of slanted lamps, round formula lamps, or one wide lamp across the top. */
export interface LampSet { paths: Path2D[]; x: Float32Array; y: Float32Array }
export function lampPaths(geo: Geo, n: number): LampSet {
  const { cx, cy, R } = geo, out: Path2D[] = [], set = { paths: out, x: new Float32Array(n), y: new Float32Array(n) };
  if (n === 1) {
    const p = new Path2D(), a = 247 * DEG, b = 293 * DEG; p.arc(cx, cy, R * 1.125, a, b); p.arc(cx, cy, R * 1.06, b, a, true); p.closePath();
    out.push(p); set.x[0] = cx; set.y[0] = cy - R * 1.092; return set;
  }
  const span = (n > 12 ? 112 : 70) * DEG, r = R * 1.088, tw = R * 0.085, th = R * 0.05, s = (th / 2) * SLANT;
  for (let i = 0; i < n; i++) {
    const a = 270 * DEG - span / 2 + (span * i) / (n - 1), x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r, p = new Path2D();
    set.x[i] = x; set.y[i] = y;
    if (n > 12) { p.arc(x, y, R * 0.03, 0, TAU); out.push(p); continue; }
    const tx = -Math.sin(a), ty = Math.cos(a), nx = Math.cos(a), ny = Math.sin(a);
    const at = (u: number, v: number): void => p.lineTo(x + u * tx + v * nx, y + u * ty + v * ny);
    p.moveTo(x + (-tw / 2 + s) * tx + (th / 2) * nx, y + (-tw / 2 + s) * ty + (th / 2) * ny);
    at(tw / 2 + s, th / 2); at(tw / 2 - s, -th / 2); at(-tw / 2 - s, -th / 2); p.closePath(); out.push(p);
  }
  return set;
}

/** Hairline rings of a machined bezel, lighter towards the top left. */
function bezel(g: CanvasRenderingContext2D, geo: Geo, r: number, alpha: number): void {
  const { cx, cy, R } = geo, l = g.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
  l.addColorStop(0, `rgba(255, 255, 255, ${0.75 * alpha})`); l.addColorStop(0.45, `rgba(255, 255, 255, ${0.2 * alpha})`); l.addColorStop(1, `rgba(255, 255, 255, ${0.07 * alpha})`);
  g.strokeStyle = l; g.lineWidth = Math.max(1, R * 0.009); g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.stroke();
}

function rim(g: CanvasRenderingContext2D, geo: Geo, face: Face): void {
  const { cx, cy, R } = geo;
  if (face.rim === 'chrome' || face.rim === 'heavy') {
    const chrome = face.rim === 'chrome', inner = R * (chrome ? 0.925 : 0.93), l = g.createLinearGradient(cx - R, cy - R, cx + R * 0.7, cy + R);
    const stops = chrome ? ['#fdfdfb', '#a3a8ad', '#eff1f2', '#5c6167', '#cfd3d6'] : ['#6b7079', '#30343a', '#4b5058', '#17191c', '#3a3e45'];
    stops.forEach((c, k) => l.addColorStop(k / 4, c));
    g.fillStyle = l; segment(g, cx, cy, inner, R, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(0, 0, 0, 0.55)'; g.lineWidth = Math.max(1, R * 0.008);
    g.beginPath(); g.arc(cx, cy, inner, 0, TAU); g.stroke(); g.beginPath(); g.arc(cx, cy, R, 0, TAU); g.stroke();
    if (!chrome) for (let k = 0; k < 8; k++) {
      const a = (22.5 + 45 * k) * DEG, x = cx + Math.cos(a) * R * 0.965, y = cy + Math.sin(a) * R * 0.965, b = g.createRadialGradient(x - R * 0.008, y - R * 0.008, 0, x, y, R * 0.024);
      b.addColorStop(0, '#9aa0a8'); b.addColorStop(1, '#202226'); g.fillStyle = b; g.beginPath(); g.arc(x, y, R * 0.022, 0, TAU); g.fill();
    }
    bezel(g, geo, R, 0.8); return;
  }
  bezel(g, geo, R, 1); bezel(g, geo, R * 0.958, 0.45);
}

/** Fine twill for the formula face. */
function carbon(g: CanvasRenderingContext2D, geo: Geo): void {
  const t = document.createElement('canvas'), k = Math.max(3, Math.round(geo.R * 0.03)); t.width = t.height = k * 2;
  const p = t.getContext('2d')!; p.fillStyle = 'rgba(255, 255, 255, 0.028)'; p.fillRect(0, 0, k, k); p.fillRect(k, k, k, k);
  p.fillStyle = 'rgba(255, 255, 255, 0.012)'; p.fillRect(k, 0, k, k);
  const pat = g.createPattern(t, 'repeat'); if (!pat) return;
  g.save(); g.beginPath(); g.arc(geo.cx, geo.cy, geo.R * 0.955, 0, TAU); g.clip(); g.rotate(Math.PI / 4); g.fillStyle = pat; g.fillRect(-geo.w * 2, -geo.h * 2, geo.w * 4, geo.h * 4); g.restore();
}

/** Diagonal black stripes over whatever is already drawn in the red zone. */
export function hazard(g: CanvasRenderingContext2D, geo: Geo, r0: number, r1: number, ink: string): void {
  const { cx, cy, R } = geo, a = revAngle(geo, geo.red), s = R * 0.045;
  g.save(); segment(g, cx, cy, r0, r1, a, REV_B); g.clip(); g.globalCompositeOperation = 'source-atop'; g.strokeStyle = ink; g.lineWidth = s;
  g.beginPath(); for (let x = -R * 2.4; x < R * 2.4; x += s * 2.2) { g.moveTo(cx + x - R * 1.2, cy - R * 1.2); g.lineTo(cx + x + R * 1.2, cy + R * 1.2); } g.stroke(); g.restore();
}

function ticks(g: CanvasRenderingContext2D, geo: Geo, face: Face): void {
  const { cx, cy, R } = geo, needle = !face.per500, out = needle ? R * 0.915 : R * (0.86 - face.band / 2 - 0.025), w = face.weight;
  const step = needle ? 250 : 500;
  for (let rpm = Math.ceil(geo.floor / step) * step; rpm <= geo.top; rpm += step) {
    const major = rpm % 1000 === 0, mid = !major && rpm % 500 === 0, a = revAngle(geo, rpm), c = Math.cos(a), s = Math.sin(a);
    const len = R * (major ? 0.075 : mid ? 0.045 : 0.03) * (needle ? 1.25 : 1), lw = Math.max(1, R * (major ? 0.016 : 0.008) * w);
    g.strokeStyle = rpm >= geo.red ? face.hot : face.tick; g.lineWidth = lw; g.globalAlpha = major ? 1 : 0.7;
    g.beginPath(); g.moveTo(cx + c * out, cy + s * out); g.lineTo(cx + c * (out - len), cy + s * (out - len)); g.stroke();
  }
  g.globalAlpha = 1;
  if (needle) { g.strokeStyle = face.hot; g.lineWidth = R * 0.03; g.beginPath(); g.arc(cx, cy, R * 0.9, revAngle(geo, geo.red), REV_B); g.stroke(); }
  if (!face.numerals) return;
  g.font = geo.numFont; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  for (const k of tachoTicks(geo.red)) {
    if (k * 1000 < geo.floor) continue;
    const a = revAngle(geo, k * 1000);
    g.fillStyle = k * 1000 >= geo.red - 1 ? face.hot : face.ink;
    g.fillText(String(k), cx + Math.cos(a) * geo.numR, cy + Math.sin(a) * geo.numR + geo.numCap / 2);
  }
}

/** The still layer of the round dial: disc, rim, ticks, numerals, unlit blocks, red zone, lamp housings and labels. */
export function drawStill(g: CanvasRenderingContext2D, geo: Geo, face: Face, unit: string, lamps: readonly Path2D[]): void {
  const { cx, cy, R } = geo, mid = 0.86 * R, half = (face.band / 2) * R;
  const sh = g.createRadialGradient(cx, cy, R * 0.92, cx, cy, R * 1.17);
  sh.addColorStop(0, 'rgba(4, 5, 7, 0.42)'); sh.addColorStop(1, 'rgba(4, 5, 7, 0)'); g.fillStyle = sh; g.beginPath(); g.arc(cx, cy, R * 1.17, 0, TAU); g.fill();
  const d = g.createRadialGradient(cx - R * 0.2, cy - R * 0.3, R * 0.05, cx, cy, R);
  d.addColorStop(0, face.disc[0]); d.addColorStop(1, face.disc[1]); g.fillStyle = d; g.globalAlpha = face.rim === 'chrome' ? 1 : 0.93;
  g.beginPath(); g.arc(cx, cy, R, 0, TAU); g.fill(); g.globalAlpha = 1;
  if (face.rim === 'carbon') carbon(g, geo);
  const sheen = g.createLinearGradient(0, cy - R, 0, cy);
  sheen.addColorStop(0, face.rim === 'chrome' ? 'rgba(255, 255, 255, 0.35)' : 'rgba(255, 255, 255, 0.05)'); sheen.addColorStop(1, 'rgba(255, 255, 255, 0)');
  g.fillStyle = sheen; g.beginPath(); g.arc(cx, cy, R * 0.94, 0, TAU); g.fill();
  rim(g, geo, face);
  if (face.per500) {
    blocks(g, geo, mid - half, mid + half, REV_A, REV_B, geo.blocks, (i) => (blockRpm(geo, i) >= geo.red - 1 ? 'rgba(255, 70, 50, 0.45)' : face.unlit));
    if (face.zone === 'hazard') hazard(g, geo, mid - half, mid + half, 'rgba(8, 9, 11, 0.8)');
  }
  blocks(g, geo, mid - half, mid + half, BOOST_A, BOOST_B, geo.boostBlocks, () => face.boostTrack);
  ticks(g, geo, face);
  g.fillStyle = 'rgba(6, 7, 9, 0.34)';
  for (const p of lamps) g.fill(p);
  g.strokeStyle = 'rgba(246, 242, 233, 0.1)'; g.lineWidth = 1;
  for (const p of lamps) g.stroke(p);
  g.fillStyle = face.unit; g.font = geo.unitFont; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(unit, cx, cy + geo.unitY);
  g.fillStyle = face.boostTrack; bolt(g, cx, cy + geo.boltY, R * 0.12); g.fill();
}
