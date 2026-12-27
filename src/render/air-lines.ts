import { AddEquation, BufferAttribute, CustomBlending, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial, Vector3 } from 'three';
import { mulberry32 } from '../core/math.ts';
import { MOOD_UNIFORMS } from './environment.ts';
import { HAZE_GLSL } from './shader-chunks.ts';

const SEGMENTS = 9;

/** The hole in the air behind a car, shown by the dust and damp that race through it: thin, faint threads that stream straight back from its tail. */
export class AirLines {
  readonly mesh: Mesh; private readonly mat: ShaderMaterial; private strength = 0;
  private readonly own = { uFrom: { value: new Vector3() }, uTo: { value: new Vector3() }, uSize: { value: new Vector3() }, uRun: { value: 0 }, uK: { value: 0 }, uMess: { value: 0 } };

  constructor(count: number) {
    const g = new InstancedBufferGeometry(), verts: number[] = [], index: number[] = [], rnd = mulberry32(5), seed = new Float32Array(count * 4); for (let i = 0; i < seed.length; i++) seed[i] = rnd();
    for (let i = 0; i <= SEGMENTS; i++) { verts.push(-1, i / SEGMENTS, 0, 1, i / SEGMENTS, 0); if (i < SEGMENTS) { const a = i * 2; index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
    g.setAttribute('position', new BufferAttribute(new Float32Array(verts), 3)); g.setIndex(index); g.setAttribute('seed', new InstancedBufferAttribute(seed, 4)); g.instanceCount = count;
    this.mat = new ShaderMaterial({ transparent: true, depthWrite: false, side: 2, blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, uniforms: { ...MOOD_UNIFORMS, ...this.own }, vertexShader: /* glsl */ `
attribute vec4 seed; uniform vec3 uFrom, uTo, uSize, uSmokeShade, uSmokeLight; uniform float uRun, uK, uMess; varying vec3 vC; varying vec2 vA;
${HAZE_GLSL}
vec3 path(float u) {
  // Threads leave round the edge of the tail, close in a little behind it, and waver more the messier the air is.
  vec3 along = uTo - uFrom; float far = length(along); vec3 f = along / max(far, 0.1), r = normalize(cross(f, vec3(0.0, 1.0, 0.0)) + vec3(1e-4, 0.0, 0.0));
  float a = seed.x * 3.3 - 0.08, k = mix(1.0, 0.86, smoothstep(0.0, 0.4, u)) * (0.80 + 0.4 * seed.z), curl = (0.02 + 0.05 * uMess) * u;
  float w = uRun * 0.35 + seed.w * 40.0; vec2 q = vec2(cos(a) * uSize.x, sin(a) * uSize.y) * k + vec2(sin(w + u * far * 0.24), cos(w * 1.2 + u * far * 0.2)) * curl;
  return uFrom + along * u + r * q.x + vec3(0.0, max(0.06, q.y + 0.1), 0.0);
}
void main() {
  float far = max(2.0, length(uTo - uFrom)), head = fract(seed.w + uRun * (0.7 + 0.6 * seed.y) / far), span = (3.0 + 6.0 * seed.z) / far, u = head - span * position.y;
  vec3 p = path(u), t = path(u + 0.02) - p; vec4 mv = viewMatrix * vec4(p, 1.0); vec3 vt = (viewMatrix * vec4(t, 0.0)).xyz; vec2 dir = normalize(vec2(-vt.y, vt.x) + vec2(1e-5, 0.0));
  float wide = 0.018 + 0.030 * seed.x, pixel = -mv.z / (projectionMatrix[1][1] * 460.0), drawn = max(wide, pixel); mv.xy += dir * position.x * drawn;
  float ends = smoothstep(0.0, 0.08, u) * (1.0 - smoothstep(0.55, 0.97, u)); vA = vec2(position.x, uK * ends * sin(3.14159 * position.y) * (0.45 + 0.55 * seed.y) * min(1.0, wide / drawn * 1.6) * smoothstep(1.2, 3.0, -mv.z));
  vec3 rel = normalize(mv.xyz * mat3(viewMatrix)); vC = (uSmokeShade + uSmokeLight * (0.6 + 1.2 * pow(max(dot(rel, uSunDir), 0.0), 3.0)) + uHazeColour * 0.4); gl_Position = projectionMatrix * mv;
}`, fragmentShader: 'varying vec3 vC; varying vec2 vA; void main() { float x = 1.0 - vA.x * vA.x, a = x * x * vA.y; if (a < 0.003) discard; gl_FragColor = vec4(vC * a, a * 0.7); }' });
    this.mesh = new Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 9; this.mesh.matrixAutoUpdate = false; this.mesh.visible = false;
  }

  /** `from` is the tail of the car ahead on the ground, `to` where its hole ends: straight behind it, by the nose of the car in the tow. */
  update(dt: number, want: number, mess: number, speed: number, from: Vector3 | null, to: Vector3, halfWidth: number, height: number): void {
    this.strength += ((from ? want : 0) - this.strength) * Math.min(1, dt * 4); const o = this.own;
    if (from) { o.uFrom.value.copy(from); o.uTo.value.copy(to); o.uSize.value.set(halfWidth, height, 1); }
    o.uRun.value = (o.uRun.value + dt * speed * 0.55) % 5000; o.uK.value = this.strength * 0.27; o.uMess.value = mess; this.mesh.visible = this.strength > 0.03;
  }
  clear(): void { this.strength = 0; this.mesh.visible = false; }
}
