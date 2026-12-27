import { CircleGeometry, CustomBlending, DataTexture, Group, InstancedBufferAttribute, InstancedBufferGeometry, LinearFilter, LinearMipmapLinearFilter, Mesh, OneFactor, OneMinusSrcAlphaFactor, RepeatWrapping, RGBAFormat, ShaderMaterial, Vector3, Vector4 } from 'three';
import { clamp01, fbm, mulberry32, smoothstep } from '../../core/math.ts';
import { MOOD_UNIFORMS } from '../environment.ts';
import type { QualityProfile } from '../quality.ts';
import { HAZE_GLSL } from '../shader-chunks.ts';
import type { DragonNow } from './director.ts';
import { WYRM_UNIFORMS } from './wyrm-light.ts';

/**
 * The torrent. Every puff works out its own place from the clock and from where the mouth and the stream
 * were when it was born, so nothing is simulated or sent to the GPU but a short history of those two points.
 * One draw holds the flames, the smoke they turn into, the embers, and the breath of the sleeping dragon.
 */

const HISTORY = 28, EVERY = 0.1;
/** Kinds of puff and their share of the whole. */
const SHARES = { jet: 0.40, wash: 0.24, smoke: 0.16, ember: 0.20 } as const, BREATHS = 14;

/** A turbulent puff: how dense it is (red), and a second pattern to eat it away with (green). */
let puff: DataTexture | null = null;
function puffTexture(): DataTexture {
  if (puff) return puff; const n = 128, data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = (x + 0.5) / n * 2 - 1, v = (y + 0.5) / n * 2 - 1, bend = fbm(x * 0.035 + 9, y * 0.035 - 4, 3) - 0.5, r = Math.hypot(u, v) + bend * 0.62, a = smoothstep(0.92, 0.10, r), t = fbm(x * 0.055 + bend * 3, y * 0.055 + 31, 5), d = clamp01(a * (0.42 + 1.05 * (t - 0.18))) * smoothstep(1, 0.82, Math.hypot(u, v)), o = (y * n + x) * 4;
    data[o] = d * 255; data[o + 1] = clamp01(fbm(x * 0.12 - 7, y * 0.12 + 5, 4) * 1.5 - 0.25) * 255; data[o + 2] = 0; data[o + 3] = 255;
  }
  puff = new DataTexture(data, n, n, RGBAFormat); puff.wrapS = puff.wrapT = RepeatWrapping; puff.magFilter = LinearFilter; puff.minFilter = LinearMipmapLinearFilter; puff.generateMipmaps = true; puff.needsUpdate = true; return puff;
}

const VERTEX = /* glsl */ `
${HAZE_GLSL}
attribute vec4 seed; attribute vec2 kind; // kind.x: 0 jet, 1 wash, 2 smoke, 3 ember, 4 breath
uniform vec4 uMouth[${HISTORY}], uAim[${HISTORY}]; uniform float uNow, uSub, uGround; uniform vec3 uNose, uNoseDir, uWind; uniform vec2 uSnore; uniform vec3 uSmokeShade, uSmokeLight; uniform float uHazeDensity;
varying vec2 vUv; varying vec4 vLife, vHaze; varying vec3 vLit; varying float vUp, vKind; // haze and daylight change little across one puff
vec4 at(vec4 h[${HISTORY}], float age) { float f = clamp((age - uSub) / ${EVERY.toFixed(2)} + 1.0, 0.0, ${HISTORY - 1}.0); int i = int(min(floor(f), ${HISTORY - 2}.0)); return mix(h[i], h[i + 1], f - float(i)); }
float h1(float n) { return fract(sin(n * 91.345) * 47453.5453); }
void main() {
  float k = kind.x, life = k < 0.5 ? 0.62 + 0.35 * seed.x : k < 1.5 ? 0.85 + 0.5 * seed.x : k < 2.5 ? 2.1 + 0.7 * seed.x : k < 3.5 ? 1.0 + 1.0 * seed.x : 2.6;
  float turn = uNow / life + seed.y, age = fract(turn) * life, lot = floor(turn), f = age / life; vec4 r = fract(seed + vec4(h1(lot), h1(lot + 3.7), h1(lot + 9.1), h1(lot + 5.3)));
  // Flames are born at the mouth, smoke and embers where the stream strikes.
  vec4 from = at(uMouth, age), to = at(uAim, age); float power = from.w; vec3 way = to.xyz - from.xyz; float far = max(length(way), 0.5); vec3 dir = way / far, flat_ = normalize(vec3(dir.x, 0.0, dir.z) + vec3(1e-4)), side = normalize(cross(dir, vec3(0.0, 1.0, 0.0)) + vec3(1e-4)), up = cross(side, dir);
  float a = r.x * 6.2832, spread = sqrt(r.y), size = 0.0, alpha = 1.0, reach = 0.30 + far * 0.0055; vec3 p;
  if (k < 0.5) { // jet: a cone that hits the road and rolls on along it
    float g = min(age / reach, 1.0), over = max(age - reach, 0.0), wide = mix(0.16, 1.75, g * g * 0.6 + g * 0.4) * spread;
    p = from.xyz + way * (1.0 - pow(1.0 - g, 1.35)) + (side * cos(a) + up * sin(a)) * wide; p += (flat_ * (0.75 + 0.5 * r.z) * 15.0 + side * cos(a) * 5.0) * (1.0 - exp(-over * 2.6)) / 2.6; p.y += over * over * 5.0 + over * 1.4 * r.w;
    size = mix(0.75, 2.5, pow(g, 0.8)) + over * 3.4;
  } else if (k < 1.5) { // wash: spreads over the road from where the stream lands
    p = to.xyz + (flat_ * (r.z * 1.5 - 0.35) * 17.0 + side * (r.w - 0.5) * 7.5) * (1.0 - exp(-age * 2.2)) * 0.62; p.y = to.y + 0.55 + pow(f, 1.4) * (1.7 + 2.2 * r.y); size = mix(1.3, 3.3, sqrt(f));
  } else if (k < 2.5) { // smoke
    p = to.xyz + flat_ * (r.z - 0.2) * 13.0 + side * (r.w - 0.5) * 6.0; p.y += 1.6 + age * (3.4 + 1.8 * r.y); p += uWind * age * 1.3; size = 1.9 + 3.6 * f;
  } else if (k < 3.5) { // embers
    p = to.xyz + flat_ * (r.z - 0.3) * 16.0 + side * (r.w - 0.5) * 7.0; p.y += 0.3 + age * (2.2 + 4.5 * r.y) - age * age * 0.5; p += vec3(sin(age * 5.0 + r.x * 40.0), 0.0, cos(age * 4.3 + r.y * 40.0)) * 0.55 * age + uWind * age * 1.8; size = 0.075 + 0.07 * r.x; alpha = 1.0 - f;
  } else { // breath of the sleeper: two plumes in time with its chest
    float s = seed.x > 0.5 ? 1.0 : -1.0; power = uSnore.x * smoothstep(0.15, 0.9, sin(uSnore.y - age * 0.95)); p = uNose + cross(uNoseDir, vec3(0.0, 1.0, 0.0)) * s * (0.75 + age * 0.45) + uNoseDir * (1.0 - exp(-age * 1.1)) * 3.4; p.y += pow(age, 1.5) * 0.85; p += uWind * age * age * 0.28; size = 0.45 + 1.7 * f; power *= (1.0 - f) * smoothstep(0.0, 0.12, f);
  }
  if (power < 0.03 || (k < 3.5 && power < r.w * 0.9)) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); vUv = vec2(0.0); vLife = vHaze = vec4(1.0); vLit = vec3(0.0); vUp = 0.0; vKind = 0.0; return; }
  if (k < 3.5) p.y = max(p.y, uGround + (k > 2.5 ? 0.05 : size * 0.28)); vec3 rel = p - cameraPosition; float dist = length(rel);
  // Billboards, turned by chance and slowly rolling; close to the lens they thin out rather than fill it.
  vec3 fwd = rel / max(dist, 0.01), rx = normalize(cross(fwd, vec3(0.0, 1.0, 0.0)) + vec3(1e-5)), ry = cross(rx, fwd); float roll = r.z * 6.2832 + age * (r.w - 0.5) * 3.0, c = cos(roll), s2 = sin(roll); vec2 q = k > 2.5 && k < 3.5 ? position.xy : mat2(c, s2, -s2, c) * position.xy;
  vec3 w = p + (rx * q.x + ry * q.y) * size * 1.35 - fwd * min(size * 0.5, dist * 0.3); vUv = position.xy * 0.5 + 0.5; vUp = w.y - uGround; vKind = k; vec3 see = w - cameraPosition, eye = normalize(see); float toSun = 0.5 + 0.5 * dot(eye, uSunDir);
  vHaze = vec4(hazeColour(eye), hazeAmount(see, cameraPosition.y, uHazeDensity)); vLit = mix(uSmokeShade, uSmokeLight, 0.20 + 0.5 * toSun * toSun); vLife = vec4(f, alpha * smoothstep(0.6, 3.2 + size, dist), r.x, power); gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}`;

const FRAGMENT = /* glsl */ `
uniform sampler2D tPuff; uniform float uNow, uNight; varying vec2 vUv; varying vec4 vLife, vHaze; varying vec3 vLit; varying float vUp, vKind;
/** From cooling red to white heat. */
vec3 heat(float t) { return vec3(1.0, 0.17, 0.018) * smoothstep(0.0, 0.35, t) * 1.5 + vec3(1.35, 0.62, 0.08) * smoothstep(0.22, 0.65, t) * 2.6 + vec3(1.2, 1.05, 0.62) * smoothstep(0.62, 1.0, t) * 2.6; }
void main() {
  float f = vLife.x, soft = vKind > 3.5 ? 1.0 : smoothstep(-0.05, 0.9, vUp); vec4 o;
  if (vKind > 2.5 && vKind < 3.5) { vec2 q = vUv * 2.0 - 1.0; float d = exp(-dot(q, q) * 5.0) * (1.0 - smoothstep(0.7, 1.0, length(q))); o = vec4(vec3(1.0, 0.36, 0.05) * d * vLife.y * (5.0 + 3.0 * sin(uNow * 19.0 + vLife.z * 50.0)), 0.0); }
  else {
    vec4 t = texture2D(tPuff, vUv); if (t.r < 0.03) discard; float eat = texture2D(tPuff, vUv * 0.9 + vec2(vLife.z, vLife.z * 3.1 - uNow * 0.22)).g;
    vec3 lit = vLit * mix(0.55, 1.0, vUv.y);
    if (vKind > 1.5) { // smoke, lit from below while there is fire under it
      float breath = step(3.5, vKind), d = smoothstep(0.10 + 0.28 * f, 0.62 + 0.2 * f, t.r * (0.75 + 0.5 * eat)), a = d * (breath > 0.5 ? 0.34 : 0.50 * smoothstep(0.0, 0.12, f) * pow(1.0 - f, 1.2)) * vLife.w * vLife.y * soft;
      vec3 tone = mix(lit * 0.20, lit * 0.85, breath) + vec3(1.6, 0.42, 0.06) * (1.0 - breath) * pow(1.0 - f, 3.0) * (0.25 + 0.75 * (1.0 - vUv.y)); o = vec4(tone * a, a);
    } else {
      // The hot middle is eaten from outside in as the puff ages; what is left turns to dark smoke at the very end.
      float gone = mix(0.05, 0.50, pow(f, 1.25)), d = t.r * (0.62 + 0.62 * eat) - gone, body = smoothstep(0.0, 0.20, d) * vLife.y * soft, hot = clamp(d * 2.3 * (1.15 - f * 0.85) + (1.0 - f) * 0.24 - 0.02, 0.0, 1.0);
      float young = 1.0 - smoothstep(0.0, 0.30, f) * 0.45; vec3 c = heat(hot) * young * (vKind > 0.5 ? 0.80 : 1.0) * mix(1.0, 0.72, uNight); float a = body * mix(0.62, 0.80, smoothstep(0.35, 0.95, f)); o = vec4(c * body * 0.48 + lit * 0.10 * a * smoothstep(0.6, 1.0, f), a);
    }
    o.rgb = mix(o.rgb, vHaze.rgb * o.a, vHaze.a);
  }
  if (any(isnan(o)) || any(isinf(o))) o = vec4(0.0); gl_FragColor = o;
}`;

export class Torrent {
  readonly group = new Group();
  private mesh: Mesh | null = null; private readonly now: DragonNow; private sub = 0; private age = 0; private quiet = 9;
  private readonly mouths = Array.from({ length: HISTORY }, () => new Vector4()); private readonly aims = Array.from({ length: HISTORY }, () => new Vector4());
  private readonly mat: ShaderMaterial;

  constructor(now: DragonNow, quality: QualityProfile) {
    this.now = now;
    this.mat = new ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
      uniforms: { ...MOOD_UNIFORMS, tPuff: { value: puffTexture() }, uMouth: { value: this.mouths }, uAim: { value: this.aims }, uNow: { value: 0 }, uSub: { value: 0 }, uGround: { value: 0 }, uNight: { value: 0 }, uNose: { value: new Vector3() }, uNoseDir: { value: new Vector3(0, 0, 1) }, uWind: { value: new Vector3(1.1, 0, 0.5) }, uSnore: { value: [0, 0] } } });
    this.build(quality);
  }

  build(quality: QualityProfile): void {
    this.mesh?.removeFromParent(); this.mesh?.geometry.dispose();
    const total = Math.round(quality.particles < 0.5 ? 92 : quality.particles < 0.9 ? 190 : 300 * Math.min(1.2, quality.particles)), seed: number[] = [], kind: number[] = [], rnd = mulberry32(19), plane = new CircleGeometry(1.0824, 8); // eight corners just round the puff: a sixth less to paint than a square
    const add = (n: number, k: number): void => { for (let i = 0; i < n; i++) { seed.push(rnd(), (i + rnd() * 0.6) / n, rnd(), rnd()); kind.push(k, 0); } };
    // Smoke first, so the flames burn in front of it.
    add(Math.round(total * SHARES.smoke), 2); add(BREATHS, 4); add(Math.round(total * SHARES.wash), 1); add(Math.round(total * SHARES.jet), 0); add(Math.round(total * SHARES.ember), 3);
    const g = new InstancedBufferGeometry(); g.index = plane.index; g.setAttribute('position', plane.attributes.position!); g.setAttribute('seed', new InstancedBufferAttribute(Float32Array.from(seed), 4)); g.setAttribute('kind', new InstancedBufferAttribute(Float32Array.from(kind), 2)); g.instanceCount = seed.length / 4;
    this.mesh = new Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 8; this.group.add(this.mesh);
  }

  update(dt: number, ground: number, night: number): void {
    const { now, mouths, aims } = this, u = this.mat.uniforms; this.age += dt; this.sub += dt;
    while (this.sub >= EVERY) { this.sub -= EVERY; for (let i = HISTORY - 1; i > 0; i--) { mouths[i]!.copy(mouths[i - 1]!); aims[i]!.copy(aims[i - 1]!); } }
    // The first entry is this very moment; the second is up to a tenth of a second old.
    mouths[0]!.set(now.mouth.x, now.mouth.y, now.mouth.z, now.flame); aims[0]!.set(now.aim.x, now.aim.y, now.aim.z, now.flame);
    u.uNow!.value = this.age % 600; u.uSub!.value = this.sub; u.uGround!.value = ground; u.uNight!.value = night; const s = now.spine, f = s.forward, n = u.uNose!.value as Vector3; n.set(s.joint.x + f.x * 8.9 + s.up.x * 0.9, s.joint.y + f.y * 8.9 + s.up.y * 0.9, s.joint.z + f.z * 8.9 + s.up.z * 0.9); (u.uNoseDir!.value as Vector3).set(f.x, f.y, f.z);
    const snore = u.uSnore!.value as number[]; snore[0] = now.asleep; snore[1] = now.breath;
    this.quiet = now.flame > 0.02 ? 0 : this.quiet + dt; this.mesh!.visible = this.quiet < 3.2 || now.asleep > 0.05;
    const flick = 0.82 + 0.10 * Math.sin(this.age * 23) + 0.08 * Math.sin(this.age * 37.7 + 1), w = WYRM_UNIFORMS; w.uFlameA.value.set(now.mouth.x, now.mouth.y, now.mouth.z, now.flame * flick * (9 - 3 * night)); w.uFlameB.value.set(now.aim.x, now.aim.y + 0.6, now.aim.z);
  }
  dispose(): void { this.mesh?.geometry.dispose(); this.mat.dispose(); puff?.dispose(); puff = null; WYRM_UNIFORMS.uFlameA.value.w = 0; }
}
