import { AddEquation, BufferAttribute, type Camera, CustomBlending, DoubleSide, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial, type SpotLight, Vector3 } from 'three';
import { damp, mulberry32 } from '../core/math.ts';
import { COVER_GLSL } from './cover-map.ts';
import { mood, MOOD_UNIFORMS } from './environment.ts';
import type { QualityProfile } from './quality.ts';

/** Rain and snow in the air: one draw call each, moved by the graphics chip, wrapped around the camera. */

const RAIN = { box: new Vector3(30, 15, 30), count: 4200, wind: new Vector3(2.4, -10.5, 1.3), shutter: 1 / 42, longest: 1.5 };
const SNOW = { box: new Vector3(24, 12, 24), count: 3600, wind: new Vector3(1.5, -1.5, 0.8), shutter: 1 / 70, longest: 0.75 };
const SPLASHES = 520, SPLASH_RANGE = 17;
/** A jump of the camera is not a wind. */
const TOO_FAST = 130;

const AIR = /* glsl */ `
${COVER_GLSL}
uniform sampler2D uLampMap; uniform vec4 uLampAt; uniform vec3 uHazeColour, uHazeSun, uLampFrom, uLampTo; uniform float uLampOn, uNight;
/** Light on something small and clear in the air: the sky, lamps near it, and the player's headlights. */
vec3 airLight(vec3 p, float bright) {
  vec3 c = uHazeColour * bright + uHazeSun * 0.12;
  if (uLampAt.z > 0.0) { vec4 l = textureLod(uLampMap, (p.xz - uLampAt.xy) * uLampAt.zw, 0.0); c += l.rgb * 0.10 / (1.0 + 0.03 * pow(max(p.y - l.a, 0.0), 2.0)); }
  vec3 to = p - uLampFrom; float far = length(to); c += vec3(1.0, 0.95, 0.86) * uLampOn * smoothstep(0.90, 0.985, dot(to / max(far, 0.01), uLampTo)) * 2.4 / (1.0 + far * far * 0.012);
  return c;
}`;

function quads(count: number, seedOf: number): InstancedBufferGeometry {
  const g = new InstancedBufferGeometry(), rnd = mulberry32(seedOf), seed = new Float32Array(count * 4); for (let i = 0; i < seed.length; i++) seed[i] = rnd();
  g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('seed', new InstancedBufferAttribute(seed, 4)); g.instanceCount = count;
  return g;
}
const premultiplied = { side: DoubleSide, transparent: true, depthWrite: false, blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor } as const;
function sheet(g: InstancedBufferGeometry, m: ShaderMaterial, order: number): Mesh { const mesh = new Mesh(g, m); mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.renderOrder = order; return mesh; }

export class Fall {
  readonly group = new Group();
  private readonly own = { uDrift: { value: new Vector3() }, uRush: { value: new Vector3() }, uBox: { value: new Vector3() }, uShutter: { value: 0 }, uLongest: { value: 1 }, uLampFrom: { value: new Vector3() }, uLampTo: { value: new Vector3(0, 0, -1) }, uLampOn: { value: 0 }, uNight: { value: 0 } };
  private readonly kind: typeof RAIN; private readonly at = new Vector3(); private readonly speed = new Vector3(); private started = false;

  constructor(q: QualityProfile) {
    const snow = (mood.snow ?? 0) > 0, kind = snow ? SNOW : RAIN, own = this.own, uniforms = { ...MOOD_UNIFORMS, ...own }; this.kind = kind;
    own.uBox.value.copy(kind.box); own.uShutter.value = kind.shutter; own.uLongest.value = kind.longest; own.uNight.value = mood.night;
    const share = 0.25 + 0.75 * Math.min(1, q.particles);
    this.group.add(sheet(quads(Math.round(kind.count * share), 7), new ShaderMaterial({ ...premultiplied, uniforms, defines: snow ? { FLAKES: 1 } : {}, vertexShader: FALL_VERTEX, fragmentShader: FALL_FRAGMENT }), 7));
    if (!snow) this.group.add(sheet(quads(Math.round(SPLASHES * share), 11), new ShaderMaterial({ ...premultiplied, uniforms, defines: { RANGE: SPLASH_RANGE.toFixed(1) }, vertexShader: SPLASH_VERTEX, fragmentShader: SPLASH_FRAGMENT }), 6));
  }

  update(camera: Camera, time: number, dt: number, cut: boolean, headlight: SpotLight): void {
    const { own, kind, at, speed } = this, e = camera.matrixWorld.elements, x = e[12]!, y = e[13]!, z = e[14]!;
    if (dt > 0 && this.started && !cut) {
      const vx = (x - at.x) / dt, vy = (y - at.y) / dt, vz = (z - at.z) / dt;
      if (Math.hypot(vx, vy, vz) < TOO_FAST) speed.set(damp(speed.x, vx, 14, dt), damp(speed.y, vy, 14, dt), damp(speed.z, vz, 14, dt));
    } else speed.set(0, 0, 0);
    at.set(x, y, z); this.started = true;
    const gust = 0.75 + 0.35 * Math.sin(time * 0.37) + 0.2 * Math.sin(time * 1.13 + 2);
    // Gusts tilt the streaks; the drift itself stays even, or everything in the air would jump together.
    own.uRush.value.set(kind.wind.x * gust - speed.x, kind.wind.y - speed.y, kind.wind.z * gust - speed.z);
    own.uDrift.value.set((time * kind.wind.x) % kind.box.x, (time * kind.wind.y) % kind.box.y, (time * kind.wind.z) % kind.box.z);
    own.uLampFrom.value.copy(headlight.position); own.uLampTo.value.copy(headlight.target.position).sub(headlight.position).normalize(); own.uLampOn.value = 0.25 + 0.75 * mood.night;
  }
  dispose(): void { this.group.removeFromParent(); for (const o of this.group.children as Mesh<InstancedBufferGeometry, ShaderMaterial>[]) { o.geometry.dispose(); o.material.dispose(); } }
}

const FALL_VERTEX = /* glsl */ `
attribute vec4 seed; uniform vec3 uDrift, uRush, uBox; uniform float uShutter, uLongest, uClock; varying vec2 vQ; varying vec4 vC;
${AIR}
void main() {
  vQ = position.xy; vec3 sway = vec3(0.0);
  #ifdef FLAKES
  float t = uClock * (0.7 + seed.w), a = seed.x * 40.0; sway = vec3(sin(t * 1.7 + a), 0.35 * sin(t * 1.1 + a * 2.0), cos(t * 1.3 + a)) * 0.35;
  #endif
  vec3 p = mod(seed.xyz * uBox + uDrift + sway - cameraPosition + uBox * 0.5, uBox) - uBox * 0.5 + cameraPosition;
  vec3 rel = p - cameraPosition; float dist = length(rel), open = openSky(p);
  float seen = smoothstep(0.7, 2.2, dist) * (1.0 - smoothstep(uBox.x * 0.38, uBox.x * 0.5, max(abs(rel.x), abs(rel.z)))) * open;
  vec3 streak = uRush * uShutter; float len = length(streak); streak *= min(1.0, uLongest / max(len, 1e-4)); len = min(len, uLongest);
  vec4 mv = viewMatrix * vec4(p, 1.0); vec3 vs = (viewMatrix * vec4(streak, 0.0)).xyz;
  // Never thinner than a pixel: thin drops fade instead of flickering.
  float pixel = -mv.z / (projectionMatrix[1][1] * 420.0);
  #ifdef FLAKES
  float size = mix(0.014, 0.042, seed.w * seed.w), wide = max(size, pixel);
  vec2 dir = normalize(vs.xy + vec2(1e-4, 1e-3)); mv.xyz += vs * position.y * 0.5; mv.xy += (dir * position.y + vec2(-dir.y, dir.x) * position.x) * wide;
  float faint = pow(min(1.0, size / wide), 1.5) / (1.0 + len * 2.2);
  vC = vec4(airLight(p, 1.7 + 0.8 * uNight), min(1.0, 1.5 * seen * faint));
  #else
  float size = 0.0055 + 0.004 * seed.w, wide = max(size, pixel * 0.8);
  vec2 dir = normalize(vs.xy + vec2(1e-4, 1e-3)); mv.xyz += vs * position.y * 0.5; mv.xy += vec2(-dir.y, dir.x) * position.x * wide;
  vC = vec4(airLight(p, 1.7 + 1.6 * uNight), 0.78 * seen * pow(min(1.0, size / wide), 0.7));
  #endif
  if (seen < 0.01) mv = vec4(0.0, 0.0, 1.0, 1.0);
  gl_Position = projectionMatrix * mv;
}`;
const FALL_FRAGMENT = /* glsl */ `
varying vec2 vQ; varying vec4 vC;
void main() {
  #ifdef FLAKES
  float a = 1.0 - smoothstep(0.25, 1.0, length(vQ));
  #else
  float a = (1.0 - vQ.x * vQ.x) * smoothstep(1.0, 0.2, abs(vQ.y));
  #endif
  a *= vC.a; if (a < 0.004) discard; gl_FragColor = vec4(vC.rgb * a, a * 0.8);
}`;

/** Little crowns where drops land. They find the ground, or whatever stands on it, in the picture from above. */
const SPLASH_VERTEX = /* glsl */ `
attribute vec4 seed; uniform float uClock; varying vec2 vQ; varying vec4 vC; varying float vAge;
${AIR}
float pick(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  float t = uClock * (2.6 + 1.4 * seed.w) + seed.x * 17.0, turn = mod(floor(t), 512.0); vAge = fract(t); vQ = position.xy;
  vec2 q = vec2(pick(seed.xy + turn * 0.137), pick(seed.yz + turn * 0.193)) * 2.0 * RANGE, c = mod(q - cameraPosition.xz + RANGE, 2.0 * RANGE) - RANGE + cameraPosition.xz;
  vec2 uv = (c - uCoverAt.xy) * uCoverAt.zw; float ground = textureLod(uCover, uv, 0.0).r; vec3 p = vec3(c.x, ground + 0.02, c.y);
  float dist = length(p - cameraPosition), seen = (1.0 - smoothstep(RANGE * 0.6, RANGE, dist)) * step(ground, cameraPosition.y + 0.5) * step(-900.0, ground);
  float size = (0.022 + 0.026 * seed.z) * (0.4 + 0.9 * vAge); vec4 mv = viewMatrix * vec4(p, 1.0); mv.xy += vec2(position.x, position.y * 0.5 + 0.5) * size;
  vC = vec4(airLight(p, 1.3 + 1.2 * uNight), 0.55 * seen * (1.0 - vAge)); if (seen < 0.01) mv = vec4(0.0, 0.0, 1.0, 1.0);
  gl_Position = projectionMatrix * mv;
}`;
const SPLASH_FRAGMENT = /* glsl */ `
varying vec2 vQ; varying vec4 vC; varying float vAge;
void main() {
  vec2 p = vec2(vQ.x, vQ.y * 0.5 + 0.5); float bowl = p.y - (0.12 + 0.75 * p.x * p.x * (0.5 + vAge));
  float wall = exp(-bowl * bowl * 90.0) * step(abs(p.x), 0.95), drops = smoothstep(0.16, 0.05, length(vec2(fract(p.x * 2.5 + 0.5) - 0.5, (p.y - 0.35 - 0.45 * vAge - 0.2 * abs(p.x)) * 1.6)));
  float a = clamp(wall * 0.35 + drops, 0.0, 1.0) * vC.a; if (a < 0.01) discard; gl_FragColor = vec4(vC.rgb * a, a * 0.7);
}`;
