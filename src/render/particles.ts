import { AddEquation, BufferAttribute, CustomBlending, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial, type SpotLight, type Texture, Vector3 } from 'three';
import { mood, MOOD_UNIFORMS } from './environment.ts';
import { HAZE_GLSL, NOISE_GLSL } from './shader-chunks.ts';

/** Smoke is dense and curled, dust and mist are torn; mist lets light through. */
export const enum Look { Smoke = 0, Spark = 1, Flame = 2, Debris = 3, Dust = 4, Mist = 5 }
export interface Spawn { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; size: number; grow: number; r: number; g: number; b: number; a: number; look: Look; drag: number; gravity: number; /** Height of the ground below, for clouds that rest on it. Left out: where it starts. */ ground?: number }
/** A car on its way through the clouds. */
export interface Stirrer { x: number; y: number; z: number; vx: number; vz: number; reach: number }

const F = 20; // floats per particle on the CPU side
const isCloud = (look: number): boolean => look === Look.Smoke || look >= Look.Dust;
/** A cloud grows fast at first and then slows down: size gained after `t` seconds, for a growth of 1 m/s at the start. */
const growth = (t: number): number => t / (1 + 0.55 * t);
/** Clouds are looked up again on the ground every so many frames. */
const GROUND_EVERY = 6;
const DEPTH_BINS = 512, DEPTH_RANGE = 160;
/** An eight-sided card: a fifth less to fill than a square, and a puff never reaches the corners. */
const E = Math.SQRT2 - 1, CARD = new Float32Array([-1, -E, 0, -E, -1, 0, E, -1, 0, 1, -E, 0, 1, E, 0, E, 1, 0, -E, 1, 0, -1, E, 0]), CARD_INDEX = [0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5, 0, 5, 6, 0, 6, 7];

const VERTEX = /* glsl */ `
attribute vec4 aPos, aCol, aVel, aMore; uniform sampler2D uLampMap; uniform vec4 uLampAt; uniform vec3 uLampFrom, uLampTo; uniform vec3 uEyeSpeed; uniform float uLampOn, uOwn, uLow, fogDensity;
varying vec2 vQ; varying vec4 vC, vMore; varying float vLook, vSeed, vRise; varying vec3 vSun, vUp, vGlow; varying vec4 vHaze;
${HAZE_GLSL}
void main() {
  float look = floor(aVel.w); vLook = look; vSeed = fract(aVel.w) * 10.0; vC = aCol; vQ = position.xy; vMore = vec4(1.0, aMore.y, 0.0, 0.0); vSun = vUp = vec3(0.0, 0.0, 1.0); vGlow = vec3(0.0); vRise = 0.0;
  vec4 mv = viewMatrix * vec4(aPos.xyz, 1.0); float size = aPos.w;
  if (look == 1.0) { // A streak as long as the shutter sees it, so by its speed past the camera; never thinner than a pixel.
    vec3 v = (viewMatrix * vec4(aVel.xyz - uEyeSpeed, 0.0)).xyz * 0.008; float pixel = -mv.z / (projectionMatrix[1][1] * 460.0), wide = max(size * 0.6, pixel); vC.a *= min(1.0, size * 0.6 / wide * 1.5);
    vec2 dir = normalize(v.xy + 1e-4); mv.xyz += v * position.y; mv.xy += dir * position.y * size + vec2(-dir.y, dir.x) * position.x * wide; }
  else {
    float a = look == 2.0 || look == 3.0 ? vSeed * 6.28 : aMore.z, c = cos(a), s = sin(a); mat2 turn = mat2(c, s, -s, c); float low = look == 4.0 ? uLow : 0.0; mv.xy += turn * position.xy * size * vec2(1.0, 1.0 - 0.42 * low);
    if (look != 2.0 && look != 3.0) {
      // The sun and the sky, seen from the card: that says which of its six sides they light.
      vec3 sun = (viewMatrix * vec4(uSunDir, 0.0)).xyz, up = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz; vSun = vec3(sun.xy * turn, sun.z); vUp = vec3(up.xy * turn, up.z);
      float tile = floor(vSeed * 0.8) + (look == 0.0 ? 0.0 : 8.0); vMore.zw = vec2(mod(tile, 4.0), 3.0 - floor(tile * 0.25));
      // Thinner between the camera and your own car, so you can always see to drive.
      vC.a *= smoothstep(0.35 * size + 0.5, 1.3 * size + 1.8, -mv.z) * mix(0.42 - 0.2 * low, 1.0, smoothstep(0.5, 1.15 + 0.4 * low, -mv.z / uOwn)); vRise = low;
      if (uLampAt.z > 0.0) { vec4 l = textureLod(uLampMap, (aPos.xz - uLampAt.xy) * uLampAt.zw, 0.0); vGlow = l.rgb * 0.16 / (1.0 + 0.03 * pow(max(aPos.y - l.a, 0.0), 2.0)); }
      vec3 to = aPos.xyz - uLampFrom; float far = length(to); vGlow += vec3(1.0, 0.95, 0.86) * uLampOn * smoothstep(0.88, 0.985, dot(to / max(far, 0.01), uLampTo)) * 1.5 / (1.0 + far * far * 0.012);
    }
  }
  vec3 rel = mv.xyz * mat3(viewMatrix);
  float above = cameraPosition.y + rel.y - aMore.x; vMore.x = above / (0.10 + 0.30 * size); // how far above the ground, in terms of its own softness
  vRise *= above;
  vHaze = vec4(hazeColour(normalize(rel)), hazeAmount(rel, cameraPosition.y, fogDensity)); gl_Position = projectionMatrix * mv;
}`;
const FRAGMENT = /* glsl */ `
uniform sampler2D tPuff; uniform float uIndoor; uniform vec3 uSmokeShade, uSmokeLight; uniform vec4 uFlash;
varying vec2 vQ; varying vec4 vC, vMore; varying float vLook, vSeed, vRise; varying vec3 vSun, vUp, vGlow; varying vec4 vHaze;
${NOISE_GLSL}
/** Light through a small cloud from direction \`l\`, out of the six it was drawn with. */
float six(vec3 l, vec3 a, vec3 b, float front) { vec3 w = l * l; return w.x * (l.x > 0.0 ? a.r : a.g) + w.y * (l.y > 0.0 ? a.b : b.r) + w.z * (l.z > 0.0 ? front : b.g); }
void main() {
  float r = length(vQ);
  if (vLook == 1.0) { float k = max(0.0, 1.0 - abs(vQ.x)) * max(0.0, 1.0 - vQ.y * vQ.y); gl_FragColor = vec4(vC.rgb * k * vC.a, 0.0); return; }
  if (r > 1.0) discard;
  if (vLook == 2.0) { float n = fbm3(vQ * 1.6 + vSeed * 9.0); float k = smoothstep(1.0, 0.15, r + n * 0.5 - 0.2); gl_FragColor = vec4(vC.rgb * k * vC.a, k * 0.1 * vC.a); return; }
  if (vLook == 3.0) { float n = fbm3(vQ * 1.7 + vSeed * 13.0), a = step(r + (n - 0.5) * 0.7, 0.6) * vC.a; if (a < 0.01) discard; vec3 c = vC.rgb * (uSmokeShade + uSmokeLight * (0.35 + 0.6 * n) + vGlow) * mix(1.0, 0.4, uIndoor); gl_FragColor = vec4(mix(c, vHaze.rgb, vHaze.a) * a, a); return; }
  vec2 uv = (vMore.zw + (vQ * 0.5 + 0.5) * 0.984 + 0.008) * 0.25; vec3 b = texture2D(tPuff, vec2(uv.x, uv.y * 0.5)).rgb;
  // Old puffs come apart from their thin parts inwards.
  float gone = vMore.y * 0.62, solid = clamp((b.b - gone) / (1.0 - gone), 0.0, 1.0); if (vLook == 5.0) solid *= solid; float a = solid * vC.a * smoothstep(0.0, 1.0, vMore.x);
  if (vRise > 0.0) a *= exp(-0.34 * vRise * vRise); // heavy dust stays below the windows
  if (a < 0.003) discard;
  vec3 s = texture2D(tPuff, vec2(uv.x, uv.y * 0.5 + 0.5)).rgb; float mist = vLook == 5.0 ? 1.0 : 0.0, front = 0.42 + 0.58 * (s.r + s.g + s.b + b.r) * 0.25;
  // Mist is drops, not soot: light passes, so its insides hardly show.
  if (mist > 0.5) { s = mix(s, vec3(0.62), 0.6); b.rg = mix(b.rg, vec2(0.62), 0.6); front = mix(front, 0.62, 0.6); }
  float through = pow(max(-vSun.z, 0.0), 6.0) * (1.0 - 0.7 * solid), sun = six(vSun, s, b, front), sky = six(vUp, s, b, front);
  vec3 light = uSmokeShade * (0.42 + 0.78 * sky) + uSmokeLight * (1.18 * sun + (1.3 + 1.7 * mist) * through) + uFlash.w * 0.5;
  light = mix(light, vec3(0.30, 0.20, 0.11) * (0.5 + 0.7 * sky), uIndoor) + vGlow * (0.55 + 0.45 * sky);
  gl_FragColor = vec4(mix(vC.rgb * light, vHaze.rgb, vHaze.a) * a, a);
}`;

/** Smoke, dust, spray, sparks and flames in a single draw call. Premultiplied blending allows both haze and glow. */
export class Particles {
  readonly mesh: Mesh;
  private readonly cap: number; private readonly p: Float32Array; private n = 0; private next = 0; private frame = 0;
  private readonly pos: InstancedBufferAttribute; private readonly col: InstancedBufferAttribute; private readonly vel: InstancedBufferAttribute; private readonly more: InstancedBufferAttribute;
  private readonly all: readonly InstancedBufferAttribute[];
  private readonly geo = new InstancedBufferGeometry(); private readonly mat: ShaderMaterial;
  private readonly order: Uint16Array; private readonly bin: Uint16Array; private readonly count = new Uint32Array(DEPTH_BINS + 1);
  private readonly own = { uIndoor: { value: 0 }, tPuff: { value: null as Texture | null }, uLampFrom: { value: new Vector3() }, uLampTo: { value: new Vector3(0, 0, -1) }, uLampOn: { value: 0 }, uEyeSpeed: { value: new Vector3() }, uOwn: { value: 8 }, uLow: { value: 0 } };
  private readonly eye = new Vector3();
  floor: (x: number, z: number) => number = () => -1e9;
  /** Clouds drift with this, m/s. */
  readonly wind = { x: 0, z: 0 };

  constructor(capacity: number, puffs: Texture | null) {
    this.cap = capacity; this.p = new Float32Array(capacity * F); this.order = new Uint16Array(capacity); this.bin = new Uint16Array(capacity);
    const g = this.geo; g.setAttribute('position', new BufferAttribute(CARD, 3)); g.setIndex(CARD_INDEX);
    const at = () => new InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(DynamicDrawUsage);
    this.pos = at(); this.col = at(); this.vel = at(); this.more = at(); this.all = [this.pos, this.col, this.vel, this.more];
    g.setAttribute('aPos', this.pos); g.setAttribute('aCol', this.col); g.setAttribute('aVel', this.vel); g.setAttribute('aMore', this.more); g.instanceCount = 0; this.own.tPuff.value = puffs;
    this.mat = new ShaderMaterial({
      transparent: true, depthWrite: false, blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
      uniforms: { ...MOOD_UNIFORMS, fogDensity: MOOD_UNIFORMS.uHazeDensity, ...this.own }, vertexShader: VERTEX, fragmentShader: FRAGMENT,
    });
    this.mesh = new Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 8; this.mesh.matrixAutoUpdate = false;
  }

  /** 1 where dust is heavy sand: it lies low and thins out soon, so a pack can see through it. 0 leaves it as it is. */
  set low(k: number) { this.own.uLow.value = k; }
  /** How far the camera stands from the player's car. */
  set carAt(metres: number) { this.own.uOwn.value = Math.max(1, metres); }
  get size(): number { return this.n; }

  spawn(s: Spawn): void {
    let i: number;
    if (this.n < this.cap) i = this.n++; else { i = this.next; this.next = (this.next + 1) % this.cap; }
    const p = this.p, o = i * F;
    p[o] = s.x; p[o + 1] = s.y; p[o + 2] = s.z; p[o + 3] = s.vx; p[o + 4] = s.vy; p[o + 5] = s.vz; p[o + 6] = 0; p[o + 7] = s.life; p[o + 8] = s.size; p[o + 9] = s.grow; p[o + 10] = s.r; p[o + 11] = s.g; p[o + 12] = s.b; p[o + 13] = s.a;
    p[o + 14] = s.look + Math.random() * 0.99; p[o + 15] = s.drag; p[o + 16] = s.gravity; p[o + 17] = s.ground ?? s.y - 0.1; p[o + 18] = Math.random() * Math.PI * 2; p[o + 19] = (Math.random() - 0.5) * 1.4;
  }
  clear(): void { this.n = 0; this.next = 0; this.geo.instanceCount = 0; }

  update(dt: number, indoor: number, camera: Vector3, headlight: SpotLight, stirrers: readonly Stirrer[]): void {
    const step = Math.min(dt, 0.1), own = this.own; this.frame++;
    own.uIndoor.value = indoor; own.uLampFrom.value.copy(headlight.position); own.uLampTo.value.copy(headlight.target.position).sub(headlight.position).normalize(); own.uLampOn.value = 0.12 + 0.88 * Math.max(mood.night, indoor);
    if (step > 0) { const v = own.uEyeSpeed.value.copy(camera).sub(this.eye).divideScalar(step); if (v.length() > 150) v.set(0, 0, 0); this.move(step, stirrers); } this.eye.copy(camera);
    this.sort(camera); this.write();
    this.geo.instanceCount = this.n; this.mesh.visible = this.n > 0;
    for (const a of this.all) { a.clearUpdateRanges(); a.addUpdateRange(0, this.n * 4); a.needsUpdate = true; }
  }

  private move(step: number, stirrers: readonly Stirrer[]): void {
    const p = this.p, { x: windX, z: windZ } = this.wind;
    for (let i = 0; i < this.n; i++) {
      const o = i * F; p[o + 6]! += step;
      while (p[o + 6]! >= p[o + 7]!) { this.n--; if (i >= this.n) break; p.copyWithin(o, this.n * F, (this.n + 1) * F); p[o + 6]! += step; }
      if (i >= this.n) break;
      const look = Math.floor(p[o + 14]!), cloud = isCloud(look), k = Math.exp(-p[o + 15]! * step), wx = cloud ? windX : 0, wz = cloud ? windZ : 0;
      p[o + 3] = wx + (p[o + 3]! - wx) * k; p[o + 5] = wz + (p[o + 5]! - wz) * k; p[o + 4] = p[o + 4]! * k - p[o + 16]! * step;
      if (cloud) this.drift(o, step, stirrers);
      p[o]! += p[o + 3]! * step; p[o + 1]! += p[o + 4]! * step; p[o + 2]! += p[o + 5]! * step;
      if (cloud) {
        if ((i + this.frame) % GROUND_EVERY === 0) { const y = this.floor(p[o]!, p[o + 2]!); if (Math.abs(y - p[o + 17]!) < 1.5) p[o + 17]! += (y - p[o + 17]!) * 0.5; }
        const low = p[o + 17]! + 0.34 * (look === Look.Dust ? 1 - 0.42 * this.own.uLow.value : 1) * (p[o + 8]! + p[o + 9]! * growth(p[o + 6]!)); if (p[o + 1]! < low) p[o + 1] = low; // rests on the ground instead of sinking into it
      } else if (look !== Look.Flame && p[o + 4]! < 0) { const y = this.floor(p[o]!, p[o + 2]!) + 0.02; if (p[o + 1]! < y) { if (look === Look.Spark && p[o + 10]! < 1) { p[o + 6] = p[o + 7]!; continue; } /* a drop is gone where it lands */ p[o + 1] = y; p[o + 4]! *= -0.35; p[o + 3]! *= 0.7; p[o + 5]! *= 0.7; } }
    }
  }

  /** Clouds curl as they go, and a car that drives through one drags it along and rolls it up. */
  private drift(o: number, step: number, stirrers: readonly Stirrer[]): void {
    const p = this.p, seed = p[o + 14]! * 40, t = p[o + 6]!; p[o + 3]! += Math.sin(t * 2.1 + seed) * 0.9 * step; p[o + 5]! += Math.cos(t * 1.7 + seed * 1.3) * 0.9 * step;
    if (t < 0.12) return; // fresh smoke already moves with its own car
    for (const c of stirrers) {
      const dx = p[o]! - c.x, dz = p[o + 2]! - c.z, d = dx * dx + dz * dz, reach = c.reach * c.reach; if (d > reach || Math.abs(p[o + 1]! - c.y) > 3) continue;
      const k = (1 - d / reach) * Math.min(1, step * 7), out = k * 0.05 * Math.hypot(c.vx, c.vz) / Math.sqrt(d + 0.3);
      p[o + 3]! += (c.vx * 0.45 - p[o + 3]!) * k + dx * out; p[o + 5]! += (c.vz * 0.45 - p[o + 5]!) * k + dz * out; p[o + 4]! += 1.6 * k; p[o + 19]! += (seed % 1 - 0.5) * 3 * k;
    }
  }

  /** Far ones first, in bins: clouds are lit differently, so the order they are laid over each other shows. */
  private sort(eye: Vector3): void {
    const { p, bin, count, order, n } = this; count.fill(0);
    for (let i = 0; i < n; i++) { const o = i * F, d = Math.hypot(p[o]! - eye.x, p[o + 1]! - eye.y, p[o + 2]! - eye.z), b = DEPTH_BINS - 1 - Math.min(DEPTH_BINS - 1, Math.floor(Math.sqrt(Math.min(1, d / DEPTH_RANGE)) * DEPTH_BINS)); bin[i] = b; count[b + 1]!++; }
    for (let b = 0; b < DEPTH_BINS; b++) count[b + 1]! += count[b]!;
    for (let i = 0; i < n; i++) order[count[bin[i]!]!++] = i;
  }

  private write(): void {
    const p = this.p, P = this.pos.array as Float32Array, C = this.col.array as Float32Array, V = this.vel.array as Float32Array, M = this.more.array as Float32Array;
    for (let at = 0; at < this.n; at++) {
      const o = this.order[at]! * F, q = at * 4, look = Math.floor(p[o + 14]!), age = p[o + 6]!, f = age / p[o + 7]!, cloud = isCloud(look), hot = look === Look.Spark ? 1 - 0.65 * f : 1;
      P[q] = p[o]!; P[q + 1] = p[o + 1]!; P[q + 2] = p[o + 2]!; P[q + 3] = p[o + 8]! + p[o + 9]! * (cloud ? growth(age) : age);
      const fade = cloud ? Math.min(1, f * (look === Look.Mist ? 5 : 14)) * (1 - f) ** (look === Look.Dust ? 1.15 + 0.75 * this.own.uLow.value : 1.15) : look === Look.Flame ? 1 - f : 1 - f * f;
      C[q] = p[o + 10]!; C[q + 1] = p[o + 11]! * hot; C[q + 2] = p[o + 12]! * hot * hot; C[q + 3] = p[o + 13]! * fade;
      V[q] = p[o + 3]!; V[q + 1] = p[o + 4]!; V[q + 2] = p[o + 5]!; V[q + 3] = p[o + 14]!;
      M[q] = cloud ? p[o + 17]! : -1e4; M[q + 1] = f; M[q + 2] = p[o + 18]! + p[o + 19]! * growth(age); M[q + 3] = 0;
    }
  }
}
