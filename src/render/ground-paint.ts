/**
 * Surfaces painted by the graphics chip while a place loads: nothing to download, no compression blur.
 * Every one repeats over the unit square. Each `paint` returns slope x, slope y, height, and one extra.
 * `uOne` is always 1. Loops count to a multiple of it so the driver keeps them as loops: unrolled, these took it seconds to build.
 */
const TOOLS = /* glsl */ `
precision highp float; precision highp int; uniform int uOne;
varying vec2 vUv;
uint mixBits(uint x) { x ^= x >> 16; x *= 0x7feb352du; x ^= x >> 15; x *= 0x846ca68bu; x ^= x >> 16; return x; }
vec4 rand4(ivec2 c, int n, int seed) {
  c = ((c % n) + n) % n; uint a = mixBits(uint(c.x) + 1619u * uint(c.y) + 31337u * uint(seed)), b = mixBits(a + 7u), d = mixBits(b + 13u), e = mixBits(d + 29u);
  return vec4(uvec4(a, b, d, e) >> 8) / 16777216.0;
}
float wave(vec2 p, int n, int seed) {
  p *= float(n); ivec2 i = ivec2(floor(p)); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(rand4(i, n, seed).x, rand4(i + ivec2(1, 0), n, seed).x, f.x), mix(rand4(i + ivec2(0, 1), n, seed).x, rand4(i + ivec2(1, 1), n, seed).x, f.x), f.y);
}
float wave3(vec2 p, int n, int seed) { float sum = 0.0; for (int k = 0; k < 3 * uOne; k++) sum += (k == 0 ? 0.5 : k == 1 ? 0.3 : 0.2) * wave(p, n << k, seed + k); return sum; }
/** Broken stones: distance to the gap between them, the stone's random numbers, and where in it this point lies. */
struct Stone { float gap; vec4 luck; vec2 at; };
Stone stones(vec2 p, int n, int seed, float jitter) {
  p *= float(n); ivec2 i = ivec2(floor(p)); vec2 f = fract(p), near = vec2(0.0); float best = 9.0; Stone s; ivec2 who = ivec2(0);
  for (int y = -1; y <= uOne; y++) for (int x = -1; x <= uOne; x++) { vec4 r = rand4(i + ivec2(x, y), n, seed); vec2 q = vec2(x, y) + 0.5 + (r.xy - 0.5) * jitter - f; float d = dot(q, q); if (d < best) { best = d; near = q; who = ivec2(x, y); } }
  s.gap = 9.0; s.at = near; s.luck = rand4(i + who, n, seed + 5);
  for (int y = -2; y <= 2 * uOne; y++) for (int x = -2; x <= 2 * uOne; x++) { ivec2 c = who + ivec2(x, y); if (c == who) continue; vec4 r = rand4(i + c, n, seed); vec2 q = vec2(c) + 0.5 + (r.xy - 0.5) * jitter - f, m = q - near; s.gap = min(s.gap, dot(0.5 * (q + near), m / max(length(m), 1e-4))); }
  return s;
}
/** One layer of chips: rounded, each its own size, some missing. */
vec2 chips(vec2 p, int n, int seed, float keep, float size) {
  Stone s = stones(p + (vec2(wave(p, 230, seed + 40), wave(p, 230, seed + 41)) - 0.5) * 0.0032, n, seed, 0.95); float round1 = size * (0.62 + 0.62 * s.luck.y) - length(s.at * (0.82 + 0.4 * s.luck.zw));
  float body = smoothstep(0.0, 0.13, min(s.gap - 0.015, round1)) * step(s.luck.x, keep); return vec2(body * (0.66 + 0.34 * s.luck.w + dot(s.at, s.luck.zy - 0.5) * 0.5), s.luck.z);
}
`;

/** Broken aggregate in bitumen, 1.1 m across. Extra: how light the stone is. */
const GRAIN = /* glsl */ `
vec2 grain(vec2 p) {
  vec2 a, b, c; for (int k = 0; k < 3 * uOne; k++) { vec2 v = chips(p, k == 0 ? 74 : k == 1 ? 128 : 230, 3 + 4 * k, k == 0 ? 0.62 : k == 1 ? 0.72 : 0.8, k == 2 ? 0.46 : 0.44); if (k == 0) a = v; else if (k == 1) b = v; else c = v; }
  float dust = wave(p, 512, 21), pit = wave3(p, 40, 23);
  float ha = a.x, hb = b.x * 0.74, hc = c.x * 0.48, h = max(ha, max(hb, hc)), luck = ha >= hb && ha >= hc ? a.y : hb >= hc ? b.y : c.y * 0.8, tone = mix(0.20, 0.74, luck * luck) + 0.24 * step(0.95, luck);
  h = h * (0.80 + 0.35 * pit) * 0.9 + dust * 0.10;
  return vec2(min(h, 1.0), mix(0.10 + 0.05 * dust, tone * (0.86 + 0.28 * dust), smoothstep(0.10, 0.34, h)));
}
void main() {
  const float e = 1.0 / 1024.0; vec2 c; float x, y;
  for (int i = 0; i < 3 * uOne; i++) { vec2 v = grain(vUv + (i == 0 ? vec2(0.0) : i == 1 ? vec2(e, 0.0) : vec2(0.0, e))); if (i == 0) c = v; else if (i == 1) x = v.x; else y = v.x; }
  vec2 s = clamp((vec2(c.x) - vec2(x, y)) * 1.5, -1.0, 1.0); gl_FragColor = vec4(s * 0.5 + 0.5, c); }`;

/** What years do to a road, 8 m across: open cracks, tar-sealed cracks, oil and drips, scuffs of single tyres. */
const WEAR = /* glsl */ `
void main() {
  float w[5]; for (int k = 0; k < 5 * uOne; k++) w[k] = wave3(vUv, k < 2 ? 8 : k < 4 ? 48 : 3, 40 + 10 * k);
  vec2 warp = vec2(w[0], w[1]) - 0.5, fine = vec2(w[2], w[3]) - 0.5, p = vUv + warp * 0.10 + fine * 0.016; float tired = w[4];
  Stone plate, chip, crumb, slab;
  for (int k = 0; k < 4 * uOne; k++) {
    Stone t = stones(k == 0 || k == 2 ? p : k == 1 ? p + 0.13 : vUv + warp * 0.13 + fine * 0.012, k == 0 ? 7 : k == 1 ? 30 : k == 2 ? 64 : 3, k == 0 ? 91 : k == 1 ? 97 : k == 2 ? 99 : 120, k < 2 ? 0.95 : 0.9);
    if (k == 0) plate = t; else if (k == 1) chip = t; else if (k == 2) crumb = t; else slab = t;
  }
  // Crazed patches: big plates first, small ones inside where the base has given way.
  float open = (1.0 - smoothstep(0.006, 0.022, plate.gap)) * smoothstep(0.40, 0.52, tired + (plate.luck.x - 0.5) * 0.25);
  float net = smoothstep(0.55, 0.66, tired), crazed = (1.0 - smoothstep(0.02, 0.085, chip.gap)) * net, fines = (1.0 - smoothstep(0.03, 0.14, crumb.gap)) * smoothstep(0.64, 0.74, tired) * 0.7;
  float lost = step(0.90, chip.luck.y) * net * smoothstep(0.03, 0.10, chip.gap);
  float cracks = clamp(max(max(open, crazed * 0.9), max(fines, lost * 0.55)), 0.0, 1.0);
  // Sealed cracks: a band of tar with a wavering edge.
  float band = slab.gap + (wave(vUv, 90, 130) - 0.5) * 0.010, tar = (1.0 - smoothstep(0.012, 0.017, band)) * smoothstep(0.42, 0.50, wave(vUv, 5, 140));
  // Oil: soft old stains, and drops with a dark rim.
  float stain = 0.0; for (int k = 0; k < 3 * uOne; k++) { int n = k == 0 ? 6 : k == 1 ? 17 : 44; vec2 q = (vUv + fine * (k == 2 ? 0.010 : 0.03)) * float(n); ivec2 i = ivec2(floor(q)); vec4 r = rand4(i, n, 150 + k); float size = mix(0.10, 0.34, r.z), d = length(fract(q) - 0.5 - (r.xy - 0.5) * 0.3) / size; stain = max(stain, step(k == 0 ? 0.74 : 0.80, r.w) * (1.0 - smoothstep(0.55, 1.0, d + (wave(vUv, 60, 170) - 0.5) * 0.5)) * (0.45 + 0.55 * r.x)); }
  // Tyre scuffs, stretched along the road.
  float scuff = 0.0; for (int k = 0; k < 9 * uOne; k++) { vec4 r = rand4(ivec2(k, 3), 64, 200), t = rand4(ivec2(k, 9), 64, 210); vec2 q = fract(vUv - r.xy + 0.5) - 0.5; q.x += (t.x - 0.5) * 0.24 * q.y * q.y * 4.0 + (t.y - 0.5) * 0.16 * q.y; float len = mix(0.12, 0.42, r.z), w = mix(0.007, 0.015, r.w); float rib = 0.62 + 0.38 * smoothstep(-0.3, 0.5, cos(q.x / w * 9.0)); scuff = max(scuff, (1.0 - smoothstep(w * 0.75, w, abs(q.x))) * smoothstep(len, len * 0.4, abs(q.y)) * rib * (0.35 + 0.65 * t.z)); }
  gl_FragColor = vec4(cracks, tar, stain, scuff * (0.55 + 0.6 * wave(vUv, 200, 220)));
}`;

/** Driven earth, 3.2 m across: tyre prints along y, clods and small stones. Extra: bare stones. */
const TREADS = /* glsl */ `
vec2 earth(vec2 p) {
  float w[3]; for (int k = 0; k < 3 * uOne; k++) w[k] = wave3(p, k == 0 ? 10 : k == 1 ? 5 : 90, k == 0 ? 300 : k == 1 ? 360 : 350);
  float soft = w[0], loose = w[1], crumb = w[2], h = 0.34 + 0.20 * soft;
  for (int k = 0; k < 7 * uOne; k++) {
    vec4 r = rand4(ivec2(k, 1), 64, 310), t = rand4(ivec2(k, 5), 64, 320); float w = mix(0.036, 0.056, r.y), x = fract(p.x - r.x + 0.018 * sin(6.2832 * (p.y + r.z)) + 0.5) - 0.5, u = x / w;
    float pitch = floor(mix(34.0, 62.0, r.w)), v = p.y * pitch, block; int kind = int(t.x * 3.0);
    if (kind == 0) block = smoothstep(0.12, 0.26, abs(fract(v + abs(u) * 0.9) - 0.5) * 2.0 - 0.25) * smoothstep(0.04, 0.12, abs(u));
    else if (kind == 1) block = smoothstep(0.16, 0.30, abs(fract(v + step(0.0, u) * 0.5) - 0.5) * 2.0 - 0.15) * smoothstep(0.03, 0.10, abs(abs(u) - 0.42));
    else block = smoothstep(0.15, 0.32, abs(fract(v * 1.4 + u * 0.8) - 0.5) * 2.0 - 0.2) * smoothstep(0.02, 0.09, abs(fract(u * 1.5) - 0.5));
    float inside = 1.0 - smoothstep(0.88, 1.0, abs(u)), lip = exp(-pow((abs(u) - 1.12) / 0.14, 2.0)), kept = smoothstep(0.30, 0.55, wave3(p, 6, 330 + k)) * (0.4 + 0.6 * t.y);
    h = mix(h, 0.16 + 0.17 * block + 0.06 * soft, inside * kept); h += lip * kept * 0.13;
  }
  vec2 clod, pebble, moved = p + (wave(p, 60, 350) - 0.5) * 0.010;
  for (int k = 0; k < 2 * uOne; k++) { vec2 v = chips(k == 0 ? moved : p, k == 0 ? 38 : 96, k == 0 ? 340 : 345, k == 0 ? 0.03 + 0.15 * smoothstep(0.35, 0.7, loose) : 0.012 + 0.05 * smoothstep(0.4, 0.75, loose), k == 0 ? 0.46 : 0.44); if (k == 0) clod = v; else pebble = v; }
  h += (crumb - 0.5) * 0.16; h = max(h, clod.x * (0.55 + 0.22 * clod.y + 0.2 * crumb)); float stone = smoothstep(0.05, 0.35, pebble.x); h = max(h, stone * (0.60 + 0.3 * pebble.x));
  return vec2(h + 0.045 * wave(p, 300, 370), stone * (0.4 + 0.6 * pebble.y));
}
void main() {
  const float e = 1.0 / 1024.0; vec2 c; float x, y;
  for (int i = 0; i < 3 * uOne; i++) { vec2 v = earth(vUv + (i == 0 ? vec2(0.0) : i == 1 ? vec2(e, 0.0) : vec2(0.0, e))); if (i == 0) c = v; else if (i == 1) x = v.x; else y = v.x; }
  vec2 s = clamp((vec2(c.x) - vec2(x, y)) * 3.2, -1.0, 1.0); gl_FragColor = vec4(s * 0.5 + 0.5, c); }`;

const COPY = 'uniform sampler2D tFrom; varying vec2 vUv; void main() { gl_FragColor = vec4(texture2D(tFrom, vUv).rgb, 1.0); }';
export type Painted = 'copy' | 'grain' | 'wear' | 'treads';
export const PAINTS: Readonly<Record<Painted, string>> = { copy: COPY, grain: TOOLS + GRAIN, wear: TOOLS + WEAR, treads: TOOLS + TREADS };
