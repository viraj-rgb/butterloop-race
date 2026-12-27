import { InstancedBufferAttribute, InstancedMesh, Matrix4, NormalBlending, PlaneGeometry, ShaderMaterial } from 'three';
import { mulberry32 } from '../../core/math.ts';
import type { Terrain } from '../../core/terrain.ts';
import type { Track } from '../../core/track.ts';
import { mood, MOOD_UNIFORMS } from '../environment.ts';
import type { Kit } from '../kit.ts';
import type { LightField } from '../light-field.ts';
import { HAZE_GLSL } from '../shader-chunks.ts';
import { type Chunks, decal, pose, sag, SLOT, type V3, NEON_UV } from './docks-chunks.ts';
import { SIGNS } from './docks-labels.ts';
import { type Halos, lamp } from './docks-lights.ts';
import { lantern, put, wheel, type Yard } from './docks-parts.ts';
import type { People } from './docks-people.ts';
import { roofOf, shopHouse } from './docks-shops.ts';
import { type Box, clearance, settle, wallAt, zoneRuns } from './docks-plan.ts';

/** The night market: stalls, parasols, scooters, the crowd, food stalls, lanterns, cables, steam and people. */


export interface Market { steam: [number, number, number][]; shops: (Box & { y: number; front: number; tall: number; seed: number })[] }

/** Shop houses along both sides; pure numbers so the tests can check them. */
export function planMarket(track: Track, terrain: Terrain): Market {
  const shops: Market['shops'] = [], steam: Market['steam'] = [], rnd = mulberry32(4242);
  for (const [a, b] of zoneRuns(track, 'market')) for (const side of [-1, 1]) for (let s = a + 6; s < b - 8;) {
    const w = 8 + rnd() * 5, mid = s + w / 2, p = track.pointAt(mid, side * (wallAt(track, mid, side) + 6.5 + 5)), yaw = Math.atan2(-p.tx, -p.tz);
    const box = settle(terrain, { x: p.x, z: p.z, yaw, hx: 5, hz: w / 2 - 0.1 }, Math.cos(yaw) * side, -Math.sin(yaw) * side, 6, 8);
    if (box && !shops.some((o) => Math.hypot(o.x - box.x, o.z - box.z) < (o.hz + box.hz) * 0.95)) shops.push({ ...box, y: terrain.height(box.x, box.z), front: -side, tall: 2 + Math.floor(rnd() * 2.2), seed: Math.floor(rnd() * 1e6) });
    s += w + 0.2;
  }
  return { shops, steam };
}

const SKIN = ['#c98f6b', '#a8704e', '#e0b08e', '#7a4d33'] as const, CLOTH = ['#22262e', '#b3260f', '#ece9e2', '#24486f', '#d79a34', '#4a4f57', '#6d3a5e', '#2f6148'] as const;
export function person(kit: Kit, r: () => number): void {
  const p = kit.get('paint'), tall = 0.92 + r() * 0.16;
  p.colour('#1c1d22').bar([-0.1, 0, 0], [-0.1, 0.82 * tall, 0], 0.075, 3).bar([0.1, 0, 0], [0.1, 0.82 * tall, 0], 0.075, 3);
  p.colour(CLOTH[Math.floor(r() * CLOTH.length)]!).cylinder(0, 0.8 * tall, 0, 0.2, 0.22, 0.62 * tall, 6, false);
  p.bar([-0.24, 1.4 * tall, 0], [-0.27, 0.85 * tall, 0.06], 0.055, 3).bar([0.24, 1.4 * tall, 0], [0.27, 0.85 * tall, 0.06], 0.055, 3);
  p.colour(SKIN[Math.floor(r() * SKIN.length)]!).sphere(0, 1.58 * tall, 0, 0.115, 5, 1.15); p.colour('#141110').sphere(0, 1.63 * tall, 0.02, 0.12, 5, 0.85);
  if (r() < 0.25) kit.get('paint').colour(['#b3260f', '#24486f', '#111'][Math.floor(r() * 3)]!).cylinder(0, 1.95, 0, 0.02, 0.5, 0.05, 8).bar([0, 1.95, 0], [0.05, 1.3, 0.02], 0.012, 3);
}

/** Rising puffs over the food stalls, drawn without writing depth. */
export function steamMesh(points: readonly [number, number, number][], time: { value: number }, size = 1): InstancedMesh {
  const per = 4, n = Math.max(1, points.length * per), mesh = new InstancedMesh(new PlaneGeometry(1, 1), new ShaderMaterial({
    transparent: true, depthWrite: false, blending: NormalBlending, uniforms: { ...MOOD_UNIFORMS, fogDensity: MOOD_UNIFORMS.uHazeDensity, uTime: time, uSize: { value: size } },
    vertexShader: /* glsl */ `uniform float uTime, uSize; attribute float aPhase; varying vec2 vUv; varying float vLife; varying vec3 vRel;
void main() { vUv = uv * 2.0 - 1.0; float t = fract(uTime * 0.22 / sqrt(uSize) + aPhase); vLife = t; vec3 c = instanceMatrix[3].xyz + uSize * vec3(sin(aPhase * 40.0 + t * 3.0) * 0.3, t * 3.2, cos(aPhase * 30.0) * 0.3 * t);
  vec4 v = viewMatrix * vec4(c, 1.0); v.xy += position.xy * (0.5 + t * 1.6) * uSize; vRel = c - cameraPosition; gl_Position = projectionMatrix * v; }`,
    fragmentShader: /* glsl */ `uniform float fogDensity; varying vec2 vUv; varying float vLife; varying vec3 vRel; ${HAZE_GLSL}
void main() { float r2 = dot(vUv, vUv); if (r2 > 1.0) discard; float a = (1.0 - r2) * (1.0 - r2) * smoothstep(0.0, 0.15, vLife) * (1.0 - vLife) * 0.28;
  vec3 c = mix(vec3(0.55, 0.5, 0.6), hazeColour(normalize(vRel)), hazeAmount(vRel, cameraPosition.y, fogDensity)); gl_FragColor = vec4(c, a); }`,
  }), n), phase = new Float32Array(n), m = new Matrix4();
  points.forEach((p, i) => { for (let k = 0; k < per; k++) { mesh.setMatrixAt(i * per + k, m.makeTranslation(p[0], p[1], p[2])); phase[i * per + k] = k / per + i * 0.137; } });
  mesh.geometry.setAttribute('aPhase', new InstancedBufferAttribute(phase, 1)); mesh.count = points.length * per; mesh.frustumCulled = false; mesh.renderOrder = 6;
  return mesh;
}

/** A cart with a cloth roof: counter with pots and trays, a cook behind it, stools in front with people on them. Its front looks along local -x. */
function stall(k: Kit, d: Kit, r: () => number, index: number): void {
  const p = k.get('paint'), m = k.get('metal'), cloth = ['#a8322a', '#2c5078', '#b9792c', '#35684e', '#76405f'][index % 5]!, g = k.get('glow');
  for (const x of [-1.15, 1.15]) for (const z of [-1.55, 1.55]) p.colour('#5a3f2a').box(x, 0, z, 0.09, 2.45, 0.09); p.colour('#6b4a30').box(-0.55, 0.12, 0, 0.8, 0.86, 3.1, 0.6, 1).colour('#a98055').box(-0.72, 0.98, 0, 1.2, 0.06, 3.3); for (const z of [-1.1, 1.1]) for (const x of [-0.95, -0.2]) d.get('paint').colour('#17181a').bar([x, 0.24, z - 0.05], [x, 0.24, z + 0.05], 0.24, 10, true);
  // Two slopes of cloth with a hanging edge and the word for the dish on it.
  for (let i = 0; i < 6; i++) { const z0 = -1.8 + i * 0.6, z1 = z0 + 0.6; p.colour(i % 2 ? '#e6dfcf' : cloth); p.quad([-1.6, 2.32, z0], [-1.6, 2.32, z1], [0, 2.85, z1], [0, 2.85, z0]).quad([1.5, 2.32, z1], [1.5, 2.32, z0], [0, 2.85, z0], [0, 2.85, z1]).quad([-1.61, 2.02, z0], [-1.61, 2.02, z1], [-1.61, 2.34, z1], [-1.61, 2.34, z0]); p.colour('#4a3a30').quad([-1.6, 2.30, z1], [-1.6, 2.30, z0], [0, 2.83, z0], [0, 2.83, z1]); }
  for (const z of [-1.5, -0.5, 0.5, 1.5]) { lantern(g, -1.55, 1.80, z, 0.17, index % 2 ? '#ff5530' : '#ffc27a', 1.3); } g.colour('#fff0d2', 2.6); for (const z of [-0.8, 0.8]) g.sphere(-0.2, 2.2, z, 0.07, 6); 
  m.colour('#aeb3b6').cylinder(-0.55, 1.04, -0.9, 0.27, 0.27, 0.34, 12).cylinder(-0.55, 1.04, -0.2, 0.22, 0.24, 0.26, 12); p.colour('#26282b').box(-0.6, 1.04, 0.75, 0.7, 0.12, 1.1); g.colour('#ff6a2a', 0.8).box(-0.6, 1.165, 0.75, 0.6, 0.01, 1.0); for (let i = 0; i < 7; i++) d.get('paint').colour(i % 2 ? '#8a5a30' : '#b98a4a').box(-0.6, 1.18, 0.33 + i * 0.14, 0.55, 0.05, 0.07); for (let i = 0; i < 5; i++) d.get('paint').colour(['#a33a2c', '#c9a227', '#3f6a3f'][i % 3]!).cylinder(0.05, 1.04, -1.3 + i * 0.17, 0.045, 0.03, 0.24, 6);
  for (const z of [-1, 0, 1]) { p.colour('#a33a2c').cylinder(-1.75, 0.46, z, 0.17, 0.17, 0.07, 10); m.colour('#8f969a').bar([-1.75, 0, z], [-1.75, 0.46, z], 0.03, 5); } if (r() < 0.5) p.colour('#cfd6d8').box(0.9, 0, 1.0, 0.5, 0.75, 0.8, 0.7, 1);
}

/** Parasol over a round table with stools. */
function parasol(k: Kit, colour: string): void { const p = k.get('paint'); p.colour('#d6d0c0').bar([0, 0, 0], [0, 2.75, 0], 0.03, 6).cylinder(0, 0.72, 0, 0.5, 0.5, 0.05, 14).colour('#4a4d50').cylinder(0, 0, 0, 0.26, 0.22, 0.08, 10); for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4, b = a + Math.PI / 4, q = (t: number, y: number, s: number): V3 => [Math.cos(t) * s, y, Math.sin(t) * s]; p.colour(i % 2 ? '#e6dfcf' : colour); p.quad(q(b, 2.2, 1.45), q(a, 2.2, 1.45), [0, 2.75, 0], [0, 2.75, 0]).quad(q(b, 2.04, 1.46), q(a, 2.04, 1.46), q(a, 2.2, 1.45), q(b, 2.2, 1.45)); p.colour('#5a4a40').quad(q(a, 2.19, 1.44), q(b, 2.19, 1.44), [0, 2.74, 0], [0, 2.74, 0]); } for (let i = 0; i < 3; i++) p.colour('#2c5078').cylinder(Math.cos(i * 2.1) * 0.85, 0.4, Math.sin(i * 2.1) * 0.85, 0.16, 0.16, 0.06, 9).bar([Math.cos(i * 2.1) * 0.85, 0, Math.sin(i * 2.1) * 0.85], [Math.cos(i * 2.1) * 0.85, 0.4, Math.sin(i * 2.1) * 0.85], 0.03, 5); k.get('glow').colour('#ffd9a0', 2.4).sphere(0, 1.95, 0, 0.09, 6); }

/** Scooter on its stand. */
function scooter(k: Kit, colour: string): void { const p = k.get('paint'); wheel(k, 0, -0.62, 0.24, 0.1, 1); wheel(k, 0, 0.58, 0.24, 0.1, 1); wheel(k, 0, -0.62, 0.24, 0.1, -1); wheel(k, 0, 0.58, 0.24, 0.1, -1); p.colour(colour).box(0, 0.28, 0.45, 0.3, 0.42, 0.75, 0.8, 1).box(0, 0.26, -0.1, 0.32, 0.07, 0.6).bar([0, 0.3, -0.6], [0, 0.98, -0.38], 0.09, 6).box(0, 0.45, -0.42, 0.34, 0.5, 0.06).colour('#17181a').box(0, 0.7, 0.42, 0.26, 0.09, 0.66).bar([-0.3, 1.0, -0.38], [0.3, 1.0, -0.38], 0.022, 5); k.get('glow').colour('#ff2a1a', 1.2).box(0, 0.56, 0.84, 0.14, 0.07, 0.03); }

export function buildMarket(yard: Yard, track: Track, terrain: Terrain, market: Market, people: People, field: LightField, halos: Halos): void {
  const rnd = mulberry32(777), chunks = yard.big;
  market.shops.forEach((shop, i) => put(yard, pose(shop.x, shop.y, shop.z, shop.yaw), (k, d, world) => shopHouse(k, d, shop, i, field, halos, world)));
  for (const [a, b] of zoneRuns(track, 'market')) for (const side of [-1, 1]) {
    // Stalls with their backs to the road leave the pavement in front of the shops free for the crowd.
    let n = side > 0 ? 0 : 2; for (let s = a + 8; s < b - 6; s += 6.2 + rnd() * 3.4, n++) {
      const wall = wallAt(track, s, side), p = track.pointAt(s, side * (wall + 2.7)), along = Math.atan2(-p.tx, -p.tz), yaw = along + (side > 0 ? 0 : Math.PI), box = { x: p.x, z: p.z, yaw, hx: 1.75, hz: 1.9 }, r = rnd();
      if (clearance(terrain, box) < 0.8) continue;
      const y = terrain.height(p.x, p.z), sr = mulberry32(Math.floor(rnd() * 1e6)), at = (x: number, z: number): V3 => [p.x + x * Math.cos(yaw) + z * Math.sin(yaw), y, p.z - x * Math.sin(yaw) + z * Math.cos(yaw)];
      if (r < 0.58) { put(yard, pose(p.x, y, p.z, yaw), (k, d) => stall(k, d, sr, n)); market.steam.push([at(-0.55, -0.9)[0], y + 1.5, at(-0.55, -0.9)[2]], [at(-0.6, 0.7)[0], y + 1.3, at(-0.6, 0.7)[2]]); lamp(field, p.x, y + 2.0, p.z, '#ffb878', 3.2, 11); people.add(at(0.35, -0.4), yaw + Math.PI / 2, 'work', 'market'); for (const z of [-1, 0, 1]) if (rnd() < 0.72) people.add(at(-1.8, z), yaw - Math.PI / 2, 'sit', 'market'); }
      else if (r < 0.78) { put(yard, pose(p.x, y, p.z, yaw), (k) => parasol(k, ['#a8322a', '#2c5078', '#35684e'][n % 3]!)); lamp(field, p.x, y + 1.8, p.z, '#ffd09a', 2.6, 8); for (let i = 0; i < 3; i++) if (rnd() < 0.8) { const t = i * 2.1, q = at(Math.cos(t) * 0.85, Math.sin(t) * 0.85); people.add(q, yaw - t + Math.PI / 2, 'sit', 'market', 0.94); } }
      else if (r < 0.92) {
        // A scaffold deck above the boards: from here the race can be seen, and from the road the people on it.
        put(yard, pose(p.x, y, p.z, yaw), (k, d) => { const w = k.get('paint'); w.colour('#8a6a48').box(0, 1.02, 0, 2.5, 0.09, 3.5); for (const x of [-1.15, 1.15]) for (const z of [-1.65, 0, 1.65]) k.get('metal').colour('#9aa0a4').bar([x, 0, z], [x, 2.15, z], 0.035, 5); for (const h of [1.6, 2.1]) k.get('metal').bar([1.15, h, -1.65], [1.15, h, 1.65], 0.03, 5); w.colour(['#a8322a', '#2c5078', '#35684e'][n % 3]!).quad([1.2, 1.1, 1.7], [1.2, 1.1, -1.7], [1.2, 1.95, -1.7], [1.2, 1.95, 1.7]).quad([1.18, 1.1, -1.7], [1.18, 1.1, 1.7], [1.18, 1.95, 1.7], [1.18, 1.95, -1.7]); for (let i = 0; i < 4; i++) d.get('paint').colour('#8a6a48').box(-1.4 - i * 0.24, 0.78 - i * 0.24, 0, 0.26, 0.05, 0.9); });
        for (let i = 0; i < 7; i++) people.add([at(0.75 - (i % 2) * 0.8, -1.45 + i * 0.48)[0], y + 1.1, at(0.75 - (i % 2) * 0.8, -1.45 + i * 0.48)[2]], yaw - Math.PI / 2 + (rnd() - 0.5) * 0.9, i === 3 && rnd() < 0.6 ? 'umbrella' : 'stand', 'market', 0.9 + rnd() * 0.14); lamp(field, ...at(0, 0).map((v, i) => (i === 1 ? v + 3.4 : v)) as V3, '#ffd0a0', 4, 9);
      } else for (let i = 0; i < 4; i++) put(yard, pose(...at(0.2 + rnd() * 0.3, -1.5 + i * 0.85), yaw + Math.PI / 2 + (rnd() - 0.5) * 0.3), (k) => scooter(k, ['#a33a2c', '#dcd8cc', '#2c5078', '#b9972f'][(n + i) % 4]!));
    }
    // The crowd: strolling along, standing in knots, some under umbrellas.
    for (let s = a + 6; s < b - 5; s += 1.7 + rnd() * 1.5) {
      const off = 4.9 + rnd() * 1.3, p = track.pointAt(s, side * (wallAt(track, s, side) + off)); if (terrain.ground(p.x, p.z).outside < 4.2) continue; const along = Math.atan2(-p.tx, -p.tz), r = rnd(), at: V3 = [p.x, terrain.height(p.x, p.z), p.z];
      if (market.shops.some((o) => { const dx = p.x - o.x, dz = p.z - o.z, c = Math.cos(o.yaw), q = Math.sin(o.yaw); return Math.abs(dx * c - dz * q) < o.hx + 0.35 && Math.abs(dx * q + dz * c) < o.hz; })) continue;
      if (r < 0.45) people.add(at, along + (rnd() < 0.5 ? 0 : Math.PI) + (rnd() - 0.5) * 0.4, rnd() < 0.3 ? 'umbrella' : 'walk', 'market', 0.9 + rnd() * 0.15); else people.add(at, rnd() * 6.28, rnd() < 0.22 ? 'umbrella' : 'stand', 'market', 0.88 + rnd() * 0.17);
    }
  }
  // Cables, bulbs and lanterns across the street, tied to the houses.
  const left = market.shops.filter((s) => s.front > 0), right = market.shops.filter((s) => s.front < 0), tie = (s: Market['shops'][number], h: number): V3 => [s.x + Math.cos(s.yaw) * s.front * s.hx, s.y + h, s.z - Math.sin(s.yaw) * s.front * s.hx];
  left.forEach((a, i) => {
    const b = right.reduce((best, o) => (Math.hypot(o.x - a.x, o.z - a.z) < Math.hypot(best.x - a.x, best.z - a.z) ? o : best), right[0]!); if (!b || Math.hypot(b.x - a.x, b.z - a.z) > 58) return;
    const kit = chunks.kit((a.x + b.x) / 2, (a.z + b.z) / 2), wire = kit.get('paint').colour('#121316'), hs = Math.min(roofOf(a), roofOf(b)) - 0.4, low = Math.min(hs, 9.4 + (i % 3) * 0.6);
    if (i % 2) { sag(wire, tie(a, hs), tie(b, hs - 0.3), 1.2, 0.02, 10); sag(wire, tie(a, hs - 0.5), tie(b, hs - 0.9), 0.9, 0.016, 10); sag(wire, tie(a, low), tie(b, low), 1.1, 0.014, 26, (q) => kit.get('glow').colour('#ffd9a0', 2.2).sphere(q[0], q[1] - 0.12, q[2], 0.09, 5)); }
    else sag(wire, tie(a, low), tie(b, low), 1.2, 0.015, 15, (q, k) => { const c = k % 4 === 1 ? '#ffce7a' : k % 4 === 3 ? '#ff8ac0' : '#ff4a2a'; lantern(kit.get('glow'), q[0], q[1] - 0.46, q[2], 0.29, c, 1.5, 1.15); });
    lamp(field, (a.x + b.x) / 2, a.y + low - 1, (a.z + b.z) / 2, '#ffb090', 4, 16);
  });
  buildGate(yard, track, terrain, market, field, halos);
}

/** The market's gate: two painted columns and a double beam over the road, with the name in lights on both faces. */
function buildGate(yard: Yard, track: Track, terrain: Terrain, market: Market, field: LightField, halos: Halos): void {
  for (const [a, b] of zoneRuns(track, 'market')) for (const s of [a + 3, b - 4]) {
    const p = track.pointAt(s, 0), yaw = Math.atan2(-p.tx, -p.tz), left = wallAt(track, s, -1) + 1.7, right = wallAt(track, s, 1) + 1.7, legs = [-left, right].map((o) => track.pointAt(s, o)), high = 9.2;
    if (legs.some((q) => clearance(terrain, { x: q.x, z: q.z, yaw, hx: 0.7, hz: 0.7 }) < 0.75 || market.shops.some((o) => Math.hypot(o.x - q.x, o.z - q.z) < 3))) continue;
    put(yard, pose(p.x, p.y, p.z, yaw), (k, _, world) => {
      const c = k.get('paint'), mid = (right - left) / 2, wide = left + right; for (const x of [-left, right]) { k.get('concrete').colour('#8f8c86').box(x, -0.6, 0, 1.5, 1.4, 1.5); c.colour('#a83224').cylinder(x, 0.6, 0, 0.42, 0.36, high + 0.6, 14).colour('#17181a').cylinder(x, 0.7, 0, 0.47, 0.46, 0.9, 14); for (const y of [2.8, 5.2]) for (const z of [0.72, -0.72]) lantern(k.get('glow'), x, y, z, 0.27, '#ffb870'); }
      c.colour('#a83224').box(mid, high - 1.4, 0, wide - 0.4, 0.5, 0.42, 0.8, 1).box(mid, high + 0.7, 0, wide + 2.4, 0.6, 0.6, 0.8, 1).colour('#26282b').box(mid, high + 1.3, 0, wide + 3.2, 0.26, 1.0); for (const e of [-1, 1]) c.colour('#26282b').bar([mid + e * (wide / 2 + 1.6), high + 1.43, 0], [mid + e * (wide / 2 + 2.5), high + 1.85, 0], 0.2, 5);
      const n = k.get(SLOT.neon).colour('#ffffff', 2.4), cell = SIGNS.shop[8]!, sw = 9.6, sh = 3.0, y = high - 1.55; c.colour('#101116').box(mid, y - 0.1, 0, sw + 0.3, sh + 0.2, 0.66); decal(n, [mid - sw / 2, y, 0.35], [mid + sw / 2, y, 0.35], [mid + sw / 2, y + sh, 0.35], [mid - sw / 2, y + sh, 0.35], cell, NEON_UV); decal(n, [mid + sw / 2, y, -0.35], [mid - sw / 2, y, -0.35], [mid - sw / 2, y + sh, -0.35], [mid + sw / 2, y + sh, -0.35], cell, NEON_UV);
      for (let i = 0; i < 13; i++) { const x = -left + 1.4 + (i * (wide - 2.8)) / 12; if (Math.abs(x - mid) < sw / 2 + 0.3) continue; lantern(k.get('glow'), x, high - 1.85, 0, 0.3, i % 2 ? '#ff5530' : '#ffce7a'); }
      for (const o of [-6, 0, 6]) { const q = world(mid + o, high - 0.4, 0); lamp(field, ...q, '#ff5a78', 4, 17); } const h = world(mid, high, 0); halos.add(...h, 8, '#ff3d6e', 0.16);
    });
  }
}

/** Start gantry over the line, lettered in neon, and neon chevrons on the outside of every real corner. */
export function buildSignals(chunks: Chunks, track: Track, terrain: Terrain, field: LightField, halos: Halos): void {
  const s0 = 1.5, p = track.pointAt(s0, 0), yaw = Math.atan2(-p.tx, -p.tz), w = Math.max(wallAt(track, s0, -1), wallAt(track, s0, 1)) + 1.4, y = 7;
  chunks.at(pose(p.x, p.y, p.z, yaw), (kit) => {
    const t = kit.get('metal').colour('#3a3d42');
    for (const x of [-1, 1]) { kit.get('concrete').colour('#8f8c86').box(x * w, -0.5, 0, 1.8, 1.0, 1.8); for (const a of [-0.45, 0.45]) for (const b of [-0.45, 0.45]) t.bar([x * w + a, 0.4, b], [x * w + a, y + 1.9, b], 0.08, 6); for (let i = 0; i < 9; i++) t.bar([x * w - 0.45, 0.5 + i * 0.95, -0.45], [x * w + 0.45, 1.45 + i * 0.95, -0.45], 0.04, 4).bar([x * w - 0.45, 0.5 + i * 0.95, 0.45], [x * w + 0.45, 1.45 + i * 0.95, 0.45], 0.04, 4); }
    for (const yy of [y, y + 1.9]) for (const z of [-0.45, 0.45]) t.bar([-w, yy, z], [w, yy, z], 0.08, 6);
    const sw = Math.min(w * 1.6, 22), sh = sw / 8, neon = kit.get(SLOT.neon).colour('#ffffff', 2.6);
    decal(neon, [-sw / 2, y + 0.95 - sh / 2, 0.56], [sw / 2, y + 0.95 - sh / 2, 0.56], [sw / 2, y + 0.95 + sh / 2, 0.56], [-sw / 2, y + 0.95 + sh / 2, 0.56], SIGNS.gantry, NEON_UV);
    decal(neon, [sw / 2, y + 0.95 - sh / 2, -0.56], [-sw / 2, y + 0.95 - sh / 2, -0.56], [-sw / 2, y + 0.95 + sh / 2, -0.56], [sw / 2, y + 0.95 + sh / 2, -0.56], SIGNS.gantry, NEON_UV);
    kit.get('paint').colour('#0b0c10').box(0, y + 0.95 - sh / 2 - 0.1, 0, sw + 0.3, sh + 0.2, 1.0);
    for (let i = 0; i < 5; i++) kit.get('glow').colour(i < 3 ? '#ff2a1a' : '#30ff60', 2.5).sphere(-2 + i, y - 0.4, -0.5, 0.18, 8);
  });
  lamp(field, p.x, p.y + y, p.z, '#ff3a9a', mood.night === 1 ? 4.5 : 1.8, 22); // enough at night, but in daylight the road would turn pink
  halos.add(p.x, p.y + y + 0.9, p.z, 9, '#ff2f8e', 0.18);
  // Corners: group tight samples, then three boards on the outside facing oncoming cars.
  const n = track.count;
  for (let i = 0; i < n;) {
    if (Math.abs(track.curvature[i]!) < 1 / 70) { i++; continue; }
    let j = i, best = i; while (j < n && Math.abs(track.curvature[j]!) > 1 / 85) { if (Math.abs(track.curvature[j]!) > Math.abs(track.curvature[best]!)) best = j; j++; }
    const side = track.curvature[best]! > 0 ? -1 : 1;
    if (j - i > 5) for (let k = -1; k <= 1; k++) {
      const s = best * track.step + k * 11, q = track.pointAt(s, side * (wallAt(track, s, side) + 0.75)), qy = terrain.height(q.x, q.z), cell = SIGNS.arrow[side < 0 ? 2 : 3]!;
      if (terrain.ground(q.x, q.z).outside < 0.4) continue;
      chunks.at(pose(q.x, Math.max(qy, track.surfaceHeight(s, side * wallAt(track, s, side))), q.z, Math.atan2(-q.tx, -q.tz)), (kit) => {
        kit.get('metal').colour('#2a2c30').box(-0.6, 0, 0.1, 0.1, 1.2, 0.1).box(0.6, 0, 0.1, 0.1, 1.2, 0.1); kit.get('paint').colour('#0a0a0d').box(0, 1.15, 0.06, 1.75, 1.75, 0.1);
        decal(kit.get(SLOT.neon).colour('#ffffff', 2.4), [-0.82, 1.2, 0.14], [0.82, 1.2, 0.14], [0.82, 2.84, 0.14], [-0.82, 2.84, 0.14], cell, NEON_UV);
      });
      if (k === 0) { lamp(field, q.x, q.y + 2, q.z, '#ff3d6e', 3, 10); halos.add(q.x, q.y + 2, q.z, 3, '#ff3d6e', 0.15); }
    }
    i = j + 1;
  }
}
