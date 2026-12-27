import { LAND_GLSL } from './ground-textures.ts';

/** Shared by the land and the road. `splat` means what the place says it means, see terrain-mesh.ts. */
export const GROUND_PARS = /* glsl */ `
${LAND_GLSL}
varying vec3 vWorld;
varying vec3 vWorldN;
varying vec4 vSplat;
struct Ground { vec3 albedo; vec3 normal; float rough; };
vec3 bend(vec3 n, vec2 t, float k) { return normalize(n + vec3(t.x, 0.0, -t.y) * k); }
float grey(vec3 c) { return dot(c, vec3(0.3333)); }
/** Small stones lying about, from the picture of broken aggregate drawn large: slope, how much stone, how light. */
vec4 pebbles(vec2 uv, float scale, float few) { vec4 g = landX(GRAIN, uv * scale + 0.19); g.z = smoothstep(few, few + 0.10, g.z); return g; }
`;

/** Cliffs, seen from all sides. `sc` repeats per metre. */
const CLIFF = /* glsl */ `
struct Cliff { vec3 colour; vec3 normal; float rough; };
Cliff cliffAt(vec3 wp, vec3 N, float sc, float bump) {
  vec3 bw = pow(abs(N), vec3(4.0)); bw /= bw.x + bw.y + bw.z;
  vec2 ux = vec2(wp.z, wp.y) * sc, uy = wp.xz * sc, uz = vec2(wp.x, wp.y) * sc; vec3 dx = dFdx(wp) * sc, dy = dFdy(wp) * sc;
  vec3 c = vec3(0.0), nx = vec3(0.5, 0.5, 1.0), ny = nx, nz = nx;
  // Sides that hardly face this way are not worth a lookup.
  if (bw.x > 0.03) { c += textureGrad(tLand, vec3(ux, ROCK), dx.zy, dy.zy).rgb * bw.x; nx = textureGrad(tLandN, vec3(ux, ROCK), dx.zy, dy.zy).rgb; }
  if (bw.y > 0.03) { c += textureGrad(tLand, vec3(uy, ROCK), dx.xz, dy.xz).rgb * bw.y; ny = textureGrad(tLandN, vec3(uy, ROCK), dx.xz, dy.xz).rgb; }
  if (bw.z > 0.03) { c += textureGrad(tLand, vec3(uz, ROCK), dx.xy, dy.xy).rgb * bw.z; nz = textureGrad(tLandN, vec3(uz, ROCK), dx.xy, dy.xy).rgb; }
  Cliff r; r.colour = c; r.rough = nx.z * bw.x + ny.z * bw.y + nz.z * bw.z;
  r.normal = normalize(N + (vec3(0.0, nx.y * 2.0 - 1.0, nx.x * 2.0 - 1.0) * bw.x + vec3(ny.x * 2.0 - 1.0, 0.0, ny.y * 2.0 - 1.0) * bw.y + vec3(nz.x * 2.0 - 1.0, nz.y * 2.0 - 1.0, 0.0) * bw.z) * bump);
  return r;
}
`;

/** Meadow, forest floor, maple litter, grey rock and snow. With PARK: mown, watered grass instead of litter. */
export const VALLEY_GLSL = /* glsl */ `
${CLIFF}
Ground shadeGround(vec3 wp, vec3 N, vec4 splat, float dist) {
  Ground g;
  vec2 uv = vec2(wp.x, -wp.z);
  float macro = fbm3(wp.xz * 0.013), meso = fbm3(wp.xz * 0.11 + 40.0);
  float far = smoothstep(40.0, 420.0, dist), close = 1.0 - smoothstep(14.0, 60.0, dist);
  bool fine = uFine > 0.5 && dist < 90.0;
  // Grass. Close by it is read twice with shifted copies, far away at two scales, so the repeat never lines up.
  vec3 a, nr; Shift sg;
  if (fine) { sg = shifted(uv * 0.29, 0.16); a = pick(tLand, GRASS, uv * 0.29, sg).rgb; nr = pick(tLandN, GRASS, uv * 0.29, sg).rgb; }
  else { a = land(GRASS, uv * 0.23); nr = landN(GRASS, uv * 0.23); }
  vec3 a2 = land(GRASS, uv * 0.031 + 0.37);
  float lum = grey(mix(a, a2, 0.25 + 0.5 * far)), brown = clamp((a.r - a.g) * 5.0 + 0.15, 0.0, 1.0);
  #ifdef PARK
  const float BROWN = 0.30; vec3 lush = vec3(0.215, 0.350, 0.100), dry = vec3(0.375, 0.415, 0.145), dark = vec3(0.105, 0.205, 0.066);
  #else
  const float BROWN = 0.55; vec3 lush = vec3(0.27, 0.385, 0.105), dry = vec3(0.66, 0.53, 0.235), dark = vec3(0.125, 0.205, 0.078);
  #endif
  // Clumps: darker hollows, paler tips, a few yellowed spots.
  float clump = vnoise(wp.xz * 1.35 + 5.0), speck = vnoise(wp.xz * 4.3), drier = smoothstep(0.40, 0.72, macro * 0.55 + meso * 0.35 + clump * 0.10);
  vec3 tone = mix(mix(lush, dry, drier), dark, splat.z * 0.8);
  tone *= mix(1.0, 0.66 + 0.52 * clump + 0.20 * speck, 1.0 - 0.75 * far);
  float contrast = mix(1.0, lum * 4.5, 0.85); vec3 grass = contrast * tone * 0.385;
  // Dead blades and earth between the tufts keep the scan's own brown.
  grass = mix(grass, a * vec3(0.62, 0.56, 0.52) * (0.8 + 0.4 * clump), brown * BROWN * close * (1.0 - splat.z));
  vec3 albedo = grass; vec2 nxy = nr.xy * 2.0 - 1.0; float rough = mix(0.84, 1.0, nr.z), nk = 1.15 * (1.0 - far);
  if (close > 0.0) nxy += (vec2(vnoise(wp.xz * 1.35 + vec2(5.35, 5.0)), vnoise(wp.xz * 1.35 + vec2(5.0, 5.35))) - clump) * vec2(-1.0, 1.0) * 0.9 * close;

  #ifdef PARK
  // Mower stripes: the blades lean away from the light, then towards it. A second pass was cut across.
  float across = dot(wp.xz, vec2(0.52, 0.31)), along = dot(wp.xz, vec2(-0.31, 0.52)), soft = clamp(fwidth(across) * 1.4, 0.05, 1.2);
  float stripe = smoothstep(-soft, soft, sin(across + (meso - 0.5) * 0.16)) * 2.0 - 1.0, cross2 = smoothstep(-soft, soft, sin(along * 0.5 + 1.0)) * 2.0 - 1.0;
  float cut = splat.x * (1.0 - 0.55 * far); albedo *= 1.0 + (0.17 * stripe + 0.05 * cross2) * cut; albedo = mix(albedo, albedo * mix(vec3(0.90, 1.02, 0.92), vec3(1.10, 1.0, 0.92), stripe * 0.5 + 0.5), cut); nxy += vec2(0.10, 0.06) * stripe * cut; nk *= 1.0 - 0.42 * splat.x;
  // Clippings left in rows, and places where the turf is thin.
  float thin = smoothstep(0.60, 0.80, meso * 0.7 + clump * 0.35) * splat.x * (1.0 - far); albedo = mix(albedo, albedo * vec3(1.28, 1.06, 0.80), thin * 0.6);
  splat.x = 0.0;
  #endif
  // Bare earth shows where the turf is broken.
  float bare = smoothstep(0.66, 0.80, meso * 0.62 + clump * 0.38 + splat.y * 0.25) * (1.0 - far) * (1.0 - 0.6 * splat.x);
  #ifdef PARK
  bare *= 0.45;
  #endif
  if (bare > 0.01) { vec3 soil = vec3(0.135, 0.098, 0.062) * (0.55 + 0.45 * contrast) * (0.8 + 0.5 * speck); albedo = mix(albedo, soil, bare * 0.85); rough = mix(rough, 1.0, bare); }
  float wl = smoothstep(0.32, 0.68, splat.x + (meso - 0.5) * 0.9) * step(0.01, splat.x);
  if (wl > 0.002) {
    vec2 lv = uv * 0.36; vec3 c, n;
    if (fine) { Shift sl = shifted(lv, 0.16); c = pick(tLand, LEAVES, lv, sl).rgb; n = pick(tLandN, LEAVES, lv, sl).rgb; } else { c = land(LEAVES, lv); n = landN(LEAVES, lv); }
    c = mix(c, vec3(grey(c)) * vec3(1.9, 0.62, 0.28), 0.50) * (0.72 + 0.56 * clump); // fresh fall over last year's
    albedo = mix(albedo, c, wl); nxy = mix(nxy, (n.xy * 2.0 - 1.0) * 1.2, wl); rough = mix(rough, 0.88, wl);
  }
  float wg = smoothstep(0.35, 0.65, splat.y + (meso - 0.5) * 0.5 + (speck - 0.5) * 0.35 * close + (lum - 0.224) * 0.8 * close) * step(0.01, splat.y);
  if (wg > 0.002) {
    vec2 gv = uv * 0.62; vec3 c, n;
    if (fine) { Shift sv = shifted(gv, 0.12); c = pick(tLand, GRAVEL, gv, sv).rgb; n = pick(tLandN, GRAVEL, gv, sv).rgb; } else { c = land(GRAVEL, gv); n = landN(GRAVEL, gv); }
    #ifdef PARK
    // Raked into furrows, with darker washed-out hollows.
    float furrow = sin(dot(wp.xz, vec2(9.0, 5.2)) + clump * 1.6); c = vec3(grey(c)) * mix(vec3(0.98, 0.80, 0.57), vec3(0.72, 0.58, 0.41), meso) * (0.8 + 0.4 * clump) * (1.0 + 0.09 * furrow * close); nxy = mix(nxy, vec2(0.36, -0.21) * cos(dot(wp.xz, vec2(9.0, 5.2)) + clump * 1.6) * close, wg);
    #else
    c *= mix(vec3(0.60, 0.545, 0.475), vec3(0.36, 0.325, 0.285), meso) * (0.72 + 0.56 * clump);
    #endif
    vec4 p = vec4(0.5, 0.5, 0.0, 0.0); if (fine) p = pebbles(uv, 0.23, 0.72);
    c = mix(c, vec3(0.30, 0.285, 0.26) * (0.45 + p.w * 1.1), p.z * 0.75 * close); vec2 gn = (n.xy * 2.0 - 1.0) * 1.1 + (p.xy * 2.0 - 1.0) * 1.3 * p.z * close;
    albedo = mix(albedo, c, wg); nxy = mix(nxy, nxy * 0.35 + gn, wg); rough = mix(rough, 0.95, wg);
  }
  vec3 n = bend(N, nxy, nk);

  float slope = 1.0 - N.y;
  // Turf slides off before the rock shows: a band of earth and rubble below every outcrop.
  float scar = smoothstep(0.09, 0.19, slope + (meso - 0.5) * 0.16 + (clump - 0.5) * 0.05);
  if (scar > 0.002) { vec3 soil = mix(vec3(0.150, 0.112, 0.074), vec3(0.105, 0.092, 0.072), meso) * (0.45 + 2.4 * lum) * (0.8 + 0.4 * speck); albedo = mix(albedo, soil, scar * 0.8 * (1.0 - 0.6 * far)); }
  float wr = smoothstep(0.17, 0.33, slope + (meso - 0.5) * 0.16);
  if (wr > 0.002) {
    Cliff k = cliffAt(wp, N, mix(0.13, 0.035, smoothstep(120.0, 700.0, dist)), 1.05); vec3 rc = k.colour; float rl = grey(rc);
    if (fine && dist < 45.0) { Cliff q = cliffAt(wp + 3.7, N, 0.61, 0.8); float w2 = 1.0 - smoothstep(18.0, 45.0, dist); rl *= mix(1.0, 0.35 + grey(q.colour) * 4.2, w2 * 0.7); rc *= mix(1.0, 0.35 + grey(q.colour) * 4.2, w2 * 0.7); k.normal = normalize(k.normal + (q.normal - N) * w2 * 0.7); }
    // From afar the scan would tile visibly: keep its tone and carve ribs and ledges with noise.
    float ff = smoothstep(180.0, 620.0, dist);
    if (ff > 0.0) { // Along the wall, measured on fixed axes: an axis turned with the normal would jump from triangle to triangle.
      float face = smoothstep(0.35, 0.65, abs(N.z) / (abs(N.x) + abs(N.z) + 1e-4)), hx = mix(wp.z, wp.x, step(0.5, face)); float ribs = fbm3(vec2(hx * 0.030 + wp.y * 0.010, wp.y * 0.009 + macro * 2.0)), ledge = vnoise(vec2(hx * 0.007 + macro * 4.0, wp.y * 0.060 + ribs * 3.0)); float t = 0.10 * (0.45 + 0.75 * ribs + 0.45 * ledge); rl = mix(rl, t, ff * 0.85); rc = mix(rc, vec3(t) * vec3(1.05, 1.0, 0.96), ff * 0.85); }
    // Between near and far the scan repeats every few metres: slabs of darker and lighter stone, leaning a little, hide it.
    float mid = smoothstep(26.0, 80.0, dist); if (mid > 0.0) { float hx = dot(wp.xz, vec2(0.74, 0.67)); vec2 q = vec2(hx * 0.085 + wp.y * 0.035, wp.y * 0.13 - hx * 0.018 + macro * 3.0); float slab = fbm3(q), crack = smoothstep(0.0, 0.10, abs(vnoise(q * 1.7 + 11.0) - 0.5)); float k2 = mix(1.0, (0.30 + 1.42 * slab) * (0.62 + 0.38 * crack), mid); rl *= k2; rc *= k2; }
    // Cool grey stone with strata, dark where water runs, moss and lichen on the ledges.
    float strata = 0.80 + 0.40 * vnoise(vec2(wp.y * 0.55 + meso * 3.0, macro * 6.0)), wet = smoothstep(0.58, 0.80, vnoise(vec2(dot(wp.xz, vec2(0.42, 0.37)), wp.y * 0.05)));
    rc = mix(vec3(rl), rc, 0.35) * vec3(1.12, 1.06, 1.02) * strata * (1.0 - 0.42 * wet);
    rc = mix(rc, vec3(rl) * vec3(1.35, 1.36, 1.10), smoothstep(0.64, 0.74, vnoise(wp.xz * 0.9 + wp.y * 0.7)) * 0.45 * (1.0 - far));
    rc = mix(rc, rl * vec3(0.55, 0.72, 0.24), smoothstep(0.42, 0.78, N.y + (meso - 0.5) * 0.7 + (clump - 0.5) * 0.2) * 0.75);
    albedo = mix(albedo, rc, wr); n = normalize(mix(n, k.normal, wr)); rough = mix(rough, mix(k.rough, 0.55, wet * 0.5), wr);
  }
  // Distant slopes read as tree canopy; the highest ground is snow.
  float canopy = far * smoothstep(300.0, 1100.0, dist) * (1.0 - smoothstep(560.0, 900.0, wp.y));
  canopy *= smoothstep(0.30, 0.62, N.y + (meso - 0.5) * 0.3);
  if (canopy > 0.002) {
    // Shear the pattern with height so steep ground does not smear it into streaks.
    // The shear leans with the slope, or the two would cancel out on ground that falls the same way.
    vec2 cp = wp.xz + wp.y * vec2(0.9, -0.7) * mix(1.0, -1.0, smoothstep(-0.12, 0.12, dot(N.xz, vec2(0.79, -0.61))));
    // Single crowns are finer than a pixel from far off: there only the drifts of colour are left.
    float seen = 1.0 - smoothstep(0.25, 0.9, length(fwidth(cp)) * 0.16);
    float c1 = mix(0.5, fbm3(cp * 0.045), 0.35 + 0.65 * seen), c2 = mix(0.5, vnoise(cp * 0.16), seen);
    vec3 cc = mix(vec3(0.022, 0.044, 0.018), vec3(0.082, 0.098, 0.030), c1 * 0.7 + c2 * 0.4);
    #ifndef PARK
    float drift = fbm3(cp * 0.0062 + 9.0) + (c1 - 0.5) * 0.16; cc = mix(cc, mix(vec3(0.085, 0.072, 0.024), vec3(0.092, 0.050, 0.024), smoothstep(0.55, 0.72, drift)), smoothstep(0.46, 0.70, drift) * 0.6 * mix(1.0, 0.45, smoothstep(700.0, 2600.0, dist)));
    #endif
    albedo = mix(albedo, cc * (0.55 + 0.9 * c2), canopy * 0.92); rough = mix(rough, 1.0, canopy);
    n = normalize(n + vec3(vnoise(cp * 0.11 + 3.0) - 0.5, 0.0, vnoise(cp * 0.11 + 19.0) - 0.5) * 0.9 * canopy * seen);
  }
  #ifndef PARK
  // On the volcano the snow reaches down the ravines and leaves the ridges between them bare.
  vec2 peak = wp.xz + vec2(2300.0, 5600.0); float onPeak = 1.0 - smoothstep(2600.0, 3600.0, length(peak)), streak = 0.0;
  if (wp.y > 380.0 || onPeak > 0.0) { // lower down the noise below can never add up to snow
  if (onPeak > 0.0) { float turn = atan(peak.y, peak.x); streak = (vnoise(vec2(turn * 21.0 + 60.0, length(peak) * 0.0009)) - 0.5) * 520.0 + (vnoise(vec2(turn * 64.0 + 90.0, length(peak) * 0.002)) - 0.5) * 240.0; }
  float snow = smoothstep(760.0, 1010.0, wp.y + (fbm3(wp.xz * 0.004) - 0.5) * mix(620.0, 260.0, onPeak) + (vnoise(wp.xz * 0.02) - 0.5) * 120.0 * (1.0 - onPeak) + streak * onPeak) * smoothstep(0.35, 0.62, N.y);
  albedo = mix(albedo, vec3(0.86, 0.89, 0.95), snow); rough = mix(rough, 0.75, snow);
  }
  #endif
  albedo *= 1.0 - 0.45 * splat.w; rough = mix(rough, 0.35, splat.w * 0.7);
  g.albedo = albedo; g.normal = n; g.rough = rough;
  return g;
}`;

export const CLIFF_GLSL = CLIFF;
