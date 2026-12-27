// Reduces Poly Haven (CC0) rocks and plants. Usage: node tools/build-props.mjs <raw models dir> <out dir> [valley|desert]
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, EXTTextureWebP } from '@gltf-transform/extensions';
import { quantize, reorder } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const [raw, out, which = 'valley'] = process.argv.slice(2);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const od = new Document(), ob = od.createBuffer(), scene = od.createScene('props');
const webpExt = od.createExtension(EXTTextureWebP).setRequired(true); void webpExt;
/** Models whose leaves come on a black ground with no opacity picture. */
const CUT_FROM_BLACK = new Set(['wild_rooibos_bush']);
const DARKEST_LEAF = 24, BLEED = 14;
/** Makes the black ground clear, and spreads leaf colour into it so that edges do not darken when the picture shrinks. */
async function cutFromBlack(image) {
  const { data, info } = await sharp(image).removeAlpha().raw().toBuffer({ resolveWithObject: true }), { width: w, height: h } = info, n = w * h;
  const rgb = Uint8Array.from(data), alpha = new Uint8Array(n), known = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (Math.max(rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]) > DARKEST_LEAF) { alpha[i] = 255; known[i] = 1; }
  let sum = [0, 0, 0], count = 0; for (let i = 0; i < n; i++) if (known[i]) { count++; for (let c = 0; c < 3; c++) sum[c] += rgb[i * 3 + c]; }
  const mean = sum.map((v) => Math.round(v / count));
  for (let pass = 0; pass < BLEED; pass++) {
    const before = Uint8Array.from(known);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x; if (before[i]) continue;
      let r = 0, g = 0, b = 0, m = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const j = Y * w + X; if (before[j]) { r += rgb[j * 3]; g += rgb[j * 3 + 1]; b += rgb[j * 3 + 2]; m++; } }
      if (m) { rgb[i * 3] = r / m; rgb[i * 3 + 1] = g / m; rgb[i * 3 + 2] = b / m; known[i] = 1; }
    }
  }
  const out = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) { for (let c = 0; c < 3; c++) out[i * 4 + c] = known[i] ? rgb[i * 3 + c] : mean[c]; out[i * 4 + 3] = alpha[i]; }
  return sharp(out, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer();
}
// name: [triangles for lod0, triangles for lod1, texture size, parts share one origin]
const list = which === 'desert' ? { quiver_tree_01: [3200, 700, 512, true], quiver_tree_02: [3400, 800, 512], namaqualand_boulder_02: [1700, 300, 512], namaqualand_boulder_05: [900, 200, 512], wild_rooibos_bush: [520, 160, 256, true] } : { rock_moss_set_01: [1300, 260, 1024], rock_face_01: [2600, 500, 512], rock_face_02: [2600, 500, 512], namaqualand_cliff_02: [6000, 1200, 1024], shrub_02: [1500, 420, 512], fern_02: [420, 130, 512] };
for (const [name, [t0, t1, size, together]] of Object.entries(list)) {
  const d = await io.read(`${raw}/${name}/${name}.gltf`);
  const matCache = new Map();
  const nodes = d.getRoot().listNodes().filter((n) => n.getMesh()).slice(0, together ? 2 : 99);
  let part = 0;
  for (const n of nodes) {
    // Trunk and leaves of one plant keep a shared origin.
    const all = [Infinity, Infinity, Infinity, -Infinity, -Infinity], e = [];
    for (const p of n.getMesh().listPrimitives()) { const M = n.getWorldMatrix(), P = p.getAttribute('POSITION'); for (let i = 0; i < P.getCount(); i++) { P.getElement(i, e); const x = M[0] * e[0] + M[4] * e[1] + M[8] * e[2] + M[12], y = M[1] * e[0] + M[5] * e[1] + M[9] * e[2] + M[13], z = M[2] * e[0] + M[6] * e[1] + M[10] * e[2] + M[14]; all[0] = Math.min(all[0], x); all[1] = Math.min(all[1], y); all[2] = Math.min(all[2], z); all[3] = Math.max(all[3], x); all[4] = Math.max(all[4], z); } }
  for (const p of n.getMesh().listPrimitives()) {
    const sm = p.getMaterial(); const key = sm.getName();
    if (!matCache.has(key)) {
      const m = od.createMaterial(`${name}`).setAlphaMode(sm.getAlphaMode()).setDoubleSided(sm.getAlphaMode() !== 'OPAQUE').setAlphaCutoff(0.4).setMetallicFactor(0).setRoughnessFactor(0.92);
      const bt = sm.getBaseColorTexture(), nt = sm.getNormalTexture();
      const picture = CUT_FROM_BLACK.has(name) && sm.getAlphaMode() !== 'OPAQUE' ? await cutFromBlack(bt.getImage()) : bt.getImage();
      m.setBaseColorTexture(od.createTexture(`${name}_c`).setMimeType('image/webp').setImage(await sharp(picture).resize(size, size).webp({ quality: 78, alphaQuality: 80 }).toBuffer()));
      if (nt) m.setNormalTexture(od.createTexture(`${name}_n`).setMimeType('image/webp').setImage(await sharp(nt.getImage()).resize(size, size).webp({ quality: 82 }).toBuffer()));
      matCache.set(key, m);
    }
    const M = n.getWorldMatrix(), P = p.getAttribute('POSITION'), N = p.getAttribute('NORMAL'), U = p.getAttribute('TEXCOORD_0'), cnt = P.getCount();
    const pos = new Float32Array(cnt * 3), nor = new Float32Array(cnt * 3), uv = new Float32Array(cnt * 2), e = [];
    let cx = 0, cz = 0, lo = Infinity, minx = Infinity, maxx = -Infinity, minz = Infinity, maxz = -Infinity;
    for (let i = 0; i < cnt; i++) {
      P.getElement(i, e); const x = M[0] * e[0] + M[4] * e[1] + M[8] * e[2] + M[12], y = M[1] * e[0] + M[5] * e[1] + M[9] * e[2] + M[13], z = M[2] * e[0] + M[6] * e[1] + M[10] * e[2] + M[14];
      pos.set([x, y, z], i * 3); lo = Math.min(lo, y); minx = Math.min(minx, x); maxx = Math.max(maxx, x); minz = Math.min(minz, z); maxz = Math.max(maxz, z);
      N.getElement(i, e); nor.set([M[0] * e[0] + M[4] * e[1] + M[8] * e[2], M[1] * e[0] + M[5] * e[1] + M[9] * e[2], M[2] * e[0] + M[6] * e[1] + M[10] * e[2]], i * 3);
      U.getElement(i, e); uv.set(e.slice(0, 2), i * 2);
    }
    if (together) [minx, lo, minz, maxx, maxz] = all;
    cx = (minx + maxx) / 2; cz = (minz + maxz) / 2;
    for (let i = 0; i < cnt; i++) { pos[i * 3] -= cx; pos[i * 3 + 1] -= lo; pos[i * 3 + 2] -= cz; }
    const attr = new Float32Array(cnt * 2); attr.set(uv);
    const src = Uint32Array.from(p.getIndices().getArray());
    const share = nodes.length > 1 || n.getMesh().listPrimitives().length > 1;
    let kept = src;
    [t0, t1].forEach((t, lod) => {
      let r = MeshoptSimplifier.simplifyWithAttributes(src, pos, 3, attr, 2, [0.5, 0.5], null, Math.min(src.length, t * 3), 1, ['Prune'])[0];
      if (which === 'desert') { r = MeshoptSimplifier.simplify(src, pos, 3, Math.min(src.length, t * 3), 1, ['Prune', 'Permissive'])[0]; if (r.length < t * 0.6) r = kept; kept = r; }
      else if (r.length > t * 3 * 1.8) r = MeshoptSimplifier.simplifySloppy(src, pos, 3, null, t * 3, 1)[0];
      const map = new Map(), op = [], on = [], ou = [], oi = [];
      for (const i of r) { if (!map.has(i)) { map.set(i, op.length / 3); op.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); on.push(nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]); ou.push(uv[i * 2], uv[i * 2 + 1]); } oi.push(map.get(i)); }
      const acc = (type, a) => od.createAccessor().setType(type).setArray(a).setBuffer(ob);
      const prim = od.createPrimitive().setMaterial(matCache.get(key)).setIndices(acc('SCALAR', Uint16Array.from(oi))).setAttribute('POSITION', acc('VEC3', Float32Array.from(op))).setAttribute('NORMAL', acc('VEC3', Float32Array.from(on))).setAttribute('TEXCOORD_0', acc('VEC2', Float32Array.from(ou)));
      const id = `${name}${share ? '_p' + part : ''}_${lod}`;
      scene.addChild(od.createNode(id).setMesh(od.createMesh(id).addPrimitive(prim)));
      console.log(id, oi.length / 3, 'size', (maxx - minx).toFixed(2), (maxz - minz).toFixed(2));
    });
    part++;
  }
  }
}
await od.transform(reorder({ encoder: MeshoptEncoder }), quantize({ quantizePosition: 13, quantizeNormal: 8, quantizeTexcoord: 12 }));
od.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
await io.write(`${out}/${which === 'desert' ? 'desert' : 'props'}.glb`, od);
