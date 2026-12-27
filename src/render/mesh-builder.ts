import { BufferAttribute, BufferGeometry, Color, Matrix4, Vector3 } from 'three';

type V3 = readonly [number, number, number];
const c = new Color();

/** Collects flat-shaded and smooth parts into one buffer. UVs are in metres so scans keep their scale. */
export class MeshBuilder {
  private pos: number[] = []; private nor: number[] = []; private uv: number[] = []; private col: number[] = []; private idx: number[] = [];
  private r = 1; private g = 1; private b = 1;
  /** Applied to everything added while set. */
  matrix = new Matrix4();
  private readonly v = new Vector3(); private readonly n = new Vector3();

  get empty(): boolean { return this.idx.length === 0; }
  get triangles(): number { return this.idx.length / 3; }
  get vertices(): number { return this.pos.length / 3; }

  colour(hex: string, gain = 1): this { c.set(hex); this.r = c.r * gain; this.g = c.g * gain; this.b = c.b * gain; return this; }

  vertex(p: V3, n: V3, u: number, w: number, shade = 1): number {
    this.v.set(p[0], p[1], p[2]).applyMatrix4(this.matrix);
    this.n.set(n[0], n[1], n[2]).transformDirection(this.matrix);
    this.pos.push(this.v.x, this.v.y, this.v.z); this.nor.push(this.n.x, this.n.y, this.n.z);
    this.uv.push(u, w); this.col.push(this.r * shade, this.g * shade, this.b * shade);
    return this.pos.length / 3 - 1;
  }
  tri(a: number, b: number, d: number): void { this.idx.push(a, b, d); }

  /** Counter-clockwise corners seen from outside. Shades darken corners a and b, then c and d. */
  quad(a: V3, b: V3, d: V3, e: V3, shadeLow = 1, shadeHigh = 1): this {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = e[0] - a[0], vy = e[1] - a[1], vz = e[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const w = Math.hypot(ux, uy, uz), h = Math.hypot(vx, vy, vz), n: V3 = [nx, ny, nz];
    // Anchor UVs to position so neighbouring pieces do not repeat identically.
    const ou = (a[0] + a[2]) * 0.37, ov = a[1];
    const i0 = this.vertex(a, n, ou, ov, shadeLow), i1 = this.vertex(b, n, ou + w, ov, shadeLow), i2 = this.vertex(d, n, ou + w, ov + h, shadeHigh), i3 = this.vertex(e, n, ou, ov + h, shadeHigh);
    this.idx.push(i0, i1, i2, i0, i2, i3);
    return this;
  }

  box(x: number, y: number, z: number, w: number, h: number, d: number, shadeLow = 1, shadeHigh = 1): this {
    const x0 = x - w / 2, x1 = x + w / 2, y0 = y, y1 = y + h, z0 = z - d / 2, z1 = z + d / 2;
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], shadeLow, shadeHigh);
    this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], shadeLow, shadeHigh);
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], shadeLow, shadeHigh);
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], shadeLow, shadeHigh);
    this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], shadeHigh, shadeHigh);
    this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], shadeLow, shadeLow);
    return this;
  }

  /** Tapered round column standing on (x, y, z). */
  cylinder(x: number, y: number, z: number, r0: number, r1: number, h: number, seg = 12, caps = true): this {
    const ring: number[] = [];
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2, cx = Math.cos(a), sz = Math.sin(a), n: V3 = [cx, (r0 - r1) / h, sz];
      ring.push(this.vertex([x + cx * r0, y, z + sz * r0], n, (i / seg) * r0 * 6.28, 0), this.vertex([x + cx * r1, y + h, z + sz * r1], n, (i / seg) * r0 * 6.28, h));
    }
    for (let i = 0; i < seg; i++) { const a = ring[i * 2]!, b = ring[i * 2 + 1]!, d = ring[i * 2 + 2]!, e = ring[i * 2 + 3]!; this.idx.push(a, b, d, d, b, e); }
    if (caps && r1 > 0.001) {
      const m = this.vertex([x, y + h, z], [0, 1, 0], 0, 0); let prev = -1, first = -1;
      for (let i = 0; i <= seg; i++) { const a = (i / seg) * Math.PI * 2; const k = this.vertex([x + Math.cos(a) * r1, y + h, z + Math.sin(a) * r1], [0, 1, 0], Math.cos(a) * r1, Math.sin(a) * r1); if (prev >= 0) this.idx.push(m, k, prev); else first = k; prev = k; }
      void first;
    }
    return this;
  }

  sphere(x: number, y: number, z: number, r: number, seg = 10, squash = 1): this {
    const rows = Math.max(4, Math.round(seg * 0.6)), at: number[][] = [];
    for (let j = 0; j <= rows; j++) { const p = (j / rows) * Math.PI, row: number[] = []; for (let i = 0; i <= seg; i++) { const a = (i / seg) * Math.PI * 2, nx = Math.sin(p) * Math.cos(a), ny = Math.cos(p), nz = Math.sin(p) * Math.sin(a); row.push(this.vertex([x + nx * r, y + ny * r * squash, z + nz * r], [nx, ny, nz], i / seg, j / rows)); } at.push(row); }
    for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) { const a = at[j]![i]!, b = at[j]![i + 1]!, d = at[j + 1]![i]!, e = at[j + 1]![i + 1]!; this.idx.push(a, b, d, b, e, d); }
    return this;
  }

  /** Round bar between two points. */
  bar(a: V3, b: V3, r: number, seg = 6, ends = false): this {
    const d = new Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), len = d.length(); d.normalize();
    const u = new Vector3(Math.abs(d.y) > 0.9 ? 1 : 0, Math.abs(d.y) > 0.9 ? 0 : 1, 0).cross(d).normalize(), w = new Vector3().crossVectors(d, u), ring: number[] = [];
    for (let i = 0; i <= seg; i++) {
      const t = (i / seg) * Math.PI * 2, cx = Math.cos(t), sx = Math.sin(t), n: V3 = [u.x * cx + w.x * sx, u.y * cx + w.y * sx, u.z * cx + w.z * sx];
      ring.push(this.vertex([a[0] + n[0] * r, a[1] + n[1] * r, a[2] + n[2] * r], n, i / seg, 0), this.vertex([b[0] + n[0] * r, b[1] + n[1] * r, b[2] + n[2] * r], n, i / seg, len));
    }
    for (let i = 0; i < seg; i++) { const p = ring[i * 2]!, q = ring[i * 2 + 1]!, s = ring[i * 2 + 2]!, t = ring[i * 2 + 3]!; this.idx.push(p, s, q, s, t, q); }
    if (ends) for (const [c, k] of [[a, -1], [b, 1]] as const) {
      const n: V3 = [d.x * k, d.y * k, d.z * k], mid = this.vertex([c[0], c[1], c[2]], n, 0.5, 0.5), rim: number[] = [];
      for (let i = 0; i <= seg; i++) { const t = (i / seg) * Math.PI * 2, x = Math.cos(t) * r, y = Math.sin(t) * r; rim.push(this.vertex([c[0] + u.x * x + w.x * y, c[1] + u.y * x + w.y * y, c[2] + u.z * x + w.z * y], n, 0, 0)); }
      for (let i = 0; i < seg; i++) if (k > 0) this.idx.push(mid, rim[i]!, rim[i + 1]!); else this.idx.push(mid, rim[i + 1]!, rim[i]!);
    }
    return this;
  }

  /**
   * Curved hip-and-gable style roof over a w x d rectangle centred at (x, z), eaves at y.
   * `lift` raises the corners, giving the swept eaves of a temple.
   */
  roof(x: number, y: number, z: number, w: number, d: number, h: number, ridge: number, lift: number, thick = 0.16, seg = 8): this {
    const P = (u: number, v: number, off: number): V3 => {
      // u along the eave -1..1, v from eave 0 to ridge 1, off selects the side.
      const curve = 1 - Math.pow(1 - v, 1.55) * 1, yy = y + h * (v * 0.35 + 0.65 * v * v) * 1 + lift * Math.pow(Math.abs(u), 3) * (1 - v) ** 2;
      void curve;
      const hx = (w / 2) * (1 - v) + (ridge / 2) * v, hz = (d / 2) * (1 - v);
      switch (off) { case 0: return [x + u * hx, yy, z + hz]; case 1: return [x - u * hx, yy, z - hz]; case 2: return [x + hx, yy, z - u * hz]; default: return [x - hx, yy, z + u * hz]; }
    };
    const rows = 5;
    for (let side = 0; side < 4; side++) {
      const grid: number[][] = [], under: number[][] = [];
      for (let j = 0; j <= rows; j++) {
        const row: number[] = [], low: number[] = [];
        for (let i = 0; i <= seg; i++) {
          const u = (i / seg) * 2 - 1, v = j / rows, p = P(u, v, side), e = 0.02;
          const a = P(Math.min(1, u + e), v, side), b = P(Math.max(-1, u - e), v, side), q = P(u, Math.min(1, v + e), side), o = P(u, Math.max(0, v - e), side);
          const ax = a[0] - b[0], ay = a[1] - b[1], az = a[2] - b[2], bx = q[0] - o[0], by = q[1] - o[1], bz = q[2] - o[2];
          let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
          if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
          const run = u * (side < 2 ? w / 2 : d / 2), slope = v * Math.hypot(h, d / 2);
          row.push(this.vertex(p, [nx, ny, nz], run, slope));
          low.push(this.vertex([p[0], p[1] - thick, p[2]], [0, -1, 0], run, slope, 0.35));
        }
        grid.push(row); under.push(low);
      }
      for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) {
        const a = grid[j]![i]!, b = grid[j]![i + 1]!, e = grid[j + 1]![i]!, g = grid[j + 1]![i + 1]!;
        this.idx.push(a, b, g, a, g, e);
        if (j < 2) { const a2 = under[j]![i]!, b2 = under[j]![i + 1]!, e2 = under[j + 1]![i]!, g2 = under[j + 1]![i + 1]!; this.idx.push(a2, g2, b2, a2, e2, g2); }
      }
      for (let i = 0; i < seg; i++) { const u0 = (i / seg) * 2 - 1, u1 = ((i + 1) / seg) * 2 - 1, a = P(u0, 0, side), b = P(u1, 0, side); this.quad([a[0], a[1] - thick, a[2]], [b[0], b[1] - thick, b[2]], b, a, 0.6, 0.8); }
    }
    return this;
  }

  /** Straight gable roof running along x. */
  gable(x: number, y: number, z: number, w: number, d: number, h: number, thick = 0.14): this {
    const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2, t = thick;
    this.quad([x0, y, z1], [x1, y, z1], [x1, y + h, z], [x0, y + h, z]);
    this.quad([x1, y, z0], [x0, y, z0], [x0, y + h, z], [x1, y + h, z]);
    this.quad([x0, y - t, z1], [x1, y - t, z1], [x1, y, z1], [x0, y, z1], 0.6, 0.7);
    this.quad([x1, y - t, z0], [x0, y - t, z0], [x0, y, z0], [x1, y, z0], 0.6, 0.7);
    for (const [xx, s] of [[x0, -1], [x1, 1]] as const) {
      const A: V3 = [xx, y - t, z1], B: V3 = [xx, y, z1], C: V3 = [xx, y + h, z], D: V3 = [xx, y + h - t, z], E: V3 = [xx, y - t, z0], F: V3 = [xx, y, z0];
      if (s > 0) { this.quad(A, D, C, B, 0.7, 0.7); this.quad(D, E, F, C, 0.7, 0.7); } else { this.quad(B, C, D, A, 0.7, 0.7); this.quad(C, F, E, D, 0.7, 0.7); }
    }
    this.quad([x1, y - t, z1], [x0, y - t, z1], [x0, y + h - t, z], [x1, y + h - t, z], 0.3, 0.3);
    this.quad([x0, y - t, z0], [x1, y - t, z0], [x1, y + h - t, z], [x0, y + h - t, z], 0.3, 0.3);
    return this;
  }

  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(Float32Array.from(this.pos), 3));
    g.setAttribute('normal', new BufferAttribute(Float32Array.from(this.nor), 3));
    g.setAttribute('uv', new BufferAttribute(Float32Array.from(this.uv), 2));
    g.setAttribute('color', new BufferAttribute(Float32Array.from(this.col), 3));
    g.setIndex(this.pos.length / 3 > 65535 ? new BufferAttribute(Uint32Array.from(this.idx), 1) : new BufferAttribute(Uint16Array.from(this.idx), 1));
    g.computeBoundingSphere();
    return g;
  }
}
