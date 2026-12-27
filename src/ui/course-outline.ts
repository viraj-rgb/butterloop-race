import { TRACK_DEFS } from '../core/maps/index.ts';
import type { MapId } from '../core/modes.ts';

/** The shape and length of a course, drawn from its control points without building the course. */

const STEPS = 8, BOX = 100;
interface Shape { readonly path: string; readonly start: readonly [number, number]; readonly length: number }
const shapes = new Map<MapId, Shape>();

/** One coordinate of a closed Catmull-Rom curve between b and c. */
const curve = (a: number, b: number, c: number, d: number, t: number): number =>
  0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);

function shapeOf(id: MapId): Shape {
  const known = shapes.get(id);
  if (known) return known;
  const cps = TRACK_DEFS[id].layout, n = cps.length, pts: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const [a, b, c, d] = [cps[(i + n - 1) % n]!, cps[i]!, cps[(i + 1) % n]!, cps[(i + 2) % n]!];
    for (let k = 0; k < STEPS; k++) pts.push([curve(a.x, b.x, c.x, d.x, k / STEPS), curve(a.z, b.z, c.z, d.z, k / STEPS)]);
  }
  const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]), x0 = Math.min(...xs), z0 = Math.min(...zs), w = Math.max(...xs) - x0, d = Math.max(...zs) - z0;
  const scale = BOX / Math.max(w, d), px = (BOX - w * scale) / 2, pz = (BOX - d * scale) / 2;
  const at = (p: readonly [number, number]): [number, number] => [px + (p[0] - x0) * scale, pz + (p[1] - z0) * scale];
  const shape: Shape = {
    path: `M${pts.map((p) => at(p).map((v) => v.toFixed(1)).join(' ')).join('L')}Z`, start: at(pts[0]!),
    length: pts.reduce((sum, p, i) => { const q = pts[(i + 1) % pts.length]!; return sum + Math.hypot(q[0] - p[0], q[1] - p[1]); }, 0),
  };
  shapes.set(id, shape);
  return shape;
}

export const courseLength = (id: MapId): string => `${(shapeOf(id).length / 1000).toFixed(1)} km`;

export function courseOutline(id: MapId): SVGSVGElement {
  const NS = 'http://www.w3.org/2000/svg', { path, start } = shapeOf(id), svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `-4 -4 ${BOX + 8} ${BOX + 8}`); svg.setAttribute('class', 'dp-course'); svg.setAttribute('aria-hidden', 'true');
  const line = document.createElementNS(NS, 'path'), dot = document.createElementNS(NS, 'circle');
  line.setAttribute('d', path); line.setAttribute('pathLength', '100');
  dot.setAttribute('cx', String(start[0])); dot.setAttribute('cy', String(start[1])); dot.setAttribute('r', '4.5');
  svg.append(line, dot);
  return svg;
}
