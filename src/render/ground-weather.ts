import { COVER_GLSL } from './cover-map.ts';
import { mood } from './environment.ts';

/** What rain and snow do to the ground and the road. Laid over the finished ground colour, so every place shares it. */

/** `lane` is 1 on a road, `cleared` 1 where wheels have swept or packed the snow away. */
const GROUND_WEATHER = /* glsl */ `
varying float vOpen; // looked up per vertex: the road has no picture units left for it
#ifdef SNOWY
void lieSnow(inout Ground g, vec3 wp, vec3 N, float dist, float lane, float cleared, float open) {
  float drift = fbm3(wp.xz * 0.16), fine = vnoise(wp.xz * 1.9), near = 1.0 - smoothstep(25.0, 140.0, dist);
  float flatness = smoothstep(0.62, 0.80, N.y + (drift - 0.5) * 0.20);
  // Tufts and stones still poke through where it is thin.
  float thin = smoothstep(0.60, 0.82, drift * 0.6 + fine * 0.4) * near * (1.0 - lane);
  float lie = open * flatness * (1.0 - 0.55 * thin) * (1.0 - cleared);
  vec3 white = mix(vec3(0.70, 0.76, 0.86), vec3(0.86, 0.89, 0.93), 0.35 + 0.65 * drift) * (0.94 + 0.10 * fine);
  // Packed by tyres it turns grey and shines a little.
  white = mix(white, vec3(0.50, 0.535, 0.59) * (0.86 + 0.28 * fine), lane * 0.55);
  vec2 slope = vec2(vnoise(wp.xz * 0.7 + 3.0) - 0.5, vnoise(wp.xz * 0.7 + 19.0) - 0.5) + 0.45 * vec2(vnoise(wp.xz * 5.0) - 0.5, vnoise(wp.xz * 5.0 + 7.0) - 0.5);
  // Close by: wind crust, crumbs thrown by tyres, and crystals that catch the light.
  float close = 1.0 - smoothstep(7.0, 30.0, dist), shine = 0.0;
  if (close > 0.01) {
    float crumb = vnoise(wp.xz * 13.0 + 4.0), crust = vnoise(wp.xz * vec2(6.5, 2.6) + drift * 5.0); vec2 e = vec2(vnoise(wp.xz * 13.0 + vec2(4.35, 4.0)), vnoise(wp.xz * 13.0 + vec2(4.0, 4.35))) - crumb;
    float rough1 = mix(0.45, 1.0, max(lane, smoothstep(0.45, 0.7, crust))); slope -= e * 1.5 * close * rough1; white *= 1.0 + (0.16 * (crumb - 0.5) * rough1 + 0.10 * (crust - 0.5)) * close;
    shine = step(0.9965, hash21(floor(wp.xz * 130.0))) * (1.0 - smoothstep(3.0, 12.0, dist)) * (1.0 - 0.7 * lane);
  }
  g.albedo = mix(g.albedo, white, lie); g.rough = mix(g.rough, mix(mix(0.86, 0.62, lane), 0.16, shine), lie);
  g.normal = normalize(mix(g.normal, normalize(N + vec3(slope.x, 0.0, slope.y) * 0.42 * near), lie));
  // Melt water in the cleared tracks.
  float melt = cleared * open * lane; g.albedo *= 1.0 - 0.42 * melt; g.rough = mix(g.rough, 0.34, melt * 0.8);
}
#endif
#ifdef SOAKED
float standing(vec2 p) { return smoothstep(0.55, 0.63, fbm3(p * 0.075 + 3.0) * 0.70 + fbm3(p * 0.31) * 0.30); }
/** Rings where drops land, as a slope. */
vec2 rings(vec2 p, float dist) {
  vec2 sum = vec2(0.0); if (dist > 26.0) return sum;
  for (int i = 0; i < 2; i++) {
    vec2 q = p * (2.3 + 1.1 * float(i)) + float(i) * 7.3, id = floor(q), f = fract(q) - 0.5; float h = hash21(id + float(i) * 31.0);
    float t = fract(uClock * (1.1 + 0.5 * h) + h * 13.0); vec2 c = (vec2(hash21(id + 5.1), hash21(id + 9.7)) - 0.5) * 0.5, v = f - c; float r = length(v) + 1e-4;
    sum += v / r * sin(clamp((r - t * 0.42) * 46.0, -3.1416, 3.1416)) * (1.0 - t) * smoothstep(0.5, 0.3, r) * step(0.35, h);
  }
  return sum * (1.0 - smoothstep(10.0, 26.0, dist));
}
void soakGround(inout Ground g, vec3 wp, vec3 N, float dist, float open) {
  float level = smoothstep(0.975, 0.997, N.y), pool = level * open; if (pool > 0.0) pool *= standing(wp.xz);
  #ifdef MUD
  g.albedo = mix(g.albedo, g.albedo * vec3(0.37, 0.31, 0.29), open); g.rough = mix(g.rough, 0.40, open * (0.35 + 0.6 * level));
  vec3 under = vec3(0.115, 0.050, 0.028);
  #else
  g.albedo *= 1.0 - open * (0.30 + 0.14 * level); g.rough = mix(g.rough, max(0.30, g.rough * 0.62), open);
  vec3 under = g.albedo * 0.55;
  #endif
  g.albedo = mix(g.albedo, under, pool * 0.85); g.rough = mix(g.rough, 0.045, pool);
  if (pool > 0.0) { vec2 ring = rings(wp.xz, dist) * pool * 0.10; g.normal = normalize(mix(g.normal, vec3(ring.x, 1.0, ring.y), pool)); }
}
#endif
`;

/** For roads: the lane is swept along the racing line, and rain stands in the ruts of dirt. */
const ROAD_WEATHER = /* glsl */ `
#if defined(SNOWY) || defined(SOAKED)
{
  float openRoad = vOpen, across = vRoad.x - vRoad.w, lap2 = vRoad.y;
  float laneOn = 1.0 - smoothstep(vRoad.z - 0.4, vRoad.z + 0.7, abs(vRoad.x));
  #ifdef SNOWY
  float weave = (vnoise(vec2(lap2 * 0.045, 2.0)) - 0.5) * 0.7, ragged = (vnoise(vec2(lap2 * 0.35, across * 1.5)) - 0.5) * 0.16 + (vnoise(vec2(lap2 * 3.1, across * 6.0)) - 0.5) * 0.14 + (vnoise(vec2(lap2 * 11.0, across * 13.0)) - 0.5) * 0.12 * (1.0 - smoothstep(10.0, 40.0, dist));
  float swept = 1.0 - smoothstep(0.37, 0.52, abs(abs(across + weave) - 0.86) + ragged);
  float other = 1.0 - smoothstep(0.23, 0.38, abs(abs(across - vRoad.z * 0.62 * (vRoad.w > 0.0 ? -1.0 : 1.0) + weave * 2.0) - 0.86) + ragged);
  // Between the tracks the snow is thin and dirty.
  float thinned = (1.0 - smoothstep(1.2, 3.4, abs(across) + ragged * 3.0)) * smoothstep(0.40, 0.72, fbm3(vec2(vRoad.x * 0.9, lap2 * 0.13)));
  float clearedTo = clamp(max(max(swept * 0.96, other * 0.62), thinned * 0.55), 0.0, 1.0) * laneOn;
  lieSnow(ground, vWorld, normalize(vWorldN), dist, laneOn, clearedTo, openRoad);
  // Swept snow banks up along the edges.
  #elif defined(LOOSE)
  soakGround(ground, vWorld, normalize(vWorldN), dist, openRoad);
  float rutted = exp(-pow((abs(across) - 0.86) / 0.36, 2.0)) * laneOn * openRoad * smoothstep(0.42, 0.60, vnoise(vec2(lap2 * 0.085, 6.0)) * 0.7 + vnoise(vec2(lap2 * 0.5, across)) * 0.3);
  ground.albedo = mix(ground.albedo, vec3(0.105, 0.046, 0.026), rutted * 0.8); ground.rough = mix(ground.rough, 0.05, rutted); ground.normal = normalize(mix(ground.normal, vec3(0.0, 1.0, 0.0), rutted * 0.9));
  #else
  float offRoad = 1.0 - onRoad;
  if (offRoad > 0.01) { Ground verge = ground; soakGround(verge, vWorld, normalize(vWorldN), dist, openRoad); ground.albedo = mix(ground.albedo, verge.albedo, offRoad); ground.rough = mix(ground.rough, verge.rough, offRoad); ground.normal = normalize(mix(ground.normal, verge.normal, offRoad)); }
  #endif
}
#endif
`;

/** The asphalt itself under rain. `h`, `d`, `s`, `c`, `r`, `nxy` and `rubber` come from the road shader. */
export const SOAKED_ASPHALT = /* glsl */ `
    #ifdef SOAKED
    float under = vOpen;
    if (under > 0.01) {
      float body = fbm3(vec2(d * 0.20, s * 0.055) + 2.0) * 0.62 + fbm3(vec2(d * 0.7, s * 0.24)) * 0.38;
      // Water stands in the worn wheel tracks and runs to the edges.
      float pool = smoothstep(0.50, 0.60, body + 0.045 * groove + smoothstep(h - 2.4, h, ad) * 0.07) * under * smoothstep(0.985, 0.999, N.y + 0.004);
      c *= 1.0 - under * mix(0.40, 0.58, pool); r = mix(r, mix(clamp(r * 0.42 - rubber * 0.06, 0.17, 0.40), 0.035, pool), under);
      nxy *= 1.0 - 0.94 * pool; nxy += rings(vec2(d, s), dist) * (0.05 + 0.16 * pool) * under;
    }
    #endif
`;

const loose = (kind: string): boolean => kind === 'desert' || kind === 'clay';

/** Beams and wires are too thin to keep the ground dry, so the highest cover only counts if its neighbours agree. */
const OPEN_PARS = `${COVER_GLSL}
varying float vOpen;
float openGround(vec3 p) { return max(max(openSky(p + vec3(1.7, 0.3, 0.0)), openSky(p + vec3(-1.7, 0.3, 0.0))), max(openSky(p + vec3(0.0, 0.3, 1.7)), openSky(p + vec3(0.0, 0.3, -1.7)))); }`, OPEN = ' vOpen = openGround(vWorld);';
export interface GroundWeather { readonly key: string; /** Vertex side: how open the sky is above. */ readonly vertexPars: string; readonly vertex: string; readonly defines: Record<string, number>; readonly pars: string; readonly land: string; readonly road: string; readonly mirror: boolean; /** Runs after the lights. */ readonly light: string }
/** The cloud hides the sun and the moon, so water must not show their glare. */
const DULL = '\n reflectedLight.directSpecular *= 0.22;';
const NONE: GroundWeather = { light: '', vertexPars: '', vertex: '', key: '', defines: {}, pars: '', land: '', road: '', mirror: false };

/** The port was drawn wet from the start and keeps its own version of rain. */
export function groundWeather(kind: string): GroundWeather {
  if (mood.snow) return { light: '', vertexPars: OPEN_PARS, vertex: OPEN, key: '-snow', defines: { SHELTERED: 1, SNOWY: 1 }, pars: GROUND_WEATHER, road: ROAD_WEATHER, mirror: false, land: '\n lieSnow(ground, vWorld, normalize(vWorldN), length(vWorld - cameraPosition), 0.0, 0.0, vOpen);' };
  if (mood.wet <= 0) return NONE;
  if (kind === 'port') return { ...NONE, key: '-wet', defines: { WET: 1 }, mirror: true };
  const mud = loose(kind), defines: Record<string, number> = mud ? { SHELTERED: 1, SOAKED: 1, LOOSE: 1, MUD: 1 } : { SHELTERED: 1, SOAKED: 1 };
  return { light: DULL, vertexPars: OPEN_PARS, vertex: OPEN, key: '-rain', defines, pars: `uniform float uClock;\n${GROUND_WEATHER}`, road: ROAD_WEATHER, mirror: !mud, land: '\n soakGround(ground, vWorld, normalize(vWorldN), length(vWorld - cameraPosition), vOpen);' };
}
