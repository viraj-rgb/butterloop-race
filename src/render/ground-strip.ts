

import { SLAB_GLSL } from './ground-places.ts';

const LANE = '4.4';

/** Wraps the park's meadow. `splat.y` is concrete here instead of gravel. */
export const fieldGround = (meadow: string): string => /* glsl */ `
#define shadeGround meadowGround
${meadow}
#undef shadeGround
${SLAB_GLSL}
Ground shadeGround(vec3 wp, vec3 N, vec4 splat, float dist) {
  float apron = splat.y; splat.y = 0.0;
  float crumbs = (vnoise(wp.xz * 0.9) - 0.5) * 0.30 + (fbm3(wp.xz * 0.21 + 9.0) - 0.5) * 0.5, k = apron < 0.004 ? 0.0 : smoothstep(0.44, 0.56, apron + crumbs * step(apron, 0.97));
  Ground g; if (k < 0.999) g = meadowGround(wp, N, splat, dist); else { g.albedo = vec3(0.0); g.normal = N; g.rough = 1.0; }
  if (k >= 0.001) { // one way out: Direct3D's compiler warns about early returns
  vec2 uv = vec2(wp.x, -wp.z); float tone = hash21(floor(wp.xz / 6.0)), macro = fbm3(wp.xz * 0.035 + 2.0), worn = smoothstep(0.42, 0.66, macro * 0.6 + tone * 0.4);
  vec3 a = land(ROCK, uv * 0.17), b = land(LEAVES, uv * 0.15), na = landN(LEAVES, uv * 0.15);
  Slab slab = slabAt(wp, grey(a) * vec3(1.02, 1.0, 0.96) * 1.02, grey(b) * vec3(1.93, 1.85, 1.74), worn, 6.0, 0.3, dist); vec3 c = slab.colour;
  // Weeds have taken the joints that lost their tar.
  float weed = (1.0 - smoothstep(0.07, 0.30, slab.gap + (vnoise(wp.xz * 3.1) - 0.5) * 0.30)) * smoothstep(0.50, 0.68, vnoise(wp.xz * 0.23 + 4.0)), blades = vnoise(wp.xz * 19.0);
  c = mix(c, mix(vec3(0.022, 0.034, 0.010), vec3(0.085, 0.100, 0.034), blades), weed * smoothstep(0.15, 0.45, blades + weed * 0.5) * 0.92);
  // Old oil under the parked machines, and the yellow taxi line.
  c *= 1.0 - 0.5 * smoothstep(0.66, 0.84, fbm3(wp.xz * 0.27 + 11.0));
  float fw = max(fwidth(wp.x), 0.01), taxi = (1.0 - smoothstep(0.09, 0.09 + fw, abs(wp.x - 44.0))) * smoothstep(0.30, 0.55, vnoise(wp.xz * 1.7) * 0.6 + vnoise(wp.xz * 0.31) * 0.5);
  c = mix(c, vec3(0.50, 0.33, 0.035), taxi * 0.8);
  g.albedo = mix(g.albedo, c, k); g.rough = mix(g.rough, mix(0.70, 0.92, worn) + slab.rough, k); g.normal = normalize(mix(g.normal, bend(N, na.xy * 2.0 - 1.0 + slab.slope, 0.5 * (1.0 - smoothstep(30.0, 160.0, dist))), k));
  }
  return g;
}`;

/**
 * Laid over the asphalt of the runway: glued and rubbered lanes, the water box, paint, and
 * the sand at the far end. `s` is the distance from the start beams.
 */
export const STRIP_PARS = /* glsl */ `
void stripRoad(inout vec3 c, inout float r, inout vec2 nxy, inout float paint, float d, float s, float h, float fine, float wide, float aaD, float aaS, float dist) {
  if (s < -110.0 || s > 1060.0) return;
  float side = sign(d), ad = abs(d), lane = ad - ${LANE}, al = abs(lane), past = smoothstep(402.0, 470.0, s);
  // Tired runway beyond the finish: paler, cracked along its slabs.
  float old = smoothstep(404.0, 408.0, s + (vnoise(vec2(d * 0.8, 3.0)) - 0.5) * 2.0);
  c *= mix(1.0, 1.5, old * (0.55 + 0.6 * wide));
  float slabS = abs(fract(s / 7.5) - 0.5) * 7.5, crack = (1.0 - smoothstep(0.02, 0.02 + aaS, 3.75 - slabS + (vnoise(vec2(d * 1.3, s * 0.4)) - 0.35) * 0.12)) * old;
  c = mix(c, vec3(0.016), crack * 0.8 * (1.0 - smoothstep(90.0, 260.0, dist)));
  c *= 0.84;
  // Track glue: the whole groove is dark and slightly glossy, most of all near the line.
  float glue = (1.0 - smoothstep(2.3, 2.9, al + (vnoise(vec2(s * 0.22, d)) - 0.5) * 0.5)) * smoothstep(-22.0, -12.0, s) * (1.0 - past), grip = mix(1.0, 0.55, smoothstep(60.0, 402.0, s));
  c *= 1.0 - 0.42 * glue * grip; r = mix(r, 0.40 + 0.18 * fine, glue * grip * 0.85); nxy *= 1.0 - 0.45 * glue * grip;
  // Two black tyre tracks per lane, laid down pass after pass.
  float wander = (vnoise(vec2(s * 0.017, side * 7.0 + 20.0)) - 0.5) * mix(0.25, 1.5, smoothstep(120.0, 640.0, s));
  float t = abs(abs(lane + wander) - 0.80), track = 1.0 - smoothstep(0.20, 0.42, t + (vnoise(vec2(d * 9.0, s * 0.30)) - 0.5) * 0.16);
  float streak = 0.60 + 0.55 * vnoise(vec2(d * 17.0, s * 0.045)), laid = smoothstep(-13.5, -9.0, s) * mix(1.35, 0.30, smoothstep(30.0, 560.0, s)) * (1.0 - smoothstep(620.0, 820.0, s));
  // Every car that lost it for a moment left a pair of its own.
  float stray = 0.0; for (int i = 0; i < 3; i++) { float q = float(i) + side * 5.0, off = (hash21(vec2(q, 2.0)) - 0.5) * 2.6, bend2 = (vnoise(vec2(s * 0.012, q)) - 0.5) * 2.4; stray = max(stray, (1.0 - smoothstep(0.10, 0.22, abs(abs(lane + off + bend2) - 0.80))) * smoothstep(0.52, 0.66, vnoise(vec2(s * 0.021, q + 40.0)))); }
  float rubber = clamp(max(track * laid, stray * 0.55 * smoothstep(-13.0, -8.0, s) * (1.0 - smoothstep(700.0, 860.0, s))) * streak, 0.0, 0.96);
  c = mix(c, vec3(0.0105, 0.0105, 0.012), rubber); r = mix(r, 0.36, rubber * 0.8); nxy *= 1.0 - 0.6 * rubber;
  // Paint. Lane edges, the beams, the distance marks and the chequered finish.
  float scuffed = smoothstep(0.22, 0.50, fine * 0.8 + 0.2 * wide) * (1.0 - 0.80 * rubber), onLane = step(0.5, ad) * step(ad, h - 0.5);
  float edges = line(ad, 0.80, 0.055, aaD) * step(2.0, s) * (1.0 - step(640.0, s)); // beside the centre wall
  float bars = max(line(s, 0.0, 0.075, aaS), max(line(s, -14.6, 0.06, aaS), line(s, -7.0, 0.06, aaS)) * step(al, 2.6));
  bars = max(bars, max(line(s, 18.288, 0.09, aaS), max(line(s, 100.584, 0.09, aaS), max(line(s, 201.168, 0.16, aaS), line(s, 304.8, 0.09, aaS)))) * step(al, 3.2));
  c = mix(c, vec3(0.70, 0.69, 0.66), max(edges, bars * onLane) * mix(0.25, 0.9, scuffed)); r = mix(r, 0.55, max(edges, bars * onLane) * 0.6);
  float fin = step(402.336, s) * step(s, 404.736) * onLane, chk = mod(floor(d / 0.8) + floor((s - 402.336) / 0.8), 2.0);
  c = mix(c, mix(vec3(0.025), vec3(0.74), chk), fin * mix(0.55, 0.92, scuffed));
  // The runway's own markings from when aircraft still came: faded piano keys and a centre line.
  float keys = step(474.0, s) * step(s, 510.0) * step(1.0, ad) * step(ad, h - 0.8) * smoothstep(0.02, 0.02 + aaD, 0.25 - abs(fract((ad - 1.0) / 1.7) - 0.36));
  float mid = line(d, 0.0, 0.42, aaD) * step(646.0, s) * step(abs(fract(s / 42.0) - 0.5), 0.27);
  c = mix(c, vec3(0.56, 0.55, 0.52), max(keys, mid) * smoothstep(0.30, 0.62, fine * 0.6 + vnoise(vec2(d * 2.1, s * 0.8)) * 0.4) * 0.72 * (1.0 - 0.75 * rubber));
  // The water box: a shallow pool each side, tracked out towards the line.
  float inBox = smoothstep(-13.9, -12.9, s) * (1.0 - smoothstep(-9.0, -8.0, s + (vnoise(vec2(d * 1.4, 1.0)) - 0.5) * 1.4)), pool = inBox * (1.0 - smoothstep(1.7, 2.5, al + (vnoise(vec2(s * 0.9, d * 0.9)) - 0.5) * 1.1));
  float drip = (1.0 - smoothstep(0.24, 0.40, t)) * smoothstep(-10.0, -8.6, s) * (1.0 - smoothstep(-7.0, 2.0, s)) * smoothstep(0.30, 0.55, vnoise(vec2(d * 7.0, s * 1.7)) + 0.12);
  float damp = inBox * (1.0 - smoothstep(2.4, 3.3, al)), wetK = max(pool, drip * 0.75);
  c *= 1.0 - 0.72 * max(damp * 0.75, wetK); r = mix(mix(r, 0.46, damp), 0.045, wetK); nxy *= 1.0 - 0.94 * wetK;
  // Sand at the very end, raked across the runway.
  float sand = smoothstep(936.0, 941.0, s + (fbm3(vec2(d * 0.5, s * 0.2)) - 0.5) * 9.0) * (1.0 - smoothstep(1012.0, 1016.0, s)), rake = sin(s * 9.0 + vnoise(vec2(d * 0.6, s * 0.3)) * 5.0);
  c = mix(c, vec3(0.36, 0.27, 0.165) * (0.80 + 0.30 * wide + 0.07 * rake), sand); r = mix(r, 0.96, sand); nxy = mix(nxy, vec2(fine - 0.5, rake * 0.35), sand);
  paint *= 1.0 - sand;
}`;
