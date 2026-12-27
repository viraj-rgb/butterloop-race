import { BufferAttribute, BufferGeometry, Mesh, type Texture, type WebGLCubeRenderTarget } from 'three';
import { QUAY } from '../../core/lands.ts';
import { waterMaterial } from '../water.ts';
import { type Chunks, panel, pose, type V3 } from './docks-chunks.ts';
import { ladder, put, type Yard } from './docks-parts.ts';

/** The harbour edge: water, quay walls, fenders, ladders, bollards and life rings. */

/** The face of the quay walls, a little out from where the land ends so its slope stays hidden. */
export const QUAY_FACE = { x: QUAY.x - 0.6, z: QUAY.z - 3.2 } as const;
const DECK = QUAY.deck, FAR = 3000;

/** Flat dark harbour water outside the quay walls, to the horizon. */
export function harbourWater(ripples: Texture, probe: WebGLCubeRenderTarget): Mesh {
  const pos: number[] = [], water: number[] = [], idx: number[] = [];
  const rect = (x0: number, z0: number, x1: number, z1: number) => {
    const n = 8, base = pos.length / 3;
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { pos.push(x0 + ((x1 - x0) * i) / n, 0, z0 + ((z1 - z0) * j) / n); water.push(8, 0); }
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = base + j * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
  };
  rect(-FAR, -FAR, QUAY_FACE.x + 0.3, FAR); rect(QUAY_FACE.x + 0.3, -FAR, FAR, QUAY_FACE.z + 0.3);
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(Float32Array.from(pos), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  g.setAttribute('water', new BufferAttribute(Float32Array.from(water), 2)); g.setIndex(idx); g.computeBoundingSphere();
  const m = new Mesh(g, waterMaterial(ripples, probe, false, 0.55)); m.matrixAutoUpdate = false; return m;
}

/** Wall face, a wide capping apron, rubber fenders and bollards along one straight edge. */
function edge(yard: Yard, a: [number, number], b: [number, number], out: [number, number]): void {
  const chunks: Chunks = yard.big, len = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / len, uz = (b[1] - a[1]) / len;
  for (let t = 0; t < len; t += 40) {
    const e = Math.min(len, t + 40), p: V3 = [a[0] + ux * t, 0, a[1] + uz * t], q: V3 = [a[0] + ux * e, 0, a[1] + uz * e], kit = chunks.kit(p[0], p[2]);
    const c = kit.get('concrete').colour('#6f6c66'), back = (v: V3, k: number, y: number): V3 => [v[0] - out[0] * k, y, v[2] - out[1] * k];
    // The face looks outwards: corners counter-clockwise seen from the water.
    const f0 = back(p, 0, -1.5), f1 = back(q, 0, -1.5), f2 = back(q, 0, DECK + 0.05), f3 = back(p, 0, DECK + 0.05), w = out[0] * uz - out[1] * ux > 0;
    if (w) panel(c, f1, f0, f3, f2, 8, 2, 0.35, 0.9); else panel(c, f0, f1, f2, f3, 8, 2, 0.35, 0.9);
    c.colour('#8d8a83');
    const top = [back(p, 0, DECK + 0.05), back(q, 0, DECK + 0.05), back(q, 4.2, DECK + 0.05), back(p, 4.2, DECK + 0.05)] as const;
    if (w) panel(c, top[1], top[0], top[3], top[2], 8, 2); else panel(c, top[0], top[1], top[2], top[3], 8, 2);
    // Yellow edge line painted along the apron.
    const y = kit.get('paint').colour('#b89a2a', 0.8), l0 = back(p, 0.4, DECK + 0.06), l1 = back(q, 0.4, DECK + 0.06), l2 = back(q, 0.6, DECK + 0.06), l3 = back(p, 0.6, DECK + 0.06);
    if (w) y.quad(l1, l0, l3, l2); else y.quad(l0, l1, l2, l3);
  }
  for (let t = 6, n = 0; t < len - 4; t += 16, n++) {
    const x = a[0] + ux * t, z = a[1] + uz * t, yaw = Math.atan2(out[0], out[1]);
    put(yard, pose(x, 0, z, yaw), (k, d) => {
      // Rubber buffer on a steel plate, held by chains.
      const p = k.get('paint'); p.colour('#c9a227').box(0, -0.6, 0.75, 1.7, 2.7, 0.12, 0.6, 1).colour('#121314').box(-0.45, 0.4, 0.05, 0.42, 1.6, 0.7).box(0.45, 0.4, 0.05, 0.42, 1.6, 0.7); d.get('metal').colour('#4a4542').bar([-0.7, 2.6, 0.02], [-0.7, 1.9, 0.75], 0.03, 4).bar([0.7, 2.6, 0.02], [0.7, 1.9, 0.75], 0.03, 4);
      const m = k.get('metal').colour('#c9a227'); m.cylinder(0, DECK, -1.2, 0.36, 0.3, 0.12, 10).cylinder(0, DECK + 0.1, -1.2, 0.24, 0.2, 0.42, 10).cylinder(0, DECK + 0.5, -1.2, 0.36, 0.38, 0.13, 10);
      // Kerb beam along the edge, every few bays a ladder to the water and a life ring on its post.
      p.colour(n % 2 ? '#c9a227' : '#26272a').box(4, DECK + 0.02, -0.25, 7.8, 0.22, 0.28);
      if (n % 4 === 1) { ladder(d.get('metal').colour('#c9a227'), [5, -1.4, 0.12], DECK + 1.5, [0.22, 0, 0], [0, 0, 1], false); d.get('paint').colour('#e9e6de').box(6.5, DECK, -1.4, 0.1, 1.6, 0.1).colour('#e2521a').bar([6.5, DECK + 1.2, -1.36], [6.5, DECK + 1.2, -1.28], 0.36, 12, true).colour('#26272a').bar([6.5, DECK + 1.2, -1.29], [6.5, DECK + 1.2, -1.26], 0.2, 10, true); }
      if (n % 3 === 0) { d.get('paint').colour('#2f4a5f').box(-5, DECK, -2.2, 0.7, 1.15, 0.5, 0.7, 1); k.get('glow').colour('#9fd0ff', 2).box(-5, DECK + 1.16, -2.2, 0.5, 0.05, 0.3); }
    });
  }
}

export function buildQuayEdge(yard: Yard): void {
  const { x, z } = QUAY_FACE;
  edge(yard, [x, 560], [x, z], [-1, 0]);
  edge(yard, [x, z], [880, z], [0, -1]);
}
