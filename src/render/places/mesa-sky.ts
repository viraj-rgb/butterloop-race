import { type BufferAttribute, BufferGeometry, Float32BufferAttribute, Group, InstancedBufferAttribute, InstancedMesh, type Material, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Quaternion, ShaderMaterial, Vector3 } from 'three';
import { mulberry32 } from '../../core/math.ts';
import type { Terrain } from '../../core/terrain.ts';
import type { MeshAsset } from '../assets.ts';
import { mood, MOOD_UNIFORMS } from '../environment.ts';
import { MeshBuilder } from '../mesh-builder.ts';
import { HAZE_GLSL, NOISE_GLSL } from '../shader-chunks.ts';
import { corners, margin } from './mesa-plan.ts';
import { wallAt, zoneRuns } from './docks-plan.ts';
import { tumbleweed } from './mesa-flora.ts';
import { carPaint } from './ring-cars.ts';

/** What moves in the air and over the sand: the television helicopter, camera drones, tumbleweeds, dust devils, jet trails, a far-off storm. */

const clock = { value: 0 };
const HELI_SPEED = 34, HELI_POINTS = 160;
const WEEDS = 16, STOPS = 28;

function heliParts(models: Map<string, MeshAsset>, paint: Material): { group: Group; rotor: Mesh; tail: Mesh } {
  const src = models.get('heli_0')!.geometry.clone(), look = src.getAttribute('_look') as BufferAttribute | undefined; if (look) { src.setAttribute('aLook', look); src.deleteAttribute('_look'); }
  const blade = new MeshBuilder().colour('#17181b'), small = new MeshBuilder().colour('#17181b'), disc = new MeshBuilder().colour('#ffffff').cylinder(0, 0.02, 0, 5, 5, 0.01, 32);
  for (let q = 0; q < 4; q++) { const a = q * 1.5708, c = Math.cos(a), s = Math.sin(a); blade.bar([c * 0.3, 0, s * 0.3], [c * 5, 0.06, s * 5], 0.07, 4); } for (let q = 0; q < 3; q++) { const a = q * 2.0944; small.bar([0, 0, 0], [0, Math.cos(a) * 0.85, Math.sin(a) * 0.85], 0.045, 4); }
  const group = new Group(), rotor = new Mesh(blade.build(), paint), tail = new Mesh(small.build(), paint); src.computeBoundingBox(); const box = src.boundingBox!; rotor.position.set(0, box.max.y + 0.08, 0.2); tail.position.set(0.24, box.max.y - 0.85, box.min.z + 0.55);
  rotor.add(new Mesh(disc.build(), new MeshBasicMaterial({ color: '#20242a', transparent: true, opacity: 0.13, depthWrite: false, side: 2 }))); group.add(new Mesh(src, carPaint()), rotor, tail); group.traverse((o) => { o.frustumCulled = false; });
  return { group, rotor, tail };
}

/** A camera drone, 0.9 m across, its four rotors blurred to discs. */
function drone(): MeshBuilder {
  const b = new MeshBuilder().colour('#1d1f23').box(0, -0.06, 0, 0.26, 0.12, 0.36).colour('#c9ccce').box(0, 0.06, 0, 0.18, 0.03, 0.26).colour('#0c0d0f').sphere(0, -0.13, 0.14, 0.075, 7);
  for (const x of [-1, 1]) for (const z of [-1, 1]) b.colour('#2a2d32').bar([0, 0, 0], [x * 0.32, 0.03, z * 0.32], 0.022, 4).cylinder(x * 0.32, 0.02, z * 0.32, 0.035, 0.03, 0.07, 6).colour('#4a4e55').cylinder(x * 0.32, 0.1, z * 0.32, 0.2, 0.2, 0.006, 12);
  return b.colour('#ff3a20').box(0, 0, -0.19, 0.05, 0.03, 0.02);
}

const PARS = /* glsl */ `uniform float fogDensity, uTime; varying vec2 vUv; varying vec3 vRel; varying float vSeed; ${NOISE_GLSL} ${HAZE_GLSL}`;
const uniforms = () => ({ ...MOOD_UNIFORMS, fogDensity: MOOD_UNIFORMS.uHazeDensity, uTime: clock });

/** Whirls of dust that wander over the flats. */
function devils(terrain: Terrain): InstancedMesh {
  const track = terrain.track, spots = [[130, -1, 90], [1210, 1, 70], [1330, 1, 95], [2070, -1, 80], [2680, 1, 75]] as const, mesh = new InstancedMesh(new PlaneGeometry(1, 1, 1, 14).translate(0, 0.5, 0), new ShaderMaterial({
    transparent: true, depthWrite: false, side: 2, uniforms: uniforms(),
    vertexShader: /* glsl */ `uniform float uTime; attribute float aSeed; varying vec2 vUv; varying vec3 vRel; varying float vSeed;
void main() { vUv = uv; vSeed = aSeed; vec3 c = instanceMatrix[3].xyz; float h = instanceMatrix[1].y, t = uTime * 0.11 + aSeed * 40.0; c.xz += vec2(sin(t), cos(t * 0.73)) * 26.0;
  vec2 to = normalize(cameraPosition.xz - c.xz + 1e-3), r = vec2(-to.y, to.x); float y = uv.y, wide = h * (0.045 + 0.13 * y * y + 0.10 * exp(-y * 14.0)); vec2 lean = vec2(sin(uTime * 0.6 + y * 3.4 + aSeed * 9.0), cos(uTime * 0.5 + y * 2.7)) * h * 0.075 * y;
  vec3 w = c + vec3(r.x * position.x * 2.0 * wide + lean.x, y * h, r.y * position.x * 2.0 * wide + lean.y); vRel = w - cameraPosition; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }`,
    fragmentShader: /* glsl */ `${PARS}
void main() { float x = vUv.x * 2.0 - 1.0, y = vUv.y, edge = 1.0 - x * x; if (edge <= 0.0) discard; float turn = asin(clamp(x, -1.0, 1.0));
  float n = vnoise(vec2(turn * 2.2 + uTime * 3.2 + vSeed * 30.0, y * 9.0 - uTime * 1.1)) * 0.6 + vnoise(vec2(turn * 5.0 + uTime * 5.5, y * 24.0 - uTime * 2.3)) * 0.4; float a = edge * smoothstep(0.22, 0.8, n) * (1.0 - smoothstep(0.35, 1.0, y)) * smoothstep(0.0, 0.03, y) * 0.55 + edge * exp(-y * 18.0) * 0.28;
  vec3 lit = mix(vec3(0.62, 0.33, 0.19), vec3(0.92, 0.62, 0.42), n) * (0.30 + dot(hazeColour(vec3(0.0, 0.0, 1.0)), vec3(0.8))), c = mix(lit, hazeColour(normalize(vRel)), clamp(hazeAmount(vRel, cameraPosition.y, fogDensity) + 0.12, 0.0, 1.0)); gl_FragColor = vec4(c, a * (1.0 - smoothstep(500.0, 900.0, length(vRel)))); }`,
  }), spots.length), m = new Matrix4(), seed = new Float32Array(spots.length);
  spots.forEach(([s, side, out], i) => { const p = track.pointAt(s, side * (wallAt(track, s, side) + out)), h = 26 + (i * 37 % 22); mesh.setMatrixAt(i, m.makeScale(h, h, h).setPosition(p.x, terrain.height(p.x, p.z) - 0.5, p.z)); seed[i] = (i * 0.618) % 1; });
  mesh.geometry.setAttribute('aSeed', new InstancedBufferAttribute(seed, 1)); mesh.frustumCulled = false; mesh.renderOrder = 3; return mesh;
}

/** Thin white trails high up, and rain falling out of one dark cloud beyond the last mesas. Only under a clear sky. */
function farSky(): Mesh {
  const pos: number[] = [], uv: number[] = [], kind: number[] = [], idx: number[] = [], quad = (a: number[], b: number[], c: number[], d: number[], k: number): void => { const o = pos.length / 3; pos.push(...a, ...b, ...c, ...d); uv.push(0, 0, 1, 0, 1, 1, 0, 1); for (let i = 0; i < 4; i++) kind.push(k); idx.push(o, o + 1, o + 2, o, o + 2, o + 3); };
  const trail = (x0: number, z0: number, x1: number, z1: number, y: number, w: number, k: number): void => { const l = Math.hypot(x1 - x0, z1 - z0), nx = (-(z1 - z0) / l) * w, nz = ((x1 - x0) / l) * w; quad([x0 - nx, y, z0 - nz], [x1 - nx, y, z1 - nz], [x1 + nx, y, z1 + nz], [x0 + nx, y, z0 + nz], k); };
  trail(-1200, -5200, 4200, -1900, 2300, 34, 0.1); trail(5200, 900, 2300, -3600, 2600, 22, 0.35); quad([3300, -60, -6100], [7100, -60, -3300], [7100, 1500, -3300], [3300, 1500, -6100], 1);
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new Float32BufferAttribute(uv, 2)); g.setAttribute('aSeed', new Float32BufferAttribute(kind, 1)); g.setIndex(idx);
  const mesh = new Mesh(g, new ShaderMaterial({ transparent: true, depthWrite: false, side: 2, uniforms: uniforms(),
    vertexShader: 'attribute float aSeed; varying vec2 vUv; varying vec3 vRel; varying float vSeed; void main() { vUv = uv; vSeed = aSeed; vec3 w = (modelMatrix * vec4(position, 1.0)).xyz; vRel = w - cameraPosition; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }',
    fragmentShader: /* glsl */ `${PARS}
void main() { vec3 haze = hazeColour(normalize(vRel)); float a; vec3 c;
  if (vSeed < 0.9) { float y = abs(vUv.y * 2.0 - 1.0), old = 1.0 - vUv.x, puff = vnoise(vec2(vUv.x * 190.0, vSeed * 40.0)) * 0.5 + vnoise(vec2(vUv.x * 60.0, vUv.y * 3.0)) * 0.5, w = mix(0.22, 0.95, old); a = (1.0 - smoothstep(w * 0.3, w, y + (puff - 0.5) * 0.5 * old)) * smoothstep(0.0, 0.25, vUv.x) * (1.0 - smoothstep(0.985, 1.0, vUv.x)) * mix(0.75, 0.30, old); c = haze * 0.5 + vec3(0.75, 0.70, 0.68); }
  else { float x = vUv.x, y = vUv.y, side = smoothstep(0.0, 0.30, x) * (1.0 - smoothstep(0.62, 1.0, x)), lump = fbm3(vec2(x * 7.0 + uTime * 0.002, y * 5.0)), cloud = smoothstep(0.52 + lump * 0.12, 0.72 + lump * 0.12, y) * (1.0 - smoothstep(0.80 + lump * 0.2, 1.0, y + 0.1)), rain = smoothstep(0.25, 0.75, vnoise(vec2(x * 46.0 + y * 5.0 + uTime * 0.01, y * 1.6)) * 0.6 + vnoise(vec2(x * 15.0 + y * 2.2, 3.0)) * 0.55) * (1.0 - smoothstep(0.58, 0.72, y)) * smoothstep(0.02, 0.2, y);
    a = side * clamp(cloud * 0.62 + rain * 0.42, 0.0, 0.72); c = mix(uHazeColour * vec3(0.42, 0.46, 0.60), haze, 0.25 + 0.3 * (1.0 - y)); }
  gl_FragColor = vec4(c, a); }` }));
  mesh.frustumCulled = false; mesh.renderOrder = 1; mesh.matrixAutoUpdate = false; return mesh;
}

export class DesertSky {
  readonly group = new Group();
  private readonly heli: Group; private readonly rotor: Mesh; private readonly tail: Mesh; private readonly drones: Mesh[] = []; private readonly hover: Vector3[] = [];
  private readonly lane = new Float32Array(HELI_POINTS * 3); private readonly lap: number;
  private readonly weeds: InstancedMesh; private readonly ways = new Float32Array(WEEDS * STOPS * 3); private readonly pace = new Float32Array(WEEDS * 3);
  private readonly m = new Matrix4(); private readonly q = new Quaternion(); private readonly p = new Vector3(); private readonly size = new Vector3(); private readonly axis = new Vector3();

  constructor(terrain: Terrain, models: Map<string, MeshAsset>, paint: Material) {
    const track = terrain.track, craft = heliParts(models, paint); this.heli = craft.group; this.rotor = craft.rotor; this.tail = craft.tail; this.lap = track.length;
    // It flies above the course, higher over the canyon, so it never meets a mountain.
    for (let i = 0; i < HELI_POINTS; i++) { const s = (i / HELI_POINTS) * track.length, p = track.pointAt(s), zone = track.zone[track.index(s)]!; this.lane.set([p.x, p.y + (zone === 'canyon' || zone === 'arch' ? 64 : 44), p.z], i * 3); }
    for (let k = 0; k < 4; k++) for (let c = 0; c < 3; c++) { const old = this.lane.slice(); for (let i = 0; i < HELI_POINTS; i++) { const at = (j: number): number => old[((i + j + HELI_POINTS) % HELI_POINTS) * 3 + c]!; this.lane[i * 3 + c] = (at(-1) + at(0) * 2 + at(1)) / 4; } }
    const body = drone().build(), shell = new MeshStandardMaterial({ vertexColors: true, roughness: 0.5 });
    corners(track).filter((_, i) => i % 2 === 0).slice(0, 5).forEach((c) => { const out = wallAt(track, c.s, c.side) + 2.5, p = track.pointAt(c.s, c.side * out), mesh = new Mesh(body, shell); mesh.frustumCulled = true; this.drones.push(mesh); this.hover.push(new Vector3(p.x, terrain.height(p.x, p.z) + 7.5, p.z)); mesh.rotation.y = Math.atan2(-c.side * -p.tz, -c.side * p.tx); this.group.add(mesh); });
    this.weeds = new InstancedMesh(tumbleweed(9), new MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }), WEEDS); this.weeds.castShadow = true; this.weeds.frustumCulled = false; this.plan(terrain);
    this.group.add(this.heli, this.weeds, devils(terrain)); if ((mood.rain ?? 0) < 0.05 && mood.hazeDensity < 0.0008 && mood.night < 0.5 && !mood.snow) this.group.add(farSky());
    this.update(0);
  }

  /** Each weed rolls along its own way behind the banks and never crosses onto the course. */
  private plan(terrain: Terrain): void {
    const track = terrain.track, r = mulberry32(12), open = [...zoneRuns(track, 'flats'), ...zoneRuns(track, 'dunes'), ...zoneRuns(track, 'wash')].filter(([a, b]) => b - a > 90);
    for (let i = 0; i < WEEDS; i++) {
      const [a, b] = open[i % open.length]!, span = 55 + r() * 40, s0 = a + 5 + r() * Math.max(0, b - a - span - 10), side = r() < 0.5 ? -1 : 1, o0 = 1.6 + r() * 5, o1 = 1.6 + r() * 14;
      for (let k = 0; k < STOPS; k++) { const t = k / (STOPS - 1), s = s0 + t * span, p = track.pointAt(s, side * (wallAt(track, s, side) + margin(track, s) + o0 + (o1 - o0) * t + Math.sin(t * 7 + i) * 0.8)); this.ways.set([p.x, terrain.height(p.x, p.z), p.z], (i * STOPS + k) * 3); }
      this.pace[i * 3] = (2.6 + r() * 2.4) / span; this.pace[i * 3 + 1] = r(); this.pace[i * 3 + 2] = 0.75 + r() * 0.7;
    }
  }

  update(time: number): void {
    clock.value = time % 4000; const f = (((time * HELI_SPEED) / this.lap) % 1) * HELI_POINTS, i = Math.floor(f) % HELI_POINTS, j = (i + 1) % HELI_POINTS, k = (i + 4) % HELI_POINTS, u = f - Math.floor(f), L = this.lane, heli = this.heli;
    heli.position.set(L[i * 3]! + (L[j * 3]! - L[i * 3]!) * u, L[i * 3 + 1]! + (L[j * 3 + 1]! - L[i * 3 + 1]!) * u + Math.sin(time * 0.4) * 2, L[i * 3 + 2]! + (L[j * 3 + 2]! - L[i * 3 + 2]!) * u);
    // Eases round to where the lane is going.
    const want = Math.atan2(L[k * 3]! - heli.position.x, L[k * 3 + 2]! - heli.position.z); let turn = (want - heli.rotation.y) % 6.28319; if (turn > 3.14159) turn -= 6.28319; if (turn < -3.14159) turn += 6.28319; heli.rotation.set(0.14, heli.rotation.y + turn * 0.03, Math.max(-0.35, Math.min(0.35, -turn * 0.9)), 'YXZ');
    this.rotor.rotation.y = (time * 31) % 6.28319; this.tail.rotation.x = (time * 53) % 6.28319;
    for (let d = 0; d < this.drones.length; d++) { const h = this.hover[d]!, a = time * 0.5 + d * 2; this.drones[d]!.position.set(h.x + Math.sin(a) * 0.8, h.y + Math.sin(a * 1.7) * 0.5, h.z + Math.cos(a * 0.8) * 0.8); }
    for (let w = 0; w < WEEDS; w++) {
      const t = (time * this.pace[w * 3]! + this.pace[w * 3 + 1]!) % 1, g = t * (STOPS - 1), a = Math.min(STOPS - 2, Math.floor(g)), o = (w * STOPS + a) * 3, v = g - a, W = this.ways, big = this.pace[w * 3 + 2]!, dx = W[o + 3]! - W[o]!, dz = W[o + 5]! - W[o + 2]!, len = Math.hypot(dx, dz) || 1, gone = g * len, size = big * Math.min(1, t * 14, (1 - t) * 14);
      // Light things bounce: short hops, higher when the wind picks up.
      const hop = Math.abs(Math.sin(gone * 0.55)) ** 1.4 * 0.42 * big; this.p.set(W[o]! + dx * v, W[o + 1]! + (W[o + 4]! - W[o + 1]!) * v + 0.42 * size + hop, W[o + 2]! + dz * v); this.axis.set(dz / len, 0, -dx / len); this.q.setFromAxisAngle(this.axis, gone / 0.45 / big); this.weeds.setMatrixAt(w, this.m.compose(this.p, this.q, this.size.setScalar(Math.max(0.001, size))));
    }
    this.weeds.instanceMatrix.needsUpdate = true;
  }
}
