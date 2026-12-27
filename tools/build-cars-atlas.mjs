// Source textures: the used part of each is packed into one atlas; textures that tile are
// baked into vertex colours instead.
import sharp from 'sharp';
import { WHITE_UV } from './build-cars-mesh.mjs';

const SIZE = 1024, GUTTER = 4;
const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

/** Collects the textures used by appended primitives. */
export class Textures {
  constructor() { this.list = []; this.byTex = new Map(); this.decoded = new Map(); }
  /** Decodes pictures early, for recipes that read colours while choosing looks. */
  async predecode(texs) { for (const t of texs) if (!this.decoded.has(t)) { const { data, info } = await sharp(Buffer.from(t.getImage())).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); this.decoded.set(t, { data, w: info.width, h: info.height }); } }
  /** Colour at a point, sRGB 0..1. */
  pick(raw, u, v) { const x = Math.min(raw.w - 1, Math.floor((u - Math.floor(u)) * raw.w)), y = Math.min(raw.h - 1, Math.floor((v - Math.floor(v)) * raw.h)), o = (y * raw.w + x) * 4; return [raw.data[o] / 255, raw.data[o + 1] / 255, raw.data[o + 2] / 255]; }
  id(tex, lk, material) {
    const key = lk.filter ? this.filtered(tex, lk.filter) : tex;
    if (!this.byTex.has(key)) {
      const orm = lk.orm === false ? null : material?.getMetallicRoughnessTexture() ?? null;
      this.byTex.set(key, this.list.length);
      this.list.push({ tex, filter: lk.filter ?? null, weight: lk.texWeight ?? 1, bake: lk.bake ?? false, orm: orm ? { tex: orm, r: material.getRoughnessFactor(), m: material.getMetallicFactor() } : null });
    }
    const e = this.list[this.byTex.get(key)]; e.weight = Math.max(e.weight, lk.texWeight ?? 1); e.bake ||= lk.bake ?? false;
    return this.byTex.get(key);
  }
  filtered(tex, fn) { this.keys ??= new Map(); const byFn = this.keys.get(tex) ?? new Map(); this.keys.set(tex, byFn); if (!byFn.has(fn)) byFn.set(fn, { tex, fn }); return byFn.get(fn); }
}

async function decode(entry) {
  if (entry.raw) return entry.raw;
  const { data, info } = await sharp(Buffer.from(entry.tex.getImage())).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  // A filter recolours the picture, for example a red panel into a grey one that takes the player's paint.
  if (entry.filter) for (let o = 0; o < data.length; o += 4) { const c = entry.filter(data[o] / 255, data[o + 1] / 255, data[o + 2] / 255); for (let k = 0; k < 3; k++) data[o + k] = Math.round(Math.min(1, Math.max(0, c[k])) * 255); }
  entry.raw = { data, w: info.width, h: info.height }; return entry.raw;
}

function sample(raw, u, v, linear = false) {
  const x = (u - Math.floor(u)) * raw.w - 0.5, y = (v - Math.floor(v)) * raw.h - 0.5, x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, out = [0, 0, 0];
  for (const [dx, dy, wt] of [[0, 0, (1 - fx) * (1 - fy)], [1, 0, fx * (1 - fy)], [0, 1, (1 - fx) * fy], [1, 1, fx * fy]]) {
    const px = ((x0 + dx) % raw.w + raw.w) % raw.w, py = ((y0 + dy) % raw.h + raw.h) % raw.h, o = (py * raw.w + px) * 4;
    for (let k = 0; k < 3; k++) out[k] += (linear ? raw.data[o + k] / 255 : toLinear(raw.data[o + k] / 255)) * wt;
  }
  return out;
}

/**
 * Finishes texturing for a set of soups: every vertex ends with an atlas UV.
 * Returns the atlas as webp, or null when nothing needed one.
 */
export async function buildAtlas(textures, soups, { maxScale = 1 } = {}) {
  const used = textures.list.map(() => ({ lo: [Infinity, Infinity], hi: [-Infinity, -Infinity], tiled: false }));
  for (const s of soups) for (let i = 0; i < s.count; i++) {
    const t = s.tex[i]; if (t < 0) continue;
    const u = s.uv[i * 2], v = s.uv[i * 2 + 1], e = used[t];
    if (u < -0.02 || u > 1.02 || v < -0.02 || v > 1.02) e.tiled = true;
    e.lo[0] = Math.min(e.lo[0], u); e.lo[1] = Math.min(e.lo[1], v); e.hi[0] = Math.max(e.hi[0], u); e.hi[1] = Math.max(e.hi[1], v);
  }
  // Roughness and metalness maps are sampled per vertex.
  for (const [t, entry] of textures.list.entries()) {
    if (!entry.orm) continue;
    const raw = await decode(entry.orm);
    for (const s of soups) for (let i = 0; i < s.count; i++) {
      if (s.tex[i] !== t) continue;
      const c = sample(raw, s.uv[i * 2], s.uv[i * 2 + 1], true);
      s.mat[i * 4 + 1] = Math.min(1, Math.max(0.04, c[1] * entry.orm.r)); s.mat[i * 4 + 2] = Math.min(1, c[2] * entry.orm.m);
    }
  }
  // Tiling or flagged textures go into the vertex colours.
  for (const [t, e] of used.entries()) {
    const entry = textures.list[t];
    if (!(e.tiled || entry.bake) || e.lo[0] === Infinity) continue;
    const raw = await decode(entry);
    for (const s of soups) for (let i = 0; i < s.count; i++) {
      if (s.tex[i] !== t) continue;
      const c = sample(raw, s.uv[i * 2], s.uv[i * 2 + 1]);
      for (let k = 0; k < 3; k++) s.col[i * 3 + k] *= c[k];
      s.tex[i] = -1; s.uv[i * 2] = WHITE_UV[0]; s.uv[i * 2 + 1] = WHITE_UV[1];
    }
    e.lo = [Infinity, Infinity];
  }
  const cells = [];
  for (const [t, e] of used.entries()) {
    if (e.lo[0] === Infinity) continue;
    const raw = await decode(textures.list[t]);
    const x0 = Math.max(0, Math.floor(Math.max(0, e.lo[0]) * raw.w) - 2), y0 = Math.max(0, Math.floor(Math.max(0, e.lo[1]) * raw.h) - 2);
    const x1 = Math.min(raw.w, Math.ceil(Math.min(1, e.hi[0]) * raw.w) + 2), y1 = Math.min(raw.h, Math.ceil(Math.min(1, e.hi[1]) * raw.h) + 2);
    cells.push({ t, x0, y0, x1, y1, w: x1 - x0, h: y1 - y0, k: textures.list[t].weight });
  }
  if (!cells.length) { for (const s of soups) for (let i = 0; i < s.count; i++) { s.uv[i * 2] = WHITE_UV[0]; s.uv[i * 2 + 1] = WHITE_UV[1]; } return null; }
  // Shelf packing, shrinking everything until it fits. The first shelf starts after the white corner.
  let f = maxScale, placed;
  for (let tries = 0; tries < 60; tries++, f *= 0.94) {
    placed = []; let x = 16, y = 0, row = 0, ok = true;
    for (const c of [...cells].sort((a, b) => b.h * b.k - a.h * a.k)) {
      const w = Math.max(8, Math.round(c.w * f * c.k)), h = Math.max(8, Math.round(c.h * f * c.k));
      if (x + w + GUTTER * 2 > SIZE) { x = 0; y += row; row = 0; }
      if (y + h + GUTTER * 2 > SIZE || w + GUTTER * 2 > SIZE) { ok = false; break; }
      placed.push({ ...c, ax: x + GUTTER, ay: y + GUTTER, aw: w, ah: h }); x += w + GUTTER * 2; row = Math.max(row, h + GUTTER * 2);
    }
    if (ok) break;
  }
  const comps = [{ input: { create: { width: 8, height: 8, channels: 4, background: '#ffffff' } }, left: 0, top: 0 }];
  for (const p of placed) {
    const raw = await decode(textures.list[p.t]);
    const img = await sharp(raw.data, { raw: { width: raw.w, height: raw.h, channels: 4 } }).extract({ left: p.x0, top: p.y0, width: p.w, height: p.h }).resize(p.aw, p.ah, { fit: 'fill' })
      .extend({ top: GUTTER, bottom: GUTTER, left: GUTTER, right: GUTTER, extendWith: 'copy' }).png().toBuffer();
    comps.push({ input: img, left: p.ax - GUTTER, top: p.ay - GUTTER });
  }
  const cellOf = new Map(placed.map((p) => [p.t, p]));
  for (const s of soups) for (let i = 0; i < s.count; i++) {
    const p = cellOf.get(s.tex[i]);
    if (!p) { s.uv[i * 2] = WHITE_UV[0]; s.uv[i * 2 + 1] = WHITE_UV[1]; continue; }
    const raw = textures.list[p.t].raw;
    s.uv[i * 2] = (p.ax + (s.uv[i * 2] * raw.w - p.x0) * (p.aw / p.w)) / SIZE;
    s.uv[i * 2 + 1] = (p.ay + (s.uv[i * 2 + 1] * raw.h - p.y0) * (p.ah / p.h)) / SIZE;
  }
  const webp = await sharp({ create: { width: SIZE, height: SIZE, channels: 4, background: '#808080ff' } }).composite(comps).removeAlpha().webp({ quality: 84, effort: 6 }).toBuffer();
  return { webp, scale: f, cells: placed.length };
}
