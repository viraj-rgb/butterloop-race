import { BufferAttribute, BufferGeometry, SphereGeometry } from 'three';
import { mulberry32, TAU } from '../../core/math.ts';
import { BODY_LENGTH, FIRST_U, NODE_STEP, NODES } from './spine.ts';

/** Geometry that only means something together with the spine: rings of hide, locks of hair. */

const nodeOf = (u: number): number => (u - FIRST_U) / NODE_STEP;

/** One ring per `every` nodes, from inside the head to the tip of the tail. Position holds (node, angle, 0). */
export function bodyGeometry(sides: number, every: number): BufferGeometry {
  const pos: number[] = [], idx: number[] = [], first = Math.floor(nodeOf(-1.5)), rings: number[] = []; for (let i = first; i < NODES - 1; i += every) rings.push(i); rings.push(NODES - 1);
  rings.forEach((node, i) => { for (let k = 0; k <= sides; k++) { pos.push(node, (k / sides) * TAU, 0); if (i < rings.length - 1 && k < sides) { const a = i * (sides + 1) + k, b = a + sides + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); } } });
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(Float32Array.from(pos), 3)); g.setIndex(idx); return g;
}

interface Lock { u: number; angle: number; from: number; length: number; width: number; lift: number; sway: number; curl: number; kind: 0 | 1 | 2; pieces: number }

/** Kinds: 0 lies flat like fur, 1 stands up like a fin, 2 is a thin whisker that always shows its width. */
function locks(density: number): Lock[] {
  const rnd = mulberry32(71), R = (a: number, b: number): number => a + (b - a) * rnd(), out: Lock[] = [], n = (k: number): number => Math.max(3, Math.round(k * density));
  // The mane: three layers round the back of the head, the long ones underneath.
  for (const [u, from, length, count, lift, width] of [[-0.9, 1.12, 8.2, 15, 0.05, 0.40], [-1.5, 1.2, 5.6, 16, 0.16, 0.36], [-2.0, 1.18, 3.4, 13, 0.30, 0.28]] as const) {
    const c = n(count); for (let i = 0; i < c; i++) { const f = (i + R(0.2, 0.8)) / c, a = (f - 0.5) * 4.5; out.push({ u: u + R(-0.25, 0.25), angle: a, from, length: length * R(0.72, 1.15) * (1 - 0.35 * Math.abs(f - 0.5)), width: width * R(0.8, 1.25), lift: lift * R(0.6, 1.4), sway: R(0.6, 1.1), curl: R(-0.5, 0.5), kind: 0, pieces: 7 }); }
  }
  // Along the back: overlapping flames, tall behind the head and over the hips.
  const c = n(46); for (let i = 0; i < c; i++) { const f = i / c, u = 0.8 + f * (BODY_LENGTH - 6), tall = 1.0 + 0.9 * Math.exp(-(((f - 0.02) / 0.14) ** 2)) + 0.45 * Math.exp(-(((f - 0.5) / 0.12) ** 2)) - 0.35 * f; out.push({ u, angle: R(-0.10, 0.10) + (i % 2 ? 0.05 : -0.05), from: 1.0, length: 3.1 * tall * R(0.85, 1.15), width: 0.42 * tall * R(0.85, 1.15), lift: 0.40 * R(0.85, 1.2), sway: 0.55, curl: R(-0.12, 0.12), kind: 1, pieces: 5 }); }
  // The tail ends in a burst of flame.
  const q = n(14); for (let i = 0; i < q; i++) out.push({ u: BODY_LENGTH - R(0.2, 4.2), angle: (i / q) * TAU + R(-0.2, 0.2), from: 0.2, length: R(3.4, 7.2), width: R(0.34, 0.58), lift: R(0.05, 0.22), sway: 1.2, curl: R(-0.6, 0.6), kind: i % 2 ? 1 : 0, pieces: 7 });
  // Beard, and the four long whiskers.
  const b = n(9); for (let i = 0; i < b; i++) out.push({ u: 0.2 - (i / b) * 1.5, angle: Math.PI + ((i % 3) - 1) * 0.55 + R(-0.15, 0.15), from: 0.95, length: R(2.2, 3.8), width: 0.2 * R(0.8, 1.2), lift: R(0.18, 0.38), sway: 0.9, curl: R(-0.3, 0.3), kind: 1, pieces: 6 });
  for (const side of [-1, 1]) { out.push({ u: -5.45, angle: side * 1.22, from: 0.86, length: 14.5, width: 0.05, lift: 0.36, sway: 1.7, curl: side * 0.5, kind: 2, pieces: 30 }, { u: -4.9, angle: side * 2.0, from: 0.95, length: 9, width: 0.036, lift: 0.34, sway: 1.8, curl: side * -0.3, kind: 2, pieces: 24 }); }
  return out;
}

export function hairGeometry(density: number): BufferGeometry {
  const root: number[] = [], lock: number[] = [], shape: number[] = [], idx: number[] = [], rnd = mulberry32(5); let v = 0;
  for (const l of locks(density)) {
    const chance = rnd(), n = density < 0.7 ? Math.ceil(l.pieces * 0.7) : l.pieces;
    for (let i = 0; i <= n; i++) for (const side of [-1, 1]) { root.push(nodeOf(l.u), l.angle, l.from, l.length); lock.push((i / n) ** (l.kind === 2 ? 1.6 : 1), side, chance, l.kind); shape.push(l.width, l.lift, l.sway, l.curl); }
    for (let i = 0; i < n; i++) { const a = v + i * 2; idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); } v += (n + 1) * 2;
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(v * 3), 3)); g.setAttribute('root', new BufferAttribute(Float32Array.from(root), 4)); g.setAttribute('lock', new BufferAttribute(Float32Array.from(lock), 4)); g.setAttribute('shape', new BufferAttribute(Float32Array.from(shape), 4)); g.setIndex(idx); return g;
}

/** Both eyeballs in the head's axes. */
export function eyeGeometry(): BufferGeometry {
  const ball = new SphereGeometry(0.31, 18, 12), p = ball.attributes.position!, n = ball.attributes.normal!, pos: number[] = [], nor: number[] = [], idx: number[] = [], count = p.count;
  for (const side of [-1, 1]) { const base = pos.length / 3; for (let i = 0; i < count; i++) { pos.push(p.getX(i) + side * 1.0, p.getY(i) + 0.93, p.getZ(i) + 2.78); nor.push(n.getX(i), n.getY(i), n.getZ(i)); } for (let i = 0; i < ball.index!.count; i++) idx.push(ball.index!.getX(i) + base); }
  ball.dispose(); const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(Float32Array.from(pos), 3)); g.setAttribute('normal', new BufferAttribute(Float32Array.from(nor), 3)); g.setIndex(idx); return g;
}
