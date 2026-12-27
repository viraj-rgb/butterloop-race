import { type BufferGeometry, type Camera, DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedMesh, type Material, Matrix4, type Vector3 } from 'three';
import { REFLECTED_LAYER } from './environment.ts';

/** Interleaved per-plant record: position, yaw, scale, and a colour tint. */
export const STRIDE = 8;

/** `material` receives the band this level is drawn in, so neighbouring levels can dither into each other. */
export interface LodPart { geometry: BufferGeometry; material: (from: number, to: number, blend: number) => Material; receive?: boolean }
export interface LodLevel { parts: LodPart[]; /** Drawn up to this distance (before the quality multiplier). */ to: number }
export interface ScatterOptions {
  levels: LodLevel[];
  /** Cheap geometry used only in shadow maps, by distance. */
  shadows?: { parts: { geometry: BufferGeometry; material: Material }[]; from: number; to: number }[];
  /** Metres over which neighbouring levels are dithered into each other. */
  blend: number;
  /** Show the coarser levels in the paint reflection. */
  reflected?: boolean;
  bound: number;
}

const m = new Matrix4();

const CELL = 40;

/**
 * Upper bound on the records between two distances of any point on the map: counts per 40 m cell, summed over a ring of
 * cells around every occupied one. Running totals along each row keep it quick for ten thousand plants.
 */
export function mostInBand(records: Float32Array, from: number, to: number): number {
  const n = records.length / STRIDE;
  if (to > 1500 || n === 0) return n;
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  const cell = (v: number): number => Math.floor(v / CELL);
  for (let o = 0; o < records.length; o += STRIDE) { const x = cell(records[o]!), z = cell(records[o + 2]!); x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  const w = x1 - x0 + 1, h = z1 - z0 + 1, before = new Uint32Array((w + 1) * h); // records in the row left of each cell
  for (let o = 0; o < records.length; o += STRIDE) before[(cell(records[o + 2]!) - z0) * (w + 1) + cell(records[o]!) - x0 + 1]!++;
  for (let z = 0; z < h; z++) for (let x = 1; x <= w; x++) before[z * (w + 1) + x]! += before[z * (w + 1) + x - 1]!;
  const span = (row: number, a: number, b: number): number => (b < a ? 0 : before[row + Math.min(w, Math.max(0, b + 1))]! - before[row + Math.min(w, Math.max(0, a))]!);
  // For each row of the ring: how far it reaches, and how much of its middle is nearer than `from`.
  const r = Math.ceil(to / CELL) + 1, reach: number[] = [], hole: number[] = [];
  for (let j = 0; j <= r; j++) {
    let a = -1, b = -1;
    for (let i = 0; i <= r; i++) {
      if (Math.hypot(Math.max(0, i - 1), Math.max(0, j - 1)) * CELL <= to) a = i;
      if (Math.hypot(i + 1, j + 1) * CELL < from) b = i;
    }
    reach.push(a); hole.push(b);
  }
  let best = 0;
  for (let z = 0; z < h; z++) for (let x = 0; x < w; x++) {
    if (span(z * (w + 1), x, x) === 0) continue;
    let sum = 0;
    for (let j = Math.max(-r, -z); j <= Math.min(r, h - 1 - z); j++) {
      const row = (z + j) * (w + 1), a = reach[Math.abs(j)]!, b = hole[Math.abs(j)]!;
      if (a >= 0) sum += span(row, x - a, x + a);
      if (b >= 0) sum -= span(row, x - b, x + b);
    }
    best = Math.max(best, sum);
  }
  return Math.min(n, best);
}

/**
 * One plant or rock species spread over the map. The instance buffers of each level are
 * refilled from the full list as the camera moves, so the GPU only sees what is near it.
 */
export class LodScatter {
  readonly group = new Group();
  private readonly data: Float32Array; private readonly n: number;
  private readonly opts: ScatterOptions;
  private readonly slots: { meshes: InstancedMesh[]; matrix: InstancedBufferAttribute; colour: InstancedBufferAttribute; from: number; to: number; count: number }[] = [];
  private readonly shadows: { matrix: InstancedBufferAttribute; from: number; to: number; count: number }[] = [];

  constructor(records: Float32Array, opts: ScatterOptions, scale: number) {
    this.data = records; this.n = records.length / STRIDE; this.opts = opts;
    let from = 0;
    for (const level of opts.levels) {
      const to = level.to * scale, cap = Math.max(1, mostInBand(records, from - opts.blend - 14, to + 14));
      const matrix = new InstancedBufferAttribute(new Float32Array(cap * 16), 16).setUsage(DynamicDrawUsage), colour = new InstancedBufferAttribute(new Float32Array(cap * 3), 3).setUsage(DynamicDrawUsage);
      const meshes = level.parts.map((p) => {
        const mesh = new InstancedMesh(p.geometry, p.material(from, to, opts.blend), 1);
        mesh.instanceMatrix = matrix; mesh.instanceColor = colour; mesh.count = 0;
        mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = p.receive ?? true; mesh.matrixAutoUpdate = false;
        if (from > 0 && opts.reflected) mesh.layers.enable(REFLECTED_LAYER);
        this.group.add(mesh);
        return mesh;
      });
      this.slots.push({ meshes, matrix, colour, from, to, count: 0 });
      from = to;
    }
    for (const sh of opts.shadows ?? []) {
      const cap = Math.max(1, mostInBand(records, sh.from - 20, sh.to + 20));
      const matrix = new InstancedBufferAttribute(new Float32Array(cap * 16), 16).setUsage(DynamicDrawUsage);
      const slot = { matrix, from: sh.from, to: sh.to, count: 0 };
      for (const p of sh.parts) {
        const mesh = new InstancedMesh(p.geometry, p.material, 1);
        mesh.instanceMatrix = matrix; mesh.frustumCulled = false; mesh.castShadow = true; mesh.matrixAutoUpdate = false;
        // Present in shadow maps only: the count drops to zero for the visible pass.
        mesh.onBeforeShadow = () => { mesh.count = slot.count; };
        mesh.onAfterShadow = () => { mesh.count = 0; };
        mesh.count = 0;
        this.group.add(mesh);
      }
      this.shadows.push(slot);
    }
  }

  /** Refills the instance buffers. Plants well behind the camera are skipped, but keep their shadow. */
  refill(camera: Camera, forward: Vector3): void {
    const { data, n, slots, shadows } = this, cx = camera.position.x, cy = camera.position.y, cz = camera.position.z, blend = this.opts.blend, margin = 14;
    for (const s of slots) s.count = 0;
    for (const s of shadows) s.count = 0;
    const fl = Math.hypot(forward.x, forward.z) || 1, fx = forward.x / fl, fz = forward.z / fl, last = Math.max(slots[slots.length - 1]!.to + margin, ...shadows.map((s) => s.to)), bound = this.opts.bound;
    for (let i = 0; i < n; i++) {
      const o = i * STRIDE, x = data[o]!, z = data[o + 2]!, dx = x - cx, dz = z - cz, d2 = dx * dx + dz * dz;
      if (d2 > last * last) continue;
      const y = data[o + 1]!, dist = Math.sqrt(d2 + (y - cy) * (y - cy)), along = dx * fx + dz * fz;
      let ready = false;
      const place = () => {
        if (ready) return; ready = true;
        const yaw = data[o + 3]!, k = data[o + 4]!, c = Math.cos(yaw) * k, s = Math.sin(yaw) * k, e = m.elements;
        e[0] = c; e[1] = 0; e[2] = -s; e[3] = 0; e[4] = 0; e[5] = k; e[6] = 0; e[7] = 0; e[8] = s; e[9] = 0; e[10] = c; e[11] = 0; e[12] = x; e[13] = y; e[14] = z; e[15] = 1;
      };
      for (const s of shadows) if (dist >= s.from && dist < s.to && (s.count + 1) * 16 <= s.matrix.array.length) { place(); (s.matrix.array as Float32Array).set(m.elements, s.count++ * 16); }
      // 100 degree half angle, plus the plant's own size: safe for fast camera turns between refills.
      if (along < -bound - 6 - 0.17 * dist) continue;
      for (const s of slots) {
        if (dist < s.from - blend - margin || dist > s.to + margin || (s.count + 1) * 16 > s.matrix.array.length) continue;
        place();
        (s.matrix.array as Float32Array).set(m.elements, s.count * 16);
        s.colour.array[s.count * 3] = data[o + 5]!; s.colour.array[s.count * 3 + 1] = data[o + 6]!; s.colour.array[s.count * 3 + 2] = data[o + 7]!;
        s.count++;
      }
    }
    for (const s of slots) {
      for (const mesh of s.meshes) { mesh.count = s.count; mesh.visible = s.count > 0; }
      s.matrix.clearUpdateRanges(); s.matrix.addUpdateRange(0, s.count * 16); s.matrix.needsUpdate = true;
      s.colour.clearUpdateRanges(); s.colour.addUpdateRange(0, s.count * 3); s.colour.needsUpdate = true;
    }
    for (const s of shadows) { s.matrix.clearUpdateRanges(); s.matrix.addUpdateRange(0, s.count * 16); s.matrix.needsUpdate = true; }
  }

  dispose(): void { for (const o of this.group.children) (o as InstancedMesh).dispose(); this.group.removeFromParent(); }
}
