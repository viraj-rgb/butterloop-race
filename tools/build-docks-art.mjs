// Paints every man-made surface of the harbour into one picture. Usage: node tools/build-docks-art.mjs [preview dir] [cell name filter]
// public/assets/tex/docks_atlas_c.webp  colour, alpha = how much of the game's own paint shows (0.1 none to 1 all)
// public/assets/tex/docks_atlas_n.webp  half size: R,G = normal xy, B = roughness, alpha = glow (0.1 none to 1 full)
// src/render/places/docks-atlas.ts      where each piece lies
import fs from 'node:fs';
import sharp from 'sharp';
import { clamp } from './build-docks-paint.mjs';
import { posters, roadSign, shopFront, upstairs, vending } from './build-docks-shops.mjs';
import { boxBlind, boxDoors, boxSide, hull, reeferUnit, shutter } from './build-docks-steel.mjs';
import { brick, cast, cladding, fitting, mural, panes, wayIn } from './build-docks-walls.mjs';

const W = 2048, H = 4096, C = new Uint8Array(W * H * 4), N = new Uint8Array((W / 2) * (H / 2) * 4), [preview, only] = process.argv.slice(2), cells = {};
/** Name, place and size in pixels, painter. */
const JOBS = [];
const row = (y, h, list) => { let x = 0; for (const [name, w, make] of list) { JOBS.push({ name, x, y, w, h, make: () => make(w, h) }); x += w; if (x > W) throw new Error(`Row ${y} is too wide at ${name}`); } };
row(0, 216, [['long0', 1024, (w, h) => boxSide(w, h, 12.19, 11)], ['long1', 1024, (w, h) => boxSide(w, h, 12.19, 12, 'fold', 1.25)]]);
row(216, 216, [['long2', 1024, (w, h) => boxSide(w, h, 12.19, 13, 'fold', 0.7)], ['long3', 1024, (w, h) => boxSide(w, h, 12.19, 14, 'fold', 1.05)]]);
row(432, 216, [['reefer', 1024, (w, h) => boxSide(w, h, 12.19, 15, 'reefer')], ['tarp', 1024, (w, h) => boxSide(w, h, 12.19, 16, 'tarp')]]);
row(648, 216, [0, 1, 2, 3].map((k) => [`short${k}`, 512, (w, h) => boxSide(w, h, 6.06, 21 + k, 'fold', 0.7 + k * 0.2)]));
row(864, 224, [...[0, 1, 2, 3].map((k) => [`doors${k}`, 256, (w, h) => boxDoors(w, h, 31 + k, 0.7 + k * 0.2)]), ['blind0', 256, (w, h) => boxBlind(w, h, 41)], ['blind1', 256, (w, h) => boxBlind(w, h, 42, 1.2)], ['unit0', 256, (w, h) => reeferUnit(w, h, 43)], ['unit1', 256, (w, h) => reeferUnit(w, h, 44)]]);
row(1088, 512, [['clad0', 256, (w, h) => cladding(w, h, 51, 0.7)], ['clad1', 256, (w, h) => cladding(w, h, 52, 1.1)], ['clad2', 256, (w, h) => cladding(w, h, 53, 0.9, true)], ['clad3', 256, (w, h) => cladding(w, h, 54, 0.8, true)],
  ['brick0', 256, (w, h) => brick(w, h, 55)], ['brick1', 256, (w, h) => brick(w, h, 56, 'lit')], ['brick2', 256, (w, h) => brick(w, h, 57, 'dark')], ['cast0', 256, (w, h) => cast(w, h, 58)]]);
row(1600, 256, [['shut0', 256, (w, h) => shutter(w, h, 61, 'plain')], ['shut1', 256, (w, h) => shutter(w, h, 62, 'number', '07')], ['shut2', 256, (w, h) => shutter(w, h, 63, 'tag')], ['shut3', 256, (w, h) => shutter(w, h, 64, 'rusty')], ['way0', 128, (w, h) => wayIn(w, h, 65, ['EXIT', '#1f8a4a'])], ['way1', 128, (w, h) => wayIn(w, h, 66, ['STAFF', '#b3281c'])], ['cast1', 256, (w, h) => cast(w, h, 59, true)], ['bills0', 128, (w, h) => posters(w, h, 67)], ['bills1', 128, (w, h) => posters(w, h, 70)]]);
for (const [k, kind] of ['ac', 'cabinet', 'louvre', 'meters'].entries()) JOBS.push({ name: kind, x: 1792 + (k % 2) * 128, y: 1600 + Math.floor(k / 2) * 128, w: 128, h: 128, make: () => fitting(128, 128, 71 + k, kind) });
row(1856, 384, [['koi', 682, (w, h) => mural(w, h, 81, 'koi')], ['neko', 682, (w, h) => mural(w, h, 82, 'neko')], ['stax', 682, (w, h) => mural(w, h, 83, 'stax')]]);
row(2240, 256, ['noodle', 'pub', 'arcade', 'store'].map((k, i) => [k, 512, (w, h) => shopFront(w, h, 91 + i, k)]));
row(2496, 256, ['karaoke', 'grill', 'cafe', 'shut'].map((k, i) => [k, 512, (w, h) => shopFront(w, h, 95 + i, k)]));
const UP = ['plain', 'tile', 'balcony', 'office', 'board', 'tile', 'balcony', 'plain', 'office', 'board'];
for (const [a, y] of [[0, 2752], [5, 3008]]) row(y, 256, [0, 1, 2, 3, 4].map((k) => [`up${a + k}`, 384, (w, h) => upstairs(w, h, 101 + a + k, UP[a + k])]));
for (const k of [0, 1, 2, 3]) JOBS.push({ name: `vend${k}`, x: 1920, y: 2752 + k * 128, w: 128, h: 128, make: () => vending(128, 128, 120 + k) });
row(3264, 256, [['hull0', 1024, (w, h) => hull(w, h, 131)], ['hull1', 1024, (w, h) => hull(w, h, 132)]]);
row(3520, 256, [['panes0', 512, (w, h) => panes(w, h, 141, true)], ['panes1', 512, (w, h) => panes(w, h, 142, false)], ['panes2', 512, (w, h) => panes(w, h, 143, true)], ['shut4', 256, (w, h) => shutter(w, h, 144, 'number', '12')], ['shut5', 256, (w, h) => shutter(w, h, 145, 'tag')]]);
row(3776, 256, [['signA', 682, (w, h) => roadSign(w, h, 151, [['夜市', 'Night Market', 'up', 'P 400'], ['港', 'Berths 1-6', 'left', '']])], ['signB', 682, (w, h) => roadSign(w, h, 152, [['出口', 'City Exit', 'right', '7'], ['倉庫', 'Warehouses', 'up', '']])], ['signC', 682, (w, h) => roadSign(w, h, 153, [['大橋', 'Harbour Bridge', 'up', 'B 12']])]]);

/** Edge pixels are repeated outward inside the cell, so neighbours do not bleed in from afar. */
const INSET = 2;
for (const j of JOBS) {
  cells[j.name] = [(j.x + INSET) / W, 1 - (j.y + j.h - INSET) / H, (j.x + j.w - INSET) / W, 1 - (j.y + INSET) / H];
  if (only && !new RegExp(only).test(j.name)) continue;
  const s = await j.make(), { w, h } = j, px = (w / s.mw), py = (h / s.mh);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, o = ((j.y + y) * W + j.x + x) * 4; for (let k = 0; k < 3; k++) C[o + k] = Math.round(clamp(s.rgb[i * 3 + k]) * 255); C[o + 3] = Math.round((0.1 + 0.9 * clamp(s.t[i])) * 255); }
  const z = (x, y) => s.z[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))];
  for (let y = 0; y < h / 2; y++) for (let x = 0; x < w / 2; x++) {
    let nx = 0, ny = 0, ro = 0, e = 0;
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const X = x * 2 + dx, Y = y * 2 + dy, a = -(z(X + 1, Y) - z(X - 1, Y)) * px / 2, b = (z(X, Y + 1) - z(X, Y - 1)) * py / 2, l = Math.hypot(a, b, 1); nx += a / l; ny += b / l; ro += s.ro[Math.min(h - 1, Y) * w + Math.min(w - 1, X)]; e += s.e[Math.min(h - 1, Y) * w + Math.min(w - 1, X)]; }
    const o = ((j.y / 2 + y) * (W / 2) + j.x / 2 + x) * 4; N[o] = Math.round((nx / 8 + 0.5) * 255); N[o + 1] = Math.round((ny / 8 + 0.5) * 255); N[o + 2] = Math.round(clamp(ro / 4) * 255); N[o + 3] = Math.round((0.1 + 0.9 * clamp(e / 4)) * 255);
  }
  if (preview) { const crop = (buf, sw, r, name) => sharp(buf, { raw: { width: sw, height: buf.length / sw / 4, channels: 4 } }).extract(r).removeAlpha().jpeg({ quality: 92 }).toFile(`${preview}/${j.name}_${name}.jpg`); await crop(C, W, { left: j.x, top: j.y, width: w, height: h }, 'c'); }
  process.stdout.write(`${j.name} `);
}
if (only) process.exit(0);
const out = 'public/assets/tex/docks_atlas';
await sharp(C, { raw: { width: W, height: H, channels: 4 } }).webp({ quality: 82, alphaQuality: 70, smartSubsample: true, effort: 6 }).toFile(`${out}_c.webp`);
await sharp(N, { raw: { width: W / 2, height: H / 2, channels: 4 } }).webp({ quality: 88, alphaQuality: 80, smartSubsample: true, effort: 6 }).toFile(`${out}_n.webp`);
fs.writeFileSync('src/render/places/docks-atlas.ts', `/** Written by tools/build-docks-art.mjs: where each piece lies in the harbour's atlas, as u0, v0, u1, v1. */\nexport const ATLAS = {\n${Object.entries(cells).map(([k, v]) => `  ${k}: [${v.map((q) => +q.toFixed(6)).join(', ')}],`).join('\n')}\n} as const;\nexport type AtlasCell = keyof typeof ATLAS;\n`);
console.log('\n', ['c', 'n'].map((k) => `${k} ${(fs.statSync(`${out}_${k}.webp`).size / 1024).toFixed(0)} KB`).join(', '));
