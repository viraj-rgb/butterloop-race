// Larger modelled parts for the race cars: lofted shells, wings, tyres, drivers, lamps and pipes.
import { add, cross, dot, KIND as P, look, norm, scale, Soup, sub, WHITE_UV } from './build-cars-mesh.mjs';
import { box, cylinder, ellipsoid, lathe, quad, tube } from './build-cars-parts.mjs';

export const RUBBER = look(P.part, [0.018, 0.018, 0.019], 0.85, 0), CARBON = look(P.carbon, [1, 1, 1], 0.35, 0), PAINT = look(P.paint, [1, 1, 1], 0.3, 0.5), ACCENT = look(P.accent, [1, 1, 1], 0.32, 0.3);
export const BLACK = look(P.part, [0.012, 0.012, 0.013], 0.55, 0), STEEL = look(P.part, [0.55, 0.55, 0.57], 0.28, 1), ALLOY = look(P.part, [0.62, 0.63, 0.65], 0.32, 1), CHROME = look(P.part, [0.9, 0.9, 0.92], 0.06, 1), DARK_METAL = look(P.part, [0.06, 0.06, 0.065], 0.35, 0.9);
export const HEAD = look(P.head, [0.9, 0.92, 1], 0.05, 0), TAIL = look(P.tail, [0.35, 0.01, 0.008], 0.15, 0), SMOKED = look(P.part, [0.004, 0.005, 0.006], 0.04, 0.1);
const vec = (L) => [L.kind / 8, L.r, L.m, 1];

/**
 * A smooth surface through rows of points. Rows run along the part, points around it. `L` is a look or a function
 * (row, column) => look; borders between looks stay sharp because their corners are split.
 */
export function loft(s, rows, L, { closed = false, flip = false } = {}) {
  const R = rows.length, C = rows[0].length, at = (i, j) => rows[i][closed ? ((j % (C - 1)) + C - 1) % (C - 1) : Math.min(C - 1, Math.max(0, j))];
  const normal = (i, j) => { const du = sub(rows[Math.min(R - 1, i + 1)][j], rows[Math.max(0, i - 1)][j]), dv = sub(at(i, j + 1), at(i, j - 1)); let n = cross(du, dv); if (Math.hypot(...n) < 1e-12) n = cross(sub(rows[Math.min(R - 1, i + 1)][Math.min(C - 1, j + 1)], rows[Math.max(0, i - 1)][j]), dv); return norm(flip ? scale(n, -1) : n); };
  const N = rows.map((r, i) => r.map((_, j) => normal(i, j))), pick = typeof L === 'function' ? L : () => L, cache = new Map();
  const v = (i, j, lk) => { const k = `${i},${j},${lk.kind},${lk.r},${lk.m},${lk.c}`; if (!cache.has(k)) cache.set(k, s.vert(rows[i][j], N[i][j], lk.c, vec(lk), WHITE_UV, -1, lk.w ?? 0)); return cache.get(k); };
  for (let i = 0; i + 1 < R; i++) for (let j = 0; j + 1 < C; j++) {
    const lk = pick(i, j); if (!lk) continue; const a = v(i, j, lk), b = v(i + 1, j, lk), c = v(i + 1, j + 1, lk), d = v(i, j + 1, lk);
    if (flip) s.idx.push(a, d, c, a, c, b); else s.idx.push(a, b, c, a, c, d);
  }
  return s;
}

/** An aerofoil outline, chord 1 along +z, thickness and camber as shares of the chord; negative camber presses down. */
export function foil(n = 10, thick = 0.11, camber = -0.08) {
  const up = [], down = [];
  for (let i = 0; i <= n; i++) {
    const c = (1 - Math.cos((Math.PI * i) / n)) / 2, t = 5 * thick * (0.2969 * Math.sqrt(c) - 0.126 * c - 0.3516 * c * c + 0.2843 * c ** 3 - 0.1036 * c ** 4), m = camber * Math.sin(Math.PI * c);
    up.push([c, m + t]); down.push([c, m - t]);
  }
  return [...up, ...down.reverse().slice(1)];
}

/**
 * A wing across the car. `span(t)` for t in -1..1 gives { x, y, z, chord, angle, thick? }: the leading edge, the chord length
 * and the angle of attack (radians, positive lifts the trailing edge).
 */
export function wing(s, span, L, { steps = 24, shape = foil(), caps = true } = {}) {
  const rows = [];
  for (let i = 0; i <= steps; i++) {
    const g = span(-1 + (2 * i) / steps), c = Math.cos(g.angle), k = Math.sin(g.angle);
    rows.push(shape.map(([z, y]) => [g.x, g.y + (z * k + y * c) * g.chord, g.z + (z * c - y * k) * g.chord]));
  }
  loft(s, rows, L, { closed: true, flip: true });
  if (caps) for (const [row, sg] of [[rows[0], -1], [rows[steps], 1]]) {
    const lk = typeof L === 'function' ? L(sg < 0 ? 0 : steps - 1, 0) : L, mid = scale(row.reduce((a, p) => add(a, p), [0, 0, 0]), 1 / row.length), n = [sg, 0, 0], c = s.vert(mid, n, lk.c, vec(lk)), ring = row.map((p) => s.vert(p, n, lk.c, vec(lk)));
    for (let j = 0; j + 1 < ring.length; j++) if (sg > 0) s.idx.push(c, ring[j + 1], ring[j]); else s.idx.push(c, ring[j], ring[j + 1]);
  }
  return s;
}

/** A flat plate of a given thickness standing in the car's length: outline in (z, y), at x, with smooth corners left to the outline. */
export function plate(s, outline, x, thick, L, { lean = 0, bow = null } = {}) {
  const X = (sg, [, y]) => x + (sg * thick) / 2 + lean * y, P3 = (sg, p) => [X(sg, p) + (bow ? bow(p) : 0), p[1], p[0]], n = outline.length;
  let area = 0; for (let i = 0; i < n; i++) { const a = outline[i], b = outline[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
  const o = area > 0 ? outline : [...outline].reverse(), tri = earcut(o), m = vec(L);
  for (const sg of [-1, 1]) {
    const v = o.map((p) => s.vert(P3(sg, p), [sg, 0, 0], L.c, m));
    for (const [a, b, c] of tri) if (sg < 0) s.idx.push(v[a], v[b], v[c]); else s.idx.push(v[a], v[c], v[b]);
  }
  for (let i = 0; i < n; i++) { const a = o[i], b = o[(i + 1) % n]; quad(s, P3(-1, a), P3(1, a), P3(1, b), P3(-1, b), L); }
  return s;
}

/** Ear clipping for a simple polygon, counter-clockwise. */
export function earcut(p) {
  const idx = p.map((_, i) => i), out = [], area = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  let guard = 0;
  while (idx.length > 3 && guard++ < 5000) {
    let cut = false;
    for (let i = 0; i < idx.length; i++) {
      const a = idx[(i + idx.length - 1) % idx.length], b = idx[i], c = idx[(i + 1) % idx.length];
      if (area(p[a], p[b], p[c]) <= 1e-12) continue;
      if (idx.some((k) => k !== a && k !== b && k !== c && area(p[a], p[b], p[k]) >= 0 && area(p[b], p[c], p[k]) >= 0 && area(p[c], p[a], p[k]) >= 0)) continue;
      out.push([a, b, c]); idx.splice(i, 1); cut = true; break;
    }
    if (!cut) break;
  }
  if (idx.length === 3) out.push([idx[0], idx[1], idx[2]]);
  return out;
}

/** A flat sheet seen from above: outline in (z, x), between two heights. `y` may be a function (z, x) => height of the underside. */
export function sheet(s, outline, y, thick, L, { under = L } = {}) {
  let area = 0; const n = outline.length; for (let i = 0; i < n; i++) { const a = outline[i], b = outline[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
  const o = area > 0 ? outline : [...outline].reverse(), tri = earcut(o), Y = typeof y === 'function' ? y : () => y, P3 = (p, t) => [p[1], Y(p[0], p[1]) + t, p[0]];
  const top = o.map((p) => s.vert(P3(p, thick), [0, 1, 0], L.c, vec(L))), low = o.map((p) => s.vert(P3(p, 0), [0, -1, 0], under.c, vec(under)));
  for (const [a, b, c] of tri) { s.idx.push(top[a], top[b], top[c]); s.idx.push(low[a], low[c], low[b]); }
  for (let i = 0; i < n; i++) { const a = o[i], b = o[(i + 1) % n]; quad(s, P3(a, 0), P3(b, 0), P3(b, thick), P3(a, thick), L); }
  return s;
}

/**
 * A turned tyre: radius R, width w, fitted to a rim of radius `bead`. `round` rounds the shoulders and `bulge` the sidewalls.
 * The tread, letters and bands are drawn by the shader.
 */
export function turnedTyre(R, w, bead, { round = 0.18, bulge = 0.04, seg = 72, crown = 0.004, L = RUBBER } = {}) {
  const h = w / 2, sh = Math.min(h * 0.6, (R - bead) * 0.75, R * round), side = [], b = bead * 0.975;
  // Bead lip, belly, then the shoulder as a quarter of an ellipse up to a slightly crowned tread.
  side.push([b, h * 0.80], [b + (R - b) * 0.06, h * 0.87]);
  for (let i = 1; i <= 5; i++) { const t = i / 6; side.push([b + (R - sh - b) * (0.06 + 0.94 * t), h * (0.87 + 0.13 * Math.sin((t * Math.PI) / 2)) + bulge * h * Math.sin(Math.PI * t) * 0.6]); }
  for (let i = 0; i <= 5; i++) { const a = (i / 5) * (Math.PI / 2); side.push([R - crown - sh + Math.sin(a) * sh, h - sh * 0.62 + Math.cos(a) * sh * 0.62]); }
  const half = side.map(([r, x]) => [r, x]), full = [...half.map(([r, x]) => [r, -x]), [R, 0], ...[...half].reverse()];
  return lathe(new Soup(), full, L, seg);
}

/** Lamp made of parts: dark bowl, bright reflector and an emitter ring or bars, for faces that are flat along z. */
export function ledRing(s, c, r, L, { tube: t = 0.006, seg = 28, face = -1, from = 0, to = 1 } = {}) {
  const pts = []; for (let i = 0; i <= seg; i++) { const a = (from + ((to - from) * i) / seg) * Math.PI * 2; pts.push([c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r, c[2] + face * 0.002]); }
  return tube(s, pts, t, L, { seg: 6, caps: to - from < 1 });
}

/** An open pipe end: bright outside, black inside. */
export function pipe(s, points, r, L, { seg = 14, inside = look(P.part, [0.015, 0.014, 0.013], 0.85, 0.2), wall = 0.12, deep = 0.12 } = {}) {
  tube(s, points, r, L, { seg, caps: false });
  const a = points[points.length - 1], d = norm(sub(a, points[points.length - 2])), ri = r * (1 - wall), rad = Array.isArray(r) ? r[r.length - 1] : r, inner = Array.isArray(r) ? rad * (1 - wall) : ri;
  tube(s, [a, add(a, scale(d, 0.001)), add(a, scale(d, 0.0015))], [rad, (rad + inner) / 2, inner], L, { seg, caps: false });
  const back = add(a, scale(d, -deep)), t0 = new Soup(); tube(t0, [a, back], inner, inside, { seg, caps: false }); t0.flip(); s.append(t0);
  tube(s, [add(back, scale(d, 0.001)), back], [inner, inner * 0.02], inside, { seg, caps: true });
  return s;
}

/**
 * A driver in overalls and a full-face helmet. `eye` is the middle of the helmet, `recline` how far back the
 * body lies (0 upright, 1 flat, as in a formula car), `wheel` the middle of the steering wheel.
 */
export function driver(s, eye, { recline = 0.3, wheel = null, size = 1, suit = [0.05, 0.05, 0.055], arms = true, legs = false } = {}) {
  const k = size, SUIT = look(P.interior, suit, 0.85, 0), GLOVE = look(P.interior, [0.02, 0.02, 0.022], 0.8, 0), SHELL = look(P.accent, [1, 1, 1], 0.22, 0.2), VISOR = look(P.part, [0.004, 0.0045, 0.006], 0.03, 0.55), TRIM = look(P.part, [0.012, 0.012, 0.013], 0.5, 0), BAND = look(P.part, [0.78, 0.78, 0.76], 0.25, 0);
  const at = (x, y, z) => [eye[0] + x * k, eye[1] + y * k, eye[2] + z * k], r = [0.122 * k, 0.138 * k, 0.15 * k];
  // Shell with a stripe over the crown, a chin bar that reaches forward and a dark visor set into it.
  ellipsoid(s, at(0, 0, 0), r, SHELL, { seg: 28, rows: 18 });
  ellipsoid(s, at(0, -0.055, -0.03), [0.103 * k, 0.082 * k, 0.142 * k], SHELL, { seg: 24, rows: 10 });
  ellipsoid(s, at(0, 0.012, -0.006), [0.1245 * k, 0.139 * k, 0.1515 * k], TRIM, { seg: 18, rows: 4, from: 0.35, to: 0.62, around: [0.56, 0.94] });
  ellipsoid(s, at(0, 0.012, -0.008), [0.1255 * k, 0.140 * k, 0.1535 * k], VISOR, { seg: 18, rows: 5, from: 0.375, to: 0.595, around: [0.575, 0.925] });
  ellipsoid(s, at(0, 0.001, 0), [0.1232 * k, 0.1392 * k, 0.1512 * k], BAND, { seg: 26, rows: 2, from: 0.655, to: 0.70 });
  box(s, at(0, -0.075, -0.168), [0.035 * k, 0.008 * k, 0.006 * k], TRIM);
  // Neck, shoulders and chest.
  const lean = recline * 0.9, dy = (d) => -d * Math.cos(lean), dz = (d) => -d * Math.sin(lean) * 1.0;
  const chest = at(0, dy(0.36), 0.06 + dz(0.3)), hip = at(0, dy(0.66), 0.08 + dz(0.75));
  tube(s, [at(0, -0.09, 0.01), at(0, -0.17, 0.03)], 0.072 * k, TRIM, { seg: 14, caps: false });
  tube(s, [at(0, -0.135, 0.03), at(0, -0.2, 0.04 + dz(0.06)), chest, hip], [0.07 * k, 0.15 * k, 0.17 * k, 0.15 * k], SUIT, { seg: 18 });
  ellipsoid(s, at(0, -0.215, 0.05 + dz(0.06)), [0.235 * k, 0.075 * k, 0.1 * k], SUIT, { seg: 20, rows: 8 });
  // Belts.
  for (const sg of [-1, 1]) tube(s, [at(sg * 0.075, -0.155, -0.02), at(sg * 0.08, dy(0.27), -0.115 + dz(0.2)), at(sg * 0.04, dy(0.48), -0.105 + dz(0.42))], 0.021 * k, look(P.accent, [0.9, 0.9, 0.9], 0.6, 0), { seg: 6 });
  if (wheel) {
    const w = wheel; for (const sg of arms ? [-1, 1] : []) {
      const sh = at(sg * 0.205, -0.225, 0.03 + dz(0.06)), hand = [w[0] + sg * 0.13 * k, w[1], w[2] + 0.02], el = add(scale(add(sh, hand), 0.5), [sg * 0.075 * k, -0.1 * k, 0.04 * k]);
      tube(s, [sh, el, hand], [0.062 * k, 0.05 * k, 0.036 * k], SUIT, { seg: 12 }); ellipsoid(s, hand, [0.038 * k, 0.045 * k, 0.05 * k], GLOVE, { seg: 10, rows: 7 });
    }
  }
  if (legs) for (const sg of [-1, 1]) tube(s, [add(hip, [sg * 0.08 * k, 0, 0]), add(hip, [sg * 0.12 * k, 0.12 * k, -0.42 * k]), add(hip, [sg * 0.1 * k, 0.02 * k, -0.8 * k])], [0.085 * k, 0.065 * k, 0.045 * k], SUIT, { seg: 12 });
  return s;
}

/** A round steering wheel: middle, radius, tilt back in radians. */
export function steeringWheel(s, c, r, tilt, L = look(P.interior, [0.02, 0.02, 0.021], 0.6, 0), { spokes = 3, spokeLook = STEEL } = {}) {
  const at = (a, rad, off = 0) => add(c, [Math.cos(a) * rad, Math.sin(a) * rad * Math.cos(tilt) + off * Math.sin(tilt), Math.sin(a) * rad * Math.sin(tilt) * -1 * -1 + off * Math.cos(tilt)]), pts = [];
  for (let i = 0; i <= 28; i++) pts.push(at((i / 28) * Math.PI * 2, r));
  tube(s, pts, r * 0.085, L, { seg: 8, caps: false });
  for (let k = 0; k < spokes; k++) { const a = Math.PI / 2 + Math.PI + (k * 2 * Math.PI) / spokes; tube(s, [at(a, 0), at(a, r)], r * 0.05, spokeLook, { seg: 6 }); }
  tube(s, [at(0, 0, 0.0), at(0, 0, -0.14)], r * 0.12, L, { seg: 10 });
  return s;
}

/** A bucket seat facing -z, its base on the floor point `c`. */
export function seat(s, c, L, { w = 0.23, h = 0.62, recline = 0.25 } = {}) {
  const back = (t, x) => [c[0] + x, c[1] + 0.1 + h * t * Math.cos(recline), c[2] + 0.2 + h * t * Math.sin(recline)];
  const rows = []; for (let i = 0; i <= 8; i++) { const t = i / 8, ww = w * (t < 0.72 ? 1 : 1 - (t - 0.72) * 1.7); rows.push(Array.from({ length: 11 }, (_, j) => { const u = -1 + (2 * j) / 10, p = back(t, u * ww); p[2] -= 0.09 * Math.abs(u) ** 3; return p; })); }
  loft(s, rows, L, { flip: false });
  const base = []; for (let i = 0; i <= 6; i++) { const t = i / 6; base.push(Array.from({ length: 11 }, (_, j) => { const u = -1 + (2 * j) / 10; return [c[0] + u * w, c[1] + 0.1 + 0.07 * Math.abs(u) ** 3 + 0.05 * t, c[2] + 0.22 - 0.48 * t]; })); }
  loft(s, base, L, { flip: false });
  return s;
}

/** A coil spring round a damper, from a to b. */
export function coilover(s, a, b, r, SPRING, BODY = STEEL, { turns = 7 } = {}) {
  cylinder(s, a, b, r * 0.45, BODY, { seg: 10 });
  const d = norm(sub(b, a)), ref = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], u = norm(cross(d, ref)), v = cross(u, d), pts = [], n = turns * 10, L = Math.hypot(...sub(b, a));
  for (let i = 0; i <= n; i++) { const t = i / n, g = t * turns * Math.PI * 2; pts.push(add(add(a, scale(d, L * (0.12 + 0.76 * t))), add(scale(u, Math.cos(g) * r), scale(v, Math.sin(g) * r)))); }
  return tube(s, pts, r * 0.16, SPRING, { seg: 5 });
}

/** Mirrors everything added by `fn` across the middle of the car. */
export function bothSides(s, fn) {
  const half = fn(new Soup()); s.append(half);
  const m = half.clone(); m.transform((p) => [-p[0], p[1], p[2]], (n) => [-n[0], n[1], n[2]]); for (let t = 0; t < m.idx.length; t += 3) { const a = m.idx[t + 1]; m.idx[t + 1] = m.idx[t + 2]; m.idx[t + 2] = a; }
  return s.append(m);
}
export { dot };

/**
 * A race wheel modelled whole, hub at the origin, outer face towards +x. `bead` is its radius, `w` the width.
 * Spokes run from the centre nut to the lip; `dish` is how far the hub sits behind the lip.
 */
export function raceRim(bead, w, { spokes = 10, split = 0, dish = 0.05, face = DARK_METAL, lip = ALLOY, nut = STEEL, spokeW = 0.032, hub = 0.055, seg = 56, taper = 0.7, deep = 0.026 } = {}) {
  const s = new Soup(), h = w / 2, out = h * 0.9, r1 = bead * 0.945, r2 = bead * 0.86;
  lathe(s, [[bead, out * 0.96], [bead, out], [r1, out], [r1 * 0.985, out - 0.012]], lip, seg);
  lathe(s, [[r1 * 0.985, out - 0.012], [r2, out - 0.05], [r2 * 0.985, 0], [r2, -out * 0.8], [r1, -out], [bead, -out]], face, seg);
  const xHub = out - dish, xLip = out - 0.016;
  for (let k = 0; k < spokes; k++) {
    const base = (k / spokes) * Math.PI * 2, arms = split ? [-split, split] : [0];
    for (const sp of arms) {
      const rows = [];
      for (let i = 0; i <= 6; i++) {
        const t = i / 6, r = hub * 0.8 + (r1 * 0.99 - hub * 0.8) * t, a = base + sp * t, wd = (spokeW / 2) * (1 - (1 - taper) * t) * (1 + 0.9 * Math.max(0, t - 0.82) * 5 * 0.4), x = xHub + (xLip - xHub) * t ** 1.5, d = deep * (1.15 - 0.45 * t), cy = Math.cos(a), sz = Math.sin(a);
        rows.push([[-1, -1], [-1, 0.35], [-0.6, 1], [0.6, 1], [1, 0.35], [1, -1], [-1, -1]].map(([u, v]) => [x + (v - 1) * d * 0.5, cy * r - sz * u * wd, sz * r + cy * u * wd]));
      }
      loft(s, rows, face, { closed: true });
    }
  }
  lathe(s, [[hub * 1.25, xHub - 0.03], [hub * 1.2, xHub + 0.004], [hub * 0.8, xHub + 0.010], [hub * 0.72, xHub + 0.006]], face, 28);
  lathe(s, [[hub * 0.62, xHub], [hub * 0.6, xHub + 0.026], [hub * 0.42, xHub + 0.03], [hub * 0.38, xHub + 0.012], [0.001, xHub + 0.012]], nut, 12);
  return s;
}

/** A flat, slightly domed cover over a wheel, with a hole for the nut. */
export function wheelCover(s, bead, x, L, ring = null) {
  lathe(s, [[bead * 0.96, x - 0.006], [bead * 0.93, x], [bead * 0.6, x + 0.007], [bead * 0.24, x + 0.008], [bead * 0.22, x - 0.012]], L, 56);
  if (ring) lathe(s, [[bead * 0.90, x + 0.0028], [bead * 0.80, x + 0.0052]], ring, 56);
  return s;
}

/** An aerofoil swept along a path in the car's cross-section: points (x, y), so tips can curl down into end plates. */
export function sweptFoil(s, path, { z, chord, angle, shape = foil() }, L) {
  const rows = path.map(([x, y], i) => {
    const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l, t = i / (path.length - 1), ch = typeof chord === 'function' ? chord(t) : chord, an = typeof angle === 'function' ? angle(t) : angle, z0 = typeof z === 'function' ? z(t) : z, c = Math.cos(an), k = Math.sin(an);
    return shape.map(([u, v]) => { const up = (u * k + v * c) * ch, back = (u * c - v * k) * ch; return [x + nx * up, y + ny * up, z0 + back]; });
  });
  return loft(s, rows, L, { closed: true });
}
