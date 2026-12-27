import { Color, Matrix4, Vector3 } from 'three';
import { mulberry32 } from '../../core/math.ts';
import type { Terrain } from '../../core/terrain.ts';
import type { Track } from '../../core/track.ts';
import type { Kit } from '../kit.ts';
import { type Cast, marshalSuit } from './ring-cast.ts';
import { BLUE_FLAG, type FlagSpot, GREEN_FLAG, YELLOW_FLAG } from './ring-flags.ts';
import { face } from './ring-grandstand.ts';
import { at, type Atlas, type Chunks, printed, SPONSORS, type V3 } from './ring-kit.ts';
import { isClear, type Post, type RingLayout } from './ring-layout.ts';
import { sideFrame } from './ring-pits.ts';
import { cone, inside, tyrePile } from './ring-props.ts';
import { beam, lattice } from './ring-start.ts';
import { recovery, telehandler, van } from './ring-vehicles.ts';

/**
 * The working edge of the lap: marshals at their posts, rescue vehicles by their gates, braking boards,
 * hoardings, sponsor bridges, television cranes, loudspeakers and floodlights.
 */

const wallOf = (track: Track, s: number, side: number): number => track.sample(side < 0 ? track.wallL : track.wallR, s);

/** Frame for a post: origin on the ground at the post, +z towards the track. */
export function postFrame(track: Track, terrain: Terrain, p: Post): Matrix4 {
  const m = sideFrame(track, p.s, p.side, wallOf(track, p.s, p.side) + p.off, 0), v = new Vector3().setFromMatrixPosition(m);
  return m.setPosition(v.x, terrain.height(v.x, v.z), v.z);
}
export interface Scene { readonly track: Track; readonly terrain: Terrain; readonly layout: RingLayout; readonly detail: Chunks; readonly major: Chunks; readonly atlas: Atlas; readonly cast: Cast; readonly flags: FlagSpot[]; /** Quality of the tier, 0.5 to 1.4. */ readonly lod: number }

/** Adds a flag at a point of a local frame. */
export function flagAt(list: FlagSpot[], m: Matrix4, x: number, y: number, z: number, yaw: number, size: number, tone: number): void {
  const v = new Vector3(x, y, z).applyMatrix4(m), e = m.elements; list.push({ x: v.x, y: v.y, z: v.z, yaw: Math.atan2(e[8]!, e[10]!) + yaw, size, tone });
}

/** A flag in the right hand of somebody posed 'flag' at (x, y, z) and turned by `yaw`. */
export function heldFlag(list: FlagSpot[], m: Matrix4, x: number, y: number, z: number, yaw: number, tone: number): void {
  const c = Math.cos(yaw), s = Math.sin(yaw), hx = -0.42, hz = 0.38; flagAt(list, m, x + hx * c + hz * s, y + 1.22, z - hx * s + hz * c, yaw, 0.27, tone);
}

export function buildTrackside(scene: Scene): void {
  const { track, terrain, layout, detail, major, atlas } = scene, rnd = mulberry32(77);
  layout.posts.forEach((p, i) => marshalPost(scene, p, i));
  rescue(scene); serviceTrack(scene); photographers(scene);

  // Brake boards face the cars coming towards them.
  for (const b of layout.brakes) {
    const c = track.pointAt(b.s, b.side * (wallOf(track, b.s, b.side) + b.off)), y = terrain.height(c.x, c.z), m = at(c.x, y, c.z, Math.atan2(-c.tx, -c.tz)), kit = detail.kit(c.x, c.z), sign = detail.sign(c.x, c.z), step = [150, 100, 50].indexOf(b.dist);
    kit.at(m, () => { for (const e of [-0.45, 0.45]) kit.get('metal').colour('#8d949a').box(e, -0.4, -0.08, 0.08, 2.5, 0.08).bar([e, 0.1, -0.9], [e, 1.5, -0.1], 0.03, 4); kit.get('paint').colour('#2a2c30').box(0, 0.75, -0.04, 1.38, 1.38, 0.05); });
    sign.matrix = m; printed(sign, atlas.cell('brake', Math.max(0, step)), 0, 1.44, 0.0, 1.32, 1.32); sign.matrix = new Matrix4();
  }

  // Hoardings behind the barriers, on braced posts.
  for (const b of layout.boards) {
    const m = sideFrame(track, b.s, b.side, wallOf(track, b.s, b.side) + b.off, 0), v = new Vector3().setFromMatrixPosition(m), y = terrain.height(v.x, v.z); m.setPosition(v.x, y, v.z);
    // A rail is low and open; a solid wall would hide the lower half, so there the board stands higher.
    const lift = (b.side < 0 ? track.barrierL : track.barrierR)[track.index(b.s)] === 'armco' ? 0 : 0.8, kit = detail.kit(v.x, v.z), sign = detail.sign(v.x, v.z);
    kit.at(m, () => { kit.get('paint').colour('#3a3d42').box(0, 0.14 + lift, -0.08, b.length + 0.14, 1.28, 0.06, 0.7, 0.9); for (let q = 0; q < 5; q++) { const x = -b.length / 2 + 0.3 + (q * (b.length - 0.6)) / 4; kit.get('metal').colour('#8d949a').box(x, -0.4, -0.16, 0.07, 1.75 + lift, 0.07).bar([x, 1.0 + lift, -0.18], [x, -0.05, -0.95], 0.025, 4); } });
    sign.matrix = m; printed(sign, atlas.row(SPONSORS[b.sponsor]!.text), 0, 0.78 + lift, -0.02, b.length, 1.14); sign.matrix = new Matrix4();
  }

  for (const w of layout.paint) bankWord(scene, w);
  layout.arches.forEach((s, i) => (i === 1 ? arch(track, terrain, s, major, atlas, rnd) : bridge(scene, s, i)));
  layout.cameras.forEach((c, i) => (i % 2 ? crane(scene, c) : cameraTower(scene, c)));
  for (const p of layout.lightTowers) lightTower(terrain, p.x, p.z, major);
  speakers(scene);
}

function marshalPost(scene: Scene, p: Post, i: number): void {
  const { track, terrain, detail, atlas, cast, flags } = scene, m = postFrame(track, terrain, p), v = new Vector3().setFromMatrixPosition(m), kit = detail.kit(v.x, v.z), sign = detail.sign(v.x, v.z), f = 0.55;
  kit.at(m, () => {
    const p2 = kit.get('paint'), t = kit.get('metal'), con = kit.get('concrete');
    con.colour('#b3aea3').box(0, -0.6, -0.5, 3.6, 0.6 + f, 3.0, 0.6, 1); for (let q = 0; q < 3; q++) con.colour('#aaa598').box(-2.05 - q * 0.28, -0.5, -1.1, 0.3, 0.5 + f - (q + 1) * 0.16, 1.0);
    // Hut with a window band, overhanging roof and a sun-bleached orange stripe.
    p2.colour('#dfdbd0').box(0.35, f, -1.25, 2.5, 2.25, 1.4, 0.8, 1).colour('#d2601f').box(0.35, f + 0.75, -0.54, 2.51, 0.22, 0.02).colour('#47584b').box(0.35, f + 2.25, -1.0, 3.0, 0.12, 2.4).colour('#39483e').box(0.35, f + 2.2, 0.18, 3.0, 0.2, 0.05); kit.get('glass').colour('#33414d').box(0.35, f + 1.15, -0.54, 2.1, 0.8, 0.03); for (const x of [-0.35, 0.35, 1.05]) p2.colour('#c9c5b9').box(x, f + 1.12, -0.52, 0.05, 0.86, 0.03);
    for (const y of [0.45, 0.8, 1.12]) t.colour('#a9b0b5').bar([-1.75, f + y, 0.95], [1.75, f + y, 0.95], 0.025, 5); for (const x of [-1.75, -0.6, 0.6, 1.75]) t.bar([x, f, 0.95], [x, f + 1.12, 0.95], 0.03, 5); t.bar([1.75, f + 1.12, 0.95], [1.75, f + 1.12, -0.5], 0.025, 5);
    // Fire extinguishers, broom, a rack of furled flags and a crate of cement dust.
    for (let q = 0; q < 3; q++) p2.colour('#b0200f').cylinder(1.3 + q * 0.0, f, 0.55 - q * 0.26, 0.09, 0.09, 0.5, 8).colour('#1b1c1f').cylinder(1.3, f + 0.5, 0.55 - q * 0.26, 0.03, 0.03, 0.12, 5); p2.colour('#8a6f4b').bar([-0.95, f, -0.4], [-1.05, f + 1.5, -0.5], 0.018, 4); ['#e2c23a', '#2c8a3d', '#2a57a8', '#b3200f'].forEach((c, q) => p2.colour(c).bar([-1.45 + q * 0.14, f + 0.5, -0.42], [-1.45 + q * 0.14, f + 1.35, -0.46], 0.035, 5)); p2.colour('#3f5a78').box(-1.35, f, 0.45, 0.55, 0.36, 0.4);
    // Light panel on a pole for the drivers.
    t.colour('#5d6369').bar([-1.6, f, 0.7], [-1.6, f + 3.3, 0.7], 0.05, 6);
  });
  const face2 = new Matrix4().copy(m).multiply(at(-1.6, f + 3.4, 0.78, p.side > 0 ? 0.95 : -0.95)); kit.at(face2, () => { const g = kit.get('glow'), on = i % 5 === 3 ? '#ffc21a' : '#2bdc5a'; kit.get('paint').colour('#101114').box(0, -0.42, -0.02, 1.02, 0.84, 0.2); for (let a = 0; a < 6; a++) for (let b = 0; b < 5; b++) if (i % 5 === 3 ? (a + b) % 2 : a === 0 || a === 5 || b === 0 || b === 4) g.colour(on, 1.1).box(-0.375 + a * 0.15, -0.33 + b * 0.15, 0.085, 0.09, 0.09, 0.01); });
  sign.matrix = m; printed(sign, atlas.cell('post', i % 16), 1.25, f + 1.85, -0.525, 0.55, 0.55); sign.matrix = new Matrix4();
  const to = p.side > 0 ? 0.7 : -0.7; // half towards the cars coming
  cast.add(m, 0.55, f, 0.5, to, 'flag', marshalSuit); heldFlag(flags, m, 0.55, f, 0.5, to, i % 5 === 3 ? YELLOW_FLAG : i % 4 === 1 ? BLUE_FLAG : GREEN_FLAG); cast.add(m, -0.7, f, 0.55, to * 0.6, i % 2 ? 'hips' : 'fold', marshalSuit); if (i % 3 !== 1) cast.add(m, 2.9, 0, -0.4, to, 'stand', marshalSuit); if (i % 3 === 0) cast.add(m, 3.6, 0, 0.6, -to, 'phone', marshalSuit);
}

/** Ambulances, recovery lorries and lifting machines waiting by gaps in the fence, with their crews. */
function rescue(scene: Scene): void {
  const { track, terrain, layout, major, cast } = scene, taken = [...layout.posts, ...layout.cameras]; let n = 0;
  for (let s = 390; s < track.length - 150; s += 95) for (const side of [-1, 1] as const) {
    if (((s / 95) | 0) % 2 === (side > 0 ? 0 : 1) || [...layout.stands, ...layout.banks].some((o) => o.side === side && s > o.from - 9 && s < o.to + 9) || taken.some((o) => o.side === side && Math.abs(o.s - s) < 11) || layout.arches.some((a) => Math.abs(a - s) < 14)) continue;
    const off = 5.4, p = track.pointAt(s, side * (wallOf(track, s, side) + off)); if (!isClear(track, p.x, p.z, 3.2, terrain)) continue;
    const m = postFrame(track, terrain, { s, side, off }), kit = major.kit(p.x, p.z), k = n++ % 5;
    inside(kit, m, 0, 0.02, 0, k === 1 ? 0.5 : side > 0 ? Math.PI / 2 + 0.06 : -Math.PI / 2 - 0.06, () => { if (k === 0) van(kit, { body: '#e8e6df', stripe: '#c8341c', beacon: '#3f8cff', tall: 2.7, long: 6 }); else if (k === 1) telehandler(kit); else if (k === 2) recovery(kit); else if (k === 3) van(kit, { body: '#d9b21c', stripe: '#1b1c20', beacon: '#ff9a1f', tall: 2.2, long: 5 }); else van(kit, { body: '#b3260f', stripe: '#e9e6df', beacon: '#3f8cff', tall: 2.3, long: 5.4 }); });
    kit.at(m, () => { for (const e of [-4.6, 4.4]) cone(kit, e, 0, 1.5); if (k === 1) for (let q = 0; q < 4; q++) tyrePile(kit, 3.4 + (q % 2) * 0.8, 0, -1.8 + Math.floor(q / 2) * 0.8, 3); kit.get('paint').colour('#5a4c38').quad([-3.8, 0.06, 1.7], [3.8, 0.06, 1.7], [3.8, 0.06, -1.7], [-3.8, 0.06, -1.7]); });
    cast.add(m, 3.7, 0, 1.6, 0.2, 'fold', marshalSuit); cast.add(m, -3.6, 0, 1.4, 0.5, k % 2 ? 'hips' : 'stand', marshalSuit); if (k === 0) cast.add(m, -4.2, 0, 1.0, -0.9, 'crew', { shirt: marshalSuit.shirt, legs: 'same', dark: 3 });
  }
}

function speakers({ track, terrain, layout, detail }: Scene): void {
  for (let s = 55; s < track.length - 60; s += 118) {
    const side = Math.floor(s / 118) % 2 ? 1 : -1, off = 2.4; if (layout.stands.some((o) => o.side === side && s > o.from - 6 && s < o.to + 6) || (side < 0 && s < 345) || (side > 0 && s < 275) || layout.posts.some((o) => o.side === side && Math.abs(o.s - s) < 5)) continue;
    const m = postFrame(track, terrain, { s, side, off }), v = new Vector3().setFromMatrixPosition(m); if (!isClear(track, v.x, v.z, 0.4, terrain)) continue; const kit = detail.kit(v.x, v.z);
    kit.at(m, () => { const t = kit.get('metal').colour('#8f969b'); t.cylinder(0, -0.5, 0, 0.09, 0.06, 6.6, 7); for (const a of [0.5, 2.6]) { const d: V3 = [Math.cos(a) * 0.65, 5.7, Math.sin(a) * 0.65]; kit.get('paint').colour('#c9cbc8').bar([0, 5.8, 0], [d[0] * 0.5, 5.75, d[2] * 0.5], 0.06, 6); const c = at(d[0] * 0.75, 5.72, d[2] * 0.75, Math.atan2(d[0], d[2])).multiply(new Matrix4().makeRotationX(Math.PI / 2 + 0.12)); inside(kit, c, 0, -0.25, 0, 0, () => kit.get('paint').cylinder(0, 0, 0, 0.07, 0.26, 0.5, 10, false).colour('#3b3e42').cylinder(0, 0.1, 0, 0.05, 0.2, 0.3, 8)); } kit.get('paint').colour('#3e4247').box(0, 1.3, 0.12, 0.3, 0.45, 0.16); });
  }
}

function bankWord({ track, terrain, detail, atlas }: Scene, w: Post & { length: number; word: number }): void {
  const c = track.pointAt(w.s, 0), sign = detail.sign(c.x, c.z), [u0, v0, u1, v1] = atlas.row(['bankA', 'bankB', 'bankC'][w.word]!), wall = wallOf(track, w.s, w.side);
  const nu = 24, nv = 4, depth = 8, ids: number[][] = [], pos: V3[][] = [];
  sign.colour('#ffffff');
  for (let j = 0; j <= nv; j++) {
    const row: number[] = [], prow: V3[] = [];
    for (let i = 0; i <= nu; i++) {
      // Reading runs from the viewer's left to right; the top of the letters lies up the bank.
      const t = i / nu, s = w.s + (w.side > 0 ? 1 - t : t) * w.length - w.length / 2, p = track.pointAt(s, w.side * (wall + w.off + (j / nv) * depth));
      const q: V3 = [p.x, terrain.height(p.x, p.z) + 0.12, p.z]; prow.push(q);
      row.push(sign.vertex(q, [0, 1, 0], u0 + (u1 - u0) * t, v0 + (v1 - v0) * (j / nv)));
    }
    ids.push(row); pos.push(prow);
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = ids[j]![i]!, b = ids[j]![i + 1]!, d = ids[j + 1]![i]!, e = ids[j + 1]![i + 1]!, A = pos[j]![i]!, B = pos[j]![i + 1]!, E = pos[j + 1]![i + 1]!;
    // Wind both triangles so they face the sky.
    const up = (B[2] - A[2]) * (E[0] - A[0]) - (B[0] - A[0]) * (E[2] - A[2]);
    if (up > 0) { sign.tri(a, b, e); sign.tri(a, e, d); } else { sign.tri(a, e, b); sign.tri(a, d, e); }
  }
}

/** Steel sponsor bridge: braced legs outside both barriers and a deep box between them. */
function bridge({ track, terrain, major, atlas, cast }: Scene, s: number, i: number): void {
  const p = track.pointAt(s, 0), m = at(p.x, p.y, p.z, Math.atan2(-p.tx, -p.tz)), half = Math.max(wallOf(track, s, 1), wallOf(track, s, -1)) + 1.7, kit = major.kit(p.x, p.z), sign = major.sign(p.x, p.z), y = 7.2, spon = [SPONSORS[2]!, SPONSORS[8]!, SPONSORS[13]!][i % 3]!, v = new Vector3();
  kit.at(m, () => {
    const paint = kit.get('paint'), t = kit.get('metal');
    for (const x of [-half, half]) { const g = terrain.height(v.set(x, 0, 0).applyMatrix4(m).x, v.z) - p.y; kit.get('concrete').colour('#a9a498').box(x, g - 0.9, 0, 1.8, 1.25, 3.4, 0.6, 1); for (const z of [-1.0, 1.0]) lattice(kit, x, z, g + 0.3, y, 0.5, '#c9ced2', 0.9); for (let q = 0; q < 3; q++) t.colour('#c9ced2').bar([x, g + 1 + q * 2.2, -0.8], [x, g + 2.6 + q * 2.2, 0.8], 0.05, 5); }
    beam(kit, -half - 0.3, half + 0.3, y, 0, 2.3, 2.3, '#c9ced2'); paint.colour(spon.bg).box(0, y - 0.1, 1.24, 2 * half + 0.8, 2.6, 0.1).box(0, y - 0.1, -1.24, 2 * half + 0.8, 2.6, 0.1).colour('#2c2f34').box(0, y - 0.16, 0, 2 * half + 0.7, 0.08, 2.4); t.colour('#868d93').box(0, y + 2.36, 0, 2 * half, 0.05, 1.9);
    for (const z of [-1.1, 1.1]) t.bar([-half, y + 3.4, z], [half, y + 3.4, z], 0.03, 5); for (let x = -half; x <= half + 0.1; x += half / 5) for (const z of [-1.1, 1.1]) t.bar([x, y + 2.4, z], [x, y + 3.4, z], 0.025, 4); for (const x of [-half * 0.6, half * 0.6]) paint.colour('#1a1b1f').box(x, y + 2.95, 0.5, 0.35, 0.36, 0.8).box(x, y + 2.4, 0.4, 0.07, 0.6, 0.07);
    for (const x of [-6, 0, 6]) kit.get('glow').colour('#fff2da', 0.7).box(x, y + 2.66, 1.62, 0.9, 0.06, 0.16);
  });
  cast.add(m, -half * 0.6 + 0.5, y + 2.41, -0.1, 0, 'hold', { dark: 6 }); sign.matrix = m; printed(sign, atlas.row(spon.text), 0, y + 1.2, 1.31, half * 1.9, 2.1); printed(sign, atlas.row(spon.text), 0, y + 1.2, -1.31, half * 1.9, 2.1, true); sign.matrix = new Matrix4();
}

/** An inflatable arch over the road with a sponsor banner hung under it, tethered on both sides. */
function arch(track: Track, terrain: Terrain, s: number, major: Chunks, atlas: Atlas, rnd: () => number): void {
  const p = track.pointAt(s, 0), m = at(p.x, p.y, p.z, Math.atan2(-p.tx, -p.tz)), half = Math.max(wallOf(track, s, 1), wallOf(track, s, -1)) + 1.6, tall = 10.5, r = 0.95;
  const kit = major.kit(p.x, p.z), sign = major.sign(p.x, p.z), spon = SPONSORS[1 + Math.floor(rnd() * (SPONSORS.length - 1))]!, n = 26, v = new Vector3();
  const pt = (t: number): V3 => { const a = Math.PI * t; return [-Math.cos(a) * half, Math.sin(a) * tall, 0]; };
  kit.at(m, () => {
    const paint = kit.get('paint');
    for (let i = 0; i < n; i++) { const a = pt(i / n), b = pt((i + 1) / n); paint.colour(i % 2 ? spon.bg : spon.fg).bar(a, b, r, 14); paint.colour('#c4c0b6').bar([a[0] * 0.999, a[1] * 0.999, -0.02], [a[0], a[1] + 0.02, 0.02], r * 1.015, 14); }
    for (const x of [-half, half]) { const g = terrain.height(v.set(x, 0, 0).applyMatrix4(m).x, v.z) - p.y; paint.colour(spon.bg).cylinder(x, g - 0.3, 0, r * 1.15, r * 1.05, 0.9 - g, 14).colour('#2b2d31').box(x + Math.sign(x) * 1.6, g, 1.1, 0.7, 0.55, 0.5); for (const z of [-4, 4]) kit.get('metal').colour('#d8d5cc').bar([x * 0.9, tall * 0.52, 0], [x + Math.sign(x) * 1.4, g, z], 0.012, 3); }
    kit.get('metal').colour('#2a2c30').bar([-half * 0.62, tall * 0.8, 0], [half * 0.62, tall * 0.8, 0], 0.04, 4);
  });
  sign.matrix = m; const bw = half * 1.2;
  printed(sign, atlas.row(spon.text), 0, tall * 0.8 - 0.75, 0.06, bw, 1.4); printed(sign, atlas.row(spon.text), 0, tall * 0.8 - 0.75, -0.06, bw, 1.4, true);
  sign.matrix = new Matrix4();
}

/** A television camera with its operator behind it, looking along local +z from (x, y, z). */
function broadcast(kit: Kit, x: number, y: number, z: number): void {
  const p = kit.get('paint').colour('#1c1d21'); p.box(x, y + 1.25, z, 0.34, 0.4, 0.75).box(x, y + 1.3, z + 0.62, 0.3, 0.3, 0.55).box(x, y + 1.62, z - 0.1, 0.2, 0.16, 0.24); kit.get('glass').colour('#304a5c').box(x, y + 1.33, z + 0.9, 0.22, 0.22, 0.02); for (let q = 0; q < 3; q++) { const a = q * 2.1 + 0.5; kit.get('metal').colour('#2c2f34').bar([x, y + 1.25, z], [x + Math.cos(a) * 0.5, y, z + Math.sin(a) * 0.5], 0.03, 4); }
}

function cameraTower({ track, terrain, detail, cast }: Scene, c: Post): void {
  const m = postFrame(track, terrain, c), v = new Vector3().setFromMatrixPosition(m), kit = detail.kit(v.x, v.z), h = 7.5;
  kit.at(m, () => {
    const t = kit.get('metal').colour('#b6bcc2'), p = kit.get('paint');
    for (const x of [-1.2, 1.2]) for (const z of [-1.2, 1.2]) { t.bar([x, -0.3, z], [x, h + 1.1, z], 0.05, 6); p.colour('#6a5a45').box(x, -0.2, z, 0.5, 0.26, 0.5); }
    for (let k = 0; k < 4; k++) { const y0 = k * (h / 4), y1 = (k + 1) * (h / 4), f = k % 2 ? 1 : -1; for (const z of [-1.2, 1.2]) t.bar([-1.2 * f, y0, z], [1.2 * f, y1, z], 0.03, 4).bar([-1.2, y1, z], [1.2, y1, z], 0.03, 4); for (const x of [-1.2, 1.2]) t.bar([x, y0, -1.2 * f], [x, y1, 1.2 * f], 0.03, 4).bar([x, y1, -1.2], [x, y1, 1.2], 0.03, 4); }
    for (let q = 0; q < 24; q++) t.bar([-0.25, 0.2 + q * 0.31, -1.28], [0.25, 0.2 + q * 0.31, -1.28], 0.014, 4); for (const x of [-0.25, 0.25]) t.bar([x, 0, -1.28], [x, h + 1, -1.28], 0.02, 4);
    for (let q = 0; q < 9; q++) p.colour(q % 2 ? '#7d6a55' : '#86725b').box(-1.24 + q * 0.31, h, 0, 0.29, 0.07, 2.8); p.colour('#24486f').box(0, h + 0.1, 1.42, 2.8, 0.85, 0.02).box(-1.42, h + 0.1, 0, 0.02, 0.85, 2.8).box(1.42, h + 0.1, 0, 0.02, 0.85, 2.8); t.bar([-1.4, h + 1.0, 1.4], [1.4, h + 1.0, 1.4], 0.025, 4).bar([-1.4, h + 1.0, -1.4], [1.4, h + 1.0, -1.4], 0.025, 4);
    broadcast(kit, 0.3, h + 0.07, 0.45); p.colour('#e4e0d5').quad([-1.6, h + 2.3, 1.6], [1.6, h + 2.3, 1.6], [1.6, h + 2.55, -1.6], [-1.6, h + 2.55, -1.6]).colour('#a9a69d').quad([-1.6, h + 2.52, -1.6], [1.6, h + 2.52, -1.6], [1.6, h + 2.27, 1.6], [-1.6, h + 2.27, 1.6]); for (const x of [-1.3, 1.3]) for (const z of [-1.3, 1.3]) t.bar([x, h + 1.1, z], [x, h + 2.4, z], 0.025, 4);
  });
  cast.add(m, 0.3, h + 0.07, -0.35, 0, 'hold', { dark: 5, roof: [0.4, 1] }); cast.add(m, 1.6, 0, 1.9, 0.6, 'fold', { dark: 5 });
}

/** Camera crane: a counterweighted arm on a wheeled base, reaching up over the fence but not over the road. */
function crane({ track, terrain, detail, cast }: Scene, c: Post): void {
  const m = postFrame(track, terrain, c), v = new Vector3().setFromMatrixPosition(m), kit = detail.kit(v.x, v.z);
  kit.at(m, () => {
    const t = kit.get('metal').colour('#30343a'), p = kit.get('paint'), a: V3 = [0, 2.3, 0], tip: V3 = [-1.5, 6.6, 3.2], tail: V3 = [0.75, 0.15 + 0.75, -1.6];
    p.colour('#2a2d32').box(0, 0.25, 0, 1.7, 0.18, 1.7); for (const x of [-0.8, 0.8]) for (const z of [-0.8, 0.8]) p.colour('#161719').cylinder(x, 0, z, 0.2, 0.2, 0.26, 10); t.cylinder(0, 0.4, 0, 0.14, 0.11, 1.9, 9);
    for (const e of [-0.12, 0.12]) t.bar([a[0] + e, a[1] + 0.12, a[2]], [tip[0] + e, tip[1], tip[2]], 0.035, 5).bar([a[0] + e, a[1] - 0.12, a[2]], [tip[0] + e, tip[1] - 0.1, tip[2]], 0.03, 5); for (let q = 0; q < 10; q++) { const k = q / 10, x = tip[0] * k, y = a[1] + (tip[1] - a[1]) * k, z = tip[2] * k; t.bar([x - 0.12, y - 0.11, z], [x + 0.12, y + 0.11, z], 0.015, 4); }
    t.bar(a, tail, 0.07, 6).bar([0, 3.3, 0], [tip[0] * 0.6, 4.9, tip[2] * 0.6], 0.01, 3).bar([0, 2.3, 0], [0, 3.3, 0], 0.03, 5); p.colour('#4b4f55').box(tail[0], tail[1] - 0.45, tail[2], 0.6, 0.6, 0.5); p.colour('#17181b').box(tip[0], tip[1] - 0.62, tip[2] + 0.1, 0.32, 0.4, 0.7).box(tip[0], tip[1] - 0.24, tip[2], 0.12, 0.2, 0.12);
    p.colour('#24272c').box(1.9, 0, 0.4, 0.7, 0.85, 0.5); p.colour('#c8541a').box(1.9, 0.3, 0.66, 0.5, 0.2, 0.01);
  });
  cast.add(m, 1.0, 0, -1.9, 0, 'hold', { dark: 5 }); cast.add(m, 2.0, 0, -0.3, 0, 'crew', { dark: 5 });
}

function lightTower(terrain: Terrain, x: number, z: number, major: Chunks): void {
  const y = terrain.height(x, z), kit = major.kit(x, z), h = 26;
  kit.at(at(x, y, z, Math.atan2(160 - x, 200 - z)), () => {
    kit.get('concrete').colour('#b8b4aa').box(0, -1, 0, 2.2, 1.4, 2.2, 0.6, 1);
    const t = kit.get('metal').colour('#9fa6ad');
    t.cylinder(0, 0.4, 0, 0.55, 0.32, h - 0.4, 12).cylinder(0, 0.4, 0, 0.8, 0.8, 0.08, 12); t.box(0, h, 0.2, 5.4, 0.25, 0.4).box(0, h + 2.6, 0.2, 5.4, 0.25, 0.4).box(0, h - 0.3, 0.9, 5.4, 0.05, 1.0); for (const e of [-2.6, 0, 2.6]) t.bar([e, h, 1.35], [e, h + 0.8, 1.35], 0.025, 4); t.bar([-2.7, h + 0.8, 1.35], [2.7, h + 0.8, 1.35], 0.025, 4); for (let q = 0; q < 70; q++) t.box(0, 2.4 + q * 0.33, -0.55 + (q * 0.33 * 0.23) / h, 0.36, 0.03, 0.03);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) { t.colour('#3a3d42').box(-1.95 + i * 1.3, h + 0.4 + j * 1.15, 0.45, 1.05, 0.95, 0.35); kit.get('glass').colour('#c9d4dc').box(-1.95 + i * 1.3, h + 0.48 + j * 1.15, 0.64, 0.88, 0.78, 0.03); t.colour('#9fa6ad'); }
  });
}

/** Two worn wheel tracks behind the barriers, where the recovery trucks and marshals drive round the lap. */
function serviceTrack({ track, terrain, layout, detail }: Scene): void {
  const rnd = mulberry32(313), id = new Matrix4(), step = 3.5, v = new Vector3(), up: V3 = [0, 1, 0];
  for (const side of [1, -1] as const) {
    let last: V3[] | null = null, wear = 1;
    for (let s = 0; s < track.length; s += step) {
      const stands = [layout.main, ...layout.stands].some((b) => b.side === side && s > b.from - 14 && s < b.to + 14), garden = layout.camps.some((c) => c.kind === 'garden' && c.side === side && s > c.from && s < c.to);
      if (stands || garden || (side === 1 && (s < 380 || s > track.length - 160)) || (side === -1 && s > track.length - 200)) { last = null; continue; }
      wear = Math.min(1, Math.max(0.25, wear + (rnd() - 0.5) * 0.35)); const wander = Math.sin(s * 0.021 + side) * 0.35, row: V3[] = [];
      for (const rut of [6.3, 7.9]) for (const e of [-1, 1]) { const w = (0.13 + 0.12 * wear) * (0.75 + rnd() * 0.5); v.setFromMatrixPosition(postFrame(track, terrain, { s, side, off: rut + wander + e * w })); row.push([v.x, v.y + 0.03, v.z]); }
      if (last) { const kit = detail.kit(row[0]![0], row[0]![2]), a = last, tone = 0.8 + rnd() * 0.25; kit.at(id, () => { const b = kit.get('plaster').colour('#7d6a49', tone); for (const q of [0, 2]) face(b, a[q]!, row[q]!, row[q + 1]!, a[q + 1]!, up); }); }
      last = row;
    }
  }
}

/** Press photographers with long lenses on monopods, crouched and standing where the braking is hardest. */
function photographers({ track, terrain, layout, detail, cast }: Scene): void {
  const rnd = mulberry32(58), bib = new Color('#d8e04a');
  layout.brakes.filter((b) => b.dist === 50).forEach((b) => {
    for (let q = 0; q < 4; q++) {
      const m = postFrame(track, terrain, { s: b.s + 9 + q * 1.5 + rnd() * 0.5, side: b.side, off: 1.0 + rnd() * 0.5 }), v = new Vector3().setFromMatrixPosition(m), kit = detail.kit(v.x, v.z); cast.add(m, 0, 0, 0, 0.35, 'phone', { shirt: bib });
      inside(kit, m, 0, 0, 0, 0.35, () => { kit.get('metal').colour('#2b2e33').bar([0, 0, 0.5], [0, 1.5, 0.42], 0.018, 5); const p = kit.get('paint').colour('#1a1b1e').box(0, 1.48, 0.32, 0.15, 0.13, 0.1); p.colour(q % 2 ? '#e4e2da' : '#1a1b1e').bar([0, 1.545, 0.37], [0, 1.545, 0.62], 0.05, 8).bar([0, 1.545, 0.62], [0, 1.545, 0.8], 0.07, 8); });
    }
  });
}
