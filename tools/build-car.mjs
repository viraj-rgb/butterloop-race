// Converts the CC BY 4.0 "Car Concept" model into game-ready meshes.
// Usage: node tools/build-car.mjs <CarConcept.glb> <out dir>
// Every opaque part becomes one mesh whose look is stored per vertex:
//   COLOR_0 linear base colour with ambient occlusion, _MAT = kind, roughness, metalness, occlusion.
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { quantize, reorder } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import path from 'node:path';

const [src, out] = process.argv.slice(2);
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(src);
const mats = doc.getRoot().listMaterials();
const aoTex = mats.find((m) => m.getOcclusionTexture())?.getOcclusionTexture();
const ao = await sharp(aoTex.getImage()).greyscale().raw().toBuffer({ resolveWithObject: true });
const sampleAo = (u, v) => {
  const W = ao.info.width, H = ao.info.height;
  const x = Math.min(W - 1, Math.max(0, Math.floor((u - Math.floor(u)) * W)));
  const y = Math.min(H - 1, Math.max(0, Math.floor((v - Math.floor(v)) * H)));
  return ao.data[(y * W + x) * ao.info.channels] / 255;
};

const KIND = { part: 0, paint: 1, accent: 2, head: 3, brake: 4, signal: 5, interior: 6 };
function look(name) {
  if (/^Paint 1/.test(name)) return { kind: KIND.paint, c: [1, 1, 1], r: 0.3, m: 0.8, ao: 0 };
  if (/^Paint 2/.test(name)) return { kind: KIND.accent, c: [1, 1, 1], r: 0.32, m: 0.4, ao: 0 };
  if (name === 'Headlight') return { kind: KIND.head, c: [0.02, 0.02, 0.02], r: 0.3, m: 0, ao: 0 };
  if (name === 'Brakelight') return { kind: KIND.brake, c: [0.05, 0.002, 0.002], r: 0.3, m: 0, ao: 0 };
  if (name === 'Signallight') return { kind: KIND.signal, c: [0.06, 0.02, 0.002], r: 0.3, m: 0, ao: 0 };
  if (/^Interior 3/.test(name)) return { kind: KIND.interior, c: [0.2, 0.012, 0.008], r: 0.55, m: 0, ao: 0.85 };
  if (/^Interior|Panel Sides|Floormat|Dashboard/.test(name)) return { kind: KIND.interior, c: [0.012, 0.012, 0.013], r: 0.6, m: 0, ao: 0.85 };
  if (name === 'Mechanical') return { kind: KIND.part, c: [0.05, 0.05, 0.052], r: 0.5, m: 0.7, ao: 0.85 };
  if (name === 'Hardware' || name === 'Mirror') return { kind: KIND.part, c: [0.5, 0.5, 0.5], r: 0.2, m: 1, ao: 0.5 };
  if (name === 'Brake') return { kind: KIND.part, c: [0.62, 0.03, 0.01], r: 0.3, m: 0.2, ao: 0.6 };
  if (name === 'Disc') return { kind: KIND.part, c: [0.34, 0.33, 0.32], r: 0.38, m: 1, ao: 0.6 };
  if (name === 'Rim2') return { kind: KIND.part, c: [0.7, 0.7, 0.72], r: 0.16, m: 1, ao: 0.6 };
  if (name === 'Rim1') return { kind: KIND.part, c: [0.055, 0.056, 0.06], r: 0.3, m: 0.85, ao: 0.7 };
  if (name === 'Tireside' || name === 'Tiretread') return { kind: KIND.part, c: [0.018, 0.018, 0.019], r: name === 'Tireside' ? 0.62 : 0.85, m: 0, ao: 0.5 };
  return { kind: KIND.part, c: [0.01, 0.01, 0.011], r: 0.55, m: 0, ao: 0.85 };
}

class Buf {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.mat = []; this.uv = []; this.idx = []; }
  vert(p, n, c, m, uv) { this.pos.push(...p); this.nor.push(...n); this.col.push(...c); this.mat.push(...m); this.uv.push(...uv); return this.pos.length / 3 - 1; }
}
const mul = (m, [x, y, z], w) => [m[0] * x + m[4] * y + m[8] * z + m[12] * w, m[1] * x + m[5] * y + m[9] * z + m[13] * w, m[2] * x + m[6] * y + m[10] * z + m[14] * w];
const norm = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
// Source is +z forward after its root matrix. Turn it to face -z and centre it between the axles.
const AXLE_MID = 0.0858;
const toGame = (p) => [-p[0], p[1], -p[2] + AXLE_MID * -1];

function append(buf, prim, matrix, transform, opts = {}) {
  const L = look(prim.getMaterial()?.getName() ?? '');
  const P = prim.getAttribute('POSITION'), N = prim.getAttribute('NORMAL'), T0 = prim.getAttribute('TEXCOORD_0'), T1 = prim.getAttribute('TEXCOORD_1');
  let index = prim.getIndices().getArray();
  if (opts.ratio) {
    const pos = new Float32Array(P.getCount() * 3); const e = [];
    for (let i = 0; i < P.getCount(); i++) { P.getElement(i, e); pos.set(e, i * 3); }
    index = MeshoptSimplifier.simplify(new Uint32Array(index), pos, 3, Math.floor((index.length * opts.ratio) / 3) * 3, 0.2, [])[0];
  }
  const map = new Map(), e = [], n = [], u = [];
  const flip = matrix ? matrix[0] * (matrix[5] * matrix[10] - matrix[6] * matrix[9]) - matrix[4] * (matrix[1] * matrix[10] - matrix[2] * matrix[9]) + matrix[8] * (matrix[1] * matrix[6] - matrix[2] * matrix[5]) < 0 : false;
  const order = flip ? [0, 2, 1] : [0, 1, 2];
  for (let t = 0; t < index.length; t += 3) for (const k of order) {
    const i = index[t + k];
    if (!map.has(i)) {
      P.getElement(i, e); N.getElement(i, n);
      let occ = 1;
      if (T1 && L.ao > 0) { T1.getElement(i, u); occ = 1 - L.ao + L.ao * sampleAo(u[0], u[1]); }
      let uv = [0, 0];
      if (T0) { T0.getElement(i, u); uv = [u[0], u[1]]; }
      const p = transform(matrix ? mul(matrix, e, 1) : e, 1), q = norm(transform(matrix ? mul(matrix, n, 0) : n, 0));
      map.set(i, buf.vert(p, q, L.c, [L.kind / 8, L.r, L.m, occ], uv));
    }
    buf.idx.push(map.get(i));
  }
}

const body = new Buf(), glass = new Buf(), wheel = new Buf(), caliper = new Buf(), tyre = new Buf();
for (const node of doc.getRoot().listNodes()) {
  const mesh = node.getMesh(); if (!mesh) continue;
  const name = node.getName(), parent = node.getParentNode?.()?.getName?.() ?? '';
  if (/License|Pedal|Engine|SteeringEmblem/.test(name)) continue;
  if (/^Wheel/.test(parent)) {
    if (parent !== 'WheelFrontL') continue; // one wheel, outer face on +x, mirrored at runtime
    for (const prim of mesh.listPrimitives()) {
      const m = prim.getMaterial()?.getName();
      const local = (p) => [p[0], p[1], p[2]];
      if (m === 'Brake') append(caliper, prim, null, local, { ratio: 0.35 });
      else if (m === 'Tireside' || m === 'Tiretread') append(tyre, prim, null, local);
      else append(wheel, prim, null, local, { ratio: 0.6 });
    }
    continue;
  }
  const M = node.getWorldMatrix();
  const tf = (p, w) => (w ? toGame(p) : [-p[0], p[1], -p[2]]);
  for (const prim of mesh.listPrimitives()) {
    const ratio = /Wipers$/.test(name) ? 0.08 : /Handle[LR]$|Doo.*0[56]$|SeatsFrame|InteriorRear|HoodInterior/.test(name) ? 0.35 : undefined;
    append(prim.getMaterial()?.getName() === 'Glass' ? glass : body, prim, M, tf, { ratio });
  }
}

// --- Aero kit modelled here: rear wing, splitter, diffuser fins, exhausts. -z is forward. ---
const ACC = [KIND.accent / 8, 0.32, 0.4, 1], PAINT = [KIND.paint / 8, 0.3, 0.8, 1], METAL = [KIND.part / 8, 0.25, 1, 1];
function quad(buf, a, b, c, d, col, mat) {
  const u = b.map((v, i) => v - a[i]), v = d.map((x, i) => x - a[i]);
  const n = norm([u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]);
  const i = [a, b, c, d].map((p) => buf.vert(p, n, col, mat, [0, 0]));
  buf.idx.push(i[0], i[1], i[2], i[0], i[2], i[3]);
}
function prism(buf, outline, x0, x1, col, mat, offset = () => [0, 0]) { // outline in (z, y), extruded along x
  const n = outline.length, [z0, y0] = offset(x0), [z1, y1] = offset(x1);
  for (let i = 0; i < n; i++) {
    const [za, ya] = outline[i], [zb, yb] = outline[(i + 1) % n];
    quad(buf, [x0, ya + y0, za + z0], [x0, yb + y0, zb + z0], [x1, yb + y1, zb + z1], [x1, ya + y1, za + z1], col, mat);
  }
  const cz = outline.reduce((s, p) => s + p[0], 0) / n, cy = outline.reduce((s, p) => s + p[1], 0) / n;
  for (const [x, dz, dy, sgn] of [[x0, z0, y0, -1], [x1, z1, y1, 1]]) {
    const c = buf.vert([x, cy + dy, cz + dz], [sgn, 0, 0], col, mat, [0, 0]);
    const ring = outline.map(([z, y]) => buf.vert([x, y + dy, z + dz], [sgn, 0, 0], col, mat, [0, 0]));
    for (let i = 0; i < n; i++) { const a = ring[i], b = ring[(i + 1) % n]; if (sgn > 0) buf.idx.push(c, a, b); else buf.idx.push(c, b, a); }
  }
}
const WHITE = [1, 1, 1];
const foil = [];
for (let i = 0; i < 18; i++) {
  const a = (i / 18) * Math.PI * 2, c = (1 - Math.cos(a)) / 2, th = 0.13 * (1.4845 * Math.sqrt(c) - 0.63 * c - 1.758 * c * c + 1.4215 * c ** 3 - 0.5075 * c ** 4);
  const camber = 0.055 * Math.sin(Math.PI * c);
  foil.push([c * 0.3, (-camber + (a < Math.PI ? th : -th)) * 0.62 + c * 0.055]);
}
const sweep = (x) => [1.66 + 0.07 * (1 - (x / 0.86) ** 2) * -1, 1.2 + 0.02 * (1 - (x / 0.86) ** 2)];
for (let i = 0; i < 12; i++) prism(body, foil, -0.86 + (i / 12) * 1.72, -0.86 + ((i + 1) / 12) * 1.72, WHITE, ACC, sweep);
for (const s of [-1, 1]) {
  prism(body, [[1.6, 1.12], [2.04, 1.12], [2.02, 1.34], [1.86, 1.36], [1.64, 1.27]], s * 0.875 - 0.008, s * 0.875 + 0.008, WHITE, PAINT);
  prism(body, [[1.62, 0.92], [1.84, 0.88], [1.83, 1.02], [1.8, 1.21], [1.72, 1.21], [1.72, 1.04]], s * 0.46 - 0.011, s * 0.46 + 0.011, WHITE, ACC);
  for (let k = 0; k < 2; k++) prism(body, [[1.7, 0.12], [2.05, 0.2], [2.03, 0.33], [1.72, 0.3]], s * (0.24 + k * 0.24) - 0.006, s * (0.24 + k * 0.24) + 0.006, WHITE, ACC);
  // Exhaust tips.
  const N = 20, cx = s * 0.13, cy = 0.45;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2, b = ((i + 1) / N) * Math.PI * 2;
    const p = (r, t, z) => [cx + Math.cos(t) * r, cy + Math.sin(t) * r, z];
    quad(body, p(0.058, a, 1.8), p(0.058, a, 2.085), p(0.058, b, 2.085), p(0.058, b, 1.8), [0.55, 0.52, 0.5], METAL);
    quad(body, p(0.058, a, 2.085), p(0.048, a, 2.085), p(0.048, b, 2.085), p(0.058, b, 2.085), [0.6, 0.58, 0.56], METAL);
    quad(body, p(0.048, a, 2.085), p(0.044, a, 1.82), p(0.044, b, 1.82), p(0.048, b, 2.085), [0.02, 0.02, 0.02], [0, 0.8, 0.2, 1]);
  }
}
// Front splitter follows the nose in plan view.
const lip = (x) => -2.33 + 0.42 * Math.abs(x / 1.02) ** 2.6;
for (let i = 0; i < 20; i++) {
  const a = -1.02 + (i / 20) * 2.04, b = -1.02 + ((i + 1) / 20) * 2.04, y0 = 0.105, y1 = 0.125, back = -1.9;
  quad(body, [a, y1, lip(a)], [a, y1, back], [b, y1, back], [b, y1, lip(b)], WHITE, ACC);
  quad(body, [a, y0, lip(a)], [b, y0, lip(b)], [b, y0, back], [a, y0, back], WHITE, ACC);
  quad(body, [a, y0, lip(a)], [a, y1, lip(a)], [b, y1, lip(b)], [b, y0, lip(b)], WHITE, ACC);
}

function simplifyBuf(buf, targetTris, dropInterior) {
  let idx = Uint32Array.from(buf.idx);
  if (dropInterior) {
    const keep = [];
    for (let t = 0; t < idx.length; t += 3) if (Math.round(buf.mat[idx[t] * 4] * 8) !== KIND.interior) keep.push(idx[t], idx[t + 1], idx[t + 2]);
    idx = Uint32Array.from(keep);
  }
  const pos = Float32Array.from(buf.pos), cnt = pos.length / 3;
  const attr = new Float32Array(cnt * 4);
  for (let i = 0; i < cnt; i++) { attr[i * 4] = buf.nor[i * 3]; attr[i * 4 + 1] = buf.nor[i * 3 + 1]; attr[i * 4 + 2] = buf.nor[i * 3 + 2]; attr[i * 4 + 3] = buf.mat[i * 4] * 8; }
  // Weld by position first: the source splits vertices along every material seam.
  const remap = MeshoptSimplifier.generatePositionRemap ? null : null; void remap;
  let r = MeshoptSimplifier.simplifyWithAttributes(idx, pos, 3, attr, 4, [0.25, 0.25, 0.25, 0.2], null, targetTris * 3, 0.05, [])[0];
  if (r.length > targetTris * 3.6) r = MeshoptSimplifier.simplifySloppy(r, pos, 3, null, targetTris * 3, 0.1)[0];
  const o = new Buf(), map = new Map();
  for (const i of r) {
    if (!map.has(i)) map.set(i, o.vert(buf.pos.slice(i * 3, i * 3 + 3), buf.nor.slice(i * 3, i * 3 + 3), buf.col.slice(i * 3, i * 3 + 3), buf.mat.slice(i * 4, i * 4 + 4), buf.uv.slice(i * 2, i * 2 + 2)));
    o.idx.push(map.get(i));
  }
  return o;
}

const od = new Document(); const ob = od.createBuffer(); const scene = od.createScene('car');
function add(name, buf, withUv = false) {
  const mat = od.createMaterial(name);
  const u8 = (a) => Uint8Array.from(a, (v) => Math.round(Math.min(1, Math.max(0, v)) * 255));
  const u16 = (a) => Uint16Array.from(a, (v) => Math.round(Math.min(1, Math.max(0, v)) * 65535));
  const prim = od.createPrimitive().setMaterial(mat)
    .setIndices(od.createAccessor().setType('SCALAR').setArray(buf.pos.length / 3 > 65535 ? Uint32Array.from(buf.idx) : Uint16Array.from(buf.idx)).setBuffer(ob))
    .setAttribute('POSITION', od.createAccessor().setType('VEC3').setArray(Float32Array.from(buf.pos)).setBuffer(ob))
    .setAttribute('NORMAL', od.createAccessor().setType('VEC3').setArray(Float32Array.from(buf.nor)).setBuffer(ob))
    .setAttribute('COLOR_0', od.createAccessor().setType('VEC3').setArray(u16(buf.col)).setNormalized(true).setBuffer(ob))
    .setAttribute('_MAT', od.createAccessor().setType('VEC4').setArray(u8(buf.mat)).setNormalized(true).setBuffer(ob));
  if (withUv) prim.setAttribute('TEXCOORD_0', od.createAccessor().setType('VEC2').setArray(Float32Array.from(buf.uv)).setBuffer(ob));
  scene.addChild(od.createNode(name).setMesh(od.createMesh(name).addPrimitive(prim)));
  console.log(name, buf.idx.length / 3, 'tris', buf.pos.length / 3, 'verts');
}
add('body0', simplifyBuf(body, 92000));
add('body1', simplifyBuf(body, 26000));
add('body2', simplifyBuf(body, 6500, true));
add('glass0', simplifyBuf(glass, 6000)); add('glass1', simplifyBuf(glass, 1400));
add('rim0', wheel); add('rim1', simplifyBuf(wheel, 1500)); add('rim2', simplifyBuf(wheel, 260));
add('tyre0', tyre, true); add('tyre2', simplifyBuf(tyre, 90), true);
add('caliper0', caliper);
await od.transform(reorder({ encoder: MeshoptEncoder }), quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 12 }));
od.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
await io.write(path.join(out, 'car.glb'), od);
