import { BufferAttribute, BufferGeometry, Group, type Material, Mesh } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, clamp01, fbm, smoothstep } from '../core/math.ts';
import type { Terrain } from '../core/terrain.ts';
import type { MapId } from '../core/modes.ts';
import type { ZoneName } from '../core/track.ts';
import { CLIFF } from './places/dragon-rock.ts';
import { stripApron } from './places/strip-plan.ts';

const TILE = 80;

type Splat = [number, number, number, number];

/** How much each surface shows. The four numbers mean what the place's ground shader says they mean. */
const SPLATS: Readonly<Record<MapId, (terrain: Terrain, x: number, z: number, height: number, zone: ZoneName | null, outside: number) => Splat>> = {
  // Maple litter, gravel or sand, forest floor, wetness.
  dragon: (_t, x, z, height, zone, outside) => {
    const litter = zone === 'maples' || zone === 'shrine' ? 0.75 * (1 - smoothstep(30, 90, outside)) : 0.12 * fbm(x / 60, z / 60, 2);
    const shore = 1 - smoothstep(0.7, 2.0, height), yard = zone === 'village' ? 0.62 * (1 - smoothstep(6, 26, outside)) : 0;
    return [litter, Math.max(shore, yard), clamp01((fbm(x / 90 + 9, z / 90, 3) - 0.42) * 4) * smoothstep(6, 40, outside), 1 - smoothstep(0.05, 0.55, height)];
  },
  // Mown grass, gravel, forest floor.
  ring: (_t, x, z, _h, zone, outside) => [zone ? 1 - smoothstep(20, 46, outside) : 0, 0, clamp01((fbm(x / 90 + 9, z / 90, 3) - 0.44) * 4) * smoothstep(40, 90, outside), 0],
  // Damage, bay markings.
  docks: (_t, x, z, _h, zone, outside) => [fbm(x / 40, z / 40, 2), zone === 'yard' || zone === 'stacks' ? smoothstep(1, 3, outside) : 0, 0, 0],
  // Cracked earth, pebbles, scrub, damp river bed.
  mesa: (_t, x, z, _h, zone, outside) => {
    const wash = zone === 'wash' ? 1 - smoothstep(16, 44, outside) : 0;
    return [clamp01((fbm(x / 110 + 2, z / 110, 3) - 0.5) * 4) + wash * 0.6, Math.max(0.42 * fbm(x / 30, z / 30 + 7, 2) * (zone === 'canyon' ? 1.6 : 0.8), wash * smoothstep(0.42, 0.62, fbm(x / 16, z / 16, 2))), 0, wash];
  },
  arena: () => [0, 0, 0, 0],
  // Mown grass, concrete, rough grass.
  strip: (_t, x, z, _h, zone, outside) => [zone ? 1 - smoothstep(30, 60, outside) : 0, stripApron(x, z), clamp01((fbm(x / 90 + 9, z / 90, 3) - 0.44) * 4) * smoothstep(40, 90, outside), 0],
};
export function splatAt(terrain: Terrain, x: number, z: number, height: number, s: number, outside: number): Splat {
  return SPLATS[terrain.track.def.id](terrain, x, z, height, outside < 200 ? terrain.track.zone[terrain.track.index(s)]! : null, outside);
}

function gridIndex(cols: number, rows: number): Uint32Array {
  const idx = new Uint32Array(cols * rows * 6);
  let o = 0;
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const a = j * (cols + 1) + i, b = a + 1, c = a + cols + 1, d = c + 1;
    idx[o++] = a; idx[o++] = c; idx[o++] = b; idx[o++] = b; idx[o++] = c; idx[o++] = d;
  }
  return idx;
}

function buildTile(terrain: Terrain, x0: number, z0: number, seg: number): BufferGeometry {
  const step = TILE / seg, w = seg + 3, h = new Float32Array(w * w), info = new Float32Array(w * w * 2), dragon = terrain.track.def.id === 'dragon';
  for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) {
    const g = terrain.ground(x0 + (i - 1) * step, z0 + (j - 1) * step), k = j * w + i;
    // Sink below the road ribbon, which carries the drivable surface and the verge.
    const deck = g.s > terrain.bridge.from + 1 && g.s < terrain.bridge.to - 1;
    h[k] = g.height - (g.outside < 1.6 && !deck ? 0.6 : 0);
    // The cliff has a skin of its own. This coarser grid stays behind it, and low at its foot, or its corners would come through rock and kerb wall.
    if (dragon && g.d > 0 && g.outside > 0 && g.outside < 19 && g.s > CLIFF.from && g.s < CLIFF.to) {
      const skin = smoothstep(CLIFF.from, CLIFF.from + 26, g.s) * (1 - smoothstep(CLIFF.to - 22, CLIFF.to, g.s));
      h[k] = g.outside < 3 && skin === 1 ? Math.min(h[k]!, terrain.track.surfaceHeight(g.s, g.d - g.outside) - 0.6) : h[k]! - 0.9 * skin * (1 - smoothstep(13, 19, g.outside));
    }
    info[k * 2] = g.s; info[k * 2 + 1] = g.outside;
  }
  const n = seg + 1, skirt = n * 4;
  const pos = new Float32Array((n * n + skirt) * 3), nor = new Float32Array((n * n + skirt) * 3), spl = new Float32Array((n * n + skirt) * 4);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = (j + 1) * w + i + 1, o = j * n + i, x = x0 + i * step, z = z0 + j * step, y = h[k]!;
    pos.set([x, y, z], o * 3);
    const nx = h[k - 1]! - h[k + 1]!, nz = h[k - w]! - h[k + w]!, l = Math.hypot(nx, 2 * step, nz);
    nor.set([nx / l, (2 * step) / l, nz / l], o * 3);
    spl.set(splatAt(terrain, x, z, y, info[k * 2]!, info[k * 2 + 1]!), o * 4);
  }
  const base = gridIndex(seg, seg);
  // Skirts hide the hairline gaps between tiles of different resolution.
  const extra: number[] = [];
  let q = n * n;
  const edge = (pick: (i: number) => number, flip: boolean) => {
    const start = q;
    for (let i = 0; i < n; i++) {
      const src = pick(i);
      pos.set([pos[src * 3]!, pos[src * 3 + 1]! - 6, pos[src * 3 + 2]!], q * 3);
      nor.set([nor[src * 3]!, nor[src * 3 + 1]!, nor[src * 3 + 2]!], q * 3);
      spl.set([spl[src * 4]!, spl[src * 4 + 1]!, spl[src * 4 + 2]!, spl[src * 4 + 3]!], q * 4);
      if (i > 0) {
        const a = pick(i - 1), b = src, c = start + i - 1, d = start + i;
        if (flip) extra.push(a, c, b, b, c, d); else extra.push(a, b, c, b, d, c);
      }
      q++;
    }
  };
  edge((i) => i, false); edge((i) => (n - 1) * n + i, true); edge((i) => i * n, true); edge((i) => i * n + n - 1, false);
  const index = new Uint32Array(base.length + extra.length);
  index.set(base); index.set(extra, base.length);
  return geometry(pos, nor, spl, index);
}

function geometry(pos: Float32Array, nor: Float32Array, spl: Float32Array, index: Uint32Array): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('normal', new BufferAttribute(nor, 3));
  g.setAttribute('splat', new BufferAttribute(spl, 4));
  g.setIndex(new BufferAttribute(index, 1));
  g.computeBoundingSphere();
  return g;
}

/** Ring mesh from the edge of the detailed tiles out to the volcano and mountains. */
function buildFar(terrain: Terrain): BufferGeometry {
  const { x0, x1, z0, z1 } = terrain.bounds, A = 640, Rn = 120, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, r0 = Math.min(x1 - x0, z1 - z0) / 2 - 160, r1 = terrain.land.far;
  const n = (A + 1) * (Rn + 1), pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), spl = new Float32Array(n * 4);
  for (let j = 0; j <= Rn; j++) for (let i = 0; i <= A; i++) {
    const f = j / Rn, r = r0 * Math.pow(r1 / r0, f), a = (i / A) * Math.PI * 2;
    const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
    let y = terrain.natural(x, z);
    // Tuck under the detailed tiles.
    const inside = Math.min(x - x0, x1 - x, z - z0, z1 - z);
    if (inside > 0) y -= clamp(inside * 0.3, 2, 60);
    const k = j * (A + 1) + i;
    pos.set([x, y, z], k * 3);
    spl.set(splatAt(terrain, x, z, y, 0, 999), k * 4);
  }
  const W = A + 1;
  for (let j = 0; j <= Rn; j++) for (let i = 0; i <= A; i++) {
    const k = j * W + i, l = j * W + ((i - 1 + A) % A), r = j * W + ((i + 1) % A), u = Math.min(Rn, j + 1) * W + i, d = Math.max(0, j - 1) * W + i;
    const p = (q: number, c: number) => pos[q * 3 + c]!;
    const ax = p(r, 0) - p(l, 0), ay = p(r, 1) - p(l, 1), az = p(r, 2) - p(l, 2), bx = p(u, 0) - p(d, 0), by = p(u, 1) - p(d, 1), bz = p(u, 2) - p(d, 2);
    let nx = by * az - bz * ay, ny = bz * ax - bx * az, nz = bx * ay - by * ax;
    const len = Math.hypot(nx, ny, nz) || 1, sg = ny < 0 ? -1 : 1;
    nx *= sg / len; ny *= sg / len; nz *= sg / len;
    nor.set([nx, ny, nz], k * 3);
  }
  const idx = gridIndex(A, Rn);
  for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]!; idx[i + 1] = idx[i + 2]!; idx[i + 2] = t; }
  return geometry(pos, nor, spl, idx);
}

export async function buildTerrainMeshes(terrain: Terrain, material: Material, breathe: (f: number) => Promise<void>): Promise<Group> {
  const group = new Group();
  const NEAR_BOUNDS = terrain.bounds, cols = (NEAR_BOUNDS.x1 - NEAR_BOUNDS.x0) / TILE, rows = (NEAR_BOUNDS.z1 - NEAR_BOUNDS.z0) / TILE;
  // Coarse tiles away from the road are drawn in bigger blocks: fewer draw calls for slow processors.
  const blocks = new Map<string, BufferGeometry[]>();
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const x0 = NEAR_BOUNDS.x0 + i * TILE, z0 = NEAR_BOUNDS.z0 + j * TILE;
      let dist = 999;
      for (const [a, b] of [[0.5, 0.5], [0, 0], [1, 0], [0, 1], [1, 1], [0.5, 0], [0.5, 1], [0, 0.5], [1, 0.5]] as const) dist = Math.min(dist, terrain.ground(x0 + a * TILE, z0 + b * TILE).outside);
      const seg = dist < 45 ? 36 : dist < 120 ? 20 : 10, size = seg === 36 ? 1 : seg === 20 ? 2 : 4, key = `${size}:${Math.floor(i / size)}:${Math.floor(j / size)}`;
      const block = blocks.get(key) ?? []; block.push(buildTile(terrain, x0, z0, seg)); blocks.set(key, block);
    }
    await breathe((j + 1) / (rows + 1));
  }
  for (const parts of blocks.values()) {
    const g = parts.length === 1 ? parts[0]! : mergeGeometries(parts); g.computeBoundingSphere();
    const mesh = new Mesh(g, material); mesh.receiveShadow = true; mesh.castShadow = true; mesh.matrixAutoUpdate = false;
    group.add(mesh);
  }
  if (terrain.land.far > 0) { const far = new Mesh(buildFar(terrain), material); far.matrixAutoUpdate = false; far.receiveShadow = false; group.add(far); }
  await breathe(1);
  return group;
}
