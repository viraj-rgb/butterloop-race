import { Matrix4, MeshStandardMaterial, type Texture, Vector2 } from 'three';
import { ASPHALT, ROAD_GLSL } from './ground-asphalt.ts';
import { CLAY_GLSL, DESERT_GLSL, DIRT_PARS, DIRT_ROAD } from './ground-dirt.ts';
import { GROUND_PARS, VALLEY_GLSL } from './ground-land.ts';
import { PORT_GLSL } from './ground-places.ts';
import { fieldGround, STRIP_PARS } from './ground-strip.ts';
import { FINE, type GroundTextures } from './ground-textures.ts';
import { groundWeather } from './ground-weather.ts';
import { FAST_NOISE_GLSL, NOISE_UNIFORMS, patchMaterial } from './shader-chunks.ts';

/** Sky and lamps shut out inside the tunnel, with a pool of light every nine metres. */
const TUNNEL_LIGHT = /* glsl */ `
  float inside = smoothstep(tunnel.x - 2.0, tunnel.x + 16.0, vRoad.y) * (1.0 - smoothstep(tunnel.y - 16.0, tunnel.y + 2.0, vRoad.y));
  if (inside > 0.0) {
    reflectedLight.indirectDiffuse *= 1.0 - 0.9 * inside; reflectedLight.indirectSpecular *= 1.0 - 0.88 * inside;
    float ph = (vRoad.y - tunnel.x - 6.3) / 9.0, near = fract(ph + 0.5) - 0.5;
    float pool = exp(-near * near * 9.0) * exp(-pow(max(abs(vRoad.z) + 1.0 - abs(vRoad.x), 0.0) * 0.16, 2.0));
    vec3 glow = vec3(1.0, 0.60, 0.28) * inside; reflectedLight.indirectDiffuse += diffuseColor.rgb * glow * (0.35 + 2.0 * pool);
    // Lamp streaks in the polished wheel tracks.
    vec3 rv = reflect(-normalize(vWorld - cameraPosition) * -1.0, vec3(0.0, 1.0, 0.0)); reflectedLight.indirectSpecular += glow * 0.10 * pool * (1.0 - roughnessFactor) * smoothstep(0.02, 0.6, 1.0 - rv.y);
  }`;

const COMMON_VERTEX = 'varying vec3 vWorld;\nvarying vec3 vWorldN;\nvarying vec4 vSplat;\nattribute vec4 splat;';
const NORMAL_OUT = 'normal = normalize((viewMatrix * vec4(ground.normal, 0.0)).xyz);\nnormal *= faceDirection;';
const ROUGH_OUT = 'float roughnessFactor = clamp(ground.rough, 0.03, 1.0);';

/** Reflections on soaked ground, read from the mirrored view of the scene. */
const MIRROR_PARS = /* glsl */ `
uniform sampler2D tMirror; uniform mat4 uMirror; uniform float uMirrorOn, uMirrorLevel;
vec3 mirrorAt(vec3 wp, vec2 off, float blur) {
  vec4 q = uMirror * vec4(wp, 1.0); vec2 uv = q.xy / q.w + off;
  // Rough water smears a reflection mostly up and down: a few looks along that line, each into a smaller copy of the picture.
  float b = blur * (0.5 + 0.5 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))), lod = max(log2(blur * float(textureSize(tMirror, 0).y) * 0.45), 0.0);
  #ifdef SOAKED
  return textureLod(tMirror, uv, lod).rgb * 0.44 + textureLod(tMirror, uv + vec2(-0.0010, b * 0.75), lod).rgb * 0.32 + textureLod(tMirror, uv + vec2(0.0014, -b * 0.5), lod).rgb * 0.24;
  #endif
  vec3 c = textureLod(tMirror, uv, lod).rgb * 0.30;
  c += textureLod(tMirror, uv + vec2(0.0008, b * 0.35), lod).rgb * 0.24 + textureLod(tMirror, uv + vec2(-0.0012, b * 0.8), lod).rgb * 0.20;
  c += textureLod(tMirror, uv + vec2(0.0016, -b * 0.45), lod).rgb * 0.14 + textureLod(tMirror, uv + vec2(0.0, b * 1.4), lod).rgb * 0.12;
  return c;
}`;
const MIRROR_LIGHT = /* glsl */ `
  if (uMirrorOn > 0.5 && ground.rough < 0.5) {
    vec3 V = normalize(cameraPosition - vWorld); float up = max(V.y, 0.0), fres = 0.025 + 0.975 * pow(1.0 - up, 5.0), calm = 1.0 - smoothstep(0.03, 0.42, ground.rough);
    vec2 wob = (ground.normal.xz - vWorldN.xz) * mix(0.05, 0.02, calm);
    vec3 m = mirrorAt(vWorld, wob, mix(0.085, 0.004, calm));
    float k = mix(0.42, 1.0, calm), holds = 0.92;
    #ifdef SOAKED
    holds *= (1.0 - smoothstep(1.2, 5.0, abs(vWorld.y - uMirrorLevel))) * smoothstep(0.5, 0.36, ground.rough); // hills leave the mirror's plane
    #endif
    reflectedLight.indirectSpecular = mix(reflectedLight.indirectSpecular, m * fres * k * 1.5, holds);
  }`;

export type GroundKind = 'valley' | 'field' | 'park' | 'port' | 'desert' | 'clay';
/** Loose underfoot: its fine detail is tyre prints instead of cracks. */
export const isDirt = (kind: GroundKind): boolean => kind === 'desert' || kind === 'clay';
interface Kind { glsl: string; defines: Record<string, number>; road: string; roadPars: string; tunnel: boolean }
const KINDS: Readonly<Record<GroundKind, Kind>> = {
  valley: { glsl: VALLEY_GLSL, defines: { DRAINS: 1 }, road: ASPHALT, roadPars: '', tunnel: true },
  park: { glsl: VALLEY_GLSL, defines: { PARK: 1, FRESH: 1 }, road: ASPHALT, roadPars: '', tunnel: false },
  field: { glsl: fieldGround(VALLEY_GLSL), defines: { PARK: 1, STRIP: 1, FRESH: 1 }, road: ASPHALT, roadPars: STRIP_PARS, tunnel: false },
  port: { glsl: PORT_GLSL, defines: { DRAINS: 1 }, road: ASPHALT, roadPars: '', tunnel: false },
  desert: { glsl: DESERT_GLSL, defines: {}, road: DIRT_ROAD, roadPars: DIRT_PARS('vec3(1.16, 1.12, 1.10)', 'vec3(0.62, 0.05, 0.02)'), tunnel: false },
  clay: { glsl: CLAY_GLSL, defines: {}, road: DIRT_ROAD, roadPars: DIRT_PARS('vec3(1.10, 1.06, 1.02)', 'vec3(0.75, 0.32, 0.02)'), tunnel: false },
};

/** Filled in by the wet-road pass; black until then. */
export const MIRROR_UNIFORMS = { tMirror: { value: null as Texture | null }, uMirror: { value: new Matrix4() }, uMirrorOn: { value: 0 }, uMirrorLevel: { value: 0 } };

const uniforms = (t: GroundTextures) => ({ ...MIRROR_UNIFORMS, ...NOISE_UNIFORMS, ...FINE, ...t.uniforms });

export function terrainMaterial(kind: GroundKind, t: GroundTextures): MeshStandardMaterial {
  const k = KINDS[kind], w = groundWeather(kind);
  return patchMaterial(new MeshStandardMaterial({ roughness: 1, metalness: 0 }), {
    key: `terrain-${kind}${w.key}`, uniforms: uniforms(t), defines: { ...k.defines, ...w.defines }, sheltered: true,
    vertexPars: COMMON_VERTEX + w.vertexPars,
    vertex: [['begin_vertex', `#self\n vWorld = (modelMatrix * vec4(position, 1.0)).xyz; vWorldN = normal; vSplat = splat;${w.vertex}`]],
    fragmentPars: FAST_NOISE_GLSL + GROUND_PARS + k.glsl + w.pars + (w.mirror ? MIRROR_PARS : ''),
    fragment: [
      ['map_fragment', `Ground ground = shadeGround(vWorld, normalize(vWorldN), vSplat, length(vWorld - cameraPosition));${w.land}\n diffuseColor.rgb = ground.albedo;`],
      ['roughnessmap_fragment', ROUGH_OUT],
      ['normal_fragment_maps', NORMAL_OUT],
      ...(w.mirror || w.light ? [['lights_fragment_end', `#self\n${w.mirror ? MIRROR_LIGHT : ''}${w.light}`] as const] : []),
    ],
  });
}

export function roadMaterial(kind: GroundKind, t: GroundTextures, lapLength: number, tunnel: { from: number; to: number }): MeshStandardMaterial {
  const k = KINDS[kind], w = groundWeather(kind), light = [w.mirror ? MIRROR_LIGHT : '', w.light, k.tunnel ? TUNNEL_LIGHT : ''].join('\n');
  return patchMaterial(new MeshStandardMaterial({ roughness: 1, metalness: 0 }), {
    key: `road-${kind}${w.key}`, defines: { ...k.defines, ...w.defines }, sheltered: true,
    uniforms: { ...uniforms(t), lap: { value: new Vector2(lapLength, 1 / lapLength) }, tunnel: { value: new Vector2(tunnel.from, tunnel.to) } },
    vertexPars: `${COMMON_VERTEX}\nattribute vec4 road;\nattribute vec4 flags;\nattribute vec4 extra;\nvarying vec4 vRoad;\nvarying vec4 vFlags;\nvarying vec4 vExtra;\n${w.vertexPars}`,
    vertex: [['begin_vertex', `#self\n vWorld = (modelMatrix * vec4(position, 1.0)).xyz; vWorldN = normal; vSplat = splat; vRoad = road; vFlags = flags; vExtra = extra;${w.vertex}`]],
    fragmentPars: FAST_NOISE_GLSL + GROUND_PARS + k.glsl + ROAD_GLSL + w.pars + k.roadPars + (w.mirror ? MIRROR_PARS : ''),
    fragment: [
      ['map_fragment', `${k.road}${w.road}\n  diffuseColor.rgb = ground.albedo;`],
      ['roughnessmap_fragment', ROUGH_OUT],
      ['normal_fragment_maps', NORMAL_OUT],
      ...(light.trim() ? [['lights_fragment_end', `#self\n${light}`] as const] : []),
    ],
  });
}
