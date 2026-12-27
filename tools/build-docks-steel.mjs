// Containers, doors, shutters and ship's plates for the harbour's atlas. See build-docks-art.mjs.
import { clamp, fbm, hex, mix, noise, Pen, rng, Sheet, step } from './build-docks-paint.mjs';

const H = 2.59, PITCH = 0.278, DEEP = 0.036;
/** Light from one side, painted in: lamps here are baked per corner and know nothing of folds. */
const crease = (x, pitch = PITCH) => { const p = ((x / pitch) % 1 + 1) % 1; return 1 - 0.20 * fold(x, pitch) - 0.26 * step(0.22, 0.30, p) * (1 - step(0.40, 0.48, p)) + 0.20 * step(0.74, 0.80, p) * (1 - step(0.92, 1, p)); };
/** Folded steel seen from outside: 0 on the outer flats, 1 in the hollows. */
const fold = (x, pitch = PITCH) => { const p = ((x / pitch) % 1 + 1) % 1; return step(0.24, 0.45, p) * (1 - step(0.76, 0.97, p)); };

function steelWear(s, seed, { worn = 1, rail = 0.16, top = 0.12 } = {}) {
  const r = rng(seed), knocks = Array.from({ length: 5 + Math.floor(r() * 5) }, () => [r() * s.mw, 0.3 + r() * (s.mh - 0.6), 0.12 + r() * 0.45, (r() - 0.35) * 0.05]);
  // Dents push the folds in or out, long scrapes come from the spreader and from neighbours.
  s.each((x, y, i) => { for (const [kx, ky, kr, kz] of knocks) { const d = Math.hypot(x - kx, (y - ky) * 1.3) / kr; if (d < 2.2) s.z[i] -= kz * Math.exp(-d * d * 1.6); } });
  const cuts = Array.from({ length: 7 }, () => [0.25 + r() * (s.mh - 0.5), r() * s.mw, 0.8 + r() * 4, 0.006 + r() * 0.03, (r() - 0.5) * 0.05]);
  s.each((x, y, i) => {
    const fade = fbm(x * 0.5, y * 0.8, seed + 31), chalk = step(0.45, 0.75, fbm(x * 1.6, y * 1.2, seed + 33));
    s.tone(i, 0.90 + 0.22 * fade); s.lay(i, [0.86, 0.85, 0.82], chalk * 0.10, 0.75);
    for (const [cy, cx, len, wide, slope] of cuts) { const d = Math.abs(y - cy - (x - cx) * slope); if (x > cx && x < cx + len && d < wide && s.z[i] > -0.02) s.lay(i, [0.62, 0.60, 0.57], step(wide, 0, d) * step(0.35, 0.6, noise(x * 14, y * 40, seed + 40)) * 0.8 * worn, 0.15); }
  });
  s.hollow(4, 5);
  s.rust((x, y) => 0.44 * step(rail + 0.10, 0, y) + 0.30 * step(s.mh - top - 0.06, s.mh, y) + 0.22 * step(0.10, 0, Math.min(x, s.mw - x)) + knocks.reduce((v, [kx, ky, kr]) => Math.max(v, 0.30 * Math.exp(-((x - kx) ** 2 + (y - ky) ** 2) / (kr * kr * 0.5))), 0), { seed, amount: worn, run: 0.9 });
  s.weather({ seed: seed + 50, streak: 0.26, foot: 0.55, from: [s.mh - top], reach: 2.2 });
}

/** The long side of a box. `kind`: folded steel, the smooth ribs of a reefer, or a laced tarpaulin. */
export async function boxSide(w, h, mw, seed, kind = 'fold', worn = 1) {
  const s = new Sheet(w, h, mw, H);
  s.each((x, y, i) => {
    const edge = y < 0.16 || y > H - 0.12 || x < 0.14 || x > mw - 0.14;
    if (kind === 'fold') { s.z[i] = edge ? 0 : -DEEP * fold(x - 0.14); s.ro[i] = 0.46; if (!edge) s.tone(i, crease(x - 0.14)); }
    else if (kind === 'reefer') { const p = (x / 0.115) % 1; s.z[i] = edge ? 0.004 : -0.010 * step(0.62, 0.72, p) * (1 - step(0.90, 1, p)); s.ro[i] = 0.38; }
    else { const g = Math.sin(x * 5.2 + Math.sin(y * 3) * 0.7) * 0.012 + (fbm(x * 2.2, y * 1.1, seed) - 0.5) * 0.07, tie = Math.exp(-60 * (((x / 0.45) % 1) - 0.5) ** 2) * step(0.9, 0.2, y); s.z[i] = edge ? 0.02 : g - tie * 0.05; s.ro[i] = 0.62; }
    if (!edge) return; s.tone(i, 0.86);
  });
  const p = new Pen(mw, H);
  // Rails, their seams, and the forklift pockets of a short box.
  p.rect(0, 0.155, mw, 0.012, { c: '#000', t: 0.4, o: 0.55 }).rect(0, H - 0.13, mw, 0.012, { c: '#000', t: 0.4, o: 0.5 });
  if (mw < 8) for (const x of [mw / 2 - 1.05, mw / 2 + 0.70]) p.rect(x, 0.02, 0.35, 0.115, { c: '#050505', r: 0.9, z: -0.12 });
  if (kind === 'tarp') { p.path(`M0 ${H - 0.42} ${Array.from({ length: Math.round(mw / 0.45) }, (_, k) => `L${k * 0.45 + 0.22} ${H - 0.18} L${k * 0.45 + 0.45} ${H - 0.42}`).join(' ')}`, { c: '#d8d2c0', stroke: 0.018, r: 0.8, z: 0.03 }); }
  await s.draw(p);
  steelWear(s, seed, { worn: kind === 'fold' ? worn : worn * 0.55 }); return s;
}

const FONT = 'Arial';
/** Small print every door carries: weights, warnings, plates. All invented. */
function smallPrint(p, r, x, y, w, ink = '#e9e6de') {
  const lines = ['MAX GROSS  30,480 KG', '           67,200 LB', 'TARE        3,890 KG', 'NET        26,590 KG', 'CU CAP     67.7 CU M'];
  lines.forEach((l, i) => p.text(l, x, y - i * 0.115, 0.082, { c: ink, r: 0.6, font: 'Consolas', anchor: 'start', weight: 700, o: 0.85 })); void r; void w;
}

/** Door end: two leaves, four locking bars with cams and handles, hinges, seals and stickers. */
export async function boxDoors(w, h, seed, worn = 1) {
  const W = 2.44, s = new Sheet(w, h, W, H), r = rng(seed);
  s.each((x, y, i) => {
    const post = x < 0.13 || x > W - 0.13 || y < 0.17 || y > H - 0.14, m = Math.abs(x - W / 2) < 0.012; if (post) { s.z[i] = 0.02; s.tone(i, 0.88); s.ro[i] = 0.5; return; }
    const v = (y - 0.17) / 0.46 % 1, leaf = Math.min(Math.abs(x - 0.13), Math.abs(x - W + 0.13), Math.abs(x - W / 2)); s.ro[i] = 0.45;
    s.z[i] = leaf < 0.09 ? 0 : -0.03 * step(0.18, 0.32, v) * (1 - step(0.68, 0.82, v)); if (leaf >= 0.09) s.tone(i, 1 - 0.14 * step(0.18, 0.32, v) * (1 - step(0.68, 0.82, v)) + 0.12 * step(0.14, 0.2, v) * (1 - step(0.28, 0.34, v)) - 0.24 * step(0.66, 0.72, v) * (1 - step(0.8, 0.86, v))); if (m) { s.z[i] = -0.05; s.lay(i, [0.05, 0.05, 0.05], 1, 0); }
  });
  const p = new Pen(W, H), black = { c: '#0d0d0e', r: 0.9 };
  p.rect(0.125, 0.165, 0.02, H - 0.30, black).rect(W - 0.145, 0.165, 0.02, H - 0.30, black).rect(0.13, 0.165, W - 0.26, 0.02, black).rect(0.13, H - 0.15, W - 0.26, 0.018, black);
  for (const x of [0.36, 0.92, 1.52, 2.08]) {
    p.rect(x - 0.034, 0.06, 0.068, H - 0.10, { c: '#000', o: 0.45, blur: 0.02 }).rect(x - 0.02, 0.05, 0.04, H - 0.09, { c: '#a9adb0', t: 0.35, r: 0.38, z: 0.05 }).rect(x - 0.013, 0.05, 0.012, H - 0.09, { c: '#dfe2e4', t: 0.3, r: 0.3, o: 0.8 });
    for (const y of [0.30, 0.92, 1.62, 2.22]) p.rect(x - 0.055, y, 0.11, 0.055, { c: '#7f8487', t: 0.4, r: 0.45, z: 0.06, round: 0.012 });
    for (const y of [0.035, H - 0.115]) p.rect(x - 0.06, y, 0.12, 0.085, { c: '#6f7376', t: 0.35, r: 0.5, z: 0.07, round: 0.015 });
  }
  for (const [x, d] of [[0.92, -1], [1.52, 1]]) for (const y of [1.12, 1.30]) p.rect(d < 0 ? x - 0.42 : x, y, 0.42, 0.038, { c: '#c6c9ca', t: 0.1, r: 0.3, z: 0.09, round: 0.012 }).rect((d < 0 ? x - 0.40 : x + 0.30), y - 0.02, 0.10, 0.075, { c: '#85898c', r: 0.4, z: 0.075 });
  for (const x of [0.055, W - 0.115]) for (const y of [0.34, 0.92, 1.52, 2.10]) p.rect(x, y, 0.075, 0.15, { c: '#8a8d8f', t: 0.55, r: 0.5, z: 0.05, round: 0.01 });
  smallPrint(p, r, 1.60, 1.98, 0.7); p.rect(0.18, 1.78, 0.30, 0.20, { c: '#d9a51a', r: 0.5 }).path(`M0.33 ${H - 1.95} L0.43 ${H - 1.80} L0.23 ${H - 1.80} Z`, { c: '#141414' });
  p.rect(1.60, 0.66, 0.26, 0.17, { c: '#c4c6c4', r: 0.35, z: 0.008 }); for (let k = 0; k < 4; k++) p.rect(1.63, 0.69 + k * 0.032, 0.14 + r() * 0.06, 0.010, { c: '#3a3c3e' });
  await s.draw(p); steelWear(s, seed + 3, { worn, rail: 0.17, top: 0.14 }); return s;
}

/** The blind end, folded steel with a frame. */
export async function boxBlind(w, h, seed, worn = 1) {
  const W = 2.44, s = new Sheet(w, h, W, H); s.each((x, y, i) => { const edge = x < 0.13 || x > W - 0.13 || y < 0.17 || y > H - 0.14; s.z[i] = edge ? 0.015 : -DEEP * fold(x - 0.13); s.ro[i] = 0.46; s.tone(i, edge ? 0.88 : crease(x - 0.13)); });
  steelWear(s, seed, { worn }); return s;
}

/** The cooling unit of a reefer: condenser fan behind a grille, control box with a lit display, coils and pipes. */
export async function reeferUnit(w, h, seed) {
  const W = 2.44, s = new Sheet(w, h, W, H), r = rng(seed); s.each((x, y, i) => { s.ro[i] = 0.42; s.lay(i, [0.78, 0.78, 0.75], 1, 0.4); });
  const p = new Pen(W, H), dark = { c: '#101214', r: 0.8 };
  p.rect(0.12, 1.50, 2.20, 0.95, { c: '#c9cbc8', r: 0.4, z: 0.03, round: 0.03 }); for (const x of [0.72, 1.72]) { p.circle(x, 1.97, 0.38, { ...dark, z: -0.10 }); for (let k = 0; k < 6; k++) p.circle(x, 1.97, 0.06 + k * 0.058, { c: '#8d9294', stroke: 0.012, r: 0.4, z: 0.02 }); for (let k = 0; k < 7; k++) { const a = k / 7 * 6.283 + r(); p.path(`M${x} ${H - 1.97} L${x + Math.cos(a) * 0.35} ${H - 1.97 + Math.sin(a) * 0.35}`, { c: '#3b4043', stroke: 0.055, r: 0.5, o: 0.8 }); } p.circle(x, 1.97, 0.07, { c: '#6a6f72', r: 0.4, z: 0.03 }); }
  p.rect(0.12, 0.72, 1.34, 0.72, { ...dark, z: -0.08 }); for (let k = 0; k < 17; k++) p.rect(0.14, 0.74 + k * 0.041, 1.30, 0.020, { c: k % 2 ? '#5b6063' : '#7b8083', r: 0.45, z: -0.03 });
  p.rect(1.54, 0.72, 0.78, 0.72, { c: '#dcdcd6', r: 0.4, z: 0.02, round: 0.02 }).rect(1.62, 1.14, 0.36, 0.20, { c: '#0a120d', r: 0.2 }).text('-18.0', 1.80, 1.19, 0.13, { c: '#46ff8c', e: 1, font: 'Consolas' }); for (let k = 0; k < 4; k++) p.circle(2.08 + (k % 2) * 0.11, 1.19 + Math.floor(k / 2) * 0.10, 0.028, { c: ['#46ff8c', '#ffb52e', '#46ff8c', '#ff4033'][k], e: 0.9 });
  p.rect(1.62, 0.80, 0.62, 0.24, { c: '#c23a26', r: 0.5 }).text('DANGER', 1.93, 0.88, 0.12, { c: '#f3eee4' });
  p.rect(0.12, 0.14, 0.95, 0.48, { c: '#3a3e41', r: 0.6, z: 0.02 }).circle(0.45, 0.38, 0.17, { c: '#23272a', z: 0.10, r: 0.5 }).circle(0.80, 0.33, 0.12, { c: '#585e62', z: 0.08, r: 0.4 }); p.rect(1.20, 0.14, 1.12, 0.48, { ...dark, z: -0.05 }).path(`M1.22 ${H - 0.2} C1.6 ${H - 0.66} 1.7 ${H + 0.06} 2.28 ${H - 0.52}`, { c: '#b0713a', stroke: 0.035, r: 0.35, z: 0.03 });
  for (const x of [0.06, W - 0.06]) p.rect(x - 0.05, 0, 0.10, H, { c: '#a9aaa6', t: 0.6, z: 0.03, r: 0.45 }); p.rect(0, 0, W, 0.11, { c: '#a0a19d', t: 0.6, z: 0.03, r: 0.45 }).rect(0, H - 0.10, W, 0.10, { c: '#a9aaa6', t: 0.6, z: 0.03, r: 0.45 });
  await s.draw(p); s.hollow(4, 4); s.rust((x, y) => 0.25 * step(0.4, 0, y), { seed, amount: 0.7 }); s.weather({ seed, streak: 0.4, foot: 0.6, from: [H, 1.45], reach: 1 }); return s;
}

/** Roller shutter, 5 m by 5.2 m. `look`: plain, numbered, tagged, half rusted. */
export async function shutter(w, h, seed, look, number = '') {
  const W = 5, T = 5.2, s = new Sheet(w, h, W, T), r = rng(seed);
  s.each((x, y, i) => { const p = (y / 0.115) % 1; s.z[i] = 0.016 * Math.sin(p * Math.PI); s.ro[i] = 0.42; s.tone(i, 0.82 + 0.18 * Math.sin(p * Math.PI)); const bend = Math.exp(-(((x - W * 0.5) / 1.4) ** 2) - ((y - 0.9) / 0.7) ** 2) * 0.05 * (seed % 3); s.z[i] -= bend; });
  const p = new Pen(W, T); p.rect(0, 0, W, 0.16, { c: '#25272a', r: 0.7, z: 0.03 }).rect(0, 0.03, W, 0.05, { c: '#c79a1c', r: 0.6 }).rect(0, 0, 0.09, T, { c: '#33363a', t: 0.2, z: 0.05, r: 0.5 }).rect(W - 0.09, 0, 0.09, T, { c: '#33363a', t: 0.2, z: 0.05, r: 0.5 });
  if (look === 'number') p.text(number, W / 2, 2.0, 2.0, { c: '#e8e4da', r: 0.6, o: 0.9 }).rect(0.5, 1.45, W - 1, 0.12, { c: '#e8e4da', o: 0.8 });
  if (look === 'tag') { const cols = ['#ff4f86', '#35c7e8', '#ffd23f', '#7be36a', '#ff7a2f']; const word = ['KOROKKE', 'WAVE 9'][seed % 2]; for (let k = 0; k < 7; k++) p.circle(0.6 + r() * 3.8, 1.2 + r() * 1.8, 0.25 + r() * 0.5, { c: cols[k % 5], r: 0.45, o: 0.85, blur: 0.04 }); p.text(word, W / 2, 1.45, 1.25, { c: '#0c0d12', stroke: 0.32, r: 0.45, wide: 4.1, font: 'Impact' }).text(word, W / 2, 1.45, 1.25, { c: cols[seed % 5], r: 0.4, wide: 4.1, font: 'Impact' }).text(word, W / 2 - 0.03, 1.50, 1.25, { c: '#fff7e6', stroke: 0.03, r: 0.4, wide: 4.1, font: 'Impact', o: 0.8 }); for (let k = 0; k < 9; k++) p.rect(0.7 + r() * 3.6, 0.5 + r() * 0.5, 0.03, 0.5 + r() * 0.5, { c: cols[k % 5], o: 0.8 }); }
  await s.draw(p); s.hollow(3, 6); s.mottle(seed, 1.1, 0.2); s.rust((x, y) => 0.42 * step(0.7, 0, y) + (look === 'rusty' ? 0.24 : 0.05), { seed, amount: look === 'rusty' ? 1 : 0.8, run: 1.5 }); s.weather({ seed, streak: 0.5, foot: 0.7, reach: 4 }); return s;
}

/** Ship's side, 24 m by 6 m: welded plates that bulge between the frames, rust below every scupper, old paint over older. */
export async function hull(w, h, seed) {
  const W = 24, T = 6, s = new Sheet(w, h, W, T), r = rng(seed), scuppers = Array.from({ length: 6 }, (_, k) => 2 + k * 3.7 + r() * 1.5);
  s.each((x, y, i) => {
    const row = Math.floor(y / 2), px = (x + row * 2.7) / 5.5 % 1 * 5.5, py = y % 2, seam = Math.min(px, 5.5 - px, py, 2 - py), frame = Math.abs(((x / 0.8) % 1) - 0.5) * 0.8;
    s.z[i] = 0.014 * step(0.05, 0, seam) - 0.022 * step(0, 0.3, frame) * (0.6 + 0.8 * noise(x * 0.8, y * 0.9, seed)) - 0.02 * (fbm(x * 0.35, y * 0.5, seed + 4) - 0.5); s.ro[i] = 0.44; s.tone(i, 0.93 + 0.14 * (Math.floor(noise(row * 3.3, Math.floor((x + row * 2.7) / 5.5) * 5.1, seed) * 5) / 5)); if (seam < 0.03) s.tone(i, 0.84);
  });
  s.hollow(4, 4); s.each((x, y, i) => { const rub = step(0.62, 0.8, noise(x * 0.35, y * 2.4, seed + 8)) * step(0.5, 0.7, noise(x * 3, y * 18, seed + 9)); s.lay(i, [0.10, 0.10, 0.10], rub * 0.20, 0.6); });
  s.rust((x, y) => scuppers.reduce((v, q) => Math.max(v, 0.7 * Math.exp(-(((x - q) / 0.12) ** 2)) * step(T - 0.5, T - 0.2, y)), 0) - 0.04, { seed, amount: 0.55, run: 1.4 }); s.weather({ seed, streak: 0.22, foot: 0, reach: 5 }); return s;
}
void mix; void hex;
