import { Color, type IUniform, Vector3, Vector4 } from 'three';

/**
 * What the dragon does to the light on everything around it: a soft shadow drawn from its spine, and the
 * glow of its fire. Both are worked out per pixel from a few numbers, so they need no lights, no shadow
 * maps and no pictures, and cost nothing outside a small box while the dragon is elsewhere.
 * Compiled in only where DRAGON is defined; see environment.ts.
 */

export const WYRM_POINTS = 20;
export const WYRM_UNIFORMS = {
  /** Points along the spine seen from the sun: two coordinates across the light, height along it, radius. */
  uWyrm: { value: Array.from({ length: WYRM_POINTS }, () => new Vector4()) } as IUniform<Vector4[]>,
  /** Middle and half size of the shadow, across the light. A size below zero switches it off. */
  uWyrmBox: { value: new Vector4(0, 0, -1, -1) },
  /** The stream of fire as a glowing line; w of the first is its strength. */
  uFlameA: { value: new Vector4(0, 0, 0, 0) }, uFlameB: { value: new Vector3() }, uFlameColour: { value: new Color(1, 0.36, 0.08) },
};

export const WYRM_GLSL = /* glsl */ `
#if defined(DRAGON) && !defined(WYRM_FN)
#define WYRM_FN
uniform vec4 uWyrm[${WYRM_POINTS}]; uniform vec4 uWyrmBox, uFlameA; uniform vec3 uFlameB, uFlameColour;
float wyrmShade(vec3 at, vec3 sun) {
  vec3 a = normalize(vec3(sun.z, 0.0, -sun.x)), b = cross(sun, a); vec2 p = vec2(dot(at, a), dot(at, b));
  vec2 q = abs(p - uWyrmBox.xy) - uWyrmBox.zw; if (max(q.x, q.y) > 0.0) return 1.0;
  float h = dot(at, sun), lit = 1.0;
  for (int i = 0; i < ${WYRM_POINTS - 1}; i++) {
    vec4 s = uWyrm[i], e = uWyrm[i + 1]; vec2 d = e.xy - s.xy; float t = clamp(dot(p - s.xy, d) / max(dot(d, d), 1e-4), 0.0, 1.0);
    vec4 c = mix(s, e, t); float over = c.z - h, soft = 0.18 + clamp(over, 0.0, 90.0) * 0.011;
    lit = min(lit, 1.0 - (1.0 - smoothstep(c.w - soft, c.w + soft, distance(p, c.xy))) * smoothstep(c.w * 0.9, c.w * 0.9 + 1.2, over));
  }
  return lit;
}
/** Light of the flames at a point, for a surface facing n. */
vec3 flameLight(vec3 at, vec3 n) {
  if (uFlameA.w <= 0.0) return vec3(0.0);
  vec3 d = uFlameB - uFlameA.xyz; float t = clamp(dot(at - uFlameA.xyz, d) / max(dot(d, d), 1e-3), 0.0, 1.0);
  vec3 to = uFlameA.xyz + d * t + vec3(0.0, 1.6 * t, 0.0) - at; float r2 = dot(to, to); if (r2 > 4900.0) return vec3(0.0);
  float facing = clamp(dot(to, n) * inversesqrt(max(r2, 1e-3)) * 0.75 + 0.25, 0.0, 1.0), fade = 1.0 - r2 / 4900.0;
  return uFlameColour * (uFlameA.w * facing * fade * fade / (1.0 + r2 * 0.035));
}
#endif
`;
