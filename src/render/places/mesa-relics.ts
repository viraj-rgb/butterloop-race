import { InstancedBufferAttribute, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Object3D, PlaneGeometry, ShaderMaterial } from 'three';
import { MOOD_UNIFORMS } from '../environment.ts';
import { HAZE_GLSL } from '../shader-chunks.ts';
import { mulberry32 } from '../../core/math.ts';
import type { Terrain } from '../../core/terrain.ts';
import type { Kit } from '../kit.ts';
import { MeshBuilder } from '../mesh-builder.ts';
import { tweakShader } from '../shader-chunks.ts';
import { type Chunks, decal, pose, sag, type V3 } from './docks-chunks.ts';
import { corner, wallAt, zoneRuns } from './docks-plan.ts';
import { type Landmarks, lie, margin } from './mesa-plan.ts';
import { MESA_SIGN, signCell } from './mesa-signs.ts';

/** Old things of the desert: windmill, water tower, mine headframe, poles, a dead petrol station, a bus, a bridge. */

const RUST = ['#7a3b22', '#8a4a2a', '#5e3322', '#9a5a34'] as const;

function windmillTower(kit: Kit): void {
  const m = kit.get('metal').colour('#8e8f8c');
  for (const [x, z] of [[-1.6, -1.6], [1.6, -1.6], [1.6, 1.6], [-1.6, 1.6]] as const) m.bar([x, -0.6, z], [x * 0.2, 11, z * 0.2], 0.06, 5);
  for (let i = 0; i < 5; i++) { const y = 1 + i * 2.1, k = 1 - y / 11 * 0.8; for (const [a, b] of [[[-1, -1], [1, -1]], [[1, -1], [1, 1]], [[1, 1], [-1, 1]], [[-1, 1], [-1, -1]]] as const) m.bar([a[0] * 1.6 * k, y, a[1] * 1.6 * k], [b[0] * 1.6 * k, y, b[1] * 1.6 * k], 0.035, 4); }
  m.box(0, 11, 0, 0.6, 0.6, 1.4).bar([0, 11.3, 0.6], [0, 11.3, 3.4], 0.05, 4); m.colour('#b9b6ad').box(0, 10.8, 3.4, 0.05, 1.2, 1.4);
  m.colour('#555').bar([0, 0, 0], [0, 11, 0], 0.04, 4);
  kit.get('metal').colour('#6f6a60').cylinder(4, -0.7, 0, 2.2, 2.2, 1.5, 16, false); kit.get('paint').colour('#3a4a4f').cylinder(4, 0.6, 0, 2.15, 2.15, 0.02, 16);
}

/** The wheel of the windmill: a separate mesh so it can turn. */
function windmillWheel(): Mesh {
  const b = new MeshBuilder().colour('#c3c0b7');
  for (let i = 0; i < 18; i++) { const a = (i / 18) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); b.quad([c * 0.4, s * 0.4, 0], [c * 2.0 + s * 0.12, s * 2.0 - c * 0.12, 0.05], [c * 2.0 - s * 0.18, s * 2.0 + c * 0.18, 0.05], [c * 0.4, s * 0.4, 0]); b.bar([c * 2.0, s * 2.0, 0], [Math.cos(a + 0.35) * 2.0, Math.sin(a + 0.35) * 2.0, 0], 0.025, 3); }
  b.colour('#6a6a66').cylinder(0, -0.25, 0, 0.3, 0.3, 0.5, 8);
  const m = new Mesh(b.build(), new MeshStandardMaterial({ vertexColors: true, metalness: 0.5, roughness: 0.6, side: 2 })); m.castShadow = true; return m;
}

function waterTower(kit: Kit): void {
  const w = kit.get('wood').colour('#7a5e44');
  for (const [x, z] of [[-2.4, -2.4], [2.4, -2.4], [2.4, 2.4], [-2.4, 2.4]] as const) w.box(x, -0.9, z, 0.3, 9.9, 0.3);
  for (const y of [3, 6]) { w.bar([-2.4, y, -2.4], [2.4, y + 2.5, -2.4], 0.07, 4).bar([2.4, y, 2.4], [-2.4, y + 2.5, 2.4], 0.07, 4).bar([-2.4, y, 2.4], [-2.4, y + 2.5, -2.4], 0.07, 4).bar([2.4, y, -2.4], [2.4, y + 2.5, 2.4], 0.07, 4); }
  w.colour('#8a6a4c').box(0, 9, 0, 5.6, 0.3, 5.6).cylinder(0, 9.3, 0, 2.6, 2.6, 4.2, 18, false);
  for (let i = 0; i < 4; i++) kit.get('metal').colour('#3b3a38').cylinder(0, 9.6 + i * 1.0, 0, 2.63, 2.63, 0.1, 18, false);
  kit.get('wood').colour('#5a4636').roof(0, 13.5, 0, 6, 6, 1.6, 0.1, 0, 0.1, 6);
  kit.get('metal').colour('#4a4844').bar([2.6, 9.6, 0], [2.6, 0, 0], 0.12, 6);
}

/** Footings run 1.8 m into the ground, and the cart track follows it: `ground` gives its height at a local x. */
function headframe(kit: Kit, ground: (x: number) => number): void {
  const t = kit.get('wood').colour('#5d4532'), m = kit.get('metal');
  for (const x of [-2.2, 2.2]) { t.bar([x, -1.8, -2], [x * 0.5, 16, 0], 0.28, 5).bar([x, -1.8, 2], [x * 0.5, 16, 0], 0.28, 5).bar([x, -1.8, 7], [x * 0.5, 15, 0], 0.24, 5); }
  for (let i = 1; i < 5; i++) { const y = i * 3.2, k = 1 - y / 16 * 0.5; t.bar([-2.2 * k, y, -2 * (1 - y / 16)], [2.2 * k, y, -2 * (1 - y / 16)], 0.12, 4).bar([-2.2 * k, y, 2 * (1 - y / 16)], [2.2 * k, y, 2 * (1 - y / 16)], 0.12, 4); }
  m.colour('#5a5752').cylinder(0, 15.6, 0, 1.6, 1.6, 0.25, 18).box(-1.2, 16.0, 0, 0.3, 0.3, 0.6);
  m.colour('#40403c').bar([0, 17.2, 0.1], [0, 1, 9], 0.03, 3);
  // Ore bin and the hoist house behind it.
  t.colour('#6f553d').box(0, -1.8, 12, 6, 6.3, 6, 0.7, 1); kit.get('metal').colour(RUST[0]).gable(0, 4.5, 12, 6.6, 6.6, 1.6, 0.1);
  t.colour('#5d4532').box(5.5, -1.8, 4, 3, 4.8, 4, 0.7, 1);
  // A short run of track with an ore cart.
  for (let i = 0; i < 14; i++) t.colour('#4a3a2c').box(-6 - i * 0.9, ground(-6 - i * 0.9), 0, 0.2, 0.1, 1.5);
  for (const z of [-0.5, 0.5]) for (let i = 0; i < 13; i++) { const x = -6 - i * 0.9; m.colour('#6b6358').bar([x, ground(x) + 0.14, z], [x - 0.9, ground(x - 0.9) + 0.14, z], 0.04, 4); }
  const cy = ground(-9);
  m.colour(RUST[1]).box(-9, cy + 0.45, 0, 1.6, 0.9, 1.1, 0.6, 1); for (const x of [-9.6, -8.4]) for (const z of [-0.5, 0.5]) m.colour('#2a2826').cylinder(x, cy + 0.3, z, 0.28, 0.28, 0.01, 8);
}

function pole(kit: Kit): void {
  kit.get('wood').colour('#5e4a38').cylinder(0, -0.6, 0, 0.14, 0.11, 8.6, 6).box(0, 7.4, 0, 2.2, 0.12, 0.14);
  for (const x of [-0.9, -0.3, 0.3, 0.9]) kit.get('paint').colour('#9db7c0').cylinder(x, 7.52, 0, 0.05, 0.04, 0.16, 5);
}

function station(kit: Kit, r: () => number): void {
  const c = kit.get('plaster').colour('#d9cdb5'), p = kit.get('paint'), m = kit.get('metal');
  // Shop: peeling walls, boarded windows, a door hanging open.
  c.box(-8, -0.6, 0, 9, 4.2, 7, 0.7, 1); kit.get('wood').colour('#6f553d').box(-8, 3.6, 0, 9.6, 0.3, 7.6);
  for (const z of [-2, 1.2]) { p.colour('#1a1816').box(-3.45, 0.9, z, 0.05, 1.5, 1.8); kit.get('wood').colour('#8a6a4c').bar([-3.4, 0.95, z - 0.9], [-3.4, 2.35, z + 0.9], 0.08, 4).bar([-3.4, 2.35, z - 0.9], [-3.4, 0.95, z + 0.9], 0.08, 4); }
  decal(kit.get('glow').colour('#f0e8d8'), [-3.4, 2.75, 3.2], [-3.4, 2.75, -3.2], [-3.4, 3.55, -3.2], [-3.4, 3.55, 3.2], signCell(MESA_SIGN.cafe));
  // Canopy on two posts over a pump island.
  for (const z of [-4, 4]) m.colour('#b8b2a4').box(4, -0.6, z, 0.35, 5.2, 0.35);
  p.colour('#c7bba2').box(4, 4.6, 0, 7, 0.6, 11).colour('#a3281c').box(4, 4.6, 5.52, 7.02, 0.6, 0.03).box(4, 4.6, -5.52, 7.02, 0.6, 0.03);
  kit.get('concrete').colour('#9c968a').box(4, -0.5, 0, 1.6, 0.68, 7);
  for (const z of [-1.6, 1.6]) { p.colour(r() < 0.5 ? '#a3281c' : '#d8d2c2').box(4, 0.18, z, 0.7, 1.7, 0.5, 0.6, 1); p.colour('#1a1816').box(4.36, 1.1, z, 0.02, 0.4, 0.3); m.colour('#222').bar([4.36, 1.0, z + 0.25], [4.6, 0.6, z + 0.5], 0.03, 3); }
  // Tall sign on a pole by the road.
  m.colour('#8b8478').cylinder(12, -1.5, -6, 0.15, 0.12, 9, 8); p.colour('#e6dcc4').box(12, 6.2, -6, 0.2, 1.8, 4.2);
  decal(kit.get('glow').colour('#ffffff'), [12.11, 6.5, -4.2], [12.11, 6.5, -7.8], [12.11, 7.6, -7.8], [12.11, 7.6, -4.2], signCell(MESA_SIGN.fuel));
  decal(kit.get('glow').colour('#ffffff'), [11.89, 6.5, -7.8], [11.89, 6.5, -4.2], [11.89, 7.6, -4.2], [11.89, 7.6, -7.8], signCell(MESA_SIGN.fuel));
  for (let i = 0; i < 4; i++) p.colour('#3a3836').cylinder(-2 + r() * 3, 0, 6 + r() * 2, 0.29, 0.29, 0.88, 8);
}

function bus(kit: Kit, r: () => number): void {
  const p = kit.get('metal'), body = RUST[Math.floor(r() * RUST.length)]!;
  p.colour(body).box(0, 0.35, 0, 2.5, 2.6, 11, 0.6, 1).colour('#c9a227', 0.55).box(0, 1.2, 0, 2.52, 0.5, 10.9);
  for (let i = 0; i < 8; i++) kit.get('paint').colour('#151412').box(1.26, 1.85, -4.4 + i * 1.2, 0.03, 0.75, 0.95).box(-1.26, 1.85, -4.4 + i * 1.2, 0.03, 0.75, 0.95);
  kit.get('paint').colour('#151412').box(0, 1.6, -5.52, 2.2, 1.1, 0.03);
  p.colour('#3b3632').box(0, 0, -3.8, 2.2, 0.4, 1.0).box(0, 0, 3.8, 2.2, 0.4, 1.0);
}

function bridge(kit: Kit): void {
  const w = kit.get('wood');
  for (let i = 0; i < 40; i++) w.colour('#7a6048', 0.75 + (i % 4) * 0.08).box((i % 2) * 0.04, 2.0, -15.6 + i * 0.8, 3.2, 0.1, 0.72);
  for (let i = 0; i <= 5; i++) { const z = -15 + i * 6; for (const x of [-1.4, 1.4]) w.colour('#5d4532').box(x, -1.5, z, 0.25, 3.5, 0.25); w.bar([-1.4, -1.0, z], [1.4, 1.8, z], 0.08, 4).bar([1.4, -1.0, z], [-1.4, 1.8, z], 0.08, 4); }
  for (const x of [-1.55, 1.55]) w.colour('#6f553d').box(x, 2.9, 0, 0.12, 0.12, 31).box(x, 2.1, 0, 0.1, 0.8, 0.1);
  for (let z = -15; z <= 15; z += 2) for (const x of [-1.55, 1.55]) w.box(x, 2.1, z, 0.1, 0.85, 0.1);
}

/** Concrete headwalls of the culvert where the road crosses the wash. */
function culvert(kit: Kit): void {
  const c = kit.get('concrete').colour('#a39d92');
  c.box(0, -0.6, 0, 5, 2.2, 0.5, 0.6, 1).box(-2.7, -0.6, 0.6, 0.4, 1.8, 1.6).box(2.7, -0.6, 0.6, 0.4, 1.8, 1.6);
  for (const x of [-1.2, 1.2]) { kit.get('paint').colour('#1a1714').cylinder(x, 0.2, 0.26, 0.55, 0.55, 0.02, 12); kit.get('metal').colour('#5a5650').cylinder(x, 0.2, 0.3, 0.62, 0.62, 0.02, 12, false); }
}

export interface Relics { group: Group; update(time: number): void }

export function buildRelics(chunks: Chunks, terrain: Terrain, marks: Landmarks): Relics {
  const live = new Group(), track = terrain.track, rnd = mulberry32(64);
  const at = (s: { x: number; y: number; z: number; yaw: number } | null, fn: (k: Kit) => void) => { if (s) chunks.at(pose(s.x, s.y, s.z, s.yaw), fn); };
  at(marks.windmill, windmillTower); at(marks.tower, waterTower); at(marks.headframe, (k) => headframe(k, (x) => { const h = marks.headframe!, [wx, wz] = corner(h, x, 0); return terrain.height(wx, wz) - h.y; })); at(marks.station, (k) => station(k, rnd)); if (marks.bus) { const b = marks.bus, l = lie(terrain, b); chunks.at(pose(b.x, l.y, b.z, b.yaw).multiply(new Matrix4().makeRotationX(l.pitch)), (k) => bus(k, rnd)); } at(marks.bridge, bridge);
  let wheel: Mesh | null = null;
  if (marks.windmill) { const w = marks.windmill; wheel = windmillWheel(); const holder = new Object3D(); holder.position.set(w.x, w.y + 11.3, w.z); holder.rotation.y = w.yaw; holder.add(wheel); wheel.position.z = -0.4; live.add(holder); }
  // Telegraph poles along the open stretches, wires sagging between them.
  let prev: V3[] | null = null;
  for (let s = 40; s < track.length - 40; s += 46) {
    const zone = track.zone[track.index(s)]; if (zone === 'canyon' || zone === 'arch') { prev = null; continue; }
    const o = wallAt(track, s, 1) + margin(track, s) + 9, p = track.pointAt(s, o), g = terrain.ground(p.x, p.z);
    if (g.outside < margin(track, s) + 3) { prev = null; continue; }
    const y = terrain.height(p.x, p.z), yaw = Math.atan2(-p.tx, -p.tz) + Math.PI / 2;
    chunks.at(pose(p.x, y, p.z, yaw), pole);
    const tops: V3[] = [-0.9, -0.3, 0.3, 0.9].map((x) => [p.x + Math.cos(yaw) * x, y + 7.6, p.z - Math.sin(yaw) * x]);
    if (prev && Math.hypot(prev[0]![0] - tops[0]![0], prev[0]![2] - tops[0]![2]) < 70) { const kit = chunks.kit(p.x, p.z); for (let i = 0; i < 4; i++) sag(kit.get('paint').colour('#1c1b1a'), prev[i]!, tops[i]!, 0.9, 0.012, 8); }
    prev = tops;
  }
  // Culvert headwalls each side of the wash crossing.
  for (const [a, b] of zoneRuns(track, 'wash')) { const s = (a + b) / 2 - 20; for (const side of [-1, 1]) { const p = track.pointAt(s, side * (wallAt(track, s, side) + margin(track, s) + 0.8)); chunks.at(pose(p.x, terrain.height(p.x, p.z), p.z, Math.atan2(-p.tx, -p.tz) + (side > 0 ? Math.PI / 2 : -Math.PI / 2)), culvert); } }
  // Vultures circling over the canyon on the late thermals.
  const bird = new MeshBuilder().colour('#1c1714'); bird.quad([-1.1, 0, 0.2], [0, 0, 0.3], [0, 0, -0.2], [-1.1, 0.05, -0.1]).quad([0, 0, 0.3], [1.1, 0, 0.2], [1.1, 0.05, -0.1], [0, 0, -0.2]).box(0, -0.08, 0, 0.2, 0.16, 0.9);
  const birdMat = tweakShader(new MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: 2 }), (sh) => { sh.uniforms.uT = flap; sh.vertexShader = 'uniform float uT;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed.y += abs(position.x) * 0.35 * sin(uT * 2.2 + instanceMatrix[3].x);'); });
  const flock = new InstancedMesh(bird.build(), birdMat, 7); flock.frustumCulled = false; live.add(flock);
  live.add(dust(terrain));
  const [ca, cb] = zoneRuns(track, 'canyon')[0] ?? [0, 100], centre = track.pointAt((ca + cb) / 2), m = new Matrix4();
  return {
    group: live,
    update: (time) => {
      flap.value = time; dustTime.value = time % 4000; if (wheel) wheel.rotation.z = time * 1.4;
      for (let i = 0; i < 7; i++) { const a = time * (0.09 + i * 0.006) + i * 0.9, r = 40 + i * 9, y = centre.y + 70 + i * 6 + Math.sin(time * 0.3 + i) * 4; m.makeRotationY(-a + Math.PI).setPosition(centre.x + Math.cos(a) * r, y, centre.z + Math.sin(a) * r); flock.setMatrixAt(i, m); }
      flock.instanceMatrix.needsUpdate = true;
    },
  };
}
const flap = { value: 0 };

const dustTime = { value: 0 };
/** Low sheets of blown dust drifting across the open stretches, soft and faint. */
function dust(terrain: Terrain): InstancedMesh {
  const track = terrain.track, rnd = mulberry32(99), n = 18, mesh = new InstancedMesh(new PlaneGeometry(1, 1), new ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { ...MOOD_UNIFORMS, fogDensity: MOOD_UNIFORMS.uHazeDensity, uTime: dustTime },
    vertexShader: /* glsl */ `uniform float uTime; attribute float aSeed; varying vec2 vUv; varying float vA; varying vec3 vRel;
void main() { vUv = uv * 2.0 - 1.0; float t = fract(uTime * 0.025 + aSeed); vec3 c = instanceMatrix[3].xyz + vec3(-60.0 + t * 120.0, 0.0, sin(t * 6.0 + aSeed * 9.0) * 6.0);
  float k = length(instanceMatrix[0].xyz); vA = sin(t * 3.14159); vec4 v = viewMatrix * vec4(c, 1.0); v.xy += position.xy * vec2(k, k * 0.35); v.y += k * 0.12; vRel = c - cameraPosition;
  vA *= smoothstep(8.0, 30.0, -v.z); gl_Position = projectionMatrix * v; }`,
    fragmentShader: /* glsl */ `uniform float fogDensity; varying vec2 vUv; varying float vA; varying vec3 vRel; ${HAZE_GLSL}
void main() { float r2 = dot(vUv, vUv); if (r2 > 1.0) discard; float a = (1.0 - r2) * (1.0 - r2) * vA * 0.13;
  vec3 c = mix(vec3(0.86, 0.62, 0.44), hazeColour(normalize(vRel)), 0.5); gl_FragColor = vec4(c, a); }`,
  }), n), seed = new Float32Array(n), m = new Matrix4();
  for (let i = 0; i < n; i++) {
    const s = rnd() * track.length, side = rnd() < 0.5 ? -1 : 1, p = track.pointAt(s, side * (wallAt(track, s, side) + 10 + rnd() * 50)), k = 14 + rnd() * 16;
    mesh.setMatrixAt(i, m.makeScale(k, k, k).setPosition(p.x, terrain.height(p.x, p.z) + 0.5, p.z)); seed[i] = rnd();
  }
  mesh.geometry.setAttribute('aSeed', new InstancedBufferAttribute(seed, 1)); mesh.frustumCulled = false; mesh.renderOrder = 3;
  return mesh;
}
