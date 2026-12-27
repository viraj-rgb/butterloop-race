import { DataTexture, DataUtils, HalfFloatType, type IUniform, LinearFilter, Material, RedFormat, RepeatWrapping, ShaderChunk, type WebGLProgramParametersWithUniforms } from 'three';
import { COVER_GLSL } from './cover-map.ts';
import { WYRM_GLSL, WYRM_UNIFORMS } from './dragon/wyrm-light.ts';
import { MOOD_UNIFORMS, placeDefines, weatherDefines } from './environment.ts';
import { BEAM_PARS, HORIZON, SUN_SHADOW_LOOP, SUN_SHADOW_PARS } from './light-chunks.ts';

/** Haze used by every material: height-aware, and it glows towards the sun. Custom shaders that include it need MOOD_UNIFORMS. */
export const HAZE_GLSL = /* glsl */ `
#ifndef HAZE_FN
#define HAZE_FN
uniform vec3 uSunDir, uHazeColour, uHazeSun;
uniform float uHazeHeight, uHazeSplit;
vec3 hazeColour(vec3 dir) {
  float s = max(dot(dir, uSunDir), 0.0);
  float low = 1.0 - smoothstep(-0.05, 0.42, dir.y);
  return mix(uHazeColour, uHazeSun, (0.10 * s + 0.34 * pow(s, 5.0) + 0.5 * pow(s, 40.0)) * (0.35 + 0.65 * low));
}
float hazeDepth(vec3 rel, float camY, float density) {
  float dist = length(rel);
  float k = clamp(rel.y / uHazeHeight, -20.0, 20.0);
  float path = abs(k) < 0.001 ? 1.0 : (1.0 - exp(-k)) / k;
  return density * dist * exp(-max(camY, 0.0) / uHazeHeight) * path;
}
float hazeAmount(vec3 rel, float camY, float density) { return 1.0 - exp(-hazeDepth(rel, camY, density)); }
/** The same per colour: clear air takes the blue out of distant light first, fog takes all alike. */
vec3 hazeVeil(vec3 rel, float camY, float density) { return 1.0 - exp(-hazeDepth(rel, camY, density) * (1.0 + uHazeSplit * vec3(-0.30, 0.0, 0.55))); }
#endif
`;

/**
 * Weather on everything that is lit: snow lies on what faces the open sky, rain darkens it and makes it shine.
 * Compiled in only when `weatherDefines` asks for it. SHELTERED leaves a material out; the ground has its own version.
 */
const WEATHER_PARS = /* glsl */ `
${WYRM_GLSL}
#if (defined(SNOWY) || defined(SOAKED)) && !defined(SHELTERED)
uniform sampler2D uGrain;
${COVER_GLSL}
#endif
#ifdef LAMPLIT
varying vec3 vLamp;
#endif
`;
/** Lamplight on plants is looked up per corner: crowns are drawn many times over, so their pixels must stay cheap. */
const LAMP_VERTEX_PARS = '\n#ifdef LAMPLIT\n uniform sampler2D uLampMap; uniform vec4 uLampAt; varying vec3 vLamp;\n#endif';
const LAMP_VERTEX = `
#ifdef LAMPLIT
{ vec3 lampAt = cameraPosition + mvPosition.xyz * mat3(viewMatrix); vec4 lampOf = textureLod(uLampMap, (lampAt.xz - uLampAt.xy) * uLampAt.zw, 0.0);
  vLamp = lampOf.rgb * 0.17 / (1.0 + 0.02 * pow(max(lampAt.y - lampOf.a, 0.0), 2.0)); }
#endif`;
const WEATHER_LIT = /* glsl */ `
#ifdef DRAGON
totalEmissiveRadiance += diffuseColor.rgb * flameLight(cameraPosition - vViewPosition * mat3(viewMatrix), inverseTransformDirection(normal, viewMatrix));
#endif
#ifdef LAMPLIT
totalEmissiveRadiance += diffuseColor.rgb * vLamp;
#endif
#if defined(SOAKED) && defined(LEAFY) && !defined(SHELTERED)
diffuseColor.rgb *= 0.80; // plants stand in the open; a shine would only sparkle
#elif (defined(SNOWY) || defined(SOAKED)) && !defined(SHELTERED)
{
  vec3 weatherAt = cameraPosition - vViewPosition * mat3(viewMatrix), weatherUp = inverseTransformDirection(normal, viewMatrix);
  float grain = textureLod(uGrain, weatherAt.xz * vec2(0.031, 0.0155) + weatherAt.y * 0.013, 0.0).r;
  #ifdef LEAFY
  float openTo = 1.0;
  #else
  float openTo = openSky(weatherAt);
  #endif
  #ifdef SNOWY
    #ifdef LEAFY
    float lie = openTo * clamp(smoothstep(0.02, 0.62, weatherUp.y + (grain - 0.5) * 0.75) * 0.86 + 0.12, 0.0, 1.0);
    #else
    float lie = openTo * smoothstep(0.40, 0.66, weatherUp.y + (grain - 0.5) * 0.30);
    #endif
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.80, 0.84, 0.90), lie * 0.96);
    roughnessFactor = mix(roughnessFactor, 0.88, lie); metalnessFactor *= 1.0 - lie;
  #else
    float soak = openTo * (0.45 + 0.55 * clamp(weatherUp.y * 1.6 + 0.4, 0.0, 1.0)) * (1.0 - metalnessFactor);
    diffuseColor.rgb *= 1.0 - soak * mix(0.16, 0.46, smoothstep(0.35, 0.85, roughnessFactor)) * (0.8 + 0.4 * grain);
    roughnessFactor = mix(roughnessFactor, max(0.10, roughnessFactor * 0.50), soak);
  #endif
}
#endif
`;

let installed = false;

/**
 * Patches three's shared shader chunks once, before any material compiles.
 * 1. Fog becomes the haze above.
 * 2. Directional lights are treated as cascades of a single sun: light 0 gives the
 *    colour, and the tightest shadow maps that contain the fragment give the shadow.
 * 3. The only spot light is the player's headlamps, so it gets their beam.
 * 4. Reflections stop at the surface's own horizon.
 * 5. No material can output NaN or infinity.
 */
export function installShaderChunks(): void {
  if (installed) return;
  installed = true;
  // Every built-in material shares the live haze values, patched or not.
  Material.prototype.onBeforeCompile = function moodUniforms(shader: WebGLProgramParametersWithUniforms): void { Object.assign(shader.uniforms, MOOD_UNIFORMS, GRAIN); shader.fragmentShader = weatherDefines + shader.fragmentShader; };
  Material.prototype.customProgramCacheKey = function weatherKey(this: Material): string { return this.onBeforeCompile.toString() + weatherDefines; };
  ShaderChunk.lights_physical_pars_fragment = WEATHER_PARS + ShaderChunk.lights_physical_pars_fragment;
  ShaderChunk.lights_physical_fragment = WEATHER_LIT + ShaderChunk.lights_physical_fragment;
  ShaderChunk.fog_pars_vertex = `#ifdef USE_FOG\n varying vec3 vHazeRel;\n#endif${LAMP_VERTEX_PARS}`;
  ShaderChunk.fog_vertex = `#ifdef USE_FOG\n vHazeRel = mvPosition.xyz * mat3(viewMatrix);\n#endif${LAMP_VERTEX}`;
  ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG\n uniform vec3 fogColor;\n uniform float fogDensity;\n varying vec3 vHazeRel;\n${HAZE_GLSL}\n#endif`;
  ShaderChunk.fog_fragment = /* glsl */ `#ifdef USE_FOG
    gl_FragColor.rgb = mix(gl_FragColor.rgb, hazeColour(normalize(vHazeRel)), hazeVeil(vHazeRel, cameraPosition.y, fogDensity));
  #endif`;

  // One invalid pixel would spread through the bloom filter and black out the whole frame, so none may leave a material.
  // Bits, not isnan(): Direct3D's compiler assumes there are none and removes that test.
  ShaderChunk.opaque_fragment += '\n if (any(equal(floatBitsToUint(gl_FragColor) & 0x7f800000u, uvec4(0x7f800000u)))) gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);\n';
  ShaderChunk.shadowmap_pars_fragment += SUN_SHADOW_PARS;
  ShaderChunk.lights_pars_begin += BEAM_PARS;
  ShaderChunk.lights_fragment_maps += HORIZON;

  const src = ShaderChunk.lights_fragment_begin;
  const start = src.indexOf('#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )');
  const end = src.indexOf('#if ( NUM_RECT_AREA_LIGHTS > 0 )');
  if (start < 0 || end < 0) throw new Error('three.js light shader changed: cascade patch no longer applies');
  const sun = /* glsl */ `
float sunShadow = 1.0;
vec3 sunColour = vec3(0.0);
vec3 sunDirView = vec3(0.0, 1.0, 0.0);
#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )
  #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
${SUN_SHADOW_LOOP}  #endif
  getDirectionalLightInfo( directionalLights[ 0 ], directLight );
  sunColour = directLight.color;
  sunDirView = directLight.direction;
  #ifdef SUN_MASK
    sunShadow *= SUN_MASK;
  #endif
  #if defined(DRAGON) && defined(STANDARD)
    sunShadow *= wyrmShade(cameraPosition - vViewPosition * mat3(viewMatrix), inverseTransformDirection(sunDirView, viewMatrix));
  #endif
  directLight.color *= sunShadow;
  RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
#endif
`;
  const spot = 'getSpotLightInfo( spotLight, geometryPosition, directLight );', before = src.slice(0, start);
  if (!before.includes(spot)) throw new Error('three.js light shader changed: headlight patch no longer applies');
  ShaderChunk.lights_fragment_begin = before.replace(spot, `${spot}\n directLight.color *= headlampPattern(geometryPosition - spotLight.position, -spotLight.direction);`) + sun + src.slice(end);
}

export interface ShaderPatch {
  uniforms?: Record<string, IUniform>;
  vertexPars?: string;
  /** Pairs of [chunk name or literal, replacement]. The original include is kept when the text contains `#self`. */
  vertex?: readonly (readonly [string, string])[];
  fragmentPars?: string;
  fragment?: readonly (readonly [string, string])[];
  key: string;
  defines?: Record<string, string | number>;
  /** Snow does not lie on it and rain does not darken it: cars, people, and materials that do their own. */
  sheltered?: boolean;
}

function apply(source: string, edits: readonly (readonly [string, string])[]): string {
  let out = source;
  for (const [name, text] of edits) {
    const token = name.startsWith('#') || name.includes(' ') ? name : `#include <${name}>`;
    if (!out.includes(token)) throw new Error(`Shader patch target missing: ${token}`);
    out = out.replace(token, () => text.replace('#self', token));
  }
  return out;
}

/** For materials with their own small shader edit: `edit` runs on top of the live haze values every material needs. */
export function tweakShader<T extends Material>(material: T, edit: (shader: WebGLProgramParametersWithUniforms) => void, sheltered = false): T {
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => { Object.assign(shader.uniforms, MOOD_UNIFORMS, GRAIN); edit(shader); shader.fragmentShader = (sheltered ? placeDefines : weatherDefines) + shader.fragmentShader; };
  // Without a key of its own three would share the program between materials whose edits print alike.
  const key = edit.toString(); material.customProgramCacheKey = () => key + (sheltered ? placeDefines : weatherDefines); return material;
}

/** Adds GLSL to a built-in material without copying three's shaders. */
export function patchMaterial<T extends Material>(material: T, patch: ShaderPatch): T {
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    Object.assign(shader.uniforms, MOOD_UNIFORMS, GRAIN, patch.uniforms);
    shader.fragmentShader = (patch.sheltered ? placeDefines : weatherDefines) + shader.fragmentShader;
    if (patch.defines) {
      const d = Object.entries(patch.defines).map(([k, v]) => `#define ${k} ${v}\n`).join('');
      shader.vertexShader = d + shader.vertexShader;
      shader.fragmentShader = d + shader.fragmentShader;
    }
    shader.vertexShader = apply(shader.vertexShader, [['#include <common>', `#self\n${patch.vertexPars ?? ''}`], ...(patch.vertex ?? [])]);
    shader.fragmentShader = apply(shader.fragmentShader, [['#include <common>', `#self\n${patch.fragmentPars ?? ''}`], ...(patch.fragment ?? [])]);
  };
  material.customProgramCacheKey = () => patch.key + (patch.sheltered ? placeDefines : weatherDefines);
  // So the textures in them can be found and freed. Hidden from three's clone(), which would write every picture out as text.
  Object.defineProperty(material.userData, 'patchUniforms', { value: patch.uniforms, configurable: true, writable: true });
  return material;
}

export const NOISE_GLSL = /* glsl */ `
#ifndef NOISE_FN
#define NOISE_FN
float hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1, 0)), f.x), mix(hash21(i + vec2(0, 1)), hash21(i + vec2(1, 1)), f.x), f.y);
}
float fbm3(vec2 p) { return 0.5 * vnoise(p) + 0.3 * vnoise(p * 2.13 + 7.1) + 0.2 * vnoise(p * 4.31 - 3.7); }
#endif
`;

/** The lattice behind `vnoise` repeats every 50 by 100 cells, so a picture of it gives the same noise for one lookup. */
const LATTICE_X = 50, LATTICE_Y = 100;
function latticeTexture(): DataTexture {
  const fract = (v: number) => v - Math.floor(v), data = new Uint16Array(LATTICE_X * LATTICE_Y);
  for (let y = 0; y < LATTICE_Y; y++) for (let x = 0; x < LATTICE_X; x++) {
    let a = fract(x * 123.34), b = fract(y * 456.21); const d = a * (a + 45.32) + b * (b + 45.32); a += d; b += d;
    data[y * LATTICE_X + x] = DataUtils.toHalfFloat(fract(a * b));
  }
  const t = new DataTexture(data, LATTICE_X, LATTICE_Y, RedFormat, HalfFloatType); t.wrapS = t.wrapT = RepeatWrapping; t.minFilter = t.magFilter = LinearFilter; t.needsUpdate = true;
  return t;
}
/** Hand these to every shader that uses `FAST_NOISE_GLSL`. */
export const NOISE_UNIFORMS = { tNoise: { value: latticeTexture() } };
/** The same picture under a name of its own, for the weather that every lit shader can carry. */
const GRAIN = { uGrain: NOISE_UNIFORMS.tNoise, ...WYRM_UNIFORMS };
/** `NOISE_GLSL` for shaders that fill the screen: the same functions, read from a picture. */
export const FAST_NOISE_GLSL = /* glsl */ `
#ifndef NOISE_FN
#define NOISE_FN
uniform sampler2D tNoise;
float hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = p - i; f = f * f * (3.0 - 2.0 * f);
  return textureLod(tNoise, (i + f + 0.5) * vec2(${1 / LATTICE_X}, ${1 / LATTICE_Y}), 0.0).r;
}
float fbm3(vec2 p) { return 0.5 * vnoise(p) + 0.3 * vnoise(p * 2.13 + 7.1) + 0.2 * vnoise(p * 4.31 - 3.7); }
#endif
`;
