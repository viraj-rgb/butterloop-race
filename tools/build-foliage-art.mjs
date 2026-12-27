// Draws the leaf and grass textures from scratch (own work). Usage: node tools/build-foliage-art.mjs <out dir>
import sharp from 'sharp';
const out = process.argv[2];
let seed = 7; const R = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const rnd = (a, b) => a + R() * (b - a);
const hsl = (h, s, l) => `hsl(${h.toFixed(0)},${s.toFixed(0)}%,${l.toFixed(0)}%)`;
const S = 512;

function mapleLeaf() { // seven-lobed outline, unit size
  const pts = []; const lobes = [[-90, 1], [-52, 0.92], [-128, 0.92], [-12, 0.72], [-168, 0.72], [28, 0.42], [152, 0.42]].sort((a, b) => a[0] - b[0]);
  lobes.forEach(([a, l], i) => {
    const r = (a * Math.PI) / 180, n = lobes[(i + 1) % lobes.length], w = 0.17;
    const side = (d, k) => { const x = Math.cos(r) * l * k - Math.sin(r) * d, y = Math.sin(r) * l * k + Math.cos(r) * d; return [x, y]; };
    pts.push(side(-w * 0.75, 0.5), [Math.cos(r) * l, Math.sin(r) * l], side(w * 0.75, 0.5));
    if (i < lobes.length - 1) { const m = ((a + n[0]) / 2) * Math.PI / 180; pts.push([Math.cos(m) * 0.24, Math.sin(m) * 0.24]); }
  });
  return `M${pts.map((p) => p.map((v) => v.toFixed(3)).join(' ')).join('L')}Z`;
}
const MAPLE = mapleLeaf();
const PETAL = 'M0 0C-.55 -.25 -.5 -.95 -.12 -1L0 -.85L.12 -1C.5 -.95 .55 -.25 0 0Z';

/**
 * Sprays: one branch end each, growing up from the bottom centre of its cell, so a card can be hung on a twig by its lower edge.
 * `leaf(x, y, angle, depth)` draws a leaf; depth 0 is the back of the spray, 1 the front.
 */
const D = Math.PI / 180, BASE = [S / 2, S - 6];
function sprayLeaves({ length, sides, spread, sub, step, leaf, stem, width = 6, droop = 0, sway = 0.12, pairs = true, layers = 3, start = 0.1, every = 1, fullness = 0.8 }) {
  const lines = [], leaves = [];
  const walk = (x, y, a, len, w, level, depth) => {
    const n = Math.max(3, Math.round(len / step)); let px = x, py = y, ang = a;
    const bend = rnd(-sway, sway);
    for (let i = 1; i <= n; i++) {
      const f = i / n; ang += bend / n * 3 + droop * Math.sign(Math.cos(ang) || 1) / n * (level + 0.3);
      const nx = px + Math.cos(ang) * step, ny = py + Math.sin(ang) * step;
      lines.push(`<path d="M${px.toFixed(1)} ${py.toFixed(1)}L${nx.toFixed(1)} ${ny.toFixed(1)}" stroke="${stem}" stroke-width="${Math.max(1.1, w * (1 - f * 0.7)).toFixed(1)}" stroke-linecap="round"/>`);
      px = nx; py = ny;
      if (level < sub && f > start && f < 0.92 && i % every === 0 && R() < sides) { const sd = pairs ? [-1, 1] : [i % 2 ? 1 : -1]; for (const q of sd) if (R() < 0.86) walk(px, py, ang + q * rnd(...spread) * D, len * (level ? 0.5 : 0.62) * (1.08 - f * 0.72) * rnd(0.8, 1.15), w * 0.55, level + 1, depth); }
      if (level > 0 || f > 0.3) for (const q of [-1, 1]) if (R() < fullness) leaves.push([px, py, ang + q * rnd(35, 95) * D, depth + rnd(-0.35, 0.35)]);
    }
    leaves.push([px, py, ang, depth + 0.1]);
  };
  for (let l = 0; l < layers; l++) walk(BASE[0] + rnd(-5, 5), BASE[1], -90 * D + rnd(-10, 10) * D, length * rnd(0.9, 1.05), width, 0, layers > 1 ? l / (layers - 1) : 0.6);
  leaves.sort((a, b) => a[3] - b[3]);
  const inside = leaves.filter(([x, y]) => x > 20 && x < S - 20 && y > 20 && y < S - 4);
  const half = Math.floor(inside.length * 0.45), draw = (l) => l.map(([x, y, a, d]) => leaf(x, y, a / D + 90, Math.max(0, Math.min(1, d)))).join('');
  return `<g fill="none">${lines.slice(0, lines.length / 2).join('')}</g>${draw(inside.slice(0, half))}<g fill="none">${lines.slice(lines.length / 2).join('')}</g>${draw(inside.slice(half))}`;
}
const put = (x, y, a, sx, sy, body) => `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${a.toFixed(0)}) scale(${sx.toFixed(2)} ${sy.toFixed(2)})">${body}</g>`;
// Golden, so that a plant's tint can turn it anywhere from yellow-green to crimson.
const mapleAt = (x, y, a, d) => { const s = rnd(23, 35), l = 27 + d * 24 + rnd(-5, 7), h = rnd(12, 36); return put(x, y, a + rnd(-30, 30), s * rnd(0.55, 1), s, `<path d="${MAPLE}" transform="translate(0 -.75)" fill="${hsl(h, rnd(72, 90), l)}"/><path d="M0 .1L0 -1.5M0 -.75L.62 -1.25M0 -.75L-.62 -1.25" stroke="${hsl(h + 6, 72, l * 1.25)}" stroke-width=".045" fill="none"/>`); };
const blossom = (x, y, d) => { const s = rnd(11, 17), l = 76 + d * 15 + rnd(-6, 3), h = rnd(338, 352); let p = ''; for (let k = 0; k < 5; k++) p += `<path d="${PETAL}" transform="rotate(${k * 72})" fill="${hsl(h, rnd(50, 76), l + rnd(-3, 3))}"/>`; return put(x, y, rnd(0, 72), s * rnd(0.6, 1), s, `${p}<circle r=".2" fill="${hsl(342, 66, 58)}"/>`); };
const sakuraAt = (x, y, a, d) => Array.from({ length: 4 }, () => blossom(x + rnd(-15, 15), y + rnd(-15, 15), d)).join('');
const OVATE = 'M0 .1C.36 -.12 .46 -.62 0 -1.5C-.46 -.62 -.36 -.12 0 .1Z';
const greenAt = (x, y, a, d) => { const s = rnd(15, 24), l = 14 + d * 20 + rnd(-4, 7), h = rnd(66, 98); return put(x, y, a + rnd(-20, 20), s * rnd(0.6, 1.05), s, `<path d="${OVATE}" fill="${hsl(h, rnd(38, 58), l)}"/><path d="M0 0L0 -1.35" stroke="${hsl(72, 42, l + 12)}" stroke-width=".07"/>`); };
const BLADE = 'M0 0C.16 -.5 .13 -1.1 0 -1.7C-.13 -1.1 -.16 -.5 0 0Z';
const bambooAt = (x, y, a, d) => Array.from({ length: 4 }, (_, k) => { const s = rnd(17, 27), l = 15 + d * 19 + rnd(-4, 7); return put(x, y, 180 + rnd(-70, 70) + (a > 0 ? -18 : 18) + k, s * rnd(0.7, 1.1), s, `<path d="${BLADE}" fill="${hsl(rnd(72, 96), rnd(34, 50), l)}"/>`); }).join('');

/** Cedar: ropes of short needles hanging off a stem, thick enough to hide the trunk. */
function sugi() {
  let g = '';
  const rope = (x, y, a, len, l) => {
    let s = '', px = x, py = y, ang = a; const n = Math.round(len / 5);
    for (let i = 0; i < n; i++) {
      const f = i / n, nx = px + Math.cos(ang) * 5, ny = py + Math.sin(ang) * 5; ang += (0.055 * Math.sign(Math.cos(a))) * (0.4 + f) - 0.01 * Math.sign(Math.cos(a));
      s += `<path d="M${px.toFixed(1)} ${py.toFixed(1)}L${nx.toFixed(1)} ${ny.toFixed(1)}" stroke="${hsl(64, 30, l * 0.7)}" stroke-width="3.4"/>`; px = nx; py = ny;
      for (const sd of [-1, 1]) for (let q = 0; q < 2; q++) { const na = ang + sd * rnd(0.4, 1), nl = rnd(12, 21) * (1.15 - f * 0.55); s += `<path d="M${px.toFixed(1)} ${py.toFixed(1)}l${(Math.cos(na) * nl).toFixed(1)} ${(Math.sin(na) * nl).toFixed(1)}" stroke="${hsl(rnd(78, 112), rnd(26, 44), l + f * 7 + rnd(-5, 7))}" stroke-width="${rnd(2.2, 3.8).toFixed(1)}"/>`; }
    }
    return s;
  };
  for (let layer = 0; layer < 2; layer++) for (let k = 0; k < 7; k++) { const f = k / 7, y = 490 - f * 390, w = 90 + 150 * Math.sin(Math.min(1, f * 1.1 + 0.14) * Math.PI * 0.86); for (const sd of [-1, 1]) g += rope(256 + rnd(-6, 6), y + rnd(-22, 22), -Math.PI / 2 + sd * (0.72 + layer * 0.3 + rnd(-0.12, 0.12)), w * rnd(0.62, 1.12), 13 + layer * 9 + rnd(-2, 4)); }
  return `<g fill="none" stroke-linecap="round">${g}${rope(256, 130, -Math.PI / 2, 105, 28)}</g>`;
}
/** Pine: brushes of long needles standing up along crooked twigs. */
function pine() {
  const tufts = []; let wood = '';
  const twig = (x, y, a, len, w, lvl) => { let px = x, py = y, ang = a; const n = Math.round(len / 16); for (let i = 1; i <= n; i++) { ang += rnd(-0.2, 0.2); const nx = px + Math.cos(ang) * 16, ny = py + Math.sin(ang) * 16; if (nx < 48 || nx > 464 || ny < 48) break; wood += `<path d="M${px} ${py}L${nx} ${ny}" stroke="#4a3322" stroke-width="${Math.max(1.6, w * (1 - i / n * 0.75))}"/>`; px = nx; py = ny; if (lvl < 2 && i > 2 && R() < 0.46) twig(px, py, ang + (R() < 0.5 ? -1 : 1) * rnd(0.5, 1.05), len * rnd(0.35, 0.6), w * 0.6, lvl + 1); if (i > 3 && i % 4 === 0) tufts.push([px, py, ang]); } tufts.push([px, py, ang]); };
  for (let k = 0; k < 3; k++) twig(256 + rnd(-6, 6), 500, -Math.PI / 2 + (k - 1) * 0.5 + rnd(-0.1, 0.1), rnd(300, 420), 7, 0);
  let g = ''; const good = tufts.filter(([x, y]) => x > 62 && x < 450 && y > 62 && y < 490);
  good.forEach(([x, y, a], i) => { const t = i / good.length; for (let k = 0; k < 74; k++) { const na = a + rnd(-1.5, 1.5) * (0.5 + 0.5 * R()), nl = rnd(20, 40); g += `<path d="M${x.toFixed(1)} ${y.toFixed(1)}l${(Math.cos(na) * nl).toFixed(1)} ${(Math.sin(na) * nl).toFixed(1)}" stroke="${hsl(rnd(74, 108), rnd(28, 46), 13 + t * 9 + k / 64 * 14 + rnd(-3, 4))}" stroke-width="${rnd(1.2, 2.0).toFixed(1)}"/>`; } });
  return `<g fill="none" stroke-linecap="round">${wood}${g}</g>`;
}
/** Creeper hanging from its top edge, thinning towards the ends. */
function creeper() {
  let g = '';
  for (let k = 0; k < 26; k++) { let x = rnd(50, 462), y = 4, len = rnd(200, 490) * (1 - Math.abs(x - 256) / 520); const l = 13 + (k / 26) * 16; g += `<path d="M${x} 0q${rnd(-20, 20)} ${len / 2} ${rnd(-20, 20)} ${len}" stroke="#3a2c1c" stroke-width="2.4" fill="none"/>`; for (; y < len; y += rnd(8, 15)) { const s = rnd(11, 19) * (1.15 - 0.5 * y / 490); g += put(x + rnd(-15, 15), y, 180 + rnd(-60, 60), s, s, `<path d="M0 .2L.8 -.25L.45 -.6L0 -1.2L-.45 -.6L-.8 -.25Z" fill="${hsl(R() < 0.16 ? rnd(16, 42) : rnd(70, 104), rnd(34, 56), l + rnd(-4, 8))}"/>`); } }
  return g;
}
/** Leaves lying flat, thick in the middle of the drift and thin at its edge. */
function drift(n) {
  let g = ''; for (let i = 0; i < n; i++) { const t = i / n, a = rnd(0, 6.283), r = 236 * Math.pow(R(), 0.62) * (0.8 + 0.2 * Math.sin(a * 3 + 1)), s = rnd(15, 25), l = 20 + t * 26 + rnd(-8, 8); g += put(256 + Math.cos(a) * r, 256 + Math.sin(a) * r, rnd(0, 360), s * rnd(0.6, 1), s, `<path d="${MAPLE}" fill="${hsl(rnd(10, 38), rnd(54, 82), l)}"/>`); }
  return g;
}
// Fronds stand apart on the stem: the sky between them must survive the small mip levels.
const mapleSpray = () => sprayLeaves({ length: 470, sides: 0.95, spread: [38, 62], sub: 1, every: 4, step: 21, leaf: mapleAt, stem: '#4a2a1c', width: 6, layers: 1, start: 0.02, sway: 0.2, fullness: 0.72 });
const sakuraSpray = () => sprayLeaves({ length: 455, sides: 0.9, spread: [34, 62], sub: 1, every: 3, step: 32, leaf: sakuraAt, stem: '#33201d', width: 9, layers: 1, sway: 0.25, start: 0.05, fullness: 0.62 });
const greenSpray = () => sprayLeaves({ length: 470, sides: 0.95, spread: [35, 62], sub: 1, every: 4, step: 17, leaf: greenAt, stem: '#3a2d1b', width: 6, layers: 1, start: 0.02, sway: 0.2, fullness: 0.75 });
const art = {
  mapleA: mapleSpray(), mapleB: mapleSpray(), sakuraA: sakuraSpray(), sakuraB: sakuraSpray(),
  greenA: greenSpray(), greenB: greenSpray(), sugiA: sugi(), sugiB: sugi(),
  pineA: pine(), pineB: pine(), bambooA: sprayLeaves({ length: 460, sides: 0.9, spread: [28, 52], sub: 1, every: 3, step: 24, leaf: bambooAt, stem: '#6a7438', width: 4, layers: 1, droop: 0.35, fullness: 0.6 }), bambooB: sprayLeaves({ length: 430, sides: 0.9, spread: [35, 60], sub: 1, every: 3, step: 24, leaf: bambooAt, stem: '#6a7438', width: 4, layers: 2, droop: 0.5, fullness: 0.5 }),
  creeper: creeper(), driftA: drift(620), driftB: drift(330), bush: sprayLeaves({ length: 400, sides: 0.9, spread: [35, 75], sub: 2, step: 17, leaf: (x, y, a, d) => greenAt(x, y, a, d * 0.8).replace(/scale\(([\d.]+) ([\d.]+)\)/, (_, p, q) => `scale(${p * 0.62} ${q * 0.62})`), stem: '#3a2d1b', width: 6, layers: 4 }),
};
const cells = Object.entries(art), COLS = 4;
let svg = '';
cells.forEach(([, g], i) => { svg += `<svg x="${(i % COLS) * S}" y="${Math.floor(i / COLS) * S}" width="${S}" height="${S}" viewBox="0 0 ${S} ${S}">${g}</svg>`; });

async function save(name, w, h, body, fills) {
  // Bleed the average colour under transparent texels so mipmaps have no dark fringe.
  const img = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${body}</svg>`), { unlimited: true }).ensureAlpha().raw().toBuffer();
  const cols = fills.length;
  for (let c = 0; c < cols; c++) {
    const [x0, y0, x1, y1] = fills[c]; let r = 0, g = 0, b = 0, n = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * w + x) * 4; if (img[i + 3] > 200) { r += img[i]; g += img[i + 1]; b += img[i + 2]; n++; } }
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * w + x) * 4, a = img[i + 3] / 255; if (a < 1) { img[i] = img[i] * a + (r / n) * (1 - a); img[i + 1] = img[i + 1] * a + (g / n) * (1 - a); img[i + 2] = img[i + 2] * a + (b / n) * (1 - a); } }
  }
  await sharp(img, { raw: { width: w, height: h, channels: 4 } }).webp({ quality: name === 'leaves' ? 72 : 84, alphaQuality: name === 'leaves' ? 70 : 90, exact: true }).toFile(`${out}/${name}.webp`);
  await sharp(img, { raw: { width: w, height: h, channels: 4 } }).flatten({ background: '#7fa0c0' }).jpeg().toFile(`${process.argv[3]}/${name}.jpg`);
}
await save('leaves', S * COLS, S * COLS, svg, cells.map((_, i) => [(i % COLS) * S, Math.floor(i / COLS) * S, (i % COLS + 1) * S, (Math.floor(i / COLS) + 1) * S]));

// Grass sheet: four clumps side by side: short turf, tall green, plume grass, wild flowers.
const blade = (x, h, lean, w, col) => `<path d="M${x - w} 512Q${x + lean * 0.35} ${512 - h * 0.6} ${x + lean} ${512 - h}Q${x + lean * 0.35 + w} ${512 - h * 0.55} ${x + w} 512Z" fill="${col}"/>`;
const clump = (ox, n, hmin, hmax, lean, hue, sat, l0, l1, w = 4) => Array.from({ length: n }, (_, i) => { const t = i / n; const x = ox + 128 + rnd(-88, 88); return blade(x, rnd(hmin, hmax), rnd(-lean, lean) + (x - ox - 128) * 0.35, rnd(w * 0.6, w), hsl(rnd(...hue), rnd(...sat), l0 + (l1 - l0) * t + rnd(-4, 5))); }).join('');
let grass = clump(0, 110, 90, 250, 46, [66, 96], [34, 54], 13, 38) + clump(256, 90, 220, 440, 70, [58, 88], [32, 50], 14, 42);
grass += clump(512, 70, 200, 330, 60, [44, 62], [34, 48], 22, 48);
for (let k = 0; k < 13; k++) { // plumes
  const x = 512 + 128 + rnd(-60, 60), h = rnd(350, 470), lean = rnd(-34, 48), tx = x + lean, ty = 512 - h;
  grass += `<path d="M${x} 512Q${x + lean * 0.2} ${512 - h * 0.6} ${tx} ${ty}" stroke="${hsl(44, 38, 50)}" stroke-width="2.4" fill="none"/>`;
  for (let i = 0; i < 70; i++) { const f = R(), px = tx - lean * 0.3 * f + rnd(-2, 2), py = ty + f * 105, a = rnd(0.15, 0.75) * (R() < 0.5 ? -1 : 1), l = rnd(10, 26) * (0.5 + f); grass += `<path d="M${px} ${py}q${Math.sin(a) * l * 0.6} ${-l * 0.2} ${Math.sin(a) * l + 5} ${l * 0.55}" stroke="${hsl(rnd(34, 46), rnd(30, 50), rnd(66, 88))}" stroke-width="${rnd(1.2, 2.2)}" fill="none"/>`; }
}
grass += clump(768, 70, 80, 240, 46, [70, 100], [36, 54], 14, 36);
for (let k = 0; k < 30; k++) { const x = 768 + 128 + rnd(-95, 95), y = 512 - rnd(110, 290), c = [hsl(350, 72, 72), hsl(46, 90, 62), hsl(0, 0, 93), hsl(272, 48, 66)][k % 4]; grass += `<path d="M${x} ${y}L${x + rnd(-10, 10)} 512" stroke="${hsl(86, 40, 26)}" stroke-width="2"/>`; for (let p = 0; p < 6; p++) grass += `<ellipse cx="${x + Math.cos(p * 1.047) * 4}" cy="${y + Math.sin(p * 1.047) * 3}" rx="3.6" ry="2.7" fill="${c}"/>`; grass += `<circle cx="${x}" cy="${y}" r="2.2" fill="${hsl(42, 85, 45)}"/>`; }
await save('grass', 1024, 512, grass, [0, 1, 2, 3].map((i) => [i * 256, 0, (i + 1) * 256, 512]));
