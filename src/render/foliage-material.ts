import { DoubleSide, type IUniform, MeshDepthMaterial, MeshStandardMaterial, type Texture, Vector3 } from 'three';
import { mood } from './environment.ts';
import { VIEWS } from './impostors.ts';
import { NOISE_GLSL, patchMaterial } from './shader-chunks.ts';

/** Shared by everything that moves in the wind. */
export const windUniforms: Record<string, IUniform> = { uTime: { value: 0 } };

/** Plants gather snow all over, and take lamplight from a picture of it after dark. */
const nightly = (): Record<string, number> => ((mood.lamps ?? 0) >= 0.4 ? { LAMPLIT: 1 } : {});
const after = (): string => ((mood.lamps ?? 0) >= 0.4 ? '-lit' : '');

const FADE_VERTEX = /* glsl */ `
varying vec2 vLod;
uniform vec3 lodRange;
uniform float uTime;
void lodFade(vec3 origin) {
  float dist = length(origin - cameraPosition);
  // x fades the level in, y fades it out.
  vLod = vec2(lodRange.x <= 0.0 ? 1.0 : smoothstep(lodRange.x - lodRange.z, lodRange.x, dist), 1.0 - smoothstep(lodRange.y - lodRange.z, lodRange.y, dist));
}`;
const FADE_FRAGMENT = /* glsl */ `
varying vec2 vLod;
void lodDither() {
#ifdef ALPHA_TO_COVERAGE
  if (min(vLod.x, vLod.y) < 0.02) discard;
#else
  float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  if (n >= vLod.x || 1.0 - n > vLod.y + 0.0001) discard;
#endif
}`;

/** Light through leaves, and crown-shaped shading instead of per-card shading. */
const TRANSLUCENT = /* glsl */ `#self
#if NUM_DIR_LIGHTS > 0
{
  float back = max(dot(-normal, sunDirView), 0.0) * 0.55 + 0.22;
  float glow = pow(max(dot(-normalize(vViewPosition), sunDirView), 0.0), 5.0);
  reflectedLight.directDiffuse += sunColour * sunShadow * material.diffuseColor * RECIPROCAL_PI * TRANSLUCENCY * (back + 1.5 * glow);
}
#endif`;

export interface Band { from: number; to: number; blend: number }
const band = (b: Band): IUniform => ({ value: new Vector3(b.from, b.to, b.blend) });

/** Raises alpha in the small mip levels so crowns keep their volume at a distance. */
/** Levels cross-fade through the multisample mask, which leaves no visible pattern. Both use the same samples, so one is whole before the other starts to go: else the sky shows through. */
const FADE_COVERAGE: [string, string] = ['alphatest_fragment', `#self\n#ifdef ALPHA_TO_COVERAGE\n diffuseColor.a *= min(1.0, 2.0 * min(vLod.x, vLod.y));\n#endif`];

const keepCoverage = (k: number): string => /* glsl */ `#self
{ vec2 px = vMapUv * vec2(textureSize(map, 0)); vec2 dx = dFdx(px), dy = dFdy(px); float mip = max(0.0, 0.5 * log2(max(dot(dx, dx), dot(dy, dy)))); diffuseColor.a = min(1.0, diffuseColor.a * (1.0 + mip * ${k.toFixed(2)})); }`;
const KEEP_COVERAGE = keepCoverage(0.22);

/** A card seen almost along its own plane is only a streak: let it go. */
const EDGE_ON = /* glsl */ `
{ vec3 flat0 = cross(dFdx(vViewPosition), dFdy(vViewPosition)); float turned = abs(dot(flat0, vViewPosition)) / max(length(flat0) * length(vViewPosition), 1e-9); diffuseColor.a *= smoothstep(0.06, 0.34, turned); }`;

export function leafMaterial(map: Texture, b: Band, a2c: boolean, sway = 1): MeshStandardMaterial {
  const mat = new MeshStandardMaterial({ map, roughness: 0.86, metalness: 0, side: DoubleSide, vertexColors: true, alphaTest: 0.42, envMapIntensity: 1 });
  mat.alphaToCoverage = a2c;
  return patchMaterial(mat, {
    key: `leaf${a2c}${after()}`, uniforms: { ...windUniforms, lodRange: band(b), sway: { value: sway } }, defines: { TRANSLUCENCY: '1.15', LEAFY: 1, ...nightly() },
    vertexPars: `${FADE_VERTEX}\nuniform float sway;`,
    vertex: [['begin_vertex', /* glsl */ `#self
  vec3 origin = instanceMatrix[3].xyz; lodFade(origin);
  float phase = uTime * 1.25 + origin.x * 0.13 + origin.z * 0.17;
  float reach = clamp(position.y * 0.12, 0.0, 1.0);
  transformed.xz += sway * reach * vec2(sin(phase) + 0.5 * sin(phase * 2.3 + 1.0), cos(phase * 0.83)) * 0.10;
  transformed += sway * normal * sin(uTime * 3.1 + position.x * 2.3 + position.z * 1.9 + origin.x) * 0.030;`]],
    fragmentPars: FADE_FRAGMENT,
    fragment: [FADE_COVERAGE, ['map_fragment', `lodDither();\n${KEEP_COVERAGE}${EDGE_ON}`], ['normal_fragment_maps', '#self\n normal *= faceDirection;'], ['lights_fragment_end', TRANSLUCENT]],
  });
}

export function barkMaterial(map: Texture, shape: Texture | null, b: Band, tint?: readonly [number, number, number]): MeshStandardMaterial {
  const mat = new MeshStandardMaterial({ map, roughness: 0.92, vertexColors: true });
  if (tint) mat.color.setRGB(...tint);
  return patchMaterial(mat, {
    key: `bark${shape ? '-n' : ''}${after()}`, defines: nightly(), uniforms: { ...windUniforms, lodRange: band(b), ...(shape ? { tShape: { value: shape } } : {}) }, vertexPars: FADE_VERTEX,
    // The plant's tint is meant for its leaves.
    vertex: [['color_vertex', 'vColor = vec4(color, 1.0);'], ['begin_vertex', `#self
  vec3 origin = instanceMatrix[3].xyz; lodFade(origin);
  float phase = uTime * 1.25 + origin.x * 0.13 + origin.z * 0.17, reach = clamp(position.y * 0.12, 0.0, 1.0);
  transformed.xz += reach * vec2(sin(phase) + 0.5 * sin(phase * 2.3 + 1.0), cos(phase * 0.83)) * 0.10;`]],
    fragmentPars: `${FADE_FRAGMENT}${shape ? '\nuniform sampler2D tShape;' : ''}`,
    fragment: [['map_fragment', 'lodDither();\n#self\n{ float g = dot(diffuseColor.rgb, vec3(0.30, 0.55, 0.15)); diffuseColor.rgb = mix(vec3(g), diffuseColor.rgb, 0.62); }'], ...(shape ? [['normal_fragment_maps', `{ vec3 p = -vViewPosition, dp1 = dFdx(p), dp2 = dFdy(p); vec2 du1 = dFdx(vMapUv), du2 = dFdy(vMapUv);
      vec3 a = cross(dp2, normal), b = cross(normal, dp1), T = a * du1.x + b * du2.x, B = a * du1.y + b * du2.y; float inv = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-12));
      vec2 k = texture2D(tShape, vMapUv).xy * 2.0 - 1.0; normal = normalize(normal + (T * k.x + B * k.y) * inv * 1.1); }`] as [string, string]] : [])],
  });
}

/** Rocks and shrubs that carry their own scanned material. */
export function scannedMaterial(source: MeshStandardMaterial, b: Band, a2c: boolean, leafy: boolean): MeshStandardMaterial {
  const mat = source.clone();
  mat.vertexColors = false; mat.metalness = 0;
  if (leafy) { mat.side = DoubleSide; mat.alphaTest = 0.4; mat.transparent = false; mat.alphaToCoverage = a2c; }
  return patchMaterial(mat, {
    key: `scan${leafy}${a2c}${after()}`, uniforms: { ...windUniforms, lodRange: band(b) }, defines: { TRANSLUCENCY: '0.8', ...(leafy ? { LEAFY: 1 } : {}), ...nightly() }, vertexPars: FADE_VERTEX,
    vertex: [['begin_vertex', `#self\n vec3 origin = instanceMatrix[3].xyz; lodFade(origin);${leafy ? 'transformed.xz += position.y * 0.05 * sin(uTime * 1.9 + origin.xz + position.xz * 2.0);' : ''}`]],
    fragmentPars: FADE_FRAGMENT,
    fragment: [FADE_COVERAGE, ['map_fragment', `lodDither();\n${leafy ? KEEP_COVERAGE : '#self\n diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.33))), diffuseColor.rgb, 0.4);'}`], ...(leafy ? [['lights_fragment_end', TRANSLUCENT]] as [string, string][] : [])],
  });
}

/** Camera-facing cards for far trees, lit with baked normals. */
export function impostorMaterial(albedo: Texture, normals: Texture, b: Band, a2c: boolean): MeshStandardMaterial {
  const mat = new MeshStandardMaterial({ map: albedo, roughness: 0.95, alphaTest: 0.4, side: DoubleSide });
  mat.alphaToCoverage = a2c;
  return patchMaterial(mat, {
    key: `impostor${a2c}${after()}`, uniforms: { ...windUniforms, lodRange: band(b), tNormals: { value: normals } }, defines: { TRANSLUCENCY: '0.9', LEAFY: 1, ...nightly() },
    vertexPars: `${FADE_VERTEX}\nvarying vec3 vFace; uniform vec3 uSunDir;`,
    // Which of the baked sides a tree shows is settled by where it stands.
    vertex: [['uv_vertex', `#self\n vMapUv.y += floor(fract(instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.73) * ${VIEWS}.0) / ${VIEWS}.0;`], ['project_vertex', /* glsl */ `
  vec3 origin = instanceMatrix[3].xyz; lodFade(origin);
  float size = length(instanceMatrix[1].xyz);
  vec3 toCam = cameraPosition - origin; toCam.y = 0.0; toCam = normalize(toCam);
  vec3 side = vec3(toCam.z, 0.0, -toCam.x);
  float flip = instanceMatrix[0].x > 0.0 ? 1.0 : -1.0;
  vec4 mvPosition = viewMatrix * vec4(origin + (side * position.x * flip + vec3(0.0, position.y, 0.0)) * size, 1.0);
  vFace = toCam;
  gl_Position = projectionMatrix * mvPosition;`],
      // Shadows are looked up on the sunny side of the crown, not on the card, or the tree would stand in its own shadow.
      ['worldpos_vertex', 'vec4 worldPosition = vec4(origin + vec3(0.0, position.y * size, 0.0) + uSunDir * abs(position.x) * size, 1.0);']],
    fragmentPars: `${FADE_FRAGMENT}\nvarying vec3 vFace;\nuniform sampler2D tNormals;`,
    fragment: [FADE_COVERAGE, ['map_fragment', `lodDither();\n${keepCoverage(a2c ? 0.10 : 0.03).replace('#self', a2c ? '#self' : 'diffuseColor *= texture2D(map, vMapUv, -0.8);')}`], ['normal_fragment_maps', /* glsl */ `
  { vec3 bn = texture2D(tNormals, vMapUv).xyz * 2.0 - 1.0; vec3 f = normalize(vFace), r = vec3(f.z, 0.0, -f.x);
    normal = normalize((viewMatrix * vec4(r * bn.x + vec3(0.0, bn.y, 0.0) + f * bn.z, 0.0)).xyz); }`], ['lights_fragment_end', TRANSLUCENT]],
  });
}

export function shadowCard(map: Texture): MeshDepthMaterial { return new MeshDepthMaterial({ map, alphaTest: 0.4, side: DoubleSide }); }

/** Grass blades. Colour follows the same patches as the ground shader so tufts sit into the turf. */
export function grassMaterial(map: Texture, reach: number, a2c: boolean): MeshStandardMaterial {
  const mat = new MeshStandardMaterial({ map, roughness: 0.9, side: DoubleSide, alphaTest: 0.4 });
  mat.alphaToCoverage = a2c;
  return patchMaterial(mat, {
    key: `grass${a2c}${after()}`, uniforms: { ...windUniforms, reach: { value: reach } }, defines: { TRANSLUCENCY: '1.0', LEAFY: 1, ...nightly() },
    vertexPars: `${NOISE_GLSL}
attribute vec4 aPos; attribute vec4 aInfo; // xyz + yaw; height, kind, tint, lean
uniform float uTime, reach; varying vec3 vTint; varying float vRise;`,
    vertex: [['uv_vertex', `#self\n vMapUv = vec2((uv.x + aInfo.y) * 0.25, uv.y);`], ['beginnormal_vertex', 'vec3 objectNormal = normalize(vec3(sin(aPos.w) * 0.35, 1.0, cos(aPos.w) * 0.35));'],
      ['begin_vertex', /* glsl */ `
  float c = cos(aPos.w), sn = sin(aPos.w), far = length(aPos.xyz - cameraPosition);
  float near = 1.0 - smoothstep(reach * 0.72, reach, far + aInfo.z * 6.0);
  float hgt = aInfo.x * near;
  float wide = aInfo.y > 1.5 && aInfo.y < 2.5 ? 0.62 : 0.85;
  vec3 q = vec3(position.x * aInfo.x * wide * (0.5 + 0.5 * near), position.y * hgt, position.z * aInfo.x * wide);
  float gust = vnoise(aPos.xz * 0.09 + uTime * vec2(0.9, 0.55));
  float bend = position.y * position.y * hgt * (0.12 + 0.42 * gust + 0.08 * sin(uTime * 4.0 + aPos.x * 3.0));
  vec3 transformed = vec3(c * q.x + sn * q.z, q.y, -sn * q.x + c * q.z) + aPos.xyz + vec3(0.8 * bend, -bend * 0.25, 0.6 * bend);
  float macro = fbm3(aPos.xz * 0.013), meso = fbm3(aPos.xz * 0.11 + 40.0);
  vTint = mix(vec3(0.62, 0.86, 0.30), vec3(1.25, 0.98, 0.46), smoothstep(0.42, 0.72, macro * 0.65 + meso * 0.35)) * (0.82 + 0.36 * aInfo.z);
  vRise = position.y;`]],
    fragmentPars: 'varying vec3 vTint; varying float vRise;',
    fragment: [['map_fragment', `${KEEP_COVERAGE}\n diffuseColor.rgb *= vTint * mix(0.42, 1.12, smoothstep(0.0, 0.7, vRise));`], ['normal_fragment_maps', '#self\n normal *= faceDirection;'], ['lights_fragment_end', TRANSLUCENT]],
  });
}
