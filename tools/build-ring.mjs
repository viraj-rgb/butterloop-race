// Makes public/assets/ring.glb for Suzaku Ring: people sculpted from distance fields, light copies of the game's own
// cars for the car park and the garages, and a helicopter. Usage: node tools/build-ring.mjs
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { quantize, reorder } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { CAR_SHAPES } from '../src/core/car-shapes.ts';
import { clamp, cone, ell, mix, sculpt, smin } from './sdf-mesh.mjs';
await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready]);

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const od = new Document(), ob = od.createBuffer(), scene = od.createScene('ring'), mat = od.createMaterial('plain');
const acc = (type, a, norm = false) => od.createAccessor().setType(type).setArray(a).setNormalized(norm).setBuffer(ob);
const u8 = (a) => Uint8Array.from(a, (v) => Math.round(clamp(v, 0, 1) * 255));

/** Adds a node with `target` triangles. `m` holds pos, nor, col (rgba), extra (4 numbers under the name `extraName`) and idx. */
function add(name, m, target, extraName, sloppy = false) {
  const n = m.pos.length / 3, attr = new Float32Array(n * 11);
  for (let i = 0; i < n; i++) { attr.set(m.nor.subarray(i * 3, i * 3 + 3), i * 11); attr.set(m.col.subarray(i * 4, i * 4 + 4), i * 11 + 3); attr.set(m.extra.subarray(i * 4, i * 4 + 4), i * 11 + 7); }
  let r = MeshoptSimplifier.simplifyWithAttributes(m.idx, m.pos, 3, attr, 11, [0.3, 0.3, 0.3, 0.4, 0.4, 0.4, 0.4, 0.3, 0.1, 0.1, 0.1], null, Math.min(m.idx.length, target * 3), 1, sloppy ? ['Prune', 'Permissive'] : ['Prune'])[0];
  if (sloppy && r.length > target * 4.5) r = MeshoptSimplifier.simplifySloppy(m.idx, m.pos, 3, null, target * 3, 1)[0];
  const map = new Map(), P = [], N = [], C = [], X = [], I = [];
  for (const i of r) { if (!map.has(i)) { map.set(i, P.length / 3); P.push(...m.pos.subarray(i * 3, i * 3 + 3)); N.push(...m.nor.subarray(i * 3, i * 3 + 3)); C.push(...m.col.subarray(i * 4, i * 4 + 4)); X.push(...m.extra.subarray(i * 4, i * 4 + 4)); } I.push(map.get(i)); }
  const prim = od.createPrimitive().setMaterial(mat).setIndices(acc('SCALAR', Uint32Array.from(I))).setAttribute('POSITION', acc('VEC3', Float32Array.from(P))).setAttribute('NORMAL', acc('VEC3', Float32Array.from(N)))
    .setAttribute('COLOR_0', acc('VEC4', u8(C), true)).setAttribute(extraName, acc('VEC4', u8(X), true));
  scene.addChild(od.createNode(name).setMesh(od.createMesh(name).addPrimitive(prim)));
  console.log(name, I.length / 3, 'triangles');
}

// People ----------------------------------------------------------------------
/** What a point is made of. Colours come later, per person: r shirt, g skin, b trousers, a hair, hat or shoes. */
const SHIRT = 0, SKIN = 1, LEGS = 2, DARK = 3;
/** Joints in metres; the person faces +z, their right hand is at -x. Arms are [elbow, wrist], legs [knee, ankle]. */
const BASE = { hip: [0, 0.94, 0], chest: [0, 1.27, 0], neck: [0, 1.46, 0.005], head: [0, 1.63, 0.03], R: [[-0.27, 1.17, -0.03], [-0.29, 0.92, 0.06]], L: [[0.27, 1.17, -0.03], [0.29, 0.92, 0.06]], RL: [[-0.11, 0.50, 0.03], [-0.13, 0.08, -0.02]], LL: [[0.11, 0.50, 0.03], [0.13, 0.08, -0.02]], wear: 'hair' };
const SIT = { hip: [0, 0.50, -0.05], chest: [0, 0.83, -0.02], neck: [0, 1.02, 0], head: [0, 1.19, 0.04], RL: [[-0.13, 0.50, 0.38], [-0.14, 0.09, 0.40]], LL: [[0.13, 0.50, 0.38], [0.14, 0.09, 0.40]] };
const POSES = {
  stand: {}, crew: { wear: 'headset', R: [[-0.27, 1.17, -0.05], [-0.13, 1.06, 0.20]], L: [[0.27, 1.17, -0.03], [0.29, 0.92, 0.06]] },
  hips: { wear: 'cap', R: [[-0.37, 1.20, -0.07], [-0.19, 1.02, 0.05]], L: [[0.37, 1.20, -0.07], [0.19, 1.02, 0.05]] },
  fold: { wear: 'long', R: [[-0.27, 1.18, 0.06], [0.08, 1.20, 0.19]], L: [[0.27, 1.18, 0.06], [-0.08, 1.24, 0.20]] },
  cheer: { wear: 'cap', R: [[-0.32, 1.62, 0.04], [-0.27, 1.90, 0.08]], L: [[0.33, 1.60, 0.02], [0.30, 1.88, 0.04]] },
  wave: { wear: 'long', R: [[-0.33, 1.56, 0.05], [-0.26, 1.84, 0.12]] },
  phone: { R: [[-0.25, 1.23, 0.12], [-0.07, 1.52, 0.27]], L: [[0.25, 1.23, 0.12], [0.07, 1.52, 0.27]], phone: [0, 1.56, 0.31] },
  lean: { wear: 'hat', hip: [0, 0.92, -0.12], chest: [0, 1.20, 0.05], neck: [0, 1.36, 0.14], head: [0, 1.51, 0.22], R: [[-0.27, 1.08, 0.22], [-0.10, 1.07, 0.42]], L: [[0.27, 1.08, 0.22], [0.10, 1.08, 0.42]] },
  walk: { RL: [[-0.10, 0.50, 0.02], [-0.10, 0.08, 0]], LL: [[0.10, 0.50, 0.02], [0.10, 0.08, 0]], R: [[-0.26, 1.17, -0.02], [-0.26, 0.93, 0.07]], L: [[0.26, 1.17, -0.02], [0.26, 0.93, 0.07]] },
  sit: { ...SIT, R: [[-0.27, 0.77, 0.04], [-0.14, 0.62, 0.28]], L: [[0.27, 0.77, 0.04], [0.14, 0.62, 0.28]] },
  clap: { ...SIT, wear: 'cap', R: [[-0.27, 0.82, 0.08], [-0.05, 1.00, 0.28]], L: [[0.27, 0.82, 0.08], [0.05, 1.00, 0.28]] },
  sitarms: { ...SIT, wear: 'long', R: [[-0.31, 1.16, 0.03], [-0.24, 1.44, 0.07]], L: [[0.31, 1.14, 0.03], [0.27, 1.42, 0.05]] },
  sitphone: { ...SIT, R: [[-0.25, 0.80, 0.11], [-0.07, 1.08, 0.27]], L: [[0.25, 0.80, 0.11], [0.07, 1.08, 0.27]], phone: [0, 1.12, 0.31] },
  crouch: { wear: 'helmet', hip: [0, 0.48, -0.10], chest: [0, 0.80, 0.06], neck: [0, 0.98, 0.15], head: [0, 1.13, 0.22], RL: [[-0.16, 0.50, 0.32], [-0.15, 0.08, 0.20]], LL: [[0.14, 0.12, 0.18], [0.15, 0.08, -0.26]], R: [[-0.27, 0.74, 0.28], [-0.10, 0.62, 0.50]], L: [[0.27, 0.74, 0.28], [0.10, 0.60, 0.50]] },
  hold: { wear: 'helmet', R: [[-0.29, 1.12, 0.10], [-0.24, 0.98, 0.34]], L: [[0.29, 1.12, 0.10], [0.24, 0.98, 0.34]] },
  flag: { wear: 'cap', R: [[-0.36, 1.33, 0.14], [-0.42, 1.38, 0.38]], L: [[0.27, 1.17, -0.03], [0.24, 0.94, 0.10]] },
  umbrella: { wear: 'long', R: [[-0.25, 1.18, 0.10], [-0.10, 1.34, 0.22]], umbrella: [-0.08, 2.02, 0.12] },
};
const D3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
function person(spec) {
  const p = { ...BASE, ...spec }, add3 = (a, b) => a.map((v, i) => v + b[i]), up = [p.neck[0] - p.hip[0], p.neck[1] - p.hip[1], p.neck[2] - p.hip[2]], ul = Math.hypot(...up), tilt = Math.atan2(up[2], up[1]);
  const sh = (s) => { const y = p.neck[1] - 0.055 * Math.cos(tilt), z = p.neck[2] - 0.055 * Math.sin(tilt); return [s * 0.175, y, z]; }, hj = (s) => [s * 0.085, p.hip[1] - 0.03, p.hip[2]];
  const SR = sh(-1), SL = sh(1), HR = hj(-1), HL = hj(1), [hx, hy, hz] = p.head, hand = (el, wr) => { const l = D3(el, wr) || 1; return wr.map((v, i) => v + ((v - el[i]) / l) * 0.085); };
  const handR = hand(...p.R), handL = hand(...p.L), foot = (a) => [a[0] * 1.08, a[1] - 0.035, a[2] + 0.15], toeR = foot(p.RL[1]), toeL = foot(p.LL[1]);
  let what = 0;
  const parts = (x, y, z) => {
    const torso = smin(smin(cone(x * 0.78, y, z, [0, p.hip[1] + 0.06, p.hip[2]], [0, p.chest[1] - 0.02, p.chest[2]], 0.112, 0.128), cone(x * 0.72, y, z, [0, p.chest[1] - 0.02, p.chest[2]], [0, SR[1] - 0.035, SR[2]], 0.128, 0.098), 0.05), cone(x, y, z, SR, SL, 0.052, 0.052), 0.07);
    const sleeve = Math.min(cone(x, y, z, SR, p.R[0], 0.060, 0.050), cone(x, y, z, SL, p.L[0], 0.060, 0.050)), shirt = smin(torso, sleeve, 0.045);
    const arms = Math.min(cone(x, y, z, p.R[0], p.R[1], 0.043, 0.031), cone(x, y, z, p.L[0], p.L[1], 0.043, 0.031)), hands = Math.min(cone(x, y, z, p.R[1], handR, 0.034, 0.036), cone(x, y, z, p.L[1], handL, 0.034, 0.036));
    const face = smin(ell(x, y, z, hx, hy, hz, 0.079, 0.112, 0.094), ell(x, y, z, hx, hy - 0.055, hz + 0.028, 0.055, 0.065, 0.062), 0.03), neck = cone(x, y, z, [0, p.neck[1] - 0.04, p.neck[2] - 0.01], [hx, hy - 0.06, hz - 0.015], 0.055, 0.050);
    const seat = cone(x * 0.80, y, z, [-0.02, p.hip[1], p.hip[2]], [0.02, p.hip[1], p.hip[2]], 0.118, 0.118), thigh = Math.min(cone(x, y, z, HR, p.RL[0], 0.088, 0.060), cone(x, y, z, HL, p.LL[0], 0.088, 0.060)), shin = Math.min(cone(x, y, z, p.RL[0], p.RL[1], 0.060, 0.047), cone(x, y, z, p.LL[0], p.LL[1], 0.060, 0.047));
    const legs = smin(smin(seat, thigh, 0.05), shin, 0.03), shoes = Math.max(Math.min(cone(x, y, z, p.RL[1], toeR, 0.052, 0.040), cone(x, y, z, p.LL[1], toeL, 0.052, 0.040)), -y);
    let hat = ell(x, y, z, hx, hy + 0.028, hz - 0.018, 0.092, 0.108, 0.106); hat = Math.max(hat, -(y - hy) * 0.8 + (z - hz) * 0.62 - 0.028);
    if (p.wear === 'long') hat = smin(hat, cone(x, y, z, [hx, hy + 0.02, hz - 0.06], [hx, hy - 0.17, hz - 0.075], 0.078, 0.052), 0.05);
    if (p.wear === 'cap') hat = Math.min(Math.max(ell(x, y, z, hx, hy + 0.035, hz - 0.004, 0.096, 0.104, 0.112), hy + 0.025 - y), Math.max(ell(x, y, z, hx, hy + 0.040, hz + 0.095, 0.078, 0.014, 0.095)));
    if (p.wear === 'hat') hat = Math.min(Math.max(ell(x, y, z, hx, hy + 0.040, hz, 0.102, 0.108, 0.114), hy + 0.03 - y), ell(x, y, z, hx, hy + 0.036, hz, 0.175, 0.018, 0.182));
    if (p.wear === 'helmet') hat = Math.max(ell(x, y, z, hx, hy + 0.012, hz - 0.004, 0.122, 0.140, 0.136), -ell(x, y, z, hx, hy - 0.005, hz + 0.125, 0.085, 0.048, 0.07));
    if (p.wear === 'headset') hat = Math.min(hat, ell(x, y, z, hx - 0.092, hy - 0.005, hz, 0.026, 0.045, 0.040), ell(x, y, z, hx + 0.092, hy - 0.005, hz, 0.026, 0.045, 0.040));
    const list = [[shirt, SHIRT, 0], [Math.min(face, neck), SKIN, 0], [arms, SKIN, 1], [hands, SKIN, 0], [legs, LEGS, 0], [shoes, DARK, 0], [hat, DARK, 0]];
    if (p.phone) { const q = p.phone; list.push([Math.max(Math.abs(x - q[0]) - 0.075, Math.abs(y - q[1]) - 0.038, Math.abs(z - q[2]) - 0.012), DARK, 0]); }
    if (p.umbrella) { const [ux, uy, uz] = p.umbrella; list.push([cone(x, y, z, [ux - 0.02, 1.28, uz + 0.08], [ux, uy, uz], 0.012, 0.012), DARK, 0], [Math.max(Math.abs(ell(x, y, z, ux, uy - 0.20, uz, 0.56, 0.24, 0.56)) - 0.014, uy - 0.20 - y), LEGS, 0]); }
    return list;
  };
  const S = 3; // the sculptor only looks at x >= 0
  const field = (X, y, z) => { let d = 1e9; for (const [v, id, sl] of parts(X - S, y, z)) if (v < d) { d = v; what = id * 2 + sl; } return d; };
  const tall = p.umbrella ? 2.1 : Math.max(hy + 0.2, handR[1] + 0.08, handL[1] + 0.08), wide = p.umbrella ? 0.66 : 0.52;
  const w = (a, b, q) => { const l = D3(a, b), t = clamp(((q[0] - a[0]) * (b[0] - a[0]) + (q[1] - a[1]) * (b[1] - a[1]) + (q[2] - a[2]) * (b[2] - a[2])) / (l * l), 0, 1); return [Math.hypot(q[0] - mix(a[0], b[0], t), q[1] - mix(a[1], b[1], t), q[2] - mix(a[2], b[2], t)), t * l]; };
  const rig = [], paint = (P, n, ao) => {
    const q = [P[0] - S, P[1], P[2]], c = [0, 0, 0, 0], id = what; c[id >> 1] = 0.30 + 0.70 * ao;
    const arm = (sho, [el, wr], ha) => { const a = w(sho, el, q), b = w(el, wr, q), h = w(wr, ha, q), near = Math.min(a[0], b[0], h[0]); if (near > 0.075) return 0; return b[0] < a[0] || h[0] < a[0] ? 1 : clamp((a[1] - 0.02) / 0.10, 0, 1); };
    const leg = clamp((HR[1] + 0.02 - q[1]) / 0.12, 0, 1) * (q[0] < 0 ? -0.5 : 0.5);
    rig.push(arm(SR, p.R, handR), arm(SL, p.L, handL), (id >> 1) === LEGS || (id >> 1) === DARK && q[1] < 0.3 ? 0.5 + leg : 0.5, id & 1); return c;
  };
  const m = sculpt(field, [S - wide, -0.03, -0.62], [S + wide, tall, 0.72], 0.0215, paint, 0.22);
  for (let i = 0; i < m.pos.length; i += 3) m.pos[i] -= S;
  return { ...m, extra: Float32Array.from(rig) };
}
for (const [name, spec] of Object.entries(POSES)) { const m = person(spec), more = spec.umbrella ? 1.35 : 1; add(`${name}_0`, m, Math.round(560 * more), '_RIG'); add(`${name}_1`, m, Math.round(130 * more), '_RIG', true); }

// Cars ------------------------------------------------------------------------
/** Vertex colour, and in _LOOK: how much of it is paint, roughness, metal, accent colour. */
async function car(id, level) {
  const d = await io.read(`public/assets/cars/${id}.glb`), S = CAR_SHAPES[id], pos = [], nor = [], col = [], extra = [], idx = [], e = [], nodes = new Map(d.getRoot().listNodes().map((n) => [n.getName(), n]));
  const take = (name, M, flip) => {
    const node = nodes.get(name); if (!node) return false; const W = node.getWorldMatrix();
    for (const p of node.getMesh().listPrimitives()) {
      const P = p.getAttribute('POSITION'), N = p.getAttribute('NORMAL'), C = p.getAttribute('COLOR_0'), K = p.getAttribute('_MAT'), I = p.getIndices(), base = pos.length / 3;
      for (let i = 0; i < P.getCount(); i++) {
        P.getElement(i, e); const w = [W[0] * e[0] + W[4] * e[1] + W[8] * e[2] + W[12], W[1] * e[0] + W[5] * e[1] + W[9] * e[2] + W[13], W[2] * e[0] + W[6] * e[1] + W[10] * e[2] + W[14]]; pos.push(w[0] * flip + M[0], w[1] + M[1], w[2] * flip + M[2]);
        N.getElement(i, e); const v = [W[0] * e[0] + W[4] * e[1] + W[8] * e[2], W[1] * e[0] + W[5] * e[1] + W[9] * e[2], W[2] * e[0] + W[6] * e[1] + W[10] * e[2]], l = Math.hypot(...v) || 1; nor.push((v[0] / l) * flip, v[1] / l, (v[2] / l) * flip);
        C.getElement(i, e); const c = e.slice(0, 3); K.getElement(i, e); const kind = Math.round(e[0] * 8), glass = name.startsWith('glass');
        col.push(...(glass ? [0.02, 0.026, 0.03] : kind === 3 ? [0.55, 0.55, 0.52] : kind === 4 ? [0.22, 0.012, 0.008] : kind === 7 ? c.map((v2) => v2 * 0.03 + 0.01) : c), 1); extra.push(!glass && kind === 1 ? 1 : 0, glass ? 0.06 : kind === 1 ? 0.28 : e[1], glass ? 0.3 : kind === 1 ? 0.15 : e[2], !glass && kind === 2 ? 1 : 0);
      }
      for (let i = 0; i < I.getCount(); i++) idx.push(base + I.getScalar(i));
    }
    return true;
  };
  take(`body${level}`, [0, 0, 0], 1); take('glass1', [0, 0, 0], 1) || take('glass0', [0, 0, 0], 1);
  for (const [end, z, x, y, r] of [['', -S.frontAxle, S.trackFront, S.radiusFront, ''], ['r', S.rearAxle, S.trackRear, S.radiusRear, 'r']]) for (const s of [-1, 1]) for (const part of ['rim2', 'tyre2']) { void end; take(r + part, [s * x, y, z], s) || take(part, [s * x, y, z], s); }
  // The cars face -z; at the ring everything faces +z.
  for (let i = 0; i < pos.length; i += 3) { pos[i] = -pos[i]; pos[i + 2] = -pos[i + 2]; nor[i] = -nor[i]; nor[i + 2] = -nor[i + 2]; }
  const all = { pos: Float32Array.from(pos), nor: Float32Array.from(nor), col: Float32Array.from(col), extra: Float32Array.from(extra), idx: Uint32Array.from(idx) };
  // Corners split only by their normals or colours are welded first, or nothing can be collapsed.
  return all;
}
for (const id of ['hatch', 'coupe', 'vintage', 'drift', 'rally', 'sports']) { const m = await car(id, 2); add(`park_${id}_0`, m, 2300, '_LOOK', true); add(`park_${id}_1`, m, 380, '_LOOK', true); }
for (const id of ['formula', 'fv10', 'fground']) { const m = await car(id, 2); add(`open_${id}_0`, m, 5200, '_LOOK', true); add(`open_${id}_1`, m, 700, '_LOOK', true); }

// Helicopter ------------------------------------------------------------------
{
  const field = (x, y, z) => {
    const cabin = smin(ell(x, y, z, 0, 1.55, 0.7, 0.82, 0.92, 1.9), ell(x, y, z, 0, 2.05, -0.7, 0.62, 0.55, 1.5), 0.5), boom = cone(x, y, z, [0, 1.95, -1.6], [0, 2.25, -6.1], 0.36, 0.13), mast = cone(x, y, z, [0, 2.4, -0.2], [0, 3.05, -0.2], 0.16, 0.09);
    const fin = Math.max(ell(x, y, z, 0, 2.75, -6.35, 0.06, 0.95, 0.42, 0.35), -9), plane = ell(x, y, z, 0, 2.2, -5.2, 1.05, 0.045, 0.26), skid = cone(x, y, z, [0.95, 0.12, 1.75], [0.95, 0.12, -1.35], 0.05, 0.05), nose = cone(x, y, z, [0.95, 0.12, 1.75], [0.93, 0.32, 2.15], 0.05, 0.045);
    const legs = Math.min(cone(x, y, z, [0.95, 0.12, 1.0], [0.5, 0.85, 0.8], 0.045, 0.05), cone(x, y, z, [0.95, 0.12, -0.7], [0.5, 0.95, -0.6], 0.045, 0.05)), pod = ell(x, y, z, 0, 0.72, 1.95, 0.24, 0.24, 0.24);
    return Math.min(smin(smin(smin(cabin, boom, 0.6), mast, 0.2), smin(fin, plane, 0.1), 0.12), skid, nose, legs, pod);
  };
  const extra = [], m = sculpt(field, [0, 0, -7.2], [1.3, 3.8, 3.0], 0.062, (p, n, ao) => {
    const [x, y, z] = p, pane = z > 0.15 && y > 1.32 && y < 2.32 && !(Math.abs(z - 0.95) < 0.05 && x > 0.3) && !(x < 0.04 && y < 1.9) && z < 2.75 && y > 1.32 + Math.max(0, 0.9 - z) * 0.35, pod = Math.hypot(x, y - 0.72, z - 1.95) < 0.29, thin = y < 0.8, stripe = !thin && Math.abs(y - 1.18 - Math.max(0, -z) * 0.24) < 0.13;
    const c = pane ? [0.014, 0.018, 0.022] : pod || thin ? [0.03, 0.03, 0.034] : stripe ? [0.72, 0.03, 0.02] : [0.62, 0.64, 0.66], s = 0.45 + 0.55 * ao; extra.push(0, pane ? 0.06 : 0.35, 0.1, 0); return [...c.map((v) => v * s), 1];
  }, 0.9);
  // The left half is a mirror image.
  const v = m.pos.length / 3, I = [...m.idx]; for (let t = 0; t < m.idx.length; t += 3) I.push(m.idx[t] + v, m.idx[t + 2] + v, m.idx[t + 1] + v);
  const twice = (a, w, flip) => { const o = new Float32Array(a.length * 2); o.set(a); for (let i = 0; i < a.length; i++) o[a.length + i] = flip && i % w === 0 ? -a[i] : a[i]; return o; };
  add('heli_0', { pos: twice(m.pos, 3, true), nor: twice(m.nor, 3, true), col: twice(m.col, 4), extra: twice(Float32Array.from(extra), 4), idx: Uint32Array.from(I) }, 3200, '_LOOK');
}

await od.transform(reorder({ encoder: MeshoptEncoder }), quantize({ quantizePosition: 13, quantizeNormal: 8, pattern: /^(POSITION|NORMAL)$/ }));
od.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
await io.write('public/assets/ring.glb', od);
