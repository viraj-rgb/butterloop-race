import { INK, type Kit } from '../kit.ts';

/** Paper and stone lanterns of Dragon Pass. */

/** A paper lantern hanging from (x, y, z): ribs of split bamboo under thin paper, brightest round the flame, black rims, a tassel. */
export function paperLantern(kit: Kit, x: number, y: number, z: number, r = 0.26, hue = '#ff7a3c', gain = 1.5): void {
  const g = kit.get('glow'), dark = kit.get('paint'), n = 8, h = r * 2.5, y0 = y - r * 0.35 - h, seg = 9, ring = (t: number) => r * (0.52 + 0.48 * Math.sin(Math.PI * (0.13 + 0.74 * t)) ** 0.8);
  for (let i = 0; i < n; i++) {
    const a = i / n, b = (i + 1) / n, mid = (a + b) / 2, heart = 1 - Math.min(1, Math.abs(mid - 0.42) * 1.5);
    // Each band bellies out between two ribs; a painted band runs round the lower third.
    g.colour(i === 1 ? '#7a1c0c' : hue, gain * (0.5 + 0.62 * heart) * (i % 2 ? 0.92 : 1)).cylinder(x, y0 + h * a, z, ring(a) * 0.97, ring(mid) * 1.02, h / n / 2, seg, false).cylinder(x, y0 + h * mid, z, ring(mid) * 1.02, ring(b) * 0.97, h / n / 2, seg, false);
  }
  dark.colour(INK.dark).cylinder(x, y0 + h - r * 0.03, z, r * 0.62, r * 0.56, r * 0.2, 9).cylinder(x, y0 - r * 0.15, z, r * 0.56, r * 0.62, r * 0.2, 9).bar([x, y0 + h, z], [x, y + 0.02, z], 0.008, 3);
  kit.get('plaster').colour('#b3260f').cylinder(x, y0 - r * 0.95, z, r * 0.14, r * 0.07, r * 0.8, 5);
}

/** Stone lantern, about 1.9 m tall: six-sided cap with turned-up corners, lit fire box, moss where the rain sits. */
export function stoneLantern(kit: Kit, v = 0): void {
  const s = kit.get('stone'), moss = kit.get('plaster'), stone = '#9b978c', green = '#7d8563';
  s.colour('#8a867b').cylinder(0, -0.35, 0, 0.46, 0.43, 0.42, 6).colour(stone).cylinder(0, 0.07, 0, 0.38, 0.28, 0.12, 12).cylinder(0, 0.19, 0, 0.17, 0.145, 0.34, 10, false).cylinder(0, 0.53, 0, 0.18, 0.18, 0.07, 10).cylinder(0, 0.60, 0, 0.145, 0.16, 0.36, 10, false);
  s.cylinder(0, 0.94, 0, 0.19, 0.35, 0.15, 6).cylinder(0, 1.09, 0, 0.35, 0.33, 0.07, 6);
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; s.cylinder(Math.cos(a) * 0.215, 1.15, Math.sin(a) * 0.215, 0.036, 0.036, 0.33, 4, false); }
  kit.get('glow').colour('#ffb35a', 4.2).cylinder(0, 1.17, 0, 0.17, 0.17, 0.29, 6, false); s.colour(green).roof(0, 1.51, 0, 0.98, 0.98, 0.3, 0.12, 0.13, 0.07, 4).colour(stone).cylinder(0, 1.8, 0, 0.09, 0.13, 0.05, 8).sphere(0, 1.93, 0, 0.09, 8, 1.35);
  moss.colour('#4f5e2e'); for (let i = 0; i < 4; i++) { const a = v * 2.1 + i * 1.7; moss.sphere(Math.cos(a) * 0.27, 1.60 + 0.03 * (i % 2), Math.sin(a) * 0.27, 0.10 + 0.03 * (i % 3), 6, 0.42); } moss.sphere(0.22, 0.02, 0.2, 0.16, 6, 0.4).sphere(-0.28, 0.0, -0.1, 0.14, 6, 0.4);
}
