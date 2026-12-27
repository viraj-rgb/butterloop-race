import { BufferAttribute, BufferGeometry, CustomBlending, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, ShaderMaterial, Vector4 } from 'three';
import { clamp01, mulberry32, smoothstep } from '../../core/math.ts';
import type { Track } from '../../core/track.ts';
import type { FirePlan, FireVisit } from '../../sim/dragon-fire.ts';
import { MOOD_UNIFORMS } from '../environment.ts';
import type { QualityProfile } from '../quality.ts';
import { FAST_NOISE_GLSL, HAZE_GLSL, NOISE_UNIFORMS } from '../shader-chunks.ts';

/** The road where it burns: glowing marks as a warning, a bed of fire, then embers and black scorch. And the flames that stand on it. */

const STOPS = 3, ALONG = 30, ACROSS = 7, MARGIN = 3;

const ROAD_VERTEX = /* glsl */ `
attribute vec4 lane; // metres along, metres in from the open lane, length, stop
uniform vec4 uState[${STOPS}]; varying vec4 vLane, vState; varying vec3 vRel;
void main() { vLane = lane; vState = uState[int(lane.w)]; vRel = position - cameraPosition; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`;
const ROAD_FRAGMENT = /* glsl */ `
uniform float uNow, uHazeDensity; varying vec4 vLane, vState; varying vec3 vRel; ${FAST_NOISE_GLSL} ${HAZE_GLSL}
void main() {
  float warn = vState.x, burn = vState.y, ember = vState.z, scorch = vState.w; if (warn + burn + ember + scorch < 0.004) discard;
  vec2 p = vLane.xy; float n = fbm3(p * vec2(0.55, 0.8)), fine = vnoise(p * vec2(5.0, 6.0));
  // Ragged at the ends, sharp at the open lane, so a driver can trust the edge.
  float ends = smoothstep(0.0, 4.0, p.x + (n - 0.5) * 3.0 + 0.4) * smoothstep(0.0, 4.0, vLane.z - p.x + (n - 0.5) * 3.0 + 0.4), inside = ends * smoothstep(-0.05, 0.10, p.y);
  float vein = abs(vnoise(p * 1.35 + 3.0) - 0.5) + 0.45 * abs(vnoise(p * 3.1 - 5.0) - 0.5), crack = 1.0 - smoothstep(0.015, 0.075, vein), veil = 1.0 - smoothstep(0.02, 0.30, vein), beat = 0.55 + 0.45 * sin(uNow * 9.0 - p.x * 0.35);
  // The edge of the open lane: a burning line, and arrowheads that point to safety.
  float line = smoothstep(0.02, 0.07, p.y) * (1.0 - smoothstep(0.22, 0.30, p.y)), row = fract(p.x / 4.6 + 0.5) * 4.6 - 2.3, arrow = abs(p.y - 0.7 - abs(row) * 0.95), head = (1.0 - smoothstep(0.16, 0.24, arrow)) * step(abs(row), 1.15);
  vec3 glow = vec3(1.0, 0.20, 0.020) * (crack * 3.2 + veil * 0.45) + vec3(1.0, 0.52, 0.06) * crack * crack * 1.7;
  vec3 light = inside * warn * (glow * (0.35 + 0.65 * beat) + vec3(1.0, 0.34, 0.03) * (line * 2.6 + head * 2.9) * (0.65 + 0.35 * beat));
  float bed = inside * burn * smoothstep(0.30, 0.78, fbm3(p * 0.8 + vec2(-uNow * 1.6, uNow * 0.8)) + 0.12); light += bed * bed * (vec3(1.0, 0.22, 0.020) * 1.25 + vec3(1.0, 0.55, 0.09) * smoothstep(0.6, 0.95, bed) * 2.2);
  float cool = inside * ember * smoothstep(0.80 - 0.42 * ember, 1.05, fine * 0.6 + n * 0.75); light += cool * cool * vec3(1.0, 0.15, 0.012) * (0.8 + 0.4 * sin(uNow * 2.1 + n * 30.0) + ember * 0.6) * 1.3;
  float black = ends * smoothstep(-0.7, 0.5, p.y + (n - 0.5) * 0.8) * scorch * (0.42 + 0.5 * n); black = max(black, inside * max(burn, warn * 0.35) * 0.55);
  float mist = hazeAmount(vRel, cameraPosition.y, uHazeDensity); vec4 o = vec4(light * (1.0 - mist), clamp(black, 0.0, 0.92)); o.rgb += vec3(0.010, 0.009, 0.008) * o.a; if (any(isnan(o)) || any(isinf(o))) o = vec4(0.0); gl_FragColor = o;
}`;

const FLAME_VERTEX = /* glsl */ `
attribute vec4 spot; attribute vec2 luck; uniform vec2 uFlames; uniform float uNow; varying vec2 vUv; varying vec4 vF; varying vec3 vRel;
void main() {
  float come = clamp(uFlames.x * 1.6 - luck.x * 0.6, 0.0, 1.0), stay = uFlames.y * step(luck.y, 0.45) * 0.42, on = max(come, stay), beat = 0.78 + 0.22 * sin(uNow * (3.0 + 2.0 * luck.x) + luck.y * 40.0), tall = spot.w * on * beat, wide = (0.75 + 0.55 * luck.y) * (0.45 + 0.55 * on) * (0.6 + 0.4 * spot.w / 3.0);
  if (on < 0.03) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); vUv = vec2(0.0); vF = vec4(0.0); vRel = vec3(0.0, 0.0, 1.0); return; }
  vec3 to = cameraPosition - spot.xyz, side = normalize(vec3(to.z, 0.0, -to.x) + vec3(1e-4)); float d = length(to); vec3 p = spot.xyz + side * position.x * wide * 1.25; p.y += position.y * tall - 0.12; p += vec3(0.35, 0.0, 0.16) * position.y * position.y * tall * 0.35;
  vUv = vec2(position.x, position.y); vF = vec4(luck, on, smoothstep(1.2, 5.0, d)); vRel = p - cameraPosition; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
const FLAME_FRAGMENT = /* glsl */ `
uniform float uNow, uHazeDensity; varying vec2 vUv; varying vec4 vF; varying vec3 vRel; ${FAST_NOISE_GLSL} ${HAZE_GLSL}
void main() {
  float y = vUv.y, t = uNow * (1.5 + vF.x * 0.7) + vF.y * 31.0; float bend = (vnoise(vec2(vF.x * 57.0 + vUv.x * 1.1, y * 1.6 - t)) - 0.5) * (0.35 + 1.0 * y), x = vUv.x + bend;
  float n = vnoise(vec2(x * 2.6 + vF.x * 19.0, y * 2.3 - t * 1.7)) * 0.62 + vnoise(vec2(x * 6.1 - vF.y * 23.0, y * 5.0 - t * 2.9)) * 0.38, w = 0.74 * pow(max(1.0 - y, 0.0), 0.62) * (0.45 + 0.55 * smoothstep(0.0, 0.20, y));
  float d = (1.0 - abs(x) / max(w, 0.02)) * 0.95 + (n - 0.62) * (0.75 + 1.5 * y), a = smoothstep(0.0, 0.32, d) * smoothstep(0.0, 0.07, y) * vF.w, hot = clamp(d * 1.05 * (1.12 - y * 0.7), 0.0, 1.0);
  vec3 c = vec3(1.0, 0.17, 0.018) * 1.5 + vec3(1.3, 0.60, 0.08) * smoothstep(0.18, 0.62, hot) * 2.4 + vec3(1.1, 0.95, 0.55) * smoothstep(0.62, 1.0, hot) * 2.8;
  float mist = hazeAmount(vRel, cameraPosition.y, uHazeDensity); vec4 o = vec4(c * a * 0.60 * (1.0 - mist), a * 0.34); if (any(isnan(o)) || any(isinf(o))) o = vec4(0.0); gl_FragColor = o;
}`;

export class BurningRoad {
  readonly group = new Group();
  private readonly track: Track; private readonly state = Array.from({ length: STOPS }, () => new Vector4()); private readonly flames = { value: [0, 0] };
  private readonly roadMat: ShaderMaterial; private readonly flameMat: ShaderMaterial; private readonly road: Mesh; private standing: Mesh | null = null;
  private plan: FirePlan | null = null; private lit = -1; private readonly clock = { value: 0 };

  constructor(track: Track, quality: QualityProfile) {
    this.track = track; const blend = { transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor } as const, base = { ...MOOD_UNIFORMS, ...NOISE_UNIFORMS, uNow: this.clock };
    this.roadMat = new ShaderMaterial({ ...blend, vertexShader: ROAD_VERTEX, fragmentShader: ROAD_FRAGMENT, uniforms: { ...base, uState: { value: this.state } }, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    this.flameMat = new ShaderMaterial({ ...blend, vertexShader: FLAME_VERTEX, fragmentShader: FLAME_FRAGMENT, uniforms: { ...base, uFlames: this.flames } });
    const g = new BufferGeometry(), n = STOPS * (ALONG + 1) * (ACROSS + 1), idx: number[] = []; g.setAttribute('position', new BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('lane', new BufferAttribute(new Float32Array(n * 4), 4));
    for (let k = 0; k < STOPS; k++) for (let i = 0; i < ALONG; i++) for (let j = 0; j < ACROSS; j++) { const a = (k * (ALONG + 1) + i) * (ACROSS + 1) + j, b = a + ACROSS + 1; idx.push(a, b, a + 1, b, b + 1, a + 1, a, a + 1, b, b, a + 1, b + 1); }
    g.setIndex(idx); this.road = new Mesh(g, this.roadMat); this.road.frustumCulled = false; this.road.renderOrder = 1; this.road.visible = false; this.group.add(this.road); this.build(quality);
  }

  build(quality: QualityProfile): void {
    this.standing?.removeFromParent(); this.standing?.geometry.dispose(); const n = quality.particles < 0.5 ? 34 : quality.particles < 0.9 ? 60 : 96, rnd = mulberry32(23), g = new InstancedBufferGeometry(), plane = new PlaneGeometry(2, 1, 1, 3).translate(0, 0.5, 0), luck = Float32Array.from({ length: n * 2 }, () => rnd());
    g.index = plane.index; g.setAttribute('position', plane.attributes.position!); g.setAttribute('spot', new InstancedBufferAttribute(new Float32Array(n * 4), 4)); g.setAttribute('luck', new InstancedBufferAttribute(luck, 2)); g.instanceCount = n;
    this.standing = new Mesh(g, this.flameMat); this.standing.frustumCulled = false; this.standing.renderOrder = 7; this.standing.visible = false; this.group.add(this.standing); this.lit = -1;
  }

  /** Lays the marks for every stop of a new plan. */
  private lay(plan: FirePlan): void {
    const { track } = this, pos = this.road.geometry.attributes.position as BufferAttribute, lane = this.road.geometry.attributes.lane as BufferAttribute; pos.array.fill(0); lane.array.fill(0);
    for (const v of plan.visits.slice(0, STOPS)) for (let i = 0; i <= ALONG; i++) for (let j = 0; j <= ACROSS; j++) {
      const s = v.s0 - MARGIN + ((v.s1 - v.s0 + MARGIN * 2) * i) / ALONG, inner = v.side < 0 ? v.d1 : v.d0, outer = v.side < 0 ? Math.max(v.d0, inner - 11) : Math.min(v.d1, inner + 11), d = inner - v.side * 0.8 + (outer - inner + v.side * 0.8) * (j / ACROSS), p = track.pointAt(s, d), at = (v.index * (ALONG + 1) + i) * (ACROSS + 1) + j;
      pos.setXYZ(at, p.x, track.surfaceHeight(s, d) + 0.022, p.z); lane.setXYZW(at, s - v.s0 + MARGIN, (d - inner) * v.side, v.s1 - v.s0 + MARGIN * 2, v.index);
    }
    pos.needsUpdate = lane.needsUpdate = true;
  }
  /** Moves the standing flames to the stop that burns next. */
  private plant(v: FireVisit): void {
    const spot = this.standing!.geometry.attributes.spot as InstancedBufferAttribute, rnd = mulberry32(v.index * 31 + 7), n = spot.count, inner = v.side < 0 ? v.d1 : v.d0, outer = v.side < 0 ? Math.max(v.d0, inner - 8.5) : Math.min(v.d1, inner + 8.5);
    for (let i = 0; i < n; i++) { const s = v.s0 + 1.5 + (v.s1 - v.s0 - 3) * ((i + rnd()) / n), row = rnd(), d = inner + v.side * 0.75 + (outer - inner - v.side * 1.1) * row, p = this.track.pointAt(s, d); spot.setXYZW(i, p.x, this.track.surfaceHeight(s, d), p.z, (1.5 + 2.4 * rnd() * rnd()) * (0.72 + 0.4 * row)); }
    spot.needsUpdate = true;
  }

  update(plan: FirePlan | null, clock: number, dt: number): void {
    this.clock.value = (this.clock.value + dt) % 600; if (plan !== this.plan) { this.plan = plan; this.lit = -1; if (plan) this.lay(plan); for (const s of this.state) s.set(0, 0, 0, 0); }
    let burn = 0, after = 0, any = 0; this.road.visible = plan !== null; if (!plan) { this.standing!.visible = false; return; }
    for (const v of plan.visits) {
      let warn = 0, now = 0, ember = 0; const first = v.zones[0]!, scorch = smoothstep(first.burnFrom, first.burnFrom + 1.2, clock);
      for (const z of v.zones) { if (clock < z.warnFrom) break; warn = Math.max(warn, smoothstep(z.warnFrom, z.warnFrom + 0.35, clock) * (1 - smoothstep(z.burnFrom, z.burnFrom + 0.4, clock))); now = Math.max(now, smoothstep(z.burnFrom - 0.12, z.burnFrom + 0.12, clock) * (1 - smoothstep(z.burnTo - 0.25, z.burnTo + 0.1, clock))); if (clock > z.burnTo - 0.3) ember = clamp01(1 - (clock - z.burnTo) / 6); }
      this.state[v.index]?.set(warn, now, now > 0.5 ? 1 : ember, scorch); if (clock >= v.arrive - 1 && clock < v.leave + 5) { if (this.lit !== v.index) { this.lit = v.index; this.plant(v); } burn = now; after = clamp01(ember * 1.4 - 0.4); any = 1; }
    }
    this.flames.value[0] = burn; this.flames.value[1] = after; this.standing!.visible = any > 0 && burn + after > 0.01;
  }
  dispose(): void { this.road.geometry.dispose(); this.standing?.geometry.dispose(); this.roadMat.dispose(); this.flameMat.dispose(); }
}
