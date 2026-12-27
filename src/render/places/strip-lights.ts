import { AdditiveBlending, Mesh, ShaderMaterial } from 'three';
import { mulberry32 } from '../../core/math.ts';
import type { Terrain } from '../../core/terrain.ts';
import { mood, MOOD_UNIFORMS } from '../environment.ts';
import type { LightField } from '../light-field.ts';
import { MeshBuilder } from '../mesh-builder.ts';
import { HAZE_GLSL } from '../shader-chunks.ts';
import { type Beams, type Halos, lamp } from './docks-lights.ts';
import { at, type Chunks } from './ring-kit.ts';
import { BEACON, DECK, type Mast, MASTS } from './strip-plan.ts';

/** Floodlights and the pools they throw, the runway's old edge lights, the beacon, and the town over the fields. */

const WHITE = '#dfe9ff';

export function buildMasts(chunks: Chunks, field: LightField, halos: Halos, beams: Beams): void {
  for (const m of MASTS) mast(chunks, m, field, halos, beams);
}

function mast(chunks: Chunks, { x, z, height: h, aim, power }: Mast, field: LightField, halos: Halos, beams: Beams): void {
  const e = Math.sign(x), k = chunks.kit(x, z), tall = h > 20, heads = tall ? 5 : 4;
  k.at(at(x, DECK - 0.15, z, 0), () => {
    const m = k.get('metal').colour('#8b9298'), p = k.get('paint'), g = k.get('glow');
    k.get('concrete').colour('#a8a398').cylinder(0, -0.5, 0, 0.75, 0.68, 0.95, 12);
    if (tall) { // lattice mast behind the stand
      for (const a of [-0.45, 0.45]) for (const b of [-0.45, 0.45]) m.bar([a, 0.3, b], [a * 0.55, h, b * 0.55], 0.06, 5);
      const n = 13; for (let i = 0; i < n; i++) { const y0 = 0.4 + (i * h) / n, y1 = 0.4 + ((i + 1) * (h - 0.4)) / n, w0 = 0.45 - 0.2 * (i / n), w1 = 0.45 - 0.2 * ((i + 1) / n), f = i % 2 ? 1 : -1; for (const b of [-1, 1]) m.bar([-w0 * f, y0, b * w0], [w1 * f, y1, b * w1], 0.025, 4).bar([b * w0, y0, -w0 * f], [b * w1, y1, w1 * f], 0.025, 4); }
    } else m.cylinder(0, 0, 0, 0.21, 0.11, h, 10);
    // Two rows of heads on a frame, tipped towards the strip.
    m.box(-e * 0.35, h - 0.4, 0, 0.16, 0.14, heads * 0.98).box(-e * 0.35, h - 1.35, 0, 0.16, 0.14, heads * 0.98).bar([0, h - 0.4, 0], [-e * 0.4, h - 0.4, 0], 0.08, 5).bar([0, h - 1.3, 0], [-e * 0.4, h - 1.3, 0], 0.08, 5);
    for (let i = 0; i < heads; i++) for (let q = 0; q < 2; q++) {
      const cz = (i - (heads - 1) / 2) * 0.96, cy = h - 0.52 - q * 0.95, cx = -e * 0.72;
      p.colour('#1f2227').box(cx + e * 0.16, cy - 0.32, cz, 0.42, 0.62, 0.78);
      // The glass faces down and in.
      const f0: [number, number, number] = [cx - e * 0.10, cy - 0.36, cz - 0.36 * e], f1: [number, number, number] = [cx - e * 0.10, cy - 0.36, cz + 0.36 * e], up = 0.55; g.colour(WHITE, 6).quad(f1, f0, [f0[0] - e * 0.22, f0[1] + up, f0[2]], [f1[0] - e * 0.22, f1[1] + up, f1[2]]);
    }
  });
  const hx = x - e * 0.9, hy = DECK + h - 1, tx = x - e * aim;
  // Baked light comes from part way in, so the pool sits on the strip and not at the mast's foot.
  lamp(field, x - e * aim * (tall ? 0.82 : 0.55), DECK + h * 0.80, z, 'led', power, h * 2.1, 0.30);
  if (tall) lamp(field, x + e * 1.5, DECK + h * 0.7, z, 'led', power * 0.2, 34);
  halos.add(hx, hy, z, tall ? 7.5 : 5.4, WHITE, 0.62); halos.add(hx, hy, z, tall ? 17 : 12, '#9fb8ea', 0.10);
  beams.add((hx + tx) / 2 + (hx - tx) * 0.32, hy, z, h - 1, h * 0.52, WHITE, tall ? 0.75 : 0.6);
}

/** Small lamps along the runway: white beside it, then amber, then a red bar at the end; blue along the apron. */
export function buildEdgeLights(chunks: Chunks, halos: Halos): void {
  const post = (x: number, z: number, colour: string, size: number, gain: number): void => {
    const k = chunks.kit(x, z); k.get('paint').colour('#d9a417').cylinder(x, DECK - 0.15, z, 0.09, 0.07, 0.34, 7); k.get('glow').colour(colour, 5).cylinder(x, DECK + 0.19, z, 0.085, 0.05, 0.13, 8); halos.add(x, DECK + 0.3, z, size, colour, gain);
  };
  for (let s = 470; s < 1000; s += 30) for (const e of [-1, 1]) post(e * 11.4, -s, s > 760 ? '#ffb347' : '#fff0d2', 1.5, 0.75);
  for (let i = -5; i <= 5; i++) post(i * 2.4 - 1.6, -1040, '#ff2a1a', 1.7, 0.9);
  for (let s = 306; s < 470; s += 18) for (const x of [33, 55]) post(x, -s, '#3a72ff', 1.3, 0.9);
  for (let z = -286; z < 30; z += 22) if (Math.abs(z + 274) > 14) post(58, z, '#3a72ff', 1.1, 0.7);
}

/** Lattice mast with a turning light on top. */
export function buildBeacon(chunks: Chunks): void {
  const { x, z, height: h } = BEACON, k = chunks.kit(x, z);
  k.at(at(x, DECK - 0.1, z, 0.4), () => {
    const m = k.get('metal'); for (const a of [-1.7, 1.7]) for (const b of [-1.7, 1.7]) { k.get('concrete').colour('#a8a398').box(a, -0.6, b, 0.9, 0.9, 0.9); m.colour('#b8bdc2').bar([a, 0, b], [a * 0.32, h, b * 0.32], 0.09, 5); }
    for (let i = 0; i < 9; i++) { m.colour(i % 2 ? '#c8cdd2' : '#b8371c'); const y0 = (i * h) / 9, y1 = ((i + 1) * h) / 9, w0 = 1.7 - 1.16 * (i / 9), w1 = 1.7 - 1.16 * ((i + 1) / 9); for (const e of [-1, 1]) m.bar([-w0, y0, e * w0], [w1, y1, e * w1], 0.045, 4).bar([w0, y0, e * w0], [-w1, y1, e * w1], 0.045, 4).bar([e * w0, y0, -w0], [e * w1, y1, w1], 0.045, 4).bar([e * w0, y0, w0], [e * w1, y1, -w1], 0.045, 4).bar([-w1, y1, e * w1], [w1, y1, e * w1], 0.045, 4).bar([e * w1, y1, -w1], [e * w1, y1, w1], 0.045, 4); }
    k.get('paint').colour('#2a2d33').box(0, h, 0, 1.6, 0.16, 1.6).colour('#d8d3c6').cylinder(0, h + 0.16, 0, 0.5, 0.45, 0.6, 12); k.get('glass').colour('#8fa3b4').cylinder(0, h + 0.76, 0, 0.55, 0.5, 0.8, 12); k.get('paint').colour('#b8371c').cylinder(0, h + 1.56, 0, 0.58, 0.1, 0.34, 12);
  });
}

/** The beacon's two sweeping rays, white and green. One mesh, turned in its own shader. */
export function beaconRays(): Mesh {
  const b = new MeshBuilder(), long = 190, y = DECK + BEACON.height + 1.1;
  for (const [turn, colour] of [[0, '#ffffff'], [Math.PI, '#38ff7a']] as const) for (const tilt of [0, Math.PI / 2]) {
    const c = Math.cos(turn), s = Math.sin(turn), wide = 9, a = Math.cos(tilt), u = Math.sin(tilt); b.colour(colour);
    // Two crossed fins; uv.x runs along the ray, uv.y across it.
    const n = [0, 1, 0] as const, i0 = b.vertex([0, 0, 0], n, 0, 0), i1 = b.vertex([c * long - s * wide * a, wide * u, s * long + c * wide * a], n, 1, 1), i2 = b.vertex([c * long + s * wide * a, -wide * u, s * long - c * wide * a], n, 1, -1); b.tri(i0, i1, i2);
  }
  const mesh = new Mesh(b.build(), new ShaderMaterial({
    transparent: true, depthWrite: false, side: 2, blending: AdditiveBlending, uniforms: { ...MOOD_UNIFORMS, fogDensity: MOOD_UNIFORMS.uHazeDensity, uLamp: { value: mood.lamps ?? 1 } },
    vertexShader: `uniform float uClock; attribute vec3 color; varying vec2 vUv; varying vec3 vC, vW; void main() { vUv = uv; vC = color; float a = uClock * 0.9, c = cos(a), s = sin(a); vec3 p = vec3(position.x * c - position.z * s, position.y, position.x * s + position.z * c) + vec3(${BEACON.x.toFixed(1)}, ${y.toFixed(1)}, ${BEACON.z.toFixed(1)}); vW = p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `uniform float fogDensity, uLamp; varying vec2 vUv; varying vec3 vC, vW; ${HAZE_GLSL} void main() { float across = vUv.y / max(vUv.x, 0.02), a = exp(-across * across * 5.0) * (1.0 - vUv.x) * (1.0 - vUv.x) * 0.16 * (1.0 - smoothstep(0.75, 1.0, abs(across))); a *= 1.0 - hazeAmount(vW - cameraPosition, cameraPosition.y, fogDensity) * 0.6; gl_FragColor = vec4(vC * a * uLamp, 1.0); }`,
  }));
  mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.renderOrder = 4; return mesh;
}

/** Streets, farms and a road in the hills: points of light on the real slopes, nearest towns brightest. */
export function buildTown(terrain: Terrain, halos: Halos): void {
  const rnd = mulberry32(4096), light = (x: number, z: number, up: number, size: number, colour: string, gain: number): void => halos.add(x, terrain.height(x, z) + up, z, size, colour, gain), tint = (): string => { const r = rnd(); return r < 0.62 ? '#ffae5a' : r < 0.86 ? '#ffd9a0' : r < 0.95 ? '#dce8ff' : '#ff6a4a'; };
  const towns: readonly (readonly [x: number, z: number, wide: number, deep: number, n: number])[] = [[-240, -2950, 760, 240, 120], [780, -2450, 420, 260, 60], [-1500, -2200, 380, 420, 54], [1900, -1200, 300, 700, 54], [-2100, -300, 260, 800, 46], [420, 1700, 700, 260, 46]];
  for (const [cx, cz, w, d, n] of towns) for (let i = 0; i < n; i++) { const g = () => (rnd() + rnd() + rnd()) / 1.5 - 1, x = cx + g() * w, z = cz + g() * d; light(x, z, 5 + rnd() * 6, 3 + rnd() * 3, tint(), 2.0 + rnd() * 2.6); }
  // Streets: rows of lamps read as a town where scattered dots do not.
  for (const [cx, cz, w] of towns) for (let r = 0; r < 3; r++) { const z0 = cz + (r - 1) * 95, tilt = (rnd() - 0.5) * 0.5; for (let i = 0; i < 16; i++) { const t = i / 15 - 0.5; light(cx + t * w * 1.1, z0 + t * w * tilt, 7, 4, '#ffa64a', 2.6); } }
  for (let i = 0; i < 34; i++) { const a = rnd() * Math.PI * 2, r = 900 + rnd() * 2600; light(92 + Math.sin(a) * r, -440 + Math.cos(a) * r, 5, 3, tint(), 1.6 + rnd() * 1.6); }
  for (const [x, z] of [[-620, -3300], [1500, -2700], [-2500, -1500], [2500, -500]] as const) for (const up of [16, 34]) light(x, z, up, 5, '#ff2a1a', 3.4); // masts on the ridges
}
