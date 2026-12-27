// Shared by the sculpting tools: distance-field shapes, a surface-nets mesher and a glb writer. The left half is mirrored.
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { quantize, reorder } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready]);

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, t) => a + (b - a) * t;
export const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
export const smax = (a, b, k) => -smin(-a, -b, k);
/** Ellipsoid, optionally turned around x by `pitch`. */
export const ell = (x, y, z, cx, cy, cz, rx, ry, rz, pitch = 0) => {
  let px = x - cx, py = y - cy, pz = z - cz; if (pitch) { const c = Math.cos(pitch), s = Math.sin(pitch), q = py * c - pz * s; pz = py * s + pz * c; py = q; }
  px /= rx; py /= ry; pz /= rz; const k0 = Math.hypot(px, py, pz), k1 = Math.hypot(px / rx, py / ry, pz / rz); return k0 < 1e-6 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / k1;
};
export const cone = (x, y, z, a, b, ra, rb) => { const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], px = x - a[0], py = y - a[1], pz = z - a[2], h = clamp((px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz), 0, 1); return Math.hypot(px - bx * h, py - by * h, pz - bz * h) - mix(ra, rb, h); };
/** Tapered tube through a Catmull-Rom curve. Radii may be a list, one per point. */
export const tube = (pts, r0, r1, power = 1, n = 10) => {
  const seg = [], P = (i) => pts[clamp(i, 0, pts.length - 1)], N = (pts.length - 1) * n, radius = (f) => { if (!Array.isArray(r0)) return mix(r0, r1, (f / (pts.length - 1)) ** power); const k = Math.min(r0.length - 2, Math.floor(f)); return mix(r0[k], r0[k + 1], f - k); };
  for (let i = 0; i <= N; i++) { const f = i / n, k = Math.min(pts.length - 2, Math.floor(f)), t = f - k, a = P(k - 1), b = P(k), c = P(k + 1), d = P(k + 2); seg.push([[0, 1, 2].map((q) => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t ** 3)), radius(f)]); }
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const [p, r] of seg) for (let q = 0; q < 3; q++) { lo[q] = Math.min(lo[q], p[q] - r); hi[q] = Math.max(hi[q], p[q] + r); }
  return { seg, lo, hi };
};
export const tubeD = (t, x, y, z, skip = 0.5) => { const ex = Math.max(t.lo[0] - x, x - t.hi[0], 0), ey = Math.max(t.lo[1] - y, y - t.hi[1], 0), ez = Math.max(t.lo[2] - z, z - t.hi[2], 0), far = Math.hypot(ex, ey, ez); if (far > skip) return far; let d = 1e9; for (let i = 0; i < t.seg.length - 1; i++) d = Math.min(d, cone(x, y, z, t.seg[i][0], t.seg[i + 1][0], t.seg[i][1], t.seg[i + 1][1])); return d; };
export const hex = (h) => [1, 3, 5].map((i) => { const v = parseInt(h.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });

/** Meshes `field(x, y, z)` for x >= 0. `paint(p, n, ao, rnd)` gives rgba, 0..1. */
export function sculpt(field, lo, hi, H, paint, aoReach) {
  const N = lo.map((v, i) => Math.ceil((hi[i] - v) / H) + 1), [nx, ny, nz] = N, grid = new Float32Array(nx * ny * nz), at = (i, j, k) => (k * ny + j) * nx + i;
  // Coarse pass first: skip blocks that cannot contain the surface.
  const B = 6; for (let k = 0; k < nz; k += B) for (let j = 0; j < ny; j += B) for (let i = 0; i < nx; i += B) {
    const c = field(lo[0] + (i + B / 2) * H, lo[1] + (j + B / 2) * H, lo[2] + (k + B / 2) * H), skip = Math.abs(c) > H * B * 2.2;
    for (let c2 = k; c2 < Math.min(nz, k + B); c2++) for (let b = j; b < Math.min(ny, j + B); b++) for (let a = i; a < Math.min(nx, i + B); a++) grid[at(a, b, c2)] = skip ? c : field(lo[0] + a * H, lo[1] + b * H, lo[2] + c2 * H);
  }
  const vid = new Int32Array(grid.length).fill(-1), pos = [], idx = [];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let sx = 0, sy = 0, sz = 0, n = 0, neg = 0; const v = [];
    for (let c = 0; c < 8; c++) { const q = grid[at(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))]; v.push(q); if (q < 0) neg++; }
    if (neg === 0 || neg === 8) continue;
    for (const [a, b] of [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]]) if ((v[a] < 0) !== (v[b] < 0)) { const t = v[a] / (v[a] - v[b]); sx += mix(a & 1, b & 1, t); sy += mix((a >> 1) & 1, (b >> 1) & 1, t); sz += mix(a >> 2, b >> 2, t); n++; }
    vid[at(i, j, k)] = pos.length / 3; pos.push(Math.max(0, lo[0] + (i + sx / n) * H), lo[1] + (j + sy / n) * H, lo[2] + (k + sz / n) * H);
  }
  const quad = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; flip ? idx.push(a, c, b, a, d, c) : idx.push(a, b, c, a, c, d); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s = grid[at(i, j, k)] < 0;
    if (s !== grid[at(i + 1, j, k)] < 0) quad(vid[at(i, j - 1, k - 1)], vid[at(i, j, k - 1)], vid[at(i, j, k)], vid[at(i, j - 1, k)], !s);
    if (s !== grid[at(i, j + 1, k)] < 0) quad(vid[at(i - 1, j, k - 1)], vid[at(i - 1, j, k)], vid[at(i, j, k)], vid[at(i, j, k - 1)], !s);
    if (s !== grid[at(i, j, k + 1)] < 0) quad(vid[at(i - 1, j - 1, k)], vid[at(i, j - 1, k)], vid[at(i, j, k)], vid[at(i - 1, j, k)], !s);
  }
  const e = H * 0.6, verts = pos.length / 3, nor = new Float32Array(verts * 3), col = new Float32Array(verts * 4);
  let seed = 3; const R = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < verts; i++) {
    const p = pos.slice(i * 3, i * 3 + 3), [x, y, z] = p, g = [field(x + e, y, z) - field(x - e, y, z), field(x, y + e, z) - field(x, y - e, z), field(x, y, z + e) - field(x, y, z - e)], l = Math.hypot(...g) || 1, n = g.map((v) => v / l);
    let ao = 1; for (const h of [0.08, 0.22, 0.5, 1]) { const r = h * aoReach; ao -= (Math.max(0, r - field(x + n[0] * r, y + n[1] * r, z + n[2] * r)) * 0.4) / r; }
    field(x, y, z); nor.set(n, i * 3); col.set(paint(p, n, clamp(ao, 0.08, 1), R), i * 4);
  }
  return { pos: Float32Array.from(pos), nor, col, idx: Uint32Array.from(idx) };
}

/** Writes sculpts as named, simplified, mirrored nodes. `parts` are [name, sculpt, target triangles]. */
export async function writeGlb(file, parts) {
  const od = new Document(), ob = od.createBuffer(), scene = od.createScene('scene'), mat = od.createMaterial('hide');
  for (const [name, m, target, mirror = true] of parts) {
    const verts = m.pos.length / 3, attr = new Float32Array(verts * 7); for (let i = 0; i < verts; i++) { attr.set(m.nor.subarray(i * 3, i * 3 + 3), i * 7); attr.set(m.col.subarray(i * 4, i * 4 + 4), i * 7 + 3); }
    const r = MeshoptSimplifier.simplifyWithAttributes(m.idx, m.pos, 3, attr, 7, [0.25, 0.25, 0.25, 0.35, 0.35, 0.35, 0.35], null, Math.floor((target * 3) / (mirror ? 2 : 1) / 3) * 3, 0.05, ['Prune'])[0];
    const map = new Map(), P = [], Q = [], C = [], I = [];
    for (const side of mirror ? [1, -1] : [1]) { map.clear(); for (let t = 0; t < r.length; t += 3) for (const q of side > 0 ? [0, 1, 2] : [0, 2, 1]) { const i = r[t + q]; if (!map.has(i)) { map.set(i, P.length / 3); P.push(m.pos[i * 3] * side, m.pos[i * 3 + 1], m.pos[i * 3 + 2]); Q.push(m.nor[i * 3] * side, m.nor[i * 3 + 1], m.nor[i * 3 + 2]); C.push(...m.col.subarray(i * 4, i * 4 + 4)); } I.push(map.get(i)); } }
    const acc = (a, t) => od.createAccessor().setType(t).setArray(a).setBuffer(ob);
    const prim = od.createPrimitive().setMaterial(mat).setIndices(acc(Uint32Array.from(I), 'SCALAR')).setAttribute('POSITION', acc(Float32Array.from(P), 'VEC3')).setAttribute('NORMAL', acc(Float32Array.from(Q), 'VEC3')).setAttribute('COLOR_0', acc(Uint8Array.from(C, (v) => Math.round(clamp(v, 0, 1) * 255)), 'VEC4').setNormalized(true));
    scene.addChild(od.createNode(name).setMesh(od.createMesh(name).addPrimitive(prim))); console.log(name, I.length / 3, 'triangles');
  }
  await od.transform(reorder({ encoder: MeshoptEncoder }), quantize({ quantizePosition: 14, quantizeNormal: 10 }));
  od.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
  await new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder }).write(file, od);
}
