// Grows the trees (own work). Broad-leaved trees and pines grow by space colonisation: twigs reach for points
// scattered through the foliage pads, so trunk, limbs and twigs end where leaves are. Cedar and bamboo are laid out by rule.
// Leaves are cards showing one branch end each, hung on a real twig. Vertex colour holds shade and autumn tone.
// Usage: node tools/build-trees.mjs <out dir>
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { quantize, reorder } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
await MeshoptEncoder.ready;
const out = process.argv[2];

let seed = 1;
const R = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const rnd = (a, b) => a + R() * (b - a), clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t;
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], sub = (a, b) => add(a, b, -1), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (v) => Math.hypot(...v);
const norm = (v) => { const l = len(v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const ball = () => { for (;;) { const p = [rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)]; if (dot(p, p) <= 1) return p; } };

// Cells of leaves.webp, four by four.
const CELL = { maple: [[0, 0], [1, 0]], sakura: [[2, 0], [3, 0]], green: [[0, 1], [1, 1]], sugi: [[2, 1], [3, 1]], pine: [[0, 2], [1, 2]], bamboo: [[2, 2], [3, 2]], bush: [[3, 3]] };
const EDGE = 0.003;

const od = new Document(), ob = od.createBuffer(), scene = od.createScene('trees');
const mats = { bark: od.createMaterial('bark'), leaf: od.createMaterial('leaf') };
let total = 0;
function save(name, g, kind) {
  const acc = (type, arr) => od.createAccessor().setType(type).setArray(arr).setBuffer(ob);
  const prim = od.createPrimitive().setMaterial(mats[kind]).setIndices(acc('SCALAR', Uint16Array.from(g.idx)))
    .setAttribute('POSITION', acc('VEC3', Float32Array.from(g.pos))).setAttribute('NORMAL', acc('VEC3', Float32Array.from(g.nor))).setAttribute('TEXCOORD_0', acc('VEC2', Float32Array.from(g.uv)))
    .setAttribute('COLOR_0', acc('VEC3', Uint8Array.from(g.col, (v) => Math.round(clamp(v) * 255))).setNormalized(true));
  scene.addChild(od.createNode(name).setMesh(od.createMesh(name).addPrimitive(prim)));
  if (g.pos.length / 3 > 65535) throw new Error(`${name}: too many vertices`);
  total += g.idx.length / 3; console.log(name, g.idx.length / 3);
}
const empty = () => ({ pos: [], nor: [], uv: [], col: [], idx: [] });

/**
 * A branch end: `root` is where it leaves the twig, `dir` where it points, `face` the side it shows.
 * `bend` lifts the middle, which gives the card a fold instead of a flat edge. `tone(p, v)` colours a corner; v is 0 at the root.
 */
function card(g, root, dir, face, size, cell, tone, nrm, bend, wide = 1) {
  const right = norm(cross(dir, face)), n = norm(cross(right, dir)), i = g.pos.length / 3, u0 = cell[0] / 4, v0 = cell[1] / 4;
  const put = (a, b, lift) => { const p = add(add(add(root, right, a * size * 0.5 * wide), dir, b * size), n, lift * size); g.pos.push(...p); g.nor.push(...nrm(p)); g.col.push(...tone(p, b)); g.uv.push(u0 + EDGE + (a * 0.5 + 0.5) * (0.25 - 2 * EDGE), v0 + EDGE + (1 - b) * (0.25 - 2 * EDGE)); };
  const droop = -bend * 0.9;
  put(-1, 0, 0); put(1, 0, 0); put(1, 1, droop); put(-1, 1, droop);
  if (bend > 0) { put(0, 0.5, bend); for (let k = 0; k < 4; k++) g.idx.push(i + k, i + (k + 1) % 4, i + 4); } else g.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
}

/** A bent tube through `path` with radius `rad(i)`. */
function tube(g, path, rad, sides, tone, turns = 1) {
  let side = null, along = 0; const first = g.pos.length / 3;
  path.forEach((p, i) => {
    const t = norm(sub(path[Math.min(path.length - 1, i + 1)], path[Math.max(0, i - 1)])); if (i) along += len(sub(p, path[i - 1]));
    side = side ? norm(sub(side, t.map((v) => v * dot(side, t)))) : norm(cross(Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], t));
    const up = cross(t, side), r = rad(i);
    for (let k = 0; k <= sides; k++) { const a = k / sides * Math.PI * 2, n = add(side.map((v) => v * Math.cos(a)), up, Math.sin(a)); g.pos.push(...add(p, n, r)); g.nor.push(...n); g.uv.push(k / sides * turns, along * 0.5); g.col.push(...tone(add(p, n, r))); }
  });
  for (let i = 0; i < path.length - 1; i++) for (let k = 0; k < sides; k++) { const a = first + i * (sides + 1) + k, b = a + sides + 1; g.idx.push(a, a + 1, b, a + 1, b + 1, b); }
}

/** Twigs grow step by step towards the points nearest to them; a point that is reached is dropped. */
function colonise(stems, points, { step = 0.32, sight = 3.4, reach = 0.55, wander = 0.12, lift = 0.06 }) {
  const nodes = []; let alive = points.slice();
  for (const path of stems) { let parent = path.from ?? -1; for (const p of path.points) { nodes.push({ p, parent, kids: [] }); if (parent >= 0) nodes[parent].kids.push(nodes.length - 1); parent = nodes.length - 1; } }
  for (let turn = 0; turn < 160 && alive.length; turn++) {
    const pull = new Map();
    for (const q of alive) { let best = -1, bd = sight * sight * (turn < 25 ? 6 : 1); for (let i = 0; i < nodes.length; i++) { const d = sub(q, nodes[i].p), dd = dot(d, d); if (dd < bd) { bd = dd; best = i; } } if (best >= 0) { const v = pull.get(best) ?? [0, 0, 0]; pull.set(best, add(v, norm(sub(q, nodes[best].p)))); } }
    if (!pull.size) break;
    for (const [i, v] of pull) {
      const from = nodes[i], back = from.parent >= 0 ? norm(sub(from.p, nodes[from.parent].p)) : [0, 1, 0];
      const d = norm(add(add(add(norm(v), back, 0.55), ball(), wander), [0, 1, 0], lift)), p = add(from.p, d, step);
      if (from.kids.some((k) => len(sub(nodes[k].p, p)) < step * 0.45)) continue;
      nodes.push({ p, parent: i, kids: [] }); from.kids.push(nodes.length - 1);
    }
    alive = alive.filter((q) => !nodes.some((n) => { const d = sub(q, n.p); return dot(d, d) < reach * reach; }));
  }
  return nodes;
}

function thicken(nodes, trunk, tip = 0.011, power = 2.3) {
  for (let i = nodes.length - 1; i >= 0; i--) { const n = nodes[i]; n.r = n.kids.length ? n.kids.reduce((s, k) => s + nodes[k].r ** power, 0) ** (1 / power) : tip; }
  const k = trunk / nodes[0].r; for (const n of nodes) n.r = tip + (n.r - tip) * k;
}

/** Follows the thickest child from node to node, so every limb is one smooth tube. */
function limbs(nodes) {
  const chains = [], starts = nodes.map((n, i) => (n.parent < 0 ? i : -1)).filter((i) => i >= 0);
  while (starts.length) {
    let i = starts.pop(); const chain = nodes[i].parent >= 0 ? [nodes[i].parent, i] : [i];
    for (;;) { const kids = nodes[i].kids.slice().sort((a, b) => nodes[b].r - nodes[a].r); if (!kids.length) break; starts.push(...kids.slice(1)); i = kids[0]; chain.push(i); }
    chains.push(chain);
  }
  return chains;
}

const BARK = { maple: [0.74, 0.72, 0.68], sakura: [0.6, 0.52, 0.5], zelkova: [0.9, 0.88, 0.82], pine: [0.82, 0.62, 0.5], cedar: [0.86, 0.66, 0.54] };
/** Moss climbs the shaded foot of the trunk; the crown keeps light from the limbs. */
const barkTone = (S, lo) => (p) => { const s = clamp(1 - 0.5 * smooth(lo - 0.6, lo + 2.2, p[1])), moss = clamp(1 - p[1] / 1.5) * clamp(0.55 + p[2] * 1.5) * (S.moss ?? 0.8); return BARK[S.bark].map((v, k) => v * s * mix(1, [0.62, 0.86, 0.34][k], moss) * mix(0.62, 1, clamp(p[1] / 0.35))); };
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

function wood(name, nodes, S, lo) {
  const tone = barkTone(S, lo), chains = limbs(nodes); console.log(name, 'nodes', nodes.length);
  for (const lod of [0, 1]) {
    const g = empty(), cut = lod ? S.cut1 ?? 0.04 : S.cut0 ?? 0.017;
    for (const chain of chains) {
      const start = chain.length > 1 ? nodes[chain[1]].r : nodes[chain[0]].r; if (start < cut) continue;
      let keep = chain.filter((i, k) => k < 2 || nodes[i].r > cut * 0.6); const every = lod ? 4 : start > 0.1 ? 2 : 3;
      keep = keep.filter((_, k) => k === 0 || k === keep.length - 1 || k % every === 0); if (keep.length < 2) continue;
      const r0 = nodes[chain[0]].parent < 0 && nodes[chain[0]].p[1] < 0.2, sides = lod ? (start > 0.12 ? 5 : 3) : start > 0.13 ? 9 : start > 0.05 ? 6 : 4;
      // The trunk widens into its roots.
      tube(g, keep.map((i) => nodes[i].p), (k) => (k === 0 && !r0 ? Math.min(nodes[keep[0]].r, nodes[keep[1]].r * 1.25) : nodes[keep[k]].r) * (r0 ? 1 + 0.75 * Math.exp(-nodes[keep[k]].p[1] * 3.2) : 1), sides, tone, start > 0.13 ? 2 : 1);
    }
    for (const base of nodes.filter((n) => n.parent < 0 && n.p[1] < 0.2)) for (let k = 0; k < (lod ? 0 : S.roots ?? 6); k++) {
      const a = k / (S.roots ?? 6) * 6.283 + rnd(-0.4, 0.4), l = base.r * rnd(3.4, 6.5), w = base.r * rnd(0.32, 0.5), turn = rnd(-0.6, 0.6), path = [];
      for (let j = 0; j <= 5; j++) { const f = j / 5, b = a + turn * f; path.push([base.p[0] + Math.cos(b) * (base.r * 0.6 + l * f), 0.12 + base.r * 1.1 * (1 - f) ** 2.4 - 0.26 * f, base.p[2] + Math.sin(b) * (base.r * 0.6 + l * f)]); }
      tube(g, path, (j) => w * (1 - j / 5 * 0.75), 5, tone, 1);
    }
    save(`${name}_bark${lod}`, g, 'bark');
  }
}

/** Hangs branch ends on the outer twigs, spread evenly, and shades each by the leaves above it. */
function foliage(name, nodes, pads, S) {
  const cells = CELL[S.leaf], thin = nodes.map((n) => n.r).sort((a, b) => a - b)[Math.floor(nodes.length * 0.86)], twigs = nodes.map((n, i) => ({ n, i })).filter(({ n }) => n.r <= thin && n.parent >= 0);
  const spots = twigs.map(({ n }) => ({ p: n.p, d: norm(sub(n.p, nodes[n.parent].p)), key: R() - (n.kids.length ? 0 : 0.55) })).sort((a, b) => a.key - b.key), chosen = [];
  let gap = S.gap; while (chosen.length < S.n0 && gap > 0.05) { for (const s of spots) if (!s.used && chosen.length < S.n0 && !chosen.some((c) => { const d = sub(c.p, s.p); return dot(d, d) < gap * gap; })) { s.used = true; chosen.push(s); } gap *= 0.8; }
  const ys = chosen.map((c) => c.p[1]), lo = Math.min(...ys), hi = Math.max(...ys), mid = [0, 2].map((k) => chosen.reduce((s, c) => s + c.p[k], 0) / chosen.length), centre = [mid[0], mix(lo, hi, 0.4), mid[1]], wide = Math.max(...chosen.map((c) => Math.hypot(c.p[0] - mid[0], c.p[2] - mid[1])));
  for (const c of chosen) {
    let over = 0; for (const o of chosen) { const d = sub(o.p, c.p); if (d[1] > 0.25) over += Math.exp(-(d[0] ** 2 + d[2] ** 2) / 1.7) * Math.exp(-d[1] * 0.35); }
    c.light = Math.exp(-over * (S.dense ?? 0.075)); c.out = clamp(len([c.p[0] - centre[0], 0, c.p[2] - centre[2]]) / wide);
    c.pad = pads.reduce((b, q) => (len(sub(q.c, c.p)) < len(sub(b.c, c.p)) ? q : b)); c.toss = R(); c.roll = ball(); c.size = rnd(0.8, 1.2); c.cell = cells[Math.floor(R() * cells.length)];
  }
  const nrm = (pad) => (p) => { const a = sub(p, pad.c), b = sub(p, centre); return norm(add(add([a[0] / pad.r, a[1] / pad.h * 0.7, a[2] / pad.r].map((v) => v * 0.6), [b[0] / wide, b[1] / (hi - lo), b[2] / wide], 0.6), [0, 1, 0], 0.42)); };
  for (const [lod, count, grow] of [[0, S.n0, 1], [1, Math.round(S.n0 * (S.share ?? 0.3)), S.grow ?? 1.6]]) {
    const g = empty();
    for (const c of chosen.slice(0, count)) {
      const away = norm([c.p[0] - c.pad.c[0], 0.02, c.p[2] - c.pad.c[2]]), dir = norm(add(add(add(c.d, away, 0.7), [0, 1, 0], S.rise ?? -0.05), c.roll, 0.35)), face = norm(add(add([0, 1, 0], away, S.tilt ?? 0.5), c.roll, S.toss ?? 0.8));
      const shade = mix(S.floor ?? 0.36, 1, c.light), warm = clamp(c.out * 0.55 + c.light * 0.5 + (c.toss - 0.5) * 0.5);
      const hue = S.leaf === 'maple' ? [mix(0.86, 1, warm), mix(1, 0.62, warm), mix(0.8, 0.75, warm)] : S.leaf === 'green' ? [mix(0.8, 1, warm), mix(0.92, 1, warm), 0.8] : [1, mix(0.93, 1, warm), mix(0.95, 1, warm)];
      card(g, add(c.p, dir, -S.card * grow * 0.12), dir, face, S.card * grow * c.size, c.cell, (p, v) => hue.map((h) => h * shade * mix(0.6, 1, v)), nrm(c.pad), lod ? 0 : 0.13);
    }
    save(`${name}_leaf${lod}`, g, 'leaf');
  }
  return lo;
}

/** Foliage pads on a turning stair of limbs. `shape(f)` is how far out the crown reaches at height f. */
function stair(S) {
  const pads = []; let a = rnd(0, 6.28);
  for (let i = 0; i < S.pads; i++) { const f = i / (S.pads - 1), reachOut = S.shape(f) * S.wide, r = S.pad * rnd(0.8, 1.2) * mix(1, S.top ?? 0.8, f), d = Math.max(0, reachOut - r * 0.7) * rnd(0.75, 1.05); a += 2.399 + rnd(-0.35, 0.35); pads.push({ c: [Math.cos(a) * d, mix(S.low, S.h, f) - S.thick * 0.6 + rnd(-0.25, 0.25), Math.sin(a) * d], r, h: S.thick * rnd(0.8, 1.2) }); }
  if (S.fill) for (let i = 0; i < S.fill; i++) { const f = rnd(0.25, 0.9), d = rnd(0, 0.5) * S.shape(f) * S.wide; a = rnd(0, 6.28); pads.push({ c: [Math.cos(a) * d, mix(S.low, S.h, f), Math.sin(a) * d], r: S.pad, h: S.thick }); }
  return pads;
}
function stem(x, z, h, leanX, leanZ, wiggle, steps = 7) { const pts = []; let q = [x, 0, z]; const wx = rnd(0, 6), wz = rnd(0, 6); for (let i = 0; i <= steps; i++) { const f = i / steps; pts.push([x + leanX * f * f + Math.sin(f * 4 + wx) * wiggle * f, h * f - (i ? 0 : 0.1), z + leanZ * f * f + Math.cos(f * 3.4 + wz) * wiggle * f]); q = pts[i]; } void q; return pts; }

const broad = {
  // Japanese maple: a short trunk that forks early, and thin level layers with sky between them.
  mapleA: { seed: 41, bark: 'maple', leaf: 'maple', h: 8.6, low: 2.7, wide: 4.1, shape: (f) => Math.sqrt(clamp(1.05 - (f - 0.22) ** 2 * 1.75)), pads: 17, pad: 1.45, thick: 0.42, fill: 3, points: 80, n0: 900, card: 1.12, gap: 0.5, toss: 1.05, share: 0.26, grow: 1.7, trunk: 0.2, stems: () => [stem(0, 0, 2, 0.25, 0.1, 0.12)] },
  mapleB: { seed: 97, bark: 'maple', leaf: 'maple', h: 6.1, low: 2.1, wide: 4.5, shape: (f) => Math.sqrt(clamp(1.02 - (f - 0.3) ** 2 * 1.9)), pads: 15, pad: 1.5, thick: 0.36, fill: 2, points: 80, n0: 840, card: 1.14, gap: 0.5, toss: 1.05, share: 0.26, grow: 1.7, trunk: 0.15, stems: () => [stem(0, 0, 2.3, -1.3, 0.4, 0.14), stem(0.22, 0.12, 2.6, 1.2, 0.7, 0.16), stem(0.05, -0.2, 2.2, 0.3, -1.4, 0.14)] },
  sakura: { seed: 77, bark: 'sakura', leaf: 'sakura', h: 7.2, low: 2.7, wide: 5.1, shape: (f) => Math.sqrt(clamp(1.02 - (f - 0.2) ** 2 * 1.5)), pads: 17, pad: 1.55, thick: 0.62, fill: 4, points: 80, n0: 900, card: 1.15, gap: 0.5, toss: 1.1, share: 0.26, grow: 1.7, trunk: 0.29, roots: 7, dense: 0.045, floor: 0.6, tilt: 0.9, stems: () => [stem(0, 0, 1.7, 0.35, -0.2, 0.16)] },
  zelkova: { seed: 31, bark: 'zelkova', leaf: 'green', h: 12.2, low: 4, wide: 5.2, shape: (f) => Math.sqrt(clamp(1.0 - (f - 0.45) ** 2 * 2.5)), pads: 22, pad: 1.95, thick: 0.95, fill: 6, points: 80, n0: 860, card: 1.6, gap: 0.65, toss: 1.1, share: 0.26, grow: 1.7, trunk: 0.31, roots: 7, dense: 0.06, tilt: 0.9, step: 0.4, reach: 0.6, stems: () => [stem(0, 0, 3, 0.1, 0.1, 0.1)] },
  pine: { seed: 13, bark: 'pine', leaf: 'pine', h: 9.4, low: 3.4, wide: 3.6, shape: (f) => mix(1.05, 0.25, f ** 1.3), pads: 11, pad: 1.35, thick: 0.3, points: 80, n0: 640, card: 0.84, gap: 0.55, trunk: 0.21, dense: 0.05, floor: 0.45, rise: 0.75, tilt: 0.35, top: 0.75, moss: 0.4, stems: () => [stem(0, 0, 8.3, 0.9, -0.5, 0.42, 22)] },
};
for (const [name, S] of Object.entries(broad)) {
  seed = S.seed * 7919; const pads = stair(S), points = pads.flatMap((q) => Array.from({ length: S.points }, () => { const b = ball(); return [q.c[0] + b[0] * q.r, q.c[1] + b[1] * q.h, q.c[2] + b[2] * q.r]; }));
  const nodes = colonise(S.stems().map((p) => ({ points: p })), points, { step: S.step ?? 0.3, reach: S.reach ?? 0.4 }); thicken(nodes, S.trunk);
  wood(name, nodes, S, S.low); foliage(name, nodes, pads, S);
}

/** Cedar: a straight pole in a dense, lumpy spire; low branches droop, high ones reach up. */
function cedar(name, S) {
  for (const lod of [0, 1]) {
    seed = S.seed; const g = empty(), t = empty(), H = S.h, tone = barkTone({ bark: 'cedar', moss: 0.7 }, H * 0.2);
    const pole = Array.from({ length: 9 }, (_, i) => [Math.sin(i * 0.8) * 0.05, H * 0.96 * (i / 8) ** 1.25 - (i ? 0 : 0.1), Math.cos(i) * 0.05]);
    tube(t, pole, (i) => H * 0.0165 * (1 - i / 8 * 0.93) * (1 + 0.55 * Math.exp(-pole[i][1] * 2.2)), lod ? 5 : 9, tone, 3);
    if (!lod) for (let k = 0; k < 12; k++) { const a = rnd(0, 6.28), y = rnd(0.12, 0.3) * H, l = rnd(0.5, 1.6); tube(t, [[0, y, 0], [Math.cos(a) * l, y - l * 0.18, Math.sin(a) * l]], (i) => (i ? 0.012 : 0.035), 3, tone); } // dead lower branches
    save(`${name}_bark${lod}`, t, 'bark');
    const lumps = Array.from({ length: 9 }, () => [rnd(0, 6.28), rnd(0, 1)]), n = lod ? S.n1 : S.n0, cells = CELL.sugi;
    for (let i = 0; i < n; i++) {
      const f = (i + R()) / n, h = 1 - (1 - f) ** 0.62, a = i * 2.39996 + rnd(-0.3, 0.3); let lump = 0; for (const [la, lf] of lumps) lump += Math.exp(-((h - lf) ** 2) * 90) * Math.cos(a - la);
      const rad = S.wide * (0.10 + 0.95 * (1 - h) ** 0.72) * smooth(-0.12, 0.12, h) * (1 + 0.22 * lump) * rnd(0.86, 1.1), y = H * (S.clear + (0.985 - S.clear) * h), inner = i % 4 === 0;
      const dir = norm([Math.cos(a), mix(-0.5, 1.5, h ** 1.1) + rnd(-0.18, 0.18), Math.sin(a)]), size = (inner ? 0.8 : 1) * (lod ? S.grow : 1) * (0.55 + rad * 0.5), root = [Math.cos(a) * rad * (inner ? 0.05 : 0.45), y, Math.sin(a) * rad * (inner ? 0.05 : 0.45)];
      const face = norm(add(add([Math.cos(a) * 0.75, 1, Math.sin(a) * 0.75], ball(), 0.95), [-Math.sin(a), 0, Math.cos(a)], rnd(-0.9, 0.9))), light = (inner ? 0.42 : 0.62) + 0.34 * h + rnd(-0.06, 0.06);
      card(g, root, dir, face, size, cells[i % 2], (p, v) => { const s = light * mix(0.42, 1, v); return [s * mix(0.9, 1, v), s, s * 0.9]; }, (p) => norm([p[0] / S.wide, 0.3 + (p[1] - y) * 0.12, p[2] / S.wide]), lod ? 0 : 0.12, 1.05);
    }
    for (const a of [0, 1.05, 2.1]) card(g, [0, H * 0.925, 0], [0, 1, 0], [Math.cos(a), 0, Math.sin(a)], H * 0.09, cells[0], () => [0.95, 1, 0.92], (p) => norm([p[0], 1, p[2]]), 0, 0.5);
    save(`${name}_leaf${lod}`, g, 'leaf');
  }
}
cedar('cedar', { seed: 5, h: 21, wide: 2.9, clear: 0.2, n0: 560, n1: 140, grow: 1.75 });
cedar('cedarB', { seed: 99, h: 14, wide: 2.5, clear: 0.09, n0: 400, n1: 105, grow: 1.75 });

/** A stand of bamboo: culms with rings, bowing at the top, leaves in the upper half. */
{
  seed = 515; const culms = Array.from({ length: 17 }, () => { const a = rnd(0, 6.28), d = Math.sqrt(R()) * 1.9; return { x: Math.cos(a) * d, z: Math.sin(a) * d, h: rnd(8.5, 12.5), lean: rnd(0.5, 1.7), to: a + rnd(-0.6, 0.6), r: rnd(0.036, 0.056), dry: R() < 0.14 }; });
  const at = (c, f) => [c.x + Math.cos(c.to) * c.lean * f ** 2.6 * 1.3, c.h * (f - 0.07 * f ** 6), c.z + Math.sin(c.to) * c.lean * f ** 2.6 * 1.3];
  for (const lod of [0, 1]) {
    const g = empty(), w = empty();
    for (const c of culms) {
      const n = lod ? 4 : 9, pts = Array.from({ length: n + 1 }, (_, i) => at(c, i / n)), green = c.dry ? [0.62, 0.5, 0.26] : [0.36, 0.5, 0.17];
      tube(w, pts, (i) => c.r * (1 - 0.75 * i / n), lod ? 3 : 6, (p) => green.map((v) => v * mix(0.55, 1, smooth(0, 5, p[1]))));
      if (!lod) for (let k = 1; k < 11; k++) { const f = k / 13, p = at(c, f), q = at(c, f + 0.0022); tube(w, [p, q], () => c.r * (1 - 0.75 * f) * 1.17, 6, () => [0.66, 0.68, 0.46]); }
    }
    save(`bamboo_bark${lod}`, w, 'bark');
    const each = lod ? 5 : 16;
    for (const c of culms) for (let k = 0; k < each; k++) {
      const f = mix(0.36, 1, (k + R()) / each), p = at(c, f), a = rnd(0, 6.28), dir = norm([Math.cos(a), rnd(-0.2, 0.55), Math.sin(a)]), size = (lod ? 2.1 : 1.35) * mix(1.1, 0.75, f) * rnd(0.85, 1.2), s = mix(0.5, 1, f) * rnd(0.88, 1);
      card(g, p, dir, norm(add([0, 1, 0], ball(), 0.8)), size, CELL.bamboo[k % 2], (_, v) => { const q = s * mix(0.7, 1, v); return c.dry ? [q, q * 0.86, q * 0.5] : [q * 0.88, q * 0.92, q * 0.75]; }, (q) => norm([q[0] / 2.5, 0.6 + (q[1] - 7) * 0.08, q[2] / 2.5]), lod ? 0 : 0.14);
    }
    save(`bamboo_leaf${lod}`, g, 'leaf');
  }
}

/** A bush: a dark leafy core with small sprays standing out of it all round, so its edge is leaves against the light. */
for (const [lod, n, size] of [[0, 150, 0.50], [1, 34, 0.84]]) {
  seed = 808; const g = empty(), w = empty();
  for (let i = 0; i < (lod ? 5 : 14); i++) { const a = i * 2.39996, h = (i % 3) * 0.12; card(g, [Math.cos(a) * 0.1, -0.05 + h, Math.sin(a) * 0.1], norm([Math.cos(a) * 0.5, 0.9, Math.sin(a) * 0.5]), norm([Math.cos(a), 0.2, Math.sin(a)]), 0.74, CELL.bush[0], (_, v) => [mix(0.22, 0.5, v), mix(0.24, 0.54, v), mix(0.2, 0.42, v)], () => norm([Math.cos(a), 0.7, Math.sin(a)]), 0); }
  for (let i = 0; i < n; i++) { const h = Math.max(0.02, (i + 0.5) / n + rnd(-0.06, 0.02)), a = i * 2.39996 + rnd(-0.2, 0.2), r = Math.sqrt(1 - h * h), lump = 0.82 + 0.18 * Math.sin(a * 3 + h * 5), out3 = [Math.cos(a) * r, h, Math.sin(a) * r], root = [out3[0] * 0.56 * lump, out3[1] * 0.50 * lump, out3[2] * 0.56 * lump], s = mix(0.62, 1.15, h) * rnd(0.82, 1.1); card(g, root, norm(add(add(out3, [0, 0.45, 0]), ball(), 0.45)), norm(add([0, 1, 0], ball(), 1.1)), size * rnd(0.8, 1.15), CELL.green[i % 2], (_, v) => [s * mix(0.6, 1.15, v), s * mix(0.62, 1.12, v), s * mix(0.5, 0.95, v)], () => norm(add(out3, [0, 0.35, 0])), lod ? 0 : 0.10); }
  tube(w, [[0, 0, 0], [0, 0.3, 0]], () => 0.04, 4, () => [0.6, 0.5, 0.4]); save(`bush_leaf${lod}`, g, 'leaf'); save(`bush_bark${lod}`, w, 'bark');
}
console.log('triangles', total);
await od.transform(reorder({ encoder: MeshoptEncoder }), quantize({ quantizePosition: 13, quantizeNormal: 8, quantizeTexcoord: 12 }));
od.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
await new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder }).write(`${out}/trees.glb`, od);
