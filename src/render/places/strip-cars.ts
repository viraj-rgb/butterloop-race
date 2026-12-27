import type { Kit } from '../kit.ts';
import type { MeshBuilder } from '../mesh-builder.ts';
import type { V3 } from './ring-kit.ts';

/**
 * Invented strip cars standing about on the airfield: a coupe, a fastback, a pickup and a rail
 * dragster. Nose towards -z, wheels on the ground, built into a kit so a whole paddock is a few draws.
 */
export type ParkedKind = 'coupe' | 'fastback' | 'pickup' | 'rail';

/** One slice across the body: distance along it, sill, waist and top heights, and half widths at each. */
type Slice = readonly [z: number, sill: number, waist: number, top: number, wSill: number, wWaist: number, wTop: number];

/** Skins neighbouring slices with rounded shoulders; normals are shared along the length so panels read as curved. */
function skin(b: MeshBuilder, slices: readonly Slice[]): void {
  const ring = ([z, sill, waist, top, a, w, t]: Slice): V3[] => [[-a, sill, z], [-w, waist, z], [-(w * 0.55 + t * 0.45), waist + (top - waist) * 0.72, z], [-t, top, z], [t, top, z], [w * 0.55 + t * 0.45, waist + (top - waist) * 0.72, z], [w, waist, z], [a, sill, z]];
  const rings = slices.map(ring), n = 8;
  const normal = (i: number, j: number): V3 => {
    const r = rings[i]!, p = r[Math.max(0, j - 1)]!, q = r[Math.min(n - 1, j + 1)]!, f = rings[Math.max(0, i - 1)]![j]!, h = rings[Math.min(rings.length - 1, i + 1)]![j]!;
    const ax = q[0] - p[0], ay = q[1] - p[1], az = q[2] - p[2], bx = h[0] - f[0], by = h[1] - f[1], bz = h[2] - f[2], x = by * az - bz * ay, y = bz * ax - bx * az, z = bx * ay - by * ax, l = -(Math.hypot(x, y, z) || 1);
    return [-x / l, -y / l, -z / l];
  };
  const id = rings.map((r, i) => r.map((p, j) => b.vertex(p, normal(i, j), p[2], p[1])));
  for (let i = 0; i + 1 < rings.length; i++) for (let j = 0; j + 1 < n; j++) { const a = id[i]![j]!, c = id[i]![j + 1]!, d = id[i + 1]![j]!, e = id[i + 1]![j + 1]!; b.tri(a, d, c); b.tri(c, d, e); }
  for (const [k, s] of [[0, -1], [rings.length - 1, 1]] as const) { const r = rings[k]!, at = r.map((p) => b.vertex(p, [0, 0, s], p[0], p[1])); for (let j = 1; j + 1 < n; j++) if (s > 0) b.tri(at[0]!, at[j + 1]!, at[j]!); else b.tri(at[0]!, at[j]!, at[j + 1]!); }
}

function wheel(kit: Kit, x: number, z: number, r: number, w: number, rim = '#a9b0b6'): void {
  const s = Math.sign(x), t = kit.get('paint').colour('#121316'); t.bar([x - (s * w) / 2, r, z], [x + (s * w) / 2, r, z], r, 16);
  const disc = (b: MeshBuilder, rad: number, off: number): void => { const cx = x + s * (w / 2 + off), m = b.vertex([cx, r, z], [s, 0, 0], 0, 0); let p = -1; for (let i = 0; i <= 14; i++) { const a = (i / 14) * Math.PI * 2, k = b.vertex([cx, r + Math.sin(a) * rad, z + Math.cos(a) * rad], [s, 0, 0], Math.cos(a), Math.sin(a)); if (p >= 0) { if (s > 0) b.tri(m, p, k); else b.tri(m, k, p); } p = k; } };
  disc(t, r, 0); disc(kit.get('metal').colour(rim), r * 0.62, 0.012); disc(kit.get('paint').colour('#1c1e22'), r * 0.2, 0.02);
}

const lamps = (kit: Kit, z: number, y: number, x: number, w: number, tail: string, front: number, h: number): void => { for (const e of [-1, 1]) { kit.get('glass').colour('#cfd8de').box(e * x, h, front, w, 0.12, 0.05); kit.get('glow').colour(tail, 0.8).box(e * x, y, z, w * 1.2, 0.08, 0.04); } };

/** Builds at the kit's current placement. */
export function parkedCar(kit: Kit, kind: ParkedKind, colour: string, bonnetUp = false): void {
  const p = kit.get('paint').colour(colour), g = kit.get('glass');
  if (kind === 'rail') { rail(kit, colour); return; }
  if (kind === 'coupe') {
    skin(p, [[-2.2, 0.34, 0.52, 0.62, 0.66, 0.74, 0.60], [-1.95, 0.22, 0.56, 0.74, 0.82, 0.88, 0.74], [-1.0, 0.18, 0.60, 0.86, 0.86, 0.92, 0.78], [0, 0.18, 0.62, 0.90, 0.86, 0.92, 0.78], [1.1, 0.18, 0.64, 0.93, 0.87, 0.95, 0.80], [1.95, 0.24, 0.64, 0.90, 0.84, 0.90, 0.76], [2.18, 0.36, 0.60, 0.84, 0.72, 0.80, 0.68]]);
    skin(g.colour('#1b2530'), [[-0.72, 0.84, 0.86, 0.87, 0.76, 0.76, 0.74], [-0.05, 0.84, 1.05, 1.24, 0.78, 0.74, 0.58], [0.85, 0.86, 1.05, 1.24, 0.78, 0.74, 0.56], [1.50, 0.88, 0.90, 0.91, 0.72, 0.72, 0.68]]); p.colour(colour).box(0, 1.235, 0.40, 1.12, 0.035, 0.98);
    lamps(kit, 2.19, 0.62, 0.5, 0.34, '#ff2a12', -2.21, 0.46);
  } else if (kind === 'fastback') {
    skin(p, [[-2.35, 0.36, 0.60, 0.72, 0.72, 0.80, 0.70], [-2.1, 0.24, 0.62, 0.84, 0.86, 0.92, 0.80], [-0.8, 0.20, 0.66, 0.95, 0.90, 0.95, 0.82], [0.6, 0.20, 0.68, 0.98, 0.90, 0.96, 0.82], [1.6, 0.22, 0.72, 1.03, 0.92, 0.99, 0.84], [2.3, 0.34, 0.72, 0.98, 0.84, 0.92, 0.80]]);
    skin(g.colour('#1b2530'), [[-0.55, 0.92, 0.95, 0.96, 0.80, 0.80, 0.78], [0.12, 0.92, 1.14, 1.34, 0.82, 0.76, 0.60], [0.75, 0.94, 1.14, 1.34, 0.82, 0.76, 0.58], [2.05, 0.98, 1.0, 1.01, 0.74, 0.74, 0.70]]); p.colour(colour).box(0, 1.335, 0.46, 1.16, 0.035, 0.74);
    p.colour('#ece9e2').box(-0.26, 0.955, -1.4, 0.24, 0.02, 1.7).box(0.26, 0.955, -1.4, 0.24, 0.02, 1.7); // stripes over the bonnet
    p.colour('#15161a').box(0, 0.98, -1.3, 0.62, 0.20, 0.72); lamps(kit, 2.31, 0.70, 0.52, 0.40, '#ff2a12', -2.36, 0.52);
  } else {
    skin(p, [[-2.4, 0.42, 0.72, 0.90, 0.78, 0.86, 0.76], [-2.1, 0.36, 0.76, 1.02, 0.90, 0.95, 0.84], [-0.7, 0.34, 0.80, 1.08, 0.92, 0.97, 0.86], [0.6, 0.34, 0.80, 1.08, 0.92, 0.97, 0.86], [0.64, 0.34, 0.76, 0.96, 0.92, 0.97, 0.90], [2.45, 0.40, 0.76, 0.96, 0.90, 0.95, 0.90]]);
    skin(g.colour('#1b2530'), [[-0.75, 1.05, 1.07, 1.08, 0.84, 0.84, 0.82], [-0.25, 1.05, 1.30, 1.56, 0.86, 0.82, 0.70], [0.52, 1.05, 1.30, 1.56, 0.86, 0.82, 0.70], [0.60, 1.05, 1.28, 1.50, 0.84, 0.80, 0.68]]); p.colour(colour).box(0, 1.555, 0.14, 1.38, 0.04, 0.84);
    p.colour('#17181b').box(0, 0.965, 1.54, 1.66, 0.012, 1.68); lamps(kit, 2.46, 0.76, 0.62, 0.26, '#ff2a12', -2.41, 0.66);
  }
  if (bonnetUp) p.colour(colour).quad([-0.70, 0.98, -0.72], [0.70, 0.98, -0.72], [0.70, 1.75, -1.35], [-0.70, 1.75, -1.35], 0.6, 0.6).quad([0.70, 0.98, -0.72], [-0.70, 0.98, -0.72], [-0.70, 1.75, -1.35], [0.70, 1.75, -1.35]);
  const tall = kind === 'pickup', f = kind === 'coupe' ? -1.36 : -1.45, r = kind === 'coupe' ? 1.32 : 1.42;
  for (const e of [-1, 1]) { wheel(kit, e * 0.82, f, tall ? 0.37 : 0.32, 0.22); wheel(kit, e * 0.82, r, tall ? 0.39 : 0.36, 0.32); }
}

/** A long thin rail with its engine behind the driver and two huge slicks. */
function rail(kit: Kit, colour: string): void {
  const p = kit.get('paint').colour(colour), m = kit.get('metal');
  skin(p, [[-5.4, 0.16, 0.20, 0.24, 0.16, 0.20, 0.10], [-4.4, 0.14, 0.24, 0.34, 0.22, 0.26, 0.16], [-1.2, 0.14, 0.34, 0.54, 0.30, 0.36, 0.24], [-0.2, 0.14, 0.44, 0.72, 0.36, 0.42, 0.28], [0.7, 0.16, 0.46, 0.74, 0.38, 0.42, 0.30]]);
  skin(kit.get('glass').colour('#161d25'), [[-0.55, 0.62, 0.66, 0.68, 0.26, 0.26, 0.22], [-0.05, 0.66, 0.82, 0.96, 0.28, 0.26, 0.18], [0.55, 0.68, 0.84, 0.98, 0.28, 0.26, 0.18]]);
  m.colour('#b9bfc5').box(0, 0.42, 1.35, 0.62, 0.42, 0.95).box(0, 0.84, 1.35, 0.42, 0.26, 0.70).colour('#d7a03a').box(0, 1.10, 1.25, 0.34, 0.20, 0.50);
  for (const e of [-1, 1]) {
    for (let i = 0; i < 4; i++) m.colour('#8d6a4a').bar([e * 0.30, 0.72, 1.02 + i * 0.22], [e * 0.74, 1.04, 1.24 + i * 0.22], 0.045, 6);
    m.colour('#c9ced3').bar([e * 0.34, 0.24, 0.6], [e * 0.30, 0.42, 2.9], 0.03, 5).bar([e * 0.30, 0.6, 2.2], [e * 0.36, 1.86, 2.9], 0.028, 5).bar([e * 0.08, 0.14, -5.5], [e * 0.62, 0.30, -5.5], 0.022, 5);
    wheel(kit, e * 0.62, -5.5, 0.29, 0.09); wheel(kit, e * 0.78, 2.25, 0.46, 0.46);
  }
  p.colour(colour).box(0, 1.86, 2.95, 1.5, 0.05, 0.42).box(-0.76, 1.70, 2.95, 0.03, 0.34, 0.50).box(0.76, 1.70, 2.95, 0.03, 0.34, 0.50);
}
