import { AdditiveBlending, BufferAttribute, Color, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, PlaneGeometry, ShaderMaterial } from 'three';
import { DIVIDER_HALF } from '../../core/drag.ts';
import { damp } from '../../core/math.ts';
import { mood, MOOD_UNIFORMS } from '../environment.ts';
import type { Kit } from '../kit.ts';
import { MeshBuilder } from '../mesh-builder.ts';
import { HAZE_GLSL } from '../shader-chunks.ts';
import { stripShow } from '../strip-show.ts';
import { type Atlas, at, printed } from './ring-kit.ts';
import { DECK, TREE, WALL } from './strip-plan.ts';

/**
 * The Christmas tree on the centre wall and the light beams across the start line. Every bulb is
 * wired to the rules: one uniform per bulb, with the glow and fade of a filament.
 */

/** Per lane: pre-stage, stage, three ambers, green, red. */
const PER_LANE = 7, COUNT = PER_LANE * 2;
const LAMPS: readonly { readonly y: number; readonly r: number; readonly colour: string; readonly gain: number }[] = [
  { y: 4.62, r: 0.085, colour: '#ffe9b0', gain: 5 }, { y: 4.32, r: 0.085, colour: '#ffe9b0', gain: 5 },
  { y: 3.86, r: 0.17, colour: '#ff9a1c', gain: 7 }, { y: 3.36, r: 0.17, colour: '#ff9a1c', gain: 7 }, { y: 2.86, r: 0.17, colour: '#ff9a1c', gain: 7 },
  { y: 2.36, r: 0.17, colour: '#1cff62', gain: 6 }, { y: 1.86, r: 0.17, colour: '#ff1c10', gain: 7 },
];
const POST_X = 0.31;
/** Seconds between the lights of the show that runs when nobody races. */
const DEMO = 7;

/** The frame, box and hoods: still scenery, built round (0, DECK, -TREE) with +z towards the drivers. */
export function buildTree(kit: Kit, sign: MeshBuilder, atlas: Atlas): void {
  const m = at(0, DECK, -TREE, 0);
  kit.at(m, () => {
    const steel = kit.get('metal').colour('#8f969c'), p = kit.get('paint');
    kit.get('concrete').colour('#b9b4a8').box(0, 0, -0.1, 0.62, 1.02, 1.1);
    for (const x of [-0.22, 0.22]) for (const z of [-0.42, -0.12]) steel.bar([x, 0.9, z], [x, 5.5, z], 0.035, 6);
    for (let i = 0; i < 9; i++) { const y = 0.95 + i * 0.5, f = i % 2 ? 1 : -1; steel.bar([-0.22 * f, y, -0.42], [0.22 * f, y + 0.5, -0.42], 0.018, 4).bar([-0.22, y, -0.42], [-0.22, y + 0.5, -0.12], 0.018, 4).bar([0.22, y, -0.42], [0.22, y + 0.5, -0.12], 0.018, 4); }
    p.colour('#101216').box(0, 1.52, -0.02, 1.18, 3.4, 0.24).colour('#f2b632').box(0, 1.50, 0.105, 1.24, 0.05, 0.03).box(0, 4.90, 0.105, 1.24, 0.05, 0.03).box(-0.605, 1.5, 0.105, 0.03, 3.45, 0.03).box(0.605, 1.5, 0.105, 0.03, 3.45, 0.03).colour('#2a2d33').box(0, 1.56, 0.105, 0.03, 3.3, 0.02);
    // A hood over every lamp keeps the floodlights off the glass.
    for (const e of [-1, 1]) for (const l of LAMPS) for (const o of l.r < 0.1 ? [-0.11, 0.11] : [0]) hood(p.colour('#0b0c0f'), e * POST_X + o, l.y, l.r * 1.22, 0.30 * (l.r / 0.17) + 0.05);
    p.colour('#14161b').box(0, 5.02, -0.06, 1.9, 0.62, 0.22);
  });
  sign.matrix = m; printed(sign, atlas.row('SUZAKU RING'), 0, 5.33, 0.06, 1.8, 0.52); sign.matrix = new Matrix4();
}
function hood(b: MeshBuilder, x: number, y: number, r: number, deep: number): void {
  const n = 9, p: [number, number][] = Array.from({ length: n + 1 }, (_, i) => { const a = -0.35 + (i / n) * (Math.PI + 0.7); return [Math.cos(a) * r, Math.sin(a) * r]; });
  for (let i = 0; i < n; i++) { const [ax, ay] = p[i]!, [bx, by] = p[i + 1]!, z0 = 0.1, z1 = 0.1 + deep; b.quad([x + ax, y + ay, z0], [x + ax, y + ay, z1], [x + bx, y + by, z1], [x + bx, y + by, z0]); b.quad([x + ax, y + ay, z1], [x + ax, y + ay, z0], [x + bx, y + by, z0], [x + bx, y + by, z1], 0.5, 0.5); }
}

const LIT = `uniform float uLit[${COUNT}];`;

/** Lenses, glows, the light they throw on the road, and the beams at the line. */
export class TreeLights {
  readonly group = new Group();
  private readonly lit = { value: new Array<number>(COUNT).fill(0) };
  private readonly want = new Array<number>(COUNT).fill(0);

  constructor() {
    const lens = new MeshBuilder(), ids: number[] = [], spots: { x: number; y: number; r: number; id: number; c: Color }[] = [];
    [-1, 1].forEach((e, lane) => LAMPS.forEach((l, k) => {
      const id = lane * PER_LANE + k;
      for (const o of l.r < 0.1 ? [-0.11, 0.11] : [0]) { const x = e * POST_X + o; dome(lens.colour(l.colour), x, l.y, l.r); while (ids.length < lens.vertices) ids.push(id); spots.push({ x, y: l.y, r: l.r, id, c: new Color(l.colour).multiplyScalar(l.gain) }); }
    }));
    const geometry = lens.build(); geometry.setAttribute('aId', new BufferAttribute(Float32Array.from(ids), 1));
    const glass = new Mesh(geometry, new ShaderMaterial({
      uniforms: { uLit: this.lit, uAmbient: { value: 0.05 + 0.5 * (1 - mood.night) } },
      vertexShader: `${LIT} attribute float aId; attribute vec3 color; varying vec3 vC, vN, vP; varying float vOn; void main() { vC = color; vN = normal; vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xyz; vOn = uLit[int(aId + 0.5)]; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `uniform float uAmbient; varying vec3 vC, vN, vP; varying float vOn; void main() { vec3 V = normalize(cameraPosition - vP), N = normalize(vN); float f = max(dot(N, V), 0.0), rib = 0.86 + 0.14 * sin(vP.y * 190.0) * sin(vP.x * 190.0);
        vec3 off = vC * uAmbient * (0.35 + 0.4 * f) * rib + vec3(uAmbient * 0.5) * pow(1.0 - f, 3.0), on = (vC * 5.0 + vec3(1.6) * pow(f, 6.0)) * rib; gl_FragColor = vec4(mix(off, on, vOn), 1.0); }`,
    }));
    const halo = new InstancedMesh(new PlaneGeometry(1, 1), this.haloMaterial(), spots.length), id = new Float32Array(spots.length), tint = new Float32Array(spots.length * 3), m = new Matrix4();
    spots.forEach((s, i) => { const k = s.r < 0.1 ? 1.0 : 2.7; halo.setMatrixAt(i, m.makeScale(k, k, k).setPosition(s.x, s.y, 0.32)); id[i] = s.id; tint.set([s.c.r, s.c.g, s.c.b], i * 3); });
    halo.geometry.setAttribute('aId', new InstancedBufferAttribute(id, 1)); halo.geometry.setAttribute('aTint', new InstancedBufferAttribute(tint, 3)); halo.frustumCulled = false; halo.renderOrder = 6;
    const tree = new Group(); tree.position.set(0, DECK, -TREE); tree.add(glass, halo);
    this.group.add(tree, this.spill(), this.beams());
  }

  private haloMaterial(): ShaderMaterial {
    return new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: { ...MOOD_UNIFORMS, fogDensity: MOOD_UNIFORMS.uHazeDensity, uLit: this.lit },
      vertexShader: `${LIT} attribute float aId; attribute vec3 aTint; varying vec2 vUv; varying vec3 vT; varying vec3 vRel; void main() { vUv = uv * 2.0 - 1.0; vT = aTint * uLit[int(aId + 0.5)]; vec4 w = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0); vRel = w.xyz - cameraPosition; float k = instanceMatrix[0][0], d = length(vRel), front = smoothstep(-0.02, 0.10, vRel.z / d * -1.0);
        vec4 v = viewMatrix * w; float grow = max(1.0, d * 0.012); v.xy += position.xy * k * grow; vT *= front; gl_Position = projectionMatrix * v; }`,
      fragmentShader: `uniform float fogDensity; varying vec2 vUv; varying vec3 vT; varying vec3 vRel; ${HAZE_GLSL} void main() { float r2 = dot(vUv, vUv); if (r2 > 1.0) discard; float a = (exp(-r2 * 9.0) * 0.16 + exp(-r2 * 70.0) * 0.5) * (1.0 - r2); a *= 1.0 - hazeAmount(vRel, cameraPosition.y, fogDensity) * 0.6; gl_FragColor = vec4(vT * a, 1.0); }`,
    });
  }

  /** Coloured light on the asphalt in front of the tree, each lane from its own bulbs. */
  private spill(): Mesh {
    const g = new PlaneGeometry(2 * WALL - 0.2, 24, 1, 1).rotateX(-Math.PI / 2).translate(0, DECK + 0.035, -TREE + 12.2);
    const mesh = new Mesh(g, new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: { uLit: this.lit, uDay: { value: mood.night } },
      vertexShader: 'varying vec3 vW; void main() { vW = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `${LIT} uniform float uDay; varying vec3 vW; float h(vec2 p) { return fract(sin(dot(floor(p), vec2(12.9898, 78.233))) * 43758.5453); }
        vec3 lane(int o) { return vec3(1.0, 0.42, 0.05) * (uLit[o + 2] + uLit[o + 3] + uLit[o + 4]) * 0.55 + vec3(0.05, 1.0, 0.26) * uLit[o + 5] * 1.2 + vec3(1.0, 0.05, 0.03) * uLit[o + 6] * 1.2; }
        void main() { float z = vW.z + ${TREE.toFixed(1)}, e = smoothstep(0.0, 1.5, z) * (1.0 - smoothstep(10.0, 23.5, z)), r = length(vec2(vW.x, z * 0.62)); vec3 V = normalize(cameraPosition - vW); float sheen = 0.35 + 1.4 * pow(1.0 - max(V.y, 0.0), 4.0);
        vec3 c = mix(lane(0), lane(${PER_LANE}), smoothstep(-0.7, 0.7, vW.x)); float fall = e * smoothstep(${WALL.toFixed(1)}, 6.0, abs(vW.x)) / (1.0 + r * r * 0.035); gl_FragColor = vec4(c * fall * sheen * (0.72 + 0.28 * h(vW.xz * 46.0)) * 0.085 * uDay, 1.0); }`,
    }));
    mesh.renderOrder = 3; return mesh;
  }

  /** Two beams per lane, 18 cm apart; a wheel in the beam lights its bulb and breaks the line. */
  private beams(): Mesh {
    const b = new MeshBuilder(), ids: number[] = [];
    [-1, 1].forEach((e, lane) => [0.18, 0].forEach((z, k) => { const x0 = e * (DIVIDER_HALF + 0.16), x1 = e * (WALL - 0.12), y = DECK + 0.13; b.colour('#ff3a1e'); b.quad([x0, y - 0.012, z], [x1, y - 0.012, z], [x1, y + 0.012, z], [x0, y + 0.012, z]); b.quad([x0, y, z - 0.012], [x1, y, z - 0.012], [x1, y, z + 0.012], [x0, y, z + 0.012]); while (ids.length < b.vertices) ids.push(lane * PER_LANE + k); }));
    const g = b.build(); g.setAttribute('aId', new BufferAttribute(Float32Array.from(ids), 1));
    const mesh = new Mesh(g, new ShaderMaterial({
      transparent: true, depthWrite: false, side: 2, blending: AdditiveBlending, uniforms: { uLit: this.lit, uDay: { value: 0.15 + 0.85 * mood.night }, uClock: MOOD_UNIFORMS.uClock },
      vertexShader: `${LIT} attribute float aId; varying float vOn; varying vec3 vW; void main() { vW = position; vOn = 1.0 - uLit[int(aId + 0.5)]; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: 'uniform float uDay, uClock; varying float vOn; varying vec3 vW; void main() { float dust = 0.75 + 0.25 * sin(vW.x * 5.0 - uClock * 2.2) * sin(vW.x * 1.7 + uClock * 0.9), past = 1.0 - step(5.6, abs(vW.x)); gl_FragColor = vec4(vec3(1.0, 0.10, 0.05) * 1.5 * dust * uDay * mix(1.0, vOn, past), 1.0); }',
    }));
    mesh.renderOrder = 4; return mesh;
  }

  update(time: number, dt: number, cut: boolean): void {
    this.targets(time);
    // Bulbs come on almost at once and die away a little slower.
    for (let i = 0; i < COUNT; i++) { const w = this.want[i]!, v = this.lit.value[i]!; this.lit.value[i] = cut ? w : damp(v, w, w > v ? 70 : 22, dt); }
  }

  private targets(time: number): void {
    const s = stripShow.state, w = this.want; w.fill(0);
    if (!s) { // An empty strip runs its lights through for the crowd.
      const t = time % DEMO; for (const o of [0, PER_LANE]) { w[o] = 1; w[o + 1] = t > 0.8 ? 1 : 0; const k = Math.floor((t - 2) / 0.5); if (k >= 0 && k < 3) w[o + 2 + k] = 1; if (t > 3.5) w[o + 5] = 1; }
      return;
    }
    s.slips.forEach((slip, i) => {
      const o = slip.lane < 0 ? 0 : PER_LANE; w[o] = s.pre[i] ? 1 : 0; w[o + 1] = s.staged[i] ? 1 : 0;
      if (s.red[i]) w[o + 6] = 1; else if (s.green) w[o + 5] = 1;
      if (!s.green && !s.red[i] && s.ambers > 0 && s.stage === 'tree') w[o + 1 + s.ambers] = 1;
    });
  }
}

/** A shallow glass dome facing +z. */
function dome(b: MeshBuilder, x: number, y: number, r: number): void {
  const rows = 4, seg = 16, grid: number[][] = [];
  for (let j = 0; j <= rows; j++) { const a = (j / rows) * 1.25, rr = (Math.sin(a) / Math.sin(1.25)) * r, z = 0.105 + ((Math.cos(a) - Math.cos(1.25)) / (1 - Math.cos(1.25))) * r * 0.55; grid.push(Array.from({ length: seg + 1 }, (_, i) => { const t = (i / seg) * Math.PI * 2; return b.vertex([x + Math.cos(t) * rr, y + Math.sin(t) * rr, z], [Math.cos(t) * Math.sin(a), Math.sin(t) * Math.sin(a), Math.cos(a)], 0, 0); })); }
  for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) { const a = grid[j]![i]!, c = grid[j]![i + 1]!, d = grid[j + 1]![i]!, e = grid[j + 1]![i + 1]!; b.tri(a, d, e); b.tri(a, e, c); }
}
