import { type BufferGeometry, Group, type Material, Matrix4, Mesh, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Kit, type KitMaterials } from '../kit.ts';
import type { MeshBuilder } from '../mesh-builder.ts';

/**
 * Shared by the docks and the mesa. Scenery is merged into one mesh per material and per square
 * of ground, so the camera only draws the squares in front of it.
 */
export type V3 = [number, number, number];

export class Chunks {
  private readonly kits = new Map<number, Kit>();
  private readonly size: number;
  constructor(size = 280) { this.size = size; }

  /** The kit of the square that holds (x, z). */
  kit(x: number, z: number): Kit {
    const key = Math.floor(x / this.size + 64) * 1024 + Math.floor(z / this.size + 64);
    let k = this.kits.get(key); if (!k) { k = new Kit(); this.kits.set(key, k); }
    return k;
  }

  /** Builds something in local coordinates placed by `m`, in the square of its origin. */
  at(m: Matrix4, fn: (kit: Kit) => void): void { const k = this.kit(m.elements[12]!, m.elements[14]!); k.at(m, () => fn(k)); }

  /** One mesh per material per square: buckets that share a material are merged too. */
  build(mats: KitMaterials, shadow = false): Group {
    const g = new Group();
    for (const k of this.kits.values()) {
      const by = new Map<Material, BufferGeometry[]>();
      for (const o of k.build(mats, { shadow }).children) { const m = o as Mesh, list = by.get(m.material as Material) ?? []; list.push(m.geometry); by.set(m.material as Material, list); }
      for (const [mat, list] of by) { const geo = list.length > 1 ? mergeGeometries(list)! : list[0]!; if (list.length > 1) for (const l of list) l.dispose(); geo.computeBoundingSphere(); const mesh = new Mesh(geo, mat); mesh.matrixAutoUpdate = false; mesh.castShadow = shadow; mesh.receiveShadow = true; g.add(mesh); }
    }
    return g;
  }
}

/** Placement matrix: position, then a turn about the vertical. */
export const pose = (x: number, y: number, z: number, yaw = 0, scale = 1): Matrix4 => new Matrix4().makeRotationY(yaw).scale(new Vector3(scale, scale, scale)).setPosition(x, y, z);

/**
 * A flat quad cut into a grid, so baked lamp light can fall across it in pools.
 * Corners counter-clockwise seen from the front; UVs in metres from the first corner.
 */
export function panel(b: MeshBuilder, a: V3, c: V3, d: V3, e: V3, nu: number, nv: number, shadeLow = 1, shadeHigh = 1): void {
  const ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2], vx = e[0] - a[0], vy = e[1] - a[1], vz = e[2] - a[2];
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
  const w = Math.hypot(ux, uy, uz), h = Math.hypot(vx, vy, vz), ou = (a[0] + a[2]) * 0.37, ov = a[1], idx: number[] = [];
  void d;
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const u = i / nu, v = j / nv;
    idx.push(b.vertex([a[0] + ux * u + vx * v, a[1] + uy * u + vy * v, a[2] + uz * u + vz * v], [nx, ny, nz], ou + w * u, ov + h * v, shadeLow + (shadeHigh - shadeLow) * v));
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const p = j * (nu + 1) + i, q = p + 1, r = p + nu + 1, s = r + 1; b.tri(idx[p]!, idx[q]!, idx[s]!); b.tri(idx[p]!, idx[s]!, idx[r]!); }
}

/** A box whose four sides are panels: long faces get `n` columns. */
export function gridBox(b: MeshBuilder, x: number, y: number, z: number, w: number, h: number, d: number, nx: number, nz: number, nv = 2, shadeLow = 0.7, shadeHigh = 1): void {
  const x0 = x - w / 2, x1 = x + w / 2, y1 = y + h, z0 = z - d / 2, z1 = z + d / 2;
  panel(b, [x0, y, z1], [x1, y, z1], [x1, y1, z1], [x0, y1, z1], nx, nv, shadeLow, shadeHigh);
  panel(b, [x1, y, z0], [x0, y, z0], [x0, y1, z0], [x1, y1, z0], nx, nv, shadeLow, shadeHigh);
  panel(b, [x1, y, z1], [x1, y, z0], [x1, y1, z0], [x1, y1, z1], nz, nv, shadeLow, shadeHigh);
  panel(b, [x0, y, z0], [x0, y, z1], [x0, y1, z1], [x0, y1, z0], nz, nv, shadeLow, shadeHigh);
  b.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], shadeHigh, shadeHigh);
}

/** A quad showing one cell of a texture atlas. `cell` is u0, v0, u1, v1 with v0 at the bottom. */
export function decal(b: MeshBuilder, a: V3, c: V3, d: V3, e: V3, cell: readonly [number, number, number, number], shift = 0): void {
  const ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2], vx = e[0] - a[0], vy = e[1] - a[1], vz = e[2] - a[2];
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
  const u0 = cell[0] + shift, v0 = cell[1] + shift, u1 = cell[2] + shift, v1 = cell[3] + shift, n: V3 = [nx, ny, nz];
  const i0 = b.vertex(a, n, u0, v0), i1 = b.vertex(c, n, u1, v0), i2 = b.vertex(d, n, u1, v1), i3 = b.vertex(e, n, u0, v1);
  b.tri(i0, i1, i2); b.tri(i0, i2, i3);
}

/** Wire hanging between two points. */
export function sag(b: MeshBuilder, a: V3, c: V3, drop: number, r: number, n = 8, each?: (p: V3, i: number) => void): void {
  const q = (t: number): V3 => [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t - drop * 4 * t * (1 - t), a[2] + (c[2] - a[2]) * t];
  for (let i = 0; i < n; i++) { b.bar(q(i / n), q((i + 1) / n), r, 3); if (each && i > 0) each(q(i / n), i); }
}

/** Docks reuse the kit's material slots for their own surfaces. */
export const SLOT = { box: 'tile', iron: 'plaster', label: 'stone', neon: 'wood' } as const;

const STUFFS = ['wood', 'plaster', 'tile', 'stone', 'concrete', 'paint', 'metal', 'glow', 'glass'] as const;
/** Builds a part placed relative to the current placement, then puts the placement back. */
export function inside(kit: Kit, local: Matrix4, fn: () => void): void {
  const outer = kit.get('paint').matrix.clone(), inner = outer.clone().multiply(local);
  for (const s of STUFFS) kit.get(s).matrix = inner;
  fn();
  for (const s of STUFFS) kit.get(s).matrix = outer;
}

/** Adds a quad whose front faces along `n`, whatever order the edges were given in. */
export function faceOut(b: MeshBuilder, p: V3, u: V3, v: V3, n: V3, lo = 1, hi = 1): void {
  const c: V3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], flip = c[0] * n[0] + c[1] * n[1] + c[2] * n[2] < 0;
  const a: V3 = flip ? [p[0] + u[0], p[1] + u[1], p[2] + u[2]] : p, w: V3 = flip ? [-u[0], -u[1], -u[2]] : u;
  b.quad(a, [a[0] + w[0], a[1] + w[1], a[2] + w[2]], [a[0] + w[0] + v[0], a[1] + w[1] + v[1], a[2] + w[2] + v[2]], [a[0] + v[0], a[1] + v[1], a[2] + v[2]], lo, hi);
}
/** Neon decals carry this offset in their UVs; anything else on the neon material shows plain vertex colour. */
export const NEON_UV = 1000;
