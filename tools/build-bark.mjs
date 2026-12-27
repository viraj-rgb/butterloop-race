// Paints cedar bark from noise (own work): long fibrous strips that split and overlap. Repeats over the unit square.
// Usage: node tools/build-bark.mjs <assets dir>
import sharp from 'sharp';
const out = process.argv[2], N = 512;
const hash = (x, y, s) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
/** Value noise that repeats: `nx` by `ny` cells over the picture. */
const noise = (u, v, nx, ny, s) => { const x = u * nx, y = v * ny, i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, a = f * f * (3 - 2 * f), b = g * g * (3 - 2 * g), q = (p, r) => hash(((p % nx) + nx) % nx, ((r % ny) + ny) % ny, s); return (q(i, j) * (1 - a) + q(i + 1, j) * a) * (1 - b) + (q(i, j + 1) * (1 - a) + q(i + 1, j + 1) * a) * b; };
const height = new Float32Array(N * N), colour = Buffer.alloc(N * N * 3), shape = Buffer.alloc(N * N * 3);
for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
  const u = x / N, v = y / N, w = u + (noise(u, v, 4, 3, 1) - 0.5) * 0.10 + (noise(u, v, 9, 7, 2) - 0.5) * 0.03, strips = Math.abs(noise(w + 4, v, 14, 2, 3) - 0.5) * 2, fine = noise(w + 4, v, 60, 5, 4), hair = noise(w + 4, v, 170, 9, 5);
  const gap = Math.min(1, strips * 3.2), peel = noise(u, v, 8, 6, 6), h = gap * (0.55 + 0.25 * fine + 0.12 * hair) + 0.12 * peel; height[y * N + x] = h;
  const l = (0.16 + 0.62 * h) * (0.84 + 0.32 * noise(u, v, 5, 4, 7)), grey = noise(u, v, 6, 5, 8) * 0.6;
  [[186, 170], [132, 156], [100, 142]].forEach(([warm, cool], k) => { colour[(y * N + x) * 3 + k] = Math.max(0, Math.min(255, (warm * (1 - grey) + cool * grey) * (0.28 + l * 1.05))); });
}
for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const at = (a, b) => height[((b + N) % N) * N + ((a + N) % N)], dx = (at(x - 1, y) - at(x + 1, y)) * 3.2, dy = (at(x, y + 1) - at(x, y - 1)) * 3.2, l = Math.hypot(dx, dy, 1), o = (y * N + x) * 3; shape[o] = (dx / l * 0.5 + 0.5) * 255; shape[o + 1] = (dy / l * 0.5 + 0.5) * 255; shape[o + 2] = 225 - 30 * at(x, y); }
await sharp(colour, { raw: { width: N, height: N, channels: 3 } }).webp({ quality: 74 }).toFile(`${out}/tex/cedar_bark_c.webp`);
await sharp(shape, { raw: { width: N, height: N, channels: 3 } }).webp({ quality: 78 }).toFile(`${out}/tex/cedar_bark_n.webp`);
