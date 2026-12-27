// Curves, control cages and Catmull-Clark subdivision for tools/build-cars-body.mjs. Start reading there.
import { add, cross, dot, norm, scale, sub } from './build-cars-mesh.mjs';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const mix = (a, b, t) => a + (b - a) * t;
/** 0 below `a`, 1 above `b`, with a smooth second derivative: nothing made with it shows a line in the reflections. */
export const ramp = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * t * (t * (t * 6 - 15) + 10); };
/** 1 at 0, 0 from `w` on; a round hill. */
export const hill = (d, w) => { const t = Math.abs(d) / w; return t >= 1 ? 0 : (1 - t * t) ** 3; };

/**
 * Natural cubic spline through keys [[t, a, b, ...], ...]: curvature is continuous, so few keys give a fair line. Returns
 * t => [a, b, ...]; outside the keys it goes on straight. With one value per key it returns a plain number.
 */
export function spline(keys) {
  const n = keys.length, m = keys[0].length - 1, T = keys.map((k) => k[0]);
  if (n === 1) return () => (m === 1 ? keys[0][1] : keys[0].slice(1));
  const S = Array.from({ length: m }, (_, c) => { // second derivatives
    const y = keys.map((k) => k[c + 1]), a = new Array(n).fill(0), b = new Array(n).fill(1), cc = new Array(n).fill(0), d = new Array(n).fill(0);
    for (let i = 1; i < n - 1; i++) { const h0 = T[i] - T[i - 1], h1 = T[i + 1] - T[i]; a[i] = h0; b[i] = 2 * (h0 + h1); cc[i] = h1; d[i] = 6 * ((y[i + 1] - y[i]) / h1 - (y[i] - y[i - 1]) / h0); }
    for (let i = 1; i < n; i++) { const w = a[i] / b[i - 1]; b[i] -= w * cc[i - 1]; d[i] -= w * d[i - 1]; }
    const M = new Array(n).fill(0); for (let i = n - 1; i >= 0; i--) M[i] = (d[i] - (i < n - 1 ? cc[i] * M[i + 1] : 0)) / b[i];
    return { y, M };
  });
  return (t) => {
    let i = 0; while (i < n - 2 && t > T[i + 1]) i++;
    const h = T[i + 1] - T[i], out = S.map(({ y, M }) => {
      const slope = (y[i + 1] - y[i]) / h;
      if (t < T[0]) return y[0] + (t - T[0]) * (slope - (h * (2 * M[0] + M[1])) / 6);
      if (t > T[n - 1]) return y[n - 1] + (t - T[n - 1]) * (slope + (h * (M[n - 2] + 2 * M[n - 1])) / 6);
      const u = t - T[i], v = T[i + 1] - t;
      return (M[i] * v ** 3 + M[i + 1] * u ** 3) / (6 * h) + (y[i] / h - (M[i] * h) / 6) * v + (y[i + 1] / h - (M[i + 1] * h) / 6) * u;
    });
    return m === 1 ? out[0] : out;
  };
}

// ---- flat curves: lists of 2D points -------------------------------------------------------------------------------

/** A smooth curve through the points (centripetal, so it never loops), sampled about every `step`. */
export function flow(points, { closed = false, step = 0.008 } = {}) {
  const n = points.length, out = [], at = (i) => (closed ? points[((i % n) + n) % n] : i < 0 ? [2 * points[0][0] - points[1][0], 2 * points[0][1] - points[1][1]] : i >= n ? [2 * points[n - 1][0] - points[n - 2][0], 2 * points[n - 1][1] - points[n - 2][1]] : points[i]);
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const p = [at(i - 1), at(i), at(i + 1), at(i + 2)], t = [0]; for (let k = 0; k < 3; k++) t.push(t[k] + Math.max(1e-6, Math.hypot(p[k + 1][0] - p[k][0], p[k + 1][1] - p[k][1]) ** 0.5));
    const len = Math.hypot(p[2][0] - p[1][0], p[2][1] - p[1][1]), steps = Math.max(1, Math.ceil(len / step));
    for (let s = 0; s < steps; s++) {
      const u = mix(t[1], t[2], s / steps), L = (a, b, ta, tb) => [0, 1].map((k) => ((tb - u) * a[k] + (u - ta) * b[k]) / (tb - ta));
      const a1 = L(p[0], p[1], t[0], t[1]), a2 = L(p[1], p[2], t[1], t[2]), a3 = L(p[2], p[3], t[2], t[3]), b1 = L(a1, a2, t[0], t[2]), b2 = L(a2, a3, t[1], t[3]);
      out.push(L(b1, b2, t[1], t[2]));
    }
  }
  if (!closed) out.push([...points[n - 1]]);
  return out;
}

/** Straight lines through the points with rounded corners. A point may carry its own radius as a third number. */
export function rounded(points, r = 0.03, { closed = true, step = 0.008 } = {}) {
  const n = points.length, out = [];
  for (let i = 0; i < n; i++) {
    if (!closed && (i === 0 || i === n - 1)) { out.push([points[i][0], points[i][1]]); continue; }
    const p = points[i], a = points[(i + n - 1) % n], b = points[(i + 1) % n], da = [a[0] - p[0], a[1] - p[1]], db = [b[0] - p[0], b[1] - p[1]], la = Math.hypot(...da), lb = Math.hypot(...db);
    const cos = clamp((da[0] * db[0] + da[1] * db[1]) / (la * lb), -1, 1), half = Math.acos(cos) / 2, rad = p[2] ?? r;
    const cut = Math.min(rad / Math.tan(half), la * 0.49, lb * 0.49); if (cut < 1e-5 || half > 1.565) { out.push([p[0], p[1]]); continue; }
    const A = [p[0] + (da[0] / la) * cut, p[1] + (da[1] / la) * cut], B = [p[0] + (db[0] / lb) * cut, p[1] + (db[1] / lb) * cut], w = Math.sin(half), arc = 2 * cut * Math.cos(half), k = Math.max(4, Math.ceil(arc / step));
    for (let s = 0; s <= k; s++) { const t = s / k, q = (1 - t) ** 2 + 2 * w * t * (1 - t) + t * t; out.push([0, 1].map((c) => ((1 - t) ** 2 * A[c] + 2 * w * t * (1 - t) * p[c] + t * t * B[c]) / q)); } // a conic: an exact arc
  }
  return out;
}
export const circle = (c, r, n = 96) => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2; return [c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r]; });
/** A closed outline from an upper and a lower curve that run the same way. */
export const between = (upper, lower) => [...upper, ...[...lower].reverse()];
/** Moves a flat curve sideways: to its left when `d` is positive. */
export function offset(list, d, closed = false) {
  const n = list.length;
  return list.map((p, i) => { const a = closed ? list[(i + n - 1) % n] : list[Math.max(0, i - 1)], b = closed ? list[(i + 1) % n] : list[Math.min(n - 1, i + 1)], x = b[0] - a[0], y = b[1] - a[1], l = Math.hypot(x, y) || 1; return [p[0] - (y / l) * d, p[1] + (x / l) * d]; });
}

const PLANES = { side: (p) => [p[2], p[1]], top: (p) => [p[2], p[0]], front: (p) => [p[0], p[1]] };
const FACING = { side: (n) => n[0] > 0.12, top: (n) => n[1] > 0.08, front: (n) => Math.abs(n[2]) > 0.08 };
/**
 * A cutter: the distance of a point on the car to a flat curve seen from the `side` (z, y), the `top` (z, x) or the
 * `front` (x, y; use `where` to choose nose or tail). Closed curves are negative inside. Open curves are negative on the
 * left of their direction and go on straight past their ends. `where(p, n)` limits it to a part of the skin; without it the
 * faces turned that way count.
 */
export function cutter(plane, points, { closed = true, where = null } = {}) {
  const to = typeof plane === 'function' ? plane : PLANES[plane], face = FACING[plane] ?? (() => true), pts = points.map((p) => [p[0], p[1]]);
  if (!closed) { const n = pts.length, ext = (a, b) => { const l = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1; return [a[0] + ((a[0] - b[0]) / l) * 9, a[1] + ((a[1] - b[1]) / l) * 9]; }; pts.unshift(ext(pts[0], pts[1])); pts.push(ext(pts[n], pts[n - 1])); }
  const n = pts.length, segs = closed ? n : n - 1;
  const d2 = ([x, y]) => {
    let best = Infinity, bi = 0, bt = 0, inside = false;
    for (let i = 0; i < segs; i++) {
      const a = pts[i], b = pts[(i + 1) % n], ex = b[0] - a[0], ey = b[1] - a[1], l = ex * ex + ey * ey || 1e-12, t = clamp(((x - a[0]) * ex + (y - a[1]) * ey) / l, 0, 1), dx = x - a[0] - ex * t, dy = y - a[1] - ey * t, d = dx * dx + dy * dy;
      if (d < best) { best = d; bi = i; bt = t; }
      if (closed && a[1] > y !== b[1] > y && x < a[0] + ((y - a[1]) * ex) / ey) inside = !inside;
    }
    const r = Math.sqrt(best); if (closed) return inside ? -r : r;
    const turn = (i) => { const a = pts[i], b = pts[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; };
    let nn = turn(bi); if (bt >= 1 && bi + 1 < segs) { const m = turn(bi + 1); nn = [nn[0] + m[0], nn[1] + m[1]]; } else if (bt <= 0 && bi > 0) { const m = turn(bi - 1); nn = [nn[0] + m[0], nn[1] + m[1]]; }
    const a = pts[bi], b = pts[bi + 1], q = [a[0] + (b[0] - a[0]) * bt, a[1] + (b[1] - a[1]) * bt];
    return (x - q[0]) * nn[0] + (y - q[1]) * nn[1] > 0 ? -r : r;
  };
  return { d: (p) => d2(to(p)), where: where ?? ((p, nn) => face(nn)) };
}
/** A cutter from any function p => signed distance. */
export const field = (d, where = null) => ({ d, where: where ?? (() => true) });

// ---- cages ---------------------------------------------------------------------------------------------------------

/** A line running along the car: keys [z, x, y] from nose to tail. The first and last z are where it ends. `crease` 0..4 may be a function of z. */
export const line = (keys, crease = 0) => { const s = spline(keys); return { z0: keys[0][0], z1: keys[keys.length - 1][0], at: (z) => { const [x, y] = s(z); return [x, y, z]; }, crease: typeof crease === 'function' ? crease : () => crease }; };

/**
 * The cage of a closed body from lines that run along it. `top`: from the middle (x = 0) out to the shoulder; `side`: from
 * under the shoulder down to above the sill; `bottom`: from the middle of the floor out to the sill, as many as `top`. The
 * side lines run on round the nose and the tail, which are filled from the ends of the lines. `stations`: how many cross
 * sections, or a list of z. `nose`/`tail` (u 0 middle .. 1 corner, v 0 top .. 1 bottom) return an extra [dy, dz] for the fill.
 */
export function boxCage({ stations = 22, top, side, bottom, nose = null, tail = null, ease = 0.9 }) {
  const ring = [...top, ...side, ...[...bottom].reverse()], T = top.length, m = side.length, zF = Math.min(...ring.map((l) => l.z0)), zR = Math.max(...ring.map((l) => l.z1));
  const zs = Array.isArray(stations) ? stations : Array.from({ length: stations }, (_, i) => mix(zF, zR, i / (stations - 1))), S = zs.length, V = [], quads = [], creases = [];
  const place = (l, z) => z + (l.z0 - zF) * (1 - ramp(0, 1, (z - zF) / ease)) + (l.z1 - zR) * (1 - ramp(0, 1, (zR - z) / ease));
  const id = (p) => V.push(p) - 1, G = zs.map((z, i) => ring.map((l) => { const zz = i === 0 ? l.z0 : i === S - 1 ? l.z1 : place(l, z); return id(l.at(zz)); }));
  for (let i = 0; i + 1 < S; i++) for (let j = 0; j + 1 < ring.length; j++) { quads.push([G[i][j], G[i][j + 1], G[i + 1][j + 1], G[i + 1][j]]); }
  for (let i = 0; i + 1 < S; i++) ring.forEach((l, j) => { const c = l.crease((V[G[i][j]][2] + V[G[i + 1][j]][2]) / 2); if (c > 0) creases.push([G[i][j], G[i + 1][j], c]); });
  for (const [g, extra, back] of [[G[0], nose, false], [G[S - 1], tail, true]]) {
    // Rows from the top edge down, columns from the middle out; the inside is a blend of the four edges (Coons).
    const C = Array.from({ length: m + 2 }, () => new Array(T)), P = (r, c) => V[C[r][c]];
    for (let c = 0; c < T; c++) { C[0][c] = g[c]; C[m + 1][c] = g[ring.length - 1 - c]; }
    for (let r = 1; r <= m; r++) C[r][T - 1] = g[T - 1 + r];
    for (let r = 1; r <= m; r++) for (let c = 0; c < T - 1; c++) {
      const v = r / (m + 1), xc = P(0, c)[0], vy = (P(r, T - 1)[1] - P(0, T - 1)[1]) / (P(m + 1, T - 1)[1] - P(0, T - 1)[1]), u = xc / P(0, T - 1)[0], corner = P(r, T - 1), a = P(0, c), b = P(m + 1, c), A = P(0, T - 1), B = P(m + 1, T - 1);
      const base = [0, 1, 2].map((k) => mix(a[k], b[k], vy) + u * (corner[k] - mix(A[k], B[k], vy))), e = extra ? extra(u, v) : [0, 0]; base[0] = c === 0 ? 0 : base[0]; C[r][c] = id([base[0], base[1] + e[0], base[2] + e[1]]);
    }
    for (let r = 0; r <= m; r++) for (let c = 0; c + 1 < T; c++) quads.push(back ? [C[r][c], C[r][c + 1], C[r + 1][c + 1], C[r + 1][c]] : [C[r][c], C[r + 1][c], C[r + 1][c + 1], C[r][c + 1]]);
  }
  return mirrored(V, quads, creases);
}

/** The cage of an open shell (a canopy, a wing blade, a fender): the same lines, from the middle or the upper edge to the lower edge, without ends. */
export function sheetCage({ stations = 14, lines, ease = 0.6, mirror = true }) {
  const zF = Math.min(...lines.map((l) => l.z0)), zR = Math.max(...lines.map((l) => l.z1)), zs = Array.isArray(stations) ? stations : Array.from({ length: stations }, (_, i) => mix(zF, zR, i / (stations - 1))), S = zs.length, V = [], quads = [], creases = [];
  const place = (l, z) => z + (l.z0 - zF) * (1 - ramp(0, 1, (z - zF) / ease)) + (l.z1 - zR) * (1 - ramp(0, 1, (zR - z) / ease));
  const G = zs.map((z, i) => lines.map((l) => V.push(l.at(i === 0 ? l.z0 : i === S - 1 ? l.z1 : place(l, z))) - 1));
  for (let i = 0; i + 1 < S; i++) for (let j = 0; j + 1 < lines.length; j++) quads.push([G[i][j], G[i][j + 1], G[i + 1][j + 1], G[i + 1][j]]);
  for (let i = 0; i + 1 < S; i++) lines.forEach((l, j) => { const c = l.crease((V[G[i][j]][2] + V[G[i + 1][j]][2]) / 2); if (c > 0) creases.push([G[i][j], G[i + 1][j], c]); });
  return mirror ? mirrored(V, quads, creases) : { V, quads: quads.map(([a, b, c, d]) => [a, d, c, b]), creases, mirror: false };
}

/** Any grid of points as a cage: rows of columns. `closed` joins the last column to the first. */
export function gridCage(rows, { closed = false, mirror = false } = {}) {
  const V = rows.flat(), C = rows[0].length, quads = []; for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j + 1 < C + (closed ? 1 : 0); j++) quads.push([i * C + j, i * C + ((j + 1) % C), (i + 1) * C + ((j + 1) % C), (i + 1) * C + j]);
  return mirror ? mirrored(V, quads, []) : { V, quads, creases: [], mirror: false };
}

/** Adds the left half. Points with x = 0 are shared. */
function mirrored(V, quads, creases) {
  quads = quads.map(([a, b, c, d]) => [a, d, c, b]); // front seen counter-clockwise
  const P = [...V], other = V.map((p, i) => { if (Math.abs(p[0]) < 1e-9) { p[0] = 0; return i; } P.push([-p[0], p[1], p[2]]); return P.length - 1; });
  return { V: P, quads: [...quads, ...quads.map(([a, b, c, d]) => [other[a], other[d], other[c], other[b]])], creases: [...creases, ...creases.map(([a, b, w]) => [other[a], other[b], w])], mirror: true };
}

/** Catmull-Clark with half-sharp creases, then every point moved to its place on the limit surface with the normal there. Gives { pos, nor, quads }. */
export function catmull(cage, levels = 3) {
  let V = cage.V, F = cage.quads, K = new Map(); const key = (a, b) => (a < b ? a * 4194304 + b : b * 4194304 + a);
  for (const [a, b, w] of cage.creases) K.set(key(a, b), w);
  for (let l = 0; l < levels; l++) {
    const n = V.length, E = new Map(), out = V.map(() => [0, 0, 0]), fp = F.map((f) => scale(add(add(V[f[0]], V[f[1]]), add(V[f[2]], V[f[3]])), 0.25));
    F.forEach((f, fi) => { for (let k = 0; k < 4; k++) { const a = f[k], b = f[(k + 1) % 4], kk = key(a, b); let e = E.get(kk); if (!e) E.set(kk, (e = { a, b, f: [], id: 0, s: K.get(kk) ?? 0 })); e.f.push(fi); } });
    const fa = V.map(() => [0, 0, 0]), ea = V.map(() => [0, 0, 0]), nf = new Int32Array(n), ne = new Int32Array(n), sharp = V.map(() => []);
    F.forEach((f, fi) => { for (const v of f) { const q = fa[v], p = fp[fi]; q[0] += p[0]; q[1] += p[1]; q[2] += p[2]; nf[v]++; } });
    for (const e of E.values()) { const A = V[e.a], B = V[e.b], m = scale(add(A, B), 0.5); for (const v of [e.a, e.b]) { const q = ea[v]; q[0] += m[0]; q[1] += m[1]; q[2] += m[2]; ne[v]++; } const s = e.f.length < 2 ? 9 : e.s; if (s > 0) { sharp[e.a].push([e.b, s]); sharp[e.b].push([e.a, s]); } }
    for (let v = 0; v < n; v++) {
      const N = nf[v], P = V[v], sm = [0, 1, 2].map((k) => (fa[v][k] / N + (2 * ea[v][k]) / ne[v] + (N - 3) * P[k]) / N), sh = sharp[v];
      if (sh.length < 2) { out[v] = sm; continue; }
      const hard = sh.length === 2 ? [0, 1, 2].map((k) => (V[sh[0][0]][k] + 6 * P[k] + V[sh[1][0]][k]) / 8) : P, w = Math.min(1, sh.reduce((t, s) => t + s[1], 0) / sh.length); out[v] = sm.map((c, k) => mix(c, hard[k], w));
    }
    const NV = [...out], nk = new Map();
    for (const e of E.values()) {
      const m = scale(add(V[e.a], V[e.b]), 0.5), s = e.f.length < 2 ? 9 : e.s, soft = e.f.length < 2 ? m : scale(add(add(V[e.a], V[e.b]), add(fp[e.f[0]], fp[e.f[1]])), 0.25), w = Math.min(1, s);
      e.id = NV.push(soft.map((c, k) => mix(c, m[k], w))) - 1; if (e.f.length === 2 && e.s > 1) { nk.set(key(e.a, e.id), e.s - 1); nk.set(key(e.b, e.id), e.s - 1); }
    }
    const base = NV.length; for (const p of fp) NV.push(p);
    const NF = []; F.forEach((f, fi) => { const e = f.map((a, k) => E.get(key(a, f[(k + 1) % 4])).id); for (let k = 0; k < 4; k++) NF.push([f[k], e[k], base + fi, e[(k + 3) % 4]]); });
    V = NV; F = NF; K = nk;
  }
  return limit(V, F);
}

function limit(V, F) {
  const n = V.length, ring = V.map(() => []), pos = new Array(n), nor = new Array(n);
  for (const f of F) for (let k = 0; k < 4; k++) ring[f[k]].push([f[(k + 1) % 4], f[(k + 2) % 4], f[(k + 3) % 4]]);
  for (let v = 0; v < n; v++) {
    const R = ring[v], N = R.length, from = new Map(R.map((r) => [r[0], r])), inn = new Set(R.map((r) => r[2])), start = R.find((r) => !inn.has(r[0]));
    if (start) { // on an open edge: a cubic along the border
      let r = start, last = r[2]; while (from.has(last)) { r = from.get(last); last = r[2]; }
      const a = V[start[0]], b = V[last]; pos[v] = N === 1 ? V[v] : [0, 1, 2].map((k) => (a[k] + 4 * V[v][k] + b[k]) / 6);
      let s = [0, 0, 0]; for (const q of R) s = add(s, cross(sub(V[q[0]], V[v]), sub(V[q[2]], V[v]))); nor[v] = norm(s); continue;
    }
    const order = [R[0]]; while (order.length < N) order.push(from.get(order[order.length - 1][2]));
    let e = [0, 0, 0], f = [0, 0, 0], t1 = [0, 0, 0], t2 = [0, 0, 0]; const c = Math.cos(Math.PI / N), A = 1 + Math.cos((2 * Math.PI) / N) + c * Math.sqrt(2 * (9 + Math.cos((2 * Math.PI) / N)));
    order.forEach((r, i) => { const E = V[r[0]], D = V[r[1]], a = (2 * Math.PI * i) / N, b = (2 * Math.PI * (i + 1)) / N; e = add(e, E); f = add(f, D); t1 = add(t1, add(scale(E, A * Math.cos(a)), scale(D, Math.cos(a) + Math.cos(b)))); t2 = add(t2, add(scale(E, A * Math.sin(a)), scale(D, Math.sin(a) + Math.sin(b)))); });
    pos[v] = [0, 1, 2].map((k) => (N * N * V[v][k] + 4 * e[k] + f[k]) / (N * (N + 5))); let nn = norm(cross(t1, t2));
    const face = cross(sub(V[order[0][0]], V[v]), sub(V[order[0][2]], V[v])); if (dot(nn, face) < 0) nn = scale(nn, -1); nor[v] = nn;
  }
  return { pos, nor, quads: F };
}
