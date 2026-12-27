import { DoubleSide, MeshStandardMaterial, type Texture } from 'three';
import { mood } from './environment.ts';
import { windUniforms } from './foliage-material.ts';
import { FAST_NOISE_GLSL, NOISE_UNIFORMS, patchMaterial } from './shader-chunks.ts';

/** Turf colours, the same as in ground-land.ts: blades must not stand out from the ground they grow on. */
const MEADOW = 'const vec3 lush = vec3(0.27, 0.385, 0.105), dry = vec3(0.66, 0.53, 0.235);', PARK = 'const vec3 lush = vec3(0.215, 0.350, 0.100), dry = vec3(0.375, 0.415, 0.145);';

/** Instanced tufts. aPos: place and turn. aInfo: height, kind (short, tall, pampas, flowers), luck, width. */
export function turfMaterial(map: Texture, reach: number, a2c: boolean, mown: boolean): MeshStandardMaterial {
  const lit = (mood.lamps ?? 0) >= 0.3, mat = new MeshStandardMaterial({ map, roughness: 0.82, side: DoubleSide, alphaTest: 0.36 });
  mat.alphaToCoverage = a2c;
  return patchMaterial(mat, {
    key: `turf${a2c}${lit}${mown}`, uniforms: { ...windUniforms, ...NOISE_UNIFORMS, reach: { value: reach } }, defines: { LEAFY: 1, ...(lit ? { LAMPLIT: 1 } : {}) },
    vertexPars: `${FAST_NOISE_GLSL}\n${mown ? PARK : MEADOW}
attribute vec4 aPos; attribute vec4 aInfo; uniform float uTime, reach; varying vec3 vTone; varying vec2 vRise;`,
    vertex: [['uv_vertex', '#self\n vMapUv = vec2((uv.x + aInfo.y) * 0.25, uv.y * (aInfo.y < 0.5 ? 0.47 : aInfo.y < 1.5 ? 0.84 : aInfo.y < 2.5 ? 1.0 : 0.62));'],
      ['beginnormal_vertex', 'vec3 objectNormal = normalize(vec3(sin(aPos.w) * 0.42, 1.0, cos(aPos.w) * 0.42));'],
      ['begin_vertex', /* glsl */ `
  float c = cos(aPos.w), sn = sin(aPos.w), far = length(aPos.xyz - cameraPosition), near = 1.0 - smoothstep(reach * 0.66, reach, far + aInfo.z * 7.0), hgt = aInfo.x * near;
  vec3 q = vec3(position.x * aInfo.w * (0.4 + 0.6 * near), position.y * hgt, position.z * aInfo.w * (0.4 + 0.6 * near));
  // Gusts roll across the field; each tuft trembles on its own.
  float gust = vnoise(aPos.xz * 0.07 - uTime * vec2(0.85, 0.5)), flurry = vnoise(aPos.xz * 0.45 - uTime * vec2(1.9, 1.2)), bend = position.y * position.y * hgt * (0.10 + 0.46 * gust * gust + 0.16 * flurry + 0.07 * sin(uTime * (3.4 + aInfo.z) + aPos.x * 3.0 + aPos.z * 1.7));
  vec3 transformed = vec3(c * q.x + sn * q.z, q.y, -sn * q.x + c * q.z) + aPos.xyz + vec3(0.8 * bend, -bend * 0.25, 0.6 * bend);
  float macro = fbm3(aPos.xz * 0.013), meso = fbm3(aPos.xz * 0.11 + 40.0), clump = vnoise(aPos.xz * 1.35 + 5.0);
  vTone = mix(lush, dry, clamp(smoothstep(0.40, 0.72, macro * 0.55 + meso * 0.35 + clump * 0.10) + 0.75 * step(0.88, aInfo.z), 0.0, 1.0)) * (0.80 + 0.45 * aInfo.z) * (0.80 + 0.34 * clump);
  ${mown ? 'vTone *= 1.0 + 0.17 * smoothstep(-0.2, 0.2, sin(dot(aPos.xz, vec2(0.52, 0.31)) + (meso - 0.5) * 0.16)) - 0.085;' : ''}
  vRise = vec2(position.y, aInfo.y);`]],
    fragmentPars: 'varying vec3 vTone; varying vec2 vRise;',
    fragment: [['map_fragment', /* glsl */ `#self
  { vec2 px = vMapUv * vec2(textureSize(map, 0)), dx = dFdx(px), dy = dFdy(px); float mip = max(0.0, 0.5 * log2(max(max(dot(dx, dx), dot(dy, dy)), 1e-8))); diffuseColor.a = min(1.0, diffuseColor.a * (1.0 + mip * 0.24)); }
  // Blades take the colour of the turf; heads and petals keep their own.
  { vec3 own = diffuseColor.rgb; float lum = dot(own, vec3(0.3333)), petal = vRise.y > 2.5 ? smoothstep(0.24, 0.40, max(own.r, own.b)) : vRise.y > 1.5 ? 0.9 : 0.0;
    diffuseColor.rgb = mix(vTone * clamp(lum * 4.4, 0.20, 0.95), own, petal) * mix(0.68, 1.18, smoothstep(0.0, 0.8, vRise.x)); }`],
      ['normal_fragment_maps', '#self\n normal *= faceDirection;'],
      // Sun through the blades.
      ['lights_fragment_end', `#self
#if NUM_DIR_LIGHTS > 0
{ float glow = pow(max(dot(-normalize(vViewPosition), sunDirView), 0.0), 5.0); reflectedLight.directDiffuse += sunColour * sunShadow * material.diffuseColor * RECIPROCAL_PI * (max(dot(-normal, sunDirView), 0.0) * 0.55 + 0.20 + 1.4 * glow) * vRise.x; }
#endif`]],
  });
}
