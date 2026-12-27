// Packs Poly Haven (CC0) scans for the web. Usage: node tools/build-textures.mjs <raw dir> <out dir>
// <name>_c.webp  colour (sRGB)   <name>_n.webp  R,G = normal xy (GL), B = roughness
import sharp from 'sharp';
import fs from 'node:fs';
const [raw, out] = process.argv.slice(2);
fs.mkdirSync(`${out}/tex`, { recursive: true });
const set = { asphalt_04: 1024, leafy_grass: 1024, leaves_forest_ground: 1024, rock_face_03: 1024, gravel_floor_02: 512, rock_wall_08: 1024, grey_roof_tiles: 1024, dark_wooden_planks: 512, white_plaster_02: 512, concrete_wall_006: 1024, sakura_bark: 512,
  red_sand: 1024, red_dirt_mud_01: 1024, cliff_side: 1024, dry_ground_rocks: 1024, concrete_floor_worn_001: 1024, damaged_concrete_floor: 1024, container_side: 512, corrugated_iron_03: 512 };
await Promise.all(Object.entries(set).filter(([n]) => fs.existsSync(`${raw}/tex/${n}`)).map(async ([n, size]) => {
  const f = (m) => `${raw}/tex/${n}/${m}.jpg`;
  await sharp(f('diffuse')).resize(size, size).webp({ quality: 80, smartSubsample: true }).toFile(`${out}/tex/${n}_c.webp`);
  const nor = await sharp(f('nor_gl')).resize(size, size).removeAlpha().raw().toBuffer();
  const rough = await sharp(f('rough')).resize(size, size).greyscale().raw().toBuffer();
  const px = Buffer.alloc(size * size * 3);
  for (let i = 0; i < size * size; i++) { px[i * 3] = nor[i * 3]; px[i * 3 + 1] = nor[i * 3 + 1]; px[i * 3 + 2] = rough[i]; }
  await sharp(px, { raw: { width: size, height: size, channels: 3 } }).webp({ quality: 88, smartSubsample: true, effort: 5 }).toFile(`${out}/tex/${n}_n.webp`);
}));

// Skies: Radiance HDR equirect to an 8-bit webp with a soft shoulder: stored = (x / (1 + x)) ^ (1/2.2).
function readHdr(file) {
  const b = fs.readFileSync(file); let p = 0; const line = () => { let s = ''; while (b[p] !== 10) s += String.fromCharCode(b[p++]); p++; return s; };
  let l; do l = line(); while (l !== ''); const [, h, , w] = line().split(' ').map((v) => (isNaN(+v) ? v : +v));
  const o = new Float32Array(w * h * 3), row = new Uint8Array(w * 4);
  for (let y = 0; y < h; y++) {
    p += 4;
    for (let c = 0; c < 4; c++) for (let x = 0; x < w;) { let n = b[p++]; if (n > 128) { n -= 128; const v = b[p++]; while (n--) row[c * w + x++] = v; } else while (n--) row[c * w + x++] = b[p++]; }
    for (let x = 0; x < w; x++) { const e = row[3 * w + x]; const f = e ? 2 ** (e - 136) : 0; for (let c = 0; c < 3; c++) o[(y * w + x) * 3 + c] = row[c * w + x] * f; }
  }
  return { w, h, o };
}
for (const name of fs.readdirSync(`${raw}/hdri`)) {
  const { w, h, o } = readHdr(`${raw}/hdri/${name}`); const id = name.replace('_puresky.hdr', '');
  let best = 0, bi = 0; const avg = [0, 0, 0];
  const keep = Math.round(h * 0.5625); // horizon plus a little below it
  const px = Buffer.alloc(w * keep * 3);
  for (let i = 0; i < w * keep; i++) {
    const L = o[i * 3] + o[i * 3 + 1] + o[i * 3 + 2]; if (L > best) { best = L; bi = i; }
    for (let c = 0; c < 3; c++) { const v = Math.max(0, o[i * 3 + c]); avg[c] += v; px[i * 3 + c] = Math.round(Math.pow(v / (1 + v), 1 / 2.2) * 255); }
  }
  await sharp(px, { raw: { width: w, height: keep, channels: 3 } }).webp({ quality: 95, smartSubsample: true }).toFile(`${out}/sky_${id}.webp`);
  console.log(id, w, h, 'sun u,v', ((bi % w) / w).toFixed(4), (Math.floor(bi / w) / h).toFixed(4), 'peak', best / 3, 'avg', avg.map((a) => (a / (w * keep)).toFixed(3)).join());
}
