// Pieces shared by the three classics (Akatsuki 87, Hakucho 71, Oni 69), on top of tools/build-cars-fittings.mjs.
import { bar, rod, sweep } from './build-cars-body.mjs';
import { slats } from './build-cars-fittings.mjs';
import { ALLOY, BLACK, CHROME, HEAD, loft, pipe, STEEL } from './build-cars-kit.mjs';
import { add, KIND as K, look, norm, scale, Soup } from './build-cars-mesh.mjs';
import { cylinder, lathe, tube } from './build-cars-parts.mjs';

export const BOWL = look(K.part, [0.012, 0.012, 0.014], 0.25, 0.3), REFLECT = look(K.part, [0.80, 0.81, 0.84], 0.10, 1), AMBER = look(K.signal, [1, 0.30, 0.02], 0.15, 0), TINT = look(K.part, [0.02, 0.02, 0.02], 0.03, 0), PANE = look(K.part, [0.012, 0.013, 0.015], 0.04, 0), MESH = look(K.part, [0.02, 0.02, 0.021], 0.5, 0.4), BRONZE = look(K.part, [0.42, 0.26, 0.10], 0.35, 0.9), RED_HOSE = look(K.part, [0.45, 0.015, 0.01], 0.45, 0.1);

/** Barrel and lip of a wheel, hub at the origin, outer face towards +x. Returns [radius, x] where the face may begin. */
export function barrel(s, bead, w, { lip = 0.02, edge = ALLOY, inside = ALLOY, seg = 64 } = {}) {
  const out = (w / 2) * 0.94, r1 = bead * 0.955, r2 = bead * 0.885;
  lathe(s, [[bead * 0.985, out - 0.010], [bead, out - 0.004], [bead * 0.994, out], [r1 + 0.003, out], [r1, out - 0.004]], edge, seg);
  lathe(s, [[r1, out - 0.004], [r1 - 0.003, out - lip * 0.5], [r2 + 0.004, out - lip], [r2, out - lip - 0.012], [r2 * 0.985, 0], [r2, -out * 0.7], [r1, -out], [bead, -out]], inside, seg);
  return [r2, out - lip];
}

/** A plate with round holes like an old telephone's dial. `face(r)` 0..1 from hub to rim gives how far it stands out. */
export function dialRim(bead, w, { holes = 5, lip = 0.02, dish = 0.02, hole = 0.30, at = 0.62, deep = 0.030, face, edge = ALLOY, hub = 0.055, nut = STEEL, slot = 1 } = {}) {
  const s = new Soup(), [R1, xR] = barrel(s, bead, w, { lip, edge, inside: face }), R0 = hub, half = Math.PI / holes, rc = R1 * at, rh = R1 * hole;
  const x = (r) => xR - 0.004 - dish * Math.max(0, 1 - (r - R0) / (R1 - R0)) ** 1.6;
  const wall = (c, q) => { // how far a ray from the hole's centre runs inside its sector
    let far = 9; const px = rc;
    for (const sg of [-1, 1]) { const nx = -Math.sin(half), ny = sg * Math.cos(half), d = c * nx + q * ny; if (d > 1e-9) far = Math.min(far, (-px * nx) / d); }
    for (const [R, inside] of [[R0, true], [R1, false]]) { const b = px * c, k = b * b - (px * px - R * R); if (k < 0) continue; const t = inside ? -b - Math.sqrt(k) : -b + Math.sqrt(k); if (t > 0) far = Math.min(far, t); }
    return far;
  };
  const corners = [[R0, -half], [R0, half], [R1, -half], [R1, half]].map(([r, a]) => Math.atan2(r * Math.sin(a), r * Math.cos(a) - rc)), base = Array.from({ length: 44 }, (_, i) => -Math.PI + (i / 44) * Math.PI * 2).filter((a) => corners.every((c) => Math.abs(a - c) > 0.05)), angles = [...base, ...corners].sort((a, b) => a - b); angles.push(angles[0] + Math.PI * 2);
  for (let k = 0; k < holes; k++) {
    const turn = (k + 0.5) * 2 * half, co = Math.cos(turn), si = Math.sin(turn), P = (u, v, d) => { const r = Math.hypot(u, v); return [x(r) + d, u * co - v * si, u * si + v * co]; };
    const ring = (f, d) => angles.map((a) => { const c = Math.cos(a), q = Math.sin(a), t = f(a, c, q); return P(rc + c * t * 1, q * t * slot, d); });
    loft(s, [ring(() => rh, -deep), ring(() => rh, -0.004), ring(() => rh * 1.02, -0.0012), ring(() => rh * 1.06, 0)], face, { flip: false });
    loft(s, [0, 0.35, 0.7, 1].map((m) => ring((a, c, q) => rh * 1.06 + (wall(c, q) - rh * 1.06) * m, 0)), face, { flip: false });
  }
  const xh = x(R0); lathe(s, [[R0, xh], [R0 * 0.92, xh + 0.006], [R0 * 0.60, xh + 0.010], [R0 * 0.52, xh + 0.004]], edge, 32);
  lathe(s, [[R0 * 0.55, xh], [R0 * 0.52, xh + 0.022], [R0 * 0.40, xh + 0.026], [R0 * 0.34, xh + 0.014], [0.001, xh + 0.015]], nut, 6);
  return s;
}

/** A round lamp seen from outside: bezel, bowl, bulb shield and a lens that lights up. `dir` is where it looks, -1 forwards, 1 back. */
export function lampUnit(s, [x, y, z], r, L, { dir = -1, deep = 0.05, ring = CHROME, tilt = 0, core = null, seg = 28 } = {}) {
  const t = new Soup(); lathe(t, [[r * 1.16, -0.006], [r * 1.14, 0.006], [r * 1.06, 0.010], [r * 0.99, 0.002]], ring, seg); lathe(t, [[r, 0.002], [r * 0.90, 0.007], [r * 0.45, 0.013], [0.001, 0.015]], L, seg);
  if (core) { const c = lathe(new Soup(), [[r * 0.40, 0.0135], [r * 0.36, 0.019], [r * 0.2, 0.021], [0.001, 0.0215]], core, seg); t.append(c); }
  void deep; const c = Math.cos(tilt), q = Math.sin(tilt); // the lathe turns about x: its outer side goes to `dir` along z
  t.transform(([f, a, b]) => { const zz = dir * f, yy = a; return [x - dir * b, y + yy * c + (dir < 0 ? f * q : 0), z + zz * (tilt ? c : 1) + yy * (dir < 0 ? q : 0)]; }, ([f, a, b]) => [-dir * b, a * c + (dir < 0 ? f * q : 0), dir * f * (tilt ? c : 1) + a * (dir < 0 ? q : 0)]);
  return s.append(t);
}

/** Tubes with a flare: intake trumpets from `a` upwards along `d`. */
export function trumpet(s, a, d, r, h, L = ALLOY, inside = BLACK) {
  const n = norm(d), at = (t) => add(a, scale(n, h * t)); tube(s, [at(0), at(0.55), at(0.8), at(0.93), at(1)], [r * 0.78, r * 0.80, r * 0.90, r * 1.08, r * 1.30], L, { seg: 16, caps: false });
  tube(s, [at(1), at(1.012), at(0.99)], [r * 1.30, r * 1.24, r * 1.12], L, { seg: 16, caps: false }); const t = new Soup(); tube(t, [at(0.99), at(0.8), at(0.4)], [r * 1.12, r * 0.84, r * 0.72], L, { seg: 16, caps: false }); t.flip(); s.append(t);
  cylinder(s, at(0.38), at(0.40), r * 0.74, inside, { seg: 12 }); return s;
}

/** A trim strip along a path of { p, n }. */
export const trim = (s, path, L = CHROME, w = 0.012, h = 0.006) => sweep(s, path, bar(w, h, 0.45), L, { caps: true });
/** A round bar along plain points, for bumpers and frames. */
export const tubeTrim = (s, pts, r, L = CHROME, seg = 10) => tube(s, pts, r, L, { seg });
/** Points of the skin on a straight or bent line seen from the front or rear, as { p, n }. */
export const across = (h, plane, xs, y, from = null) => xs.map((x) => h.at(plane, x, typeof y === 'function' ? y(x) : y, from)).filter(Boolean);
export { HEAD, pipe, rod };

// ---- form helpers --------------------------------------------------------------------------------------------------------------------------
/** Rows of edges along a curve at the given distances from it. Cut them BEFORE a `deform` that bends the skin there: corners that lie on the
 *  curve carry its shape cleanly, corners scattered round it leave a saw in the reflections. After `settle` call `lines.clear()`, or they become seams. */
export function tracks(h, cut, offsets, { h: step = 0.02, on } = {}) { for (const o of offsets) h.slit({ d: (p) => cut.d(p) - o, where: cut.where }, { h: step, ...(on ? { on } : {}) }); return h; }
/** Like archFlare, but the bulge goes on smoothly inside the arch, so the edge that is cut there has one clean normal all round. `from` 0..1 fades it at floor level. */
export const flare = ([z, y], r, amount, width) => (p, n) => { const t = (Math.hypot(p[2] - z, p[1] - y) - r) / width; if (t >= 1) return [...p]; const u = 1 - Math.max(-0.35, t), side = Math.min(1, Math.max(0, (n[0] - 0.02) / 0.5)), k = side * side * (3 - 2 * side); return k ? [p[0] + amount * u * u * u * (0.6 + 0.4 * u) * k, p[1], p[2]] : [...p]; };

// ---- fittings ------------------------------------------------------------------------------------------------------------------------------
const GLASSY = look(K.part, [0.72, 0.74, 0.78], 0.02, 1);
/**
 * A door mirror for the right side with a squared shell: `foot` on the body, `head` the middle of the glass, `size` half sizes [across, up, deep].
 * `round` 1 is a box with soft corners, 2 an ellipse.
 */
export function flagMirror(s, foot, head, { size = [0.09, 0.05, 0.075], L, arm = BLACK, power = 3.2, turn = 0.10, blade = 0.05, thick = 0.010 } = {}) {
  const [w, h, d] = size, seg = 36, co = Math.cos(turn), si = Math.sin(turn), ringAt = (k, z, dy = 0) => Array.from({ length: seg + 1 }, (_, j) => { const a = (j / seg) * Math.PI * 2, c = Math.cos(a), q = Math.sin(a), x = Math.sign(c) * Math.abs(c) ** (2 / power) * w * k, y = Math.sign(q) * Math.abs(q) ** (2 / power) * h * k; return [head[0] + x * co - z * si, head[1] + y + dy, head[2] + z * co + x * si]; });
  const t = new Soup(); loft(t, [[1, 0], [1.03, -0.10], [1.02, -0.30], [0.95, -0.55], [0.80, -0.78], [0.55, -0.93], [0.25, -0.99], [0.01, -1]].map(([k, z]) => ringAt(k, z * d, -0.06 * h * z)), L, { closed: true });
  loft(t, [ringAt(1, 0), ringAt(0.955, 0.0035), ringAt(0.915, 0.0005), ringAt(0.90, -0.008)], BLACK, { closed: true, flip: true }); loft(t, [ringAt(0.905, -0.007), ringAt(0.02, -0.004)], GLASSY, { closed: true, flip: true }); s.append(outward(t, [head[0], head[1], head[2] - d * 0.4]));
  const to = [head[0] - w * 0.55, head[1] - h * 0.75, head[2] - d * 0.35], row = (p, c, up) => Array.from({ length: 13 }, (_, j) => { const a = (j / 12) * Math.PI * 2; return [p[0], p[1] + Math.sin(a) * thick * up, p[2] + Math.cos(a) * c]; }), mid = scale(add(foot, to), 0.5);
  const u = new Soup(); loft(u, [row(foot, blade * 1.25, 1.3), row(mid, blade * 0.85, 1), row(to, blade * 0.75, 1)], arm, { closed: true }); s.append(u); return s;
}
/** Turns every triangle and normal of a convex soup away from the point `c`, except those that already look that way. */
export function outward(s, c) { let sum = 0; for (let i = 0; i < s.count; i++) sum += Math.sign((s.pos[i * 3] - c[0]) * s.nor[i * 3] + (s.pos[i * 3 + 1] - c[1]) * s.nor[i * 3 + 1] + (s.pos[i * 3 + 2] - c[2]) * s.nor[i * 3 + 2]); if (sum < 0) s.flip(); s.rewind(); return s; }
/** A round enamel badge: metal rim, field in the second colour, a rising sun of seven rays. `n` is its normal, `up` its upright. */
export function sunBadge(s, p, n, r, { rays = 7, field = look(K.accent, [1, 1, 1], 0.25, 0.2), metal = CHROME } = {}) {
  const w = norm(n), u = norm([1 - w[0] * w[0], -w[0] * w[1], -w[0] * w[2]]), v = [w[1] * u[2] - w[2] * u[1], w[2] * u[0] - w[0] * u[2], w[0] * u[1] - w[1] * u[0]], sg = v[1] < 0 ? -1 : 1, at = (x, y, h) => add(p, add(scale(u, x * sg), add(scale(v, y * sg), scale(w, h))));
  const ring = (k, h) => Array.from({ length: 29 }, (_, i) => { const a = (i / 28) * Math.PI * 2; return at(Math.cos(a) * r * k, Math.sin(a) * r * k, h); }), t = new Soup();
  loft(t, [ring(1.0, -0.002), ring(1.0, 0.003), ring(0.96, 0.0045), ring(0.90, 0.0045), ring(0.87, 0.003)], metal, { closed: true }); loft(t, [ring(0.88, 0.0032), ring(0.01, 0.0036)], field, { closed: true });
  const fan = (a0, a1, r0, r1) => loft(t, [[at(Math.cos(a0) * r0, Math.sin(a0) * r0 - r * 0.30, 0.0046), at(Math.cos(a0) * r1, Math.sin(a0) * r1 - r * 0.30, 0.0046)], [at(Math.cos(a1) * r0, Math.sin(a1) * r0 - r * 0.30, 0.0046), at(Math.cos(a1) * r1, Math.sin(a1) * r1 - r * 0.30, 0.0046)]], metal, {});
  for (let i = 0; i < 8; i++) fan((i / 8) * Math.PI, ((i + 1) / 8) * Math.PI, 0.001, r * 0.30); for (let k = 0; k < rays; k++) { const a = (Math.PI * (k + 0.5)) / rays, q = 0.085; fan(a - q, a + q, r * 0.38, r * (0.62 + 0.42 * Math.sin(a))); }
  for (let i = 0; i < t.count; i++) if (t.nor[i * 3] * w[0] + t.nor[i * 3 + 1] * w[1] + t.nor[i * 3 + 2] * w[2] < -0.2) for (let k = 0; k < 3; k++) t.nor[i * 3 + k] *= -1; t.rewind(); return s.append(t);
}
export const blades = slats;
