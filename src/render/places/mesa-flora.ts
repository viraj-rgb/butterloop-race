import type { BufferGeometry } from 'three';
import { lerp, mulberry32 } from '../../core/math.ts';
import { MeshBuilder } from '../mesh-builder.ts';
import type { V3 } from './docks-chunks.ts';

/** Desert plants modelled here: giant cacti with real ribs, ocotillo wands, prickly pears, yucca trees, bleached dead wood, dry grass. */

const TAU = Math.PI * 2;
/** A pleated stem along a path of points. Every second column lies in a groove between two ribs, darker and further in. */
function stem(b: MeshBuilder, path: readonly V3[], radius: (t: number) => number, ribs: number, green: string, plain: boolean): void {
  const seg = plain ? ribs : ribs * 2, rows = path.length, base: number[] = [];
  for (let j = 0; j < rows; j++) {
    const p = path[j]!, q = path[Math.min(rows - 1, j + 1)]!, o = path[Math.max(0, j - 1)]!, t = j / (rows - 1);
    let dx = q[0] - o[0], dy = q[1] - o[1], dz = q[2] - o[2]; const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
    // Two axes across the stem.
    let ux = dy, uy = -dx, uz = 0; const ul = Math.hypot(ux, uy); if (ul < 0.2) { ux = 1; uy = 0; } else { ux /= ul; uy /= ul; }
    const wx = dy * uz - dz * uy, wy = dz * ux - dx * uz, wz = dx * uy - dy * ux, r = radius(t), slope = (radius(Math.max(0, t - 0.05)) - radius(Math.min(1, t + 0.05))) * 3;
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * TAU, groove = !plain && i % 2 === 1, rr = r * (groove ? 0.80 : 1), c = Math.cos(a), s = Math.sin(a), nx = ux * c + wx * s, ny = uy * c + wy * s, nz = uz * c + wz * s;
      // Grooves are deep green, crests pale with spines; the foot is corky and brown.
      const old = Math.max(0, 1 - t * 5) * 0.8; b.colour(old > 0.35 ? '#6d5f45' : green);
      const k = b.vertex([p[0] + nx * rr, p[1] + ny * rr, p[2] + nz * rr], [nx + dx * slope, ny + dy * slope + 0.05, nz + dz * slope], i / seg, t, (groove ? 0.40 : plain ? 0.82 : 1.28) * lerp(0.72, 1.06, Math.min(1, t * 2)));
      if (j === 0 && i === 0) base.push(k);
      if (j > 0 && i > 0) { const w = seg + 1; b.tri(k - w - 1, k - 1, k - w); b.tri(k - w, k - 1, k); }
    }
  }
}

const round = (t: number): number => (t > 0.86 ? Math.sqrt(Math.max(0, 1 - ((t - 0.86) / 0.142) ** 2)) : 1);

/** A giant cactus of 6 to 10 m. `shape`: 0 a young spear, 1 the classic with two or three arms, 2 an old candelabra. */
export function saguaro(shape: number, plain: boolean): BufferGeometry {
  const b = new MeshBuilder(), r = mulberry32(41 + shape * 7), tall = [4.6, 7.2, 8.6][shape]!, arms = [0, 3, 6][shape]!, rows = plain ? 6 : 13, path: V3[] = [], lean = (r() - 0.5) * 0.35;
  for (let j = 0; j < rows; j++) { const t = plain ? [0, 0.3, 0.7, 0.88, 0.96, 1][j]! : j < 8 ? (j / 8) * 0.84 : 0.84 + ((j - 8) / 4) * 0.16; path.push([Math.sin(t * 2) * lean, -0.4 + t * (tall + 0.4), Math.cos(t * 3) * lean * 0.4]); }
  const girth = 0.27 + shape * 0.045; stem(b, path, (t) => girth * (0.82 + 0.3 * Math.sin(Math.min(1, t * 1.15) * Math.PI)) * round(t), plain ? 7 : 13, '#758255', plain);
  for (let k = 0; k < arms; k++) {
    const a = (k / arms) * TAU + r() * 0.9, y = tall * (0.34 + 0.24 * r()), out = 0.75 + r() * 0.45, up = tall * (0.2 + 0.26 * r()), c = Math.cos(a), s = Math.sin(a), pts: V3[] = [], turn = plain ? 3 : 6, x0 = lean * 0.8;
    // Out, round the elbow, then up beside the trunk.
    for (let j = 0; j <= turn; j++) { const q = (j / turn) * Math.PI * 0.5; pts.push([x0 + c * Math.sin(q) * out, y + (1 - Math.cos(q)) * out * 0.75, s * Math.sin(q) * out]); }
    const e = pts[pts.length - 1]!, wob = (r() - 0.5) * 0.3; for (const t of plain ? [0.8, 0.94, 1] : [0.3, 0.6, 0.82, 0.9, 0.96, 1]) pts.push([e[0] + c * wob * t, e[1] + up * t, e[2] + s * wob * t]);
    stem(b, pts, (t) => girth * 0.68 * (0.72 + 0.3 * Math.min(1, t * 3)) * round(t), plain ? 5 : 9, '#7a875c', plain);
  }
  return b.build();
}

/** Ocotillo: a fan of thorny wands from one foot, each with a flame of flowers. */
export function ocotillo(plain: boolean): BufferGeometry {
  const b = new MeshBuilder(), r = mulberry32(93), n = plain ? 9 : 17;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + r() * 0.5, lean = 0.22 + r() * 0.5, h = 2.8 + r() * 1.7, c = Math.cos(a), s = Math.sin(a), steps = plain ? 2 : 4; let p: V3 = [c * 0.08, -0.15, s * 0.08];
    for (let j = 1; j <= steps; j++) { const t = j / steps, q: V3 = [c * (0.08 + lean * h * 0.62 * t ** 1.25), h * t, s * (0.08 + lean * h * 0.62 * t ** 1.25)]; b.colour('#6f6d4c', 0.72 + 0.35 * t).bar(p, q, 0.036 * (1.15 - 0.6 * t), plain ? 3 : 5); p = q; }
    if (r() < 0.75) b.colour('#b5371c').bar(p, [p[0] + c * 0.09, p[1] + 0.34, p[2] + s * 0.09], 0.05, 3);
    // Leaves cling to the wand after rain.
    if (!plain) for (let j = 0; j < 9; j++) { const t = 0.2 + r() * 0.7, o: V3 = [c * (0.08 + lean * h * 0.62 * t ** 1.25), h * t, s * (0.08 + lean * h * 0.62 * t ** 1.25)], q = r() * TAU, w = 0.075; b.colour('#74804a', 0.7 + r() * 0.5).quad([o[0], o[1], o[2]], [o[0] + Math.cos(q) * w, o[1] + 0.02, o[2] + Math.sin(q) * w], [o[0] + Math.cos(q) * w * 1.5, o[1] + 0.12, o[2] + Math.sin(q) * w * 1.5], [o[0], o[1] + 0.1, o[2]]); }
  }
  return b.build();
}

/** One flat pad of a prickly pear: a thick disc standing on its edge. */
function paddle(b: MeshBuilder, x: number, y: number, z: number, yaw: number, tilt: number, r: number, seg: number): V3 {
  const c = Math.cos(yaw), s = Math.sin(yaw), ct = Math.cos(tilt), st = Math.sin(tilt), at = (u: number, v: number, w: number): V3 => { const h = v * ct - w * st, d = v * st + w * ct; return [x + c * u - s * d, y + h, z + s * u + c * d]; };
  for (const side of [-1, 1]) {
    const mid = b.vertex(at(0, r, side * 0.055), [-s * side, 0.25, c * side], 0, 0, 1.08), rim: number[] = [];
    for (let i = 0; i <= seg; i++) { const a = (i / seg) * TAU, w = r * (0.78 + 0.1 * Math.sin(a)); rim.push(b.vertex(at(Math.cos(a) * w, r + Math.sin(a) * r, 0), [Math.cos(a) * c * 0.8 - s * side * 0.5, Math.sin(a) * 0.8 + 0.2, Math.cos(a) * s * 0.8 + c * side * 0.5], 0, 0, 0.74 + 0.22 * Math.sin(a))); }
    for (let i = 0; i < seg; i++) if (side > 0) b.tri(mid, rim[i]!, rim[i + 1]!); else b.tri(mid, rim[i + 1]!, rim[i]!);
  }
  return at(0, r * 1.92, 0);
}
/** A sprawling clump of prickly pear with red fruit, about 1.2 m high. */
export function pear(plain: boolean): BufferGeometry {
  const b = new MeshBuilder(), r = mulberry32(17), n = plain ? 6 : 12, seg = plain ? 6 : 10;
  for (let i = 0; i < n; i++) {
    let x = (r() - 0.5) * 1.5, y = -0.06, z = (r() - 0.5) * 1.5; const levels = plain ? 2 : 2 + Math.floor(r() * 2);
    for (let j = 0; j < levels; j++) {
      const size = 0.24 - j * 0.03 + r() * 0.05, yaw = r() * TAU; b.colour(r() < 0.3 ? '#8a8350' : '#6d7c4a', 0.85 + r() * 0.3); [x, y, z] = paddle(b, x, y, z, yaw, (r() - 0.5) * 1.1, size, seg); y -= 0.03;
    }
    if (!plain && r() < 0.6) b.colour('#9c2a33').sphere(x, y + 0.04, z, 0.045, 5, 1.4);
  }
  return b.build();
}

/** A yucca tree: shaggy forked trunk, each limb ending in a ball of daggers. */
export function yucca(plain: boolean): BufferGeometry {
  const b = new MeshBuilder(), r = mulberry32(58), blades = plain ? 9 : 30;
  const head = (p: V3, size: number): void => {
    for (let i = 0; i < blades; i++) {
      const a = r() * TAU, e = -0.55 + r() * 1.95, l = size * (0.8 + r() * 0.35), c = Math.cos(a) * Math.cos(e), s = Math.sin(a) * Math.cos(e), v = Math.sin(e), w = plain ? 0.09 : 0.04, old = e < -0.1, tone = old ? '#8b7650' : '#79814f';
      b.colour(tone, 0.8 + r() * 0.4); const n: V3 = [c * 0.6, 0.7, s * 0.6], q: V3 = [-Math.sin(a) * w, 0, Math.cos(a) * w];
      const i0 = b.vertex([p[0] - q[0], p[1], p[2] - q[2]], n, 0, 0, 0.55), i1 = b.vertex([p[0] + q[0], p[1], p[2] + q[2]], n, 1, 0, 0.55), i2 = b.vertex([p[0] + c * l, p[1] + v * l, p[2] + s * l], n, 0.5, 1, 1.25); b.tri(i0, i1, i2);
    }
  };
  const grow = (p: V3, dir: number, tilt: number, len: number, rad: number, left: number): void => {
    const q: V3 = [p[0] + Math.cos(dir) * Math.sin(tilt) * len, p[1] + Math.cos(tilt) * len, p[2] + Math.sin(dir) * Math.sin(tilt) * len];
    b.colour('#6a563c', 0.9 + r() * 0.2).bar(p, q, rad, plain ? 5 : 8);
    if (!plain) for (let i = 0; i < 14; i++) { const t = r(), a = r() * TAU, o: V3 = [lerp(p[0], q[0], t), lerp(p[1], q[1], t), lerp(p[2], q[2], t)]; b.colour('#8b7650', 0.6 + r() * 0.5).quad([o[0] + Math.cos(a) * rad * 0.9 - Math.sin(a) * 0.05, o[1], o[2] + Math.sin(a) * rad * 0.9 + Math.cos(a) * 0.05], [o[0] + Math.cos(a) * rad * 0.9 + Math.sin(a) * 0.05, o[1], o[2] + Math.sin(a) * rad * 0.9 - Math.cos(a) * 0.05], [o[0] + Math.cos(a) * rad * 1.9, o[1] - 0.28, o[2] + Math.sin(a) * rad * 1.9], [o[0] + Math.cos(a) * rad * 1.9, o[1] - 0.28, o[2] + Math.sin(a) * rad * 1.9]); }
    if (left === 0) { head(q, 0.62); return; }
    const kids = left > 1 ? 2 + Math.floor(r() * 2) : 2; for (let k = 0; k < kids; k++) grow(q, dir + (k / kids) * TAU + r(), 0.35 + r() * 0.55, len * (0.55 + r() * 0.25), rad * 0.72, left - 1);
  };
  grow([0, -0.3, 0], 0.5, 0.08, 2.1, 0.2, 2);
  return b.build();
}

/** A tree the drought killed long ago: silver wood, bare forks, a limb on the ground. */
export function snag(plain: boolean): BufferGeometry {
  const b = new MeshBuilder(), r = mulberry32(77);
  const limb = (p: V3, d: V3, len: number, rad: number, left: number): void => {
    const parts = plain ? 2 : 3; let q = p, dir = d;
    for (let i = 0; i < parts; i++) {
      const next: V3 = [q[0] + (dir[0] * len) / parts, q[1] + (dir[1] * len) / parts, q[2] + (dir[2] * len) / parts], thin = rad * (1 - (0.45 * (i + 1)) / parts);
      b.colour('#a5937c', 0.72 + r() * 0.35).bar(q, next, (rad * (1 - (0.45 * i) / parts) + thin) / 2, plain ? 4 : 6);
      if (left > 0 && i > 0) { const a = r() * TAU, w = 0.75; limb(next, norm([dir[0] + Math.cos(a) * w, dir[1] * 0.8 + 0.15, dir[2] + Math.sin(a) * w]), len * (0.45 + r() * 0.25), thin * 0.68, left - 1); }
      q = next; dir = norm([dir[0] + (r() - 0.5) * 0.7, dir[1] + (r() - 0.5) * 0.35, dir[2] + (r() - 0.5) * 0.7]);
    }
  };
  limb([0, -0.4, 0], norm([0.16, 1, 0.05]), 3.9, 0.21, 3); limb([0, 0.4, 0], norm([-0.7, 1, 0.4]), 2.6, 0.13, 2);
  if (!plain) { limb([0.9, 0.05, 0.6], norm([1, 0.06, 0.3]), 2.0, 0.1, 1); for (let i = 0; i < 5; i++) { const a = i * 1.3; b.bar([Math.cos(a) * 0.1, 0.35, Math.sin(a) * 0.1], [Math.cos(a) * 0.75, -0.1, Math.sin(a) * 0.75], 0.06, 4); } }
  return b.build();
}
const norm = (v: V3): V3 => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };

/** A clump of dry bunch grass: arching blades, straw above and grey below. */
export function tuft(seed: number): BufferGeometry {
  const b = new MeshBuilder(), r = mulberry32(seed);
  for (let i = 0; i < 30; i++) {
    const a = r() * TAU, lean = 0.15 + r() * 0.75, h = 0.28 + r() * 0.5, w = 0.0085, c = Math.cos(a), s = Math.sin(a), o = r() * 0.14, x = c * o, z = s * o, n: V3 = [c * 0.45, 0.8, s * 0.45]; b.colour(r() < 0.55 ? '#cdb27a' : '#a48f5c');
    const p = b.vertex([x - s * w, 0, z + c * w], n, 0, 0, 0.42), q = b.vertex([x + s * w, 0, z - c * w], n, 1, 0, 0.42), m = b.vertex([x + c * lean * h * 0.45 - s * w * 0.8, h * 0.72, z + s * lean * h * 0.45 + c * w * 0.8], n, 0, 0.6, 0.95), k = b.vertex([x + c * lean * h * 0.45 + s * w * 0.8, h * 0.72, z + s * lean * h * 0.45 - c * w * 0.8], n, 1, 0.6, 0.95), t = b.vertex([x + c * lean * h * 1.15, h, z + s * lean * h * 1.15], n, 0.5, 1, 1.25);
    b.tri(p, q, k); b.tri(p, k, m); b.tri(m, k, t);
  }
  return b.build();
}

/** Tumbleweed: a loose ball of thin twigs, 0.9 m across, centred on its own middle. */
export function tumbleweed(seed: number): BufferGeometry {
  const b = new MeshBuilder(), r = mulberry32(seed), rad = 0.45;
  for (let i = 0; i < 60; i++) {
    const a = r() * TAU, p = Math.acos(r() * 2 - 1), n: V3 = [Math.sin(p) * Math.cos(a), Math.cos(p), Math.sin(p) * Math.sin(a)], t = norm([n[1] - n[2], n[2] - n[0], n[0] - n[1]]), l = 0.26;
    const s: V3 = [n[0] * rad * 0.55, n[1] * rad * 0.55, n[2] * rad * 0.55], m: V3 = [n[0] * rad, n[1] * rad, n[2] * rad], e: V3 = [m[0] * 0.92 + t[0] * l, m[1] * 0.92 + t[1] * l, m[2] * 0.92 + t[2] * l];
    b.colour(r() < 0.5 ? '#8a6e45' : '#b0925f', 0.7 + r() * 0.5).bar(s, m, 0.011, 3).bar(m, e, 0.009, 3);
  }
  return b.build();
}
