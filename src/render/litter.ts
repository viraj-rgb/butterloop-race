import { BufferAttribute, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial } from 'three';
import type { MapId } from '../core/modes.ts';
import { mod } from '../core/math.ts';
import type { Track } from '../core/track.ts';
import { mood, MOOD_UNIFORMS } from './environment.ts';
import type { Stirrer } from './particles.ts';
import { HAZE_GLSL } from './shader-chunks.ts';

type Tint = readonly [number, number, number];
/** What lies about in each place: colours, size in metres, and how leaf-like (1) or paper-like (0) it is. */
const KINDS: Readonly<Record<MapId, { tints: readonly Tint[]; size: number; leaf: number }>> = {
  dragon: { tints: [[0.55, 0.16, 0.04], [0.62, 0.30, 0.06], [0.40, 0.09, 0.03], [0.78, 0.46, 0.50]], size: 0.055, leaf: 1 },
  ring: { tints: [[0.34, 0.24, 0.07], [0.42, 0.30, 0.08], [0.20, 0.20, 0.05], [0.50, 0.16, 0.04]], size: 0.05, leaf: 1 },
  docks: { tints: [[0.60, 0.58, 0.52], [0.42, 0.34, 0.24], [0.30, 0.33, 0.38]], size: 0.09, leaf: 0 },
  mesa: { tints: [[0.44, 0.32, 0.16], [0.52, 0.40, 0.22], [0.30, 0.20, 0.10]], size: 0.06, leaf: 1 },
  arena: { tints: [[0.70, 0.66, 0.58], [0.62, 0.12, 0.06], [0.70, 0.50, 0.10]], size: 0.10, leaf: 0 },
  strip: { tints: [[0.62, 0.60, 0.55], [0.10, 0.10, 0.10], [0.44, 0.36, 0.25]], size: 0.075, leaf: 0 },
};
const F = 12; // x, y, z, vx, vy, vz, turn, turn rate, tilt, ground, seed, in the air
const AHEAD = 95, BEHIND = 22, FALL = 5, DRAG = 2.6;

/** Leaves and scraps lying on the road. They stay put until a car goes by, then its wake picks them up and drags them along. */
export class Litter {
  readonly mesh: Mesh; private readonly p: Float32Array; private readonly n: number; private readonly track: Track; private readonly at: InstancedBufferAttribute; private readonly turn: InstancedBufferAttribute; private started = false;

  constructor(count: number, track: Track) {
    const kind = KINDS[track.def.id], g = new InstancedBufferGeometry(), still = mood.snow ? 0 : mood.wet > 0.5 ? 0.4 : 1; this.n = Math.round(count * still); this.track = track; this.p = new Float32Array(this.n * F);
    const tint = new Float32Array(this.n * 4); for (let i = 0; i < this.n; i++) { tint.set(kind.tints[i % kind.tints.length]!, i * 4); tint[i * 4 + 3] = kind.size * (0.6 + Math.random() * 0.9); }
    // Two halves with a fold between them, so it catches the light as it tumbles.
    g.setAttribute('position', new BufferAttribute(new Float32Array([-1, 0.25, -0.7, 0, 0, -0.8, 0, 0, 0.8, -1, 0.25, 0.7, 1, 0.3, -0.6, 1, 0.3, 0.75]), 3)); g.setIndex([0, 2, 1, 0, 3, 2, 1, 2, 5, 1, 5, 4]);
    this.at = new InstancedBufferAttribute(new Float32Array(this.n * 4), 4).setUsage(DynamicDrawUsage); this.turn = new InstancedBufferAttribute(new Float32Array(this.n * 2), 2).setUsage(DynamicDrawUsage);
    g.setAttribute('aAt', this.at); g.setAttribute('aTurn', this.turn); g.setAttribute('aTint', new InstancedBufferAttribute(tint, 4)); g.instanceCount = this.n;
    const mat = new ShaderMaterial({ side: 2, defines: { LEAF: kind.leaf.toFixed(1) }, uniforms: { ...MOOD_UNIFORMS, fogDensity: MOOD_UNIFORMS.uHazeDensity }, vertexShader: /* glsl */ `
attribute vec4 aAt, aTint; attribute vec2 aTurn; uniform sampler2D uLampMap; uniform vec4 uLampAt; uniform vec3 uSmokeShade, uSmokeLight; varying vec3 vC, vRel; varying vec2 vQ;
${HAZE_GLSL}
void main() {
  float c = cos(aAt.w), s = sin(aAt.w), ct = cos(aTurn.x), st = sin(aTurn.x); vQ = position.xz; mat3 turn = mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c) * mat3(1.0, 0.0, 0.0, 0.0, ct, st, 0.0, -st, ct);
  vec3 n = turn * normalize(vec3(position.x * -0.35, 1.0, 0.0)), p = aAt.xyz + turn * position * aTint.w * smoothstep(0.8, 3.0, distance(aAt.xyz, cameraPosition)); float sun = 0.25 + 0.75 * abs(dot(n, uSunDir));
  vec3 light = uSmokeShade * 0.9 + uSmokeLight * 1.35 * sun; if (uLampAt.z > 0.0) light += textureLod(uLampMap, (aAt.xz - uLampAt.xy) * uLampAt.zw, 0.0).rgb * 0.16;
  vC = aTint.rgb * light; vec4 mv = viewMatrix * vec4(p, 1.0); vRel = mv.xyz * mat3(viewMatrix); gl_Position = projectionMatrix * mv;
}`, fragmentShader: /* glsl */ `uniform float fogDensity; varying vec3 vC, vRel; varying vec2 vQ; ${HAZE_GLSL}
void main() { if (LEAF > 0.5 && abs(vQ.x) > 0.95 * (1.0 - vQ.y * vQ.y * 1.45)) discard; gl_FragColor = vec4(mix(vC * (LEAF > 0.5 ? 0.8 + 0.4 * smoothstep(0.0, 0.12, abs(vQ.x)) : 1.0), hazeColour(normalize(vRel)), hazeAmount(vRel, cameraPosition.y, fogDensity)), 1.0); }` });
    this.mesh = new Mesh(g, mat); this.mesh.frustumCulled = false; this.mesh.matrixAutoUpdate = false; this.mesh.renderOrder = 2; this.mesh.visible = this.n > 0;
  }
  clear(): void { this.started = false; }

  private place(i: number, s: number): void {
    const t = this.track, o = i * F, half = t.sample(t.half, s), side = Math.random() < 0.5 ? -1 : 1, d = Math.random() < 0.7 ? side * half * (0.62 + 0.4 * Math.random()) : (Math.random() * 2 - 1) * half * 0.6, at = t.pointAt(s, d), p = this.p;
    p[o] = at.x; p[o + 1] = at.y + 0.015; p[o + 2] = at.z; p[o + 3] = p[o + 4] = p[o + 5] = 0; p[o + 6] = Math.random() * 6.28; p[o + 7] = 0; p[o + 8] = (Math.random() - 0.5) * 0.3; p[o + 9] = at.y + 0.015; p[o + 10] = Math.random(); p[o + 11] = 0;
  }

  update(dt: number, s: number, forward: { x: number; z: number }, eye: { x: number; z: number }, cars: readonly Stirrer[], floor: (x: number, z: number) => number): void {
    if (this.n === 0) return; const p = this.p, step = Math.min(dt, 0.05), keep = Math.exp(-DRAG * step), length = this.track.length;
    if (!this.started) { for (let i = 0; i < this.n; i++) this.place(i, mod(s - BEHIND + Math.random() * (AHEAD + BEHIND), length)); this.started = true; }
    const A = this.at.array as Float32Array, T = this.turn.array as Float32Array;
    for (let i = 0; i < this.n; i++) {
      const o = i * F, rx = p[o]! - eye.x, rz = p[o + 2]! - eye.z, ahead = rx * forward.x + rz * forward.z;
      if (step > 0 && (ahead < -BEHIND || rx * rx + rz * rz > (AHEAD + 60) ** 2)) this.place(i, mod(s + AHEAD * (0.75 + 0.35 * Math.random()), length));
      for (const c of cars) {
        const dx = p[o]! - c.x, dz = p[o + 2]! - c.z, v = Math.hypot(c.vx, c.vz); if (v < 9 || dx * dx + dz * dz > 42) continue;
        const fx = c.vx / v, fz = c.vz / v, along = dx * fx + dz * fz, aside = dx * -fz + dz * fx; if (along > 2.5 || Math.abs(aside) > c.reach + 0.8 || p[o + 1]! - c.y > 2.6) continue;
        const k = (1 - Math.abs(aside) / (c.reach + 0.8)) * Math.min(1, step * 9), r = p[o + 10]!;
        p[o + 3]! += (c.vx * (0.35 + 0.35 * r) - p[o + 3]!) * k + -fz * Math.sign(aside) * 2.4 * k * v * 0.05; p[o + 5]! += (c.vz * (0.35 + 0.35 * r) - p[o + 5]!) * k + fx * Math.sign(aside) * 2.4 * k * v * 0.05;
        p[o + 4]! += (1.5 + 4 * r) * k * v * 0.09; p[o + 7] = (r - 0.5) * 26; p[o + 11] = 1;
      }
      if (p[o + 11]! > 0 && step > 0) {
        const wobble = Math.sin(p[o + 6]! * 1.7 + p[o + 10]! * 9) * 2.2; p[o + 3] = p[o + 3]! * keep + wobble * step; p[o + 5] = p[o + 5]! * keep + wobble * step * 0.7; p[o + 4] = p[o + 4]! * keep - FALL * step;
        p[o]! += p[o + 3]! * step; p[o + 1]! += p[o + 4]! * step; p[o + 2]! += p[o + 5]! * step; p[o + 6]! += p[o + 7]! * step; p[o + 8]! += p[o + 7]! * 0.8 * step;
        const ground = floor(p[o]!, p[o + 2]!) + 0.015; if (p[o + 1]! < ground) { p[o + 1] = ground; p[o + 4] = 0; p[o + 3]! *= 0.6; p[o + 5]! *= 0.6; p[o + 8]! *= 0.4; p[o + 7]! *= 0.4; if (Math.hypot(p[o + 3]!, p[o + 5]!) < 0.4) { p[o + 11] = 0; p[o + 8] = 0; } }
      }
      const q = i * 4; A[q] = p[o]!; A[q + 1] = p[o + 1]!; A[q + 2] = p[o + 2]!; A[q + 3] = p[o + 6]!; T[i * 2] = p[o + 8]!;
    }
    this.at.needsUpdate = this.turn.needsUpdate = true;
  }
}
