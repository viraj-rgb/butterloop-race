// Warehouse walls, windows, doors, murals and small fittings for the harbour's atlas. See build-docks-art.mjs.
import { clamp, fbm, hex, noise, Pen, rng, Sheet, step } from './build-docks-paint.mjs';

const W = 5, T = 10;
/** Concrete foot that every shed stands on, splashed and chipped. */
function plinth(s, seed, top = 1.15) {
  s.each((x, y, i) => { if (y > top) return; const g = 0.42 + 0.14 * fbm(x * 1.7, y * 2, seed + 60) + 0.05 * noise(x * 30, y * 30, seed); s.lay(i, [g * 1.02, g, g * 0.95], 1, 0); s.z[i] = 0.09 + (fbm(x * 6, y * 6, seed + 61) - 0.5) * 0.01 - 0.09 * step(top - 0.05, top, y); s.ro[i] = 0.85; });
}
/** Ribbed steel sheets, hung in two lifts, some replaced. */
export async function cladding(w, h, seed, worn = 1, band = false) {
  const s = new Sheet(w, h, W, T), r = rng(seed), spare = Math.floor(r() * 5), low = r() < 0.5;
  s.each((x, y, i) => {
    const p = (x / 0.3125) % 1, rib = step(0.10, 0.26, p) * (1 - step(0.74, 0.90, p)), lap = Math.abs(y - 5.6); s.z[i] = -0.040 * rib + (y < 5.6 ? 0 : 0.012); s.ro[i] = 0.48;
    const sheet = Math.floor(x / 1.0), own = noise(sheet * 7.7, y > 5.6 ? 3.3 : 9.1, seed); s.tone(i, (0.86 + 0.16 * own) * (1 - 0.16 * rib - 0.24 * step(0.08, 0.14, p) * (1 - step(0.24, 0.30, p)) + 0.16 * step(0.72, 0.78, p) * (1 - step(0.88, 0.94, p)))); if (sheet === spare && (y < 5.6) === low) s.lay(i, [0.80, 0.79, 0.74], 0.55, 0.5);
    if (lap < 0.02) s.tone(i, 0.55); const e = Math.min(x % 1.0, 1 - (x % 1.0)); if (e < 0.018) s.tone(i, 0.72);
    // Screws along the rails.
    for (const q of [1.5, 3.4, 5.4, 7.4, 9.3]) { const d = Math.hypot(((x / 0.3125 + 0.5) % 1 - 0.5) * 0.3125, y - q); if (d < 0.028) { s.tone(i, 0.55); s.z[i] += 0.01; } }
  });
  if (band) { const p = new Pen(W, T); p.rect(0, 6.6, W, 1.1, { c: '#e6e2d6', t: 0, r: 0.55, o: 0.85 }).rect(0, 6.35, W, 0.16, { c: '#e6e2d6', r: 0.55, o: 0.85 }); await s.draw(p); }
  s.mottle(seed + 1, 0.8, 0.12); s.hollow(3, 4); s.rust((x, y) => 0.36 * step(0.35, 0, Math.abs(y - 1.2)) + 0.26 * step(0.25, 0, Math.abs(y - 5.6)) + 0.22 * step(9.6, 10, y), { seed, amount: worn, run: 1.6 });
  plinth(s, seed); s.weather({ seed: seed + 2, streak: 0.42, foot: 0.75, from: [T, 5.6], reach: 4.5 }); return s;
}

/** Old harbour brick. `arch`: a tall arched window with iron bars, lit from inside or dark. */
export async function brick(w, h, seed, arch = null) {
  const s = new Sheet(w, h, W, T), a = hex('#7d3f2b'), b = hex('#a35b3b'), c = hex('#54302a');
  s.each((x, y, i) => {
    const row = Math.floor(y / 0.10), bx = (x + (row % 2) * 0.125) / 0.25, id = Math.floor(bx), fx = (bx - id) * 0.25, fy = y - row * 0.10, joint = Math.min(fx, 0.25 - fx, fy, 0.10 - fy) < 0.0085, k = noise(id * 3.1, row * 5.3, seed), q = k < 0.5 ? a : k < 0.86 ? b : c, v = 0.85 + 0.35 * noise(id * 9.1, row * 2.7, seed + 2);
    s.lay(i, joint ? [0.47, 0.44, 0.40] : q.map((z) => z * v), 1, 0); s.z[i] = joint ? -0.012 : (noise(x * 40, y * 40, seed) - 0.5) * 0.006; s.ro[i] = 0.82;
    // Pilaster at the left edge, corbelled band near the top.
    if (x < 0.55) { s.z[i] += 0.11; s.tone(i, 1.05); } else if (x < 0.72) s.tone(i, 0.62); if (y > 8.3 && y < 8.9) { s.z[i] += 0.08 * (((x / 0.25) % 1) > 0.5 ? 1 : 0.2); s.tone(i, ((x / 0.25) % 1) > 0.5 ? 1.08 : 0.6); }
  });
  if (arch) {
    const lit = arch === 'lit', p = new Pen(W, T), x0 = 1.55, x1 = 4.05, foot = 2.6, spring = 6.2, cx = (x0 + x1) / 2, rr = (x1 - x0) / 2, shape = (g) => `M${x0 - g} ${T - foot} L${x0 - g} ${T - spring} A${rr + g} ${rr + g} 0 0 1 ${x1 + g} ${T - spring} L${x1 + g} ${T - foot} Z`;
    p.path(shape(0.26), { c: '#a8947c', r: 0.8, z: 0.05 }).path(shape(0), { c: lit ? '#ffcd86' : '#141b22', e: lit ? 0.75 : 0, r: 0.12, z: -0.16 });
    if (lit) { p.rect(x0 + 0.1, foot + 0.1, 1.0, 1.7, { c: '#9a5f2c', e: 0.45, r: 0.3, blur: 0.12, o: 0.8 }).rect(x0 + 1.4, foot + 0.1, 0.8, 1.1, { c: '#6f4422', e: 0.35, r: 0.3, blur: 0.1, o: 0.8 }).circle(cx, spring + 0.2, 0.35, { c: '#fff3d6', e: 1, r: 0.2, blur: 0.16 }); }
    else p.path(`M${x0} ${T - foot - 2.6} L${x1} ${T - foot - 3.6} L${x1} ${T - foot - 2.6} L${x0} ${T - foot - 1.4} Z`, { c: '#44535f', r: 0.1, o: 0.35, blur: 0.08 });
    for (let k = 1; k < 5; k++) p.rect(x0 + k * (x1 - x0) / 5 - 0.03, foot, 0.06, spring - foot + rr * Math.sqrt(1 - ((k - 2.5) / 2.5) ** 2), { c: '#1b1d1f', r: 0.6, z: -0.08 });
    for (let k = 1; k < 6; k++) p.rect(x0, foot + k * 0.78, x1 - x0, 0.06, { c: '#1b1d1f', r: 0.6, z: -0.08 }); p.rect(x0 - 0.35, foot - 0.2, x1 - x0 + 0.7, 0.2, { c: '#9b9184', r: 0.85, z: 0.10 }); await s.draw(p);
  }
  s.hollow(3, 5); s.mottle(seed + 5, 0.7, 0.16); s.weather({ seed, streak: 0.55, foot: 0.8, from: [T, 8.3, 2.5], reach: 3 }); s.each((x, y, i) => { const salt = step(0.62, 0.8, fbm(x * 0.9, y * 0.9, seed + 9)); s.lay(i, [0.72, 0.68, 0.62], salt * 0.22 * (1 - s.e[i]), 0); }); return s;
}

/** Cast concrete with form lines, cracks and damp. */
export async function cast(w, h, seed, slits = false) {
  const s = new Sheet(w, h, W, T);
  s.each((x, y, i) => {
    const px = x % 2.5, py = y % 1.7, e = Math.min(px, 2.5 - px, py, 1.7 - py), g = 0.60 + 0.14 * (fbm(x * 0.9, y * 0.9, seed) - 0.5) + 0.05 * (noise(x * 40, y * 40, seed) - 0.5) + 0.05 * (noise(Math.floor(x / 2.5) * 5, Math.floor(y / 1.7) * 3, seed) - 0.5); s.lay(i, [g * 1.02, g, g * 0.955], 1, 0.35);
    s.z[i] = -0.012 * step(0.03, 0, e) + (fbm(x * 9, y * 9, seed + 3) - 0.5) * 0.008; s.ro[i] = 0.86; const tie = Math.hypot((px % 1.25) - 0.62, (py % 0.85) - 0.42); if (tie < 0.045) { s.z[i] -= 0.03; s.tone(i, 0.5); }
    const crack = Math.abs(noise(x * 0.8 + fbm(x * 3, y * 3, seed) * 0.6, y * 0.35, seed + 6) - 0.5); if (crack < 0.006) s.tone(i, 0.55);
  });
  if (slits) { const p = new Pen(W, T), r = rng(seed); for (let k = 0; k < 2; k++) for (let j = 0; j < 3; j++) { const x = 0.45 + k * 2.4, y = 2.6 + j * 2.4, lit = r() < 0.6; p.rect(x - 0.08, y - 0.08, 1.86, 1.26, { c: '#7d7a72', z: 0.03, r: 0.8 }).rect(x, y, 1.7, 1.1, { c: lit ? '#ffd9a0' : '#10171d', e: lit ? 0.8 : 0, r: 0.12, z: -0.12 }); if (lit) p.rect(x + 0.05, y, 1.6, 0.35, { c: '#8a5a30', e: 0.4, r: 0.2, blur: 0.05 }).rect(x + 0.2, y + 0.9, 1.2, 0.08, { c: '#ffffff', e: 1 }); for (const q of [0.55, 1.12]) p.rect(x + q, y, 0.04, 1.1, { c: '#2a2d30', z: -0.06, r: 0.5 }); p.rect(x - 0.12, y - 0.16, 1.94, 0.09, { c: '#8d8a82', z: 0.08, r: 0.8 }); } await s.draw(p); }
  s.hollow(3, 5); s.rust((x, y) => (Math.hypot((x % 1.25) - 0.62, (y % 0.85) - 0.42) < 0.05 ? 0.35 : -0.1), { seed, amount: 0.6, run: 0.7 }); s.weather({ seed, streak: 0.7, foot: 0.7, from: slits ? [T, 7.3, 4.9, 2.5] : [T], reach: 2.6 }); return s;
}

/** Factory window, 5 m by 2.5 m: small panes, a few broken or painted over. */
export async function panes(w, h, seed, lit) {
  const A = 5, B = 2.5, s = new Sheet(w, h, A, B), r = rng(seed), p = new Pen(A, B); s.each((x, y, i) => { s.lay(i, [0.17, 0.18, 0.19], 1, 0); s.ro[i] = 0.55; });
  for (let i = 0; i < 10; i++) for (let j = 0; j < 4; j++) {
    const x = 0.06 + i * 0.49, y = 0.07 + j * 0.6, odd = r(), glow = lit ? 0.55 + r() * 0.35 : 0, c = odd < 0.06 ? '#07090b' : odd < 0.12 ? '#5a6a60' : lit ? ['#ffd593', '#ffcb80', '#ffe0ad', '#f2bd72'][Math.floor(r() * 4)] : ['#1b2630', '#22303b', '#161e26'][Math.floor(r() * 3)];
    p.rect(x, y, 0.45, 0.55, { c, e: odd < 0.12 ? 0.05 : glow * (0.75 + 0.25 * j / 3), r: odd < 0.12 ? 0.7 : 0.10, z: -0.05 });
  }
  if (lit) for (let k = 0; k < 4; k++) p.rect(0.4 + k * 1.2 + r() * 0.3, 0.1, 0.35 + r() * 0.7, 0.5 + r() * 0.8, { c: '#8a5526', e: 0.35, r: 0.2, blur: 0.10, o: 0.65 }); for (let i = 1; i < 10; i++) p.rect(0.04 + i * 0.49, 0, 0.03, B, { c: '#26282a', z: 0, r: 0.55 });
  p.rect(0, 0, A, 0.07, { c: '#4a4e52', z: 0.05, r: 0.5 }).rect(0, B - 0.07, A, 0.07, { c: '#4a4e52', z: 0.05, r: 0.5 }).rect(0, 0, 0.06, B, { c: '#4a4e52', z: 0.05, r: 0.5 }).rect(A - 0.06, 0, 0.06, B, { c: '#4a4e52', z: 0.05, r: 0.5 });
  await s.draw(p); s.hollow(2, 5); s.each((x, y, i) => { const grime = step(0.35, 0.8, fbm(x * 2.4, y * 2.4, seed + 4)) * 0.4; s.tone(i, 1 - grime); s.e[i] *= 1 - grime * 0.8; }); return s;
}

/** Steel door for people, 1.6 m by 2.6 m with its frame, a lamp shade and signs. */
export async function wayIn(w, h, seed, sign) {
  const A = 1.6, B = 2.6, s = new Sheet(w, h, A, B), p = new Pen(A, B); s.each((x, y, i) => { s.lay(i, [0.40, 0.39, 0.37], 1, 0); s.ro[i] = 0.8; });
  p.rect(0.18, 0, 1.24, 2.36, { c: '#2b2e31', z: 0.02, r: 0.5 }).rect(0.26, 0.02, 1.08, 2.26, { c: '#d9d9d3', t: 1, z: -0.03, r: 0.45 }).rect(0.55, 1.45, 0.5, 0.45, { c: '#ffd79a', e: 0.6, z: -0.05, r: 0.15 }).path('M0.8 0.7 L0.8 1.15 M0.55 0.92 L1.05 0.92', { c: '#3a3d40', stroke: 0.02 }).rect(1.18, 1.0, 0.09, 0.22, { c: '#9a9ea1', z: 0.05, r: 0.3 }).rect(0.36, 0.08, 0.88, 0.25, { c: '#8e9295', z: -0.02, r: 0.35 });
  if (sign) p.rect(0.42, 1.98, 0.76, 0.22, { c: sign[1], r: 0.5 }).text(sign[0], 0.8, 2.03, 0.15, { c: '#f4f1ea', wide: 0.62 }); await s.draw(p); s.hollow(3, 5); s.rust((x, y) => 0.36 * step(0.3, 0, y), { seed }); s.weather({ seed, streak: 0.5, foot: 0.8, reach: 1.5 }); return s;
}

/** Air conditioner, power cabinet, louvre and meters: all one metre square. */
export async function fitting(w, h, seed, kind) {
  const s = new Sheet(w, h, 1, 1), p = new Pen(1, 1), r = rng(seed); s.each((x, y, i) => { s.lay(i, [0.80, 0.79, 0.75], 1, 0.3); s.ro[i] = 0.5; });
  if (kind === 'ac') { p.rect(0.02, 0.06, 0.96, 0.88, { c: '#d6d4cb', t: 0.3, z: 0.02, r: 0.5, round: 0.02 }).circle(0.40, 0.5, 0.35, { c: '#15181a', z: -0.10, r: 0.8 }); for (let k = 0; k < 5; k++) { const a = k * 1.2566; p.path(`M0.40 0.5 Q${0.40 + Math.cos(a + 0.5) * 0.2} ${0.5 + Math.sin(a + 0.5) * 0.2} ${0.40 + Math.cos(a) * 0.32} ${0.5 + Math.sin(a) * 0.32}`, { c: '#4a4f52', stroke: 0.08, o: 0.9 }); } for (let k = 1; k < 8; k++) p.circle(0.40, 0.5, k * 0.046, { c: '#a7a89f', stroke: 0.009, r: 0.5, z: 0.02 }); p.rect(0.80, 0.15, 0.13, 0.7, { c: '#c4c2b8', z: 0, r: 0.5 }); for (let k = 0; k < 9; k++) p.rect(0.81, 0.18 + k * 0.07, 0.11, 0.02, { c: '#55585a' }); }
  if (kind === 'cabinet') { p.rect(0.03, 0.03, 0.94, 0.94, { c: '#9fa7a4', t: 0.6, z: 0.02, r: 0.5 }).rect(0.49, 0.03, 0.02, 0.94, { c: '#24282a', z: -0.02 }).rect(0.42, 0.45, 0.05, 0.12, { c: '#24282a', z: 0.03 }).path('M0.72 0.18 L0.84 0.40 L0.60 0.40 Z', { c: '#e2b21a', r: 0.5 }).path('M0.73 0.24 L0.69 0.32 L0.74 0.32 L0.70 0.385', { c: '#111', stroke: 0.014 }); for (let k = 0; k < 6; k++) p.rect(0.08, 0.10 + k * 0.035, 0.32, 0.014, { c: '#33383a', z: -0.02 }); p.rect(0.10, 0.62, 0.22, 0.16, { c: '#e9e4d8', o: 0.9 }); }
  if (kind === 'louvre') for (let k = 0; k < 9; k++) p.rect(0.06, 0.06 + k * 0.1, 0.88, 0.075, { c: k % 2 ? '#8f9496' : '#7f8587', t: 0.5, z: -0.02, r: 0.5 }).rect(0.06, 0.055 + k * 0.1, 0.88, 0.02, { c: '#0f1112', z: -0.08 });
  if (kind === 'meters') for (let k = 0; k < 4; k++) { const x = 0.04 + (k % 2) * 0.48, y = 0.06 + Math.floor(k / 2) * 0.46; p.rect(x, y, 0.42, 0.38, { c: '#b9bab3', z: 0.03, r: 0.5, round: 0.03 }).circle(x + 0.21, y + 0.23, 0.12, { c: '#22282b', r: 0.15, z: 0 }).circle(x + 0.21, y + 0.23, 0.10, { c: '#e4e2d9', r: 0.3 }).path(`M${x + 0.21} ${1 - y - 0.23} l${0.07 * Math.cos(r() * 6)} ${0.07 * Math.sin(r() * 6)}`, { c: '#a11', stroke: 0.012 }); }
  await s.draw(p); s.hollow(3, 5); s.rust((x, y) => 0.25 * step(0.25, 0, y), { seed, amount: 0.9, run: 0.4 }); s.weather({ seed, streak: 0.5, foot: 0.5, reach: 0.6 }); return s;
}

/** Big wall paintings by nobody in particular, weathered with the wall. 12 m by 6.75 m. */
export async function mural(w, h, seed, which) {
  const A = 12, B = 6.75, s = new Sheet(w, h, A, B), r = rng(seed); s.each((x, y, i) => { const p = (x / 0.3125) % 1, rib = step(0.10, 0.26, p) * (1 - step(0.74, 0.90, p)); s.z[i] = -0.035 * rib; s.lay(i, [0.7, 0.7, 0.68], 1, 0); s.ro[i] = 0.5; });
  const folds = () => s.each((x, y, i) => { const p = (x / 0.3125) % 1; s.tone(i, 1 - 0.12 * step(0.10, 0.26, p) * (1 - step(0.74, 0.90, p)) - 0.22 * step(0.08, 0.14, p) * (1 - step(0.24, 0.30, p))); });
  const p = new Pen(A, B), Y = (y) => B - y;
  if (which === 'koi') {
    p.rect(0, 0, A, B, { c: '#0f4c6b', r: 0.5 }); for (let j = 0; j < 9; j++) for (let i = -1; i < 13; i++) { const x = i * 1.0 + (j % 2) * 0.5, y = j * 0.42; for (const [k, c] of [[0.5, '#e8e2cf'], [0.42, '#1f6f8f'], [0.32, '#e8e2cf'], [0.25, '#155a78'], [0.14, '#e8e2cf']]) p.circle(x, y - 0.2, k, { c, r: 0.5 }); }
    p.path(`M1.2 ${Y(2.4)} C2.6 ${Y(5.9)} 6.4 ${Y(6.3)} 8.6 ${Y(4.3)} C9.6 ${Y(3.4)} 10.2 ${Y(4.4)} 11.6 ${Y(5.7)} C11.1 ${Y(4.2)} 10.9 ${Y(3.4)} 11.4 ${Y(1.9)} C10.0 ${Y(2.5)} 9.4 ${Y(2.6)} 8.6 ${Y(2.5)} C6.4 ${Y(0.9)} 2.8 ${Y(0.8)} 1.2 ${Y(2.4)} Z`, { c: '#f2ede0', r: 0.45 });
    p.path(`M3.0 ${Y(4.4)} C4.4 ${Y(5.6)} 6.4 ${Y(5.4)} 7.2 ${Y(4.8)} C6.4 ${Y(3.6)} 4.4 ${Y(3.2)} 3.0 ${Y(4.4)} Z`, { c: '#e2401f' }).path(`M7.6 ${Y(3.9)} C8.6 ${Y(3.9)} 9.4 ${Y(3.3)} 9.2 ${Y(2.9)} C8.4 ${Y(2.6)} 7.4 ${Y(3.0)} 7.6 ${Y(3.9)} Z`, { c: '#e2401f' }).path(`M4.3 ${Y(1.6)} C4.8 ${Y(0.7)} 5.8 ${Y(0.4)} 6.6 ${Y(0.5)} C6.2 ${Y(1.0)} 5.9 ${Y(1.5)} 5.7 ${Y(1.7)} Z`, { c: '#f2ede0' });
    for (let k = 0; k < 24; k++) { const x = 3.4 + (k % 8) * 0.62, y = 2.3 + Math.floor(k / 8) * 0.55; p.path(`M${x} ${Y(y)} a0.28 0.28 0 0 1 0.5 0.12`, { c: '#7f2a18', stroke: 0.05, o: 0.55 }); } p.circle(2.35, 3.15, 0.24, { c: '#101418' }).circle(2.28, 3.23, 0.08, { c: '#ffffff' }).path(`M1.25 ${Y(2.5)} q0.5 -0.1 0.8 0.12`, { c: '#101418', stroke: 0.07 }); p.circle(9.9, 5.6, 0.75, { c: '#ffcf3a', o: 0.95 });
  } else if (which === 'neko') {
    p.rect(0, 0, A, B, { c: '#ff5f7e' }); for (let k = 0; k < 14; k++) { const a = k / 14 * Math.PI * 2; p.path(`M6 ${Y(3)} L${6 + Math.cos(a) * 12} ${Y(3) + Math.sin(a) * 12} L${6 + Math.cos(a + 0.22) * 12} ${Y(3) + Math.sin(a + 0.22) * 12} Z`, { c: '#ffb23f' }); }
    p.path(`M3.2 ${Y(0)} L3.0 ${Y(6.4)} L4.7 ${Y(5.0)} L7.3 ${Y(5.0)} L9.0 ${Y(6.4)} L8.8 ${Y(0)} Z`, { c: '#17181f' }).path(`M3.35 ${Y(5.7)} L3.5 ${Y(4.6)} L4.3 ${Y(5.0)} Z`, { c: '#ff5f7e' }).path(`M8.65 ${Y(5.7)} L8.5 ${Y(4.6)} L7.7 ${Y(5.0)} Z`, { c: '#ff5f7e' }); for (const x of [4.75, 7.25]) p.circle(x, 3.3, 0.78, { c: '#d7ff4a' }).rect(x - 0.13, 2.65, 0.26, 1.3, { c: '#17181f', round: 0.13 }).circle(x - 0.28, 3.65, 0.16, { c: '#ffffff' });
    p.path(`M5.75 ${Y(2.3)} L6.25 ${Y(2.3)} L6 ${Y(2.02)} Z`, { c: '#ff5f7e' }).path(`M6 ${Y(2.02)} C5.9 ${Y(1.5)} 5.2 ${Y(1.5)} 5.1 ${Y(1.9)} M6 ${Y(2.02)} C6.1 ${Y(1.5)} 6.8 ${Y(1.5)} 6.9 ${Y(1.9)}`, { c: '#f3efe6', stroke: 0.08 }); for (const d of [-1, 1]) for (const k of [0, 1, 2]) p.path(`M${6 + d * 1.5} ${Y(2.1 - k * 0.2)} L${6 + d * 3.4} ${Y(2.5 - k * 0.45)}`, { c: '#f3efe6', stroke: 0.05 }); p.text('NIGHT SHIFT', 6, 0.35, 0.95, { c: '#f3efe6', wide: 5.2, font: 'Impact' });
  } else {
    p.rect(0, 0, A, B, { c: '#1a1f3a' }); const cols = ['#ff3f7f', '#2fd6e0', '#ffd23f', '#7a5cff', '#ff7a2f', '#5fe08a']; for (let k = 0; k < 20; k++) p.circle(r() * A, r() * B, 0.4 + r() * 1.1, { c: cols[k % 6], o: 0.75, blur: r() < 0.4 ? 0.18 : 0 }); for (let k = 0; k < 8; k++) p.path(`M${r() * A} ${B} q${(r() - 0.5) * 4} -3 ${(r() - 0.5) * 3} -${4 + r() * 3}`, { c: cols[k % 6], stroke: 0.12 + r() * 0.2, o: 0.9 });
    p.text('SUPERSTAX', 6, 2.4, 2.5, { c: '#07080d', stroke: 0.7, wide: 10.2, font: 'Impact', turn: -4 }).text('SUPERSTAX', 6, 2.4, 2.5, { c: '#ffffff', stroke: 0.36, wide: 10.2, font: 'Impact', turn: -4 }).text('SUPERSTAX', 6, 2.4, 2.5, { c: '#ff3f7f', wide: 10.2, font: 'Impact', turn: -4 }).text('SUPERSTAX', 5.9, 2.5, 2.5, { c: '#ffd23f', stroke: 0.05, wide: 10.2, font: 'Impact', turn: -4 }); for (let k = 0; k < 26; k++) p.rect(1 + r() * 10, 0.6 + r() * 1.4, 0.04 + r() * 0.03, 0.4 + r() * 1.0, { c: cols[Math.floor(r() * 6)], o: 0.9 }); p.text('dock 9 crew', 10.2, 0.45, 0.5, { c: '#ffffff', font: 'Segoe Print' });
  }
  await s.draw(p); folds(); s.hollow(3, 4); s.mottle(seed, 0.8, 0.14); s.rust((x, y) => 0.36 * step(0.4, 0, y) - 0.02, { seed, amount: 0.9, run: 1.4 }); s.each((x, y, i) => { const flake = step(0.60, 0.72, fbm(x * 1.7, y * 1.7, seed + 8)); s.lay(i, [0.50, 0.49, 0.47], flake * 0.6, 0); }); s.weather({ seed, streak: 0.5, foot: 0.6, reach: 4 }); return s;
}
void clamp;
