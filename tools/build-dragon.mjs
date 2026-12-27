// Sculpts the dragon that guards the tunnel (own work): a signed distance field, meshed with surface
// nets, coloured by part, with occlusion baked from the field. Usage: node tools/build-dragon.mjs <out dir>
// Local axes: x right, y up, +z towards oncoming traffic. The road passes through the open mouth.
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { quantize, reorder } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const out = process.argv[2];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, t) => a + (b - a) * t;
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
const smax = (a, b, k) => -smin(-a, -b, k);
const ell = (x, y, z, cx, cy, cz, rx, ry, rz) => { const px = (x - cx) / rx, py = (y - cy) / ry, pz = (z - cz) / rz, k0 = Math.hypot(px, py, pz), k1 = Math.hypot(px / rx, py / ry, pz / rz); return k0 < 1e-6 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / k1; };
const cone = (x, y, z, a, b, ra, rb) => { const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], px = x - a[0], py = y - a[1], pz = z - a[2], h = clamp((px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz), 0, 1); return Math.hypot(px - bx * h, py - by * h, pz - bz * h) - mix(ra, rb, h); };
/** Tapered tube through a Catmull-Rom curve. */
const tube = (pts, r0, r1, power = 1, n = 12) => { const seg = []; const P = (i) => pts[clamp(i, 0, pts.length - 1)]; const N = (pts.length - 1) * n; for (let i = 0; i <= N; i++) { const f = i / n, k = Math.min(pts.length - 2, Math.floor(f)), t = f - k, a = P(k - 1), b = P(k), c = P(k + 1), d = P(k + 2); seg.push([[0, 1, 2].map((q) => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t ** 3)), mix(r0, r1, (i / N) ** power)]); } let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const [p, r] of seg) for (let q = 0; q < 3; q++) { lo[q] = Math.min(lo[q], p[q] - r); hi[q] = Math.max(hi[q], p[q] + r); } return { seg, lo, hi }; };
const tubeD = (t, x, y, z) => { const ex = Math.max(t.lo[0] - x, x - t.hi[0], 0), ey = Math.max(t.lo[1] - y, y - t.hi[1], 0), ez = Math.max(t.lo[2] - z, z - t.hi[2], 0), far = Math.hypot(ex, ey, ez); if (far > 1.5) return far; let d = 1e9; for (let i = 0; i < t.seg.length - 1; i++) d = Math.min(d, cone(x, y, z, t.seg[i][0], t.seg[i + 1][0], t.seg[i][1], t.seg[i + 1][1])); return d; };

const horn = tube([[3.4, 12.6, 1.5], [4.6, 15.4, -0.6], [5.6, 18.2, -4], [8.4, 20.6, -8]], 1.0, 0.16, 1.1), horn2 = tube([[4.9, 16.2, -1.6], [7.4, 17.8, -2.2], [9.2, 20.0, -3.4]], 0.62, 0.12);
const whisker = tube([[3.6, 9.4, 13.4], [7.4, 10.6, 15.4], [11.6, 8.6, 14.8], [14.4, 9.6, 12.4], [16.8, 12.6, 11.6]], 0.42, 0.07);
const brow = tube([[1.5, 11.9, 9.4], [3.6, 12.9, 8.2], [6.4, 13.5, 5.6], [9.0, 15.2, 2.0]], 0.75, 0.3);
const lip = tube([[0.2, 7.9, 14.0], [3.4, 7.7, 13.4], [6.4, 7.3, 11.0], [8.3, 7.0, 7.4], [9.4, 6.0, 3.2], [9.8, 3.4, 0.6]], 0.62, 0.8);
const jaw = tube([[10.9, 0.2, -1.5], [11.0, 0.7, 3], [10.9, 1.2, 7.6], [10.5, 2.3, 11.6]], 1.7, 1.05);
const mane = []; [[9.4, 12.6, 0.6, 14.4, 16.6, -4.4], [10.6, 10.6, 0.8, 16.2, 13.2, -3.6], [11.2, 8.4, 0.8, 17.2, 9.8, -3.0], [11.4, 6.2, 0.9, 17.0, 6.2, -2.6], [11.4, 3.9, 0.9, 16.4, 2.9, -2.2], [7.6, 14.0, 0.2, 11.6, 19.0, -5.0], [5.4, 14.4, -0.8, 7.2, 19.6, -6.6], [2.0, 14.2, -0.4, 2.6, 18.6, -6.8]].forEach(([a, b, c, d, e, f], i) => { const m = [(a + d) / 2, (b + e) / 2 + (i < 5 ? 0.9 : 0), (c + f) / 2 + 0.6]; mane.push(tube([[a, b, c], m, [d, e, f]], 1.15, 0.08, 0.85)); });
const crest = []; for (let i = 0; i < 7; i++) { const z = 9.4 - i * 1.9, y = 11.9 + Math.min(i, 3) * 0.55; crest.push(tube([[0, y - 0.5, z], [0, y + 0.8, z - 0.5], [0, y + 1.7 + i * 0.16, z - 1.9]], 0.55, 0.07)); }
const upperTeeth = [[6.7, 7.0, 10.6, 3.3, 0.62], [2.3, 7.4, 13.7, 1.25, 0.34], [3.7, 7.3, 13.1, 1.5, 0.38], [5.2, 7.2, 12.1, 1.7, 0.42], [0.75, 7.5, 14.0, 1.0, 0.3], [7.7, 6.8, 8.8, 1.7, 0.42], [8.3, 6.6, 7.0, 1.5, 0.4], [8.8, 6.2, 5.2, 1.4, 0.38], [9.2, 5.5, 3.6, 1.2, 0.36]];
const lowerTeeth = [[10.2, 2.6, 11.0, 3.4, 0.62], [10.3, 2.2, 8.9, 1.5, 0.4], [10.3, 1.9, 7.1, 1.3, 0.38], [10.35, 1.7, 5.4, 1.2, 0.36], [10.4, 1.5, 3.8, 1.1, 0.34]];

/** Distance and part: 0 scales, 1 gold, 2 ivory, 3 mouth, 4 mane. */
function field(x0, y, z) {
  const x = Math.abs(x0);
  let skull = ell(x, y, z, 0, 9.2, 1.0, 10.4, 5.4, 6.4);
  skull = smin(skull, ell(x, y, z, 0, 9.5, 8.2, 6.6, 2.7, 6.0), 2.4);
  skull = smin(skull, ell(x, y, z, 1.9, 10.6, 12.6, 1.9, 1.35, 1.7), 1.0);
  skull = smin(skull, ell(x, y, z, 9.4, 5.4, 0.2, 2.6, 6.0, 3.2), 2.2);
  skull = smin(skull, ell(x, y, z, 0, 11.4, 6.0, 1.5, 1.4, 6.4), 1.4);
  skull = smax(skull, -ell(x, y, z, 2.2, 11.0, 14.0, 0.62, 0.5, 1.0), 0.35); // nostrils
  skull = smax(skull, -ell(x, y, z, 5.0, 11.2, 7.6, 1.75, 1.25, 1.5), 0.5); // eye sockets
  // Wrinkles along the muzzle.
  if (z > 5 && Math.abs(skull) < 0.6) skull += 0.10 * Math.sin(z * 3.1 + y * 0.8) * clamp((z - 5) / 3, 0, 1) * clamp((11.2 - y) / 2, 0, 1);
  let best = skull, part = 0;
  const join = (d, k, p) => { const s = smin(best, d, k); if (d < best) part = p; best = s; };
  join(tubeD(lip, x, y, z), 0.7, 0);
  join(tubeD(jaw, x, y, z), 0.6, 0);
  // Open mouth: the tunnel bore, flaring towards the driver.
  const w = 8.15 + clamp(z, 0, 14) * 0.13, top = 6.75, arch = y > 1.5 ? Math.hypot(x / w, (y - 1.5) / (top - 1.5)) - 1 : x / w - 1, bore = arch * 5.2;
  const cut = smax(best, -bore, 0.5); if (-bore > best - (y > 4.6 ? 0.6 : 0.14) && part === 0) part = 3; best = cut;
  if (part === 3 && z > 0.5 && y > 5.4) best += 0.07 * Math.sin(z * 4.2); // ribbed palate
  // Lids round the glass eye: the upper one hangs low towards the nose.
  { const ex = x - 5.0, ey = y - 11.2, ez = z - 7.55, r = Math.hypot(ex, ey, ez), shell = Math.max(r - 1.36, 1.0 - r); if (r < 2.4) { join(smax(shell, 0.22 - (ey - 0.42 * ex), 0.12), 0.18, 0); join(smax(shell, ey + 0.60, 0.12), 0.18, 0); } }
  join(tubeD(brow, x, y, z), 0.5, 1); join(tubeD(horn, x, y, z) + 0.11 * Math.sin((y - z) * 3.6), 0.35, 1); join(tubeD(horn2, x, y, z), 0.4, 1);
  join(tubeD(whisker, x, y, z), 0.3, 1);
  for (const m of mane) { const d = tubeD(m, x, y, z); join(Math.abs(d) < 0.5 ? d + 0.10 * Math.sin(Math.atan2(y - 6.5, x) * 34 + Math.hypot(x, y) * 0.5) : d, 0.55, 4); }
  for (const m of crest) join(tubeD(m, x, y, z), 0.35, 1);
  for (const [a, b, c, l, r] of upperTeeth) join(cone(x, y, z, [a, b + 0.3, c], [a + 0.05, b - l, c + l * 0.1], r, 0.05), 0.06, 2);
  for (const [a, b, c, l, r] of lowerTeeth) join(cone(x, y, z, [a, b - 0.4, c], [a - 0.05, b + l, c + l * 0.08], r, 0.05), 0.06, 2);
  if (part === 0 && Math.abs(best) < 0.4) {
    // Overlapping scales on the hide.
    const u = (x + 0.35 * y) * 1.15, v = (z - 0.25 * y) * 1.15, row = Math.floor(v), fu = u + (row & 1) * 0.5 - Math.floor(u + (row & 1) * 0.5) - 0.5, fv = v - row;
    const sc = Math.sqrt(fu * fu * 1.4 + (fv - 0.15) ** 2 * 0.8);
    best -= 0.13 * clamp(1 - sc * 1.25, 0, 1) * clamp((10.5 - z) / 3, 0, 1);
  }
  field.part = part;
  return best;
}

const H = +(process.argv[3] ?? 0.16), lo = [-H * 2, -1.2, -9.5], hi = [18.4, 21.8, 16.6], N = lo.map((v, i) => Math.ceil((hi[i] - v) / H) + 1), [nx, ny, nz] = N;
const grid = new Float32Array(nx * ny * nz), at = (i, j, k) => (k * ny + j) * nx + i;
// Coarse pass first: skip blocks that cannot contain the surface.
const B = 6; for (let k = 0; k < nz; k += B) for (let j = 0; j < ny; j += B) for (let i = 0; i < nx; i += B) {
  const c = field(lo[0] + (i + B / 2) * H, lo[1] + (j + B / 2) * H, lo[2] + (k + B / 2) * H), skip = Math.abs(c) > H * B * 1.6 + 0.5;
  for (let c2 = k; c2 < Math.min(nz, k + B); c2++) for (let b = j; b < Math.min(ny, j + B); b++) for (let a = i; a < Math.min(nx, i + B); a++) grid[at(a, b, c2)] = skip ? c : field(lo[0] + a * H, lo[1] + b * H, lo[2] + c2 * H);
}
const vid = new Int32Array(grid.length).fill(-1), pos = [], idx = [];
for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
  let sx = 0, sy = 0, sz = 0, n = 0; const v = [];
  for (let c = 0; c < 8; c++) v.push(grid[at(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))]);
  const neg = v.filter((q) => q < 0).length; if (neg === 0 || neg === 8) continue;
  for (const [a, b] of [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]]) if ((v[a] < 0) !== (v[b] < 0)) { const t = v[a] / (v[a] - v[b]); sx += mix(a & 1, b & 1, t); sy += mix((a >> 1) & 1, (b >> 1) & 1, t); sz += mix(a >> 2, b >> 2, t); n++; }
  vid[at(i, j, k)] = pos.length / 3; pos.push(lo[0] + (i + sx / n) * H, lo[1] + (j + sy / n) * H, lo[2] + (k + sz / n) * H);
}
const quad = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; flip ? idx.push(a, c, b, a, d, c) : idx.push(a, b, c, a, c, d); };
for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
  const s = grid[at(i, j, k)] < 0;
  if (s !== grid[at(i + 1, j, k)] < 0) quad(vid[at(i, j - 1, k - 1)], vid[at(i, j, k - 1)], vid[at(i, j, k)], vid[at(i, j - 1, k)], !s);
  if (s !== grid[at(i, j + 1, k)] < 0) quad(vid[at(i - 1, j, k - 1)], vid[at(i - 1, j, k)], vid[at(i, j, k)], vid[at(i, j, k - 1)], !s);
  if (s !== grid[at(i, j, k + 1)] < 0) quad(vid[at(i - 1, j - 1, k)], vid[at(i, j - 1, k)], vid[at(i, j, k)], vid[at(i - 1, j, k)], !s);
}
const grad = (x, y, z, e = 0.05) => { const g = [field(x + e, y, z) - field(x - e, y, z), field(x, y + e, z) - field(x, y - e, z), field(x, y, z + e) - field(x, y, z - e)], l = Math.hypot(...g) || 1; return g.map((v) => v / l); };
const hex = (h) => [1, 3, 5].map((i) => { const v = parseInt(h.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
const PAINT = [hex('#2c7a68'), hex('#d99a2e'), hex('#efe3c4'), hex('#8f1c12'), hex('#b83216')];
const verts = pos.length / 3, nor = new Float32Array(verts * 3), col = new Float32Array(verts * 3);
let seed = 3; const R = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
for (let i = 0; i < verts; i++) {
  let [x, y, z] = pos.slice(i * 3, i * 3 + 3); const n = grad(x, y, z); field(x, y, z); const part = field.part;
  let ao = 1; for (const h of [0.25, 0.6, 1.3, 2.6]) ao -= Math.max(0, h - field(x + n[0] * h, y + n[1] * h, z + n[2] * h)) * 0.42 / h * (h < 1 ? 0.7 : 0.55);
  ao = clamp(ao, 0.12, 1);
  // Grime settles low and in the creases; the paint is sun-bleached on top.
  const wear = 0.78 + 0.22 * Math.sin(x * 1.7 + z) * Math.sin(y * 2.1), top = clamp(n[1], 0, 1);
  const p = PAINT[part], belly = part === 0 ? clamp((x - 9.2) / 2 + (6 - y) / 7, 0, 1) * 0.35 : 0;
  for (let c = 0; c < 3; c++) col[i * 3 + c] = clamp(mix(p[c], PAINT[1][c] * 0.7, belly) * (0.62 + 0.38 * wear) * (0.88 + 0.2 * top) * (0.2 + 0.8 * ao) * (0.94 + R() * 0.1), 0, 1);
  nor.set(n, i * 3);
}
const od = new Document(), ob = od.createBuffer(), scene = od.createScene('dragon'), mat = od.createMaterial('dragon');
const tris = idx.length / 3; console.log('half mesh', verts, tris);
for (const [name, target] of [['dragon0', 30000], ['dragon1', 3200]]) {
  const attr = new Float32Array(verts * 6); for (let i = 0; i < verts; i++) { attr.set(nor.subarray(i * 3, i * 3 + 3), i * 6); attr.set(col.subarray(i * 3, i * 3 + 3), i * 6 + 3); }
  const r = MeshoptSimplifier.simplifyWithAttributes(Uint32Array.from(idx), Float32Array.from(pos), 3, attr, 6, [0.35, 0.35, 0.35, 0.6, 0.6, 0.6], null, target * 3, 0.05, ['Prune'])[0];
  const map = new Map(), P = [], Q = [], C = [], I = [];
  for (const m of [1, -1]) { map.clear(); for (let t = 0; t < r.length; t += 3) { const f = m > 0 ? [0, 1, 2] : [0, 2, 1]; for (const q of f) { const i = r[t + q]; if (!map.has(i)) { map.set(i, P.length / 3); P.push(pos[i * 3] * m, pos[i * 3 + 1], pos[i * 3 + 2]); Q.push(nor[i * 3] * m, nor[i * 3 + 1], nor[i * 3 + 2]); C.push(col[i * 3], col[i * 3 + 1], col[i * 3 + 2]); } I.push(map.get(i)); } } }
  const acc = (a, t) => od.createAccessor().setType(t).setArray(a).setBuffer(ob);
  const prim = od.createPrimitive().setMaterial(mat).setIndices(acc(Uint32Array.from(I), 'SCALAR')).setAttribute('POSITION', acc(Float32Array.from(P), 'VEC3')).setAttribute('NORMAL', acc(Float32Array.from(Q), 'VEC3')).setAttribute('COLOR_0', acc(Uint8Array.from(C, (v) => Math.round(v * 255)), 'VEC3').setNormalized(true));
  scene.addChild(od.createNode(name).setMesh(od.createMesh(name).addPrimitive(prim))); console.log(name, I.length / 3);
}
await od.transform(reorder({ encoder: MeshoptEncoder }), quantize({ quantizePosition: 14, quantizeNormal: 10 }));
od.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
await new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder }).write(`${out}/dragon.glb`, od);
