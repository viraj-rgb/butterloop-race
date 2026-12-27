import { AdditiveBlending, type BufferGeometry, Color, Group, InstancedBufferAttribute, InstancedMesh, Mesh, PlaneGeometry, ShaderMaterial } from 'three';
import { mulberry32 } from '../../core/math.ts';
import { QUAY } from '../../core/lands.ts';
import { mood, MOOD_UNIFORMS } from '../environment.ts';
import { Kit, type KitMaterials } from '../kit.ts';
import { HAZE_GLSL } from '../shader-chunks.ts';
import { type Chunks, type V3 } from './docks-chunks.ts';
import type { Halos } from './docks-lights.ts';
import { EXPRESS_X } from './docks-plan.ts';

/** The world beyond the port: a cable-stayed bridge, a big wheel, works with chimneys, ground to the horizon, and everything out there that moves. */

const BRIDGE = { z: -545, deck: 40, high: 138, from: -1250, to: 1000, pylons: [-330, 110] } as const, WHEEL = { x: -455, y: 56, z: 340, r: 44 } as const;

function bridge(chunks: Chunks, halos: Halos): void {
  const { z, deck, high, from, to, pylons } = BRIDGE;
  for (let x = from; x < to; x += 60) { const k = chunks.kit(x, z), p = k.get('paint').colour('#a9b0b6'); p.box(x + 30, deck - 2.4, z, 60, 2.4, 17, 0.6, 1).box(x + 30, deck, z - 8.6, 60, 1.3, 0.3).box(x + 30, deck, z + 8.6, 60, 1.3, 0.3); k.get('glow').colour('#ffb468', 1.5).box(x + 30, deck - 1.4, z + 8.8, 60, 0.18, 0.1); if (x % 120 === 0 || !pylons.some((q) => Math.abs(q - x) < 230)) { p.colour('#8f958f').box(x, -3, z, 5, deck + 1, 11, 0.5, 0.9); } }
  for (const x of pylons) {
    const k = chunks.kit(x, z), p = k.get('paint').colour('#cdd3d8'); p.box(x, -3, z, 16, 9, 34, 0.6, 1);
    for (const s of [-1, 1]) p.bar([x, 4, z + s * 15], [x, deck + 30, z + s * 9], 3.0, 8).bar([x, deck + 28, z + s * 9.2], [x, high, z + s * 1.4], 2.5, 8); p.box(x, deck - 5, z, 4, 3, 24).box(x, deck + 27, z, 4, 3.4, 20);
    // Stays fan out from the top; small lamps run down every other one.
    for (const s of [-1, 1]) for (let i = 1; i <= 12; i++) for (const e of [-7.8, 7.8]) { const a: V3 = [x, high - 4 - i * 2.4, z + e * 0.2], b: V3 = [x + s * i * 17.5, deck + 0.4, z + e]; k.get('paint').colour('#dfe6ec').bar(a, b, 0.34, 4); if (e > 0 && i % 3 === 0) for (let q = 1; q < 7; q++) { const t = q / 7; halos.add(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, 2.2, '#8fd0ff', 0.5); } }
    for (let y = 10; y < high; y += 12) for (const s of [-1, 1]) halos.add(x + 3.4, y, z + s * (15 - (y / high) * 12), 4, '#6fb4ff', 0.45); halos.add(x, high + 3, z, 7, '#ff2a1a', 1.4); for (const s of [-1, 1]) k.get('glow').colour('#9fd4ff', 1.6).box(x + 2.8, deck + 6, z + s * 11.8, 0.2, 22, 0.8);
  }
}

/** Works, tanks and chimneys inland, where the lap looks away from the water. Returns where smoke rises. */
function works(chunks: Chunks, halos: Halos): V3[] {
  const r = mulberry32(3131), smoke: V3[] = [], y0 = QUAY.deck - 0.4;
  const chimney = (x: number, z: number, h: number) => { const p = chunks.kit(x, z).get('paint'); for (let i = 0; i < 8; i++) p.colour(i > 4 ? (i % 2 ? '#c23a2a' : '#e6e2da') : '#b5b0a6', 0.9).cylinder(x, y0 + (i * h) / 8, z, 4.4 - i * 0.26, 4.14 - i * 0.26, h / 8, 12, i === 7); for (const f of [0.55, 1]) for (const a of [0, 2.1, 4.2]) halos.add(x + Math.cos(a) * 4, y0 + h * f, z + Math.sin(a) * 4, 3.4, '#ff2a1a', 1.3); smoke.push([x, y0 + h, z]); };
  chimney(1020, 250, 120); chimney(1056, 262, 98); chimney(560, 760, 110); chimney(-10, 830, 88);
  const plant = (cx: number, cz: number) => {
    for (let i = 0; i < 16; i++) { const x = cx + (r() - 0.5) * 190, z = cz + (r() - 0.5) * 110, k = chunks.kit(x, z), p = k.get('paint').colour(['#9aa3a8', '#8d8a80', '#a3aeb0'][i % 3]!, 0.8), h = 14 + r() * 40, kind = i % 4;
      if (kind === 0) p.cylinder(x, y0, z, 3.4, 3.4, h, 12); else if (kind === 1) p.cylinder(x, y0, z, 13, 13, 11, 20); else if (kind === 2) p.sphere(x, y0 + 11, z, 9, 14).cylinder(x, y0, z, 4, 3, 5, 8); else { for (const e of [-6, 6]) for (const o of [-6, 6]) p.bar([x + e, y0, z + o], [x + e, y0 + h, z + o], 0.35, 4); for (let y = 6; y < h; y += 7) { p.box(x, y0 + y, z, 13, 0.5, 13); for (let q = 0; q < 3; q++) halos.add(x - 5 + q * 5, y0 + y + 2, z - 6, 2.0, q ? '#ffc070' : '#e8f0ff', 0.7); } }
      for (let y = 5; y < h && kind === 0; y += 6) halos.add(x - 3.6, y0 + y, z, 1.9, '#ffc070', 0.7); if (kind === 1) for (let a = 0; a < 6; a++) halos.add(x + Math.cos(a) * 13.2, y0 + 11.6, z + Math.sin(a) * 13.2, 1.8, '#e8f0ff', 0.6); }
    // Flare stack.
    const k = chunks.kit(cx + 60, cz); k.get('paint').colour('#8d8a80').cylinder(cx + 60, y0, cz + 40, 1.4, 0.8, 70, 8); k.get('glow').colour('#ff9a3a', 3).sphere(cx + 60, y0 + 73, cz + 40, 2.6, 8, 1.7); halos.add(cx + 60, y0 + 74, cz + 40, 26, '#ff8a3a', 0.8);
  };
  plant(1010, 60); plant(980, 420); plant(300, 720);
  return smoke;
}

/** Dark ground under the city to the east and south, so the port does not end in the air. */
function outskirts(chunks: Chunks): void { const y = QUAY.deck - 0.5; for (const [x0, z0, x1, z1] of [[876, QUAY.z - 3, 3200, 3200], [-30.6, 556, 876, 3200]] as const) { const b = chunks.kit((x0 + Math.min(x1, x0 + 400)) / 2, (z0 + Math.min(z1, z0 + 400)) / 2).get('concrete').colour('#4c4c4e'); b.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]); b.quad([x0, y - 6, z0], [x0, y - 6, z1], [x0, y, z1], [x0, y, z0]); } }

interface Route { readonly a: V3; readonly b: V3; readonly n: number; readonly speed: number; readonly colour: string; readonly size: number; /** Seconds between blinks, 0 for a steady lamp. */ readonly blink?: number }
/** Lamps that drive along straight lines: cars on the expressway and the bridge, aircraft over the bay. One draw, nothing on the processor. */
function traffic(routes: readonly Route[], time: { value: number }): InstancedMesh {
  const lit = mood.lamps ?? 1, n = routes.reduce((s, r) => s + r.n, 0), from = new Float32Array(n * 4), to = new Float32Array(n * 4), tint = new Float32Array(n * 4), c = new Color(), rnd = mulberry32(1212); let o = 0;
  for (const r of routes) { const len = Math.hypot(r.b[0] - r.a[0], r.b[1] - r.a[1], r.b[2] - r.a[2]); for (let i = 0; i < r.n; i++, o++) { from.set([...r.a, (i + rnd() * 0.8) / r.n], o * 4); to.set([...r.b, r.speed / len], o * 4); c.set(r.colour).multiplyScalar(r.blink ? 1.6 : Math.max(0.25, lit)); tint.set([c.r, c.g, c.b, r.size * (r.blink ? -1 : 1)], o * 4); } }
  const mat = new ShaderMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: { ...MOOD_UNIFORMS, fogDensity: MOOD_UNIFORMS.uHazeDensity, uTime: time },
    vertexShader: /* glsl */ `uniform float uTime; attribute vec4 aFrom, aTo, aTint; varying vec2 vUv; varying vec3 vTint, vRel;
void main() { vUv = uv * 2.0 - 1.0; float t = fract(aFrom.w + uTime * aTo.w), k = abs(aTint.w); vec3 c = mix(aFrom.xyz, aTo.xyz, t); vRel = c - cameraPosition; vec4 v = viewMatrix * vec4(c, 1.0); float grow = max(1.0, -v.z * 0.0030 / k); v.xy += position.xy * k * grow;
  vTint = aTint.rgb * smoothstep(0.0, 0.02, t) * smoothstep(1.0, 0.98, t) / grow * (aTint.w < 0.0 ? step(0.86, fract(uTime * 0.8 + aFrom.w * 5.0)) * 4.0 + 0.15 : 1.0); gl_Position = projectionMatrix * v; }`,
    fragmentShader: /* glsl */ `uniform float fogDensity; varying vec2 vUv; varying vec3 vTint, vRel; ${HAZE_GLSL}
void main() { float r2 = dot(vUv, vUv); if (r2 > 1.0) discard; gl_FragColor = vec4(vTint * (exp(-r2 * 7.0) * 0.8 + exp(-r2 * 50.0) * 2.0) * (1.0 - 0.75 * hazeAmount(vRel, cameraPosition.y, fogDensity)), 1.0); }` });
  const m = new InstancedMesh(new PlaneGeometry(1, 1), mat, n); m.geometry.setAttribute('aFrom', new InstancedBufferAttribute(from, 4)); m.geometry.setAttribute('aTo', new InstancedBufferAttribute(to, 4)); m.geometry.setAttribute('aTint', new InstancedBufferAttribute(tint, 4)); m.frustumCulled = false; m.matrixAutoUpdate = false; m.renderOrder = 5; return m;
}

/** The big wheel across the bay: rim, spokes and cabins in lamps, turning once in a few minutes. */
function bigWheel(chunks: Chunks, mats: KitMaterials): Mesh {
  const k = new Kit(), g = k.get('glow'), { r } = WHEEL, at = (a: number, d: number, z = 0): V3 => [Math.cos(a) * d, Math.sin(a) * d, z], tones = ['#ff4f9a', '#a060ff', '#40b8ff', '#40ffc0'] as const, dim = 0.12 + 0.88 * (mood.lamps ?? 1);
  for (let i = 0; i < 48; i++) { const a = (i / 48) * Math.PI * 2, b = ((i + 1) / 48) * Math.PI * 2; for (const z of [-2, 2]) g.colour(tones[Math.floor(i / 12)]!, 1.7 * dim).bar(at(a, r, z), at(b, r, z), 0.32, 4); if (i % 2 === 0) g.colour(tones[Math.floor(i / 12)]!, 0.75 * dim).bar(at(a, 2), at(a, r), 0.16, 3); if (i % 3 === 0) g.colour('#ffe6b8', 1.5 * dim).sphere(...at(a, r + 2.4), 1.35, 7); }
  g.colour('#ffe6b8', 1.8 * dim).sphere(0, 0, 0, 3, 10); const legs = chunks.kit(WHEEL.x, WHEEL.z).get('paint').colour('#d9dfe4'); for (const s of [-1, 1]) for (const e of [-1, 1]) legs.bar([WHEEL.x + s * 6, WHEEL.y, WHEEL.z + e * 24], [WHEEL.x + s * 5, WHEEL.y, WHEEL.z], 0.9, 6).bar([WHEEL.x + s * 8, 0, WHEEL.z + e * 26], [WHEEL.x + s * 5, WHEEL.y, WHEEL.z], 1.1, 6);
  chunks.kit(WHEEL.x, WHEEL.z).get('concrete').colour('#5a5b5e').box(WHEEL.x, -2, WHEEL.z, 60, 5, 90);
  const geo = (k.build(mats).children[0] as Mesh).geometry as BufferGeometry, m = new Mesh(geo, mats.glow); m.position.set(WHEEL.x, WHEEL.y, WHEEL.z); m.rotation.y = Math.PI / 2; m.rotation.order = 'YXZ'; return m;
}

export interface Far { readonly live: Group; readonly smoke: readonly V3[]; update(time: number): void }
export function buildFar(chunks: Chunks, halos: Halos, mats: KitMaterials, time: { value: number }): Far {
  bridge(chunks, halos); outskirts(chunks); const smoke = works(chunks, halos), live = new Group(), wheel = bigWheel(chunks, mats), x = EXPRESS_X, y = 20.1, b = BRIDGE;
  const cars = traffic([
    ...[3.0, 6.0].flatMap((o): Route[] => [{ a: [x + o, y, 378], b: [x + o, y, -900], n: 26, speed: 24, colour: '#ff3018', size: 1.3 }, { a: [x - o, y, -900], b: [x - o, y, 378], n: 26, speed: 26, colour: '#fff0d2', size: 1.7 }]),
    ...[2.5, 6].flatMap((o): Route[] => [{ a: [b.from, b.deck + 1, b.z + o], b: [b.to, b.deck + 1, b.z + o], n: 34, speed: 22, colour: '#fff0d2', size: 2.4 }, { a: [b.to, b.deck + 1, b.z - o], b: [b.from, b.deck + 1, b.z - o], n: 34, speed: 23, colour: '#ff3018', size: 2.0 }]),
    { a: [-2600, 420, -1900], b: [2200, 560, -700], n: 2, speed: 62, colour: '#fff4e6', size: 7, blink: 1 }, { a: [2400, 330, 900], b: [-2300, 610, -1400], n: 2, speed: 70, colour: '#ff4030', size: 7, blink: 1 }, { a: [-1800, 70, 900], b: [-700, 260, -2600], n: 1, speed: 58, colour: '#fff4e6', size: 9, blink: 1 },
  ], time);
  live.add(wheel, cars); return { live, smoke, update: (t) => { wheel.rotation.z = (t * 0.02) % (Math.PI * 2); } };
}

