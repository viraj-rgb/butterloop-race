/** Pieces of light shared by every lit material: the sun's shadow, headlight beams, and reflections that stop at the horizon. */

/** Metres from the near to the far plane of a sun camera. */
export const SUN_DEPTH = 1400;
/** `shadowRadius` of a cascade at or above this asks for a soft edge that widens with the height of what casts it. */
export const SOFT_FROM = 2;

/**
 * Sun shadows. Hardware comparison only answers "is something nearer than this?", so the distance to whatever casts the
 * shadow is found by asking that at three depths. Close casters then give a crisp edge, treetops and roofs a wide one.
 */
export const SUN_SHADOW_PARS = /* glsl */ `
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0 && defined( SHADOWMAP_TYPE_PCF )
#ifndef SUN_SHADOW_FN
#define SUN_SHADOW_FN
/** A 3 by 3 tent for four looks. */
float sunTent3(sampler2DShadow m, vec2 size, vec3 c) {
  vec2 at = c.xy * size + 0.5, base = floor(at), s = at - base; base = (base - 0.5) / size;
  vec2 w0 = 3.0 - 2.0 * s, w1 = 1.0 + 2.0 * s, o0 = ((2.0 - s) / w0 - 1.0) / size, o1 = (s / w1 + 1.0) / size;
  return (w0.x * w0.y * textureLod(m, vec3(base + o0, c.z), 0.0) + w1.x * w0.y * textureLod(m, vec3(base + vec2(o1.x, o0.y), c.z), 0.0)
    + w0.x * w1.y * textureLod(m, vec3(base + vec2(o0.x, o1.y), c.z), 0.0) + w1.x * w1.y * textureLod(m, vec3(base + o1, c.z), 0.0)) / 16.0;
}
#if NUM_DIR_LIGHT_SHADOWS > 2
/** A 5 by 5 tent for nine looks. */
float sunTent5(sampler2DShadow m, vec2 size, vec3 c) {
  vec2 at = c.xy * size + 0.5, base = floor(at), s = at - base; base = (base - 0.5) / size;
  vec2 w0 = 4.0 - 3.0 * s, w2 = 1.0 + 3.0 * s, o0 = ((3.0 - 2.0 * s) / w0 - 2.0) / size, o1 = ((3.0 + s) / 7.0) / size, o2 = (s / w2 + 2.0) / size;
  float a = w0.x * textureLod(m, vec3(base + o0, c.z), 0.0) + 7.0 * textureLod(m, vec3(base + vec2(o1.x, o0.y), c.z), 0.0) + w2.x * textureLod(m, vec3(base + vec2(o2.x, o0.y), c.z), 0.0);
  float b = w0.x * textureLod(m, vec3(base + vec2(o0.x, o1.y), c.z), 0.0) + 7.0 * textureLod(m, vec3(base + o1, c.z), 0.0) + w2.x * textureLod(m, vec3(base + vec2(o2.x, o1.y), c.z), 0.0);
  float d = w0.x * textureLod(m, vec3(base + vec2(o0.x, o2.y), c.z), 0.0) + 7.0 * textureLod(m, vec3(base + vec2(o1.x, o2.y), c.z), 0.0) + w2.x * textureLod(m, vec3(base + o2, c.z), 0.0);
  return (w0.y * a + 7.0 * b + w2.y * d) / 144.0;
}
/** texel: metres per texel. */
float sunSoft(sampler2DShadow m, vec2 size, vec3 c, float texel) {
  const float REACH = 0.34; // widest edge, metres to each side
  float metre = 1.0 / (texel * size.x), spin = 6.2832 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  vec2 turn = vec2(cos(spin), sin(spin)), q; float hit = 0.0, mid = 0.0, high = 0.0;
  for (int i = 0; i < 4; i++) {
    q = turn * (REACH * metre * (i == 0 || i == 2 ? 0.95 : 0.55)); turn = vec2(-turn.y, turn.x);
    hit += 2.0 - textureLod(m, vec3(c.xy + q, c.z), 0.0) - textureLod(m, vec3(c.xy - q.yx * vec2(0.5, -0.5), c.z), 0.0);
    mid += 1.0 - textureLod(m, vec3(c.xy + q, c.z - ${(3.2 / SUN_DEPTH).toFixed(7)}), 0.0); high += 1.0 - textureLod(m, vec3(c.xy + q, c.z - ${(12 / SUN_DEPTH).toFixed(7)}), 0.0);
  }
  float lit = 0.0; // one way out: Direct3D's compiler warns about early returns
  // All eight agree: ask here once more, or a gap narrower than their ring would show as speckles.
  if (hit < 0.02 || hit > 7.98) lit = sunTent3(m, size, c);
  else {
    float share = 2.0 / hit, away = mix(0.8, 6.0, clamp(mid * share, 0.0, 1.0)) + 13.0 * clamp(high * share, 0.0, 1.0), wide = min(REACH, away * 0.016);
    if (wide < texel) lit = sunTent3(m, size, c);
    else if (wide < texel * 1.8) lit = sunTent5(m, size, c);
    else {
      float r = wide * metre; const mat2 GOLD = mat2(-0.73736888, 0.67549029, -0.67549029, -0.73736888);
      for (int i = 0; i < 14; i++) { lit += textureLod(m, vec3(c.xy + turn * (r * sqrt((float(i) + 0.5) / 14.0)), c.z), 0.0); turn = GOLD * turn; }
      lit /= 14.0;
    }
  }
  return lit;
}
#endif
#endif
#endif
`;

/** Inside the loop over cascades: each hands over to the next across a soft band, so no border shows. */
export const SUN_SHADOW_LOOP = /* glsl */ `
  if (receiveShadow) {
    float left = 1.0, sum = 0.0; DirectionalLightShadow dls; vec3 sc; vec2 inside;
    #pragma unroll_loop_start
    for ( int i = 0; i < NUM_DIR_LIGHT_SHADOWS; i ++ ) {
      if (left > 0.004) {
        dls = directionalLightShadows[ i ]; sc = vDirectionalShadowCoord[ i ].xyz; sc.z += dls.shadowBias; inside = min(sc.xy, 1.0 - sc.xy);
        float share = sc.z < 1.0 ? left * smoothstep(0.004, 0.075, min(inside.x, inside.y)) : 0.0;
        if (share > 0.0) {
          #if NUM_DIR_LIGHT_SHADOWS > 2 && UNROLLED_LOOP_INDEX == 0 && !defined( LEAFY )
          if (dls.shadowRadius >= ${SOFT_FROM.toFixed(1)}) sum += share * sunSoft( directionalShadowMap[ i ], dls.shadowMapSize, sc, dls.shadowRadius - ${SOFT_FROM.toFixed(1)} );
          else sum += share * sunTent5( directionalShadowMap[ i ], dls.shadowMapSize, sc );
          #elif NUM_DIR_LIGHT_SHADOWS == 2 && UNROLLED_LOOP_INDEX == 1
          sum += share * textureLod( directionalShadowMap[ i ], sc, 0.0 ); // far away on the lowest setting: the hardware's own blend will do
          #else
          sum += share * sunTent3( directionalShadowMap[ i ], dls.shadowMapSize, sc );
          #endif
          left -= share;
        }
      }
    }
    #pragma unroll_loop_end
    sunShadow = sum + left;
  }
`;

/**
 * What a pair of dipped headlamps throws: two pools side by side, a level edge along the top that steps up on the kerb side,
 * and a hot patch just under it. Coordinates are the slope away from the lamp's axis.
 */
export const BEAM_PARS = /* glsl */ `
#if NUM_SPOT_LIGHTS > 0
float lampBeam(vec3 to, vec3 ahead, vec3 right, vec3 up, float offset) {
  vec3 v = to + right * offset; float far = max(dot(v, ahead), 0.05), x = dot(v, right) / far, y = dot(v, up) / far;
  float edge = 0.062 + 0.045 * smoothstep(0.02, 0.16, -x), soft = 0.012 + 0.035 * smoothstep(20.0, 3.0, far);
  float under = 1.0 - smoothstep(edge - soft, edge + soft, y);
  float pool = exp(-x * x * 7.0) * (0.55 + 0.45 * smoothstep(-0.55, 0.0, y)), hot = 1.35 * exp(-x * x * 38.0 - pow(max(edge - y, 0.0) * 9.0, 2.0));
  return (pool + hot) * mix(0.16, 1.0, under);
}
float headlampPattern(vec3 to, vec3 ahead) {
  vec3 up = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz, right = cross(ahead, up); right /= max(length(right), 1e-4); up = cross(right, ahead);
  return 0.5 * (lampBeam(to, ahead, right, up, 0.62) + lampBeam(to, ahead, right, up, -0.62));
}
#endif
`;

/** Bumpy ground and rounded panels must not mirror what lies behind their own surface. */
export const HORIZON = /* glsl */ `
#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular ) && defined( STANDARD )
{ float seen = clamp(1.0 + 1.6 * dot(reflect(-geometryViewDir, geometryNormal), nonPerturbedNormal), 0.0, 1.0); radiance *= seen * seen; }
#endif
`;
