import { type Material, MeshStandardMaterial, type Texture } from 'three';
import type { MapId } from '../core/modes.ts';
import { type KitMaterials, type ScanSet, type Stuff } from './kit.ts';
import { FAST_NOISE_GLSL, NOISE_UNIFORMS, patchMaterial } from './shader-chunks.ts';

/** Surfaces only barriers have, on top of the shared building materials. `u` runs along the lap in metres, `v` up and over the profile. */
export type Rail = Stuff | 'wall' | 'beam' | 'belt' | 'rubber';
export type RailMaterials = Record<Rail, Material>;

/** Bends the lit normal by a slope given along u and v. */
const BEND_UV = /* glsl */ `
vec3 bendUv(vec3 n, vec2 at, vec2 k, vec3 view) {
  vec3 dp1 = dFdx(view), dp2 = dFdy(view); vec2 du1 = dFdx(at), du2 = dFdy(at); vec3 a = cross(dp2, n), b = cross(n, dp1), T = a * du1.x + b * du2.x, B = a * du1.y + b * du2.y;
  float inv = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-14)); return normalize(n + (T * k.x + B * k.y) * inv);
}`;
/** Marks cars leave: thin streaks along the wall, dark rubber and other people's paint. */
const SCRAPES = /* glsl */ `
float scrape(vec2 at, float seed, float rare) { float where = smoothstep(rare, rare + 0.14, vnoise(vec2(at.x * 0.045, seed))); if (where < 0.01) return 0.0; float line1 = vnoise(vec2(at.x * 0.55 + seed * 7.0, at.y * 24.0 + at.x * 0.5)), line2 = vnoise(vec2(at.x * 1.7, at.y * 58.0 + seed)); return where * smoothstep(0.62, 0.86, line1 * 0.7 + line2 * 0.4); }
vec3 otherPaint(float seed) { float k = hash21(vec2(seed, 3.0)); return k < 0.3 ? vec3(0.42, 0.030, 0.022) : k < 0.55 ? vec3(0.50, 0.49, 0.47) : k < 0.75 ? vec3(0.030, 0.085, 0.30) : vec3(0.48, 0.30, 0.03); }`;
const PARS = `${FAST_NOISE_GLSL}${BEND_UV}${SCRAPES}\nvarying vec2 vAt; vec2 railSlope; float railRough, railMetal;`;
const OUT: readonly (readonly [string, string])[] = [['roughnessmap_fragment', 'float roughnessFactor = clamp(railRough, 0.05, 1.0);'], ['metalnessmap_fragment', 'float metalnessFactor = railMetal;'], ['normal_fragment_maps', 'normal = bendUv(normal, vAt, railSlope, -vViewPosition);']];
const START = /* glsl */ `float u = vAt.x, v = vAt.y, dist = length(vViewPosition), aa = max(fwidth(u), 0.003), av = max(fwidth(v), 0.003), near = 1.0 - smoothstep(14.0, 55.0, dist); railSlope = vec2(0.0); railMetal = 0.0; railRough = 0.8;`;

/** In the tunnel no sky reaches the wall, only a lamp every nine metres. Goes with TUNNEL_LIGHT in ground-material.ts. */
const WALL_IN_TUNNEL = /* glsl */ `#self
 { float inside = smoothstep(tunnel.x - 2.0, tunnel.x + 16.0, vAt.x) * (1.0 - smoothstep(tunnel.y - 16.0, tunnel.y + 2.0, vAt.x)), n = fract((vAt.x - tunnel.x - 6.3) / 9.0 + 0.5) - 0.5;
  reflectedLight.indirectDiffuse *= 1.0 - 0.92 * inside; reflectedLight.indirectSpecular *= 1.0 - 0.9 * inside; reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(1.0, 0.60, 0.28) * inside * (0.35 + 1.5 * exp(-n * n * 9.0)); }`;

function railMaterial(key: string, body: string, uniforms: Record<string, { value: unknown }> = {}, pars = '', light: readonly (readonly [string, string])[] = []): MeshStandardMaterial {
  return patchMaterial(new MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 }), {
    key: `rail-${key}`, uniforms: { ...NOISE_UNIFORMS, ...uniforms },
    vertexPars: 'varying vec2 vAt;', vertex: [['begin_vertex', '#self\n vAt = uv;']],
    fragmentPars: PARS + pars, fragment: [['color_fragment', `#self\n${START}${body}`], ...OUT, ...light],
  });
}

/** Precast wall: four-metre blocks with bevelled joints, streaked by rain, chipped and scuffed by cars. */
const WALL = /* glsl */ `
  float cell = floor(u * 0.25), tone = hash21(vec2(cell, 7.0)), in4 = u - cell * 4.0, gap = min(in4, 4.0 - in4), front = 1.0 - smoothstep(1.04, 1.12, v);
  vec2 st = vec2(u, v) * 0.31; vec3 scan = texture2D(tWall, st).rgb, scanN = texture2D(tWallN, st).rgb; float body = dot(scan, vec3(0.3333)) * 12.0;
  vec3 c = diffuseColor.rgb * mix(1.0, body, 0.75) * (0.80 + 0.30 * tone); railSlope = (scanN.xy * 2.0 - 1.0) * 0.7;
  float bloom = fbm3(vec2(u * 0.35, v * 1.1)), patchy = vnoise(vec2(u * 1.7, v * 2.6)), fineN = vnoise(vec2(u * 9.0, v * 11.0));
  // Paint on the upper face, long overdue for another coat.
  float coat = uCoat.w * smoothstep(0.42, 0.44, v) * front, flake = smoothstep(0.52, 0.66, bloom * 0.55 + patchy * 0.30 + fineN * 0.22 - 0.05 * tone); c = mix(c, uCoat.rgb * (0.85 + 0.2 * body), coat * (1.0 - flake * 0.92)); railRough = mix(0.86, 0.60, coat * (1.0 - flake));
  // Rain washes dirt down from the top in long runs.
  float run = smoothstep(0.42, 0.78, vnoise(vec2(u * 2.3, 1.0 + v * 0.25)) * 0.6 + vnoise(vec2(u * 7.9, 5.0 + v * 0.35)) * 0.45), wash = run * smoothstep(0.05, 0.9, v) * front; c *= 1.0 - 0.52 * wash; c = mix(c, c * vec3(0.62, 0.66, 0.50), smoothstep(0.55, 0.8, bloom) * (1.0 - smoothstep(0.1, 0.6, v)) * uMoss);
  // Splashed dirt along the foot, and where the wall top gathers it.
  float foot = 1.0 - smoothstep(0.06, 0.42 + 0.25 * patchy, v); c = mix(c, uDirt * (0.7 + 0.6 * patchy), foot * 0.72); c = mix(c, c * vec3(0.52, 0.52, 0.48), (1.0 - front) * smoothstep(0.35, 0.7, bloom + 0.2 * patchy) * 0.7);
  // Joints: a dark slot with broken corners.
  float chip = smoothstep(0.62, 0.70, vnoise(vec2(u * 5.0 + cell, v * 7.0)) + 0.30 * (1.0 - smoothstep(0.02, 0.16, gap)) + 0.10 * (1.0 - smoothstep(0.0, 0.12, abs(v - 1.08)))) * (1.0 - smoothstep(0.05, 0.24, min(gap, abs(v - 1.08))) * 0.85);
  c = mix(c, vec3(0.235, 0.215, 0.185) * (0.6 + 0.8 * fineN), chip * 0.85); railRough = mix(railRough, 0.95, chip); railSlope += vec2(fineN - 0.5, patchy - 0.5) * 1.3 * chip * near;
  float slot = 1.0 - smoothstep(0.010, 0.010 + aa, gap); c = mix(c, vec3(0.012), slot * 0.9); railSlope.x += (in4 < 2.0 ? -0.8 : 0.8) * (1.0 - smoothstep(0.012, 0.045, gap)) * (1.0 - slot);
  // Lifting eyes, and gaps at the foot that let water through.
  vec2 eye = vec2(abs(in4 - 2.0) - 1.05, v - 0.86); float hole = (1.0 - smoothstep(0.030, 0.030 + aa + av, length(eye))) * near; c = mix(c, vec3(0.010), hole); c = mix(c, vec3(0.16, 0.070, 0.028), (1.0 - smoothstep(0.02, 0.05, abs(eye.x))) * step(eye.y, 0.0) * smoothstep(-0.5, 0.0, eye.y) * step(0.45, tone) * 0.55);
  float scupper = (1.0 - smoothstep(0.24, 0.24 + aa, abs(in4 - 2.0))) * (1.0 - smoothstep(0.17, 0.17 + av, v)) * front; c = mix(c, vec3(0.008), scupper * 0.95);
  // Cars.
  float rubs = scrape(vAt, 3.0, 0.50) * smoothstep(0.12, 0.28, v) * (1.0 - smoothstep(0.62, 0.85, v)), paintOff = scrape(vAt, 11.0 + floor(u / 23.0), 0.60) * smoothstep(0.25, 0.4, v) * (1.0 - smoothstep(0.75, 0.95, v));
  c = mix(c, vec3(0.022), clamp(rubs, 0.0, 1.0) * 0.82); c = mix(c, otherPaint(floor(u / 23.0)), paintOff * 0.6); railRough = mix(railRough, 0.5, rubs * 0.6);
  diffuseColor.rgb = c;`;

/** Galvanised rail: four-metre lengths lapped at the posts and bolted, bent and rusted where it was hit. */
const BEAM = /* glsl */ `
  float cell = floor(u * 0.25 + 0.5), in4 = u - cell * 4.0, tone = hash21(vec2(cell, 17.0)), old = smoothstep(0.30, 0.85, vnoise(vec2(u * 0.021, 4.0)) * 0.7 + tone * 0.35), face = 1.0 - smoothstep(0.42, 0.45, v);
  float spangle = vnoise(vec2(u * 26.0, v * 31.0)), cloud = fbm3(vec2(u * 0.9, v * 3.0)), fineN = vnoise(vec2(u * 60.0, v * 70.0));
  vec3 c = diffuseColor.rgb * mix(0.72, 1.08, cloud) * (0.90 + 0.14 * spangle * near); railMetal = 0.80; railRough = mix(0.36, 0.58, cloud) + 0.10 * old + 0.05 * (spangle - 0.5);
  // The lap: the next length lies on top, eight bolts through both.
  float lap = 1.0 - smoothstep(0.0, aa * 1.5, abs(in4 - 0.16)); c *= 1.0 - 0.62 * lap; railSlope.x += lap * 0.8;
  vec2 bq = vec2(abs(in4) - 0.085, abs(abs(v - 0.21) - 0.075) - 0.022); float bolt = length(vec2(abs(in4) < 0.17 ? bq.x : 9.0, bq.y)), head = (1.0 - smoothstep(0.013, 0.013 + aa, bolt)) * face; c = mix(c, vec3(0.30, 0.30, 0.31), head); c *= 1.0 - 0.55 * (1.0 - smoothstep(0.013, 0.022 + aa, bolt)) * (1.0 - head) * face * near; railSlope += normalize(bq + 1e-4) * head * smoothstep(0.004, 0.013, bolt) * 0.9 * near;
  // Rust starts at the bolts, the lap and the lower edge, and bleeds downwards.
  float bleed = (1.0 - smoothstep(0.02, 0.24, abs(in4) + (cloud - 0.5) * 0.2)) * smoothstep(0.42, 0.10, v), low = 1.0 - smoothstep(0.02, 0.13, v), rust = clamp(smoothstep(0.50, 0.80, cloud * 0.75 + bleed * 0.42 + low * 0.26 + fineN * 0.10 - 0.20 + 0.22 * old), 0.0, 1.0);
  c = mix(c, mix(vec3(0.19, 0.062, 0.020), vec3(0.075, 0.028, 0.014), fineN), rust * 0.92); railMetal *= 1.0 - 0.9 * rust; railRough = mix(railRough, 0.93, rust);
  // Dust and road film on everything that faces up; scrapes bare the steel.
  c = mix(c, vec3(0.145, 0.130, 0.105), smoothstep(0.45, 0.75, cloud) * 0.28); float rubs = scrape(vAt * vec2(1.0, 1.6), 5.0, 0.46) * face, bare = scrape(vAt * vec2(1.0, 2.1), 9.0, 0.52) * face, other = scrape(vAt * vec2(1.0, 1.9), 13.0 + floor(u / 19.0), 0.58) * face;
  c = mix(c, vec3(0.62, 0.63, 0.65), bare * 0.7); railMetal = mix(railMetal, 0.95, bare); railRough = mix(railRough, 0.24, bare); c = mix(c, vec3(0.020), rubs * 0.85); railMetal *= 1.0 - 0.85 * rubs; c = mix(c, otherPaint(floor(u / 19.0) + 40.0), other * 0.7); railMetal *= 1.0 - 0.7 * other;
  // Knocks: shallow dents that catch the light.
  float hit = smoothstep(0.55, 0.75, vnoise(vec2(u * 0.13, 21.0))); if (near > 0.0) { vec2 e = vec2(0.09, 0.05); float d0 = vnoise(vec2(u * 2.1, v * 5.0)); railSlope += vec2(d0 - vnoise(vec2((u + e.x) * 2.1, v * 5.0)), d0 - vnoise(vec2(u * 2.1, (v + e.y) * 5.0))) * (0.35 + 2.4 * hit) * near; }
  diffuseColor.rgb = c;`;

/** Painted boards and belts: red and white, scuffed black, edges worn to what lies under them. */
const BELT = /* glsl */ `
  float cloud = fbm3(vec2(u * 0.7, v * 2.2)), fineN = vnoise(vec2(u * 17.0, v * 19.0)), chip = smoothstep(0.60, 0.72, cloud * 0.62 + fineN * 0.42);
  vec3 c = diffuseColor.rgb * (0.80 + 0.30 * cloud); railRough = 0.46 + 0.25 * cloud; c = mix(c, uUnder * (0.7 + 0.6 * fineN), chip * 0.85); railRough = mix(railRough, 0.9, chip);
  float rubs = scrape(vAt * vec2(1.0, 0.8), 23.0, 0.40), smear = smoothstep(0.52, 0.75, fbm3(vec2(u * 0.30, v * 1.3 + 9.0))); c = mix(c, vec3(0.024), clamp(rubs + smear * 0.35, 0.0, 1.0) * 0.8); c = mix(c, vec3(0.16, 0.13, 0.095), (1.0 - smoothstep(0.02, 0.30, v)) * 0.55);
  railSlope = vec2(vnoise(vec2(u * 0.8, v)) - vnoise(vec2(u * 0.8 + 0.1, v)), 0.0) * 1.2 * near; diffuseColor.rgb = c;`;

/** Old tyres. \`u\` runs round the tyre, \`v\` over its shoulder. */
const RUBBER = /* glsl */ `
  float mid = abs(v - 0.15), ring1 = 1.0 - smoothstep(0.08, 0.10, mid), groove = max(1.0 - smoothstep(0.004, 0.010, abs(mid - 0.03)), (1.0 - smoothstep(0.006, 0.012, abs(fract(u * 14.0 + v * 6.0) - 0.5) / 14.0)) * step(0.04, mid));
  float dust = fbm3(vec2(u * 2.0, v * 5.0) + diffuseColor.r * 40.0); vec3 c = diffuseColor.rgb * (0.75 + 0.5 * dust) * (1.0 - 0.6 * groove * ring1 * near); c = mix(c, vec3(0.115, 0.098, 0.075), smoothstep(0.45, 0.75, dust) * 0.38); railRough = 0.84; diffuseColor.rgb = c;`;

interface Coat { colour: readonly [number, number, number, number]; moss: number; dirt: readonly [number, number, number] }
const COATS: Readonly<Record<MapId, Coat>> = {
  dragon: { colour: [0.62, 0.61, 0.57, 0.0], moss: 1, dirt: [0.105, 0.088, 0.062] }, ring: { colour: [0.66, 0.655, 0.63, 1], moss: 0.5, dirt: [0.125, 0.105, 0.072] }, docks: { colour: [0.55, 0.36, 0.035, 0.0], moss: 0.3, dirt: [0.060, 0.055, 0.048] },
  mesa: { colour: [0.6, 0.6, 0.6, 0], moss: 0, dirt: [0.30, 0.125, 0.062] }, arena: { colour: [0.62, 0.61, 0.58, 1], moss: 0, dirt: [0.20, 0.090, 0.045] }, strip: { colour: [0.64, 0.635, 0.61, 0.8], moss: 0.2, dirt: [0.095, 0.085, 0.066] },
};

export function railMaterials(kit: KitMaterials, concrete: ScanSet, map: MapId, tunnel: { from: number; to: number }): RailMaterials {
  const coat = COATS[map], tex = (value: Texture): { value: Texture } => ({ value }), dark = tunnel.to > tunnel.from;
  return {
    ...kit, wall: railMaterial(dark ? 'wall-tunnel' : 'wall', WALL, { tWall: tex(concrete.map), tWallN: tex(concrete.nr), uCoat: { value: coat.colour }, uMoss: { value: coat.moss }, uDirt: { value: coat.dirt }, ...(dark ? { tunnel: { value: [tunnel.from, tunnel.to] } } : {}) }, '\nuniform sampler2D tWall, tWallN; uniform vec4 uCoat; uniform float uMoss; uniform vec3 uDirt;' + (dark ? '\nuniform vec2 tunnel;' : ''), dark ? [['lights_fragment_end', WALL_IN_TUNNEL]] : []),
    beam: railMaterial('beam', BEAM), belt: railMaterial('belt', BELT, { uUnder: { value: [0.20, 0.17, 0.13] } }, '\nuniform vec3 uUnder;'), rubber: railMaterial('rubber', RUBBER),
  };
}
