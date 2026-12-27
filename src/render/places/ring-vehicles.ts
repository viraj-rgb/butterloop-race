import type { Kit } from '../kit.ts';
import type { MeshBuilder } from '../mesh-builder.ts';
import { face } from './ring-grandstand.ts';
import type { V3 } from './ring-kit.ts';
import { disc } from './ring-props.ts';

/** Working vehicles built from side profiles. Each stands on y = 0 of the kit's current frame, nose along +z. */

type P2 = readonly [number, number];
/** A convex side view, given as (z, y) points, given width `w` with the edges chamfered by `bev`. */
export function profile(b: MeshBuilder, pts: readonly P2[], w: number, bev = 0.06, x0 = 0): void {
  const n = pts.length, cz = pts.reduce((a, p) => a + p[0], 0) / n, cy = pts.reduce((a, p) => a + p[1], 0) / n;
  const inner = pts.map(([z, y]): P2 => { const dz = cz - z, dy = cy - y, l = Math.hypot(dz, dy) || 1; return [z + (dz / l) * bev * 1.3, y + (dy / l) * bev * 1.3]; }), h = w / 2;
  for (let i = 0; i < n; i++) {
    const p = pts[i]!, q = pts[(i + 1) % n]!, a = inner[i]!, c = inner[(i + 1) % n]!, mz = (p[0] + q[0]) / 2 - cz, my = (p[1] + q[1]) / 2 - cy;
    let nz = q[1] - p[1], ny = p[0] - q[0]; if (nz * mz + ny * my < 0) { nz = -nz; ny = -ny; }
    face(b, [x0 - h + bev, p[1], p[0]], [x0 + h - bev, p[1], p[0]], [x0 + h - bev, q[1], q[0]], [x0 - h + bev, q[1], q[0]], [0, ny, nz]);
    for (const e of [-1, 1]) face(b, [x0 + e * (h - bev), p[1], p[0]], [x0 + e * h, a[1], a[0]], [x0 + e * h, c[1], c[0]], [x0 + e * (h - bev), q[1], q[0]], [e, ny * 0.7, nz * 0.7]);
  }
  for (const e of [-1, 1]) { const mid = b.vertex([x0 + e * h, cy, cz], [e, 0, 0], 0, 0), ids = inner.map(([z, y]) => b.vertex([x0 + e * h, y, z], [e, 0, 0], z, y)); for (let i = 0; i < n; i++) { const a = ids[i]!, c = ids[(i + 1) % n]!, p = inner[i]!, q = inner[(i + 1) % n]!, turn = (p[0] - cz) * (q[1] - cy) - (p[1] - cy) * (q[0] - cz); if (turn * e < 0) b.tri(mid, a, c); else b.tri(mid, c, a); } }
}

const lamps = (kit: Kit, w: number, front: number, back: number, y: number): void => {
  const p = kit.get('paint'); for (const e of [-1, 1]) { p.colour('#eef1f2').box(e * (w / 2 - 0.24), y, front, 0.34, 0.2, 0.05).colour('#a3160d').box(e * (w / 2 - 0.16), y + 0.1, back, 0.18, 0.42, 0.05).colour('#d9801e').box(e * (w / 2 - 0.16), y + 0.54, back, 0.18, 0.14, 0.05); }
  p.colour('#e8e6da').box(0, y - 0.24, front + 0.01, 0.5, 0.12, 0.03); p.colour('#d9c23a').box(0, y - 0.04, back - 0.01, 0.5, 0.12, 0.03);
};
/** Two road wheels on an axle. Only their outer faces are drawn: the vehicle hides the rest. */
const axle = (kit: Kit, w: number, z: number, r: number, seg = 10): void => {
  const p = kit.get('paint'), m = kit.get('metal');
  for (const e of [-1, 1] as const) { const x = e * (w / 2 - 0.02); p.colour('#1b1c1f').bar([x - e * 0.24, r, z], [x, r, z], r, seg); disc(p, x, r, z, 'x', e, r, seg, r * 0.6); disc(m.colour('#7b8086'), x - e * 0.03, r, z, 'x', e, r * 0.62, seg); }
};

export interface VanLook { readonly body: string; readonly stripe?: string; readonly tall?: number; readonly long?: number; /** Flashing roof bar. */ readonly beacon?: string; readonly dish?: boolean; readonly awning?: string }
/** Panel van: ambulance, television van, camper or fans' minibus. */
export function van(kit: Kit, look: VanLook): void {
  const p = kit.get('paint'), g = kit.get('glass'), L = look.long ?? 5.6, H = look.tall ?? 2.5, W = 2.02, f = L / 2, b = -L / 2;
  p.colour('#15171a').box(0, 0.24, 0, W - 0.16, 0.3, L - 0.4);
  p.colour(look.body); profile(p, [[b, 0.42], [b + 0.05, H - 0.12], [b + 0.18, H], [f - 1.75, H], [f - 1.45, H - 0.1], [f - 0.72, 1.32], [f - 0.12, 1.08], [f, 0.9], [f, 0.42]], W, 0.07);
  // Windscreen leans between the pillars; side windows sit a hair proud of the skin.
  g.colour('#1a2228'); const ws = (e: number, z: number, y: number): V3 => [e * (W / 2 - 0.16), y + 0.012, z + 0.02]; face(g, ws(-1, f - 0.76, 1.38), ws(1, f - 0.76, 1.38), ws(1, f - 1.42, H - 0.16), ws(-1, f - 1.42, H - 0.16), [0, 0.6, 1]);
  for (const e of [-1, 1]) {
    const x = e * (W / 2 + 0.006); face(g, [x, 1.22, f - 1.0], [x, 1.22, f - 2.1], [x, H - 0.42, f - 2.1], [x, H - 0.42, f - 1.52], [e, 0, 0]);
    p.colour('#1b1c1f').box(x + e * 0.12, 1.2, f - 1.02, 0.2, 0.3, 0.1); p.colour('#26282b'); for (const z of [f - 2.16, b + 1.5]) p.box(x, 0.6, z, 0.012, H - 0.85, 0.02); p.box(x, H * 0.55, b + (L - 2.4) / 2, 0.02, 0.03, L - 2.8);
    if (look.stripe) p.colour(look.stripe).box(x, 0.86, -0.3, 0.014, 0.26, L - 0.9); p.colour('#101113').box(e * (W / 2 - 0.02), 0.3, f - 1.0, 0.08, 0.55, 1.0).box(e * (W / 2 - 0.02), 0.3, b + 1.05, 0.08, 0.55, 1.0);
  }
  p.colour('#1d1f22').box(0, 0.36, f + 0.03, W - 0.1, 0.3, 0.12).box(0, 0.36, b - 0.03, W - 0.1, 0.2, 0.12).box(0, 0.7, f + 0.005, 1.0, 0.16, 0.03); g.box(0, H - 1.05, b - 0.004, W - 0.6, 0.55, 0.03);
  lamps(kit, W, f + 0.015, b - 0.02, 0.8); axle(kit, W + 0.06, f - 1.0, 0.35); axle(kit, W + 0.06, b + 1.05, 0.35);
  if (look.beacon) { p.colour('#d8dbde').box(0, H, f - 2.0, 1.3, 0.06, 0.32); kit.get('glow').colour(look.beacon, 1.3).box(-0.42, H + 0.06, f - 2.0, 0.42, 0.12, 0.24).box(0.42, H + 0.06, f - 2.0, 0.42, 0.12, 0.24); }
  if (look.dish) { kit.get('metal').colour('#c9cdd0').cylinder(0, H, b + 1.3, 0.3, 0.24, 0.35, 10); const m = kit.get('paint').colour('#eceae4'), c: V3 = [0, H + 1.05, b + 1.2]; for (let i = 0; i < 16; i++) { const a = (i / 16) * 6.2832, d = ((i + 1) / 16) * 6.2832, q = (t: number): V3 => [Math.cos(t) * 0.95, c[1] + Math.sin(t) * 0.62 + 0.3, c[2] - 0.35 + Math.sin(t) * 0.7]; face(m, c, q(a), q(d), c, [0, 0.8, -1]); face(m, c, q(a), q(d), c, [0, -0.8, 1]); } kit.get('metal').bar([0, H + 0.3, b + 1.3], c, 0.06, 6).bar(c, [0, H + 1.7, b + 0.5], 0.025, 4); }
  if (look.awning) { const x = W / 2, z0 = b + 0.4, z1 = f - 2.3, w = p.colour(look.awning); face(w, [x, H - 0.12, z0], [x, H - 0.12, z1], [x + 2.3, H - 0.5, z1], [x + 2.3, H - 0.5, z0], [0, 1, 0]); face(w.colour(look.awning, 0.6), [x, H - 0.14, z0], [x, H - 0.14, z1], [x + 2.3, H - 0.52, z1], [x + 2.3, H - 0.52, z0], [0, -1, 0]); for (const z of [z0, z1]) kit.get('metal').colour('#c9cdd0').bar([x + 2.25, 0, z], [x + 2.25, H - 0.5, z], 0.025, 5); }
}

/** Race transporter backed up with its tail at -z: a tractor and a tall trailer with side lockers. */
export function transporter(kit: Kit, colour: string, trim: string): void {
  const p = kit.get('paint'), g = kit.get('glass'), metal = kit.get('metal'), W = 2.5;
  p.colour(colour); profile(p, [[-8.3, 1.05], [-8.3, 3.86], [-8.18, 3.98], [4.6, 3.98], [4.85, 3.8], [4.85, 1.05]], W, 0.05);
  p.colour('#17181b').box(0, 0.55, -1.7, 1.0, 0.5, 13).colour('#c9ccce').box(0, 0.42, -2.0, W - 0.06, 0.64, 7.4, 0.75, 1); p.colour(trim).box(0, 1.08, -1.7, W + 0.012, 0.1, 13.05);
  for (let q = 0; q < 6; q++) for (const e of [-1, 1]) { p.colour('#2b2d31').box(e * (W / 2 - 0.028), 0.46, -5.1 + q * 1.24, 0.01, 0.54, 0.02); metal.colour('#d8dbdd').box(e * (W / 2 - 0.02), 0.9, -4.5 + q * 1.24, 0.03, 0.05, 0.2); }
  for (const e of [-1, 1]) { p.colour('#1d1f22').box(e * (W / 2 + 0.004), 1.2, 3.6, 0.01, 2.0, 0.02).box(e * (W / 2 + 0.004), 1.2, 2.75, 0.01, 2.0, 0.02); g.colour('#1b242b').box(e * (W / 2 + 0.004), 2.45, 1.0, 0.012, 0.6, 2.2); p.colour('#a3160d').box(e * 0.95, 1.12, -8.33, 0.4, 0.14, 0.03); kit.get('glow').colour('#c98a2a', 0.5); }
  metal.colour('#a9afb4').box(0, 1.1, -8.34, W - 0.2, 2.75, 0.04); p.colour('#2b2d31').box(0, 1.15, -8.37, 0.03, 2.7, 0.02); // tail lift
  for (const z of [-6.9, -5.75, -4.6]) axle(kit, W, z, 0.5, 12);
  // Tractor: cab over the engine, air deflector on the roof.
  p.colour(colour); profile(p, [[5.55, 0.75], [5.55, 3.1], [5.75, 3.35], [7.2, 3.3], [7.5, 2.7], [7.72, 1.6], [7.72, 0.45], [6.2, 0.45]], W - 0.04, 0.08); profile(p, [[5.55, 3.3], [5.6, 3.95], [6.0, 3.85], [7.0, 3.32]], W - 0.3, 0.06);
  g.colour('#182026'); face(g, [-1.06, 2.0, 7.66], [1.06, 2.0, 7.66], [1.02, 2.95, 7.41], [-1.02, 2.95, 7.41], [0, 0.2, 1]); for (const e of [-1, 1]) { const x = e * (W / 2 - 0.012); face(g, [x, 1.95, 7.35], [x, 1.95, 6.35], [x, 2.8, 6.35], [x, 2.8, 7.15], [e, 0, 0]); p.colour('#141518').box(x + e * 0.2, 2.0, 7.45, 0.12, 0.7, 0.24).box(e * (W / 2 - 0.2), 0.5, 6.5, 0.42, 0.42, 0.7); }
  p.colour('#1a1c1f').box(0, 0.4, 7.7, W - 0.1, 0.5, 0.16).box(0, 1.1, 7.735, 1.7, 0.62, 0.03).box(0, 0.5, 5.2, 0.9, 0.35, 2.0); for (const e of [-1, 1]) p.colour('#eef1f2').box(e * 0.98, 0.62, 7.79, 0.36, 0.2, 0.03); axle(kit, W, 6.75, 0.5); axle(kit, W, 4.1, 0.5);
  metal.colour('#b9bec2').cylinder(1.0, 0.7, 5.35, 0.09, 0.09, 3.0, 8); for (const x of [0.6, 0.9]) metal.colour('#1c1d20').bar([x, 1.6, 5.5], [x - 0.2, 1.3, 4.9], 0.025, 4);
}

/** Telescopic handler, as used to lift broken cars over the barrier. */
export function telehandler(kit: Kit, colour = '#d9a216'): void {
  const p = kit.get('paint'), m = kit.get('metal'); p.colour(colour); profile(p, [[-2.3, 0.75], [-2.4, 1.5], [-1.4, 1.75], [0.4, 1.4], [2.0, 1.1], [2.1, 0.7]], 1.3, 0.06); p.colour('#1b1c1f').box(0, 0.5, 0, 1.0, 0.4, 4.0);
  p.colour(colour).box(0.78, 0.85, -0.9, 0.55, 0.75, 1.5); p.colour('#202226').box(-0.62, 1.3, 0.2, 0.95, 0.5, 1.4); kit.get('glass').colour('#3a4a52').box(-0.62, 1.8, 0.2, 0.9, 0.95, 1.3); p.colour('#202226').box(-0.62, 2.75, 0.2, 1.02, 0.08, 1.45); for (const x of [-1.08, -0.16]) for (const z of [-0.46, 0.86]) p.box(x, 1.75, z, 0.06, 1.02, 0.06);
  p.colour(colour).bar([0.3, 1.75, -2.1], [0.3, 2.9, 2.2], 0.17, 6); m.colour('#c9cdd0').bar([0.3, 2.85, 2.0], [0.3, 3.3, 3.7], 0.12, 6); p.colour('#1b1c1f').box(0.3, 3.0, 3.75, 0.9, 0.5, 0.12); m.colour('#8d949a').bar([0.05, 3.0, 3.8], [0.05, 3.0, 5.0], 0.05, 4).bar([0.55, 3.0, 3.8], [0.55, 3.0, 5.0], 0.05, 4).bar([0.3, 3.0, 4.6], [0.3, 1.9, 4.6], 0.012, 4); p.colour('#c33a1e').box(0.3, 1.8, 4.6, 0.12, 0.16, 0.06);
  for (const z of [-1.55, 1.5]) axle(kit, 2.35, z, 0.62, 12); kit.get('glow').colour('#ff9a1f', 1.2).cylinder(-0.62, 2.83, -0.3, 0.09, 0.09, 0.16, 8); p.colour('#1b1c1f'); for (let q = 0; q < 6; q++) p.colour(q % 2 ? '#e8e4da' : '#b3260f').box(-0.5 + q * 0.2, 0.8, -2.43, 0.2, 0.2, 0.03);
}

/** Flat bed recovery lorry with its winch and ramps. */
export function recovery(kit: Kit, colour = '#e2560f'): void {
  const p = kit.get('paint'), g = kit.get('glass'), m = kit.get('metal'), W = 2.3; p.colour(colour); profile(p, [[1.7, 0.65], [1.7, 2.35], [1.85, 2.48], [3.0, 2.44], [3.45, 1.55], [3.75, 1.45], [3.8, 0.5], [2.4, 0.5]], W, 0.07);
  g.colour('#1a2228'); face(g, [-0.98, 1.6, 3.46], [0.98, 1.6, 3.46], [0.95, 2.36, 3.07], [-0.95, 2.36, 3.07], [0, 0.4, 1]); for (const e of [-1, 1]) { const x = e * (W / 2 + 0.006); face(g, [x, 1.55, 3.2], [x, 1.55, 2.15], [x, 2.25, 2.15], [x, 2.25, 2.9], [e, 0, 0]); p.colour('#1b1c1f').box(x + e * 0.14, 1.6, 3.2, 0.12, 0.42, 0.16); }
  p.colour('#26282c').box(0, 0.55, -1.0, 1.0, 0.35, 6.4); m.colour('#9ba1a6').box(0, 0.98, -1.2, W, 0.12, 5.7); p.colour('#c9a42e').box(0, 1.1, 1.55, W, 0.75, 0.08); for (const e of [-1, 1]) { p.colour(colour).box(e * (W / 2 - 0.05), 1.02, -1.2, 0.08, 0.2, 5.7); m.colour('#878d92').box(e * 0.7, 1.12, -3.6, 0.45, 0.05, 0.9); p.colour('#c9ccce').box(e * 0.8, 0.55, -0.4, 0.5, 0.42, 1.5); }
  m.colour('#6d7379').cylinder(0, 1.1, 1.2, 0.18, 0.18, 0.3, 8); p.colour('#1a1c1f').box(0, 0.42, 3.8, W - 0.1, 0.34, 0.12); lamps(kit, W, 3.86, -4.08, 0.78); axle(kit, W, 2.8, 0.42); axle(kit, W, -2.2, 0.42); axle(kit, W, -3.1, 0.42);
  p.colour('#d8dbde').box(0, 2.48, 2.3, 1.4, 0.05, 0.3); kit.get('glow').colour('#ff9a1f', 1.3).box(-0.45, 2.53, 2.3, 0.45, 0.13, 0.24).box(0.45, 2.53, 2.3, 0.45, 0.13, 0.24);
}

/** Electric buggy for staff. */
export function buggy(kit: Kit, colour: string): void {
  const p = kit.get('paint'); p.colour(colour); profile(p, [[-1.25, 0.35], [-1.25, 0.8], [-0.2, 0.62], [0.55, 0.45], [0.9, 0.95], [1.2, 0.75], [1.25, 0.35]], 1.15, 0.05); p.colour('#e3ddcf').box(0, 0.72, -0.45, 1.05, 0.14, 0.5).box(0, 0.86, -0.72, 1.05, 0.45, 0.12).colour('#e9e6df').box(0, 1.85, -0.25, 1.25, 0.06, 1.9); for (const x of [-0.55, 0.55]) for (const z of [-1.1, 0.62]) kit.get('metal').colour('#24262a').bar([x, 0.7, z], [x, 1.86, z * 0.92], 0.022, 4);
  axle(kit, 1.25, 0.82, 0.23, 9); axle(kit, 1.25, -0.85, 0.23, 9);
}

/** Forklift with its mast up a little. */
export function forklift(kit: Kit, colour: string): void {
  const p = kit.get('paint'), m = kit.get('metal'); p.colour(colour); profile(p, [[-1.1, 0.25], [-1.15, 1.1], [-0.4, 1.15], [0.5, 0.6], [0.9, 0.55], [0.9, 0.25]], 1.1, 0.06); p.colour('#1b1c1f').box(0, 0.75, -0.1, 0.5, 0.16, 0.5).box(0, 0.85, -0.35, 0.5, 0.5, 0.1).box(0, 2.05, -0.1, 1.05, 0.05, 1.2); for (const x of [-0.5, 0.5]) { p.bar([x, 1.1, -0.65], [x, 2.05, -0.6], 0.03, 4).bar([x, 0.6, 0.7], [x, 2.05, 0.45], 0.03, 4); m.colour('#33363b').box(x * 0.7, 0.1, 1.0, 0.1, 2.2, 0.12); m.colour('#9aa0a5').box(x * 0.55, 0.35, 1.65, 0.11, 0.05, 1.15); }
  axle(kit, 1.2, 0.62, 0.27, 9); axle(kit, 1.1, -0.75, 0.23, 9);
}

/** Touring caravan. */
export function caravan(kit: Kit, stripe: string): void {
  const p = kit.get('paint'); p.colour('#e6e3da'); profile(p, [[-2.5, 0.6], [-2.6, 1.5], [-2.35, 2.45], [-1.9, 2.6], [1.9, 2.6], [2.35, 2.35], [2.6, 1.4], [2.5, 0.6]], 2.2, 0.1); p.colour(stripe).box(0, 1.02, 0, 2.215, 0.16, 4.6); const g = kit.get('glass').colour('#26323a'); for (const e of [-1, 1]) g.box(e * 1.104, 1.4, -0.9, 0.012, 0.65, 1.5).box(e * 1.104, 1.4, 1.2, 0.012, 0.65, 0.8); g.box(0, 1.45, 2.5, 1.6, 0.62, 0.1);
  p.colour('#d2cec2').box(1.11, 0.62, 0.35, 0.014, 1.8, 0.68); kit.get('metal').colour('#8b9095').bar([-0.5, 0.55, 2.5], [0, 0.5, 3.6], 0.04, 4).bar([0.5, 0.55, 2.5], [0, 0.5, 3.6], 0.04, 4).cylinder(0, 0, 3.4, 0.04, 0.04, 0.5, 5); axle(kit, 2.2, -0.1, 0.32); p.colour('#d9d6cd'); disc(p, 0.3, 2.615, 0, 'z', 1, 0.01, 4);
}
