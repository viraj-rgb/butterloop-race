import { CARS, type CarId, type CarShape } from '../core/cars.ts';
import { MAP_IDS, MAPS, MODES, type MapId, type ModeId } from '../core/modes.ts';
import { h, svg } from './dom.ts';

/**
 * Pictures. Every picture has a drawn fallback underneath, so a missing file never
 * leaves a hole: maps show a numbered colour field, cars a side elevation drawn from
 * their real dimensions, modes a numbered card.
 */

const BASE = (import.meta.env?.BASE_URL as string | undefined) ?? '/';
/** Files that failed once are not asked for again this session. */
const MISSING = new Set<string>();

export type PicKind = 'maps' | 'cars' | 'modes';

export const picUrl = (kind: PicKind, id: string): string => `${BASE}ui/${kind}/${id}.webp`;
export const two = (n: number): string => String(n).padStart(2, '0');

function frame(kind: PicKind, id: string, alt: string, fallback: Node, cls = ''): HTMLElement {
  const src = picUrl(kind, id);
  const f = h('figure', { class: `dp-pic dp-pic--${kind} ${cls}`.trim() }, h('span', { class: 'dp-pic__fb', 'aria-hidden': 'true' }, fallback));
  if (MISSING.has(src)) { f.classList.add('is-missing'); return f; }
  // Every picture sits beside a caption or heading that names it, so the image itself is decorative.
  const img = h('img', { src, alt: '', 'data-subject': alt, loading: 'lazy', decoding: 'async', draggable: 'false' });
  img.addEventListener('load', () => f.classList.add('is-ready'), { once: true });
  img.addEventListener('error', () => { MISSING.add(src); f.classList.add('is-missing'); img.remove(); }, { once: true });
  f.append(img);
  return f;
}

export function mapPic(id: MapId, cls = ''): HTMLElement {
  const m = MAPS[id];
  const fb = h('span', 'dp-fb dp-fb--map', h('span', { class: 'dp-fb__num', text: two(MAP_IDS.indexOf(id) + 1) }), h('span', { class: 'dp-fb__word', text: m.name }));
  const el = frame('maps', id, `${m.name}, ${m.place.toLowerCase()}`, fb, cls);
  el.dataset.place = id;
  return el;
}

export function modePic(id: ModeId, cls = ''): HTMLElement {
  const m = MODES[id];
  const fb = h('span', 'dp-fb dp-fb--mode', modeGlyph(id));
  return frame('modes', id, m.name, fb, cls);
}

export function carPic(id: CarId, cls = ''): HTMLElement {
  const c = CARS[id];
  return frame('cars', id, `${c.name}, ${c.kind.toLowerCase()}`, elevation(c.shape, silhouetteOf(id)), cls);
}

/** Outlines in shares of half the length and of the height, tail to nose; `null` is the usual three-box car. */
const SILHOUETTES = {
  car: null,
  winged: [[-0.98, 0.3], [-0.98, 0.98], [-0.8, 0.98], [-0.76, 0.5], [-0.42, 0.62], [-0.2, 1], [-0.08, 0.98], [-0.02, 0.62], [0.2, 0.6], [0.5, 0.46], [0.94, 0.24], [0.98, 0.08], [0.6, 0.08], [-0.5, 0.08]],
  cigar: [[-1, 0.42], [-0.9, 0.66], [-0.2, 0.74], [-0.08, 1], [0.04, 0.98], [0.1, 0.82], [0.24, 0.7], [0.7, 0.62], [1, 0.42], [0.9, 0.24], [-0.8, 0.24]],
  low: [[-1, 0.3], [-1, 0.62], [-0.9, 0.72], [-0.36, 0.9], [-0.1, 1], [0.1, 0.98], [0.46, 0.62], [0.94, 0.42], [1, 0.3], [1, 0.16], [-0.94, 0.16]],
  box: [[-1, 0.3], [-1, 0.97], [-0.94, 1], [0.72, 1], [0.9, 0.7], [1, 0.64], [1, 0.3]],
  frame: [[-0.96, 0.28], [-0.96, 0.52], [-0.5, 0.62], [-0.3, 1], [0.2, 0.98], [0.44, 0.6], [0.92, 0.4], [0.96, 0.28]],
} as const;
export type Silhouette = keyof typeof SILHOUETTES;
/** Cars with the engine behind the seats and the cabin well forward. */
const LOW: ReadonlySet<CarId> = new Set<CarId>(['hyper', 'trackcar', 'proto', 'electric', 'wedge', 'longtail']);
const silhouetteOf = (id: CarId): Silhouette => (LOW.has(id) ? 'low' : id === 'f67' ? 'cigar' : id === 'van' ? 'box' : id === 'buggy' ? 'frame' : CARS[id].class === 'Formula' ? 'winged' : 'car');

/** Side elevation of a car, nose to the right, drawn from its dimensions in metres. */
export function elevationMarkup(s: CarShape, look: Silhouette = 'car'): string {
  const L = s.halfLength, H = s.height, rf = s.radiusFront, rr = s.radiusRear;
  const c = Math.max(rf, rr) * 0.62, belt = Math.max(c + 0.25, H * 0.56);
  const f = (n: number): string => n.toFixed(2);
  const y = (v: number): string => f(H + 0.1 - v);
  const shape = SILHOUETTES[look]?.map(([px, py]) => [px * L, py * H]);
  const body = (shape ?? [[-L, c], [-L, belt * 0.92], [-0.5 * L, belt], [-0.32 * L, H], [0.16 * L, H], [0.44 * L, belt], [L, belt * 0.74], [L, c]])
    .map(([px, py], i) => `${i ? 'L' : 'M'}${f(px!)} ${y(py!)}`).join('') + 'Z';
  const wheel = (x: number, r: number): string => `<circle cx="${f(x)}" cy="${y(r)}" r="${f(r)}"/><circle cx="${f(x)}" cy="${y(r)}" r="${f(r * 0.45)}"/>`;
  const vb = `${f(-L - 0.2)} 0 ${f(2 * L + 0.4)} ${f(H + 0.2)}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" preserveAspectRatio="xMidYMax meet">` +
    `<path class="dp-elev__body" d="${body}"/>` +
    `<line class="dp-elev__ground" x1="${f(-L - 0.2)}" y1="${y(0)}" x2="${f(L + 0.2)}" y2="${y(0)}"/>` +
    `<g class="dp-elev__wheels">${wheel(-s.rearAxle, rr)}${wheel(s.frontAxle, rf)}</g></svg>`;
}

export const elevation = (s: CarShape, look?: Silhouette): SVGSVGElement => svg(elevationMarkup(s, look), 'dp-elev');

/** Small flat glyphs for the eight modes. */
const GLYPHS: Readonly<Record<ModeId, string>> = {
  race: 'M4 20h40M4 28h28M4 36h34',
  drift: 'M6 38c10 0 12-26 26-26h10M30 6l12 6-12 6',
  driftrace: 'M6 40c8 0 10-20 22-20h14M6 26c8 0 10-18 22-18h14',
  monster: 'M6 34h36M10 34a6 6 0 1 0 0 .1M38 34a6 6 0 1 0 0 .1M12 26l6-10h14l6 10',
  rally: 'M4 38l12-14 8 8 10-16 10 22',
  grandprix: 'M6 10h6v6H6zM18 10h6v6h-6zM30 10h6v6h-6zM6 28h36M6 36h36',
  trial: 'M24 8a16 16 0 1 0 0 32a16 16 0 1 0 0-32M24 14v10l7 5',
  drag: 'M14 6h20v36H14zM24 12a3 3 0 1 0 0 .1M24 21a3 3 0 1 0 0 .1M24 30a3 3 0 1 0 0 .1',
};

export const modeGlyph = (id: ModeId): SVGSVGElement =>
  svg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><path d="${GLYPHS[id]}"/></svg>`, 'dp-glyph');

/** The Dragon Pass mark: three cut stripes, like a livery. */
export const brandMark = (): SVGSVGElement =>
  svg('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 40"><path d="M14 0h12L12 40H0zM32 0h12L30 40H18zM50 0h10L46 40H36z"/></svg>', 'dp-markgl');
