import { Color, Matrix4, Vector3 } from 'three';
import { mulberry32 } from '../../core/math.ts';
import type { Terrain } from '../../core/terrain.ts';
import type { Track } from '../../core/track.ts';
import type { Kit } from '../kit.ts';
import { type Fleet, PAINTS, PARKED } from './ring-cars.ts';
import { type Cast, overalls, TEAMS } from './ring-cast.ts';
import type { FlagSpot } from './ring-flags.ts';
import { at, type Atlas, type Chunks, pad, printed, SPONSORS } from './ring-kit.ts';
import type { RingLayout } from './ring-layout.ts';
import { sideFrame } from './ring-pits.ts';
import { chest, cone, crowdBarrier, inside, planter, tyrePile } from './ring-props.ts';
import { buggy, forklift, transporter, van } from './ring-vehicles.ts';

/** The paddock behind the pits: transporters under awnings, the teams' motorhomes, and the generators and vans that keep it going. */

/** A round café table under a parasol, with two chairs. */
export function parasol(kit: Kit, x: number, y: number, z: number, colour: string, seed: number, open = true): void {
  const p = kit.get('paint'), m = kit.get('metal'); m.colour('#c9cdd0').cylinder(x, y, z, 0.03, 0.03, 2.5, 6); kit.get('concrete').colour('#8f8a80').cylinder(x, y, z, 0.28, 0.26, 0.08, 10); p.colour('#e6e2d8').cylinder(x, y + 0.72, z, 0.45, 0.45, 0.04, 14);
  if (open) for (let q = 0; q < 8; q++) { const a = (q / 8) * 6.2832 + seed, b = ((q + 1) / 8) * 6.2832 + seed, c = [x, y + 2.55, z] as [number, number, number], e = (t: number, h: number): [number, number, number] => [x + Math.cos(t) * 1.35, y + h, z + Math.sin(t) * 1.35]; p.colour(q % 2 ? colour : '#ece8de').quad(c, e(b, 2.12), e(a, 2.12), c).colour(colour, 0.5).quad(c, e(a, 2.1), e(b, 2.1), c); }
  for (let q = 0; q < 2; q++) { const a = seed * 2.3 + q * 3.1, cx = x + Math.cos(a) * 0.8, cz = z + Math.sin(a) * 0.8; p.colour('#2a2d31').box(cx, y + 0.43, cz, 0.42, 0.04, 0.42).box(cx + Math.cos(a) * 0.2, y + 0.45, cz + Math.sin(a) * 0.2, 0.36, 0.45, 0.05); for (const s of [-0.17, 0.17]) for (const t of [-0.17, 0.17]) m.colour('#7f858b').cylinder(cx + s, y, cz + t, 0.013, 0.013, 0.44, 4); }
}

export function buildPaddock(track: Track, terrain: Terrain, layout: RingLayout, chunks: Chunks, atlas: Atlas, cast: Cast, flags: FlagSpot[]): void {
  const P = layout.pits, mid = (P.from + P.to) / 2, len = P.to - P.from, m = sideFrame(track, mid, 1, P.wall, track.pointAt(mid, 0).y), c = new Vector3(0, 0, -50).applyMatrix4(m), kit = chunks.kit(c.x, c.z), sign = chunks.sign(c.x, c.z), rnd = mulberry32(31), v = new Vector3(), yaw = Math.atan2(m.elements[8]!, m.elements[10]!);
  const slot = (len / Math.floor(len / 12.2)) * 2, teams = Math.floor(len / slot); let y = 0;
  kit.at(m, () => {
    y = pad(terrain, kit.get('concrete'), m, -len / 2 - 6, -82, len / 2 + 6, -32, '#5f6163');
    const p = kit.get('paint'), flat = (x: number, z: number, w: number, d: number, col: string, up = 0.012): void => { p.colour(col).quad([x - w / 2, y + up, z + d / 2], [x + w / 2, y + up, z + d / 2], [x + w / 2, y + up, z - d / 2], [x - w / 2, y + up, z - d / 2]); };
    // Resurfaced strips, drains, painted walkway and patches of spilt oil and rain stain.
    flat(0, -57, len + 8, 5.2, '#56585a', 0.008); for (const z of [-54.2, -59.8]) flat(0, z, len + 8, 0.12, '#cfccc2'); flat(0, -33.4, len + 4, 1.9, '#3f6a4a', 0.01); for (let x = -len / 2; x < len / 2; x += 3) flat(x, -33.4, 1.2, 0.12, '#cfccc2', 0.014);
    for (let q = 0; q < 46; q++) flat((rnd() - 0.5) * len, -36 - rnd() * 44, 0.6 + rnd() * 2.6, 0.5 + rnd() * 1.6, rnd() < 0.5 ? '#4b4d4f' : '#6b6c6b', 0.006 + rnd() * 0.003); for (let x = -len / 2 + 9; x < len / 2; x += 26) { kit.get('metal').colour('#3a3d41').box(x, y + 0.006, -60.6, 1.2, 0.012, 0.5); }
  });
  for (let i = 0; i < teams; i++) teamCamp(i, -len / 2 + (i + 0.5) * slot);
  kit.at(m, () => { services(); });

  function teamCamp(i: number, x: number): void {
    const T = TEAMS[i % TEAMS.length]!, spon = SPONSORS[T.sponsor]!, row = atlas.row(spon.text), suit = overalls(i), big = i % 3 !== 1;
    for (const e of [-1, 1]) { // a pair of transporters, tails to the garages
      const tx = x + e * (slot / 2 - 2.2), tm = new Matrix4().copy(m).multiply(at(tx, y, -45.2, Math.PI)); kit.at(tm, () => transporter(kit, T.main, T.trim));
      sign.matrix = new Matrix4().copy(m).multiply(at(tx, y, -45.2, Math.PI / 2)); printed(sign, row, 1.7, 2.45, 1.262, 11.6, 1.15); printed(sign, row, 1.7, 2.45, -1.262, 11.6, 1.15, true); sign.matrix = new Matrix4();
    }
    kit.at(m, () => {
      const p = kit.get('paint'), metal = kit.get('metal'), glass = kit.get('glass'), w = slot - 7.2;
      // Tented workshop between them.
      p.colour(T.main).quad([x - w / 2, y + 3.7, -37.4], [x, y + 4.3, -37.4], [x, y + 4.3, -50.4], [x - w / 2, y + 3.7, -50.4]).quad([x, y + 4.3, -37.4], [x + w / 2, y + 3.7, -37.4], [x + w / 2, y + 3.7, -50.4], [x, y + 4.3, -50.4]).colour(T.main, 0.5).quad([x, y + 4.27, -37.4], [x - w / 2, y + 3.67, -37.4], [x - w / 2, y + 3.67, -50.4], [x, y + 4.27, -50.4]).quad([x + w / 2, y + 3.67, -37.4], [x, y + 4.27, -37.4], [x, y + 4.27, -50.4], [x + w / 2, y + 3.67, -50.4]);
      p.colour(T.trim).box(x, y + 3.38, -37.4, w, 0.34, 0.05).box(x, y + 3.38, -50.4, w, 0.34, 0.05); for (const a of [-w / 2 + 0.1, 0, w / 2 - 0.1]) for (const z of [-37.4, -43.9, -50.4]) metal.colour('#cfd3d6').cylinder(x + a, y, z, 0.05, 0.05, a ? 3.7 : 4.3, 6);
      p.colour('#8a8d8f').quad([x - w / 2, y + 0.02, -37.4], [x + w / 2, y + 0.02, -37.4], [x + w / 2, y + 0.02, -50.4], [x - w / 2, y + 0.02, -50.4]); glass.colour('#2a363f').box(x, y + 0.2, -50.2, w - 0.4, 2.9, 0.04); for (let q = 0; q <= 6; q++) metal.colour('#dfe2e4').box(x - w / 2 + 0.2 + (q * (w - 0.4)) / 6, y, -50.2, 0.08, 3.4, 0.1);
      for (let q = 0; q < 4; q++) tyrePile(kit, x - w / 2 + 1 + q * 0.82, y + 0.02, -48.9, 3 + ((i + q) % 3), (i + q) % 4 === 0 ? T.main : undefined); chest(kit, x + w / 2 - 1.2, y + 0.02, -40, 1.3, T.main, -1); chest(kit, x + w / 2 - 1.2, y + 0.02, -42, 1.3, '#24272b', -1); p.colour('#c8cbcd').box(x + 1, y + 0.02, -46, 2.6, 0.86, 1.0, 0.7, 1).colour(T.main).box(x + 1, y + 0.9, -46, 1.9, 0.12, 0.5);
      // Motorhome: two storeys of glass between solid ends, a terrace on top of the porch.
      const H = big ? 6.4 : 3.5, W = slot - 5.5, z0 = -72, z1 = -64; p.colour(T.main).box(x, y + 0.35, (z0 + z1) / 2, W, H - 0.35, z1 - z0, 0.8, 1); p.colour('#1e2023').box(x, y, (z0 + z1) / 2, W - 0.3, 0.36, z1 - z0 - 0.3); p.colour(T.trim).box(x, y + H, (z0 + z1) / 2, W + 0.3, 0.16, z1 - z0 + 0.3);
      for (let f = 0; f < (big ? 2 : 1); f++) { glass.colour('#22303a').box(x, y + 0.6 + f * 3.05, z1 + 0.02, W - 3, 2.3, 0.08).box(x, y + 1.3 + f * 3.05, z0 - 0.02, W - 4, 1.2, 0.06); for (let q = 0; q <= 7; q++) metal.colour('#d5d9dc').box(x - (W - 3) / 2 + (q * (W - 3)) / 7, y + 0.6 + f * 3.05, z1 + 0.07, 0.07, 2.3, 0.06); }
      p.colour('#8d7a63').box(x, y + 0.02, -62.2, W - 1.2, 0.26, 3.4); for (let q = 0; q < 11; q++) p.colour('#6f5f4c').box(x, y + 0.282, -63.8 + q * 0.31, W - 1.2, 0.004, 0.02); p.colour(T.main).box(x, y + 3.3, -62.4, W - 1.2, 0.14, 3.2).colour(T.trim).box(x, y + 3.2, -60.78, W - 1.2, 0.34, 0.06); for (const a of [-1, 1]) metal.colour('#cfd3d6').cylinder(x + a * (W / 2 - 1), y + 0.28, -60.9, 0.06, 0.06, 3.0, 7);
      if (big) { glass.colour('#8fa3ad').box(x, y + 3.44, -60.86, W - 1.4, 0.95, 0.02); metal.colour('#cfd3d6').bar([x - W / 2 + 0.7, y + 4.42, -60.86], [x + W / 2 - 0.7, y + 4.42, -60.86], 0.03, 5); }
      for (const a of [-4.6, 0.2, 4.8]) parasol(kit, x + a, y + 0.28, -61.9, T.main, i + a, false); for (const a of [-W / 2 - 0.2, W / 2 + 0.2]) planter(kit, x + a, y, -60.4, 1.5, 0.6, i % 2 ? '#c8452e' : '#d9b13a', i * 7 + a);
      p.colour('#c4c7c8').box(x + W * 0.22, y + H + 0.16, -69, 2.0, 0.8, 1.3).box(x - W * 0.2, y + H + 0.16, -68, 1.4, 0.6, 1.2); metal.colour('#d5d9dc').cylinder(x - W * 0.32, y + H + 0.1, -70.5, 0.035, 0.035, 2.6, 5);
    });
    sign.matrix = m; printed(sign, row, x, y + (big ? 6.05 : 3.2), -63.93, slot - 9.5, big ? 0.62 : 0.45); sign.matrix = new Matrix4();
    for (const a of [-slot / 2 + 1.4, slot / 2 - 1.4]) { v.set(x + a, y, -60.2).applyMatrix4(m); flags.push({ x: v.x, y: v.y, z: v.z, yaw: yaw + 0.4 + a * 0.02, size: 0.82, tone: ((i * 0.31) % 0.99) }); }
    // People: mechanics at the tyres, guests on the deck, somebody always on the phone.
    cast.add(m, x - 3 + rnd(), y, -47.6, 3.1, 'crew', suit); cast.add(m, x + 1.2, y, -44.9, 3.1, 'crew', suit); cast.add(m, x + 2.6, y, -46.4, -1.6, 'hold', suit); if (rnd() < 0.7) cast.add(m, x - 2.2, y, -40.4, rnd() * 6, 'crouch', suit); cast.add(m, x + 0.4 + rnd(), y, -36.4, rnd() * 6, 'fold', suit);
    for (const a of [-4.6, 0.2, 4.8]) { cast.add(m, x + a - 0.8, y + 0.28, -61.9, 1.57, 'sit'); if (rnd() < 0.7) cast.add(m, x + a + 0.8, y + 0.28, -61.9, -1.57, 'sitarms'); } if (big) for (let q = 0; q < 6; q++) if (rnd() < 0.7) cast.add(m, x - 5.5 + q * 2.1 + rnd(), y + 3.45, -61.3, (rnd() - 0.5) * 1.4, rnd() < 0.5 ? 'lean' : 'stand');
    for (let q = 0; q < 3; q++) cast.add(m, x + (rnd() - 0.5) * slot, y, -57 + (rnd() - 0.5) * 3.6, rnd() < 0.5 ? 1.57 : -1.57, 'walk', rnd() < 0.4 ? suit : {});
  }
  function services(): void {
    const p = kit.get('paint'), metal = kit.get('metal');
    for (let i = 0; i < 13; i++) { // vans, generators, containers and tanks along the back fence
      const x = -len / 2 + 10 + i * 18.6, k = i % 5;
      if (k === 0) inside(kit, m, x, y, -78, 1.57, () => van(kit, { body: '#e4e2dc', stripe: '#24486f', dish: true, tall: 2.75, long: 6.4 }));
      else if (k === 1) { p.colour('#3e6b4c').box(x, y + 0.3, -78, 4.6, 2.2, 2.1, 0.75, 1).colour('#1c1e20').box(x, y, -78, 4.4, 0.3, 1.9); for (let q = 0; q < 7; q++) p.colour('#24402d').box(x - 1.9 + q * 0.32, y + 0.8, -76.94, 0.2, 1.2, 0.02); metal.colour('#7c8288').cylinder(x + 1.7, y + 2.5, -78, 0.09, 0.09, 0.7, 7); p.colour('#1a1b1d').bar([x - 2, y + 0.05, -76.8], [x - 5, y + 0.05, -73.5], 0.05, 5).bar([x - 2, y + 0.05, -76.6], [x - 6, y + 0.05, -73.2], 0.05, 5); }
      else if (k === 2) { const col = ['#8f3b26', '#33526d', '#70736f'][i % 3]!; p.colour(col).box(x, y + 0.12, -78.6, 6.05, 2.5, 2.4, 0.75, 1); for (let q = 0; q < 19; q++) p.colour(col, 0.72).box(x - 2.85 + q * 0.316, y + 0.3, -77.39, 0.12, 2.1, 0.02); }
      else if (k === 3) { metal.colour('#cfd3d6').bar([x - 2, y + 1.2, -78.2], [x + 2, y + 1.2, -78.2], 0.95, 14); for (const e of [-1.4, 1.4]) p.colour('#55595e').box(x + e, y, -78.2, 0.25, 0.6, 1.6); for (let q = 0; q < 5; q++) p.colour(['#a8321c', '#2b5a86'][q % 2]!).cylinder(x + 3.2 + (q % 3) * 0.64, y, -78.6 + Math.floor(q / 3) * 0.66, 0.29, 0.29, 0.88, 12); }
      else inside(kit, m, x, y, -78, -1.57, () => van(kit, { body: '#d9d7d0', beacon: '#3f8cff', stripe: '#c8341c', tall: 2.65, long: 6 }));
    }
    for (let x = -len / 2 - 4; x < len / 2 + 5; x += 3) { metal.colour('#8f969b').cylinder(x, y, -81.4, 0.03, 0.03, 2.0, 5); if (x < len / 2 + 2) metal.bar([x, y + 1.95, -81.4], [x + 3, y + 1.95, -81.4], 0.02, 4).bar([x, y + 1.0, -81.4], [x + 3, y + 1.0, -81.4], 0.012, 4).bar([x, y + 0.1, -81.4], [x + 3, y + 0.1, -81.4], 0.012, 4); }
    inside(kit, m, -len / 2 + 26, y, -56, 1.5, () => buggy(kit, '#dcd8cc')); inside(kit, m, 12, y, -58.4, -1.7, () => buggy(kit, '#a3240f')); inside(kit, m, len / 2 - 34, y, -55.6, 1.6, () => forklift(kit, '#d9a216')); inside(kit, m, -30, y, -58, -1.2, () => forklift(kit, '#c8541a'));
    for (let x = -len / 2 + 6; x < len / 2 - 6; x += 9.5) if (rnd() < 0.6) cone(kit, x + rnd(), y, -53.6 - rnd() * 0.5); for (let q = 0; q < 5; q++) crowdBarrier(kit, -len / 2 - 3.6, y, -44 - q * 2.5, Math.PI / 2);
    for (const e of [-1, 1]) for (let q = 0; q < 5; q++) cast.add(m, e * (len / 2 + 2) + rnd(), y, -40 - q * 5 - rnd() * 3, rnd() * 6.3, (['walk', 'stand', 'phone', 'fold'] as const)[q % 4]!);
  }
}

/** Visitors' cars in rows on the grass behind the main stand. */
export function carPark(terrain: Terrain, layout: Pick<RingLayout, 'carPark'>, fleet: Fleet, cast: Cast): void {
  const { x0, z0, x1, z1 } = layout.carPark, rnd = mulberry32(512), id = new Matrix4();
  for (let x = x0 + 4, r = 0; x < x1 - 4; x += 15, r++) for (const lane of [0, 5.2]) {
    let gap = 0;
    for (let z = z0 + 4; z < z1 - 4; z += 2.55 + rnd() * 0.25) {
      if (gap > 0) { gap--; continue; } if (rnd() < 0.05) gap = Math.floor(rnd() * 5); // empty runs, fuller near the gates
      if (rnd() < 0.05 + 0.3 * Math.max(0, (x0 + 50 - x) / 50) || Math.abs(z - (z0 + z1) / 2) < 6) continue;
      const px = x + lane + (rnd() - 0.5) * 0.5, y = terrain.height(px, z); fleet.add(PARKED[Math.floor(rnd() ** 1.9 * PARKED.length)]!, px, y - 0.02, z, Math.PI / 2 + (lane ? Math.PI : 0) + (rnd() - 0.5) * 0.09 + (rnd() < 0.2 ? Math.PI : 0), PAINTS[Math.floor(rnd() * PAINTS.length)] ?? new Color('#ffffff'));
      if (rnd() < 0.09) cast.add(id, px + (lane ? 3.4 : -3.4) + rnd(), terrain.height(px, z), z + rnd(), rnd() * 6.3, rnd() < 0.6 ? 'walk' : 'stand');
    }
  }
}
