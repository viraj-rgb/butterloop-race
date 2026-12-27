// Ambient occlusion baked per vertex: rays over the car's own triangles (a small BVH) and the ground.

const LEAF = 4;

/** Bounding volume hierarchy over the triangles of several soups. */
export class Bvh {
  constructor(soups) {
    let n = 0; for (const s of soups) n += s.tris;
    const tri = new Float32Array(n * 9); let k = 0;
    for (const s of soups) for (let t = 0; t < s.idx.length; t += 3) for (let j = 0; j < 3; j++) { const i = s.idx[t + j]; tri[k++] = s.pos[i * 3]; tri[k++] = s.pos[i * 3 + 1]; tri[k++] = s.pos[i * 3 + 2]; }
    this.tri = tri; this.n = n;
    const order = new Uint32Array(n).map((_, i) => i), cen = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) for (let a = 0; a < 3; a++) cen[i * 3 + a] = (tri[i * 9 + a] + tri[i * 9 + 3 + a] + tri[i * 9 + 6 + a]) / 3;
    const nodes = []; // [lox, loy, loz, hix, hiy, hiz, left or start, right or count, leaf]
    const build = (start, end) => {
      const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
      for (let i = start; i < end; i++) { const t = order[i] * 9; for (let v = 0; v < 9; v += 3) for (let a = 0; a < 3; a++) { const x = tri[t + v + a]; if (x < lo[a]) lo[a] = x; if (x > hi[a]) hi[a] = x; } }
      const id = nodes.length; nodes.push(null);
      if (end - start <= LEAF) { nodes[id] = [...lo, ...hi, start, end - start, 1]; return id; }
      let axis = 0; const ext = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]]; if (ext[1] > ext[axis]) axis = 1; if (ext[2] > ext[axis]) axis = 2;
      const sub = Array.from(order.subarray(start, end)).sort((a, b) => cen[a * 3 + axis] - cen[b * 3 + axis]);
      order.set(sub, start);
      const mid = (start + end) >> 1, l = build(start, mid), r = build(mid, end);
      nodes[id] = [...lo, ...hi, l, r, 0]; return id;
    };
    build(0, n);
    this.order = order;
    this.box = new Float32Array(nodes.length * 6); this.link = new Int32Array(nodes.length * 3);
    nodes.forEach((d, i) => { this.box.set(d.slice(0, 6), i * 6); this.link.set(d.slice(6), i * 3); });
  }

  /** True if a ray from o along unit d hits a triangle closer than tMax. Returns the distance or -1. */
  hit(ox, oy, oz, dx, dy, dz, tMax) {
    const { box, link, tri, order } = this, ix = 1 / dx, iy = 1 / dy, iz = 1 / dz, stack = this.stack ??= new Int32Array(128);
    let sp = 0, best = -1, far = tMax; stack[sp++] = 0;
    while (sp > 0) {
      const nd = stack[--sp], b = nd * 6;
      let t0 = (box[b] - ox) * ix, t1 = (box[b + 3] - ox) * ix; let tn = Math.min(t0, t1), tf = Math.max(t0, t1);
      t0 = (box[b + 1] - oy) * iy; t1 = (box[b + 4] - oy) * iy; tn = Math.max(tn, Math.min(t0, t1)); tf = Math.min(tf, Math.max(t0, t1));
      t0 = (box[b + 2] - oz) * iz; t1 = (box[b + 5] - oz) * iz; tn = Math.max(tn, Math.min(t0, t1)); tf = Math.min(tf, Math.max(t0, t1));
      if (tf < Math.max(tn, 0) || tn > far) continue;
      const l = nd * 3;
      if (link[l + 2]) {
        for (let k = link[l]; k < link[l] + link[l + 1]; k++) {
          const t = order[k] * 9;
          const ax = tri[t], ay = tri[t + 1], az = tri[t + 2];
          const e1x = tri[t + 3] - ax, e1y = tri[t + 4] - ay, e1z = tri[t + 5] - az, e2x = tri[t + 6] - ax, e2y = tri[t + 7] - ay, e2z = tri[t + 8] - az;
          const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x, det = e1x * px + e1y * py + e1z * pz;
          if (Math.abs(det) < 1e-12) continue;
          const inv = 1 / det, sx = ox - ax, sy = oy - ay, sz = oz - az, u = (sx * px + sy * py + sz * pz) * inv;
          if (u < 0 || u > 1) continue;
          const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, v = (dx * qx + dy * qy + dz * qz) * inv;
          if (v < 0 || u + v > 1) continue;
          const d = (e2x * qx + e2y * qy + e2z * qz) * inv;
          if (d > 1e-4 && d < far) { far = d; best = d; }
        }
      } else { stack[sp++] = link[l]; stack[sp++] = link[l + 1]; }
    }
    return best;
  }
}

// Fixed cosine-weighted directions, rotated per vertex to break up banding.
function directions(count) {
  const out = [], golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i++) { const r = Math.sqrt((i + 0.5) / count), a = i * golden; out.push([r * Math.cos(a), r * Math.sin(a), Math.sqrt(Math.max(0, 1 - r * r))]); }
  return out;
}

/**
 * Writes occlusion into _MAT.w and darkens COLOR_0 by `colourShare` of it.
 * `ground` is the height of an infinite floor, or null.
 */
export function bakeAO(soup, bvh, { rays = 40, reach = 0.5, ground = 0, colourShare = 0.55, strength = 1, floor = 0.08 } = {}) {
  const dirs = directions(rays);
  for (let i = 0; i < soup.count; i++) {
    const n = [soup.nor[i * 3], soup.nor[i * 3 + 1], soup.nor[i * 3 + 2]];
    // Tangent frame around the normal.
    const a = Math.abs(n[0]) > 0.9 ? [0, 1, 0] : [1, 0, 0];
    let t = [n[1] * a[2] - n[2] * a[1], n[2] * a[0] - n[0] * a[2], n[0] * a[1] - n[1] * a[0]]; const tl = Math.hypot(...t); t = t.map((x) => x / tl);
    const b = [n[1] * t[2] - n[2] * t[1], n[2] * t[0] - n[0] * t[2], n[0] * t[1] - n[1] * t[0]];
    const spin = ((i * 0.618034) % 1) * Math.PI * 2, cs = Math.cos(spin), sn = Math.sin(spin);
    const ox = soup.pos[i * 3] + n[0] * 0.003, oy = soup.pos[i * 3 + 1] + n[1] * 0.003, oz = soup.pos[i * 3 + 2] + n[2] * 0.003;
    let blocked = 0;
    for (const [u0, v0, w] of dirs) {
      const u = u0 * cs - v0 * sn, v = u0 * sn + v0 * cs;
      const dx = t[0] * u + b[0] * v + n[0] * w, dy = t[1] * u + b[1] * v + n[1] * w, dz = t[2] * u + b[2] * v + n[2] * w;
      let d = bvh.hit(ox, oy, oz, dx, dy, dz, reach);
      if (ground !== null && dy < -1e-4) { const g = (ground - oy) / dy; if (g > 0 && g < reach && (d < 0 || g < d)) d = g; }
      if (d >= 0) { const f = d / reach; blocked += 1 - f * f; }
    }
    const occ = Math.max(floor, 1 - (strength * blocked) / rays);
    soup.mat[i * 4 + 3] = occ;
    const k = 1 - colourShare * (1 - occ);
    soup.col[i * 3] *= k; soup.col[i * 3 + 1] *= k; soup.col[i * 3 + 2] *= k;
  }
  return soup;
}
