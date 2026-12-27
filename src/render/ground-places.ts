/** Concrete: the port's apron and the old airfield's slabs. */

/** What the years do to a slab: joints, cracks, tar, spilt oil, forklift tyres, broken corners. */
export const SLAB_GLSL = /* glsl */ `
struct Slab { vec3 colour; vec2 slope; float rough; float gap; };
Slab slabAt(vec3 wp, vec3 sound, vec3 broken, float worn, float size, float hurt, float dist) {
  Slab o; vec2 cell = wp.xz / size, id = floor(cell), f = cell - id, uv = vec2(wp.x, -wp.z); float tone = hash21(id), aa = clamp(fwidth(cell.x) + fwidth(cell.y), 0.0005, 0.5), near = 1.0 - smoothstep(16.0, 60.0, dist);
  o.colour = mix(sound, broken, worn * 0.8) * (0.80 + 0.36 * tone) * (0.86 + 0.28 * fbm3(wp.xz * 0.6 + tone * 9.0)); o.slope = vec2(0.0); o.rough = 0.0;
  vec2 e = min(f, 1.0 - f) * size; float ragged = (vnoise(wp.xz * 7.0) - 0.5) * 0.05, gap = min(e.x, e.y); o.gap = gap;
  if (near > 0.0) { vec4 grain = landX(GRAIN, uv * 0.47); o.colour *= mix(1.0, 0.80 + 0.60 * grain.w, near * (0.35 + 0.65 * worn)); o.slope += (grain.xy * 2.0 - 1.0) * near * (0.25 + 0.55 * worn); }
  if (dist < 220.0) {
    float k = 1.0 - smoothstep(110.0, 220.0, dist); vec2 wu = uv * 0.093; vec4 w = uFine > 0.5 ? pick(tLandN, WEAR, wu, shifted(wu, 0.09)) : landX(WEAR, wu); w *= k;
    float cracks = w.r * smoothstep(0.30, 0.60, worn + hurt * 0.4), tar = w.g * step(0.45, tone);
    o.colour = mix(o.colour, vec3(0.016), cracks * 0.85); o.colour = mix(o.colour, vec3(0.020), tar * 0.8); o.rough -= tar * 0.22; o.colour *= 1.0 - 0.55 * w.b; o.rough -= 0.16 * w.b;
    o.colour = mix(o.colour, o.colour * 0.28, w.a * 0.8);
  }
  // Corners break off first; the hole shows older stone.
  float corner = 1.0 - smoothstep(0.10, 0.16, e.x + e.y - 0.25 * step(0.72, hash21(id + floor(f * 2.0) * 0.37 + 5.0)) * (0.4 + tone) + ragged), chip = max(corner, (1.0 - smoothstep(0.018, 0.045, gap + ragged * 1.2)) * smoothstep(0.42, 0.62, vnoise(wp.xz * 0.9 + 6.0)));
  o.colour = mix(o.colour, broken * vec3(0.62, 0.58, 0.52), chip * 0.75 * near); o.rough += 0.12 * chip;
  float joint = 1.0 - smoothstep(0.018, 0.018 + aa * size, gap); o.colour = mix(o.colour, vec3(0.013), joint * 0.82); o.slope *= 1.0 - joint;
  // Rust runs from what has stood here, dust in the middle of the slab.
  o.colour = mix(o.colour, o.colour * vec3(1.05, 0.66, 0.42), smoothstep(0.66, 0.82, vnoise(wp.xz * 0.33 + 23.0) * 0.75 + vnoise(wp.xz * 2.7) * 0.25) * 0.55);
  return o;
}
`;

/**
 * Concrete apron, wet or dry. Slabs with sealed joints, repairs, tyre marks and standing water.
 * `splat` = extra damage, bay markings, -, distance to deep water.
 */
export const PORT_GLSL = /* glsl */ `
${SLAB_GLSL}
float puddles(vec2 p) { return smoothstep(0.52, 0.60, fbm3(p * 0.085 + 3.0) * 0.72 + fbm3(p * 0.36) * 0.28); }
Ground shadeGround(vec3 wp, vec3 N, vec4 splat, float dist) {
  Ground g;
  vec2 uv = vec2(wp.x, -wp.z); float macro = fbm3(wp.xz * 0.03), tone = hash21(floor(wp.xz / 7.5));
  vec3 a = land(GRASS, uv * 0.17), b = land(LEAVES, uv * 0.15), na = landN(GRASS, uv * 0.17), nb = landN(LEAVES, uv * 0.15);
  float worn = smoothstep(0.45, 0.62, macro * 0.6 + tone * 0.4 + splat.x * 0.4);
  Slab k = slabAt(wp, grey(a) * vec3(0.98, 1.0, 1.03) * 0.86, grey(b) * vec3(1.85, 1.79, 1.70), worn, 7.5, splat.x, dist);
  vec3 c = k.colour; vec2 nxy = mix(na.xy, nb.xy, worn) * 2.0 - 1.0 + k.slope; float rough = mix(0.46, 0.60, worn) + k.rough;
  float stain = smoothstep(0.60, 0.80, fbm3(wp.xz * 0.22 + 11.0)); c *= 1.0 - 0.40 * stain;
  // Bay lines painted on the apron.
  if (splat.y > 0.01) {
    vec2 bay = vec2(wp.x / 13.0, wp.z / 3.1), bf = abs(fract(bay) - 0.5), aw = fwidth(bay);
    float l = max(1.0 - smoothstep(0.006, 0.006 + aw.x, 0.5 - bf.x), (1.0 - smoothstep(0.025, 0.025 + aw.y, 0.5 - bf.y)) * step(bf.x, 0.46));
    c = mix(c, vec3(0.62, 0.42, 0.045) * (0.75 + 0.35 * tone), l * splat.y * 0.78 * smoothstep(0.64, 0.38, fbm3(wp.xz * 0.9) * 0.75 + vnoise(wp.xz * 6.0) * 0.25));
  }
  float pool = puddles(wp.xz) * smoothstep(0.985, 0.998, N.y);
  #ifdef WET
  c *= mix(0.62, 0.42, pool); rough = mix(rough * 0.62, 0.035, pool);
  #else
  // Dry: pale concrete, with a tide mark where the puddles were.
  float tide = pool * (1.0 - pool) * 4.0; c *= 1.0 - 0.10 * pool; c = mix(c, vec3(0.23, 0.22, 0.20), tide * 0.25); rough = mix(rough + 0.30, 0.86, pool); pool = 0.0;
  #endif
  g.albedo = c; g.rough = rough; g.normal = bend(N, nxy, 0.55 * (1.0 - pool) * (1.0 - smoothstep(30.0, 160.0, dist)));
  return g;
}`;
