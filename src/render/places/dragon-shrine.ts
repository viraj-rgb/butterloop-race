import { Group, type Matrix4 } from 'three';
import { mulberry32 } from '../../core/math.ts';
import type { Terrain } from '../../core/terrain.ts';
import { INK, Kit, type KitMaterials } from '../kit.ts';
import type { Layout, Spot } from '../layout.ts';
import type { QualityProfile } from '../quality.ts';
import { faceOut, inside, pose, type V3 } from './docks-chunks.ts';
import { ExtraParts } from './dragon-cloth.ts';
import { signQuad } from './dragon-house.ts';
import { paperLantern, stoneLantern } from './dragon-lantern.ts';
import { onlookers } from './dragon-people.ts';
import { bench, choose, cloth, sacredRope } from './dragon-props.ts';
import { SIGN_CELLS } from './dragon-signs.ts';

/** The shrine in the hairpin: gates over the road, hall, pagoda, forecourt and the people who climbed up to it. */

const SHADOW = { shadow: true };

/** Gate over the road: two leaning pillars, tie beam with wedges and a swept double lintel. */
export function gate(kit: Kit, half: number, tall: number, big = 1, ex?: ExtraParts): void {
  const p = kit.get('paint'), st = kit.get('stone'), moss = kit.get('plaster'), lean = 0.35 * big, yTie = tall * 0.76;
  for (const x of [-1, 1]) {
    st.colour('#8f8b80').box(x * half, -0.7, 0, 1.5 * big, 0.85, 1.5 * big, 0.6, 1).colour('#9a968b').cylinder(x * half, 0.15, 0, 0.64 * big, 0.55 * big, 0.36, 16); moss.colour('#55632f').sphere(x * half + 0.45 * big, 0.14, 0.42 * big, 0.2 * big, 6, 0.35).sphere(x * half - 0.4 * big, 0.14, 0.5 * big, 0.15 * big, 6, 0.35);
    p.colour(INK.dark).cylinder(x * half, 0.48, 0, 0.45 * big, 0.43 * big, 0.62, 18).colour(INK.vermilionDark).cylinder(x * half, 1.10, 0, 0.415 * big, 0.405 * big, 0.06, 18); p.colour(INK.vermilion).bar([x * half, 0.9, 0], [x * (half - lean), tall, 0], 0.36 * big, 18);
    // Collar under the lintel, wedges driven in beside the pillar.
    const xt = x * (half - lean * 0.76); p.colour(INK.dark).cylinder(x * (half - lean), tall - 0.24 * big, 0, 0.40 * big, 0.47 * big, 0.18 * big, 16); for (const s of [-1, 1]) p.colour(INK.vermilionDark).box(xt + s * 0.42 * big, yTie + 0.46 * big, 0, 0.26 * big, 0.17 * big, 0.2 * big, 0.8, 1).box(xt + s * 0.42 * big, yTie - 0.15 * big, 0, 0.22 * big, 0.15 * big, 0.2 * big, 0.6, 0.8);
  }
  p.colour(INK.vermilion).box(0, yTie, 0, half * 2 + 1.5 * big, 0.46 * big, 0.32 * big, 0.8, 1); for (const x of [-1, 1]) p.colour('#1c1512').box(x * (half + 0.76 * big), yTie - 0.02, 0, 0.05, 0.5 * big, 0.36 * big);
  p.colour(INK.vermilion).box(0, yTie + 0.46 * big, 0, 0.42 * big, tall * 0.24 - 0.46 * big, 0.28 * big);
  const n = 14, W = half + 2.0 * big, y = (u: number) => tall + 0.75 * big * Math.pow(Math.abs(u), 2.4);
  for (let i = 0; i < n; i++) {
    const u0 = (i / n) * 2 - 1, u1 = ((i + 1) / n) * 2 - 1, slab = (lo: number, hi: number, d: number, c: string, over = 0) => {
      p.colour(c); const a = u0 * (W + over), b = u1 * (W + over), y0 = y(u0), y1 = y(u1), cut = 0.12 * big;
      const A0 = i === 0 ? a + cut : a, B0 = i === n - 1 ? b - cut : b;
      p.quad([A0, y0 + lo, d], [B0, y1 + lo, d], [b, y1 + hi, d], [a, y0 + hi, d], 0.85, 1).quad([B0, y1 + lo, -d], [A0, y0 + lo, -d], [a, y0 + hi, -d], [b, y1 + hi, -d], 0.85, 1).quad([a, y0 + hi, d], [b, y1 + hi, d], [b, y1 + hi, -d], [a, y0 + hi, -d]).quad([A0, y0 + lo, -d], [B0, y1 + lo, -d], [B0, y1 + lo, d], [A0, y0 + lo, d], 0.5, 0.5);
      if (i === 0) p.quad([A0, y0 + lo, -d], [A0, y0 + lo, d], [a, y0 + hi, d], [a, y0 + hi, -d]); if (i === n - 1) p.quad([B0, y1 + lo, d], [B0, y1 + lo, -d], [b, y1 + hi, -d], [b, y1 + hi, d]);
    };
    slab(-0.05, 0.40 * big, 0.28 * big, INK.vermilion); slab(0.40 * big, 0.62 * big, 0.36 * big, INK.vermilionDark, 0.12); slab(0.62 * big, 0.72 * big, 0.50 * big, INK.dark, 0.24);
  }
  // Tablet in its frame, tipped forward to be read.
  for (const s of [-1, 1]) inside(kit, pose(0, yTie + 0.52 * big, s * 0.19 * big, s < 0 ? Math.PI : 0), () => { p.colour(INK.dark).box(0, 0, 0, 1.1 * big, 1.3 * big, 0.1).colour(INK.gold); for (const e of [-1, 1]) p.box(e * 0.5 * big, 0.04, 0.03, 0.07 * big, 1.22 * big, 0.12).box(0, 0.04 + (e + 1) * 0.58 * big, 0.03, 1.04 * big, 0.07 * big, 0.12); p.colour('#2b1a10').box(0, 0.1, 0.045, 0.9 * big, 1.1 * big, 0.04).colour(INK.gold); for (const [px, py, w, h] of [[0, 0.95, 0.5, 0.05], [0, 0.72, 0.62, 0.05], [0, 0.55, 0.07, 0.42], [-0.18, 0.42, 0.06, 0.22], [0.18, 0.42, 0.06, 0.22], [0, 0.26, 0.6, 0.05]] as const) p.box(px * big, py * big, 0.07, w * big, h * big, 0.02); });
  if (ex && big > 1.1) sacredRope(kit, ex, [-half + 0.6, yTie - 0.12, 0.1], [half - 0.6, yTie - 0.12, 0.1], 0.55, 0.11, 7);
}

/** Five stacked roofs that shrink upwards, with a gilded finial. */
function pagoda(kit: Kit, fine: boolean): void {
  const st = kit.get('stone'), p = kit.get('paint'), w = kit.get('wood'), t = kit.get('tile'), pl = kit.get('plaster');
  st.colour('#98948a').box(0, -3, 0, 13, 3.7, 13, 0.7, 1).colour('#a8a499').box(0, 0.7, 0, 11.6, 0.35, 11.6);
  for (let i = 0; i < 6; i++) st.colour('#a29e93').box(0, 0.08 + i * 0.16, 7.4 - i * 0.16, 3.2, 0.16, 0.7);
  let y = 1.05;
  for (let k = 0; k < 5; k++) {
    const s = 7.2 - k * 0.82, h = k === 0 ? 3.3 : 2.35;
    pl.colour(INK.plaster).box(0, y, 0, s - 0.5, h, s - 0.5, 0.75, 0.9);
    for (let i = 0; i <= 3; i++) for (const e of [-1, 1]) { const q = (i / 3 - 0.5) * (s - 0.35); p.colour(INK.vermilion).box(q, y, (e * (s - 0.35)) / 2, 0.26, h, 0.26, 0.8, 1).box((e * (s - 0.35)) / 2, y, q, 0.26, h, 0.26, 0.8, 1); }
    for (const [dx, dz] of [[0, 1], [0, -1], [1, 0], [-1, 0]] as const) { const c = (s - 0.42) / 2; w.colour(INK.timberDark).box(dx * c, y + 0.15, dz * c, dx ? 0.1 : s * 0.27, h - 0.85, dz ? 0.1 : s * 0.27); if (k % 2 === 0) kit.get('glow').colour('#ffb765', 1.7).box(dx * (c + 0.03) + (dz ? s * 0.33 : 0), y + 0.6, dz * (c + 0.03) + (dx ? s * 0.33 : 0), dx ? 0.05 : 0.62, h - 1.5, dz ? 0.05 : 0.62); }
    // Brackets and rail.
    p.colour(INK.vermilionDark).box(0, y + h - 0.45, 0, s + 0.5, 0.2, s + 0.5).colour(INK.vermilion).box(0, y + h - 0.24, 0, s + 1.3, 0.2, s + 1.3);
    if (k > 0) for (const e of [-1, 1]) { const r = (s + 0.55) / 2; p.colour(INK.vermilion).bar([-r, y + 0.55, e * r], [r, y + 0.55, e * r], 0.05).bar([e * r, y + 0.55, -r], [e * r, y + 0.55, r], 0.05); for (let q = 0; q <= 6; q++) { const o = (q / 3 - 1) * r; p.bar([o, y, e * r], [o, y + 0.55, e * r], 0.035, 4).bar([e * r, y, o], [e * r, y + 0.55, o], 0.035, 4); } }
    const eave = s + 5.0;
    // Stepped bracket blocks carry the eaves over every pillar.
    if (fine) for (let i = 0; i <= 3; i++) for (const e of [-1, 1]) for (let j = 0; j < 3; j++) { const q = (i / 3 - 0.5) * (s - 0.35), o = (e * (s - 0.1 + j * 0.55)) / 2, yy = y + h - 0.62 + j * 0.17; p.colour(j % 2 ? INK.vermilionDark : INK.vermilion).box(q, yy, o, 0.34 + j * 0.2, 0.13, 0.3).box(o, yy, q, 0.3, 0.13, 0.34 + j * 0.2); }
    for (let q = 0; q < 26; q++) { const o = (q / 25 - 0.5) * (eave - 1); for (const e of [-1, 1]) { w.colour('#8c4a2c').box(o, y + h - 0.02, e * (s / 2 + 1.1), 0.1, 0.13, 2.4, 0.6, 0.6).box(e * (s / 2 + 1.1), y + h - 0.02, o, 2.4, 0.13, 0.1, 0.6, 0.6); } }
    t.colour(INK.slate).roof(0, y + h + 0.12, 0, eave, eave, k === 4 ? 3.0 : 1.75, k === 4 ? 0.4 : (s - 1.3) , 0.62, 0.2, 10);
    for (const ex of [-1, 1]) for (const ez of [-1, 1]) { const c = eave / 2 - 0.15; p.colour(INK.gold).cylinder(ex * c, y + h + 0.05, ez * c, 0.12, 0.05, 0.36, 6); if (k % 2 === 0) paperLantern(kit, ex * (c - 0.25), y + h + 0.05, ez * (c - 0.25), 0.2); }
    y += h + (k === 4 ? 2.9 : 1.05);
  }
  const moss = pl; moss.colour('#54622f'); for (let i = 0; i < 14; i++) { const a = i * 2.4, e = 6.5 - (i % 3) * 0.2; moss.sphere(Math.max(-e, Math.min(e, Math.cos(a) * 9)), 0.68, Math.max(-e, Math.min(e, Math.sin(a) * 9)), 0.3 + 0.12 * (i % 3), 6, 0.25); }
  p.colour(INK.gold).cylinder(0, y, 0, 0.5, 0.36, 0.5, 10).cylinder(0, y + 0.4, 0, 0.1, 0.07, 5.2, 8);
  for (let i = 0; i < 9; i++) p.cylinder(0, y + 1.1 + i * 0.36, 0, 0.52 - i * 0.035, 0.52 - i * 0.035, 0.07, 12);
  p.sphere(0, y + 5.4, 0, 0.24, 8, 1.4);
}


/** Lattice door, a warm room behind it. */
function lattice(kit: Kit, x: number, y: number, z: number, w: number, h: number, open: boolean): void {
  const wood = kit.get('wood'), g = kit.get('glow'); wood.colour(INK.timberDark).box(x, y, z, w, 0.12, 0.12).box(x, y + h - 0.1, z, w, 0.12, 0.12); for (const s of [-1, 1]) wood.box(x + s * (w / 2 - 0.05), y, z, 0.1, h, 0.12);
  faceOut(g.colour('#b5783c', open ? 0.55 : 0.9), [x - w / 2 + 0.1, y + 0.1, z - (open ? 1.6 : 0.05)], [w - 0.2, 0, 0], [0, h - 0.2, 0], [0, 0, 1], 0.8, 1.3); if (open) { faceOut(g.colour('#6d4526', 0.5), [x - w / 2 + 0.1, y + 0.1, z - 1.6], [w - 0.2, 0, 0], [0, 0, 1.6], [0, 1, 0]); return; }
  wood.colour('#5b3b26').box(x, y + 0.12, z - 0.01, w - 0.2, h * 0.3, 0.07); for (let i = 1; i < 8; i++) wood.box(x - w / 2 + (w * i) / 8, y + h * 0.36, z, 0.035, h * 0.6, 0.05); for (let i = 0; i < 5; i++) wood.box(x, y + h * (0.42 + i * 0.12), z, w - 0.2, 0.035, 0.05);
}

/** Main hall on its podium: veranda, bracketed eaves, a porch roof over the steps, bell rope and offering box. */
function hall(kit: Kit, ex: ExtraParts, fine: boolean): void {
  const st = kit.get('stone'), w = kit.get('wood'), p = kit.get('paint'), t = kit.get('tile'), pl = kit.get('plaster'), m = kit.get('metal'), g = kit.get('glow'), yf = 1.55;
  st.colour('#8d897e').box(0, -3, 0, 15.4, 3.45, 11.4, 0.6, 1).colour('#a5a196').box(0, 0.45, 0, 15.8, 0.16, 11.8); for (let i = 0; i < 9; i++) st.colour('#77736a').box(-7.72, -2.5, -4.8 + i * 1.2, 0.03, 2.9, 0.05).box(7.72, -2.5, -4.8 + i * 1.2, 0.03, 2.9, 0.05);
  // Raised floor on short posts, planked veranda with a rail.
  for (let i = 0; i <= 6; i++) for (const z of [-4.2, 4.2]) { st.colour('#8a867c').cylinder(-6 + i * 2, 0.6, z, 0.26, 0.2, 0.12, 8); w.colour(INK.timberDark).box(-6 + i * 2, 0.7, z, 0.24, 0.75, 0.24, 0.6, 0.9); } w.colour('#2a1b12').box(0, 0.62, 0, 11.6, 0.8, 7.8, 0.4, 0.5); w.colour('#8a5d3b').box(0, yf - 0.12, 0, 13.2, 0.14, 9.4, 0.7, 1); for (let i = 0; i < (fine ? 44 : 0); i++) w.colour('#5e3d27').box(-6.5 + i * 0.3, yf + 0.021, 3.7, 0.014, 0.003, 1.9);
  for (const s of [-1, 1]) { const x = s * 6.45; p.colour(INK.vermilion).bar([x, yf + 0.85, -4.5], [x, yf + 0.85, 4.5], 0.055, 6).bar([x, yf + 0.5, -4.5], [x, yf + 0.5, 4.5], 0.035, 5).bar([x, yf + 0.85, 4.55], [s * 2.2, yf + 0.85, 4.55], 0.055, 6).bar([x, yf + 0.5, 4.55], [s * 2.2, yf + 0.5, 4.55], 0.035, 5); for (const [a, b] of [[x, 4.55], [s * 4.3, 4.55], [s * 2.2, 4.55], [x, 1.5], [x, -1.5], [x, -4.5]] as const) { p.colour(INK.vermilion).box(a, yf, b, 0.14, 0.95, 0.14); p.colour(INK.gold).cylinder(a, yf + 0.95, b, 0.09, 0.07, 0.08, 8).sphere(a, yf + 1.1, b, 0.085, 7, 1.35); } }
  // Body: white panels in a red frame, five bays of doors across the front.
  const H = 3.2, bw = 10.6, z0 = 2.55; pl.colour(INK.plaster).box(0, yf, -0.6, bw - 0.2, H, 6.1, 0.72, 0.92); for (let i = 0; i <= 5; i++) { const x = -bw / 2 + (bw * i) / 5; p.colour(INK.vermilion).cylinder(x, yf, z0, 0.19, 0.185, H, 12, false).cylinder(x, yf, -3.7, 0.19, 0.185, H, 10, false); p.colour(INK.gold).cylinder(x, yf + 0.02, z0, 0.205, 0.205, 0.1, 12, false); } for (const s of [-1, 1]) for (let i = 1; i < 3; i++) p.colour(INK.vermilion).box(s * (bw / 2 - 0.06), yf, z0 - i * 2.08, 0.26, H, 0.26);
  for (let i = 0; i < 5; i++) { const x = -bw / 2 + (bw * (i + 0.5)) / 5; if (i !== 2) lattice(kit, x, yf + 0.05, z0 + 0.0, 1.74, 2.45, false); }
  // Middle bay stands open: altar, mirror, candles.
  g.colour('#c98a45', 0.7).box(0, yf + 0.06, z0 - 0.1, 1.7, 2.4, 0.04).colour('#5a2c12', 0.6).box(0, yf + 0.06, z0 - 0.05, 1.25, 0.8, 0.05).colour('#ffd98f', 1.8).cylinder(0, yf + 1.0, z0 - 0.02, 0.2, 0.2, 0.4, 14).colour('#ffcf80', 3.2); for (const s of [-1, 1]) g.box(s * 0.48, yf + 0.9, z0 - 0.02, 0.05, 0.22, 0.05); for (const s of [-1, 1]) w.colour(INK.timberDark).box(s * 0.86, yf, z0, 0.1, 2.5, 0.12);
  p.colour(INK.vermilionDark).box(0, yf + 2.5, z0 + 0.02, bw + 0.3, 0.2, 0.24).colour(INK.vermilion).box(0, yf + H - 0.12, -0.6, bw + 0.9, 0.26, 7.2); for (let i = 0; i <= 5; i++) for (let j = 0; j < 3; j++) { const x = -bw / 2 + (bw * i) / 5; p.colour(j % 2 ? '#e8dcc0' : INK.vermilionDark).box(x, yf + H - 0.42 + j * 0.15, z0 + 0.22 + j * 0.24, 0.4 + j * 0.16, 0.13, 0.3); }
  const ye = yf + H + 0.18; w.colour('#8a5a38').box(0, ye - 0.02, -0.4, 15.6, 0.08, 11.6, 0.5, 0.6); const every = fine ? 0.42 : 1.26; for (let x = -7.6; x <= 7.6; x += every) for (const s of [-1, 1]) { w.colour('#a0623a').box(x, ye - 0.14, -0.4 + s * 4.9, 0.11, 0.13, 2.6, 0.7, 0.7); p.colour('#e8c878').box(x, ye - 0.145, -0.4 + s * 6.21, 0.12, 0.14, 0.02); } for (let z = -5.4; z <= 4.6; z += every) for (const s of [-1, 1]) w.colour('#a0623a').box(s * 6.9, ye - 0.14, z, 2.2, 0.13, 0.11, 0.7, 0.7);
  t.colour(INK.slateBlue).roof(0, ye + 0.16, -0.4, 17.6, 13.4, 4.4, 9, 0.95, 0.26, 14); t.colour('#343b42').box(0, ye + 4.35, -0.4, 9.8, 0.5, 0.62); for (let i = 0; i < 5; i++) w.colour('#7d5a3c').bar([-3.4 + i * 1.7, ye + 4.98, -1.15], [-3.4 + i * 1.7, ye + 4.98, 0.35], 0.16, 8); for (const x of [-1, 1]) { for (const s of [-1, 1]) w.colour('#6b4a30').bar([x * 4.75, ye + 4.2, -0.4 - s * 0.7], [x * 4.75, ye + 6.3, -0.4 + s * 1.0], 0.09, 5); p.colour(INK.gold).box(x * 4.95, ye + 4.35, -0.4, 0.06, 0.55, 0.68); }
  // Porch: two free pillars and a lower roof carried out over the steps.
  const zp = 6.9; for (const s of [-1, 1]) { st.colour('#96928a').box(s * 2.05, -1.2, zp, 0.7, 1.6, 0.7); p.colour(INK.vermilion).box(s * 2.05, 0.4, zp, 0.34, 3.55, 0.34); p.colour(INK.gold).box(s * 2.05, 0.4, zp, 0.37, 0.2, 0.37); p.colour(INK.vermilionDark).box(s * 2.05, 3.55, zp, 0.8, 0.16, 0.36); p.colour(INK.vermilion).bar([s * 2.05, 3.7, zp], [s * 2.05, yf + H - 0.3, z0 + 0.2], 0.13, 6); } p.colour(INK.vermilion).box(0, 3.72, zp, 5.4, 0.3, 0.3); w.colour('#8a5a38').box(0, 4.04, zp - 0.6, 6.0, 0.08, 3.6, 0.5, 0.6); t.colour(INK.slateBlue).gable(0, 4.16, zp - 0.9, 6.6, 4.6, 1.25, 0.16); p.colour(INK.slate, 0.8).bar([-3.35, 5.46, zp - 0.9], [3.35, 5.46, zp - 0.9], 0.13, 7);
  sacredRope(kit, ex, [-1.85, 3.52, zp + 0.2], [1.85, 3.52, zp + 0.2], 0.36, 0.15, 4); p.colour(INK.gold).sphere(0, 3.3, zp - 0.9, 0.2, 10); for (let i = 0; i < 6; i++) pl.colour(i % 2 ? '#b3260f' : '#f0e8d6').bar([0.03 * Math.sin(i), 3.1 - i * 0.27, zp - 0.9], [0.03 * Math.sin(i + 1), 2.83 - i * 0.27, zp - 0.9], 0.055, 6);
  // Steps with cheek walls; the offering box at their head.
  const n = 10, run = 0.34, rise = 0.27; for (let i = 0; i < n; i++) st.colour(i % 2 ? '#a19d92' : '#a9a59a').box(0, yf - 0.12 - (i + 1) * rise, 4.75 + i * run + run / 2, 3.7, rise + (i === n - 1 ? 0.8 : 0.02), run + 0.02, 0.75, 1).box(0, yf - 0.12 - (i + 1) * rise - 0.9, 4.75 + i * run + run / 2, 3.6, 0.92, run); void m;
  w.colour('#6b442a').box(0, yf, 4.15, 1.7, 0.62, 0.62, 0.7, 1); for (let i = 0; i < 7; i++) w.colour('#8a5d3b').box(-0.72 + i * 0.24, yf + 0.62, 4.15, 0.1, 0.05, 0.6); p.colour(INK.gold); for (const s of [-1, 1]) p.box(s * 0.82, yf, 4.47, 0.07, 0.64, 0.02);
  for (let i = 0; i < 6; i++) if (i !== 2 && i !== 3) paperLantern(kit, -5.3 + i * 2.12, ye - 0.1, 4.5, 0.32); for (const s of [-1, 1]) paperLantern(kit, s * 1.35, 3.72, zp + 0.05, 0.24, '#ffd08e');
  pl.colour('#54622f'); for (let i = 0; i < 16; i++) { const a = i * 2.4; pl.sphere(Math.max(-7.7, Math.min(7.7, Math.cos(a) * 11)), 0.6, Math.max(-5.7, Math.min(5.7, Math.sin(a) * 9)), 0.24 + 0.1 * (i % 3), 6, 0.25); }
}

/** Guardian beast of stone on its plinth, facing +z. */
function guardian(kit: Kit, side: number): void {
  const s = kit.get('stone'), pl = kit.get('plaster'); s.colour('#8f8b80').box(0, -0.6, 0, 0.95, 1.2, 1.35, 0.65, 1).colour('#9e9a8f').box(0, 0.6, 0, 1.08, 0.1, 1.48).box(0, 0.7, 0, 0.8, 0.12, 1.2);
  const c = '#a29e92'; s.colour(c).sphere(0, 1.12, -0.24, 0.33, 9, 0.95).bar([0, 1.15, -0.2], [0, 1.52, 0.18], 0.25, 9).sphere(0, 1.72, 0.26, 0.25, 9, 0.98).box(0, 1.56, 0.44, 0.24, 0.2, 0.2, 0.7, 1).colour('#5e5a52').box(0, 1.57, 0.5, 0.2, 0.05, 0.1).colour(c); for (const x of [-1, 1]) { s.bar([x * 0.15, 1.3, 0.28], [x * 0.17, 0.82, 0.38], 0.085, 7).box(x * 0.17, 0.8, 0.44, 0.17, 0.11, 0.26).sphere(x * 0.24, 0.95, -0.12, 0.19, 7).box(x * 0.24, 0.8, 0.08, 0.17, 0.1, 0.3).cylinder(x * 0.17, 1.88, 0.2, 0.07, 0.02, 0.14, 5); }
  for (let i = 0; i < 9; i++) { const a = -0.4 + (i / 8) * 3.94; s.sphere(Math.cos(a) * 0.27, 1.62 + Math.sin(a) * 0.24, 0.12, 0.1, 6); } s.bar([0, 1.0, -0.5], [side * 0.05, 1.55, -0.62], 0.12, 7).sphere(side * 0.05, 1.62, -0.6, 0.17, 7, 1.3); pl.colour('#55632f').sphere(0.1, 1.42, -0.18, 0.14, 6, 0.4).sphere(-0.38, 0.7, 0.4, 0.14, 6, 0.35).sphere(0.36, 0.72, -0.5, 0.16, 6, 0.35).colour('#a81d12').cylinder(0, 1.36, 0.2, 0.3, 0.2, 0.18, 10, false);
}

/** Water basin under its own little roof. */
function basin(kit: Kit): void {
  const s = kit.get('stone'), w = kit.get('wood'), g = kit.get('glass'); for (const x of [-1.2, 1.2]) for (const z of [-0.85, 0.85]) { s.colour('#8a867c').cylinder(x, -0.5, z, 0.2, 0.16, 0.6, 8); w.colour(INK.timber).box(x, 0.1, z, 0.15, 2.3, 0.15); } w.box(0, 2.3, 0.85, 3.0, 0.18, 0.13).box(0, 2.3, -0.85, 3.0, 0.18, 0.13).box(-1.2, 2.3, 0, 0.13, 0.18, 2.2).box(1.2, 2.3, 0, 0.13, 0.18, 2.2); kit.get('tile').colour(INK.slate).gable(0, 2.52, 0, 3.9, 3.0, 0.95, 0.12); kit.get('paint').colour(INK.slate, 0.8).bar([-2.0, 3.5, 0], [2.0, 3.5, 0], 0.09, 6);
  s.colour('#7d796f').box(0, -0.5, 0, 1.9, 1.2, 1.0, 0.6, 0.9); g.colour('#24343a').box(0, 0.67, 0, 1.6, 0.05, 0.7); for (const z of [-0.45, 0.45]) s.colour('#96928a').box(0, 0.7, z, 1.9, 0.08, 0.13); for (const x of [-0.9, 0.9]) s.box(x, 0.7, 0, 0.13, 0.08, 1.0); w.colour('#b09a5c').bar([-0.85, 0.86, 0], [0.85, 0.86, 0], 0.025, 5).bar([-1.2, 1.25, -0.5], [-0.45, 0.95, 0], 0.035, 6); for (let i = 0; i < 3; i++) w.colour('#c9a873').cylinder(-0.3 + i * 0.4, 0.88, 0.05, 0.05, 0.06, 0.09, 7, false).bar([-0.3 + i * 0.4, 0.93, 0.05], [-0.3 + i * 0.4, 0.95, 0.5], 0.012, 4); kit.get('plaster').colour('#55632f').sphere(0.8, 0.0, 0.5, 0.2, 6, 0.6).sphere(-0.7, 0.0, 0.52, 0.16, 6, 0.6);
}

/** Rack of wish boards. */
function wishes(kit: Kit, ex: ExtraParts, r: () => number): void {
  const w = kit.get('wood'); for (const x of [-1.5, 1.5]) w.colour(INK.timberDark).box(x, -0.4, 0, 0.13, 2.5, 0.13); w.box(0, 2.0, 0, 3.4, 0.1, 0.16); kit.get('tile').colour(INK.slate).gable(0, 2.16, 0, 3.7, 1.0, 0.34, 0.08); for (let k = 0; k < 3; k++) { w.colour(INK.timber).box(0, 0.62 + k * 0.48, 0, 3.0, 0.05, 0.06); for (let i = 0; i < 17; i++) { if (r() < 0.12) continue; const x = -1.36 + i * 0.17, tip = (r() - 0.5) * 0.03, z = 0.05 + (i % 3) * 0.012; w.colour(choose(['#d9b27a', '#cda46b', '#e2c08e'], r)).box(x, 0.36 + k * 0.48 + tip, z, 0.145, 0.17, 0.012).box(x, 0.53 + k * 0.48 + tip, z, 0.09, 0.03, 0.012); kit.get('paint').colour(r() < 0.5 ? '#3a2015' : '#a3200f').box(x, 0.41 + k * 0.48 + tip, z + 0.008, 0.06, 0.07, 0.004); } }
  signQuad(ex, 0, 1.72, 0.1, 0.9, 0.26, 0, SIGN_CELLS.board[2]!);
}

/** Stone path, small gate, beasts, lanterns, visitors: everything between the fence and the steps. Local frame of the hall. */
function forecourt(kit: Kit, ex: ExtraParts, ground: (x: number, z: number) => number, people: (x: number, z: number, yaw: number, y?: number) => void): void {
  const st = kit.get('stone'), r = mulberry32(515), hues = ['#a19d92', '#97938a', '#aba79b', '#8d897f'];
  for (let z = 8.4; z < 17.4; z += 0.62) for (let i = 0; i < 3; i++) { const x = -1.05 + i * 1.05 + (r() - 0.5) * 0.06; const y = ground(x, z); st.colour(choose(hues, r), 0.85 + r() * 0.2).box(x, y - 0.3, z, 0.98, 0.34 + r() * 0.03, 0.57); }
  for (const s of [-1, 1]) for (let z = 8.4; z < 17.4; z += 1.25) st.colour('#7f7b71').box(s * 1.75, ground(s * 1.75, z) - 0.3, z, 0.2, 0.42, 1.2);
  // Gate of plain stone at the foot of the path.
  inside(kit, pose(0, ground(0, 16.4), 16.4), () => { for (const s of [-1, 1]) st.colour('#a09c91').bar([s * 2.0, -0.4, 0], [s * 1.88, 3.7, 0], 0.17, 10).colour('#85817a').cylinder(s * 2.0, -0.4, 0, 0.36, 0.3, 0.55, 10); st.colour('#a09c91').box(0, 2.85, 0, 4.7, 0.24, 0.17).box(0, 3.6, 0, 5.2, 0.28, 0.3, 0.8, 1).box(0, 3.88, 0, 5.6, 0.14, 0.42); kit.get('plaster').colour('#55632f').sphere(-1.7, 4.03, 0, 0.3, 7, 0.3).sphere(1.1, 4.03, 0.05, 0.24, 7, 0.3); sacredRope(kit, ex, [-1.8, 2.8, 0.05], [1.8, 2.8, 0.05], 0.3, 0.075, 4); });
  for (const s of [-1, 1]) { inside(kit, pose(s * 3.0, ground(s * 3.0, 13.8) + 0.02, 13.8, -s * 0.25), () => guardian(kit, s)); for (const z of [9.6, 11.6, 15.4]) inside(kit, pose(s * 2.6, ground(s * 2.6, z), z), () => stoneLantern(kit, z + s)); }
  const at = (x: number, z: number, yaw: number, fn: () => void) => inside(kit, pose(x, ground(x, z), z, yaw), fn);
  at(-6.4, 11.2, 0.5, () => basin(kit)); const bx = 6.2, bz = 10.6, old = ex.sign.matrix, oc = ex.cloth.matrix, m = pose(bx, ground(bx, bz), bz, -0.45); ex.sign.matrix = old.clone().multiply(m); ex.cloth.matrix = oc.clone().multiply(m); at(bx, bz, -0.45, () => wishes(kit, ex, r)); ex.sign.matrix = old; ex.cloth.matrix = oc; at(9.6, 9.4, -0.5, () => bench(kit, 1.8));
  // Festival banners down both sides, and offerings of straw-wrapped barrels.
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { const x = s * 4.1, z = 9.0 + i * 3.0, y = ground(x, z); kit.get('wood').colour('#c9b98c').cylinder(x, y - 0.4, z, 0.03, 0.02, 4.4, 6).bar([x - 0.05, y + 3.8, z], [x + s * 0.75, y + 3.8, z], 0.014, 4); ex.cloth.colour(i % 2 ? '#efe7d4' : '#a3200f', 0.8); cloth(ex.cloth, [x + (s > 0 ? 0.04 : -0.74), y + 3.78, z], [x + (s > 0 ? 0.74 : -0.04), y + 3.78, z], 2.5, 3, 8, 0.04); }
  for (const [x, z, yaw] of [[-0.6, 9.9, Math.PI], [0.5, 9.7, Math.PI], [1.0, 12.6, Math.PI + 0.3], [-1.0, 14.9, 0.2], [0.2, 15.2, -0.2], [-5.0, 12.3, -2.4], [-7.2, 12.6, 2.8], [5.6, 11.9, 2.9], [6.6, 11.7, 3.4], [3.6, 16.6, 0.1], [4.5, 16.8, -0.2], [5.2, 16.5, 0.3], [-4.2, 16.7, 0], [-5.1, 16.5, 0.3]] as const) people(x, z, yaw);
  people(-0.5, 4.9, Math.PI, 1.42); people(0.45, 4.85, Math.PI - 0.1, 1.42);
}

export function buildShrine(terrain: Terrain, layout: Layout, mats: KitMaterials, quality: QualityProfile): Group {
  const group = new Group(), track = terrain.track, fine = quality.lod >= 0.7, face = (s: Spot) => s.yaw + (s.d > 0 ? -Math.PI / 2 : Math.PI / 2), visitors: Matrix4[] = [];
  const kit = new Kit(), ex = new ExtraParts(), P = layout.pagoda, h = layout.shrineHall, base = pose(h.x, h.y + 0.5, h.z, face(h));
  kit.at(pose(P.x, P.y + 0.4, P.z, face(P), 1.12), () => pagoda(kit, fine));
  const at3 = (x: number, z: number): V3 => { const e = base.elements; return [e[0]! * x + e[8]! * z + e[12]!, 0, e[2]! * x + e[10]! * z + e[14]!]; }, ground = (x: number, z: number): number => { const p = at3(x, z); return terrain.height(p[0], p[2]) - (h.y + 0.5); };
  ex.at(base, () => kit.at(base, () => { hall(kit, ex, fine); forecourt(kit, ex, ground, (x, z, yaw, y) => visitors.push(base.clone().multiply(pose(x, y ?? ground(x, z) + (Math.abs(x) < 1.7 ? 0.05 : 0), z, yaw, 0.92 + 0.12 * Math.abs(Math.sin(x * 7 + z)))))); }));
  group.add(kit.build(mats, SHADOW), ex.build(), onlookers(visitors));

  const gates = new Kit(), ropes = new ExtraParts();
  layout.gates.forEach((g, i) => { const half = Math.max(track.sample(track.wallL, g.s), track.sample(track.wallR, g.s)) + 1.0, end = i === 0 || i === 8, m = pose(g.x, g.y, g.z, g.yaw); ropes.at(m, () => gates.at(m, () => gate(gates, half, end ? 8.9 : 7.6, end ? 1.25 : 1, ropes))); });
  group.add(gates.build(mats, SHADOW), ropes.build());
  const posts = new Kit(); layout.lanternPosts.forEach((l, i) => posts.at(pose(l.x, l.y, l.z, l.yaw), () => stoneLantern(posts, i))); group.add(posts.build(mats, SHADOW));
  return group;
}
