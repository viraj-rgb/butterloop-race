import { AddEquation, BufferAttribute, BufferGeometry, CustomBlending, DynamicDrawUsage, Mesh, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial } from 'three';
import { MOOD_UNIFORMS } from './environment.ts';
import { HAZE_GLSL } from './shader-chunks.ts';

/** Trails at once, points in each, seconds a point lasts, and the time between two points. */
const TRAILS = 16, POINTS = 22, LIFE = 0.42, EVERY = LIFE / (POINTS - 2);

/** Cords of fog that spin off the tips of a wing when it works hard: air squeezed until its water shows. */
export class Vapour {
  readonly mesh: Mesh;
  private readonly at = new Float32Array(TRAILS * POINTS * 5); // x, y, z, strength, age
  private readonly due = new Float32Array(TRAILS); private readonly used = new Uint8Array(TRAILS); private readonly live = new Uint8Array(TRAILS);
  private readonly pos: BufferAttribute; private readonly dir: BufferAttribute; private readonly info: BufferAttribute; private readonly mat: ShaderMaterial;

  constructor() {
    const g = new BufferGeometry(), n = TRAILS * POINTS * 2, index: number[] = [];
    for (let t = 0; t < TRAILS; t++) for (let i = 0; i < POINTS - 1; i++) { const a = (t * POINTS + i) * 2; index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    this.pos = new BufferAttribute(new Float32Array(n * 3), 3).setUsage(DynamicDrawUsage); this.dir = new BufferAttribute(new Float32Array(n * 3), 3).setUsage(DynamicDrawUsage); this.info = new BufferAttribute(new Float32Array(n * 3), 3).setUsage(DynamicDrawUsage);
    g.setAttribute('position', this.pos); g.setAttribute('along', this.dir); g.setAttribute('info', this.info); g.setIndex(index);
    this.mat = new ShaderMaterial({ transparent: true, depthWrite: false, side: 2, blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, uniforms: { ...MOOD_UNIFORMS, fogDensity: MOOD_UNIFORMS.uHazeDensity }, vertexShader: /* glsl */ `
attribute vec3 along, info; uniform vec3 uSmokeShade, uSmokeLight; uniform float fogDensity; varying vec2 vI; varying vec3 vC; varying float vRun;
${HAZE_GLSL}
void main() {
  vec4 mv = viewMatrix * vec4(position, 1.0); vec3 t = (viewMatrix * vec4(along, 0.0)).xyz; vec2 dir = normalize(vec2(-t.y, t.x) + vec2(1e-5, 0.0));
  float age = info.z, wide = 0.012 + 0.075 * sqrt(age), pixel = -mv.z / (projectionMatrix[1][1] * 520.0), drawn = max(wide, pixel); mv.xy += dir * info.x * drawn;
  vI = vec2(info.x, info.y * (1.0 - age) * (1.0 - age) * smoothstep(0.0, 0.06, age) * wide / drawn * smoothstep(0.8, 2.5, -mv.z)); vRun = age * 30.0;
  vec3 rel = mv.xyz * mat3(viewMatrix), look = normalize(rel); vC = mix(uSmokeShade + uSmokeLight * (0.7 + 1.6 * pow(max(dot(look, uSunDir), 0.0), 4.0)), hazeColour(look), hazeAmount(rel, cameraPosition.y, fogDensity));
  gl_Position = projectionMatrix * mv;
}`, fragmentShader: 'varying vec2 vI; varying vec3 vC; varying float vRun; void main() { float x = 1.0 - vI.x * vI.x, a = x * x * vI.y * (0.78 + 0.22 * sin(vRun * 2.7 + sin(vRun) * 1.5)); if (a < 0.004) discard; gl_FragColor = vec4(vC * a, a * 0.8); }' });
    this.mesh = new Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 9; this.mesh.matrixAutoUpdate = false; this.mesh.visible = false;
  }

  /** Where one wing tip is now. Call for every tip on every frame it may trail; `slot` stays the same for that tip. */
  tip(slot: number, x: number, y: number, z: number, strength: number, dt: number): void {
    if (slot >= TRAILS) return; const base = slot * POINTS * 5, a = this.at;
    if (!this.live[slot]) { if (strength < 0.03) return; for (let i = 0; i < POINTS; i++) this.put(base + i * 5, x, y, z, 0); this.live[slot] = 1; this.due[slot] = 0; }
    this.used[slot] = 1;
    for (let i = 0; i < POINTS; i++) a[base + i * 5 + 4]! += dt / LIFE;
    this.due[slot]! += dt;
    if (this.due[slot]! >= EVERY) { this.due[slot] = this.due[slot]! % EVERY; a.copyWithin(base + 5, base, base + (POINTS - 1) * 5); }
    this.put(base, x, y, z, strength);
    if (strength < 0.01) { let any = 0; for (let i = 1; i < POINTS; i++) if (a[base + i * 5 + 4]! < 1) any = Math.max(any, a[base + i * 5 + 3]!); if (any < 0.02) this.live[slot] = 0; }
  }
  private put(o: number, x: number, y: number, z: number, strength: number): void { const a = this.at; a[o] = x; a[o + 1] = y; a[o + 2] = z; a[o + 3] = strength; a[o + 4] = 0; }

  clear(): void { this.live.fill(0); this.mesh.visible = false; }

  /** After the tips of this frame. */
  flush(): void {
    const a = this.at, P = this.pos.array as Float32Array, D = this.dir.array as Float32Array, I = this.info.array as Float32Array; let any = false;
    for (let t = 0; t < TRAILS; t++) {
      const on = this.live[t] === 1 && this.used[t] === 1; if (!on) this.live[t] = 0; any ||= on; this.used[t] = 0;
      for (let i = 0; i < POINTS; i++) {
        const o = (t * POINTS + i) * 5, before = (t * POINTS + Math.max(0, i - 1)) * 5, after = (t * POINTS + Math.min(POINTS - 1, i + 1)) * 5, v = (t * POINTS + i) * 6;
        for (let k = 0; k < 2; k++) { const q = v + k * 3; P[q] = a[o]!; P[q + 1] = a[o + 1]!; P[q + 2] = a[o + 2]!; D[q] = a[after]! - a[before]!; D[q + 1] = a[after + 1]! - a[before + 1]!; D[q + 2] = a[after + 2]! - a[before + 2]!; I[q] = k * 2 - 1; I[q + 1] = on ? a[o + 3]! : 0; I[q + 2] = Math.min(1, a[o + 4]!); }
      }
    }
    this.mesh.visible = any; if (any) for (const b of [this.pos, this.dir, this.info]) b.needsUpdate = true;
  }
}
