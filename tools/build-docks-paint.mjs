// Painting tools for the harbour's surfaces: noise, weathering, and drawings that carry colour, tint, glow, roughness and height at once.
import sharp from 'sharp';

export const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const step = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const mix = (a, b, k) => a + (b - a) * k;
export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const hash = (x, y, s) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export function noise(x, y, s = 0) {
  const i = Math.floor(x), j = Math.floor(y); let f = x - i, g = y - j; f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g);
  return mix(mix(hash(i, j, s), hash(i + 1, j, s), f), mix(hash(i, j + 1, s), hash(i + 1, j + 1, s), f), g);
}
export const fbm = (x, y, s = 0, n = 4) => { let v = 0, a = 0.5, t = 0; for (let k = 0; k < n; k++) { v += a * noise(x, y, s + k * 17); t += a; a *= 0.5; x *= 2.07; y *= 2.07; } return v / t; };
export const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);

/** One patch of wall, `mw` by `mh` metres. Colours are sRGB 0..1; `z` is height in metres; `t` lets the game's own paint through; `e` glows. */
export class Sheet {
  constructor(w, h, mw, mh) {
    this.w = w; this.h = h; this.mw = mw; this.mh = mh; const n = w * h;
    this.rgb = new Float32Array(n * 3).fill(0.8); this.t = new Float32Array(n).fill(1); this.e = new Float32Array(n); this.ro = new Float32Array(n).fill(0.6); this.z = new Float32Array(n);
  }
  /** fn(x, y, i): metres from the left and from the BOTTOM. */
  each(fn) { const { w, h, mw, mh } = this; for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) fn((i + 0.5) / w * mw, (h - 0.5 - j) / h * mh, j * w + i); return this; }
  tone(i, k) { this.rgb[i * 3] *= k; this.rgb[i * 3 + 1] *= k; this.rgb[i * 3 + 2] *= k; }
  lay(i, c, k, tint = 0) { if (k <= 0) return; const q = i * 3; this.rgb[q] = mix(this.rgb[q], c[0], k); this.rgb[q + 1] = mix(this.rgb[q + 1], c[1], k); this.rgb[q + 2] = mix(this.rgb[q + 2], c[2], k); this.t[i] = mix(this.t[i], tint, k); }

  /** Draws a picture made with `Pen` over what is there. */
  async draw(pen) {
    const { w, h } = this, [c, m, z] = await Promise.all(pen.layers().map((s) => sharp(Buffer.from(s)).resize(w, h, { fit: 'fill' }).ensureAlpha().raw().toBuffer()));
    for (let i = 0; i < w * h; i++) {
      const a = c[i * 4 + 3] / 255, b = z[i * 4 + 3] / 255, d = m[i * 4 + 3] / 255;
      if (a > 0) for (let k = 0; k < 3; k++) this.rgb[i * 3 + k] = mix(this.rgb[i * 3 + k], c[i * 4 + k] / 255, a);
      if (d > 0) { this.t[i] = mix(this.t[i], m[i * 4] / 255, d); this.e[i] = mix(this.e[i], m[i * 4 + 1] / 255, d); this.ro[i] = mix(this.ro[i], m[i * 4 + 2] / 255, d); }
      if (b > 0) this.z[i] = mix(this.z[i], (z[i * 4] / 255 - 0.5) * 0.5, b);
    }
    return this;
  }

  /** Rust that breaks out where `source` (x, y, i) is high and runs down from there. */
  rust(source, { seed = 1, amount = 1, run = 1.1, dark = 1 } = {}) {
    const { w, h, mw, mh } = this, carry = new Float32Array(w), a = hex('#6b3417'), b = hex('#2c150d'), c = hex('#94501f'), decay = Math.exp(-(mh / h) / run);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const o = j * w + i, x = (i + 0.5) / w * mw, y = (h - 0.5 - j) / h * mh, f = fbm(x * 9, y * 9, seed, 4), g = noise(x * 46, y * 46, seed + 5);
      const s = step(0.56, 0.72, f * 0.62 + g * 0.16 + source(x, y, o) * 0.5) * amount;
      carry[i] = Math.max(carry[i] * decay, s * (0.35 + 0.65 * noise(x * 30, 3.1, seed + 9)));
      const drip = carry[i] * step(0.30, 0.75, noise(x * 24, y * 0.8, seed + 21)) * 0.62, q = [mix(a[0], b[0], g * 0.8), mix(a[1], b[1], g * 0.8), mix(a[2], b[2], g * 0.8)];
      this.lay(o, c, clamp(drip) * 0.75, 0.25); this.lay(o, q.map((v) => v * dark), clamp(s), 0);
      this.ro[o] = mix(this.ro[o], 0.92, clamp(s + drip * 0.4)); this.z[o] += (g - 0.5) * 0.004 * s; this.e[o] *= 1 - clamp(s);
    }
    return this;
  }
  /** Rain streaks from ledges at the heights in `from`, grime at the foot. */
  weather({ seed = 1, streak = 0.35, foot = 0.5, from = [this.mh], reach = 3, tint = [0.16, 0.15, 0.13] } = {}) {
    return this.each((x, y, i) => {
      let s = 0; for (const top of from) if (y < top) s = Math.max(s, Math.exp(-(top - y) / reach) * step(0.42, 0.80, noise(x * 7, y * 0.12, seed) * 0.6 + noise(x * 26, y * 0.3, seed + 3) * 0.45));
      this.lay(i, tint, s * streak * (1 - this.e[i] * 0.7), this.t[i]);
      const f = Math.exp(-y / 0.55) * (0.45 + 0.75 * fbm(x * 2.1, y * 3, seed + 7)); this.lay(i, [0.17, 0.155, 0.13], clamp(f * foot), 0.2); this.ro[i] = mix(this.ro[i], 0.85, clamp(f * foot));
    });
  }
  mottle(seed, scale = 1.3, depth = 0.14) { return this.each((x, y, i) => this.tone(i, 1 + (fbm(x * scale, y * scale, seed) - 0.5) * 2 * depth)); }

  /** Shade in the hollows, from the height itself. */
  hollow(radius = 3, gain = 6) {
    const { w, h, z } = this, tmp = new Float32Array(w * h), out = new Float32Array(w * h), n = radius * 2 + 1;
    for (let j = 0; j < h; j++) { let s = 0; for (let i = -radius; i <= radius; i++) s += z[j * w + clamp(i, 0, w - 1)]; for (let i = 0; i < w; i++) { tmp[j * w + i] = s / n; s += z[j * w + Math.min(w - 1, i + radius + 1)] - z[j * w + Math.max(0, i - radius)]; } }
    for (let i = 0; i < w; i++) { let s = 0; for (let j = -radius; j <= radius; j++) s += tmp[clamp(j, 0, h - 1) * w + i]; for (let j = 0; j < h; j++) { out[j * w + i] = s / n; s += tmp[Math.min(h - 1, j + radius + 1) * w + i] - tmp[Math.max(0, j - radius) * w + i]; } }
    for (let i = 0; i < w * h; i++) this.tone(i, clamp(1 - (out[i] - z[i]) * gain, 0.35, 1.12) * (1 - this.e[i]) + this.e[i]);
    return this;
  }
}

/** Mean width of a capital, in parts of the font size. */
const EM = { 'Arial Black': 0.80, Impact: 0.55, Consolas: 0.55, Arial: 0.68, 'Segoe Print': 0.72 };
/** Collects shapes in metres, y up, and writes them as three pictures: colour, properties, height. */
export class Pen {
  constructor(mw, mh) { this.mw = mw; this.mh = mh; this.c = []; this.m = []; this.z = []; this.defs = []; this.blurs = new Set(); }
  put(shape, { c = null, t = 0, e = 0, r = 0.6, z = null, o = 1, blur = 0, stroke = 0 }) {
    const grey = (v) => Math.round(clamp(v) * 255), f = blur ? ` filter="url(#b${String(blur).replace('.', '_')})"` : ''; if (blur) this.blurs.add(blur);
    const paint = (col) => (stroke ? `fill="none" stroke="${col}" stroke-width="${stroke}" stroke-linejoin="round" stroke-linecap="round"` : `fill="${col}"`);
    if (c) { this.c.push(shape.replace('@', `${paint(c)} opacity="${o}"${f}`)); this.m.push(shape.replace('@', `${paint(`rgb(${grey(t)},${grey(e)},${grey(r)})`)} opacity="${o}"${f}`)); }
    if (z !== null) { const v = grey(z / 0.5 + 0.5); this.z.push(shape.replace('@', `${paint(`rgb(${v},${v},${v})`)}${f}`)); }
    return this;
  }
  rect(x, y, w, h, s) { return this.put(`<rect x="${x}" y="${this.mh - y - h}" width="${w}" height="${h}" rx="${s.round ?? 0}" @/>`, s); }
  circle(x, y, r, s) { return this.put(`<circle cx="${x}" cy="${this.mh - y}" r="${r}" @/>`, s); }
  /** Path in metres with y DOWN from the top, as SVG has it. */
  path(d, s) { return this.put(`<path d="${d}" @/>`, s); }
  text(str, x, y, size, s) {
    const { font = 'Arial Black', anchor = 'middle', weight = 900, wide = 0, turn = 0 } = s; if (wide) size = Math.min(size, wide / (str.length * (EM[font] ?? 0.62)));
    const safe = str.replace(/&/g, '&amp;').replace(/</g, '&lt;'), Y = this.mh - y;
    return this.put(`<text x="${x}" y="${Y}" font-family="${font}" font-weight="${weight}" font-size="${size}" text-anchor="${anchor}"${turn ? ` transform="rotate(${turn} ${x} ${Y})"` : ''} @>${safe}</text>`, s);
  }
  /** Characters under one another. */
  column(str, x, top, size, s) { [...str].forEach((ch, i) => this.text(ch, x, top - size * (0.9 + i * 1.08), size, s)); return this; }
  layers() {
    const k = 100, head = `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(this.mw * k)}" height="${Math.round(this.mh * k)}" viewBox="0 0 ${this.mw} ${this.mh}"><defs>${[...this.blurs].map((b) => `<filter id="b${String(b).replace('.', '_')}" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${b}"/></filter>`).join('')}${this.defs.join('')}</defs>`;
    return [this.c, this.m, this.z].map((l) => `${head}${l.join('')}</svg>`);
  }
}
