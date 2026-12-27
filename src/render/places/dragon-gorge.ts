import { BufferAttribute, BufferGeometry, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial, Sphere, Vector3 } from 'three';
import { lerp, mulberry32 } from '../../core/math.ts';
import type { Terrain } from '../../core/terrain.ts';
import { crowdTime } from '../buildings.ts';
import { mood, MOOD_UNIFORMS } from '../environment.ts';
import { INK, Kit, type KitMaterials } from '../kit.ts';
import { HAZE_GLSL, NOISE_GLSL } from '../shader-chunks.ts';
import { pose, sag, type V3 } from './docks-chunks.ts';
import { paperLantern } from './dragon-lantern.ts';

/** Spray at the foot of the waterfall, and the lamps and plates that make the bridge a built thing. */

/** Slow billows of spray: soft cards that rise, spread and thin out. */
function spray(terrain: Terrain): Mesh {
  const g = terrain.gorge, r = mulberry32(12), n = 26, base = terrain.gorgeFloor(-104), geo = new InstancedBufferGeometry(), flat = new BufferGeometry(), at = new Float32Array(n * 4), size = new Float32Array(n * 2); void flat;
  geo.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); geo.setIndex([0, 1, 2, 0, 2, 3]);
  for (let i = 0; i < n; i++) { const along = -108 + r() ** 1.6 * 34, across = (r() - 0.5) * lerp(17, 30, (along + 108) / 34); at.set([g.x + g.ax * along - g.az * across, base + 0.5, g.z + g.az * along + g.ax * across, r()], i * 4); size.set([5 + r() * 6, 0.7 + r() * 0.6], i * 2); }
  geo.setAttribute('aAt', new InstancedBufferAttribute(at, 4)); geo.setAttribute('aSize', new InstancedBufferAttribute(size, 2)); geo.boundingSphere = new Sphere(new Vector3(g.x - g.ax * 95, base + 8, g.z - g.az * 95), 45);
  const night = Math.max(0.05, Math.min(1, (mood.sun[0] + mood.sun[1] + mood.sun[2]) / 9 + 0.25));
  const mat = new ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...MOOD_UNIFORMS, uT: crowdTime, uLight: { value: night }, fogDensity: MOOD_UNIFORMS.uHazeDensity },
    vertexShader: /* glsl */ `attribute vec4 aAt; attribute vec2 aSize; uniform float uT; varying vec2 vUv; varying vec3 vRel; varying float vLife, vSeed;
void main() { float life = fract(aAt.w + uT * 0.035 * aSize.y); vLife = life; vSeed = aAt.w * 37.0; vUv = position.xy; vec3 c = aAt.xyz + vec3(1.6 * sin(uT * 0.2 + vSeed), life * 13.0 * aSize.y, 1.6 * cos(uT * 0.17 + vSeed)); vec4 v = viewMatrix * vec4(c, 1.0); v.xy += position.xy * aSize.x * (0.55 + 0.9 * life); vRel = c - cameraPosition; gl_Position = projectionMatrix * v; }`,
    fragmentShader: /* glsl */ `uniform float uT, uLight, fogDensity; varying vec2 vUv; varying vec3 vRel; varying float vLife, vSeed; ${HAZE_GLSL}${NOISE_GLSL}
void main() { float d = length(vUv); if (d > 1.0) discard; float puff = fbm3(vUv * 1.6 + vec2(vSeed, -uT * 0.12)); float a = smoothstep(1.0, 0.15, d) * smoothstep(0.28, 0.70, puff + 0.25 * (1.0 - d)) * smoothstep(0.0, 0.14, vLife) * (1.0 - smoothstep(0.35, 1.0, vLife)) * 0.34;
  vec3 dir = normalize(vRel), c = mix(vec3(0.62, 0.66, 0.72) * uLight, hazeColour(dir), 0.35); c = mix(c, hazeColour(dir), hazeVeil(vRel, cameraPosition.y, fogDensity)); gl_FragColor = vec4(c, a); }` });
  const m = new Mesh(geo, mat); m.matrixAutoUpdate = false; m.renderOrder = 3; return m;
}

export function buildGorge(terrain: Terrain, mats: KitMaterials): Group {
  const group = new Group(), kit = new Kit(), track = terrain.track, { from, to } = terrain.bridge, half = (s: number) => track.sample(track.wallL, s) + 0.35, m = kit.get('metal'), p = kit.get('paint');
  const at = (s: number, d: number, dy: number): V3 => { const q = track.pointAt(s, d); return [q.x, q.y + dy, q.z]; };
  // Lamp standards bracketed to the outside of the deck, lanterns hanging inwards over the rail, a slack wire between them.
  for (const x of [-1, 1]) { let last: V3 | null = null;
    for (let s = from + 17; s < to - 10; s += 23.6) {
      const o = half(s) + 0.42; p.colour(INK.dark).bar(at(s, x * (o - 0.42), -0.5), at(s, x * o, -0.5), 0.12, 5); p.colour(INK.vermilion).bar(at(s, x * o, -0.8), at(s, x * o, 4.15), 0.085, 9); p.colour(INK.gold).bar(at(s, x * o, 0.55), at(s, x * o, 0.7), 0.115, 9).bar(at(s, x * o, 4.12), at(s, x * o, 4.34), 0.1, 8); p.colour(INK.dark).bar(at(s, x * o, 3.86), at(s, x * (o - 1.0), 4.02), 0.04, 6).bar(at(s, x * o, 3.3), at(s, x * (o - 0.62), 3.96), 0.028, 5);
      const l = at(s, x * (o - 0.95), 4.0); paperLantern(kit, l[0], l[1], l[2], 0.27, '#ffb066', 1.7); const top = at(s, x * o, 4.3); if (last) sag(p.colour('#15161a'), last, top, 0.5, 0.014, 8); last = top; }
    // Stiffeners and bolted splice plates along the edge girder.
    for (let s = from - 1; s < to + 1; s += 2.95) { const o = x * (half(s) + 0.045), a = at(s, o, -1.0), b = at(s, o, -0.02); p.colour(INK.vermilionDark).bar(a, b, 0.055, 4); if (Math.round((s - from) / 2.95) % 4 === 0) for (const e of [-0.24, 0.24]) for (let k = 0; k < 4; k++) { const v = at(s + e, x * (half(s) + 0.02), -0.88 + k * 0.24); p.colour(INK.vermilion, 0.9).sphere(v[0], v[1], v[2], 0.035, 5); } }
  }
  // Drain pipes under the deck, streaked with rust.
  for (let s = from + 9; s < to; s += 17) for (const x of [-1, 1]) m.colour('#6b5648').bar(at(s, x * (half(s) - 0.5), -0.8), at(s, x * (half(s) - 0.5), -2.3), 0.07, 6);
  void pose; group.add(kit.build(mats, { shadow: true }), spray(terrain)); return group;
}
