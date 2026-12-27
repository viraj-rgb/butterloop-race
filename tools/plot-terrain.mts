import sharp from 'sharp';
import { Track } from '../src/core/track.ts';
import { Terrain, NEAR_BOUNDS as B } from '../src/core/terrain.ts';
const t0 = performance.now(); const tr = new Track(), te = new Terrain(tr); console.log('build ms', performance.now() - t0, te.gorge, te.tunnel, te.bridge);
const st = 2, W = (B.x1 - B.x0) / st, H = (B.z1 - B.z0) / st, h = new Float32Array(W * H), out = new Float32Array(W * H);
const t1 = performance.now(); let lo = 1e9, hi = -1e9;
for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const g = te.ground(B.x0 + i * st, B.z0 + j * st); h[j * W + i] = g.height; out[j * W + i] = g.outside; lo = Math.min(lo, g.height); hi = Math.max(hi, g.height); }
console.log('us per sample', (performance.now() - t1) * 1000 / (W * H), lo, hi);
const px = Buffer.alloc(W * H * 3);
for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
  const k = j * W + i, a = h[k]!, gx = (h[k + (i < W - 1 ? 1 : 0)]! - a) / st, gz = (h[k + (j < H - 1 ? W : 0)]! - a) / st;
  const sh = Math.max(0.15, (gx * 0.7 + 1 * 0.5 + gz * 0.5) / Math.hypot(gx, 1, gz)); const v = 0.25 + 0.75 * ((a - lo) / (hi - lo));
  const c = a < 0 ? [40, 90, 160] : out[k]! < 0 ? [235, 235, 235] : [120 + 100 * v, 150 + 60 * v, 90 + 110 * v];
  for (let q = 0; q < 3; q++) px[k * 3 + q] = Math.min(255, c[q]! * sh * 1.3);
}
await sharp(px, { raw: { width: W, height: H, channels: 3 } }).png().toFile(process.argv[2]!);
