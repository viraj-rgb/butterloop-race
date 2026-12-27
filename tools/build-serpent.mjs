// Sculpts the living dragon's head, jaw and legs (own work). Body, mane and whiskers are made by the game itself.
// Usage: node tools/build-serpent.mjs <out dir> [cell size, metres]
// Axes: x right, y up, +z out of the snout. The origin of the head is where it joins the neck; the legs hang down -y from their joint and bend towards +z.
import { cone, clamp, ell, hex, mix, sculpt, smax, smin, tube, tubeD, writeGlb } from './sdf-mesh.mjs';
const out = process.argv[2], H = +(process.argv[3] ?? 0.05);

const JADE = hex('#1f7a5f'), DEEP = hex('#0c3a3a'), GOLD = hex('#d8a23c'), HORN = hex('#e2c68a'), IVORY = hex('#f3ead2'), MOUTH = hex('#8a1a1c'), CRIMSON = hex('#a31a12'), CREAM = hex('#dcc48a'), CLAW = hex('#2a221c');
/** Alpha tells the shader what it is: 1 scaly hide, 0.5 wet flesh, 0 horn, bone and hair. */
const HIDE = 1, FLESH = 0.5, BONE = 0;
let part = 0; // set by the fields: 0 hide, 1 gold, 2 ivory, 3 mouth, 4 horn, 5 tuft, 6 claw, 7 tongue
const joiner = () => { let best = 1e9; return { add(d, k, p) { const s = best > 1e8 ? d : smin(best, d, k); if (d < best) part = p; best = s; }, cut(d, k, p) { const s = smax(best, -d, k); if (-d > best - k * 0.6) part = p; best = s; }, get d() { return best; }, set d(v) { best = v; } }; };

// Head ------------------------------------------------------------------------
const antler = tube([[0.55, 1.35, 1.35], [0.9, 2.2, 0.55], [1.12, 2.95, -0.75], [1.65, 3.45, -2.1], [2.0, 4.15, -3.1]], [0.27, 0.24, 0.2, 0.15, 0.04]), tineA = tube([[0.92, 2.3, 0.45], [1.3, 2.95, 0.75], [1.42, 3.65, 0.8]], 0.17, 0.035), tineB = tube([[1.15, 3.0, -0.85], [1.75, 3.25, -0.75], [2.2, 3.75, -0.7]], 0.15, 0.03), tineC = tube([[1.5, 3.3, -1.75], [1.3, 3.85, -2.05], [1.25, 4.35, -2.0]], 0.12, 0.03);
const brow = tube([[0.32, 1.12, 3.75], [0.78, 1.36, 3.15], [1.28, 1.42, 2.35], [1.75, 1.72, 1.5], [2.05, 2.2, 0.7]], [0.16, 0.25, 0.27, 0.2, 0.04]);
const lip = tube([[0, -0.02, 6.12], [0.52, -0.06, 5.92], [0.9, -0.1, 5.2], [0.98, 0.0, 4.2], [1.1, 0.02, 3.1], [1.38, -0.12, 2.0], [1.5, -0.45, 1.05]], [0.16, 0.18, 0.19, 0.17, 0.19, 0.24, 0.26]);
const ridge = tube([[0, 0.98, 5.0], [0, 0.95, 4.2], [0, 1.18, 3.2], [0, 1.5, 2.1], [0, 1.6, 0.8]], 0.12, 0.2);
const ear = tube([[1.5, 0.85, 0.75], [2.15, 1.3, 0.1], [2.6, 1.45, -0.9]], [0.3, 0.27, 0.03]);
const cheekSpikes = [[1.5, 0.3, 1.0, 2.35, 0.3, -0.35, 0.24], [1.5, -0.15, 0.95, 2.25, -0.4, -0.3, 0.22], [1.35, -0.55, 0.85, 1.95, -1.05, -0.35, 0.2], [1.2, 1.15, 0.7, 1.75, 1.75, -0.7, 0.2]].map(([a, b, c, d, e, f, r]) => tube([[a, b, c], [(a + d) / 2 + 0.12, (b + e) / 2 + 0.1, (c + f) / 2 + 0.18], [d, e, f]], r, 0.03));
const upper = [[0.72, 5.62, 0.98, 0.15], [0.3, 6.02, 0.36, 0.085], [0.92, 5.02, 0.42, 0.1], [0.95, 4.58, 0.36, 0.09], [0.98, 4.14, 0.5, 0.105], [1.0, 3.7, 0.36, 0.09], [1.04, 3.27, 0.34, 0.085], [1.12, 2.85, 0.3, 0.08], [1.22, 2.42, 0.27, 0.075]];
/** The upper head. */
function headField(x0, y, z) {
  const x = Math.abs(x0), j = joiner(); part = 0;
  j.add(ell(x, y, z, 0, 0.42, 0.9, 1.42, 1.18, 1.75), 0.1, 0);
  j.add(ell(x, y, z, 0, 0.2, -0.55, 1.12, 1.12, 1.3), 0.7, 0); // into the neck
  j.add(cone(x, y * 1.12, z, [0, 0.5, 2.0], [0, 0.36, 5.1], 1.06, 0.66), 0.8, 0);
  j.add(ell(x, y, z, 0, 0.46, 5.35, 0.78, 0.5, 0.72), 0.45, 0);
  j.add(ell(x, y, z, 0.5, 0.62, 5.62, 0.36, 0.33, 0.44), 0.22, 0); // nostril wings
  j.add(ell(x, y, z, 1.22, 0.05, 1.45, 0.72, 0.86, 1.15), 0.5, 0);
  j.add(ell(x, y, z, 0.88, 0.62, 3.25, 0.5, 0.42, 0.95), 0.35, 0); // cheekbone below the eye
  j.add(tubeD(ridge, x, y, z), 0.28, 0);
  j.cut(ell(x, y, z, 0.62, 0.72, 5.98, 0.17, 0.15, 0.3), 0.1, 3);
  j.cut(ell(x, y, z, 1.12, 0.96, 2.78, 0.42, 0.34, 0.52), 0.14, 0);
  // Folds along the muzzle, deepest beside the nose.
  if (part === 0 && z > 3.4 && z < 5.4 && y > 0) j.d += 0.035 * Math.sin(z * 9 + x * 3) * clamp((z - 3.4) / 0.6, 0, 1) * clamp((5.4 - z) / 0.4, 0, 1);
  // The roof of the mouth is hollow.
  j.cut(smax(ell(x, y, z, 0, -0.55, 3.6, 0.98, 0.72, 2.75), z - 5.75, 0.2), 0.12, 3);
  j.cut(y + 0.62 - 0.35 * clamp((1.6 - z) / 1.2, 0, 1) * -1, 0.05, 0);
  if (part === 3 && z < 5.4) j.d += 0.02 * Math.sin(z * 13);
  j.add(tubeD(lip, x, y, z), 0.14, 0);
  j.add(tubeD(brow, x, y, z), 0.12, 1);
  const bark = 0.018 * Math.sin((y * 0.8 - z) * 16 + x * 6);
  for (const t of [antler, tineA, tineB, tineC]) j.add(tubeD(t, x, y, z) + bark, 0.1, 4);
  j.add(tubeD(ear, x, y * 1, z) + 0.0, 0.2, 0);
  for (const t of cheekSpikes) j.add(tubeD(t, x, y, z), 0.2, 1);
  for (const [a, c, l, r] of upper) j.add(cone(x, y, z, [a, 0.06, c], [a + (l > 0.9 ? 0.1 : 0.02), -l, c - l * 0.16], r, 0.012), 0.03, 2);
  return j.d;
}

// Jaw, in the head's own axes; the game turns it round JAW_HINGE = (0, -0.35, 1.3). ------------------------------------
const mandible = tube([[1.36, -0.42, 1.05], [1.22, -0.72, 2.1], [0.98, -0.82, 3.4], [0.78, -0.8, 4.6], [0.42, -0.74, 5.45], [0, -0.72, 5.62]], [0.4, 0.34, 0.29, 0.26, 0.25, 0.25]);
const jawLip = tube([[1.4, -0.36, 1.3], [1.18, -0.5, 2.4], [0.98, -0.58, 3.6], [0.8, -0.56, 4.7], [0.42, -0.5, 5.5], [0, -0.48, 5.68]], 0.12, 0.13);
const lower = [[0.62, 5.3, 0.8, 0.13], [0.24, 5.62, 0.3, 0.075], [0.82, 4.78, 0.34, 0.09], [0.88, 4.32, 0.42, 0.095], [0.93, 3.88, 0.3, 0.08], [0.97, 3.45, 0.32, 0.08], [1.03, 3.0, 0.27, 0.075], [1.1, 2.55, 0.24, 0.07]];
const tongue = tube([[0, -0.72, 1.7], [0, -0.58, 2.8], [0, -0.4, 3.9], [0, -0.34, 4.8], [0, -0.42, 5.4], [0, -0.3, 5.9]], [0.5, 0.52, 0.46, 0.36, 0.24, 0.05]);
function jawField(x0, y, z) {
  const x = Math.abs(x0), j = joiner(); part = 0;
  j.add(tubeD(mandible, x, y, z), 0.1, 0);
  j.add(ell(x, y, z, 0, -0.98, 3.4, 0.95, 0.2, 2.35), 0.35, 0);
  j.add(ell(x, y, z, 0, -0.92, 5.2, 0.42, 0.26, 0.42), 0.25, 0);
  j.cut(ell(x, y, z, 0, -0.42, 3.4, 0.86, 0.42, 2.3), 0.12, 3);
  j.add(tubeD(jawLip, x, y, z), 0.08, 0);
  for (const [a, b, c, d, e, f, r] of [[0.8, -0.98, 4.4, 0.98, -1.4, 3.75, 0.13], [1.02, -0.98, 3.3, 1.28, -1.45, 2.5, 0.15], [1.28, -0.85, 2.3, 1.65, -1.3, 1.4, 0.16]]) j.add(cone(x, y, z, [a, b, c], [d, e, f], r, 0.02), 0.14, 1);
  const t = tubeD(tongue, x, (y + 0.45) * 2.3 - 0.45 * 1.0, z) / 2.0; j.add(t + 0.03 * Math.exp(-((x / 0.06) ** 2)), 0.05, 7);
  for (const [a, c, l, r] of lower) j.add(cone(x, y, z, [a, -0.6, c], [a + 0.03, -0.55 + l, c - l * 0.12], r, 0.012), 0.03, 2);
  return j.d;
}

// Legs -------------------------------------------------------------------------
const thighTufts = [[0.1, -0.9, -0.5, 0.15, -1.1, -1.6, 0.2], [0.05, -1.4, -0.42, 0.1, -1.9, -1.5, 0.19], [0.05, -1.9, -0.32, 0.08, -2.6, -1.15, 0.16]].map(([a, b, c, d, e, f, r]) => tube([[a, b, c], [(a + d) / 2, (b + e) / 2 + 0.16, (c + f) / 2], [d, e, f]], r, 0.02));
const thighField = (x0, y, z) => { const x = Math.abs(x0), j = joiner(); part = 0; j.add(ell(x, y, z, 0, -0.35, 0, 0.62, 0.95, 0.78), 0.1, 0); j.add(cone(x, y, z, [0, -0.5, 0], [0, -2.3, 0.0], 0.6, 0.36), 0.4, 0); j.add(ell(x, y, z, 0, -2.3, 0, 0.37, 0.37, 0.4), 0.15, 0); for (const t of thighTufts) j.add(tubeD(t, x, y, z), 0.12, 5); return j.d; };
const shinTufts = [[0.06, -0.4, -0.3, 0.1, -0.2, -1.35, 0.17], [0.05, -0.9, -0.28, 0.08, -1.0, -1.3, 0.15]].map(([a, b, c, d, e, f, r]) => tube([[a, b, c], [(a + d) / 2, (b + e) / 2 + 0.14, (c + f) / 2], [d, e, f]], r, 0.02));
const shinField = (x0, y, z) => { const x = Math.abs(x0), j = joiner(); part = 0; j.add(cone(x, y, z, [0, 0, 0], [0, -1.0, 0.04], 0.38, 0.4), 0.1, 0); j.add(cone(x, y, z, [0, -0.9, 0.04], [0, -2.25, 0], 0.38, 0.24), 0.25, 0); for (const t of shinTufts) j.add(tubeD(t, x, y, z), 0.1, 5); return j.d; };
// Foot: three toes forward, one back; each ends in a long hooked claw.
const toes = [[0, 0, 1.15, 0.2], [0.55, 0, 0.95, 0.185]];
const footField = (x0, y, z) => {
  const x = Math.abs(x0), j = joiner(); part = 0; j.add(ell(x, y, z, 0, -0.18, 0.12, 0.42, 0.3, 0.5), 0.1, 0);
  for (const [tx, , l, r] of toes) { const mx = tx * 0.75, kz = 0.25 + l * 0.55; j.add(cone(x, y, z, [tx * 0.35, -0.18, 0.2], [mx, -0.02, kz], r, r * 1.08), 0.14, 0); j.add(cone(x, y, z, [mx, -0.02, kz], [tx, -0.34, 0.25 + l], r * 1.02, r * 0.78), 0.1, 0); const c = cone(x, y, z, [tx, -0.32, 0.22 + l], [tx * 1.08, -0.52, 0.55 + l], r * 0.72, r * 0.42); j.add(c, 0.03, 6); j.add(cone(x, y, z, [tx * 1.08, -0.52, 0.55 + l], [tx * 1.1, -0.95, 0.72 + l], r * 0.42, 0.012), 0.05, 6); }
  j.add(cone(x, y, z, [0, -0.2, -0.2], [0, -0.3, -0.75], 0.2, 0.15), 0.14, 0); j.add(cone(x, y, z, [0, -0.3, -0.75], [0, -0.8, -1.05], 0.13, 0.012), 0.03, 6); return j.d;
};

// Paint ------------------------------------------------------------------------
const tint = (c, k) => c.map((v) => v * k);
const blend = (a, b, t) => a.map((v, i) => mix(v, b[i], clamp(t, 0, 1)));
const headPaint = (jaw) => ([x, y, z], n, ao, R) => {
  // The underside behind the palate only shows when the jaw drops: it is throat, not hide.
  const p = part === 0 && !jaw && y < -0.2 && z > -0.9 && z < 3 && Math.abs(x) < 1.2 && n[1] < -0.35 ? 3 : part, noise = 0.94 + R() * 0.12; let c, a = BONE;
  if (p === 0) { const top = clamp(n[1] * 0.8 + 0.3, 0, 1); c = blend(blend(JADE, DEEP, top * 0.75), CREAM, jaw ? clamp(-n[1] * 1.3 - 0.25, 0, 0.85) : clamp((-0.25 - y) * 1.6 - z * 0.05, 0, 0.7)); if (!jaw) c = blend(c, GOLD, clamp((z - 5.2) * 0.5, 0, 0.22)); a = HIDE; }
  else if (p === 1) c = blend(GOLD, CRIMSON, clamp(Math.hypot(x, y - 0.4) * 0.5 - 0.55, 0, 0.35)); else if (p === 2) c = blend(IVORY, tint(GOLD, 0.6), clamp(ao < 0.6 ? 0.5 : 0, 0, 1)); else if (p === 3) { c = MOUTH; a = FLESH; }
  else if (p === 4) c = blend(tint(HORN, 0.5), IVORY, clamp((y - 1.4) / 2.6, 0, 1)); else if (p === 7) { c = tint(hex('#c8373a'), 1); a = FLESH; } else c = GOLD;
  return [...c.map((v) => v * noise * (0.25 + 0.75 * ao)), a];
};
const legPaint = ([, y], n, ao, R) => { const p = part, noise = 0.94 + R() * 0.12; let c = p === 5 ? blend(CRIMSON, hex('#e8662a'), clamp(-n[2] * 0.4 + 0.2, 0, 1)) : p === 6 ? blend(CLAW, HORN, 0.25) : blend(blend(JADE, DEEP, 0.35), GOLD, clamp(-n[2] * 0 + (n[2] > 0.6 ? 0.18 : 0), 0, 1)); void y; return [...c.map((v) => v * noise * (0.3 + 0.7 * ao)), p === 0 ? HIDE : BONE]; };

const t0 = Date.now(), head = sculpt(headField, [-H * 2, -1.25, -2.4], [2.9, 4.6, 6.7], H, headPaint(false), 1.0), jaw = sculpt(jawField, [-H * 2, -1.7, 0.4], [2.0, 0.6, 6.3], H, headPaint(true), 0.8);
const thigh = sculpt(thighField, [-H * 2, -3.0, -2], [1, 0.9, 1.2], H, legPaint, 0.6), shin = sculpt(shinField, [-H * 2, -2.7, -1.7], [0.8, 0.6, 0.8], H, legPaint, 0.5), foot = sculpt(footField, [-H * 2, -1.2, -1.4], [1.1, 0.5, 2.3], H * 0.8, legPaint, 0.4);
console.log('sculpted in', ((Date.now() - t0) / 1000).toFixed(1), 's');
await writeGlb(`${out}/serpent.glb`, [['head0', head, 17000], ['head1', head, 4200], ['jaw0', jaw, 7000], ['jaw1', jaw, 1700], ['thigh', thigh, 1100], ['shin', shin, 900], ['foot', foot, 2000]]);
