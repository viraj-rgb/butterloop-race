import { BufferAttribute, BufferGeometry, Color, Group, InstancedMesh, type Material, Matrix4, Mesh, MeshStandardMaterial, type Texture, Vector3 } from 'three';
import { fbm, mulberry32, noise2, smoothstep } from '../../core/math.ts';
import type { Terrain } from '../../core/terrain.ts';
import { leafMaterial } from '../foliage-material.ts';
import { Kit, type KitMaterials } from '../kit.ts';
import { MeshBuilder } from '../mesh-builder.ts';
import type { QualityProfile } from '../quality.ts';
import { fenceTexture } from '../signs.ts';
import type { V3 } from './docks-chunks.ts';
import { CLIFF, CliffShape } from './dragon-rock.ts';

/**
 * The cutting above the cliff road: a skin of layered, jointed rock over the smooth land, and what road
 * builders hang on such a slope. Nothing here comes closer than a metre to the back of the barrier.
 */

const SEEPS = [1622, 1668, 1733, 1812, 1826, 1921, 1958, 1983] as const;

function skin(shape: CliffShape, ground: Material, quality: QualityProfile): Group {
  const g = new Group(), coarse = quality.lod < 0.7, ds = coarse ? 1.7 : 1.0, rows = coarse ? 34 : 58, part = 60;
  for (let from = CLIFF.from as number; from < CLIFF.to; from += part) {
    const to = Math.min(CLIFF.to, from + part), cols = Math.round((to - from) / ds), w = rows + 1, n = (cols + 1) * w, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), spl = new Float32Array(n * 4), grid: V3[] = [];
    // One column more on either side, for the slopes at the seams.
    for (let i = -1; i <= cols + 1; i++) for (let j = 0; j <= rows; j++) grid.push(shape.point(from + ((to - from) * i) / cols, j / rows).p);
    const at = (i: number, j: number): V3 => grid[(i + 1) * w + j]!;
    for (let i = 0; i <= cols; i++) for (let j = 0; j <= rows; j++) {
      const p = at(i, j), k = i * w + j, a = at(i + 1, j), b = at(i - 1, j), c = at(i, Math.min(rows, j + 1)), d = at(i, Math.max(0, j - 1)), s = from + ((to - from) * i) / cols;
      const ux = a[0] - b[0], uy = a[1] - b[1], uz = a[2] - b[2], vx = c[0] - d[0], vy = c[1] - d[1], vz = c[2] - d[2];
      let nx = vy * uz - vz * uy, ny = vz * ux - vx * uz, nz = vx * uy - vy * ux; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      pos.set(p, k * 3); nor.set([nx, ny, nz], k * 3);
      let wet = 0; for (const q of SEEPS) wet = Math.max(wet, 1 - smoothstep(0.4, 2.6, Math.abs(s - q + (noise2(p[1] / 2.5, q) - 0.5) * 2.4)));
      spl.set([0.5 * smoothstep(0.55, 0.9, ny) * noise2(p[0] / 4, p[2] / 4), 0, 0.25, wet * (1 - smoothstep(0.75, 0.95, j / rows))], k * 4);
    }
    const idx: number[] = [];
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) { const k = i * w + j; idx.push(k, k + 1, k + w, k + 1, k + w + 1, k + w); }
    const geo = new BufferGeometry(); geo.setAttribute('position', new BufferAttribute(pos, 3)); geo.setAttribute('normal', new BufferAttribute(nor, 3)); geo.setAttribute('splat', new BufferAttribute(spl, 4)); geo.setIndex(idx); geo.computeBoundingSphere();
    const mesh = new Mesh(geo, ground); mesh.castShadow = mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; g.add(mesh);
  }
  return g;
}

/** Square beam between two points, one side of it lying against the slope. */
function beam(b: MeshBuilder, p: V3, q: V3, w: number, d: number): void {
  const z = new Vector3(q[0] - p[0], q[1] - p[1], q[2] - p[2]), len = z.length(), side = new Vector3(-z.z, 0, z.x), old = b.matrix; z.normalize(); if (side.lengthSq() < 0.05 * len * len) side.set(1, 0, 0); side.normalize();
  const up = new Vector3().crossVectors(z, side).normalize(); side.crossVectors(up, z);
  b.matrix = new Matrix4().makeBasis(side, up, z).setPosition(p[0], p[1], p[2]); b.box(0, -d / 2, len / 2, w, d, len + w * 0.5, 0.8, 1); b.matrix = old;
}

/** Sprayed beams in a square grid with rubble between them: how a crumbling slope is held here. */
function lattice(shape: CliffShape, kit: Kit): void {
  const [a, b] = CLIFF.lattice, cols = 15, rows = 9, top = 0.80, rnd = mulberry32(31), q = (i: number, j: number, lift: number): V3 => shape.point(a + ((b - a) * i) / cols, 0.055 + ((top - 0.055) * j) / rows, lift).p, conc = kit.get('concrete'), stone = kit.get('stone'), metal = kit.get('metal'), paint = kit.get('paint');
  for (let i = 0; i <= cols; i++) for (let j = 0; j <= rows; j++) {
    const c = q(i, j, 0.28), stain = 0.72 + 0.2 * rnd() - 0.16 * smoothstep(0.55, 1, noise2(i * 0.7, 3));
    if (j < rows) { conc.colour('#b3b0a9', stain); beam(conc, c, q(i, j + 1, 0.28), 0.5, 0.42); }
    if (i < cols) { conc.colour('#b3b0a9', stain * 1.04); beam(conc, c, q(i + 1, j, 0.28), 0.46, 0.40); }
    // Anchor heads with a rust run below, one at every second crossing.
    if ((i + j) % 2 === 0) { const o = q(i, j, 0.58), e = q(i, j, 0.78); conc.colour('#b5b0a5', stain).bar(q(i, j, 0.3), o, 0.30, 8); metal.colour('#8d8a84').bar(o, e, 0.10, 8); paint.colour('#6a3d22', 0.7).bar([o[0], o[1] - 0.1, o[2]], [o[0], o[1] - 0.75 - rnd() * 0.5, o[2]], 0.035, 3); }
    if (i < cols && j < rows) {
      const p0 = q(i, j, 0.02), p1 = q(i + 1, j, 0.02), p2 = q(i + 1, j + 1, 0.02), p3 = q(i, j + 1, 0.02), v = 0.55 + rnd() * 0.3, mossy = rnd() < 0.45; stone.colour(mossy ? '#7d8560' : '#8f897e', v + 0.1).quad(p1, p0, p3, p2, 0.75, 1);
      if (j % 3 === 1 && i % 3 === 1) { const m: V3 = [(p0[0] + p2[0]) / 2, (p0[1] + p2[1]) / 2, (p0[2] + p2[2]) / 2], o = q(i + 0.5, j + 0.5, 0.42), dark: V3 = [o[0], o[1] - 0.05, o[2]]; paint.colour('#c9c6bc').bar(m, dark, 0.06, 8).colour('#2a2f22', 0.8).bar([o[0], o[1] - 0.12, o[2]], [(o[0] + p0[0] + p1[0]) / 3, p0[1] + 0.1, (o[2] + p0[2] + p1[2]) / 3], 0.05, 3); }
    }
  }
}

/** Steel mesh pinned over a loose face, with its cables, and a catch fence at the foot of another. */
function nets(terrain: Terrain, shape: CliffShape, kit: Kit): Group {
  const g = new Group(), tex = fenceTexture(), mat = new MeshStandardMaterial({ map: tex, color: '#8f948f', alphaTest: 0.35, side: 2, metalness: 0.5, roughness: 0.55, alphaToCoverage: true }), track = terrain.track, metal = kit.get('metal'), rnd = mulberry32(57);
  const sheet = (cols: number, rows: number, at: (i: number, j: number) => V3, u: number, v: number): void => {
    const b = new MeshBuilder(), id: number[] = [];
    for (let i = 0; i <= cols; i++) for (let j = 0; j <= rows; j++) { const p = at(i, j), a = at(Math.min(cols, i + 1), j), c = at(Math.max(0, i - 1), j), l = Math.hypot(a[0] - c[0], a[2] - c[2]) || 1; id.push(b.vertex(p, [-(a[2] - c[2]) / l, 0.2, (a[0] - c[0]) / l], (i / cols) * u, (j / rows) * v)); }
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) { const k = i * (rows + 1) + j; b.tri(id[k]!, id[k + rows + 1]!, id[k + 1]!); b.tri(id[k + 1]!, id[k + rows + 1]!, id[k + rows + 2]!); }
    const m = new Mesh(b.build(), mat); m.matrixAutoUpdate = false; g.add(m);
  };
  const [a, b] = CLIFF.net, cols = 40, rows = 22, len = b - a;
  // The net lies on the most prominent rock and bridges the hollows.
  const over = (i: number, j: number): V3 => { const s = a + (len * i) / cols, v = 0.09 + (0.78 * j) / rows; let best = shape.point(s, v, 0.16); for (const [ds, dv] of [[-1.2, 0], [1.2, 0], [0, 0.03], [0, -0.03]] as const) { const q = shape.point(s + ds, v + dv, 0.16); if (q.out < best.out) best = { ...best, out: q.out }; } const w = track.sample(track.wallR, s), p = track.pointAt(s, w + best.out); return [p.x, best.p[1], p.z]; };
  const grid: V3[][] = []; for (let i = 0; i <= cols; i++) { grid.push([]); for (let j = 0; j <= rows; j++) grid[i]!.push(over(i, j)); }
  sheet(cols, rows, (i, j) => grid[i]![j]!, len / 1.1, 20);
  for (let i = 0; i <= cols; i += 4) for (let j = 0; j < rows; j++) metal.colour('#7f847f').bar(grid[i]![j]!, grid[i]![j + 1]!, 0.022, 4);
  for (let j = 0; j <= rows; j += 4) for (let i = 0; i < cols; i++) metal.bar(grid[i]![j]!, grid[i + 1]![j]!, 0.022, 4);
  for (let i = 0; i <= cols; i += 4) for (let j = 0; j <= rows; j += 4) { const p = grid[i]![j]!; metal.colour('#a39c90').sphere(p[0], p[1], p[2], 0.13, 6, 0.8); }
  // Caught stones at the bottom of the net.
  for (let k = 0; k < 26; k++) { const i = Math.floor(rnd() * cols), p = grid[i]![0]!, r = 0.12 + rnd() * 0.2, q = shape.point(a + (len * i) / cols, 0.09, 0).p; kit.get('stone').colour('#8b857a', 0.7 + rnd() * 0.3).sphere((p[0] + q[0]) / 2, p[1] + r * 0.6 + rnd() * 0.5, (p[2] + q[2]) / 2, r, 5, 0.75); }

  // Catch fence on posts just behind the stone wall.
  const [c, d] = CLIFF.fence, bay = 3.8, n = Math.round((d - c) / bay), foot = (s: number, y: number, out = 1.05): V3 => { const w = track.sample(track.wallR, s), p = track.pointAt(s, w + out); return [p.x, terrain.height(p.x, p.z) + y, p.z]; };
  for (let i = 0; i <= n; i++) {
    const s = c + i * bay, p = foot(s, -0.5), t = foot(s, 3.2), o = track.pointAt(s, 0), m = new Matrix4().makeRotationY(Math.atan2(-o.tx, -o.tz)).setPosition(p[0], p[1], p[2]);
    kit.at(m, () => { const h = t[1] - p[1]; kit.get('metal').colour('#76807a').box(-0.075, 0, 0, 0.02, h, 0.16).box(0.075, 0, 0, 0.02, h, 0.16).box(0, 0, 0, 0.14, h, 0.02); kit.get('concrete').colour('#a29d92').box(0, 0, 0, 0.55, 0.62, 0.55, 0.7, 1); if (i % 4 === 0) kit.get('paint').colour('#d9a21c').box(-0.09, h - 0.5, 0, 0.012, 0.3, 0.14); });
    if (i < n) for (let k = 0; k < 6; k++) { const y = 0.45 + k * 0.52, e = foot(s, y), f = foot(s + bay, y); metal.colour('#8f958f').bar([e[0], e[1], e[2]], [f[0], f[1], f[2]], 0.016, 4); }
  }
  sheet(n * 2, 1, (i, j) => foot(c + (i * bay) / 2, 0.25 + j * 2.9, 1.09), (d - c) / 1.1, 2.7);
  return g;
}

/** Curtains of creeper: one hanging card cell of the leaf atlas, bent over the edge. */
function creeper(shape: CliffShape, leaves: Texture, quality: QualityProfile): InstancedMesh {
  const b = new MeshBuilder().colour('#ffffff'), rows = 4, id: number[] = [];
  // Strands of unequal length that start narrow and lean, so the top of a curtain is never one straight edge.
  const STRANDS = [[-0.42, 0, 2.5, -0.45, 0.10], [0.30, 0.34, 1.9, 0.55, -0.16], [0.02, -0.38, 1.35, 0.1, 0.32]] as const;
  STRANDS.forEach(([side, drop, long, turn, lean], c) => {
    for (let j = 0; j <= rows; j++) for (const u of [0, 1]) {
      const v = j / rows, x = (u - 0.5) * (0.38 + 0.80 * Math.sqrt(v)), z = 0.10 + 0.22 * Math.sin(v * 2.4) + c * 0.07;
      id.push(b.vertex([x * Math.cos(turn) + side + lean * v, -drop - v * long - (u - 0.5) * lean * 1.4, z + x * Math.sin(turn) * 0.4], [0, 0.35 - 0.5 * v, 0.94], (0.5 + (u - 0.5) * (0.40 + 0.56 * Math.sqrt(v))) / 4, 0.75 + v * 0.245, 0.75 + 0.35 * v));
    }
    for (let j = 0; j < rows; j++) { const k = c * (rows + 1) * 2 + j * 2; b.tri(id[k]!, id[k + 2]!, id[k + 1]!); b.tri(id[k + 1]!, id[k + 2]!, id[k + 3]!); }
  });
  const rnd = mulberry32(404), at: Matrix4[] = [], tint: Color[] = [], track = (s: number) => shape.point(s, 0.5).p;
  const want = Math.round(620 * Math.min(1, quality.foliage));
  for (let i = 0; i < want * 3 && at.length < want; i++) {
    const s = CLIFF.from + 12 + rnd() * (CLIFF.to - CLIFF.from - 24), v = 0.12 + rnd() * 0.68; if (s > CLIFF.net[0] && s < CLIFF.net[1] || fbm(s / 13, v * 3, 2) < 0.52 - 0.12 * v) continue;
    const { p, steep } = shape.point(s, v, 0.05); if (steep < 0.7 && v < 0.6) continue;
    const e = track(s + 1), f = track(s - 1), wide = 0.8 + rnd() * 0.9, yaw = Math.atan2(-(e[2] - f[2]), e[0] - f[0]) + Math.PI, k = 0.7 + rnd() * 0.9;
    at.push(new Matrix4().makeRotationY(yaw + (rnd() - 0.5) * 0.5).scale({ x: k * wide, y: k * (0.5 + rnd() * 0.9), z: k } as never).setPosition(p[0], p[1], p[2]));
    const turned = fbm(s / 26, 9 + v * 2, 2) + (rnd() - 0.5) * 0.22, lit = 0.95 + rnd() * 0.5; tint.push(turned > 0.63 ? new Color(1.8 * lit, 0.6 * lit, 0.32 * lit) : turned > 0.55 ? new Color(1.3 * lit, 0.92 * lit, 0.5 * lit) : new Color(0.80 * lit, 0.72 * lit, 0.66 * lit));
  }
  const mesh = new InstancedMesh(b.build(), leafMaterial(leaves, { from: 0, to: 420, blend: 40 }, quality.msaa > 0, 0.35), Math.max(1, at.length)); mesh.count = at.length;
  at.forEach((m, i) => { mesh.setMatrixAt(i, m); mesh.setColorAt(i, tint[i]!); }); mesh.computeBoundingSphere(); mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
  return mesh;
}

export function buildCliff(terrain: Terrain, ground: Material, mats: KitMaterials, leaves: Texture, quality: QualityProfile): Group {
  const g = new Group(), shape = new CliffShape(terrain), kit = new Kit();
  g.add(skin(shape, ground, quality)); lattice(shape, kit); g.add(nets(terrain, shape, kit), creeper(shape, leaves, quality), kit.build(mats));
  return g;
}
