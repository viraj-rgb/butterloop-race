// Draws the puffs behind smoke, dust and spray: small clouds grown from noise and lit from six sides.
// Usage: node tools/build-smoke.mjs public/assets/tex/smoke.webp
// The picture holds 4 by 4 puffs twice. Upper half: light from the right, the left and above. Lower half: from below, from behind, and how solid the puff is.
// Rows 1 and 2 are dense and curled (tyre smoke), rows 3 and 4 are torn (dust, spray).
import sharp from 'sharp';
const out = process.argv[2], N = Number(process.argv[3] ?? 256), D = Math.round(N * 0.44), TILES = 4;
const perm = new Uint8Array(512); { let s = 1234567; const p = Array.from({ length: 256 }, (_, i) => i); for (let i = 255; i > 0; i--) { s = (s * 1103515245 + 12345) & 0x7fffffff; const j = s % (i + 1); [p[i], p[j]] = [p[j], p[i]]; } for (let i = 0; i < 512; i++) perm[i] = p[i & 255]; }
const GX = [1, -1, 1, -1, 1, -1, 1, -1, 0, 0, 0, 0, 1, -1, 0, 0], GY = [1, 1, -1, -1, 0, 0, 0, 0, 1, -1, 1, -1, 1, 1, -1, -1], GZ = [0, 0, 0, 0, 1, 1, -1, -1, 1, 1, -1, -1, 0, 0, 1, -1];
const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10), lerp = (a, b, t) => a + (b - a) * t, clamp01 = (v) => Math.min(1, Math.max(0, v)), smooth = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
function noise(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), X = xi & 255, Y = yi & 255, Z = zi & 255, fx = x - xi, fy = y - yi, fz = z - zi, u = fade(fx), v = fade(fy), w = fade(fz);
  const A = perm[X] + Y, B = perm[X + 1] + Y, AA = perm[A] + Z, AB = perm[A + 1] + Z, BA = perm[B] + Z, BB = perm[B + 1] + Z;
  const g = (h, a, b, c) => { h &= 15; return GX[h] * a + GY[h] * b + GZ[h] * c; };
  return lerp(lerp(lerp(g(perm[AA], fx, fy, fz), g(perm[BA], fx - 1, fy, fz), u), lerp(g(perm[AB], fx, fy - 1, fz), g(perm[BB], fx - 1, fy - 1, fz), u), v), lerp(lerp(g(perm[AA + 1], fx, fy, fz - 1), g(perm[BA + 1], fx - 1, fy, fz - 1), u), lerp(g(perm[AB + 1], fx, fy - 1, fz - 1), g(perm[BB + 1], fx - 1, fy - 1, fz - 1), u), v), w);
}
const px = Buffer.alloc(N * TILES * N * TILES * 2 * 3);
for (let tile = 0; tile < TILES * TILES; tile++) {
  const torn = tile >= 8, dens = new Float32Array(N * N * D), ox = tile * 17.3, oy = tile * 9.1, oz = tile * 5.7;
  for (let k = 0; k < D; k++) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = (i + 0.5) / N * 2 - 1, y = (j + 0.5) / N * 2 - 1, z = (k + 0.5) / D * 2 - 1, r = Math.hypot(x, y, z); if (r > 0.98) continue;
    const f = torn ? 1.7 : 2.0, warp = torn ? 0.34 : 0.16, wx = noise(x * 1.3 + ox, y * 1.3 + oy, z * 1.3 + oz) * warp, wy = noise(x * 1.3 + ox + 40, y * 1.3 + oy, z * 1.3 + oz) * warp, wz = noise(x * 1.3 + ox, y * 1.3 + oy + 40, z * 1.3 + oz) * warp;
    let n = 0, a = 0.5, q = f; for (let o = 0; o < 5; o++) { const v = noise((x + wx) * q + ox, (y + wy) * q + oy, (z + wz) * q + oz); n += a * (torn ? v * 1.5 - 0.02 : Math.abs(v) * 2.6 - 0.62); a *= torn ? 0.55 : 0.5; q *= 2.07; }
    dens[(k * N + j) * N + i] = Math.max(0, (torn ? 0.40 : 0.62) - r * (torn ? 0.80 : 0.92) + n * (torn ? 0.95 : 0.85)) * smooth(0.98, 0.6, r);
  }
  const K = (torn ? 0.075 : 0.10) * (256 / N), step = (from, dir) => { // light that arrives from one side
    const t = new Float32Array(N * N * D), nx = from === 'x' ? N : 0, ny = from === 'y' ? N : 0; const len = nx || ny || D, cross = from === 'x' ? [N, D] : from === 'y' ? [N, D] : [N, N];
    for (let a = 0; a < cross[0]; a++) for (let b = 0; b < cross[1]; b++) { let sum = 0; for (let c = 0; c < len; c++) { const cc = dir > 0 ? c : len - 1 - c, idx = from === 'x' ? (b * N + a) * N + cc : from === 'y' ? (b * N + cc) * N + a : (cc * N + b) * N + a, d = dens[idx] * (from === 'z' ? N / D : 1); t[idx] = Math.exp(-(sum + d * 0.5) * K * 0.62) * 0.8 + Math.exp(-sum * K * 0.16) * 0.2; sum += d; } }
    return t; };
  const L = { right: step('x', -1), left: step('x', 1), top: step('y', -1), bottom: step('y', 1), back: step('z', 1) };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    let T = 1, alpha = 0; const acc = [0, 0, 0, 0, 0];
    for (let k = D - 1; k >= 0; k--) { const idx = (k * N + j) * N + i, d = dens[idx]; if (d <= 0) continue; const a = 1 - Math.exp(-d * K * (N / D)); const w = T * a; acc[0] += w * L.right[idx]; acc[1] += w * L.left[idx]; acc[2] += w * L.top[idx]; acc[3] += w * L.bottom[idx]; acc[4] += w * L.back[idx]; alpha += w; T *= 1 - a; if (T < 0.002) break; }
    const thin = clamp01(alpha * 40), lit = (v) => lerp(0.85, alpha > 1e-4 ? v / alpha : 0, thin), solid = clamp01((alpha - 0.012) / 0.988), X = (tile % TILES) * N + i, Y = Math.floor(tile / TILES) * N + (N - 1 - j), o = (Y * N * TILES + X) * 3, p = ((Y + N * TILES) * N * TILES + X) * 3, b = (v) => Math.round(clamp01(v) * 255);
    px[o] = b(lit(acc[0])); px[o + 1] = b(lit(acc[1])); px[o + 2] = b(lit(acc[2])); px[p] = b(lit(acc[3])); px[p + 1] = b(lit(acc[4])); px[p + 2] = b(solid);
  }
}
await sharp(px, { raw: { width: N * TILES, height: N * TILES * 2, channels: 3 } }).webp({ quality: 82, smartSubsample: true, effort: 5 }).toFile(out);
