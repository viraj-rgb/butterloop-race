import { Color, Matrix4, Vector3 } from 'three';
import type { Terrain } from '../../core/terrain.ts';
import type { Track } from '../../core/track.ts';
import type { Kit } from '../kit.ts';
import type { MeshBuilder } from '../mesh-builder.ts';
import type { Fleet } from './ring-cars.ts';
import { type Cast, overalls, TEAMS } from './ring-cast.ts';
import { at, type Atlas, type Chunks, pad, printed, SPONSORS } from './ring-kit.ts';
import type { RingLayout } from './ring-layout.ts';
import { chest, cone, inside, monitor, tyrePile, wheel } from './ring-props.ts';
import type { Screens } from './ring-screens.ts';

/** The working end of the circuit: open garages with cars and crews, hospitality above, the pit lane and the teams' stands on its wall. */

/** Frame beside the track: local +z points at the track, +x runs against the direction of travel, origin on the barrier face. */
export function sideFrame(track: Track, s: number, side: 1 | -1, off: number, y: number): Matrix4 {
  const p = track.pointAt(s, side * off), yaw = Math.atan2(-p.tx, -p.tz) + (side > 0 ? -Math.PI / 2 : Math.PI / 2);
  return at(p.x, y, p.z, yaw);
}
const local = (m: Matrix4, x: number, z: number): Vector3 => new Vector3(x, 0, z).applyMatrix4(m);

/** Depths, metres back from the barrier: building front, back of the garages, back of the building. */
const FRONT = -14.6, INNER = -25.5, BACK = -31, H1 = 4.5, H2 = 3.7;

interface Pit { m: Matrix4; y: number; kit: Kit; sign: MeshBuilder; atlas: Atlas; cast: Cast; fleet: Fleet; bay: number }

export function buildPits(track: Track, terrain: Terrain, layout: RingLayout, chunks: Chunks, atlas: Atlas, cast: Cast, fleet: Fleet, screens: Screens): void {
  const P = layout.pits, mid = (P.from + P.to) / 2, len = P.to - P.from, m = sideFrame(track, mid, 1, P.wall, track.pointAt(mid, 0).y), c = local(m, 0, -20), kit = chunks.kit(c.x, c.z), sign = chunks.sign(c.x, c.z);
  const bays = Math.floor(len / 12.2), bay = len / bays;
  sign.matrix = m; let y = 0;
  kit.at(m, () => {
    const con = kit.get('concrete'), paint = kit.get('paint');
    y = Math.max(pad(terrain, con, m, -len / 2 - 6, FRONT, len / 2 + 6, -0.7, '#7d7b77'), pad(terrain, con, m, -len / 2 - 2, BACK - 1, len / 2 + 2, FRONT, '#8f8c85'));
    lane(kit, len, bays, bay, y);
    shell(kit, len, bays, bay, y); void paint;
  });
  const pit: Pit = { m, y, kit, sign, atlas, cast, fleet, bay };
  for (let i = 0; i < bays; i++) garage(pit, i, -len / 2 + (i + 0.5) * bay);
  terrace(pit, len, bays);
  kit.at(m, () => { control(kit, len, y, sign, atlas); roofScreen(kit, y, m, screens); });
  for (let i = 0; i < bays; i += 2) wallStand(pit, Math.floor(i / 2), -len / 2 + (i + 1) * bay);
  sign.matrix = new Matrix4();
  pitGantries(m, len, y, kit, sign, atlas);
}

/** Pit lane: fast lane, working lane, stop boxes, a drain, tyre marks and grime. */
function lane(kit: Kit, len: number, bays: number, bay: number, y: number): void {
  const p = kit.get('paint'), flat = (x: number, z: number, w: number, d: number, c: string, up = 0.012, gain = 1): void => { p.colour(c, gain).quad([x - w / 2, y + up, z + d / 2], [x + w / 2, y + up, z + d / 2], [x + w / 2, y + up, z - d / 2], [x - w / 2, y + up, z - d / 2]); };
  const L = len + 10;
  flat(0, -4.6, L, 5.0, '#4d4f52', 0.008); flat(0, -4.6, L, 0.9, '#434548', 0.011); flat(0, -3.4, L, 0.5, '#46484b', 0.011);
  flat(0, -2.05, L, 0.14, '#dedbd2'); flat(0, -7.25, L, 0.14, '#dedbd2'); flat(0, -7.5, L, 0.10, '#c9a42e');
  kit.get('metal').colour('#54585c').box(0, y + 0.004, -7.9, L, 0.014, 0.22); for (let x = -L / 2; x < L / 2; x += 1.2) flat(x, -7.9, 0.03, 0.2, '#1b1c1e', 0.021);
  for (let x = -L / 2 + 8; x < L / 2; x += 16) flat(x, -4.6, 0.14, 2.6, '#cfccc3', 0.014);
  for (let i = 0; i < bays; i++) {
    const x = -len / 2 + (i + 0.5) * bay, t = TEAMS[Math.floor(i / 2) % TEAMS.length]!;
    flat(x, -10.9, bay - 2.2, 4.6, '#575a5d', 0.011); flat(x - (bay - 2.2) / 2, -10.9, 0.14, 4.6, t.main, 0.016, 0.9); flat(x + (bay - 2.2) / 2, -10.9, 0.14, 4.6, t.main, 0.016, 0.9); flat(x, -8.7, bay - 2.2, 0.12, t.trim, 0.016, 0.9);
    // Where each wheel must stop, and the black it leaves behind.
    for (const [a, b] of [[-1.72, 0.76], [1.72, 0.76], [-1.72, -0.76], [1.72, -0.76]] as const) { flat(x + a + 0.35, -10.7 + b, 0.08, 0.6, '#d8d4ca', 0.018); flat(x + a, -10.7 + b, 0.5, 0.38, '#2a2b2d', 0.017); }
    flat(x + 0.4, -11.46, 7.4, 0.34, '#3b3d3f', 0.0135); flat(x + 0.1, -9.94, 7.0, 0.34, '#3e4042', 0.0135);
    flat(x, -13.6, 0.5 + ((i * 7) % 5) * 0.3, 0.9, '#4a4742', 0.013);
  }
}

/** The long building itself: hollow below, glass above, a deep roof over the terrace. */
function shell(kit: Kit, len: number, bays: number, bay: number, y: number): void {
  const con = kit.get('concrete'), p = kit.get('paint'), metal = kit.get('metal'), glass = kit.get('glass'), d = FRONT - BACK, zc = (FRONT + BACK) / 2;
  p.colour('#8f9497').quad([-len / 2, y + 0.02, FRONT], [len / 2, y + 0.02, FRONT], [len / 2, y + 0.02, INNER], [-len / 2, y + 0.02, INNER]);
  // Back of the building towards the paddock: doors and strip windows.
  con.colour('#c3beb2').box(0, y - 0.4, BACK + 0.2, len, H1 + 0.4, 0.4, 0.75, 1); con.colour('#b7b2a6').box(-len / 2 + 0.2, y - 0.4, zc, 0.4, H1 + 0.4, d, 0.75, 1).box(len / 2 - 0.2, y - 0.4, zc, 0.4, H1 + 0.4, d, 0.75, 1);
  p.colour('#d9d8d3', 1.15).quad([-len / 2, y + 0.02, INNER], [len / 2, y + 0.02, INNER], [len / 2, y + H1, INNER], [-len / 2, y + H1, INNER], 0.8, 1);
  p.colour('#c9cac8', 0.9).quad([-len / 2, y + H1 - 0.02, INNER], [len / 2, y + H1 - 0.02, INNER], [len / 2, y + H1 - 0.02, FRONT], [-len / 2, y + H1 - 0.02, FRONT]);
  // First floor slab, sharp nosed, with a shadow line under it, and the balcony in front of the glass.
  con.colour('#cbc6ba').box(0, y + H1, zc + 1.1, len + 1.2, 0.42, d + 3.4, 0.8, 1); p.colour('#e9e5dc').box(0, y + H1 + 0.02, FRONT + 2.86, len + 1.3, 0.5, 0.12);
  const f2 = y + H1 + 0.42, gz = FRONT + 0.2;
  p.colour('#5b5349').quad([-len / 2, f2 + 0.01, FRONT + 2.8], [len / 2, f2 + 0.01, FRONT + 2.8], [len / 2, f2 + 0.01, gz], [-len / 2, f2 + 0.01, gz]);
  glass.colour('#25313b').box(0, f2, (gz + BACK) / 2, len - 0.8, H2, gz - BACK); p.colour('#d8d4ca').box(0, f2 + H2 - 0.55, (gz + BACK) / 2, len - 0.7, 0.55, gz - BACK + 0.08); p.colour('#3c4045').box(0, f2, (gz + BACK) / 2, len - 0.7, 0.18, gz - BACK + 0.06);
  for (let i = 0; i <= bays * 4; i++) { const x = -len / 2 + 0.4 + ((len - 0.8) * i) / (bays * 4), big = i % 4 === 0; metal.colour(big ? '#dfe3e6' : '#8d949a').box(x, f2 + 0.18, gz + 0.05, big ? 0.22 : 0.07, H2 - 0.7, big ? 0.24 : 0.12).box(x, f2 + 0.18, BACK - 0.05, big ? 0.22 : 0.07, H2 - 0.7, 0.12); }
  metal.colour('#8d949a').box(0, f2 + 1.05, gz + 0.06, len - 0.8, 0.06, 0.1);
  // Glass balustrade with a steel handrail.
  glass.colour('#7d929c').box(0, f2 + 0.1, FRONT + 2.62, len + 0.8, 0.92, 0.025); metal.colour('#d3d7da').bar([-len / 2 - 0.4, f2 + 1.08, FRONT + 2.62], [len / 2 + 0.4, f2 + 1.08, FRONT + 2.62], 0.035, 6); for (let x = -len / 2; x <= len / 2; x += bay / 5) metal.box(x, f2, FRONT + 2.62, 0.05, 1.08, 0.06);
  // Roof: a thin blade over the balcony, tapering to the front, on raking struts.
  const r = f2 + H2; con.colour('#bdb8ad').box(0, r, zc + 0.6, len + 1.6, 0.3, d + 2.4, 0.8, 1);
  p.colour('#dedbd3').quad([-len / 2 - 1, r + 0.55, FRONT + 5.4], [len / 2 + 1, r + 0.55, FRONT + 5.4], [len / 2 + 1, r + 0.62, FRONT - 6], [-len / 2 - 1, r + 0.62, FRONT - 6]).colour('#b9bab7').quad([-len / 2 - 1, r + 0.02, FRONT - 6], [len / 2 + 1, r + 0.02, FRONT - 6], [len / 2 + 1, r + 0.34, FRONT + 5.4], [-len / 2 - 1, r + 0.34, FRONT + 5.4]);
  p.colour('#a3240f').box(0, r + 0.32, FRONT + 5.42, len + 2, 0.26, 0.08); for (const e of [-1, 1]) p.colour('#d1cec6').quad([e * (len / 2 + 1), r + 0.02, e > 0 ? FRONT + 5.4 : FRONT - 6], [e * (len / 2 + 1), r + 0.02, e > 0 ? FRONT - 6 : FRONT + 5.4], [e * (len / 2 + 1), r + 0.6, e > 0 ? FRONT - 6 : FRONT + 5.4], [e * (len / 2 + 1), r + 0.58, e > 0 ? FRONT + 5.4 : FRONT - 6]);
  for (let i = 0; i <= bays; i++) {
    const x = -len / 2 + i * bay; metal.colour('#c9cdd0').bar([x, f2, FRONT + 2.3], [x, r + 0.25, FRONT + 4.3], 0.08, 7).bar([x, f2, FRONT + 2.3], [x, r + 0.05, FRONT + 0.6], 0.06, 6);
    con.colour('#d2cdc1').box(x, y, FRONT - 0.2, 0.7, H1, 0.8, 0.7, 1); p.colour('#17191c').box(x, y + 0.02, FRONT + 0.22, 0.72, 1.0, 0.04); for (let q = 0; q < 3; q++) p.colour('#d9b53a').box(x, y + 0.12 + q * 0.32, FRONT + 0.245, 0.72, 0.13, 0.02);
    p.colour('#c4c6c5', 1.05).box(x, y, (FRONT + INNER) / 2, 0.16, H1 - 0.05, FRONT - INNER);
    metal.colour('#8d949a').bar([x + 0.5, y + 0.1, BACK - 0.08], [x + 0.5, r, BACK - 0.08], 0.06, 5);
    if (i < bays) { p.colour('#2f3439').box(x + bay * 0.3, y, BACK - 0.02, 1.1, 2.2, 0.06).colour(TEAMS[Math.floor(i / 2) % TEAMS.length]!.main).box(x + bay * 0.65, y, BACK - 0.02, 3.6, 3.2, 0.05); for (let q = 0; q < 8; q++) metal.colour('#7d8489').box(x + bay * 0.65, y + 0.3 + q * 0.4, BACK - 0.05, 3.5, 0.03, 0.02); }
  }
  // Standing seams on the blade, with rain streaks in between.
  for (let x = -len / 2; x < len / 2; x += 1.5) { const k = Math.abs(Math.sin(x * 12.9898) * 43758.5) % 1; p.colour(k < 0.4 ? '#cfccc3' : '#d8d5cd', 0.86 + k * 0.12).quad([x, r + 0.565, FRONT + 5.38], [x + 1.5, r + 0.565, FRONT + 5.38], [x + 1.5, r + 0.632, FRONT - 6], [x, r + 0.632, FRONT - 6]).colour('#b9b7af').box(x, r + 0.56, FRONT - 0.3, 0.05, 0.12, 11.3); }
  // Plant and dishes on the roof.
  for (let i = 0; i < bays; i++) { const x = -len / 2 + (i + 0.5) * bay, k = (i * 5) % 7; if (k < 3) { p.colour('#c4c7c8').box(x, r + 0.6, BACK + 5, 2.6, 1.2, 1.8, 0.75, 1); metal.colour('#6f767c').cylinder(x - 0.6, r + 1.8, BACK + 5, 0.45, 0.45, 0.12, 10).cylinder(x + 0.6, r + 1.8, BACK + 5, 0.45, 0.45, 0.12, 10); } else if (k < 5) metal.colour('#b4babf').box(x, r + 0.7, BACK + 7, bay * 0.8, 0.45, 0.6).box(x, r + 0.6, BACK + 7, 0.3, 0.2, 0.6); else { metal.colour('#dfe2e4').cylinder(x, r + 0.6, BACK + 6, 0.06, 0.06, 1.1, 6); p.colour('#eceae4').cylinder(x, r + 1.5, BACK + 6, 0.12, 0.85, 0.35, 14, false); } }
}

/** One garage: its car, racks, screens and people. Every fourth has its shutter half down. */
function garage(pit: Pit, i: number, x: number): void {
  const { kit, m, y, atlas, sign, cast, fleet, bay } = pit, team = Math.floor(i / 2) % TEAMS.length, T = TEAMS[team]!, w = bay - 0.7, shut = i % 7 === 5, f = y + 0.03, v = new Vector3(), yaw = Math.atan2(m.elements[8]!, m.elements[10]!), spon = SPONSORS[T.sponsor]!, h = (k: number): number => { const q = Math.sin(i * 12.98 + k * 78.2) * 43758.5; return q - Math.floor(q); };
  const car = (cx: number, cy: number, cz: number, turn: number): void => { v.set(cx, cy, cz).applyMatrix4(m); fleet.add('formula', v.x, v.y, v.z, yaw + turn, new Color(T.main)); };
  kit.at(m, () => {
    const p = kit.get('paint'), metal = kit.get('metal'), glow = kit.get('glow');
    // Header with the rolled shutter, team colours and bay number.
    p.colour('#c8c7c2').box(x, y + H1 - 0.72, FRONT + 0.05, w, 0.72, 0.5, 0.8, 1); p.colour(T.main).box(x, y + H1 - 0.66, FRONT + 0.32, w, 0.58, 0.05); metal.colour('#a4abb0').box(x, y + H1 - 0.86, FRONT + 0.02, w, 0.15, 0.12);
    printed(sign, atlas.row(spon.text), x + 0.6, y + H1 - 0.37, FRONT + 0.355, w - 2.6, 0.5); printed(sign, atlas.cell('bay', i % 16), x - w / 2 + 0.55, y + H1 - 0.37, FRONT + 0.36, 0.52, 0.52);
    if (shut) { const down = i % 2 ? 0 : 1.9; for (let q = 0; q * 0.22 < H1 - 0.86 - down; q++) metal.colour(q % 2 ? '#b2b7bb' : '#a5abb0').box(x, y + H1 - 1.08 - q * 0.22, FRONT, w, 0.2, 0.05, 0.8, 1); if (down === 0) return; }
    // Lined walls in the team's colours, lights in the ceiling, a floor that shines.
    p.colour(T.main, 1.2).quad([x - w / 2, y + 0.9, INNER + 0.06], [x + w / 2, y + 0.9, INNER + 0.06], [x + w / 2, y + 2.7, INNER + 0.06], [x - w / 2, y + 2.7, INNER + 0.06]).colour(T.trim).box(x, y + 2.7, INNER + 0.08, w, 0.08, 0.05);
    printed(sign, atlas.row(spon.text), x, y + 1.95, INNER + 0.1, w * 0.72, 0.9);
    for (const z of [-17, -20, -23]) { glow.colour('#e9f0ff', 1.35).box(x, y + H1 - 0.16, z, w * 0.7, 0.05, 0.2); metal.colour('#d8dbdd').box(x, y + H1 - 0.12, z, w * 0.74, 0.08, 0.3); }
    p.colour('#a3a8ab').quad([x - w / 2, f, FRONT], [x + w / 2, f, FRONT], [x + w / 2, f, INNER + 0.05], [x - w / 2, f, INNER + 0.05]); p.colour(T.trim, 0.8).quad([x - 2.6, f + 0.004, FRONT + 0.1], [x - 2.45, f + 0.004, FRONT + 0.1], [x - 2.45, f + 0.004, INNER + 1], [x - 2.6, f + 0.004, INNER + 1]).quad([x + 2.45, f + 0.004, FRONT + 0.1], [x + 2.6, f + 0.004, FRONT + 0.1], [x + 2.6, f + 0.004, INNER + 1], [x + 2.45, f + 0.004, INNER + 1]);
    // Overhead rig with screens and hoses above the car.
    metal.colour('#2a2d31').box(x - 1.7, y + 3.0, -19.5, 0.1, 0.1, 6).box(x + 1.7, y + 3.0, -19.5, 0.1, 0.1, 6); for (const z of [-17, -19.5, -22]) metal.box(x, y + 3.0, z, 3.5, 0.1, 0.1).box(x - 1.7, y + 3, z, 0.05, H1 - 3, 0.05).box(x + 1.7, y + 3, z, 0.05, H1 - 3, 0.05);
    monitor(kit, x - 0.75, y + 2.35, -17, 1.1, 1, i); monitor(kit, x + 0.75, y + 2.35, -17, 1.1, 1, i + 1); monitor(kit, x + 3.3, y + 1.5, INNER + 0.3, 1.5, 1, i + 2);
    for (const e of [-1, 1]) p.colour('#101114').bar([x + e * 1.7, y + 3, -18.6], [x + e * 1.35, y + 1.1, -18.5], 0.02, 5).bar([x + e * 1.7, y + 3, -20.6], [x + e * 1.3, y + 1.2, -20.7], 0.02, 5);
    // Along the walls: chests, tyres on racks, wheels under blankets, spare wing.
    chest(kit, x - w / 2 + 0.75, f, -16.6, 1.2, T.main); chest(kit, x - w / 2 + 0.75, f, -18.2, 1.2, i % 2 ? T.main : '#24272b'); chest(kit, x + w / 2 - 0.75, f, -22.6, 1.2, '#24272b');
    tyrePile(kit, x + w / 2 - 0.75, f, -16.4, 4, i % 3 === 0 ? '#22262b' : undefined); tyrePile(kit, x + w / 2 - 0.75, f, -17.3, 4); tyrePile(kit, x + w / 2 - 1.6, f, -17.0, 3, i % 3 === 1 ? T.main : undefined);
    for (let q = 0; q < 3; q++) { metal.colour('#5c6268').box(x + w / 2 - 0.45, f + 0.1 + q * 0.78, -20, 0.5, 0.04, 2.9); for (let k = 0; k < 4; k++) wheel(kit, x + w / 2 - 0.5, f + 0.48 + q * 0.78, -21.1 + k * 0.72, 'x', 0.33, 0.36, ['#d9b53a', '#e9e6df', '#c0301c'][q]!, 10); }
    p.colour(T.main).box(x - w / 2 + 0.6, f + 0.9, -22.2, 0.4, 0.06, 1.9).colour('#1a1c20').box(x - w / 2 + 0.5, f, -22.2, 0.7, 0.86, 0.6).box(x - w / 2 + 0.6, f + 1.05, -23.1, 0.45, 0.32, 0.03).box(x - w / 2 + 0.6, f + 1.05, -21.3, 0.45, 0.32, 0.03);
    // On the apron: a jack, guns on their hoses, barriers of tape.
    metal.colour('#c33a1e').bar([x + 3.6, y + 0.12, -13.2], [x + 4.6, y + 1.0, -13.4], 0.03, 5).box(x + 3.5, y + 0.05, -13.2, 0.7, 0.09, 0.4);
    for (const e of [-1, 1]) { metal.colour('#b6bbc0').bar([x + e * (bay / 2 - 0.7), y + 3.55, FRONT + 0.3], [x + e * (bay / 2 - 0.7), y + 3.7, -9.6], 0.055, 6).bar([x + e * (bay / 2 - 0.7), y + 4.3, FRONT + 0.3], [x + e * (bay / 2 - 0.7), y + 3.72, -11.5], 0.025, 5); p.colour('#c33a1e').bar([x + e * (bay / 2 - 0.7), y + 3.65, -9.8], [x + e * (bay / 2 - 1.1), y + 0.25, -9.7], 0.018, 5); p.colour(T.main).box(x + e * (bay / 2 - 0.7), y + 3.5, -9.6, 0.5, 0.42, 0.3); }
  });
  const crewed = i % 5 === 2, suit = overalls(team), polo = { shirt: new Color(T.main).lerp(new Color('#e8e4da'), team % 2 ? 0 : 0.0), legs: 0, dark: 9 };
  if (crewed) { // a stop being practised in the box
    car(x, y + 0.02, -10.7, Math.PI / 2); for (const [a, b, turn] of [[-1.75, 1.45, Math.PI], [1.75, 1.45, Math.PI], [-1.75, -1.5, 0], [1.75, -1.5, 0]] as const) { cast.add(m, x + a, y, -10.7 + b, turn, 'crouch', suit); cast.add(m, x + a + 0.75, y, -10.7 + b * 1.2, turn, 'hold', suit); }
    cast.add(m, x + 3.5, y, -10.7, -Math.PI / 2, 'hold', suit); cast.add(m, x - 3.4, y, -10.7, Math.PI / 2, 'crouch', suit); cast.add(m, x + 3.2, y, -8.4, -2.2, 'flag', suit);
  } else if (i % 11 !== 7) { car(x, f, -20, 0); if (i % 3 === 0) { cast.add(m, x - 1.5, f, -19, Math.PI / 2, 'crouch', suit); cast.add(m, x + 1.5, f, -21.3, -Math.PI / 2, 'crouch', suit); } }
  cast.add(m, x - 2.6 + h(1), f, -16.2 - h(2), 0.4 - h(3), 'crew', suit); cast.add(m, x + 2.4, f, -23.9, 0.7, 'crew', polo); cast.add(m, x + 3.2 + h(4) * 0.6, f, -23.8, 0.2, 'stand', polo);
  if (h(5) > 0.4) cast.add(m, x + 2.6 + h(6), y, -13.7, h(7) * 2 - 1, h(8) > 0.5 ? 'fold' : 'hips', suit);
  if (h(9) > 0.45) cast.add(m, x - 3 + h(1) * 3, y, -8.4 + h(2) * 0.4, Math.PI / 2, 'walk', suit);
}

/** Guests along the balcony over the garages, tables and parasols behind them. */
function terrace(pit: Pit, len: number, bays: number): void {
  const { kit, m, y, cast } = pit, f = y + H1 + 0.43; let s = 7; const r = (): number => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let x = -len / 2 + 1; x < len / 2 - 1; x += 0.8) if (r() < 0.46) cast.add(m, x + r() * 0.4, f, FRONT + 2.25, (r() - 0.5) * 0.8, (['lean', 'lean', 'stand', 'phone', 'fold', 'wave'] as const)[Math.floor(r() * 6)]!, { roof: [H2 - 1, 3] });
  kit.at(m, () => { const p = kit.get('paint'); for (let i = 0; i < bays; i++) { const x = -len / 2 + (i + 0.5) * pit.bay; for (const e of [-3.4, 0.4, 3.6]) if (r() < 0.75) { p.colour('#e3dfd5').cylinder(x + e, f + 1.0, FRONT + 1.1, 0.34, 0.34, 0.04, 12).colour('#7d8389').cylinder(x + e, f, FRONT + 1.1, 0.03, 0.03, 1.0, 5).cylinder(x + e, f, FRONT + 1.1, 0.22, 0.2, 0.03, 10); cast.add(m, x + e - 0.55, f, FRONT + 1.1, Math.PI / 2, 'stand', { roof: [H2 - 1, 4] }); if (r() < 0.6) cast.add(m, x + e + 0.55, f, FRONT + 1.15, -Math.PI / 2, 'fold', { roof: [H2 - 1, 4] }); } } });
}

/** Race control at the start-line end: a raked glass bridge above the roof, with aerials. */
function control(kit: Kit, len: number, y: number, sign: MeshBuilder, atlas: Atlas): void {
  const x = len / 2 - 8, b = y + H1 + H2 + 0.72, con = kit.get('concrete'), glass = kit.get('glass'), p = kit.get('paint'), metal = kit.get('metal'), z0 = -26, z1 = -13;
  con.colour('#c9c4b8').box(x, b, (z0 + z1) / 2 - 1, 11, 2.2, z1 - z0 - 2, 0.75, 1); p.colour('#dcd9d1').box(x, b + 2.2, (z0 + z1) / 2, 13.4, 0.35, z1 - z0 + 0.8);
  const f = b + 2.55, h = 3.3, lean = 1.1; glass.colour('#1f2a33');
  glass.quad([x - 6.2, f, z1], [x + 6.2, f, z1], [x + 6.2, f + h, z1 + lean], [x - 6.2, f + h, z1 + lean]).quad([x + 6.2, f, z1], [x + 6.2, f, z0], [x + 6.2, f + h, z0], [x + 6.2, f + h, z1 + lean]).quad([x - 6.2, f, z0], [x - 6.2, f, z1], [x - 6.2, f + h, z1 + lean], [x - 6.2, f + h, z0]).quad([x + 6.2, f, z0], [x - 6.2, f, z0], [x - 6.2, f + h, z0], [x + 6.2, f + h, z0]);
  metal.colour('#dfe3e6'); for (let q = 0; q <= 6; q++) metal.bar([x - 6.2 + q * 2.067, f, z1 + 0.03], [x - 6.2 + q * 2.067, f + h, z1 + lean + 0.03], 0.05, 5); for (let q = 0; q <= 5; q++) for (const e of [-1, 1]) metal.bar([x + e * 6.24, f, z0 + ((z1 - z0) * q) / 5], [x + e * 6.24, f + h, z0 + ((z1 + lean * (q === 5 ? 1 : 0) - z0) * q) / 5], 0.05, 5);
  p.colour('#dedbd3').box(x, f + h, (z0 + z1) / 2 + 0.6, 14, 0.4, z1 - z0 + 3.2, 0.8, 1).colour('#a3240f').box(x, f + h + 0.4, z1 + 2.1, 14, 0.18, 0.1); kit.get('glow').colour('#bcd8ff', 0.5).box(x, f + 2.6, z1 - 1.6, 10, 0.08, 0.3);
  metal.colour('#c9cdd0').bar([x + 4, f + h + 0.4, z0 + 1], [x + 4, f + h + 9, z0 + 1], 0.07, 6).bar([x - 4, f + h + 0.4, z0 + 3], [x - 4, f + h + 6, z0 + 3], 0.05, 6); for (let q = 0; q < 5; q++) metal.bar([x + 4 - 0.8 + q * 0.1, f + h + 4 + q, z0 + 1], [x + 4 + 0.8 - q * 0.1, f + h + 4 + q, z0 + 1], 0.02, 4); p.colour('#e9e6df').sphere(x - 1, f + h + 1.3, z0 + 3, 0.95, 12);
  printed(sign, atlas.row('building'), x, b + 1.15, z1 - 0.97, 10.4, 1.0);
}

/** A big screen on the roof, facing the main stand across the road. */
function roofScreen(kit: Kit, y: number, m: Matrix4, screens: Screens): void {
  const x = -34, b = y + H1 + H2 + 0.7, z = -18, w = 19, h = w * 0.5625, metal = kit.get('metal'), p = kit.get('paint');
  p.colour('#1e2024').box(x, b + 1.1, z, w + 0.8, h + 0.8, 0.7, 0.8, 1); metal.colour('#8d949a');
  for (const e of [-7.5, -2.5, 2.5, 7.5]) metal.bar([x + e, b, z - 0.6], [x + e, b + h + 1.6, z - 0.6], 0.12, 6).bar([x + e, b, z - 4], [x + e, b + h, z - 0.6], 0.09, 6).bar([x + e, b + 0.1, z - 4], [x + e, b + 0.1, z - 0.6], 0.09, 6); metal.bar([x - 7.5, b + h * 0.5, z - 2.3], [x + 7.5, b + h * 0.5, z - 2.3], 0.07, 5);
  screens.add(m, x, b + 1.5 + h / 2, z + 0.37, w, h);
}

/** A team's place on the pit wall: a raised desk with screens under a canopy, engineers on stools, boards for the drivers. */
function wallStand(pit: Pit, i: number, x: number): void {
  const { kit, m, y, cast, sign, atlas } = pit, T = TEAMS[i % TEAMS.length]!, look = { shirt: new Color(T.main), legs: 0, dark: 9, roof: [1.2, 1.4] as const };
  kit.at(m, () => {
    const p = kit.get('paint'), metal = kit.get('metal').colour('#8d949a');
    kit.get('concrete').colour('#a9a498').box(x, y, -1.05, pit.bay * 2 - 1.2, 0.95, 0.22, 0.7, 1); p.colour('#33373c').box(x, y, -2.3, 6.6, 0.32, 2.0).colour('#d9b53a').box(x, y + 0.26, -3.31, 6.6, 0.05, 0.03);
    for (const e of [-3.1, 3.1]) metal.bar([x + e, y + 0.3, -3.1], [x + e, y + 2.95, -3.1], 0.05, 6).bar([x + e, y + 0.3, -1.45], [x + e, y + 2.75, -1.45], 0.05, 6);
    p.colour(T.main).quad([x - 3.5, y + 2.75, -0.9], [x + 3.5, y + 2.75, -0.9], [x + 3.5, y + 3.02, -3.6], [x - 3.5, y + 3.02, -3.6]).colour(T.main, 0.6).quad([x - 3.5, y + 2.95, -3.6], [x + 3.5, y + 2.95, -3.6], [x + 3.5, y + 2.68, -0.9], [x - 3.5, y + 2.68, -0.9]).colour(T.trim).box(x, y + 2.7, -3.62, 7, 0.34, 0.05).box(x, y + 2.5, -0.88, 7, 0.27, 0.05);
    p.colour('#1b1d21').box(x, y + 1.15, -1.55, 5.8, 0.06, 0.7).box(x, y + 0.3, -1.3, 5.8, 0.88, 0.1); for (let q = 0; q < 6; q++) monitor(kit, x - 2.35 + q * 0.94, y + 1.6 + (q % 2) * 0.02, -1.4, 0.82, -1, i * 3 + q); for (let q = 0; q < 5; q++) monitor(kit, x - 1.88 + q * 0.94, y + 2.12, -1.35, 0.82, -1, i + q);
    for (let q = 0; q < 4; q++) { p.colour('#17181b').cylinder(x - 2.1 + q * 1.4, y + 0.98, -2.35, 0.2, 0.2, 0.07, 9); metal.colour('#8d949a').cylinder(x - 2.1 + q * 1.4, y + 0.32, -2.35, 0.03, 0.03, 0.66, 5); }
    cone(kit, x + 5.2, y, -1.6);
  });
  const back = new Matrix4().copy(m).multiply(new Matrix4().makeRotationY(Math.PI)); sign.matrix = back; printed(sign, atlas.row(SPONSORS[T.sponsor]!.text), -x, y + 2.87, 3.66, 4.2, 0.3); sign.matrix = m;
  for (let q = 0; q < 4; q++) if ((i + q) % 5 !== 3) cast.add(m, x - 2.1 + q * 1.4, y + 0.52, -2.36, 0.1 * (q - 1.5), q % 2 ? 'sit' : 'clap', look);
  cast.add(m, x + 4.4, y, -1.9, 0.2, 'crew', look);
  if (i % 2 === 0) { // a pit board held out over the wall
    kit.at(m, () => { const p = kit.get('paint'); p.colour('#15171a').box(x - 4.6, y + 1.5, -0.72, 0.8, 1.1, 0.04).colour(T.main).box(x - 4.6, y + 2.6, -0.72, 0.8, 0.16, 0.045); kit.get('metal').colour('#b9bec3').bar([x - 4.6, y + 1.5, -0.74], [x - 4.6, y + 1.05, -1.5], 0.025, 5); });
    printed(sign, atlas.cell('signs', 8 + (i / 2) % 6), x - 4.6, y + 2.05, -0.69, 0.76, 0.98); cast.add(m, x - 4.6, y, -1.85, 0, 'hold', { ...look, dark: 5 });
  }
}

/** Signs over the pit lane entry and exit, with a speed limit and signal lamps. */
function pitGantries(m: Matrix4, len: number, y: number, kit: Kit, sign: MeshBuilder, atlas: Atlas): void {
  for (const [x, name] of [[-len / 2 - 2, 'OKAMI ENERGY'], [len / 2 + 2, 'SUZAKU RING']] as const) {
    inside(kit, m, x, y, -7.4, Math.PI / 2, () => { // turned so the board faces cars coming down the lane, which runs towards -x
      const t = kit.get('metal').colour('#c2c7cc'), p = kit.get('paint');
      for (const e of [-6.6, 6.6]) { kit.get('concrete').colour('#b1aca0').box(e, -0.2, 0, 1.1, 0.5, 1.1); for (const a of [-0.28, 0.28]) for (const b of [-0.28, 0.28]) t.bar([e + a, 0.3, b], [e + a, 6.4, b], 0.05, 5); for (let q = 0; q < 6; q++) t.bar([e - 0.28, 0.3 + q, 0.28], [e + 0.28, 1.3 + q, 0.28], 0.025, 4).bar([e + 0.28, 0.3 + q, -0.28], [e - 0.28, 1.3 + q, -0.28], 0.025, 4); }
      for (const h of [5.0, 6.3]) for (const b of [-0.28, 0.28]) t.bar([-6.9, h, b], [6.9, h, b], 0.055, 5); for (let q = 0; q < 12; q++) t.bar([-6.6 + q * 1.1, q % 2 ? 5 : 6.3, -0.28], [-5.5 + q * 1.1, q % 2 ? 6.3 : 5, -0.28], 0.03, 4);
      p.colour('#23262b').box(0, 4.95, 0.34, 12.6, 1.4, 0.06); p.colour('#101216').box(-4.6, 3.9, 0.3, 0.5, 1.0, 0.25).box(4.6, 3.9, 0.3, 0.5, 1.0, 0.25); for (const e of [-4.6, 4.6]) { kit.get('glow').colour('#3bff74', 1.2).box(e, 4.05, 0.43, 0.26, 0.26, 0.02).colour('#40100a', 1).box(e, 4.5, 0.43, 0.26, 0.26, 0.02); }
    });
    sign.matrix = new Matrix4().copy(m).multiply(new Matrix4().makeRotationY(Math.PI / 2).setPosition(x, y, -7.4)); printed(sign, atlas.row(name), 0, 5.65, 0.375, 12.2, 1.2); printed(sign, atlas.cell('signs', 5), -6.6, 3.2, 0.32, 0.9, 0.9); sign.matrix = new Matrix4();
  }
}
