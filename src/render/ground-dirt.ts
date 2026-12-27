import { CLIFF_GLSL } from './ground-land.ts';

/** Loose ground: the desert, the stadium's clay, and the dirt course that crosses both. */

/** Tyre prints, clods and stones laid over open ground, twice at different angles so no pattern shows. */
const CHURNED = /* glsl */ `
struct Churned { vec2 slope; float height; float stone; };
/** \`much\` 0..1: how driven over it is. \`wp\` moves with the eye so deep prints look deep. */
Churned churned(vec2 at, float much, float dist) {
  vec2 q1 = vec2(at.x * 0.87 + at.y * 0.49, at.x * 0.49 - at.y * 0.87) * 0.285, q2 = vec2(at.x * 0.31 - at.y * 0.95, -at.x * 0.95 - at.y * 0.31) * 0.231 + 0.4;
  float which = smoothstep(0.42, 0.58, vnoise(at * 0.13 + 3.0)); vec4 a = landX(TREADS, q1), b = uFine > 0.5 ? landX(TREADS, q2) : a;
  vec2 sa = a.xy * 2.0 - 1.0, sb = uFine > 0.5 ? b.xy * 2.0 - 1.0 : sa; // back to the world's own right and up
  sa = vec2(sa.x * 0.87 + sa.y * 0.49, -(sa.x * 0.49 - sa.y * 0.87)); sb = uFine > 0.5 ? vec2(sb.x * 0.31 - sb.y * 0.95, sb.x * 0.95 + sb.y * 0.31) : sa;
  Churned c; float near = 1.0 - smoothstep(14.0, 70.0, dist); c.slope = mix(sa, sb, which) * much * near; c.height = mix(0.45, mix(a.z, b.z, which), much * (1.0 - smoothstep(40.0, 130.0, dist))); c.stone = mix(a.w, b.w, which) * near; return c;
}
/** Shifts a point on the ground by the depth of what lies there. */
vec2 sunk(vec2 at, vec3 wp, float height, float depth) { vec3 v = cameraPosition - wp; return at + v.xz / max(v.y, length(v) * 0.16) * (height - 0.55) * depth; }
`;

/**
 * Red sand, cracked earth, pebbles and banded cliffs.
 * `splat` = cracked earth, pebbles, dry scrub, damp river bed.
 */
export const DESERT_GLSL = /* glsl */ `
#define DESERT_VERGE
${CLIFF_GLSL}${CHURNED}
/** Noise laid on upright faces: two fixed directions, blended by which way the rock looks, so nothing swings with the normal. */
float upright(vec3 wp, vec2 lean, vec2 f, float seed) { return vnoise(vec2(wp.z * f.x + seed, wp.y * f.y + seed)) * lean.x + vnoise(vec2(wp.x * f.x + seed + 31.0, wp.y * f.y + seed)) * lean.y; }
/** Beds of sandstone, flat across the whole land: thick rust-red cliffs, thin shales, now and then a pale seam. */
vec3 strata(float y, float wobble) {
  float t = y * 0.050 + wobble;
  float a = vnoise(vec2(t, 1.7)), b = vnoise(vec2(t * 4.3, 5.1)), c = vnoise(vec2(t * 13.0, 9.4)), e = vnoise(vec2(t * 41.0, 3.3));
  vec3 col = mix(vec3(0.400, 0.128, 0.056), vec3(0.580, 0.245, 0.112), smoothstep(0.28, 0.72, a));
  col = mix(col, vec3(0.690, 0.420, 0.245), smoothstep(0.70, 0.84, b) * 0.40);
  col = mix(col, vec3(0.260, 0.078, 0.042), smoothstep(0.66, 0.80, c) * 0.42 * (0.5 + a));
  return col * (0.80 + 0.26 * e + 0.14 * c);
}
/** Mud dried into plates: distance to the nearest crack, and a tone per plate. */
vec2 plates(vec2 p) {
  vec2 i = floor(p), f = fract(p); float d1 = 8.0, d2 = 8.0, id = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 c = vec2(float(x), float(y)); vec2 h = fract(sin(vec2(dot(i + c, vec2(127.1, 311.7)), dot(i + c, vec2(269.5, 183.3)))) * 437.585); float d = length(c + 0.12 + 0.76 * h - f); if (d < d1) { d2 = d1; d1 = d; id = h.x; } else d2 = min(d2, d); }
  return vec2(d2 - d1, id);
}
Ground shadeGround(vec3 wp, vec3 N, vec4 splat, float dist) {
  Ground g;
  vec2 uv = vec2(wp.x, -wp.z);
  float macro = fbm3(wp.xz * 0.011), meso = fbm3(wp.xz * 0.10 + 40.0), spot = vnoise(wp.xz * 0.9 + 3.0), far = smoothstep(40.0, 420.0, dist), close = 1.0 - smoothstep(16.0, 70.0, dist);
  bool fine = uFine > 0.5 && dist < 90.0;
  vec3 a, nr; if (fine) { Shift s = shifted(uv * 0.33, 0.10); a = pick(tLand, GRASS, uv * 0.33, s).rgb; nr = pick(tLandN, GRASS, uv * 0.33, s).rgb; } else { a = land(GRASS, uv * 0.21); nr = landN(GRASS, uv * 0.21); }
  // Drifts: pale blown sand over iron-red hardpan, with darker crust where water once stood.
  float blown = smoothstep(0.34, 0.66, macro * 0.55 + meso * 0.45), crust = smoothstep(0.50, 0.66, fbm3(wp.xz * 0.034 + 17.0) + (spot - 0.5) * 0.12) * (1.0 - blown * 0.6);
  vec3 albedo = a * mix(vec3(1.24, 0.66, 0.40), vec3(1.92, 1.50, 1.06), blown); albedo = mix(albedo, albedo * vec3(0.66, 0.55, 0.50), crust);
  albedo *= 0.84 + 0.32 * spot * (1.0 - 0.6 * far) + 0.10 * (vnoise(wp.xz * 5.1) - 0.5) * close;
  vec2 nxy = (nr.xy * 2.0 - 1.0) * 0.9; float rough = 0.93;
  float open = 1.0 - max(splat.x, splat.y), rip = open * blown * (1.0 - smoothstep(20.0, 85.0, dist)) * smoothstep(0.40, 0.58, fbm3(wp.xz * 0.045 + 7.0)) * smoothstep(0.88, 0.97, N.y);
  // Wind ripples: gentle on one side, steep on the other.
  if (rip > 0.01) { float ph = dot(wp.xz, vec2(6.8, 10.4)) + fbm3(wp.xz * 0.35) * 9.0, w = sin(ph + 0.45 * sin(ph)); nxy += vec2(0.42, -0.62) * cos(ph + 0.45 * sin(ph)) * 0.55 * rip; albedo *= 1.0 + (0.13 * w) * rip; }
  float wc = smoothstep(0.30, 0.66, splat.x + crust * 0.35 + (meso - 0.5) * 0.9) * step(0.01, splat.x + crust);
  if (wc > 0.002) {
    vec2 cu = uv * 0.23; vec3 c, n; if (fine) { Shift s = shifted(cu, 0.12); c = pick(tLand, LEAVES, cu, s).rgb; n = pick(tLandN, LEAVES, cu, s).rgb; } else { c = land(LEAVES, cu); n = landN(LEAVES, cu); }
    c = mix(vec3(grey(c)), c, 0.5) * mix(vec3(1.90, 1.14, 0.76), vec3(1.30, 0.70, 0.46), macro); albedo = mix(albedo, c * (0.8 + 0.4 * spot), wc); nxy = mix(nxy, (n.xy * 2.0 - 1.0) * 1.3, wc); rough = mix(rough, 0.94, wc);
  }
  // Desert pavement: where the wind has carried the sand off, a dark skin of stones is left.
  float pave = smoothstep(0.50, 0.63, fbm3(wp.xz * 0.052 + 71.0) + (meso - 0.5) * 0.22) * (1.0 - 0.75 * blown);
  float wg = max(smoothstep(0.35, 0.65, splat.y + (meso - 0.5) * 0.7 + (spot - 0.5) * 0.2) * step(0.01, splat.y), pave * 0.86);
  if (wg > 0.002) { vec2 gu = uv * 0.46; vec3 c, n; if (fine) { Shift s = shifted(gu, 0.12); c = pick(tLand, GRAVEL, gu, s).rgb; n = pick(tLandN, GRAVEL, gu, s).rgb; } else { c = land(GRAVEL, gu); n = landN(GRAVEL, gu); } c *= mix(vec3(1.02, 0.43, 0.225), vec3(0.64, 0.275, 0.155), meso) * (0.8 + 0.4 * spot); albedo = mix(albedo, c, wg); nxy = mix(nxy, (n.xy * 2.0 - 1.0) * 1.2, wg); rough = mix(rough, 0.95, wg); }
  // Old water lay here and left curling plates of mud.
  float mud = smoothstep(0.30, 0.55, wc * (0.35 + 0.9 * splat.w + 0.5 * crust)) * (1.0 - smoothstep(26.0, 60.0, dist)) * smoothstep(0.08, 0.30, splat.x + splat.w) * smoothstep(0.955, 0.985, N.y);
  if (fine && mud > 0.01) { vec2 jag = vec2(vnoise(wp.xz * 3.7), vnoise(wp.xz * 3.7 + 19.0)) * 0.34, q = plates(wp.xz * 1.75 + (meso - 0.5) * 0.9 + jag), q2 = plates(wp.xz * 5.3 + 9.0 + jag); float aa = 0.010 + dist * 0.0016, crack = min(smoothstep(0.004, 0.030 + 0.05 * spot + aa, q.x), mix(1.0, smoothstep(0.008, 0.05 + aa, q2.x), 0.55 * close)); albedo = mix(albedo, albedo * mix(0.26, 1.0, crack) * (0.86 + 0.34 * q.y) * (1.0 + 0.12 * (1.0 - smoothstep(0.05, 0.22, q.x))), mud); }
  // Stones the wind has left standing, each with sand blown away around it.
  if (fine) {
    vec4 p = pebbles(uv, 0.17, 0.86 - 0.16 * meso - 0.10 * wc), q = pebbles(uv + 7.3, 0.41, 0.80 - 0.18 * wg); float k = p.z * close, k2 = q.z * close * (1.0 - k);
    albedo = mix(albedo, mix(vec3(0.24, 0.085, 0.045), vec3(0.45, 0.225, 0.125), p.w), k * 0.9); nxy = mix(nxy, (p.xy * 2.0 - 1.0) * 2.0, k); albedo = mix(albedo, mix(vec3(0.20, 0.085, 0.05), vec3(0.38, 0.185, 0.105), q.w), k2 * 0.7); nxy = mix(nxy, (q.xy * 2.0 - 1.0) * 1.5, k2 * 0.8);
  }
  vec3 n = bend(N, nxy, 1.0 - far);
  // Scrub seen from a distance reads as speckle.
  float scrub = smoothstep(0.66, 0.78, vnoise(wp.xz * 0.34) * 0.72 + macro * 0.42) * smoothstep(90.0, 260.0, dist) * smoothstep(0.86, 0.95, N.y);
  albedo = mix(albedo, vec3(0.135, 0.115, 0.055), scrub * 0.55);

  float slope = 1.0 - N.y;
  // Rubble and gullies below the cliffs.
  float scree = smoothstep(0.05, 0.13, slope + (meso - 0.5) * 0.08) * (1.0 - far * 0.5);
  // Gullies run straight down. Two fixed directions, blended: one turning with the slope would swing far from the origin and draw rings.
  if (scree > 0.002) { vec2 lean = N.xz * N.xz; float gully = smoothstep(0.50, 0.70, dot(lean, vec2(vnoise(vec2(wp.z * 0.30, macro * 9.0)), vnoise(vec2(wp.x * 0.30, macro * 9.0 + 5.0)))) / (lean.x + lean.y + 1e-5)) * (0.55 + 0.45 * spot); albedo = mix(albedo, albedo * mix(vec3(0.86, 0.78, 0.74), vec3(0.55, 0.46, 0.43), gully), scree); }
  // Talus: broken rock of all sizes, coarser towards the cliff it fell from.
  float talus = smoothstep(0.06, 0.17, slope + (meso - 0.5) * 0.07) * step(splat.z, 0.1);
  if (talus > 0.002) {
    vec2 tu = uv * mix(0.21, 0.075, smoothstep(60.0, 260.0, dist)); vec3 c = land(GRAVEL, tu); vec3 n2 = landN(GRAVEL, tu); float lump = vnoise(wp.xz * 0.55 + 7.0);
    c = vec3(grey(c)) * mix(vec3(1.32, 0.52, 0.27), vec3(0.80, 0.29, 0.16), smoothstep(0.35, 0.65, meso * 0.6 + lump * 0.4)) * (0.62 + 0.62 * lump);
    // Slides run straight down between ribs of harder rock, whose beds still show through.
    vec2 fall = N.xz * N.xz; fall /= fall.x + fall.y + 1e-5; float slide = upright(vec3(wp.x, 0.0, wp.z), fall, vec2(0.16, 1.0), 3.0), slide2 = upright(vec3(wp.x, 0.0, wp.z), fall, vec2(0.61, 1.0), 13.0), rib = smoothstep(0.50, 0.66, slide * 0.65 + slide2 * 0.35 + (lump - 0.5) * 0.3);
    albedo = mix(albedo, strata(wp.y, macro * 0.55) * (0.62 + 0.5 * lump), talus * rib * 0.72); albedo *= 1.0 - 0.30 * talus * (1.0 - smoothstep(0.30, 0.48, slide * 0.6 + slide2 * 0.4));
    float show = talus * smoothstep(0.30, 0.62, lump * 0.45 + meso * 0.35 + slope * 1.2); albedo = mix(albedo, c, show * 0.85); n = normalize(n + vec3(n2.x * 2.0 - 1.0, 0.0, 1.0 - n2.y * 2.0) * 0.8 * show * (1.0 - 0.7 * far));
    // Boulders by the thousand, a metre or two across, then half that.
    if (uFine > 0.5 && dist < 420.0) {
      float w2 = talus * (1.0 - smoothstep(200.0, 420.0, dist)) * smoothstep(0.30, 0.55, slide * 0.5 + lump * 0.5); vec4 p = pebbles(uv, 0.021, 0.60 - 0.22 * rib), q = pebbles(uv + 3.1, 0.052, 0.62 - 0.16 * lump); float k = p.z * w2, k2 = q.z * w2 * (1.0 - k) * (1.0 - smoothstep(90.0, 220.0, dist));
      albedo = mix(albedo, mix(vec3(0.21, 0.075, 0.042), vec3(0.47, 0.20, 0.105), p.w) * (0.8 + 0.4 * spot), k * 0.85); albedo = mix(albedo, mix(vec3(0.19, 0.075, 0.045), vec3(0.42, 0.185, 0.10), q.w), k2 * 0.75);
      n = normalize(n + vec3(p.x * 2.0 - 1.0, 0.0, 1.0 - p.y * 2.0) * 1.5 * k + vec3(q.x * 2.0 - 1.0, 0.0, 1.0 - q.y * 2.0) * 1.2 * k2);
    }
  }
  float carved = step(0.1, splat.z), wr = max(smoothstep(0.26, 0.40, slope + (meso - 0.5) * 0.12), carved * smoothstep(0.05, 0.22, slope));
  if (wr > 0.002) {
    vec2 lean = N.xz * N.xz; lean /= lean.x + lean.y + 1e-5; float polished = smoothstep(0.55, 0.95, splat.z), ff = smoothstep(160.0, 700.0, dist);
    Cliff k = cliffAt(wp, N, mix(0.085, 0.024, smoothstep(110.0, 600.0, dist)), 1.15 - 0.55 * polished); float rl = grey(k.colour);
    if (fine) { float w2 = 1.0 - smoothstep(30.0, 90.0, dist); Cliff q = cliffAt(wp + 5.1, N, 0.43, 0.8); rl *= mix(1.0, 0.35 + grey(q.colour) * 5.8, w2 * (0.6 - 0.25 * polished)); k.normal = normalize(k.normal + (q.normal - N) * w2 * (0.8 - 0.3 * polished)); }
    float bend1 = upright(wp, lean, vec2(0.045, 0.03), 4.0), run = upright(wp, lean, vec2(0.33, 0.021), 9.0), run2 = upright(wp, lean, vec2(1.25, 0.05), 17.0);
    vec3 rock = strata(wp.y, macro * 0.55 + bend1 * 0.10) * mix(clamp(rl * 6.4, 0.22, 1.75), 0.66 + 0.62 * run, ff * 0.75);
    // Joints: thin dark lines that run down through the beds, leaning a little.
    float joint = 1.0 - smoothstep(0.0, 0.030, abs(upright(wp + vec3(wp.y, 0.0, wp.y) * 0.05, lean, vec2(0.105, 0.010), 23.0) - 0.5)); rock *= 1.0 - 0.50 * joint * (1.0 - polished) * (1.0 - 0.5 * ff);
    // Kilometres away the shadow maps are over and the air has taken the red: clefts and ledges carry their own shade.
    float remote = smoothstep(420.0, 1300.0, dist) * (1.0 - polished);
    if (remote > 0.0) { float cleft = upright(wp, lean, vec2(0.030, 0.0035), 61.0) * 0.6 + upright(wp, lean, vec2(0.105, 0.022), 67.0) * 0.4, ledge = vnoise(vec2(wp.y * 0.075, 77.0)); rock = mix(rock, mix(vec3(grey(rock)) * vec3(1.32, 0.90, 0.68), rock, 0.55) * (0.34 + 0.72 * smoothstep(0.30, 0.62, cleft)) * (0.80 + 0.32 * smoothstep(0.30, 0.60, ledge)), remote); }
    // Desert varnish: what the rain carries down has painted the walls almost black in streaks.
    float varnish = smoothstep(0.54, 0.74, run * 0.72 + run2 * 0.28 + (macro - 0.5) * 0.35) * smoothstep(0.30, 0.55, slope); rock = mix(rock, rock * vec3(0.34, 0.27, 0.28) + vec3(0.010, 0.007, 0.008), varnish * mix(0.62, 0.42, polished));
    if (polished > 0.0) {
      // Old dunes turned to stone, cut across by floods: fine laminae that swoop with the shape of the wall.
      float ph = wp.y * 1.15 + upright(wp, lean, vec2(0.085, 0.11), 41.0) * 8.0 + upright(wp, lean, vec2(0.33, 0.30), 47.0) * 1.2, l1 = vnoise(vec2(ph, 2.0)), l2 = vnoise(vec2(ph * 4.1, 6.0)), seen = 1.0 - smoothstep(50.0, 170.0, dist);
      vec3 silk = mix(vec3(0.47, 0.155, 0.062), vec3(0.83, 0.42, 0.205), smoothstep(0.22, 0.78, l1 * 0.75 + bend1 * 0.25)); silk = mix(silk, vec3(0.93, 0.62, 0.40), smoothstep(0.70, 0.86, l1) * 0.55); silk *= 1.0 + (l2 - 0.5) * 0.50 * seen;
      silk *= 0.50 + 0.50 * clamp(rl * 6.0, 0.3, 1.6); silk = mix(silk, silk * vec3(0.42, 0.34, 0.33), varnish * 0.5); rock = mix(rock, silk, polished * 0.88);
    }
    rock = mix(rock, a * vec3(1.6, 1.1, 0.8), smoothstep(0.62, 0.86, N.y) * 0.62); // sand lies on the ledges
    albedo = mix(albedo, rock, wr); n = normalize(mix(n, k.normal, wr)); rough = mix(rough, 0.80 + 0.14 * k.rough - 0.16 * polished, wr);
  }
  albedo = mix(albedo, vec3(grey(albedo)) * vec3(1.40, 0.92, 0.66), 0.45 * smoothstep(600.0, 2200.0, dist));
  albedo *= 1.0 - 0.42 * splat.w * (0.6 + 0.8 * spot); rough -= 0.16 * splat.w;
  g.albedo = albedo; g.normal = n; g.rough = rough;
  return g;
}`;

/** Packed clay hauled into the stadium. `splat` = churned, loose, -, damp. */
export const CLAY_GLSL = /* glsl */ `
${CHURNED}
Ground shadeGround(vec3 wp, vec3 N, vec4 splat, float dist) {
  Ground g;
  float macro = fbm3(wp.xz * 0.045), meso = fbm3(wp.xz * 0.23 + 20.0), spot = vnoise(wp.xz * 1.1 + 9.0), far = smoothstep(30.0, 200.0, dist), close = 1.0 - smoothstep(16.0, 70.0, dist);
  bool fine = uFine > 0.5 && dist < 90.0;
  float much = 0.45 + 0.55 * smoothstep(0.30, 0.55, vnoise(wp.xz * 0.075 + 31.0));
  Churned t = churned(wp.xz, much, dist); vec2 at = wp.xz;
  if (uFine > 1.5 && dist < 26.0) { at = sunk(wp.xz, wp, t.height, 0.085 * (1.0 - smoothstep(14.0, 26.0, dist))); t = churned(at, much, dist); }
  vec2 uv = vec2(at.x, -at.y);
  vec3 a, nr; if (fine) { Shift s = shifted(uv * 0.27, 0.13); a = pick(tLand, GRASS, uv * 0.27, s).rgb; nr = pick(tLandN, GRASS, uv * 0.27, s).rgb; } else { a = land(GRASS, uv * 0.27); nr = landN(GRASS, uv * 0.27); }
  vec3 a2 = land(GRASS, uv * 0.061 + 0.4);
  float lum = grey(mix(a, a2, 0.25 + 0.4 * far));
  // Dry orange crust, darker clay where it was watered, dusty pale tops.
  vec3 c = lum * mix(vec3(2.05, 0.84, 0.36), vec3(1.16, 0.50, 0.27), smoothstep(0.38, 0.62, macro)) * (0.62 + 0.55 * meso + 0.24 * spot);
  // The water cart drives in long loops.
  float cart = length(wp.xz - vec2(30.0, -60.0)) + (macro - 0.5) * 16.0, watered = smoothstep(0.25, 0.75, sin(cart * 0.29) * 0.5 + 0.5) * smoothstep(0.35, 0.60, vnoise(wp.xz * 0.028 + 3.0));
  float damp = clamp(smoothstep(0.50, 0.70, macro * 0.7 + meso * 0.3 + splat.w * 0.3) + watered * 0.75, 0.0, 1.0); c *= mix(vec3(1.0), vec3(0.50, 0.43, 0.41), damp);
  float rough = mix(0.93, 0.56, damp * 0.75);
  // Old tyre arcs cross the floor everywhere: dark where they cut, pale crumbs beside them.
  float arcs = 0.0, lips = 0.0; vec2 cutN = vec2(0.0);
  for (int i = 0; i < 3; i++) { vec2 q = wp.xz - vec2(60.0 + 90.0 * float(i), -20.0 + 40.0 * sin(float(i) * 2.1)); float r = length(q) + (macro - 0.5) * 9.0, w = sin(r * 0.9), on = smoothstep(0.42, 0.58, vnoise(vec2(r * 0.14, atan(q.y, q.x) * 1.4 + float(i) * 7.0))), cutIn = smoothstep(0.80, 0.94, w) * on; arcs = max(arcs, cutIn); lips = max(lips, smoothstep(0.55, 0.74, w) * (1.0 - smoothstep(0.76, 0.86, w)) * on); cutN += q / max(length(q), 0.1) * cos(r * 0.9) * smoothstep(0.55, 0.8, w) * on; }
  c *= 1.0 - 0.34 * arcs * (1.0 - 0.7 * far); c *= 1.0 + 0.20 * lips * (1.0 - 0.8 * far) * (1.0 - damp);
  // Prints: packed and dark in the hollows, dry on what stands up. Then the stones.
  float gritty = smoothstep(0.46, 0.66, vnoise(wp.xz * 0.16 + 11.0) * 0.75 + spot * 0.3); c *= mix(1.0, 0.40 + 1.32 * t.height, mix(0.55, 0.85, gritty)); c = mix(c, mix(vec3(0.12, 0.062, 0.038), vec3(0.29, 0.165, 0.105), t.stone), step(0.02, t.stone) * min(t.stone * 3.0, 0.85) * (0.10 + 0.90 * gritty));
  vec2 nxy = (nr.xy * 2.0 - 1.0) * 0.75 * (1.0 - far * 0.8) + t.slope * 1.15;
  g.albedo = c; g.rough = rough + 0.05 * (t.height - 0.45); g.normal = normalize(bend(N, nxy, 1.0) + vec3(cutN.x, 0.0, cutN.y) * -0.16 * close);
  return g;
}`;

/** A dirt course over the local ground: packed lanes, ruts with thrown-up lips, loose edges, painted ramp lips. */
export const DIRT_ROAD = /* glsl */ `
  float d = vRoad.x, s = vRoad.y, h = vRoad.z, ad = abs(d), dist = length(vWorld - cameraPosition);
  vec3 N = normalize(vWorldN), R = roadRight(N);
  float n1 = fbm3(vec2(d * 0.5, s * 0.06)), n2 = vnoise(vec2(s * 0.35, d * 0.2 + 4.0)), n3 = vnoise(vec2(d * 1.9, s * 1.3)), aaD = max(fwidth(d), 0.004), aaS = max(fwidth(s), 0.004), close = 1.0 - smoothstep(14.0, 70.0, dist);
  float lane = 1.0 - smoothstep(h - 1.3 + n2 * 1.4, h + 0.9 + n2 * 1.4, ad + (n3 - 0.5) * 0.7);
  // Loose soil swept off the line heaps up along both edges.
  float bermAt = h - 0.1 + n2 * 1.3, berm = exp(-pow((ad - bermAt) / 0.62, 2.0)) * (0.40 + 0.75 * vnoise(vec2(s * 0.22, sign(d) * 5.0 + 9.0)));
  vec4 sp = vSplat; sp.x *= 1.0 - lane; sp.y = max(sp.y * (1.0 - lane), clamp(berm * 1.15 + (smoothstep(h - 1.0, h + 0.3, ad) - smoothstep(h + 0.6, h + 2.0 + n2 * 2.4, ad)) * 0.35 * n3, 0.0, 1.0));
  Ground ground = shadeGround(vWorld, N, sp, dist);
#ifdef DESERT_VERGE
  // Beside the course: pairs of tracks where others ran wide or turned round, and a fringe of darker gravel thrown off the line.
  float side = sign(d), off = ad - h, open = (1.0 - lane) * (1.0 - smoothstep(70.0, 220.0, dist));
  if (open > 0.01) {
    float w1 = 1.6 + 7.5 * vnoise(vec2(s * 0.017, side * 7.0 + 21.0)), w2 = 2.4 + 9.0 * vnoise(vec2(s * 0.027, side * 5.0 + 41.0)), m1 = smoothstep(0.38, 0.52, vnoise(vec2(s * 0.021, side + 63.0))), m2 = smoothstep(0.46, 0.58, vnoise(vec2(s * 0.016, side + 83.0)));
    vec2 v1 = rutPair(off - w1, 0.84, 0.17) * m1, v2 = rutPair(off - w2, 0.84, 0.15) * m2; vec4 tr = landX(TREADS, vec2(off - w1, s) * vec2(0.305, 0.27)); float worn = clamp(v1.x + v2.x, 0.0, 1.0), lift = clamp(-(v1.x + v2.x) * 3.0, 0.0, 1.0);
    ground.albedo *= 1.0 - open * worn * (0.62 - 0.34 * tr.z); ground.albedo *= 1.0 + 0.24 * open * lift; ground.normal = tilt(ground.normal, R, vec2((v1.y + v2.y) * 0.07 * side, 0.0) * open * close, 1.0);
    float spill = (1.0 - smoothstep(0.4, 4.5, off + (n1 - 0.5) * 5.0)) * smoothstep(0.30, 0.62, vnoise(vec2(s * 0.7, d * 1.7)) * 0.6 + vnoise(vec2(s * 3.1, d * 4.3)) * 0.45); ground.albedo = mix(ground.albedo, ground.albedo * vec3(0.50, 0.42, 0.40), spill * open * 0.8);
  }
#endif
  if (lane > 0.001) {
    float ld = d - vRoad.w, wander = (vnoise(vec2(s * 0.05, 2.0)) - 0.5) * 3.0, weave = (vnoise(vec2(s * 0.11, 12.0)) - 0.5) * 0.5;
    vec2 r1 = rutPair(ld + weave * 0.5, 0.86, 0.26), r2 = rutPair(d - wander - h * 0.4, 0.86, 0.19) * 0.6, r3 = rutPair(d + wander + h * 0.45, 0.86, 0.19) * 0.6, r4 = rutPair(ld * 0.92 - weave * 2.2 + 0.5, 0.86, 0.20) * 0.55;
    vec2 cutIn = (r1 + r2 + r3 + r4) * (0.50 + 0.60 * n1); float rut = clamp(cutIn.x, 0.0, 1.0), heap = clamp(-cutIn.x * 3.2, 0.0, 1.0);
    // Tyre prints run with the road; the eye sees into them.
    vec2 ru = vec2(d + weave * 0.6, s) * vec2(0.305, 0.27); vec4 t = landX(TREADS, ru);
    if (uFine > 1.5 && dist < 26.0) { vec3 v = cameraPosition - vWorld; vec2 look = vec2(dot(v.xz, R.xz), dot(v.xz, vec2(R.z, -R.x))) / max(v.y, length(v) * 0.16); ru += look * (t.z - 0.55) * 0.028 * (1.0 - smoothstep(14.0, 26.0, dist)); t = landX(TREADS, ru); }
    if (uFine > 0.5) { vec4 t2 = landX(TREADS, vec2(-d * 0.262 + 0.37, s * 0.241 + 0.13)); t2.x = 1.0 - t2.x; t = mix(t, t2, smoothstep(0.44, 0.56, vnoise(vec2(d * 0.21, s * 0.09)))); }
    float deep = mix(0.45, t.z, 1.0 - smoothstep(45.0, 130.0, dist));
    vec3 packed = ground.albedo * packedTone; packed = mix(packed, vec3(grey(packed)) * packedTone * vec3(1.45, 0.95, 0.72), 0.25);
    packed *= mix(1.0, 0.42 + 1.26 * deep, 0.80); packed *= 1.0 - 0.36 * rut; packed *= 1.0 + 0.26 * heap; packed = mix(packed, packed * 1.26, smoothstep(0.52, 0.75, n1) * 0.6);
    // Damp hollows stay dark; the rest has dried to dust.
    float damp = smoothstep(0.55, 0.72, fbm3(vec2(d * 0.17 + 3.0, s * 0.031)) + 0.12 * rut); packed *= mix(vec3(1.0), vec3(0.56, 0.50, 0.48), damp);
    packed = mix(packed, mix(vec3(0.15, 0.072, 0.045), vec3(0.33, 0.185, 0.12), t.w), min(t.w * 3.0, 0.85) * close * smoothstep(0.1, 0.5, 1.0 - rut));
    vec2 slope = (t.xy * 2.0 - 1.0) * 1.05 * close + vec2(cutIn.y * 0.085, 0.0) * (1.0 - smoothstep(50.0, 160.0, dist));
    vec3 nn = tilt(normalize(mix(ground.normal, N, 0.55)), R, slope, 1.0);
    ground.albedo = mix(ground.albedo, packed, lane); ground.normal = normalize(mix(ground.normal, nn, lane)); ground.rough = mix(ground.rough, 0.86 - 0.16 * rut - 0.20 * damp, lane);
#if defined(DESERT_VERGE) && !defined(SOAKED)
    ground.rough = max(ground.rough, 0.84); // dry dust never shines, not even towards a low sun
#endif
  }
  float bermSlope = 2.0 * (ad - bermAt) / 0.38 * berm; ground.normal = tilt(ground.normal, R, vec2(sign(d) * bermSlope * 0.11, (n3 - 0.5) * berm * 0.5) * (1.0 - smoothstep(60.0, 180.0, dist)), 1.0); ground.albedo *= 1.0 + 0.12 * berm;
  float ss = s > lap.x * 0.5 ? s - lap.x : s, chalk = smoothstep(0.25, 0.6, n1 * 0.6 + vnoise(vec2(d * 4.0, s * 4.0)) * 0.4);
  float band = step(-0.05, ss) * step(ss, 1.6) * step(ad, h + 0.4), chk = mod(floor(d / 0.8) + floor(ss / 0.8), 2.0);
  ground.albedo = mix(ground.albedo, mix(vec3(0.05), vec3(0.72), chk), band * chalk * 0.9);
  // Painted lip: shows the jump before it is too late.
  float lip = step(0.0, vExtra.z) * (1.0 - smoothstep(1.05, 1.05 + aaS, vExtra.z)) * step(ad, h + 0.6);
  float bar = smoothstep(-0.04, 0.04, sin((d + vExtra.z * 0.9) * 3.2)); ground.albedo = mix(ground.albedo, mix(vec3(0.70, 0.66, 0.60), lipColour, bar), lip * mix(0.45, 0.92, chalk));
`;

/** What a dirt road needs besides. A rut is a hollow with a heap on each side: depth, and how it slopes. */
export const DIRT_PARS = (packed: string, lip: string): string => /* glsl */ `
const vec3 packedTone = ${packed}; const vec3 lipColour = ${lip};
vec2 rutPair(float x, float at, float w) { float u = abs(x) - at, a = exp(-u * u / (w * w)), v = w * 2.1, b = 0.42 * exp(-u * u / (v * v)); return vec2(a - b, (-2.0 * u / (w * w) * a + 2.0 * u / (v * v) * b) * (x < 0.0 ? -1.0 : 1.0)); }
`;
