import { AdditiveBlending, Color, CylinderGeometry, InstancedBufferAttribute, InstancedMesh, Matrix4, PlaneGeometry, ShaderMaterial } from 'three';
import type { Lamp, LightField } from '../light-field.ts';
import { mood, MOOD_UNIFORMS } from '../environment.ts';
import { HAZE_GLSL } from '../shader-chunks.ts';
import type { Kit } from '../kit.ts';
import { pose, type Chunks } from './docks-chunks.ts';
import type { Post } from './docks-plan.ts';

/** Night lighting shared by the docks: lamp posts, the light they bake, halos and faint beams. */

/** Share of the lamps' light at this hour. By day they are off, and so is everything they would light. */
const LIT = (): number => mood.lamps ?? 1;
const HAZE_UNIFORMS = () => ({ ...MOOD_UNIFORMS, fogDensity: MOOD_UNIFORMS.uHazeDensity });

/** Camera-facing soft halos, one draw for all of them. */
export class Halos {
  /** `loose` is how Raven Field was made: a glow close by slides off its lamp towards the edge of the picture. */
  constructor(private readonly loose = false) {}
  private readonly list: { x: number; y: number; z: number; size: number; c: Color }[] = [];
  add(x: number, y: number, z: number, size: number, colour: string, gain = 1): void { if (LIT() > 0.04) this.list.push({ x, y, z, size: size * (1 + 1.7 * (mood.fog ?? 0)), c: new Color(colour).multiplyScalar(gain * LIT()) }); }
  get count(): number { return this.list.length; }
  build(): InstancedMesh {
    const mat = new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: HAZE_UNIFORMS(),
      vertexShader: /* glsl */ `attribute vec3 aTint; varying vec2 vUv; varying vec3 vTint; varying vec3 vRel;
void main() { vUv = uv * 2.0 - 1.0; vTint = aTint; vec3 c = instanceMatrix[3].xyz; float k = length(instanceMatrix[0].xyz);
  vec4 view = viewMatrix * vec4(c, 1.0); float d = -view.z;
  // Keep a minimum size on screen so far lamps still read as points, and fade the very near ones.
  float grow = max(1.0, d * 0.0035 / k); ${this.loose ? 'view.z += k * 0.6;' : 'view.xyz *= max(1.0 - k * 0.6 / max(d, 0.01), 0.05);'} view.xy += position.xy * k * grow; vRel = c - cameraPosition;
  vTint *= smoothstep(1.5, 5.0, d) / grow; gl_Position = projectionMatrix * view; }`,
      fragmentShader: /* glsl */ `uniform float fogDensity; varying vec2 vUv; varying vec3 vTint; varying vec3 vRel; ${HAZE_GLSL}
void main() { float r2 = dot(vUv, vUv); if (r2 > 1.0) discard; float a = exp(-r2 * 7.0) * 0.9 + exp(-r2 * 60.0) * 1.6;
  a *= 1.0 - hazeAmount(vRel, cameraPosition.y, fogDensity) * 0.7; gl_FragColor = vec4(vTint * a, 1.0); }`,
    });
    const n = Math.max(1, this.list.length), mesh = new InstancedMesh(new PlaneGeometry(1, 1), mat, n), tint = new Float32Array(n * 3), m = new Matrix4();
    this.list.forEach((h, i) => { mesh.setMatrixAt(i, m.makeScale(h.size, h.size, h.size).setPosition(h.x, h.y, h.z)); tint.set([h.c.r, h.c.g, h.c.b], i * 3); });
    mesh.geometry.setAttribute('aTint', new InstancedBufferAttribute(tint, 3)); mesh.count = this.list.length;
    mesh.computeBoundingSphere(); mesh.matrixAutoUpdate = false; mesh.frustumCulled = false; mesh.renderOrder = 5;
    return mesh;
  }
}

/** Faint downward cones of light through the damp air. */
export class Beams {
  private readonly list: { x: number; y: number; z: number; h: number; r: number; c: Color }[] = [];
  add(x: number, y: number, z: number, h: number, r: number, colour: string, gain = 1): void { if (LIT() > 0.04) this.list.push({ x, y, z, h, r, c: new Color(colour).multiplyScalar(gain * LIT() * (1 + 1.6 * (mood.fog ?? 0))) }); }
  build(): InstancedMesh {
    const geo = new CylinderGeometry(0.05, 1, 1, 18, 1, true).translate(0, -0.5, 0);
    const mat = new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending, side: 2, uniforms: HAZE_UNIFORMS(),
      vertexShader: /* glsl */ `attribute vec3 aTint; varying float vDown; varying vec3 vTint; varying vec3 vN; varying vec3 vW;
void main() { vDown = -position.y; vTint = aTint; vec4 w = instanceMatrix * vec4(position, 1.0); w = modelMatrix * w; vW = w.xyz; vN = normalize(mat3(instanceMatrix) * vec3(position.x, 0.0, position.z)); gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: /* glsl */ `uniform float fogDensity; varying float vDown; varying vec3 vTint; varying vec3 vN; varying vec3 vW; ${HAZE_GLSL}
void main() { vec3 V = normalize(cameraPosition - vW); float edge = pow(1.0 - min(abs(dot(normalize(vN + 1e-5), V)), 1.0), 1.6); float side = 1.0 - edge;
  float a = pow(clamp(1.0 - vDown, 0.0, 1.0), 1.5) / (1.0 + 7.0 * vDown * vDown) * pow(max(side, 0.0), 3.0) * 0.075 * smoothstep(0.0, 0.10, vDown);
  a *= smoothstep(2.0, 9.0, length(cameraPosition - vW)); a *= 1.0 - hazeAmount(vW - cameraPosition, cameraPosition.y, fogDensity);
  gl_FragColor = vec4(vTint * a, 1.0); }`,
    });
    const n = Math.max(1, this.list.length), mesh = new InstancedMesh(geo, mat, n), tint = new Float32Array(n * 3), m = new Matrix4();
    this.list.forEach((b, i) => { mesh.setMatrixAt(i, m.makeScale(b.r, b.h, b.r).setPosition(b.x, b.y, b.z)); tint.set([b.c.r, b.c.g, b.c.b], i * 3); });
    mesh.geometry.setAttribute('aTint', new InstancedBufferAttribute(tint, 3)); mesh.count = this.list.length;
    mesh.computeBoundingSphere(); mesh.matrixAutoUpdate = false; mesh.frustumCulled = false; mesh.renderOrder = 4;
    return mesh;
  }
}

export const LAMP_COLOURS = { sodium: '#ffa64a', led: '#d6e6ff', neon: '#ffc9e8' } as const;
const LAMP_POWER = { sodium: [1.0, 0.6, 0.27], led: [0.78, 0.86, 1.0], neon: [1.0, 0.72, 0.86] } as const;

/** Adds one baked light. Power is roughly what a road lamp needs to make a visible pool. */
export function lamp(field: LightField, x: number, y: number, z: number, kind: keyof typeof LAMP_POWER | string, power = 9, range = 24, cone?: number): void {
  power *= LIT(); if (power < 0.05) return;
  const c = kind in LAMP_POWER ? LAMP_POWER[kind as keyof typeof LAMP_POWER] : (() => { const k = new Color(kind); return [k.r, k.g, k.b] as const; })();
  const l: Lamp = { x, y, z, r: c[0] * power, g: c[1] * power, b: c[2] * power, range, ...(cone === undefined ? {} : { cone }) };
  field.add(l);
}

/** Street lamp facing the road: a tall pole, an arm over the barrier and a lit head. */
function streetLamp(kit: Kit, kind: Post['kind'], tall: number, reach: number): void {
  const m = kit.get('metal').colour(kind === 'neon' ? '#3a3c42' : '#7d848b');
  m.cylinder(0, 0, 0, 0.13, 0.09, tall, 8).cylinder(0, 0, 0, 0.22, 0.2, 0.5, 8).bar([0, tall - 0.2, 0], [-reach, tall + 0.25, 0], 0.06, 5);
  kit.get('concrete').colour('#8f8c86').cylinder(0, -0.4, 0, 0.32, 0.3, 0.45, 8);
  const head = kit.get('paint').colour('#2c2e33'), glow = kit.get('glow');
  if (kind === 'led') { head.box(-reach - 0.1, tall + 0.18, 0, 1.1, 0.14, 0.42); glow.colour(LAMP_COLOURS.led, 2.6).box(-reach - 0.1, tall + 0.1, 0, 0.95, 0.03, 0.32); }
  else { head.box(-reach - 0.2, tall + 0.14, 0, 0.9, 0.24, 0.36); glow.colour(LAMP_COLOURS[kind], 3.0).box(-reach - 0.2, tall + 0.0, 0, 0.7, 0.06, 0.26); }
}

/** Posts, their baked light, halos and beams. Posts face the road: local -x points at it. */
export function buildPosts(chunks: Chunks, posts: readonly Post[], field: LightField, halos: Halos, beams: Beams): void {
  for (const p of posts) {
    const tall = p.kind === 'neon' ? 6.5 : 10.5, reach = p.kind === 'neon' ? 1.2 : 2.4, yaw = p.yaw + (p.side > 0 ? 0 : Math.PI);
    chunks.at(pose(p.x, p.y, p.z, yaw), (kit) => streetLamp(kit, p.kind, tall, reach));
    // Head position in the world: local (-reach, tall) turned by yaw.
    const hx = p.x - Math.cos(yaw) * (reach + 0.2), hz = p.z + Math.sin(yaw) * (reach + 0.2), hy = p.y + tall;
    lamp(field, hx, hy, hz, p.kind, p.kind === 'neon' ? 5 : p.kind === 'led' ? 15 : 12, p.kind === 'neon' ? 16 : p.kind === 'led' ? 34 : 28, 0.08);
    halos.add(hx, hy - 0.05, hz, p.kind === 'neon' ? 1.6 : 2.4, LAMP_COLOURS[p.kind], p.kind === 'led' ? 0.55 : 0.7);
    beams.add(hx, hy - 0.1, hz, tall - 0.2, tall * 0.62, LAMP_COLOURS[p.kind], 0.8);
  }
}
