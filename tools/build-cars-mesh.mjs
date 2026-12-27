// Geometry helpers for tools/build-cars.mjs: a growable triangle soup, source reading,
// subdivision, simplification and glb output.
import fs from 'node:fs';
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, EXTTextureWebP } from '@gltf-transform/extensions';
import { quantize, reorder } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
export const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });

/** Material kinds stored in _MAT.x * 8. */
export const KIND = { part: 0, paint: 1, accent: 2, head: 3, tail: 4, signal: 5, interior: 6, carbon: 7 };
/** Atlas UV of the white texel every untextured vertex points at. */
export const WHITE_UV = [3 / 1024, 3 / 1024];

export const look = (kind, c, r, m, extra = {}) => ({ kind, c, r, m, ...extra });

/** Vertices with colour, material, atlas coordinates and a skin weight. */
export class Soup {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.mat = []; this.uv = []; this.tex = []; this.w = []; this.idx = []; }
  get count() { return this.pos.length / 3; }
  get tris() { return this.idx.length / 3; }
  vert(p, n, c, m, uv = WHITE_UV, tex = -1, w = 0) {
    this.pos.push(p[0], p[1], p[2]); this.nor.push(n[0], n[1], n[2]); this.col.push(c[0], c[1], c[2]); this.mat.push(m[0], m[1], m[2], m[3]);
    this.uv.push(uv[0], uv[1]); this.tex.push(tex); this.w.push(w); return this.count - 1;
  }
  /** Copies vertex i of another soup. */
  copyVert(s, i) {
    return this.vert(s.pos.slice(i * 3, i * 3 + 3), s.nor.slice(i * 3, i * 3 + 3), s.col.slice(i * 3, i * 3 + 3), s.mat.slice(i * 4, i * 4 + 4), s.uv.slice(i * 2, i * 2 + 2), s.tex[i], s.w[i]);
  }
  append(s) { const base = this.count; for (let i = 0; i < s.count; i++) this.copyVert(s, i); for (const i of s.idx) this.idx.push(i + base); return this; }
  /** Keeps triangles for which keep(a, b, c) is true. */
  filter(keep) {
    const o = new Soup(), map = new Map();
    for (let t = 0; t < this.idx.length; t += 3) {
      const tri = [this.idx[t], this.idx[t + 1], this.idx[t + 2]];
      if (!keep(...tri)) continue;
      for (const i of tri) { if (!map.has(i)) map.set(i, o.copyVert(this, i)); o.idx.push(map.get(i)); }
    }
    return o;
  }
  map(fn) { for (let i = 0; i < this.count; i++) fn(i, this); return this; }
  kind(i) { return Math.round(this.mat[i * 4] * 8); }
  bounds() {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < this.pos.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], this.pos[i + k]); hi[k] = Math.max(hi[k], this.pos[i + k]); }
    return { lo, hi };
  }
  transform(fp, fn = null) {
    for (let i = 0; i < this.count; i++) {
      const p = fp(this.pos.slice(i * 3, i * 3 + 3)); this.pos.splice(i * 3, 3, ...p);
      if (fn) { const n = norm(fn(this.nor.slice(i * 3, i * 3 + 3))); this.nor.splice(i * 3, 3, ...n); }
    }
    return this;
  }
  /** Reverses winding and normals, for mirrored copies. */
  flip() { for (let t = 0; t < this.idx.length; t += 3) { const a = this.idx[t + 1]; this.idx[t + 1] = this.idx[t + 2]; this.idx[t + 2] = a; } for (let i = 0; i < this.nor.length; i++) this.nor[i] = -this.nor[i]; return this; }
  /** Turns triangles whose winding disagrees with their normals: two-sided materials light those inside out. */
  rewind() {
    const v = (list, i) => [list[i * 3], list[i * 3 + 1], list[i * 3 + 2]];
    for (let t = 0; t < this.idx.length; t += 3) {
      const [a, b, c] = [this.idx[t], this.idx[t + 1], this.idx[t + 2]], p = v(this.pos, a), face = cross(sub(v(this.pos, b), p), sub(v(this.pos, c), p));
      if (dot(face, add(add(v(this.nor, a), v(this.nor, b)), v(this.nor, c))) < 0) { this.idx[t + 1] = c; this.idx[t + 2] = b; }
    }
    return this;
  }
  clone() { return new Soup().append(this); }
}

export const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const mulPoint = (m, p, w) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12] * w, m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13] * w, m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14] * w];
const det3 = (m) => m[0] * (m[5] * m[10] - m[6] * m[9]) - m[4] * (m[1] * m[10] - m[2] * m[9]) + m[8] * (m[1] * m[6] - m[2] * m[5]);

/** Every primitive of a source file with its world matrix. */
export async function readSource(file) {
  const doc = await io.read(file), items = [];
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh(); if (!mesh) continue;
    const M = node.getWorldMatrix();
    for (const prim of mesh.listPrimitives()) {
      const P = prim.getAttribute('POSITION'), e = [], lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < P.getCount(); i++) { P.getElement(i, e); const w = mulPoint(M, e, 1); for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], w[k]); hi[k] = Math.max(hi[k], w[k]); } }
      const material = prim.getMaterial();
      items.push({ node, name: node.getName(), mat: material?.getName() ?? '', material, prim, M, lo, hi, centre: [0, 1, 2].map((k) => (lo[k] + hi[k]) / 2), size: [0, 1, 2].map((k) => hi[k] - lo[k]), tris: (prim.getIndices()?.getCount() ?? P.getCount()) / 3 });
    }
  }
  return { doc, items };
}

/** The same primitive with only some of its triangles, measured again. */
function withTriangles(it, idx) {
  const { prim, M } = it, P = prim.getAttribute('POSITION'), e = [], lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], arr = Uint32Array.from(idx);
  for (const i of arr) { P.getElement(i, e); const w = mulPoint(M, e, 1); for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], w[k]); hi[k] = Math.max(hi[k], w[k]); } }
  const view = { getAttribute: (n) => prim.getAttribute(n), getIndices: () => ({ getArray: () => arr, getCount: () => arr.length }) };
  return { ...it, prim: view, lo, hi, centre: [0, 1, 2].map((k) => (lo[k] + hi[k]) / 2), size: [0, 1, 2].map((k) => hi[k] - lo[k]), tris: arr.length / 3 };
}
const triangles = (it) => it.prim.getIndices()?.getArray() ?? Uint32Array.from({ length: it.prim.getAttribute('POSITION').getCount() }, (_, i) => i);

/** Splits a primitive by a key worked out from each triangle's middle, in source world space. */
export function splitBy(it, keyOf) {
  const P = it.prim.getAttribute('POSITION'), idx = triangles(it), e = [], groups = new Map();
  for (let t = 0; t < idx.length; t += 3) {
    let c = [0, 0, 0]; for (let k = 0; k < 3; k++) { P.getElement(idx[t + k], e); c = add(c, scale(mulPoint(it.M, e, 1), 1 / 3)); }
    const k = keyOf(c); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(idx[t], idx[t + 1], idx[t + 2]);
  }
  return [...groups].map(([key, list]) => ({ ...withTriangles(it, list), key }));
}

/** Splits a primitive into its loose pieces: triangles that share corner positions stay together. */
export function splitLoose(it, grid = 1e4) {
  const P = it.prim.getAttribute('POSITION'), idx = triangles(it), e = [], n = P.getCount(), parent = new Int32Array(n).map((_, i) => i), byPos = new Map();
  const find = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; }, join = (a, b) => { a = find(a); b = find(b); if (a !== b) parent[a] = b; };
  for (const i of new Set(idx)) { P.getElement(i, e); const k = e.map((v) => Math.round(v * grid)).join(','); if (byPos.has(k)) join(i, byPos.get(k)); else byPos.set(k, i); }
  for (let t = 0; t < idx.length; t += 3) { join(idx[t], idx[t + 1]); join(idx[t], idx[t + 2]); }
  const groups = new Map();
  for (let t = 0; t < idx.length; t += 3) { const k = find(idx[t]); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(idx[t], idx[t + 1], idx[t + 2]); }
  return [...groups.values()].map((list) => withTriangles(it, list));
}

/** A source-to-game mapping: rotation from forward/up axes, uniform scale, then offset. */
export function frame(forward, up, s, offset) {
  const f = norm(forward), u = norm(up), r = cross(f, u);
  const rot = (v) => [dot(r, v), dot(u, v), -dot(f, v)];
  return { s, rot, point: (p) => add(scale(rot(p), s), offset), dir: (n) => norm(rot(n)) };
}

/**
 * Appends a source primitive. `lk` is the look; `xf` maps world points; `textures` registers
 * base colour textures and returns their ids. `vertexLook(p, n, lk)` may change the look per vertex.
 */
export function appendPrim(soup, item, xf, lk, textures, opts = {}) {
  const { prim, M } = item;
  const P = prim.getAttribute('POSITION'), N = prim.getAttribute('NORMAL'), T = prim.getAttribute('TEXCOORD_0'), C = prim.getAttribute('COLOR_0');
  let index = prim.getIndices()?.getArray() ?? Uint32Array.from({ length: P.getCount() }, (_, i) => i);
  if (opts.ratio && opts.ratio < 1) {
    const pos = new Float32Array(P.getCount() * 3), e = [];
    for (let i = 0; i < P.getCount(); i++) { P.getElement(i, e); pos.set(e, i * 3); }
    index = MeshoptSimplifier.simplify(new Uint32Array(index), pos, 3, Math.floor((index.length * opts.ratio) / 3) * 3, 0.02, ['Prune'])[0];
  }
  const tex = lk.tex === false ? null : item.material?.getBaseColorTexture() ?? null;
  const texId = tex && textures ? textures.id(tex, lk, item.material) : -1;
  // Recipes that tell parts apart by their painted colour get it with each triangle.
  const raw = opts.triLook && textures && item.material?.getBaseColorTexture() ? textures.decoded?.get(item.material.getBaseColorTexture()) ?? null : null;
  const painted = (tri) => { if (!raw || !T) return null; let a = 0, b = 0; for (const i of tri) { T.getElement(i, u); a += u[0] / 3; b += u[1] / 3; } return textures.pick(raw, a, b); };
  const flip = det3(M) < 0, order = flip ? [0, 2, 1] : [0, 1, 2];
  const map = new Map(), e = [], n = [], u = [], c = [];
  for (let t = 0; t < index.length; t += 3) {
    const tri = order.map((k) => index[t + k]);
    const pts = (opts.keep || opts.triLook) ? tri.map((i) => { P.getElement(i, e); return xf.point(mulPoint(M, e, 1)); }) : null;
    if (opts.keep && !opts.keep(pts)) continue;
    // A look chosen per triangle keeps material borders sharp: shared corners are split.
    let TL = lk;
    if (opts.triLook) { const c = scale(add(add(pts[0], pts[1]), pts[2]), 1 / 3), fn = norm(cross(sub(pts[1], pts[0]), sub(pts[2], pts[0]))); TL = opts.triLook(c, fn, lk, painted(tri)); }
    for (const i of tri) {
      const key = opts.triLook ? `${i}:${TL.kind}:${TL.r}:${TL.m}:${TL.c.join()}:${TL.tex === false}:${TL.filter?.name ?? ''}` : i;
      if (!map.has(key)) {
        P.getElement(i, e); const p = xf.point(mulPoint(M, e, 1));
        let q;
        if (N) { N.getElement(i, n); q = xf.dir(mulPoint(M, n, 0)); } else q = [0, 1, 0];
        const L = opts.vertexLook ? opts.vertexLook(p, q, TL) : TL;
        let col = L.c;
        if (C && L.useVertexColour) { C.getElement(i, c); col = [L.c[0] * c[0], L.c[1] * c[1], L.c[2] * c[2]]; }
        let uv = WHITE_UV; const tid = L.tex === false ? -1 : L.filter && tex && textures ? textures.id(tex, L, item.material) : texId;
        if (T && tid >= 0) { T.getElement(i, u); uv = [u[0], u[1]]; }
        map.set(key, soup.vert(p, q, col, [L.kind / 8, L.r, L.m, 1], uv, tid, L.w ?? 0));
      }
      soup.idx.push(map.get(key));
    }
  }
  return soup;
}

/** Recomputes normals, smoothing across edges flatter than `crease` degrees. */
export function smoothNormals(soup, crease = 40) {
  const key = (i) => `${Math.round(soup.pos[i * 3] * 2e4)},${Math.round(soup.pos[i * 3 + 1] * 2e4)},${Math.round(soup.pos[i * 3 + 2] * 2e4)}`;
  const faceN = [], byPos = new Map();
  for (let t = 0; t < soup.idx.length; t += 3) {
    const [a, b, c] = [soup.idx[t], soup.idx[t + 1], soup.idx[t + 2]].map((i) => soup.pos.slice(i * 3, i * 3 + 3));
    const n = cross(sub(b, a), sub(c, a)); faceN.push(n);
    for (let k = 0; k < 3; k++) { const kk = key(soup.idx[t + k]); if (!byPos.has(kk)) byPos.set(kk, []); byPos.get(kk).push(t / 3); }
  }
  const cos = Math.cos((crease * Math.PI) / 180), out = new Float32Array(soup.nor.length), done = new Uint8Array(soup.count);
  for (let t = 0; t < soup.idx.length; t += 3) for (let k = 0; k < 3; k++) {
    const i = soup.idx[t + k]; if (done[i]) continue; done[i] = 1;
    const own = norm(faceN[t / 3]); let s = [0, 0, 0];
    for (const f of byPos.get(key(i))) { const fn = faceN[f]; if (dot(norm(fn), own) >= cos) s = add(s, fn); }
    s = norm(s); out[i * 3] = s[0]; out[i * 3 + 1] = s[1]; out[i * 3 + 2] = s[2];
  }
  soup.nor = Array.from(out);
  return soup;
}

/** Where the middle of a curved edge bulges to, given both ends and their normals (Phong tessellation). */
function bulge(s, a, b, curve, maxShare) {
  const A = s.pos.slice(a * 3, a * 3 + 3), B = s.pos.slice(b * 3, b * 3 + 3), na = s.nor.slice(a * 3, a * 3 + 3), nb = s.nor.slice(b * 3, b * 3 + 3);
  if (dot(na, nb) < 0.35) return [0, 0, 0];
  const m = scale(add(A, B), 0.5), da = dot(sub(m, A), na), db = dot(sub(m, B), nb), d = scale(add(scale(na, da), scale(nb, db)), -curve / 2);
  const len = Math.hypot(...sub(B, A)), l = Math.hypot(...d), cap = len * maxShare;
  return l > cap ? scale(d, cap / l) : d;
}

/**
 * Splits every edge longer than `maxEdge` until none are left; shared edges split the same way on both sides.
 * With `curve` above 0 new points follow the smooth normals, so low-poly arches and roofs become round. Copies of a
 * corner that differ only in material or crease move together, which keeps the shell closed.
 */
export function subdivide(soup, maxEdge, passes = 8, curve = 0) {
  let s = soup;
  for (let pass = 0; pass < passes; pass++) {
    const o = new Soup(); for (let i = 0; i < s.count; i++) o.copyVert(s, i);
    const mids = new Map(); let split = 0;
    const len = (a, b) => Math.hypot(s.pos[a * 3] - s.pos[b * 3], s.pos[a * 3 + 1] - s.pos[b * 3 + 1], s.pos[a * 3 + 2] - s.pos[b * 3 + 2]);
    let edgeKey = null; const shifts = new Map();
    if (curve > 0) {
      const at = Array.from({ length: s.count }, (_, i) => `${Math.round(s.pos[i * 3] * 5e3)},${Math.round(s.pos[i * 3 + 1] * 5e3)},${Math.round(s.pos[i * 3 + 2] * 5e3)}`);
      edgeKey = (a, b) => (at[a] < at[b] ? `${at[a]}|${at[b]}` : `${at[b]}|${at[a]}`);
      const seen = new Set();
      for (let t = 0; t < s.idx.length; t += 3) for (let k = 0; k < 3; k++) {
        const a = s.idx[t + k], b = s.idx[t + ((k + 1) % 3)]; if (len(a, b) <= maxEdge) continue;
        const own = a < b ? `${a}_${b}` : `${b}_${a}`; if (seen.has(own)) continue; seen.add(own);
        const key = edgeKey(a, b), e = shifts.get(key) ?? { d: [0, 0, 0], n: 0 }; e.d = add(e.d, bulge(s, a, b, curve, 0.09)); e.n++; shifts.set(key, e);
      }
    }
    const mid = (a, b) => {
      const k = a < b ? `${a}_${b}` : `${b}_${a}`; if (mids.has(k)) return mids.get(k);
      const lo = Math.min(a, b), hi = Math.max(a, b), avg = (arr, n) => Array.from({ length: n }, (_, j) => (arr[lo * n + j] + arr[hi * n + j]) / 2);
      let p = avg(s.pos, 3); if (edgeKey) { const e = shifts.get(edgeKey(a, b)); if (e) p = add(p, scale(e.d, 1 / e.n)); }
      const v = o.vert(p, norm(avg(s.nor, 3)), avg(s.col, 3), avg(s.mat, 4), avg(s.uv, 2), s.tex[lo], (s.w[lo] + s.w[hi]) / 2);
      mids.set(k, v); return v;
    };
    for (let t = 0; t < s.idx.length; t += 3) {
      const v = [s.idx[t], s.idx[t + 1], s.idx[t + 2]];
      const long = [len(v[0], v[1]) > maxEdge, len(v[1], v[2]) > maxEdge, len(v[2], v[0]) > maxEdge];
      const n = long.filter(Boolean).length;
      if (n === 0) { o.idx.push(...v); continue; }
      split++;
      if (n === 3) {
        const a = mid(v[0], v[1]), b = mid(v[1], v[2]), c = mid(v[2], v[0]);
        o.idx.push(v[0], a, c, a, v[1], b, c, b, v[2], a, b, c); continue;
      }
      // Rotate so the first long edge starts at v[0].
      let r = long.indexOf(true); if (n === 2 && !long[(r + 1) % 3]) r = (r + 2) % 3;
      const p = [v[r], v[(r + 1) % 3], v[(r + 2) % 3]];
      if (n === 1) { const a = mid(p[0], p[1]); o.idx.push(p[0], a, p[2], a, p[1], p[2]); continue; }
      // Two long edges: p0-p1 and p1-p2.
      const a = mid(p[0], p[1]), b = mid(p[1], p[2]);
      o.idx.push(a, p[1], b, p[0], a, b, p[0], b, p[2]);
    }
    s = o; if (!split) break;
  }
  return s;
}

/** Subdivides towards a triangle budget by searching for the edge length. */
export function subdivideTo(soup, maxTris, curve = 0) {
  if (soup.tris * 1.15 >= maxTris) return soup;
  let lo = 0.01, hi = 2, best = soup;
  for (let k = 0; k < 9; k++) {
    const L = Math.sqrt(lo * hi), r = subdivide(soup, L, 8, curve);
    if (r.tris <= maxTris) { best = r; hi = L; } else lo = L;
  }
  return best;
}

/** Merges vertices that agree in every attribute, so the simplifier sees connected surfaces. */
export function weld(soup) {
  const o = new Soup(), map = new Map(), remap = new Int32Array(soup.count);
  const q = (v, k) => Math.round(v * k);
  for (let i = 0; i < soup.count; i++) {
    const k = [0, 1, 2].map((j) => q(soup.pos[i * 3 + j], 5e4)).concat([0, 1, 2].map((j) => q(soup.nor[i * 3 + j], 200)), [0, 1, 2].map((j) => q(soup.col[i * 3 + j], 500)), [0, 1, 2, 3].map((j) => q(soup.mat[i * 4 + j], 255)), [q(soup.uv[i * 2], 4096), q(soup.uv[i * 2 + 1], 4096), q(soup.w[i], 100)]).join(',');
    if (!map.has(k)) map.set(k, o.copyVert(soup, i));
    remap[i] = map.get(k);
  }
  for (const i of soup.idx) o.idx.push(remap[i]);
  // Drop triangles that collapsed.
  return o.filter((a, b, c) => a !== b && b !== c && a !== c);
}

/** Reduces to about `target` triangles, keeping material borders and colour. */
export function simplify(soup, target, { error = 0.04, prune = false, sloppy = true } = {}) {
  const s = weld(soup);
  if (s.tris <= target) return s;
  const pos = Float32Array.from(s.pos), cnt = s.count, attr = new Float32Array(cnt * 9);
  for (let i = 0; i < cnt; i++) {
    attr.set([s.nor[i * 3], s.nor[i * 3 + 1], s.nor[i * 3 + 2], s.col[i * 3], s.col[i * 3 + 1], s.col[i * 3 + 2], s.mat[i * 4] * 8, s.uv[i * 2] * 8, s.uv[i * 2 + 1] * 8], i * 9);
  }
  const flags = prune ? ['Prune'] : [];
  let r = MeshoptSimplifier.simplifyWithAttributes(Uint32Array.from(s.idx), pos, 3, attr, 9, [0.3, 0.3, 0.3, 0.6, 0.6, 0.6, 2, 0.4, 0.4], null, target * 3, error, flags)[0];
  if (r.length > target * 3 * 1.25) r = MeshoptSimplifier.simplifyWithAttributes(Uint32Array.from(s.idx), pos, 3, attr, 9, [0.2, 0.2, 0.2, 0.3, 0.3, 0.3, 1, 0.2, 0.2], null, target * 3, error * 4, [...flags, 'Permissive'])[0];
  if (sloppy && r.length > target * 3 * 1.5) r = MeshoptSimplifier.simplifySloppy(r, pos, 3, null, target * 3, 0.2)[0];
  const o = new Soup(), map = new Map();
  for (const i of r) { if (!map.has(i)) map.set(i, o.copyVert(s, i)); o.idx.push(map.get(i)); }
  return o;
}

/** Output document with one node per part. */
export class Out {
  constructor({ colourBits = 16 } = {}) { this.colourBits = colourBits; this.doc = new Document(); this.buf = this.doc.createBuffer(); this.scene = this.doc.createScene('car'); this.atlas = null; this.livery = null; this.stats = {}; }
  setAtlas(webp) {
    if (!webp) return;
    this.doc.createExtension(EXTTextureWebP).setRequired(true);
    this.atlas = this.doc.createTexture('atlas').setImage(webp).setMimeType('image/webp');
  }
  /** Painted graphics, projected onto the shell by the shader. Travels in the metal-roughness slot, which is read as plain numbers. */
  setLivery(webp) {
    if (!webp) return;
    this.doc.createExtension(EXTTextureWebP).setRequired(true);
    this.livery = this.doc.createTexture('livery').setImage(webp).setMimeType('image/webp');
  }
  add(name, soup, { skin = false } = {}) {
    if (!soup || soup.tris === 0) throw new Error(`empty part ${name}`);
    const d = this.doc, mat = d.createMaterial(name);
    if (this.atlas) mat.setBaseColorTexture(this.atlas);
    if (this.livery && name === 'body0') mat.setMetallicRoughnessTexture(this.livery);
    const u8 = (a) => Uint8Array.from(a, (v) => Math.round(Math.min(1, Math.max(0, v)) * 255));
    const u16 = (a) => Uint16Array.from(a, (v) => Math.round(Math.min(1, Math.max(0, v)) * 65535));
    const idx = soup.count > 65535 ? Uint32Array.from(soup.idx) : Uint16Array.from(soup.idx);
    const prim = d.createPrimitive().setMaterial(mat)
      .setIndices(d.createAccessor().setType('SCALAR').setArray(idx).setBuffer(this.buf))
      .setAttribute('POSITION', d.createAccessor().setType('VEC3').setArray(Float32Array.from(soup.pos)).setBuffer(this.buf))
      .setAttribute('NORMAL', d.createAccessor().setType('VEC3').setArray(Float32Array.from(soup.nor)).setBuffer(this.buf))
      .setAttribute('COLOR_0', d.createAccessor().setType('VEC3').setArray((this.colourBits === 8 ? u8 : u16)(soup.col)).setNormalized(true).setBuffer(this.buf))
      .setAttribute('_MAT', d.createAccessor().setType('VEC4').setArray(u8(soup.mat)).setNormalized(true).setBuffer(this.buf));
    if (this.atlas) prim.setAttribute('TEXCOORD_0', d.createAccessor().setType('VEC2').setArray(Float32Array.from(soup.uv)).setBuffer(this.buf));
    if (skin) prim.setAttribute('_W', d.createAccessor().setType('SCALAR').setArray(u8(soup.w)).setNormalized(true).setBuffer(this.buf));
    this.scene.addChild(d.createNode(name).setMesh(d.createMesh(name).addPrimitive(prim)));
    this.stats[name] = soup.tris;
  }
  async write(file, extras) {
    this.scene.setExtras(extras);
    await this.doc.transform(reorder({ encoder: MeshoptEncoder }), quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 14, quantizeColor: this.colourBits }));
    this.doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
    // Written beside and swapped in: the game never reads half a file, and hard-linked copies keep theirs.
    const next = file.replace(/\.glb$/, '.next.glb'); await io.write(next, this.doc); fs.renameSync(next, file);
  }
}
