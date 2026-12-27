// Race liveries painted by code. Each car gets one picture that the shader projects onto its shell from the
// left, the right, above, the front and the back, so graphics stay sharp whatever the source model's texture
// layout was, and follow the player's paint: red marks the accent colour, green white, blue black.
// Every name and mark is invented.
import sharp from 'sharp';

export const WIDTH = 2048, HEIGHT = 1152;
/** Cells in pixels: x, y, w, h. The shader in car-materials.ts uses the same layout. */
const CELLS = { left: [0, 0, 2048, 320], right: [0, 320, 2048, 320], top: [0, 640, 2048, 320], front: [0, 960, 1024, 192], rear: [1024, 960, 1024, 192] };
export const ACCENT = '#ff0000', WHITE = '#00ff00', BLACK = '#0000ff', NONE = '#000000';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const FONTS = { block: ["'Arial Black', Arial, sans-serif", 900], poster: ['Impact, sans-serif', 400], plain: ["'Segoe UI', Arial, sans-serif", 700], narrow: ["'Arial Narrow', Arial, sans-serif", 700], hand: ["'Segoe Script', cursive", 700], jp: ["'Yu Gothic', 'Meiryo', sans-serif", 700] };

/** One projection. Points are metres on the car: (z, y) on the sides, (z, x) from above, (x, y) front and rear. */
class View {
  constructor(name, box) {
    const [x, y, w, h] = CELLS[name], [hx, hz, lo, hi] = box; this.name = name; this.cell = { x, y, w, h }; this.out = [];
    const ua = name === 'top' || name === 'left' || name === 'right' ? w / (2 * hz) : w / (2 * hx), ub = name === 'top' ? h / (2 * hx) : h / (hi - lo);
    const flip = name === 'right' || name === 'front';
    this.ua = ua; this.ub = ub; this.flip = flip ? -1 : 1;
    this.at = ([a, b]) => [w / 2 + this.flip * a * ua, name === 'top' ? h / 2 - b * ub : h - (b - lo) * ub];
  }
  pts(list) { return list.map((p) => this.at(p).map((v) => v.toFixed(1)).join(',')).join(' '); }
  poly(list, c) { this.out.push(`<polygon points="${this.pts(list)}" fill="${c}"/>`); return this; }
  /** Closed or open smooth curve through the points. */
  blob(list, c) { return this.poly(smooth(list, true), c); }
  line(list, width, c, { curve = false } = {}) {
    // Widths are metres; the cell is not square, so the line is drawn as a ribbon.
    const p = curve ? smooth(list, false) : list, up = [], down = [];
    for (let i = 0; i < p.length; i++) {
      const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, w = (Array.isArray(width) ? width[0] + ((width[1] - width[0]) * i) / (p.length - 1) : width) / 2;
      up.push([p[i][0] - (dy / l) * w, p[i][1] + (dx / l) * w]); down.unshift([p[i][0] + (dy / l) * w, p[i][1] - (dx / l) * w]);
    }
    return this.poly([...up, ...down], c);
  }
  disc([a, b], r, c, { ry = r } = {}) { const [x, y] = this.at([a, b]); this.out.push(`<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="${(r * this.ua).toFixed(1)}" ry="${(ry * this.ub).toFixed(1)}" fill="${c}"/>`); return this; }
  rect(a0, b0, a1, b1, c, slant = 0) { return this.poly([[a0 - slant * this.flip * 0, b0], [a1, b0], [a1 + slant, b1], [a0 + slant, b1]], c); }
  /**
   * Text of cap height `size` metres, centred on a point. `dir` turns it by degrees; from above, 0 reads along the
   * car and 'back' is upright for someone following it.
   */
  text(p, size, str, c, { font = 'block', skew = 0, stretch = 1, dir = 0, outline = null, spacing = 0, anchor = 'middle' } = {}) {
    const [x, y] = this.at(p), k = size / 0.716, [family, weight] = FONTS[font], a = ((dir === 'back' ? 90 : dir) * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a), t = Math.tan((skew * Math.PI) / 180);
    // Local metres (right, up) to pixels, through the turn and the slant.
    const m = (r, u) => { const rr = r * stretch + u * t; return [(rr * cos - u * sin) * this.ua, -(rr * sin + u * cos) * this.ub]; };
    const [ex, ey] = m(k / 100, 0), [fx, fy] = m(0, -k / 100), [ox, oy] = m(0, -size / 2);
    const attrs = `transform="matrix(${[ex, ey, fx, fy, x + ox, y + oy].map((v) => v.toFixed(5)).join(' ')})" font-family="${family}" font-weight="${weight}" font-size="100" text-anchor="${anchor}" letter-spacing="${spacing}"`;
    if (outline) this.out.push(`<text ${attrs} fill="${outline[0]}" stroke="${outline[0]}" stroke-width="${outline[1]}" stroke-linejoin="round">${esc(str)}</text>`);
    this.out.push(`<text ${attrs} fill="${c}">${esc(str)}</text>`); return this;
  }
  svg() { const { x, y, w, h } = this.cell; return `<svg x="${x}" y="${y}" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" overflow="hidden">${this.out.join('')}</svg>`; }
}

/** Points on a Catmull-Rom curve through the list. */
export function smooth(list, closed, steps = 10) {
  const n = list.length, out = [], at = (i) => (closed ? list[((i % n) + n) % n] : list[Math.min(n - 1, Math.max(0, i))]);
  for (let i = 0; i < (closed ? n : n - 1); i++) for (let s = 0; s < steps; s++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)], t = s / steps, tt = t * t, ttt = tt * t;
    out.push([0, 1].map((k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * tt + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * ttt)));
  }
  if (!closed) out.push(list[n - 1]);
  return out;
}

/** The canvas a recipe paints on. `sides` runs once for the left and once for the right. */
export class Livery {
  constructor(box) { this.box = box; this.views = Object.fromEntries(Object.keys(CELLS).map((n) => [n, new View(n, box)])); }
  get top() { return this.views.top; } get front() { return this.views.front; } get rear() { return this.views.rear; }
  sides(fn) { for (const v of [this.views.left, this.views.right]) fn(v); return this; }
  /** The same shape on both halves seen from above. */
  halves(fn) { for (const sg of [1, -1]) fn(this.views.top, sg); return this; }
}

/** `design(livery, shape)` paints; `box` is half width, half length, bottom and top in metres. */
export async function paintLivery({ box, design }, shape) {
  const l = new Livery(box); design(l, shape);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}"><rect width="100%" height="100%" fill="#000"/>${Object.values(l.views).map((v) => v.svg()).join('')}</svg>`;
  const png = sharp(Buffer.from(svg)).removeAlpha();
  if (process.env.LIVERY_OUT) await png.clone().png().toFile(process.env.LIVERY_OUT);
  return { webp: await png.webp({ quality: 88, effort: 6, smartSubsample: true }).toBuffer(), box: [...box] };
}
