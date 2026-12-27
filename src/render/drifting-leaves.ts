import { BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial, Vector3, Vector4 } from 'three';
import { mood, MOOD_UNIFORMS } from './environment.ts';
import { HAZE_GLSL } from './shader-chunks.ts';
import type { MapId } from '../core/modes.ts';
import type { ZoneName } from '../core/track.ts';
import { damp } from '../core/math.ts';

/** Petals, leaves and motes in the air where nothing special grows. */
const MOTES: Readonly<Record<MapId, readonly [number, number, number]>> = { dragon: [0.03, 0.03, 0.22], ring: [0.03, 0, 0.1], docks: [0, 0, 0.06], mesa: [0, 0, 0.6], arena: [0, 0, 0.7], strip: [0, 0, 0.35] };

/** Places that were made for the night: their motes are already right for it. */
const NIGHT_BORN: ReadonlySet<MapId> = new Set<MapId>(['docks', 'arena', 'strip']);

/** Petals under the cherries, leaves under the maples, and motes of light elsewhere. Wraps around the camera. */
export class DriftingLeaves {
  readonly mesh: Mesh; private readonly mat: ShaderMaterial; private mix = [0, 0, 1] as [number, number, number];
  private readonly map: MapId;
  private readonly idle: readonly [number, number, number];
  constructor(count: number, map: MapId) {
    this.idle = MOTES[map]; this.map = map;
    const g = new InstancedBufferGeometry(), seed = new Float32Array(count * 4); for (let i = 0; i < seed.length; i++) seed[i] = Math.random();
    g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('seed', new InstancedBufferAttribute(seed, 4)); g.instanceCount = count;
    this.mat = new ShaderMaterial({ side: 2, transparent: true, depthWrite: false, uniforms: { ...MOOD_UNIFORMS, uTime: { value: 0 }, uMix: { value: new Vector3(0, 0, 1) }, uCar: { value: new Vector4() }, uGround: { value: 0 }, uLight: { value: mood.night > 0.8 && !NIGHT_BORN.has(map) ? 0.16 : 1 }, fogDensity: MOOD_UNIFORMS.uHazeDensity },
      vertexShader: /* glsl */ `attribute vec4 seed; uniform float uTime, uGround, uLight; uniform vec3 uMix, uSunDir; uniform vec4 uCar; varying vec2 vQ; varying vec3 vC; varying float vA, vKind; varying vec3 vRel;
void main() {
  float total = uMix.x + uMix.y + uMix.z; float pick = seed.w * max(total, 0.001);
  float kind = pick < uMix.x ? 0.0 : pick < uMix.x + uMix.y ? 1.0 : 2.0; vKind = kind;
  float fall = kind > 1.5 ? 0.12 : 0.85 + seed.y * 0.6; vec3 box = vec3(44.0, 11.0, 44.0);
  vec3 p = seed.xyz * box + vec3(uTime * (1.2 + seed.x) + sin(uTime * 0.9 + seed.z * 20.0) * 0.8, -uTime * fall, uTime * 0.7 + cos(uTime * 1.1 + seed.x * 20.0) * 0.8);
  vec3 c = vec3(cameraPosition.x, uGround + 5.2, cameraPosition.z); p = mod(p - c + box * 0.5, box) - box * 0.5 + c;
  // The slipstream of the car scatters whatever it passes through.
  vec3 away = p - uCar.xyz; float near = exp(-dot(away, away) * 0.07) * uCar.w; p += normalize(away + vec3(0.0, 0.6, 0.0)) * near * 2.4;
  float size = (kind < 0.5 ? 0.045 : kind < 1.5 ? 0.075 : 0.013) * (0.7 + seed.x * 0.6);
  float a = uTime * (2.0 + seed.y * 3.0) + seed.z * 40.0; vec3 ax = normalize(seed.xyz - 0.5 + 0.01); vec3 u = normalize(cross(ax, vec3(0.31, 0.87, 0.21))), w = cross(ax, u);
  vec3 r1 = u * cos(a) + w * sin(a); vec3 off = (r1 * position.x * (kind < 0.5 ? 0.72 : 1.0) + ax * position.y) * size;
  vec4 mv; if (kind > 1.5) { mv = viewMatrix * vec4(p, 1.0); mv.xy += position.xy * size; } else mv = viewMatrix * vec4(p + off, 1.0);
  float d = length(p - cameraPosition); vA = smoothstep(1.6, 4.2, d) * (1.0 - smoothstep(17.0, 22.0, d)) * smoothstep(0.0, 0.25, p.y - uGround + 0.3) * min(1.0, total);
  vec3 n = normalize(cross(r1, ax)); float sun = 0.35 + 0.65 * abs(dot(n, uSunDir));
  vC = kind < 0.5 ? mix(vec3(1.0, 0.62, 0.70), vec3(1.0, 0.80, 0.82), seed.x) * sun * 1.25 : kind < 1.5 ? mix(vec3(0.75, 0.08, 0.02), vec3(1.0, 0.36, 0.05), seed.x * seed.x) * sun * 1.3 : vec3(1.6, 1.15, 0.6);
  vC *= uLight;
  vQ = position.xy; vRel = mv.xyz * mat3(viewMatrix); gl_Position = projectionMatrix * mv;
}`,
      fragmentShader: /* glsl */ `uniform float fogDensity; varying vec2 vQ; varying vec3 vC; varying float vA, vKind; varying vec3 vRel; ${HAZE_GLSL}
void main() {
  float a; if (vKind < 0.5) { float w = sqrt(max(0.0, 1.0 - vQ.y * vQ.y)) * (0.72 + 0.25 * vQ.y); a = step(abs(vQ.x), w) * step(vQ.y, 0.86 + abs(vQ.x) * 0.5); }
  else if (vKind < 1.5) { float t = atan(vQ.x, vQ.y + 0.25), r = length(vQ + vec2(0.0, 0.25)); a = step(r, 0.42 + 0.62 * pow(abs(cos(t * 2.5)), 1.6) * (0.65 + 0.35 * cos(t))); }
  else a = pow(max(0.0, 1.0 - length(vQ)), 1.5) * 0.4;
  if (a * vA < 0.02) discard; gl_FragColor = vec4(vC, a * vA);
}` });
    this.mesh = new Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 7; this.mesh.matrixAutoUpdate = false;
  }
  update(time: number, dt: number, zone: ZoneName, ground: number, car: { x: number; y: number; z: number; speed: number }, amount: number): void {
    const want = zone === 'sakura' ? [1, 0, 0.12] : zone === 'maples' || zone === 'shrine' ? [0, 0.62, 0.15] : zone === 'bridge' ? [0, 0.3, 0.2] : zone === 'village' ? [0.22, 0.06, 0.16] : zone === 'tunnel' ? [0, 0, 0.05] : this.idle;
    const still = mood.rain || mood.snow ? 0 : mood.night > 0.8 && !NIGHT_BORN.has(this.map) ? 0.6 : 1;
    this.mix = this.mix.map((v, i) => damp(v, want[i]! * amount * still, 1.6, dt)) as [number, number, number];
    const u = this.mat.uniforms; u.uTime!.value = time % 3600; (u.uMix!.value as Vector3).set(...this.mix); (u.uCar!.value as Vector4).set(car.x, car.y + 0.5, car.z, Math.min(1, Math.abs(car.speed) / 30)); u.uGround!.value = ground;
  }
}
