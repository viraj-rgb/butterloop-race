import { Group, InstancedMesh, Matrix4, MeshStandardMaterial } from 'three';
import { mulberry32 } from '../../core/math.ts';
import { type Terrain, WATER_LEVEL } from '../../core/terrain.ts';
import { crowdTime } from '../buildings.ts';
import { INK, Kit, type KitMaterials } from '../kit.ts';
import type { Layout } from '../layout.ts';
import { MeshBuilder } from '../mesh-builder.ts';
import type { QualityProfile } from '../quality.ts';
import { patchMaterial } from '../shader-chunks.ts';
import { faceOut, inside, pose, sag, type V3 } from './docks-chunks.ts';
import { ExtraParts } from './dragon-cloth.ts';
import { paperLantern } from './dragon-lantern.ts';
import { onlookers } from './dragon-people.ts';
import { bench, choose, disc, type Rnd } from './dragon-props.ts';
import { gate } from './dragon-shrine.ts';

/** The lakeside: gate in the water, pier, jetties, moored boats, a tea house on stilts, reeds and herons. Local frames look out over the water along +z. */

const DECK = 1.05;

/** Planked walkway from z0 to z1 on driven piles. */
function walkway(kit: Kit, z0: number, z1: number, wide: number, r: Rnd, ladder = true): void {
  const w = kit.get('wood'), p = kit.get('paint'), n = Math.floor((z1 - z0) / 0.24);
  for (let i = 0; i < n; i++) w.colour('#8a6a4c', 0.72 + 0.4 * r()).box((r() - 0.5) * 0.05, DECK, z0 + (i + 0.5) * 0.24, wide + (r() - 0.5) * 0.08, 0.055, 0.215, 0.6, 1);
  for (const s of [-1, 1]) w.colour('#5d4532').box(s * (wide / 2 - 0.25), DECK - 0.2, (z0 + z1) / 2, 0.14, 0.2, z1 - z0, 0.5, 0.7);
  for (let z = z0 + 0.8; z < z1; z += 2.9) { for (const s of [-1, 1]) { w.colour('#5d4532').cylinder(s * (wide / 2 - 0.02), -5, z, 0.13, 0.115, 6.35, 8); w.colour('#2c241c').cylinder(s * (wide / 2 - 0.02), -0.5, z, 0.136, 0.134, 0.85, 8, false); w.colour('#6d5440').cylinder(s * (wide / 2 - 0.02), 1.35, z, 0.115, 0.06, 0.05, 8); } w.colour('#5d4532').box(0, DECK - 0.36, z, wide + 0.2, 0.17, 0.15, 0.5, 0.7).bar([-wide / 2, DECK - 0.4, z], [wide / 2, -0.4, z], 0.045, 5); }
  // Rope along one side, a tyre as a fender, a ladder at the head.
  for (let z = z0 + 0.8; z + 2.9 < z1; z += 2.9) sag(kit.get('plaster').colour('#b8a57c'), [wide / 2 - 0.02, 1.32, z], [wide / 2 - 0.02, 1.32, z + 2.9], 0.16, 0.022, 5); for (let k = 0; k < 2; k++) { const old = p.matrix; p.matrix = old.clone().multiply(new Matrix4().makeRotationY(0).setPosition(-wide / 2 - 0.14, 0.45, z0 + (z1 - z0) * (0.55 + k * 0.3))); disc(p.colour('#17181a'), 0, 0, 0, 0.3, 0.16, 12, 0.04); p.matrix = old; }
  if (!ladder) return;
  for (const s of [-0.22, 0.22]) kit.get('metal').colour('#9aa1a7').bar([wide * 0.3 + s, 1.9, z1 + 0.05], [wide * 0.3 + s, -1.2, z1 + 0.05], 0.025, 6); for (let k = 0; k < 6; k++) kit.get('metal').bar([wide * 0.3 - 0.22, 0.95 - k * 0.32, z1 + 0.05], [wide * 0.3 + 0.22, 0.95 - k * 0.32, z1 + 0.05], 0.018, 5);
}

/** Lapped-plank rowing boat, 4.6 m, floating on y = 0, bow along +z. */
function rowboat(): MeshBuilder {
  const b = new MeshBuilder(), n = 14, strakes = 4, hw = (t: number) => 0.74 * Math.sin(Math.PI * Math.min(1, 0.2 + t * 0.62)) * (1 - Math.max(0, t - 0.55) ** 1.7 * 3.6), keel = (t: number) => -0.17 + 0.5 * Math.max(0, t - 0.6) ** 1.6 * 2.6 + 0.1 * Math.max(0, 0.15 - t) * 4, sheer = (t: number) => 0.34 + 0.30 * (t - 0.42) ** 2 * 2.4;
  const at = (t: number, k: number, s: number, inset: number): V3 => { const f = k / strakes, w = Math.max(0.015, hw(t)); return [s * Math.max(0.01, w * Math.sin((0.16 + 0.84 * f) * Math.PI / 2) - inset), keel(t) + (sheer(t) - keel(t)) * f ** 1.25, (t - 0.5) * 4.6]; };
  for (const s of [-1, 1]) for (let k = 0; k < strakes; k++) for (let i = 0; i < n; i++) {
    const t0 = i / n, t1 = (i + 1) / n, lap = 0.018 * k, A = at(t0, k, s, -lap), B = at(t1, k, s, -lap), C = at(t1, k + 1, s, -lap - 0.008), D = at(t0, k + 1, s, -lap - 0.008), a = at(t0, k, s, 0.03), c = at(t1, k, s, 0.03), d = at(t1, k + 1, s, 0.03), e = at(t0, k + 1, s, 0.03);
    b.colour(k === strakes - 1 ? '#e8e2d2' : '#7a5236', 0.8 + 0.06 * k); if (s > 0) b.quad(B, A, D, C, 0.75, 1); else b.quad(A, B, C, D, 0.75, 1); b.colour('#9a7450', 0.7); if (s > 0) b.quad(a, c, d, e, 0.55, 0.95); else b.quad(c, a, e, d, 0.55, 0.95); if (k === strakes - 1) { b.colour('#5b3b26').bar(D, C, 0.03, 5); }
  }
  for (let i = 0; i < n; i++) { const A = at(i / n, 0, -1, 0.02), B = at(i / n, 0, 1, 0.02), C = at((i + 1) / n, 0, 1, 0.02), D = at((i + 1) / n, 0, -1, 0.02); b.colour('#8a6848', 0.6).quad(A, D, C, B); }
  { const A = at(0, strakes, -1, 0), B = at(0, strakes, 1, 0), C = at(0, 0, 1, 0), D = at(0, 0, -1, 0); b.colour('#6b4a30').quad(A, B, C, D).quad(D, C, B, A); }
  b.colour('#a37d56'); for (const z of [-1.4, -0.25, 0.95]) b.box(0, 0.12, z, 2 * hw(z / 4.6 + 0.5) - 0.1, 0.04, 0.26); for (const s of [-1, 1]) b.colour('#c9ad80').bar([s * 0.22, 0.2, -1.9], [s * 0.36, 0.26, 0.75], 0.022, 5).box(s * 0.38, 0.23, 1.05, 0.13, 0.03, 0.6); b.colour('#b8a57c').bar([0, 0.5, 2.2], [0.1, 0.2, 1.5], 0.02, 4);
  return b;
}

/** Boats ride the small waves with a slow heave and roll of their own; reeds bend. One program for both. */
function afloat(reed: boolean): MeshStandardMaterial {
  return patchMaterial(new MeshStandardMaterial({ vertexColors: true, roughness: reed ? 0.8 : 0.62, side: 2 }), {
    key: 'dragon-afloat', uniforms: { uT: crowdTime, uReed: { value: reed ? 1 : 0 } }, vertexPars: 'uniform float uT, uReed;',
    vertex: [['begin_vertex', `#self
      if (uReed > 0.5) { float up = max(0.0, position.y + 0.35), ph = uT * 1.5 + instanceMatrix[3].x * 0.35 + instanceMatrix[3].z * 0.27; transformed.x += up * up * (0.05 * sin(ph) + 0.03 * sin(ph * 2.3 + position.z * 3.0)); transformed.z += up * up * 0.03 * sin(ph * 1.3 + 1.0); }
      else { float who = instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.21, roll = 0.035 * sin(uT * 0.9 + who), nod = 0.02 * sin(uT * 0.63 + who * 1.7); transformed.y += 0.035 * sin(uT * 0.8 + who * 2.1) + transformed.x * roll + transformed.z * nod; transformed.x -= transformed.y * roll; }`],
      ['color_vertex', `#self
      if (uReed < 0.5) { float hue = fract(instanceMatrix[3].x * 0.371 + instanceMatrix[3].z * 0.217); vColor.rgb *= hue < 0.4 ? vec3(1.0) : hue < 0.6 ? vec3(0.58, 0.69, 0.76) : hue < 0.8 ? vec3(0.81, 0.55, 0.46) : vec3(0.62, 0.75, 0.58); }`]],
    fragmentPars: 'uniform float uReed;',
    fragment: [['lights_fragment_end', '#self\n#if NUM_DIR_LIGHTS > 0\n reflectedLight.directDiffuse += uReed * sunColour * sunShadow * material.diffuseColor * RECIPROCAL_PI * max(dot(-normal, sunDirView), 0.0) * 0.7;\n#endif']],
  });
}
function boats(at: readonly Matrix4[]): InstancedMesh {
  const mesh = new InstancedMesh(rowboat().build(), afloat(false), at.length); at.forEach((m, i) => mesh.setMatrixAt(i, m)); mesh.computeBoundingSphere(); mesh.castShadow = true; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; return mesh;
}

/** Reed clump: leaning blades and a few brown heads, a metre and a half tall. */
function reeds(at: readonly Matrix4[], fine: boolean): InstancedMesh {
  const b = new MeshBuilder(), r = mulberry32(66), n = fine ? 15 : 8;
  for (let i = 0; i < n; i++) {
    const a = r() * 6.283, d = r() * 0.42, x = Math.cos(a) * d, z = Math.sin(a) * d, h = 1.15 + r() * 0.9, lean = 0.1 + r() * 0.5, w = 0.016 + r() * 0.012, dx = Math.cos(a + r()), dz = Math.sin(a + r()), px = -dz, pz = dx, tone = choose(['#6f7a3a', '#8a8a48', '#586632', '#a59858'], r);
    const p = (t: number): V3 => [x + dx * lean * t * t, h * t - 0.35, z + dz * lean * t * t]; const seg = 3; for (let k = 0; k < seg; k++) { const A = p(k / seg), B = p((k + 1) / seg), w0 = w * (1 - (k / seg) ** 2 * 0.7), w1 = k === seg - 1 ? 0.002 : w * (1 - ((k + 1) / seg) ** 2 * 0.7); b.colour(tone).quad([A[0] - px * w0, A[1], A[2] - pz * w0], [A[0] + px * w0, A[1], A[2] + pz * w0], [B[0] + px * w1, B[1], B[2] + pz * w1], [B[0] - px * w1, B[1], B[2] - pz * w1], 0.45 + 0.55 * (k / seg), 0.45 + 0.55 * ((k + 1) / seg)); }
    if (i % 5 === 1) { const H = h * 1.08; b.colour('#8a8a48').bar([x, -0.3, z], [x + dx * 0.1, H, z + dz * 0.1], 0.008, 3).colour('#4a2f1c').bar([x + dx * 0.1, H - 0.12, z + dz * 0.1], [x + dx * 0.115, H + 0.12, z + dz * 0.115], 0.026, 5); }
  }
  const mesh = new InstancedMesh(b.build(), afloat(true), at.length); at.forEach((m, i) => mesh.setMatrixAt(i, m)); mesh.computeBoundingSphere(); mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; return mesh;
}

/** Grey heron on one long pair of legs, a metre tall; `fish` bends its neck to the water. */
function heron(kit: Kit, fish: boolean): void {
  const p = kit.get('plaster'); for (const x of [-0.04, 0.05]) p.colour('#4a4438').bar([x, -0.6, 0], [x, 0.42, 0.02], 0.011, 4); p.colour('#9aa3aa').bar([0, 0.5, -0.24], [0, 0.6, 0.12], 0.105, 8).colour('#3a4048').bar([0, 0.5, -0.4], [0, 0.55, -0.12], 0.06, 6); const neck: V3[] = fish ? [[0, 0.62, 0.14], [0, 0.72, 0.32], [0, 0.55, 0.5], [0, 0.32, 0.56]] : [[0, 0.62, 0.14], [0, 0.78, 0.24], [0, 0.88, 0.14], [0, 1.06, 0.2]];
  p.colour('#dfe3e4'); for (let i = 0; i < 3; i++) p.bar(neck[i]!, neck[i + 1]!, 0.032, 6); const h = neck[3]!, d: V3 = fish ? [0, -0.2, 0.06] : [0, -0.01, 0.2]; p.sphere(h[0], h[1], h[2], 0.045, 7).colour('#d79a34').bar(h, [h[0] + d[0], h[1] + d[1], h[2] + d[2]], 0.014, 4).colour('#22262b').bar(h, [h[0], h[1] + 0.02, h[2] - 0.14], 0.012, 4);
}

/** Tea house on stilts, open to the lake, warm inside. */
function teaHouse(kit: Kit, ex: ExtraParts): void {
  const w = kit.get('wood'), g = kit.get('glow'), y = DECK + 0.35, W = 7.4, D = 5.2, cz = 4.4; for (let i = 0; i < 4; i++) for (const z of [cz - D / 2 - 0.5, cz, cz + D / 2 + 0.5]) { w.colour('#5d4532').cylinder(-W / 2 - 0.4 + i * (W + 0.8) / 3, -5, z, 0.16, 0.15, 5.0 + y, 8); w.colour('#2c241c').cylinder(-W / 2 - 0.4 + i * (W + 0.8) / 3, -0.5, z, 0.168, 0.166, 0.8, 8, false); } w.colour('#8a6a4c').box(0, y - 0.1, cz, W + 1.8, 0.12, D + 1.9, 0.6, 1);
  for (let i = 0; i <= 4; i++) for (const s of [-1, 1]) w.colour(INK.timber).box(-W / 2 + (W * i) / 4, y, cz + s * D / 2, 0.16, 2.55, 0.16); for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { const x = -W / 2 + (W * (i + 0.5)) / 4, z = cz + s * D / 2; if ((i + (s > 0 ? 1 : 0)) % 3 !== 1) { g.colour('#f0c98a', 0.95).box(x, y + 0.45, z, W / 4 - 0.18, 1.75, 0.03); w.colour(INK.timberDark).box(x, y, z, W / 4 - 0.14, 0.45, 0.07); for (let k = 0; k < 4; k++) w.box(x - W / 8 + 0.18 + k * 0.45, y + 0.45, z, 0.03, 1.75, 0.06); for (let k = 0; k < 3; k++) w.box(x, y + 0.85 + k * 0.45, z, W / 4 - 0.16, 0.03, 0.06); } }
  for (const s of [-1, 1]) { kit.get('plaster').colour(INK.plaster).box(s * W / 2, y, cz, 0.12, 2.5, D - 0.1, 0.75, 1); w.colour(INK.timber).box(s * W / 2, y + 1.2, cz, 0.16, 0.12, D); } faceOut(g.colour('#8a5a30', 0.5), [-W / 2, y + 0.02, cz - D / 2], [W, 0, 0], [0, 0, D], [0, 1, 0]); g.colour('#ffd9a0', 2.2).sphere(0, y + 2.0, cz, 0.2, 8); for (const x of [-1.8, 1.6]) w.colour('#5b3b26').box(x, y, cz, 1.2, 0.34, 0.8);
  const p = kit.get('paint'); for (const z of [cz + D / 2 + 0.85]) { p.colour(INK.vermilion).bar([-W / 2 - 0.8, y + 0.8, z], [W / 2 + 0.8, y + 0.8, z], 0.045, 6).bar([-W / 2 - 0.8, y + 0.42, z], [W / 2 + 0.8, y + 0.42, z], 0.03, 5); for (let i = 0; i <= 8; i++) p.box(-W / 2 - 0.8 + i * (W + 1.6) / 8, y, z, 0.08, 0.85, 0.08); } for (const s of [-1, 1]) p.colour(INK.vermilion).bar([s * (W / 2 + 0.8), y + 0.8, cz - D / 2], [s * (W / 2 + 0.8), y + 0.8, cz + D / 2 + 0.85], 0.045, 6);
  w.colour('#7a4c2c').box(0, y + 2.5, cz, W + 0.5, 0.18, D + 0.5); kit.get('tile').colour(INK.slate).roof(0, y + 2.72, cz, W + 3.0, D + 3.0, 2.0, W * 0.5, 0.35, 0.16, 8); for (let i = 0; i < 4; i++) paperLantern(kit, -W / 2 - 0.6 + i * (W + 1.2) / 3, y + 2.55, cz + D / 2 + 1.0, 0.24); void ex;
}

export function buildShore(terrain: Terrain, layout: Layout, mats: KitMaterials, quality: QualityProfile): Group {
  const group = new Group(), track = terrain.track, fine = quality.lod >= 0.7, r = mulberry32(1206), kit = new Kit(), ex = new ExtraParts(), moored: Matrix4[] = [], folk: Matrix4[] = [], sitters: Matrix4[] = [];
  const out = (s: number, d: number): Matrix4 => { const p = track.pointAt(s, d); return pose(p.x, WATER_LEVEL, p.z, Math.atan2(-p.tx, -p.tz) - Math.PI / 2); }, on = (m: Matrix4, fn: () => void) => ex.at(m, () => kit.at(m, fn)), add = (list: Matrix4[], m: Matrix4, x: number, y: number, z: number, yaw: number) => list.push(m.clone().multiply(pose(x, y, z, yaw)));
  on(pose(layout.waterGate.x, -2.2, layout.waterGate.z, layout.waterGate.yaw), () => { gate(kit, 6.4, 13.5, 1.7, ex); for (const s of [-1, 1]) for (const z of [-3.4, 3.4]) kit.get('paint').colour(INK.vermilion).cylinder(s * 6.4, -5, z, 0.4, 0.36, 12.2, 12).box(s * 6.4, 5.6, 0, 0.34, 0.4, 7.4).colour(INK.dark).box(s * 6.4, 7.2, z, 1.1, 0.2, 1.1); });
  // The pier with its lamps, benches, anglers and boats.
  const P = pose(layout.pier.x, 0, layout.pier.z, layout.pier.yaw); on(P, () => {
    walkway(kit, -1.5, 30, 2.7, r); for (const z of [4.8, 13.4, 22, 29.2]) for (const s of [-1, 1]) { kit.get('wood').colour('#5d4532').box(s * 1.24, DECK, z, 0.13, 2.1, 0.13); kit.get('wood').bar([s * 1.24, 3.05, z], [s * 0.72, 3.05, z], 0.04, 5); paperLantern(kit, s * 0.78, 3.02, z, 0.23); } inside(kit, pose(0.6, DECK + 0.05, 17.5, -Math.PI / 2), () => bench(kit, 1.7));
    for (const [x, z] of [[-0.8, 29.3], [0.5, 29.5]] as const) kit.get('wood').colour('#c9a873').bar([x, 1.9, z], [x - 0.3, 3.4, z + 3.0], 0.014, 4);
  });
  add(folk, P, -0.8, DECK + 0.05, 29.1, 0.05); add(folk, P, 0.5, DECK + 0.05, 29.3, -0.1); add(folk, P, -0.5, DECK + 0.05, 10, Math.PI); add(folk, P, 0.3, DECK + 0.05, 10.4, Math.PI - 0.3); add(folk, P, 0.8, DECK + 0.05, 2, Math.PI); add(sitters, P, 0.6, DECK + 0.02, 17.6, -Math.PI / 2);
  for (const [x, z, a] of [[2.5, 9, 0.06], [2.6, 16.5, -0.1], [-2.6, 21, 0.12], [2.7, 25.5, Math.PI]] as const) add(moored, P, x, 0, z, a);
  // Smaller jetties along the shore, each with its boats; the tea house on the way to the park.
  for (const [s, d, len, wide] of [[112, -17.5, 13, 1.7], [402, -16.6, 12, 1.8], [486, -17.6, 11, 1.6]] as const) { const m = out(s, d); on(m, () => { walkway(kit, 0, len, wide, r); for (let i = 0; i < 3; i++) kit.get('wood').colour('#8a6a4c').box(0, 0.75 + i * 0.13, -1.1 + i * 0.4, wide, 0.1, 0.42); }); add(moored, m, wide / 2 + 1.0, 0, len * 0.45, 0.08); if (r() < 0.7) add(moored, m, -wide / 2 - 1.0, 0, len * 0.72, Math.PI + 0.1); add(folk, m, 0.1, DECK + 0.05, len - 0.6, r() - 0.5); }
  const tea = out(176, -19.5); on(tea, () => { teaHouse(kit, ex); walkway(kit, -4.0, 1.0, 1.8, r, false); }); for (const x of [-2.6, -1.8, 1.4, 2.2]) add(folk, tea, x, DECK + 0.4, 7.4, Math.PI + (r() - 0.5));
  for (const [s, d, a] of [[92, -47, 0.4], [216, -58, 1.3], [350, -52, -0.6], [436, -62, 2.0]] as const) moored.push(out(s, d).multiply(pose(0, 0, 0, a)));
  // Reeds in the shallows and on the wet bank, thick in some bays and missing in others.
  const beds: Matrix4[] = []; for (let s = -70; s < 590; s += fine ? 1.15 : 2.1) { const bay = Math.sin(s * 0.052) + 0.6 * Math.sin(s * 0.021 + 2) + 0.35 * Math.sin(s * 0.17); if (bay < -0.05 || Math.abs(s - 250) < 6 || Math.abs(s - 176) < 7 || Math.abs(s - 112) < 4 || Math.abs(s - 402) < 4 || Math.abs(s - 486) < 4) continue; for (let k = 0; k < 3; k++) { const d = -(17 + r() * 34), p = track.pointAt(s + r() * 1.6, d), h = terrain.height(p.x, p.z); if (h > 0.28 || h < -0.75) continue; beds.push(new Matrix4().makeRotationY(r() * 6.28).scale({ x: 1.1, y: 0.75 + 0.5 * r(), z: 1.1 } as never).setPosition(p.x, Math.max(h, WATER_LEVEL - 0.45) + 0.1, p.z)); } }
  for (const [s, fish] of [[74, false], [80, true], [306, false], [345, true], [352, false], [455, false]] as const) for (let d = -18; d > -48; d -= 1) { const p = track.pointAt(s, d), h = terrain.height(p.x, p.z); if (h < -0.12) { kit.at(pose(p.x, WATER_LEVEL + 0.12, p.z, s * 1.7), () => heron(kit, fish)); break; } }
  group.add(kit.build(mats, { shadow: true }), ex.build(), boats(moored), onlookers(folk), onlookers(sitters, 'sit')); if (beds.length) group.add(reeds(beds, fine)); return group;
}
