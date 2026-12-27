import { BackSide, Color, Mesh, PMREMGenerator, Scene, ShaderMaterial, SphereGeometry, type Texture, Vector2, Vector4, type WebGLRenderer } from 'three';
import type { MapId } from '../core/modes.ts';
import { type Mood, MOOD_UNIFORMS, mood, moodPlace, type Rgb, SUN_COLOUR } from './environment.ts';
import { FAST_NOISE_GLSL, HAZE_GLSL, NOISE_GLSL, NOISE_UNIFORMS } from './shader-chunks.ts';
import { DRAWN, drawnUniforms } from './sky-drawn.ts';

const vertexShader = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0);
  gl_Position = p.xyww;
}`;

const PHOTO = /* glsl */ `
uniform sampler2D map;
uniform vec4 photo; // sun u, sun azimuth, lift, gain
uniform vec3 cool, warm, sunColour;
uniform float band, softer; uniform vec2 develop; // colour strength, and how far dark cloud is lifted
vec3 skyColour(vec3 d, float az, float el) {
  // Lift the photograph so its glow sits on our sun, easing back to true at the zenith.
  float e2 = el - photo.z * (1.0 - smoothstep(0.2, 1.3, el));
  float u = photo.x + (az - photo.y) / PI2;
  float v = 0.5 - e2 / 3.14159265;           // 0 zenith, 1 nadir
  float t = clamp(v / 0.5625, 0.001, 0.999); // the file keeps the top 9/16
  vec3 s = textureGrad(map, vec2(u, 1.0 - t), vec2(dFdx(d.x), 0.0) * 0.1, vec2(0.0, dFdy(d.y)) * 0.1).rgb;
  s = pow(s, vec3(2.2));
  vec3 c = min(s / max(vec3(1.0) - s, vec3(0.02)), vec3(30.0));
  float tone = max(dot(c, vec3(0.2126, 0.7152, 0.0722)), 1e-3);
  float open = smoothstep(-0.10, 0.22, (c.b - c.r) / tone); // clear sky, as against cloud
  c = max(mix(vec3(tone), c, mix(1.0 / develop.x, develop.x, open)), vec3(0.0)) * pow(tone * 1.7, develop.y - 1.0) * photo.w;
  c *= mix(vec3(1.0), mix(vec3(0.955, 1.0, 1.10), vec3(1.02, 0.94, 1.05), open), clamp(develop.x * 2.0 - 2.0, 0.0, 1.0));
  float low = 1.0 - smoothstep(0.0, 0.55, el);
  float side = 0.5 + 0.5 * dot(normalize(vec3(d.x, 0.0, d.z)), normalize(vec3(uSunDir.x, 0.0, uSunDir.z)));
  c *= mix(vec3(1.0), mix(cool, warm, side * side), low * 0.85);
  c = mix(c, hazeColour(d), (1.0 - smoothstep(-0.02, 0.22, el)) * band);
  float a = acos(clamp(dot(d, uSunDir), -1.0, 1.0));
  // Some skies are developed darker towards the sun, as with a graded filter, so the cloud there keeps its colour. Only the picture: the baked light stays.
  if (softer * disc > 0.0) { float k = softer * (1.0 - smoothstep(0.05, 1.5, a)); c *= mix(vec3(1.0), vec3(1.05, 0.81, 0.62) / (1.0 + 1.5 * dot(c, vec3(0.2126, 0.7152, 0.0722))), k); }
  return c + sunColour * (0.7 * exp(-a * 6.0) + 2.4 * exp(-a * 22.0) + 5.0 * exp(-a * 90.0)) + disc * mix(sunColour, vec3(1.0, 0.9, 0.7), 0.5) * 90.0 * smoothstep(0.0125, 0.0105, a) * (1.0 - 0.45 * pow(min(a / 0.0125, 1.0), 2.0));
}`;

/** Low rain cloud lit from below by a port and a city. `disc` 0 adds lamps for the lighting bake. */
const CITY = /* glsl */ `
vec3 skyColour(vec3 d, float az, float el) {
  float up = max(d.y, 0.0);
  vec2 p = d.xz / (up + 0.22);
  float cloud = fbm3(p * 1.3 + 3.0) * 0.6 + fbm3(p * 3.7) * 0.4;
  vec3 low = mix(vec3(0.090, 0.082, 0.105), vec3(0.185, 0.112, 0.128), 0.5 + 0.5 * sin(az * 1.0 + 0.7));
  low = mix(low, vec3(0.070, 0.112, 0.145), smoothstep(0.2, 0.9, 0.5 + 0.5 * sin(az * 2.0 - 1.1)) * 0.7);
  vec3 c = mix(low, vec3(0.013, 0.016, 0.030), smoothstep(-0.02, 0.55, el));
  c *= 0.55 + 0.95 * smoothstep(0.25, 0.75, cloud);
  c += vec3(0.055, 0.065, 0.10) * smoothstep(0.62, 0.86, cloud) * (1.0 - smoothstep(0.1, 1.0, el));
  if (el < 0.0) c *= 0.35 + 0.65 * exp(el * 14.0);
  if (disc < 0.5) {
    // Sodium, white and neon lamps around the horizon give paint and chrome something to reflect.
    float cell = floor(az * 6.0), f = fract(az * 6.0) - 0.5, h = hash21(vec2(cell, 3.0));
    vec3 lamp = h < 0.4 ? vec3(1.0, 0.62, 0.30) : h < 0.65 ? vec3(0.75, 0.88, 1.0) : h < 0.82 ? vec3(1.0, 0.16, 0.42) : vec3(0.10, 0.85, 1.0);
    float y = 0.12 + 0.34 * hash21(vec2(cell, 9.0));
    c += lamp * 15.0 * exp(-(f * f * 60.0 + (el - y) * (el - y) * 330.0));
    c += vec3(0.55, 0.62, 0.8) * 0.30 * smoothstep(0.5, 1.4, el);
  }
  return c;
}`;

/** Inside of the stadium roof. The lighting bake sees rings of floodlights. */
const DOME = /* glsl */ `
vec3 skyColour(vec3 d, float az, float el) {
  vec3 c = mix(vec3(0.085, 0.058, 0.052), vec3(0.026, 0.024, 0.034), smoothstep(0.0, 0.9, el));
  if (el < 0.0) c = mix(c, vec3(0.16, 0.085, 0.05), smoothstep(0.0, -0.4, el));
  if (disc < 0.5) {
    float f = fract(az * 2.5465) - 0.5, ring = exp(-(el - 0.62) * (el - 0.62) * 190.0) * smoothstep(0.42, 0.30, abs(f));
    c += vec3(1.0, 0.95, 0.88) * 9.0 * ring;
    float g = fract(az * 1.2732 + 0.3) - 0.5; c += vec3(1.0, 0.24, 0.10) * 2.2 * exp(-(el - 0.22) * (el - 0.22) * 500.0) * smoothstep(0.45, 0.35, abs(g));
    c += vec3(0.32, 0.28, 0.27) * smoothstep(0.2, 1.3, el);
  }
  return c;
}`;

/**
 * What the lighting bake sees below and just above the horizon. The ground throws sunlight back up in its own colour, which is
 * what fills the shaded side of a car, and a dark line of trees or rock gives paint a horizon to bend.
 */
const LAND = /* glsl */ `
uniform vec3 landLight, landRim; uniform vec2 rimSize;
vec3 land(vec3 sky, vec3 d, float az, float el) {
  float up = d.y, rim = rimSize.x * (0.45 + 0.75 * vnoise(vec2(az * 5.0 + 9.0, 1.0)) + 0.35 * vnoise(vec2(az * 17.0, 4.0)));
  // Lit from the side the sun shines on: the far side of the scene is the bright one.
  float side = 0.5 - 0.5 * dot(normalize(d.xz + 1e-5), normalize(uSunDir.xz + 1e-5));
  sky = mix(sky, landRim * (0.45 + 0.9 * side), rimSize.y * (1.0 - smoothstep(rim * 0.86, rim, el)));
  return mix(sky, landLight * (0.85 + 0.3 * side), smoothstep(0.004, -0.05, up));
}`;
/** Colour of the ground around the road, and the height (radians), strength and colour of what stands on the horizon. */
const LANDS: Readonly<Record<MapId, { ground: Rgb; rim: Rgb; height: number }>> = {
  dragon: { ground: [0.125, 0.125, 0.085], rim: [0.070, 0.082, 0.045], height: 0.17 }, ring: { ground: [0.125, 0.130, 0.100], rim: [0.105, 0.110, 0.085], height: 0.13 },
  docks: { ground: [0.105, 0.103, 0.100], rim: [0.16, 0.15, 0.145], height: 0.16 }, mesa: { ground: [0.42, 0.205, 0.105], rim: [0.36, 0.185, 0.105], height: 0.12 },
  arena: { ground: [0.30, 0.175, 0.105], rim: [0.1, 0.1, 0.1], height: 0 }, strip: { ground: [0.105, 0.105, 0.105], rim: [0.07, 0.07, 0.08], height: 0.10 },
};
function landUniforms(m: Mood, map: MapId): Record<string, { value: Color | Vector2 }> {
  const { ground, rim, height } = LANDS[map], white = m.snow ? 1 : 0, sin = Math.sin((m.elevation * Math.PI) / 180), sun = m.sunPower / Math.PI;
  // Light arriving on flat ground, in the units of the sky: the sun, then the sky itself, for which the haze is a fair stand-in.
  const lit = (c: Rgb, share: number) => new Color().setRGB(...([0, 1, 2] as const).map((i) => { const a = c[i] + (0.78 - c[i]) * white; return a * (m.sun[i] * sun * share + m.haze[i] * 1.05 + (m.night > 0.6 ? 0.05 * (m.lamps ?? 1) : 0)); }) as [number, number, number]);
  return { landLight: { value: lit(ground, sin * 0.85) }, landRim: { value: lit(rim, 0.34) }, rimSize: { value: new Vector2(Math.max(height, 0.001), height > 0 && !m.fog ? 0.92 : 0) } };
}

/** Places whose light comes from their own lamps: they paint what is below the horizon themselves. */
const lamplit = (m: Mood): boolean => m.sky === 'dome' || m.sky === 'city';
const isDrawn = (m: Mood): boolean => typeof m.sky === 'object' && 'kind' in m.sky;
function fragment(m: Mood): string {
  return /* glsl */ `
uniform float disc;
varying vec3 vDir;
const float PI2 = 6.283185307;
${HAZE_GLSL}
${isDrawn(m) ? FAST_NOISE_GLSL : NOISE_GLSL}
${LAND}
${m.sky === 'city' ? CITY : m.sky === 'dome' ? DOME : 'kind' in m.sky ? DRAWN : PHOTO}
void main() {
  vec3 d = normalize(vDir);
  vec3 c = skyColour(d, atan(d.x, -d.z), asin(clamp(d.y, -1.0, 1.0)));
  ${lamplit(m) ? '' : 'if (disc < 0.5) c = land(c, d, atan(d.x, -d.z), asin(clamp(d.y, -1.0, 1.0)));'}
  c += (hash21(gl_FragCoord.xy) - 0.5) / 180.0; // hide 8-bit banding
  gl_FragColor = vec4(max(c, vec3(0.0)), 1.0);
}`;
}

/** Draws the current mood's sky and bakes its light. */
export class Sky {
  readonly mesh: Mesh<SphereGeometry, ShaderMaterial>;
  readonly environment: Texture;
  private readonly baked: { dispose(): void };

  constructor(renderer: WebGLRenderer, map: Texture | null) {
    const sky = mood.sky, uniforms = (disc: number) => ({
      ...MOOD_UNIFORMS, ...landUniforms(mood, moodPlace), disc: { value: disc }, map: { value: map }, sunColour: { value: SUN_COLOUR.clone() }, sunUv: { value: new Vector2() },
      ...(typeof sky === 'string' ? {} : 'kind' in sky ? { ...drawnUniforms(sky), ...NOISE_UNIFORMS } : { photo: { value: new Vector4(sky.sunU, (mood.azimuth * Math.PI) / 180, (mood.elevation * Math.PI) / 180 - sky.sunElevation, sky.gain) }, cool: { value: new Color().setRGB(...sky.cool) }, warm: { value: new Color().setRGB(...sky.warm) }, band: { value: sky.band }, develop: { value: new Vector2(sky.vivid ?? 1, sky.lift ?? 1) }, softer: { value: sky.softer ?? 0 } }),
    });
    const fragmentShader = fragment(mood), geometry = new SphereGeometry(1, 48, 32);
    this.mesh = new Mesh(geometry, new ShaderMaterial({ vertexShader, fragmentShader, side: BackSide, depthWrite: false, depthTest: true, fog: false, toneMapped: false, uniforms: uniforms(1) }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1000; // after opaque scenery: only visible sky pixels are shaded
    this.mesh.matrixAutoUpdate = false;

    // Bake the same sky into the lighting environment, without the sun disc: the sun is a real light.
    const pmrem = new PMREMGenerator(renderer), scene = new Scene();
    const m = new Mesh(geometry, new ShaderMaterial({ side: BackSide, depthWrite: false, fog: false, toneMapped: false, uniforms: uniforms(0), fragmentShader, vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position * 40.0, 1.0); }' }));
    m.frustumCulled = false; scene.add(m);
    const target = pmrem.fromScene(scene, 0, 0.1, 100); this.environment = target.texture; this.baked = target;
    m.material.dispose(); pmrem.dispose();
  }
  dispose(): void { this.baked.dispose(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
