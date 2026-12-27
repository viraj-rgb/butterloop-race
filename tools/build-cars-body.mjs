// Body kit: how the cars of the second garage (hyper, trackcar, proto, ...) are modelled. Everything is in metres, the car
// faces -z, y is up, x to its right. Only the right half is modelled; `emit` adds the mirror image.
//
//  1. SHAPE  A body is a handful of named lines that run from nose to tail, each a fair curve through a few keys [z, x, y]:
//       const crest = line([[-2.2, .70, .52], [-1.36, .84, .80], [0, .86, .74], [1.36, .88, .90], [2.1, .8, .84]]);
//     `boxCage({ top, side, bottom })` makes a closed body of them, `sheetCage({ lines })` an open shell (canopy, blade), `gridCage`
//     anything else. `new Skin(catmull(cage, 3))` is the smooth surface with exact normals. FEW keys give clean reflections;
//     add a line rather than a key. Cage lines are pulled inwards a little by the smoothing: put convex ones 1 to 3 cm further out.
//  2. FORM   `skin.refine(h, near)` then `skin.deform(p => p2, where)`: arch flares (`archFlare`), sharp character lines (`feature`),
//     scoops. Normals follow the deformation exactly, so these are as clean as the surface itself.
//  3. CUT    `skin.region(name, cutter, { from })` gives the inside of a curve a name: doors, bonnet, glass, lamps, holes. A cutter is a
//     flat curve seen from one side: `cutter('side', rounded([...], .04))`, 'top', 'front'. `skin.slit(cutter)` marks a line without a region.
//     `skin.settle()` then thins the triangles; borders stay.
//  4. SEAMS  `skin.emit({ body, glass }, { looks: { door: PAINT, window: { look: TINT, to: 'glass' }, arch: null }, seams: [[a, b, styleA, styleB?], ...] })`
//     opens every border between two regions: `gap()` a panel gap with rounded lips and depth, `lip()` a rolled edge that turns inwards round
//     a hole, `inset()` a pane that sits a little lower, `flush` only a change of material. `null` leaves a hole.
//  5. DETAIL `skin.at('side', z, y)` gives { p, n } on the surface, `skin.trace(plane, curve)` a path on it and `sweep` runs a profile along such a path:
//     trims, light bars, seals. `skin.copy(region, fn, look)` repeats a region elsewhere: lamp bowls, meshes behind an intake, inner panels.
//  Wheels, cabins, lamps, wings, mirrors: tools/build-cars-fittings.mjs. Pictures: node tools/build-cars-view.mjs out.jpg car.glb zebra 40 90 150 top.
//  6. FAR    Set `ctx.farBody` in the recipe's `extra` to a small Soup made from the same cage at 2 levels (`farShell` in build-cars-hyper.mjs):
//     thinning 78,000 triangles down to 5,000 crumples the curves. `ctx.farRim = { F, R }` takes a `farRim(...)` for each axle.
//  Limits (tests/cars.test.ts): near body 80,500 triangles, middle 18,000, far 5,200, far rim 400; file 1.1 MB (`colourBits: 8` in the recipe stores colours in 8 bits instead of 16).
//  KIT_STATS=1 prints triangles per region. Seams nearly double the count (hyper: 12,514 to 21,953 per side), so watch the number of cuts.
//  What goes wrong: a cutter without `where` only takes faces that look at it; your own `where(p, n)` REPLACES that test, so say how high or how
//  far back it may reach. A toothed edge means the test, not the curve, ended the region: cut along a second curve instead. The first seam rule that
//  matches a pair wins. Pink in the zebra view is a back face; the pipeline turns those by itself, a build without it does not.
//  tools/build-cars-hyper.mjs is a whole car made this way; add yours to RECIPES in build-cars-recipes.mjs, then `node tools/build-cars.mjs x <id>`.
import { MeshoptSimplifier } from 'meshoptimizer';
import { add, cross, dot, KIND as K, look, norm, scale, Soup, sub, WHITE_UV } from './build-cars-mesh.mjs';
import { catmull, hill, ramp } from './build-cars-cage.mjs';

export * from './build-cars-cage.mjs';
export const GAP = look(K.part, [0.006, 0.006, 0.007], 0.9, 0), SEAL = look(K.part, [0.012, 0.012, 0.013], 0.5, 0);
const EK = 4194304, ek = (a, b) => (a < b ? a * EK + b : b * EK + a), dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** The point and normal at `t` between two surface points: a cubic that leaves both along the surface. */
function onEdge(p, q, n, m, t) {
  const d = sub(q, p), a = sub(d, scale(n, dot(d, n))), b = sub(d, scale(m, dot(d, m))), tt = t * t, ttt = tt * t;
  if (dot(n, m) < 0.2) return [lerp(p, q, t), norm(lerp(n, m, t))];
  const h = [2 * ttt - 3 * tt + 1, ttt - 2 * tt + t, -2 * ttt + 3 * tt, ttt - tt], pos = [0, 1, 2].map((k) => h[0] * p[k] + h[1] * a[k] + h[2] * q[k] + h[3] * b[k]);
  const s = add(n, m), v = (2 * dot(d, s)) / (dot(d, d) || 1), mid = norm(sub(s, scale(d, v))), nn = [0, 1, 2].map((k) => (1 - t) ** 2 * n[k] + 2 * t * (1 - t) * mid[k] + tt * m[k]);
  return [pos, norm(nn)];
}

export class Skin {
  /** From `catmull(...)`. Keeps the right half when the cage was mirrored. */
  constructor(surface, { half = true } = {}) {
    this.P = surface.pos.map((p) => [...p]); this.N = surface.nor.map((n) => [...n]); this.T = []; this.R = []; this.names = ['body']; this.lines = new Set(); this.half = half;
    for (const [a, b, c, d] of surface.quads) {
      if (half && this.P[a][0] + this.P[b][0] + this.P[c][0] + this.P[d][0] < 1e-7) continue;
      if (dist(this.P[a], this.P[c]) < dist(this.P[b], this.P[d])) this.tri(a, b, c, 0).tri(a, c, d, 0); else this.tri(a, b, d, 0).tri(b, c, d, 0);
    }
    if (half) this.P.forEach((p, i) => { if (Math.abs(p[0]) < 1e-6) { p[0] = 0; this.N[i][0] = 0; this.N[i] = norm(this.N[i]); } });
    this.compact();
  }
  static of(cage, levels = 3) { return new Skin(catmull(cage, levels), { half: cage.mirror }); }
  tri(a, b, c, r) { if (a !== b && b !== c && a !== c) { this.T.push(a, b, c); this.R.push(r); } return this; }
  get tris() { return this.R.length; }
  id(name) { let i = this.names.indexOf(name); if (i < 0) i = this.names.push(name) - 1; return i; }
  compact() {
    const map = new Map(), P = [], N = []; this.T = this.T.map((v) => { if (!map.has(v)) { map.set(v, P.push(this.P[v]) - 1); N.push(this.N[v]); } return map.get(v); });
    const L = new Set(); for (const k of this.lines) { const a = map.get(Math.floor(k / EK)), b = map.get(k % EK); if (a !== undefined && b !== undefined) L.add(ek(a, b)); } this.lines = L; this.P = P; this.N = N; return this;
  }
  /** Keeps the triangles whose middle passes. */
  keep(fn) { const T = [], R = []; this.R.forEach((r, t) => { const [a, b, c] = this.T.slice(t * 3, t * 3 + 3), m = scale(add(add(this.P[a], this.P[b]), this.P[c]), 1 / 3); if (fn(m, this.N[a], this.names[r])) { T.push(a, b, c); R.push(r); } }); this.T = T; this.R = R; return this.compact(); }

  /** Splits edges longer than `h` (a number or p => number) until none are left. Neighbours always match. */
  refine(h, near = null) {
    const want = typeof h === 'function' ? h : () => h;
    for (let pass = 0; pass < 7; pass++) {
      const cut = new Map(), seen = new Set(); let any = false;
      for (let t = 0; t < this.T.length; t += 3) for (let k = 0; k < 3; k++) {
        const a = this.T[t + k], b = this.T[t + ((k + 1) % 3)], key = ek(a, b); if (seen.has(key)) continue; seen.add(key);
        const l = dist(this.P[a], this.P[b]), m = lerp(this.P[a], this.P[b], 0.5); if (l <= want(m, this.N[a]) || (near && !near(m, this.N[a], l))) continue;
        const [p, n] = onEdge(this.P[a], this.P[b], this.N[a], this.N[b], 0.5); if (this.half && this.P[a][0] === 0 && this.P[b][0] === 0) { p[0] = 0; n[0] = 0; }
        cut.set(key, this.P.push(p) - 1); this.N.push(norm(n)); any = true; if (this.lines.delete(key)) { this.lines.add(ek(a, cut.get(key))); this.lines.add(ek(cut.get(key), b)); }
      }
      if (!any) break;
      const T = this.T, R = this.R; this.T = []; this.R = [];
      R.forEach((r, i) => {
        let v = T.slice(i * 3, i * 3 + 3), m = v.map((a, k) => cut.get(ek(a, v[(k + 1) % 3]))); const n = m.filter((x) => x !== undefined).length;
        if (n === 0) return this.tri(...v, r); if (n === 3) return this.tri(v[0], m[0], m[2], r).tri(m[0], v[1], m[1], r).tri(m[2], m[1], v[2], r).tri(m[0], m[1], m[2], r);
        let s = m.findIndex((x) => x !== undefined); if (n === 2 && m[(s + 1) % 3] === undefined) s = (s + 2) % 3; v = [0, 1, 2].map((k) => v[(k + s) % 3]); m = [0, 1, 2].map((k) => m[(k + s) % 3]);
        if (n === 1) return this.tri(v[0], m[0], v[2], r).tri(m[0], v[1], v[2], r);
        this.tri(m[0], v[1], m[1], r); return dist(this.P[v[0]], this.P[m[1]]) < dist(this.P[m[0]], this.P[v[2]]) ? this.tri(v[0], m[0], m[1], r).tri(v[0], m[1], v[2], r) : this.tri(v[0], m[0], v[2], r).tri(m[0], m[1], v[2], r);
      });
    }
    return this;
  }

  /** Moves the surface with a smooth function p => p. Normals follow. */
  deform(fn, where = () => true) {
    const e = 1e-4;
    this.P.forEach((p, i) => {
      const n = this.N[i]; if (!where(p, n)) return; const u = norm(cross(n, Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), v = cross(n, u), at = (d, s) => fn(add(p, scale(d, s * e)), n);
      const nn = norm(cross(sub(at(u, 1), at(u, -1)), sub(at(v, 1), at(v, -1)))), q = fn(p, n); if (this.half && p[0] === 0) { q[0] = 0; nn[0] = 0; } this.P[i] = q; this.N[i] = norm(nn);
    });
    return this;
  }

  /** Cuts triangles along a cutter. Returns -1 (inside) or 1 per triangle, 0 where the cutter does not apply. */
  split(cut, { h = 0.014, snap = 0.22 } = {}) {
    const ok = [], D = [], look1 = (i) => { ok[i] = cut.where(this.P[i], this.N[i]); D[i] = cut.d(this.P[i]); };
    this.refine(h, (p, n, l) => cut.where(p, n) && Math.abs(cut.d(p)) < l * 0.75);
    for (let i = 0; i < this.P.length; i++) look1(i);
    const border = this.borders(), adj = this.P.map(() => []); for (let t = 0; t < this.T.length; t += 3) for (let k = 0; k < 3; k++) { const a = this.T[t + k], b = this.T[t + ((k + 1) % 3)]; adj[a].push(b); adj[b].push(a); }
    const cross0 = (a, b) => { // where the edge meets the curve
      let lo = 0, hi = 1, t = D[a] / (D[a] - D[b]), r; for (let k = 0; k < 12; k++) { r = onEdge(this.P[a], this.P[b], this.N[a], this.N[b], t); const d = cut.d(r[0]); if (Math.abs(d) < 1e-6) break; if (d > 0 === D[a] > 0) lo = t; else hi = t; t = (lo + hi) / 2; } return [t, ...r];
    };
    // A point nearly on the curve moves onto it, along one of its edges; points on older borders only along those.
    const moved = [];
    for (let i = 0; i < this.P.length; i++) {
      if (!ok[i] || Math.abs(D[i]) < 1e-6) { if (ok[i]) D[i] = 0; continue; } let best = null; const bound = border.v.get(i), centre = this.half && this.P[i][0] === 0;
      for (const j of new Set(adj[i])) { if (!ok[j] || D[i] * D[j] >= 0 || (bound && (bound > 2 || !border.e.has(ek(i, j)))) || (centre && this.P[j][0] !== 0)) continue; const a = Math.abs(D[i]), s = a / (a + Math.abs(D[j])); if (s < snap && (!best || a < best[1])) best = [j, a]; }
      if (best) moved.push([i, cross0(i, best[0])]);
    }
    for (const [i, [, p, n]] of moved) { this.P[i] = p; this.N[i] = n; D[i] = 0; }
    const mids = new Map(), mid = (a, b) => { const key = ek(a, b); if (!mids.has(key)) { const [, p, n] = a < b ? cross0(a, b) : cross0(b, a); if (this.half && this.P[a][0] === 0 && this.P[b][0] === 0) { p[0] = 0; n[0] = 0; } mids.set(key, this.P.push(p) - 1); this.N.push(norm(n)); D.push(0); ok.push(true); if (this.lines.delete(key)) { this.lines.add(ek(a, mids.get(key))); this.lines.add(ek(mids.get(key), b)); } } return mids.get(key); };
    const T = this.T, R = this.R, side = []; this.T = []; this.R = []; const put = (a, b, c, r, s) => { if (a !== b && b !== c && a !== c) { this.T.push(a, b, c); this.R.push(r); side.push(s); } };
    R.forEach((r, i) => {
      const v = T.slice(i * 3, i * 3 + 3), s = v.map((a) => Math.sign(D[a])), x = v.map((a, k) => { const b = v[(k + 1) % 3]; return ok[a] && ok[b] && D[a] * D[b] < 0; }), n = x.filter(Boolean).length;
      if (!n) { const m = scale(add(add(this.P[v[0]], this.P[v[1]]), this.P[v[2]]), 1 / 3), on = v.every((a) => ok[a]) || (v.some((a) => ok[a]) && cut.where(m, this.N[v[0]])), mixed = s.includes(1) && s.includes(-1), sum = s[0] + s[1] + s[2]; return put(...v, r, !on ? 0 : sum && !mixed ? Math.sign(sum) : Math.sign(cut.d(m)) || 1); }
      if (n === 1) { const k = x.indexOf(true), a = v[k], b = v[(k + 1) % 3], c = v[(k + 2) % 3], m = mid(a, b); put(a, m, c, r, s[k]); put(m, b, c, r, s[(k + 1) % 3]); return; }
      const k = x.indexOf(false), a = v[k], b = v[(k + 1) % 3], c = v[(k + 2) % 3], bc = mid(b, c), ca = mid(c, a); // c is alone on its side
      put(ca, bc, c, r, s[(k + 2) % 3]); if (dist(this.P[a], this.P[bc]) < dist(this.P[b], this.P[ca])) { put(a, b, bc, r, s[k]); put(a, bc, ca, r, s[k]); } else { put(a, b, ca, r, s[k]); put(b, bc, ca, r, s[k]); }
    });
    return side;
  }
  /** Names the inside of a cutter. `from`: only parts of these regions change. */
  region(name, cut, { from = null, h, outside = false } = {}) { const side = this.split(cut, { h }), id = this.id(name), list = from && (Array.isArray(from) ? from : [from]).map((n) => this.id(n)); side.forEach((s, t) => { if (s === (outside ? 1 : -1) && (!list || list.includes(this.R[t]))) this.R[t] = id; }); return this; }
  /** Marks the cutter's line as a seam inside its regions, for gaps that end somewhere. `on(p)` limits its length. */
  slit(cut, { on = () => true, from = null, h } = {}) {
    const side = this.split(cut, { h }), list = from && (Array.isArray(from) ? from : [from]).map((n) => this.id(n)), E = new Map();
    side.forEach((s, t) => { if (!s || (list && !list.includes(this.R[t]))) return; for (let k = 0; k < 3; k++) { const a = this.T[t * 3 + k], b = this.T[t * 3 + ((k + 1) % 3)], key = ek(a, b); E.set(key, (E.get(key) ?? 0) + (s < 0 ? 1 : 16)); } });
    for (const [key, n] of E) if (n === 17 && on(lerp(this.P[Math.floor(key / EK)], this.P[key % EK], 0.5))) this.lines.add(key); return this;
  }
  /** Edges between regions, marked lines and open ends; not the middle of the car. */
  borders() {
    const E = new Map(); for (let t = 0; t < this.R.length; t++) for (let k = 0; k < 3; k++) { const a = this.T[t * 3 + k], b = this.T[t * 3 + ((k + 1) % 3)], key = ek(a, b), e = E.get(key); if (e) e.push(t); else E.set(key, [t]); }
    const e = new Map(), v = new Map(); for (const [key, l] of E) { const a = Math.floor(key / EK), b = key % EK; if (l.length === 1 ? this.half && this.P[a][0] === 0 && this.P[b][0] === 0 : this.R[l[0]] === this.R[l[1]] && !this.lines.has(key)) continue; e.set(key, l); v.set(a, (v.get(a) ?? 0) + 1); v.set(b, (v.get(b) ?? 0) + 1); }
    return { e, v };
  }

  /** Drops border points that a straight edge can do without: `tol` metres off the line, normals that turn less than about 6 degrees. */
  ease(tol = 0.0003, longest = 0.08, bend = 0.985) {
    const fans = this.P.map(() => []); for (let t = 0; t < this.R.length; t++) for (let k = 0; k < 3; k++) fans[this.T[t * 3 + k]].push(t);
    const { e: E, v: V } = this.borders(), next = new Map(), dead = new Uint8Array(this.R.length), gone = new Set(); for (const key of E.keys()) for (const [a, b] of [[Math.floor(key / EK), key % EK], [key % EK, Math.floor(key / EK)]]) { if (!next.has(a)) next.set(a, []); next.get(a).push(b); }
    const area = (t, v, u) => { const q = [0, 1, 2].map((k) => { const i = this.T[t * 3 + k]; return i === v ? u : i; }); const n = cross(sub(this.P[q[1]], this.P[q[0]]), sub(this.P[q[2]], this.P[q[0]])), l = Math.hypot(...n); return l < 1e-9 ? -1 : dot(n, this.N[q[0]]) / l; };
    for (let pass = 0; pass < 6; pass++) {
      let any = 0; const busy = new Set();
      for (const [v, list] of next) {
        if (gone.has(v) || V.get(v) !== 2 || list.length !== 2 || busy.has(v) || this.P[v][0] === 0) continue; const [a, b] = list, p = this.P[v], d = sub(this.P[b], this.P[a]), l = Math.hypot(...d); if (l > longest || l < 1e-6 || busy.has(a) || busy.has(b)) continue;
        const off = sub(sub(p, this.P[a]), scale(d, dot(sub(p, this.P[a]), d) / (l * l))); if (Math.hypot(...off) > tol || dot(this.N[a], this.N[b]) < bend) continue;
        const u = dist(p, this.P[a]) < dist(p, this.P[b]) ? a : b, w = u === a ? b : a, live = fans[v].filter((t) => !dead[t]), has = (t, i) => this.T[t * 3] === i || this.T[t * 3 + 1] === i || this.T[t * 3 + 2] === i, on = live.filter((t) => has(t, u)), rest = live.filter((t) => !has(t, u));
        if (!rest.every((t) => area(t, v, u) > 0.5)) continue; // it would fold
        const ring = new Set(live.flatMap((t) => [0, 1, 2].map((k) => this.T[t * 3 + k]))), other = new Set(fans[u].filter((t) => !dead[t]).flatMap((t) => [0, 1, 2].map((k) => this.T[t * 3 + k]))); let shared = 0; for (const i of ring) if (i !== v && i !== u && other.has(i)) shared++; if (shared !== on.length) continue;
        for (const t of on) dead[t] = 1; for (const t of rest) { for (let k = 0; k < 3; k++) if (this.T[t * 3 + k] === v) this.T[t * 3 + k] = u; fans[u].push(t); }
        gone.add(v); next.set(u, next.get(u).map((x) => (x === v ? w : x))); next.set(w, next.get(w).map((x) => (x === v ? u : x))); if (this.lines.delete(ek(v, a))) { this.lines.delete(ek(v, b)); this.lines.add(ek(a, b)); } busy.add(u); busy.add(w); any++;
      }
      if (!any) break;
    }
    const T = [], R = []; this.R.forEach((r, t) => { if (!dead[t]) { T.push(this.T[t * 3], this.T[t * 3 + 1], this.T[t * 3 + 2]); R.push(r); } }); this.T = T; this.R = R; return this.compact();
  }
  /** Fewer triangles where the surface is calm: `error` metres of shape, and normals that turn by about `error / turn` radians. `rough` lists regions nobody looks at.
   *  For a far level: { error: 0.006, turn: 0.16, seam: 0.006, longest: 0.3, bend: 0.8 }. */
  settle({ error = 0.0005, turn = 0.02, skip = [], rough = [], seam = 0.0004, longest = 0.08, bend = 0.985 } = {}) {
    if (seam) this.ease(seam, longest, bend);
    const lock = new Uint8Array(this.P.length); for (const i of this.borders().v.keys()) lock[i] = 1;
    const pos = Float32Array.from(this.P.flat()), nor = Float32Array.from(this.N.flat()), T = [], R = [];
    for (let r = 0; r < this.names.length; r++) {
      const idx = []; this.R.forEach((q, t) => { if (q === r) idx.push(this.T[t * 3], this.T[t * 3 + 1], this.T[t * 3 + 2]); }); if (!idx.length) continue;
      const out = skip.includes(this.names[r]) ? idx : MeshoptSimplifier.simplifyWithAttributes(Uint32Array.from(idx), pos, 3, nor, 3, [turn, turn, turn], lock, 0, rough.includes(this.names[r]) ? error * 8 : error, ['ErrorAbsolute'])[0]; for (let t = 0; t < out.length; t += 3) { T.push(out[t], out[t + 1], out[t + 2]); R.push(r); }
    }
    this.T = T; this.R = R; return this.compact();
  }

  /** The outermost point of the surface seen from the `side` (z, y), the `top` (z, x), `front` or `rear` (x, y): { p, n }. */
  at(plane, a, b, from = null) {
    const [i, j, d, s] = { side: [2, 1, 0, 1], top: [2, 0, 1, 1], front: [0, 1, 2, -1], rear: [0, 1, 2, 1] }[plane]; let best = null, h = -Infinity;
    const list = from && (Array.isArray(from) ? from : [from]).map((n) => this.id(n));
    for (let t = 0; t < this.R.length; t++) {
      if (list && !list.includes(this.R[t])) continue; const [x, y, z] = [this.T[t * 3], this.T[t * 3 + 1], this.T[t * 3 + 2]], A = this.P[x], B = this.P[y], C = this.P[z];
      if ((A[i] < a && B[i] < a && C[i] < a) || (A[i] > a && B[i] > a && C[i] > a) || (A[j] < b && B[j] < b && C[j] < b) || (A[j] > b && B[j] > b && C[j] > b)) continue;
      const det = (B[j] - C[j]) * (A[i] - C[i]) + (C[i] - B[i]) * (A[j] - C[j]); if (Math.abs(det) < 1e-12) continue;
      const u = ((B[j] - C[j]) * (a - C[i]) + (C[i] - B[i]) * (b - C[j])) / det, v = ((C[j] - A[j]) * (a - C[i]) + (A[i] - C[i]) * (b - C[j])) / det, w = 1 - u - v; if (u < -1e-6 || v < -1e-6 || w < -1e-6) continue;
      const dd = (A[d] * u + B[d] * v + C[d] * w) * s; if (dd <= h) continue; h = dd; const p = [0, 0, 0]; p[i] = a; p[j] = b; p[d] = dd * s; best = { p, n: norm([0, 1, 2].map((k) => this.N[x][k] * u + this.N[y][k] * v + this.N[z][k] * w)) };
    }
    return best;
  }
  /** A path on the surface under a flat curve; points that miss the car are left out. */
  trace(plane, curve, from = null) { return curve.map(([a, b]) => this.at(plane, a, b, from)).filter(Boolean); }

  /** A copy of regions, moved by fn(p, n), as a soup in one look. `flip` turns it inside out. */
  copy(regions, fn, L, { flip = false } = {}) {
    const s = new Soup(), ids = (Array.isArray(regions) ? regions : [regions]).map((n) => this.id(n)), map = new Map(), m = [L.kind / 8, L.r, L.m, 1], e = 1e-3;
    const v = (i) => { if (map.has(i)) return map.get(i); const p = this.P[i], n = this.N[i], u = norm(cross(n, Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), w = cross(n, u), q = fn(p, n); let nn = norm(cross(sub(fn(add(p, scale(u, e)), n), q), sub(fn(add(p, scale(w, e)), n), q))); if (flip) nn = scale(nn, -1); const k = s.vert(q, nn, L.c, m); map.set(i, k); return k; };
    this.R.forEach((r, t) => { if (!ids.includes(r)) return; const [a, b, c] = [0, 1, 2].map((k) => v(this.T[t * 3 + k])); if (flip) s.idx.push(a, c, b); else s.idx.push(a, b, c); }); return s;
  }

  /**
   * Opens the seams and writes both halves. `looks` maps a region to a look, to { look, to: 'glass' } or to null for a hole; regions left
   * out are painted like 'body'. `seams` is a list of [region pattern, region pattern, style, other style]; the first match counts.
   */
  emit(out, { looks, seams, mirror = this.half }) {
    const { e: E } = this.borders(), P = this.P, N = this.N, what = this.names.map((n) => { const l = n in looks ? looks[n] : looks.body; return l === null ? null : l.look ? { to: 'body', ...l } : { to: 'body', look: l }; });
    const test = (re, n) => (re instanceof RegExp ? re.test(n) : re === '*' || re === n), style = (r, q) => { const a = this.names[r], b = q === null ? 'open' : this.names[q]; for (const [x, y, s, t = s] of seams) { if (test(x, a) && test(y, b)) return s; if (test(y, a) && test(x, b)) return t; } return flush; };
    // Around every border point the triangles fall into sectors between seams. Each sector gets its own copy of the point.
    const fan = new Map(); for (const key of E.keys()) for (const v of [Math.floor(key / EK), key % EK]) if (!fan.has(v)) fan.set(v, []);
    for (let t = 0; t < this.R.length; t++) for (let k = 0; k < 3; k++) fan.get(this.T[t * 3 + k])?.push(t);
    const place = new Map(), frames = new Map(), sectorOf = (v, t) => place.get(v)?.get(t);
    for (const [v, list] of fan) {
      const sector = new Map(), left = new Set(list), at = new Map(); place.set(v, at);
      while (left.size) {
        const first = left.values().next().value, stack = [first], group = []; left.delete(first); const bounds = [];
        while (stack.length) { const t = stack.pop(); group.push(t); for (let k = 0; k < 3; k++) { const a = this.T[t * 3 + k], b = this.T[t * 3 + ((k + 1) % 3)]; if (a !== v && b !== v) continue; const key = ek(a, b), seam = E.get(key); if (seam) { bounds.push([a, b, seam.find((x) => x !== t) ?? null]); continue; } if (this.half && P[a][0] === 0 && P[b][0] === 0) { bounds.push([a, b, -1]); continue; } for (const q of list) if (left.has(q)) { const Q = this.T.slice(q * 3, q * 3 + 3); if (Q.includes(a) && Q.includes(b)) { left.delete(q); stack.push(q); } } } }
        const id = `${v}:${sector.size}`; sector.set(id, group); for (const t of group) at.set(t, id);
        const n = N[v], r = this.R[group[0]], con = bounds.map(([a, b, q]) => { if (q === -1) return { m: [1, 0, 0], s: null, w: 0 }; const s = style(r, q === null ? null : this.R[q]); return { m: norm(cross(n, sub(P[b], P[a]))), s, w: 1 }; });
        // The direction in the surface that leaves all seams at the same rate.
        const A = con[0], B = con[1]; let m = [0, 0, 0], shrink = 0; const seamed = con.filter((c) => c.w); const S = seamed[0]?.s ?? flush, S2 = seamed[1]?.s ?? S;
        if (seamed.length === 1 && con.length === 1) m = A.m; else if (con.length >= 2) { const c = dot(A.m, B.m), k = 1 - c * c; if (c < -0.985 && A.w && B.w) m = [0, 0, 0]; /* the end of a slit */ else if (k < 0.02) m = A.w ? A.m : B.m; else { const x = (A.w - c * B.w) / k, y = (B.w - c * A.w) / k; m = add(scale(A.m, x), scale(B.m, y)); const l = Math.hypot(...m); if (l > 2.2) m = scale(m, 2.2 / l); } }
        shrink = Math.max(S.shrink, S2.shrink); const drop = Math.max(S.drop, S2.drop); frames.set(id, { m, n, p: P[v], shrink, drop, S });
      }
    }
    const spot = (f, a, h) => { const q = add(f.p, add(scale(f.m, -a), scale(f.n, h))); if (this.half && f.p[0] === 0) q[0] = 0; return q; };
    // Points close to a seam make room for it.
    const D = 0.014, cells = new Map(), cell = (p) => p.map((c) => Math.floor(c / 0.03)).join(); for (const [key, l] of E) { const a = P[Math.floor(key / EK)], b = P[key % EK], lo = [0, 1, 2].map((k) => Math.floor((Math.min(a[k], b[k]) - D) / 0.03)), hi = [0, 1, 2].map((k) => Math.floor((Math.max(a[k], b[k]) + D) / 0.03)); for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) { const c = `${x},${y},${z}`; if (!cells.has(c)) cells.set(c, []); cells.get(c).push([a, b, l]); } }
    const push = (i, r) => { let best = D, q = null, sh = 0; for (const [a, b, l] of cells.get(cell(P[i])) ?? []) { const t = l.find((x) => this.R[x] === r); if (t === undefined) continue; const d = sub(b, a), u = Math.max(0, Math.min(1, dot(sub(P[i], a), d) / (dot(d, d) || 1))), c = add(a, scale(d, u)), w = dist(P[i], c); if (w < best) { best = w; q = c; const o = l.find((x) => x !== t); sh = style(r, o === undefined ? null : this.R[o]).shrink; } } if (!q || !sh || best < 1e-7) return P[i]; const p = add(P[i], scale(sub(P[i], q), (sh * (1 - best / D)) / best)); if (this.half && P[i][0] === 0) p[0] = 0; return p; };
    const soups = { body: new Soup(), glass: new Soup() }, cache = new Map(), vec = (L) => [L.kind / 8, L.r, L.m, 1], put = (s, key, L, p, n) => { const k = `${key}|${L.kind},${L.c},${L.r},${L.m}`; if (!cache.has(k)) cache.set(k, s.vert(p, n, L.c, vec(L), WHITE_UV)); return cache.get(k); };
    for (let t = 0; t < this.R.length; t++) {
      const r = this.R[t], w = what[r]; if (!w) continue; const s = soups[w.to];
      s.idx.push(...[0, 1, 2].map((k) => { const v = this.T[t * 3 + k], id = sectorOf(v, t); if (id) { const f = frames.get(id); return put(s, `s${id}`, w.look, spot(f, -f.shrink, -f.drop), f.n); } return put(s, `v${v}:${r}`, w.look, push(v, r), N[v]); }));
    }
    for (const [key, l] of E) for (const t of l) {
      const r = this.R[t], w = what[r]; if (!w) continue; const o = l.find((x) => x !== t), st = style(r, o === undefined ? null : this.R[o]); if (!st.profile) continue;
      const k = [0, 1, 2].find((j) => ek(this.T[t * 3 + j], this.T[t * 3 + ((j + 1) % 3)]) === key), va = this.T[t * 3 + k], vb = this.T[t * 3 + ((k + 1) % 3)], F = [va, vb].map((v) => [sectorOf(v, t), frames.get(sectorOf(v, t))]);
      const pr = [[-F[0][1].shrink, -F[0][1].drop], ...st.profile], nn = pr.map((p, j) => { if (j === 0) return [0, 1]; const a = pr[j - 1], b = pr[Math.min(pr.length - 1, j + 1)], x = b[0] - a[0], y = b[1] - a[1], q = Math.hypot(x, y) || 1; return [-y / q, x / q]; });
      for (let j = 0; j + 1 < pr.length; j++) {
        const L = st.looks?.[j] ?? w.look, s = soups[st.looks?.[j] ? 'body' : w.to], q = [[0, j], [1, j], [1, j + 1], [0, j + 1]].map(([e, i]) => { const [id, f] = F[e], a = i === 0 ? -f.shrink : pr[i][0], h = i === 0 ? -f.drop : pr[i][1], dir = norm(f.m); return put(s, `p${id}:${i}:${st.id}`, L, spot(f, a, h), norm(add(scale(dir, -nn[i][0]), scale(f.n, nn[i][1])))); });
        s.idx.push(q[0], q[3], q[2], q[0], q[2], q[1]);
      }
      if (st.to) { // a wall that runs in one direction of the car, not across the surface
        const [a, h] = pr[pr.length - 1], L = st.to.look ?? w.look, d = st.to.dir, s = soups.body, q = F.map(([id, f]) => { const p = spot(f, a, h), wall = norm(sub(scale(f.m, -1), scale(d, dot(scale(f.m, -1), d)))); return [put(s, `w${id}:0:${st.id}`, L, p, wall), put(s, `w${id}:1:${st.id}`, L, add(p, scale(d, st.to.len)), wall)]; }); s.idx.push(q[0][0], q[0][1], q[1][1], q[0][0], q[1][1], q[1][0]);
      }
    }
    if (process.env.KIT_STATS) { const n = {}; this.R.forEach((r) => (n[this.names[r]] = (n[this.names[r]] ?? 0) + 1)); console.log('skin', this.R.length, 'with seams', soups.body.tris + soups.glass.tris, 'edges', E.size, JSON.stringify(n)); }
    for (const k of ['body', 'glass']) { if (!soups[k].tris) continue; const target = out[k]; target.append(soups[k]); if (mirror) target.append(mirrorSoup(soups[k])); }
    return this;
  }
}

/** The left copy of something made for the right. */
export function mirrorSoup(s) { const m = s.clone(); for (let i = 0; i < m.count; i++) { m.pos[i * 3] = -m.pos[i * 3]; m.nor[i * 3] = -m.nor[i * 3]; } for (let t = 0; t < m.idx.length; t += 3) { const a = m.idx[t + 1]; m.idx[t + 1] = m.idx[t + 2]; m.idx[t + 2] = a; } return m; }

// ---- seam styles: what one side of a border looks like. Profile points are [towards the seam, up]; 0, 0 is the border itself. ------------------
let styles = 0; const seam = (o) => ({ id: styles++, shrink: 0, drop: 0, profile: null, ...o });
/** Only a change of material. */
export const flush = seam({});
/** A panel gap `w` wide with lips rounded by `r`. */
export const gap = ({ w = 0.0042, r = 0.0028, depth = 0.014, drop = 0 } = {}) => seam({ shrink: w / 2 + r, drop, profile: [[-w / 2, -r - drop], [0, -depth]], looks: [null, GAP] });
/** A rolled edge round a hole: turns in with radius `r`, then runs `len` in the direction `dir` of the car, or straight into it. */
export const lip = ({ r = 0.005, len = 0.04, dir = null, look: L = null, inner = null, drop = 0 } = {}) => seam({ shrink: r, drop, profile: [[-r * 0.32, -r * 0.30 - drop], [0, -r - drop], ...(dir ? [] : [[0, -len]])], looks: [L, L, inner ?? L], to: dir ? { dir: norm(dir), len, look: inner ?? L } : null });
/** A pane or cover that sits `drop` lower than its neighbour, `w` away from it. */
export const inset = ({ drop = 0.0015, w = 0.0025, r = 0.0012, depth = 0.010, look: L = SEAL } = {}) => seam({ shrink: w / 2 + r, drop, profile: [[-w / 2, -r - drop], [0, -depth]], looks: [L, L] });

// ---- shapes for `deform` ----------------------------------------------------------------------------------------------------------------
/** A raised lip round a wheel: centre z, y, arch radius, how far it stands out, how wide it fades. `from`/`to` in degrees limit it (0 is the front, 90 the top). */
export const archFlare = ([z, y], r, amount, width = 0.16, { sharp = 0.35 } = {}) => (p, n) => { const d = Math.hypot(p[2] - z, p[1] - y) - r, t = Math.max(0, d) / width, side = ramp(0.05, 0.5, n[0]); if (t >= 1 || !side) return [...p]; const k = (1 - t) ** 2 * (1 - sharp + sharp * (1 - t)) * (1 - ramp(0.7, 1, t)); return [p[0] + amount * k * side, p[1], p[2]]; };
/**
 * A character line along a cutter's zero line: the surface rises by `height` towards the line, over `up` on its negative side and `down` on the
 * other, and turns within the small radius `r`. `fade(p)` 0..1 lets it start and end.
 */
export const feature = (cut, { height = 0.012, up = 0.12, down = 0.05, r = 0.006, fade = () => 1, dir = null }) => (p, n) => { const d = cut.d(p), w = d < 0 ? up : down, t = (Math.sqrt(d * d + r * r) - r) / w; if (t >= 1) return [...p]; const k = height * (1 - t) ** 2 * fade(p); return k ? add(p, scale(dir ?? n, k)) : [...p]; };
/** Presses a region in: `depth(p)` along -n or `dir`, soft over `soft` metres inside the cutter's edge. */
export const press = (cut, depth, { soft = 0.05, dir = null } = {}) => (p, n) => { const d = -cut.d(p); if (d <= 0) return [...p]; const k = ramp(0, soft, d) * (typeof depth === 'function' ? depth(p) : depth); return add(p, scale(dir ?? n, dir ? k : -k)); };
export { hill };

/** Runs a flat profile [[across, up], ...] along a path of { p, n }; closed profiles repeat their first point. `size` may be t => scale. */
export function sweep(s, path, profile, L, { closed = false, size = () => 1, caps = false } = {}) {
  const n = path.length, m = [L.kind / 8, L.r, L.m, 1], C = profile.length, ring0 = Math.hypot(profile[0][0] - profile[C - 1][0], profile[0][1] - profile[C - 1][1]) < 1e-9, rows = [];
  const pn = profile.map((_, j) => { const a = j ? profile[j - 1] : ring0 ? profile[C - 2] : profile[0], b = j + 1 < C ? profile[j + 1] : ring0 ? profile[1] : profile[C - 1], x = b[0] - a[0], y = b[1] - a[1], l = Math.hypot(x, y) || 1; return [-y / l, x / l]; });
  for (let i = 0; i < n; i++) {
    const a = path[closed ? (i + n - 1) % n : Math.max(0, i - 1)].p, b = path[closed ? (i + 1) % n : Math.min(n - 1, i + 1)].p, t = norm(sub(b, a)), up = norm(sub(path[i].n, scale(t, dot(path[i].n, t)))), x = cross(t, up), k = size(n > 1 ? i / (n - 1) : 0);
    rows.push(profile.map(([u, v], j) => s.vert(add(path[i].p, add(scale(x, u * k), scale(up, v * k))), norm(add(scale(x, pn[j][0]), scale(up, pn[j][1]))), L.c, m, WHITE_UV)));
  }
  for (let i = 0; i + 1 < n + (closed ? 1 : 0); i++) for (let j = 0; j + 1 < C; j++) { const a = rows[i][j], b = rows[(i + 1) % n][j], c = rows[(i + 1) % n][j + 1], d = rows[i][j + 1]; s.idx.push(a, c, b, a, d, c); }
  if (caps && !closed) for (const [i, sg] of [[0, -1], [n - 1, 1]]) { const f = norm(sub(path[Math.min(n - 1, i + 1)].p, path[Math.max(0, i - 1)].p)), nn = scale(f, sg), ids = rows[i].map((v) => s.vert(s.pos.slice(v * 3, v * 3 + 3), nn, L.c, m, WHITE_UV)); for (let j = 1; j + 1 < C; j++) if (sg > 0) s.idx.push(ids[0], ids[j + 1], ids[j]); else s.idx.push(ids[0], ids[j], ids[j + 1]); }
  return s;
}
/** Round and flat bar profiles for `sweep`. */
export const rod = (r, n = 8) => Array.from({ length: n + 1 }, (_, i) => { const a = -(i / n) * Math.PI * 2; return [Math.cos(a) * r, Math.sin(a) * r]; });
export const bar = (w, h, r = 0.3) => { const c = Math.min(w, h) * r; return [[-w / 2, 0], [-w / 2, h - c], [-w / 2 + c, h], [w / 2 - c, h], [w / 2, h - c], [w / 2, 0]]; };
