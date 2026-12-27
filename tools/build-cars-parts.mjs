// Small modelled parts added to the sources: tubes, lamps, flaps, a driver.
import { add, cross, dot, norm, scale, sub, WHITE_UV } from './build-cars-mesh.mjs';

const mat = (L) => [L.kind / 8, L.r, L.m, 1];

/** Quad a-b-c-d, counter-clockwise seen from the front. */
export function quad(s, a, b, c, d, L) {
  const n = norm(cross(sub(b, a), sub(d, a))), m = mat(L);
  const i = [a, b, c, d].map((p) => s.vert(p, n, L.c, m, WHITE_UV, -1, L.w ?? 0));
  s.idx.push(i[0], i[1], i[2], i[0], i[2], i[3]);
}

/** Frame perpendicular to a direction. */
function basis(d) {
  const a = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], u = norm(cross(d, a)), v = cross(u, d);
  return [u, v];
}

/**
 * A tube through `points` with radius `r` (number or per-point array), smooth around and
 * with optional end caps.
 */
export function tube(s, points, r, L, { seg = 12, caps = true, weights = null } = {}) {
  const m = mat(L), rings = [];
  let prevU = null;
  for (let k = 0; k < points.length; k++) {
    const p = points[k], d = norm(sub(points[Math.min(points.length - 1, k + 1)], points[Math.max(0, k - 1)]));
    let [u, v] = basis(d);
    if (prevU) { u = norm(sub(prevU, scale(d, dot(prevU, d)))); v = cross(u, d); } // no twisting
    prevU = u;
    const rad = Array.isArray(r) ? r[k] : r, w = weights ? weights[k] : L.w ?? 0, ring = [];
    for (let j = 0; j <= seg; j++) {
      const a = (j / seg) * Math.PI * 2, n = add(scale(u, Math.cos(a)), scale(v, Math.sin(a)));
      ring.push(s.vert(add(p, scale(n, rad)), n, L.c, m, WHITE_UV, -1, w));
    }
    rings.push(ring);
  }
  for (let k = 0; k + 1 < rings.length; k++) for (let j = 0; j < seg; j++) {
    const a = rings[k][j], b = rings[k][j + 1], c = rings[k + 1][j + 1], d = rings[k + 1][j];
    s.idx.push(a, d, c, a, c, b);
  }
  if (caps) for (const [k, sg] of [[0, -1], [points.length - 1, 1]]) {
    const d = scale(norm(sub(points[Math.min(points.length - 1, k + (sg > 0 ? 0 : 1))], points[Math.max(0, k - (sg > 0 ? 1 : 0))])), 1);
    const n = scale(d, sg), w = weights ? weights[k] : L.w ?? 0;
    const c = s.vert(points[k], n, L.c, m, WHITE_UV, -1, w), ring = rings[k].map((i) => s.vert(s.pos.slice(i * 3, i * 3 + 3), n, L.c, m, WHITE_UV, -1, w));
    for (let j = 0; j < seg; j++) if (sg > 0) s.idx.push(c, ring[j], ring[j + 1]); else s.idx.push(c, ring[j + 1], ring[j]);
  }
  return s;
}

/** Straight cylinder from a to b. */
export const cylinder = (s, a, b, r, L, opts) => tube(s, [a, b], r, L, opts);

/** Box from a centre, half sizes and optional rotation about x (pitch) then y (yaw). */
export function box(s, c, h, L, { pitch = 0, yaw = 0 } = {}) {
  const cp = Math.cos(pitch), sp = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw);
  const rot = (p) => { const y = p[1] * cp - p[2] * sp, z = p[1] * sp + p[2] * cp; return [p[0] * cy + z * sy, y, -p[0] * sy + z * cy]; };
  const P = (x, y, z) => add(c, rot([x * h[0], y * h[1], z * h[2]]));
  const f = [[[1, -1, -1], [1, 1, -1], [1, 1, 1], [1, -1, 1]], [[-1, -1, 1], [-1, 1, 1], [-1, 1, -1], [-1, -1, -1]], [[-1, 1, -1], [-1, 1, 1], [1, 1, 1], [1, 1, -1]],
    [[-1, -1, 1], [-1, -1, -1], [1, -1, -1], [1, -1, 1]], [[1, -1, 1], [1, 1, 1], [-1, 1, 1], [-1, -1, 1]], [[-1, -1, -1], [-1, 1, -1], [1, 1, -1], [1, -1, -1]]];
  for (const q of f) quad(s, ...q.map((p) => P(...p)), L);
  return s;
}

/** Ellipsoid, or a patch of one: `from`/`to` are fractions from top to bottom, `around` a fraction range of the turn. */
export function ellipsoid(s, c, r, L, { seg = 16, rows = 10, from = 0, to = 1, around = [0, 1] } = {}) {
  const m = mat(L), grid = [];
  for (let i = 0; i <= rows; i++) {
    const t = from + (to - from) * (i / rows), th = t * Math.PI, row = [];
    for (let j = 0; j <= seg; j++) {
      const ph = (around[0] + (around[1] - around[0]) * (j / seg)) * Math.PI * 2, u = [Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)];
      const p = [c[0] + u[0] * r[0], c[1] + u[1] * r[1], c[2] + u[2] * r[2]], n = norm([u[0] / r[0], u[1] / r[1], u[2] / r[2]]);
      row.push(s.vert(p, n, L.c, m, WHITE_UV, -1, L.w ?? 0));
    }
    grid.push(row);
  }
  for (let i = 0; i < rows; i++) for (let j = 0; j < seg; j++) { const a = grid[i][j], b = grid[i][j + 1], cc = grid[i + 1][j + 1], d = grid[i + 1][j]; s.idx.push(a, b, cc, a, cc, d); }
  return s;
}

/**
 * A round lamp facing `dir`: housing ring, chrome bezel and a lens that is the lamp.
 * `lens` is the emissive look.
 */
export function roundLamp(s, c, dir, r, depth, shell, bezel, lens, seg = 20) {
  const d = norm(dir), [u, v] = basis(d), m = mat(lens);
  const ring = (rad, off) => Array.from({ length: seg + 1 }, (_, j) => { const a = (j / seg) * Math.PI * 2; return add(add(c, scale(d, off)), add(scale(u, Math.cos(a) * rad), scale(v, Math.sin(a) * rad))); });
  // Housing.
  const back = ring(r * 0.92, -depth), front = ring(r, 0);
  for (let j = 0; j < seg; j++) quad(s, back[j], back[j + 1], front[j + 1], front[j], shell);
  // Bezel lip.
  const lip = ring(r * 0.84, 0.004);
  for (let j = 0; j < seg; j++) quad(s, front[j], front[j + 1], lip[j + 1], lip[j], bezel);
  // Domed lens.
  const tip = s.vert(add(c, scale(d, r * 0.18)), d, lens.c, m, WHITE_UV, -1, 0), rim = lip.map((p) => s.vert(p, norm(add(d, scale(sub(p, c), 0.6 / r))), lens.c, m, WHITE_UV, -1, 0));
  for (let j = 0; j < seg; j++) s.idx.push(tip, rim[j], rim[j + 1]);
  // Back cap.
  const bc = s.vert(add(c, scale(d, -depth)), scale(d, -1), shell.c, mat(shell), WHITE_UV, -1, 0), br = back.map((p) => s.vert(p, scale(d, -1), shell.c, mat(shell), WHITE_UV, -1, 0));
  for (let j = 0; j < seg; j++) s.idx.push(bc, br[j + 1], br[j]);
  return s;
}

/** Revolves a profile [[radius, x], ...] about the x axis. */
export function lathe(s, profile, L, seg = 32, x0 = 0) {
  const m = mat(L), rows = [];
  for (let k = 0; k < profile.length; k++) {
    const [r, x] = profile[k], prev = profile[Math.max(0, k - 1)], next = profile[Math.min(profile.length - 1, k + 1)];
    const dr = next[0] - prev[0], dx = next[1] - prev[1], row = [];
    for (let j = 0; j <= seg; j++) {
      const a = (j / seg) * Math.PI * 2, cy = Math.cos(a), sz = Math.sin(a), n = norm([-dr, dx * cy, dx * sz]);
      row.push(s.vert([x0 + x, r * cy, r * sz], n, L.c, m, WHITE_UV, -1, L.w ?? 0));
    }
    rows.push(row);
  }
  for (let k = 0; k + 1 < rows.length; k++) for (let j = 0; j < seg; j++) { const a = rows[k][j], b = rows[k][j + 1], c = rows[k + 1][j + 1], d = rows[k + 1][j]; s.idx.push(a, c, d, a, b, c); }
  return s;
}
