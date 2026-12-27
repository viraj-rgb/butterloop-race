import { type BufferGeometry, type Group, InstancedMesh, type Matrix4, MeshStandardMaterial } from 'three';
import { MeshBuilder } from '../mesh-builder.ts';
import { patchMaterial } from '../shader-chunks.ts';
import { pose, type V3 } from './docks-chunks.ts';

/** People of the harbour. A few poses, each one draw per stretch of road; the shader dresses everybody from their place in the world. */

export type Stance = 'stand' | 'walk' | 'sit' | 'work' | 'umbrella';
/** Vertex colour red names the part: skin, hair, top, trousers, shoes, then things that keep the instance's own colour. */
const PART = { skin: 0.05, hair: 0.2, top: 0.35, legs: 0.5, shoe: 0.65, extra: 0.8 } as const;
const LOOK = { market: 0, dock: 1 } as const;
export type Trade = keyof typeof LOOK;

function figure(stance: Stance): BufferGeometry {
  const b = new MeshBuilder(), part = (k: number) => b.colour('#ffffff', k), sit = stance === 'sit', hip = sit ? 0.52 : 0.88, lean = stance === 'work' ? 0.10 : sit ? 0.06 : 0;
  const limb = (pts: readonly V3[], r0: number, r1: number) => { for (let i = 0; i + 1 < pts.length; i++) { const r = r0 + ((r1 - r0) * i) / Math.max(1, pts.length - 2); b.bar(pts[i]!, pts[i + 1]!, r, 6); if (i) b.sphere(pts[i]![0], pts[i]![1], pts[i]![2], r * 1.05, 6); } };
  const stride = stance === 'walk' ? 0.24 : 0.02;
  for (const s of [-1, 1]) {
    part(PART.legs); const x = s * 0.095, knee: V3 = sit ? [x * 1.3, 0.5, -0.4] : [x, 0.47, -s * stride * 0.4 - 0.02], foot: V3 = sit ? [x * 1.3, 0.09, -0.36] : [x, 0.09, -s * stride]; limb([[x, hip, 0], knee, foot], 0.082, 0.06);
    part(PART.shoe); b.box(foot[0], 0, foot[2] - 0.05, 0.095, 0.09, 0.27);
  }
  part(PART.top); const chest = hip + 0.36, y = (v: number): number => hip + v;
  b.bar([0, hip - 0.05, 0], [0, chest, -lean * 0.6], 0.165, 9).bar([-0.10, chest, -lean * 0.6], [0.10, chest, -lean * 0.6], 0.135, 8).sphere(0, y(0.44), -lean * 0.8, 0.165, 9, 0.75);
  const hands: Record<Stance, readonly [V3, V3, V3, V3]> = {
    stand: [[-0.25, y(0.18), 0.03], [-0.22, y(-0.06), -0.06], [0.25, y(0.18), 0.02], [0.14, y(0.22), -0.22]], walk: [[-0.25, y(0.2), 0.10], [-0.25, y(-0.02), 0.02], [0.25, y(0.2), -0.06], [0.24, y(0.03), -0.22]],
    sit: [[-0.25, y(0.2), -0.12], [-0.12, y(0.24), -0.36], [0.25, y(0.2), -0.12], [0.10, y(0.3), -0.32]], work: [[-0.25, y(0.2), -0.12], [-0.16, y(0.16), -0.38], [0.25, y(0.22), -0.14], [0.14, y(0.2), -0.40]], umbrella: [[-0.25, y(0.18), 0.03], [-0.22, y(-0.06), -0.04], [0.24, y(0.2), -0.05], [0.12, y(0.34), -0.18]],
  };
  const h = hands[stance]; for (const [s, e, w] of [[-1, h[0], h[1]], [1, h[2], h[3]]] as const) { part(PART.top); limb([[s * 0.19, y(0.46), -lean * 0.7], e, w], 0.055, 0.045); part(PART.skin); b.sphere(w[0], w[1], w[2], 0.05, 6); }
  part(PART.skin); b.bar([0, y(0.5), -lean * 0.8], [0, y(0.62), -lean], 0.055, 6).sphere(0, y(0.73), -lean - 0.015, 0.108, 9, 1.18).box(0, y(0.70), -lean - 0.135, 0.025, 0.045, 0.03);
  part(PART.hair); b.sphere(0, y(0.775), -lean + 0.015, 0.118, 9, 0.95);
  if (stance === 'umbrella') { part(PART.extra); const c: V3 = [0.12, y(0.34), -0.18]; b.bar(c, [0.10, y(1.12), -0.10], 0.012, 4).cylinder(0.10, y(0.98), -0.10, 0.62, 0.30, 0.10, 10, false).cylinder(0.10, y(1.08), -0.10, 0.30, 0.01, 0.07, 10, false); }
  return b.build();
}

function material(trade: Trade, time: { value: number }): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }); m.side = 2;
  return patchMaterial(m, {
    key: 'docks-people', uniforms: { uT: time, uTrade: { value: LOOK[trade] } },
    vertexPars: `uniform float uT, uTrade;
vec3 cloth(float h) { return h < 0.14 ? vec3(0.030, 0.034, 0.045) : h < 0.27 ? vec3(0.42, 0.06, 0.04) : h < 0.40 ? vec3(0.62, 0.60, 0.55) : h < 0.52 ? vec3(0.05, 0.12, 0.24) : h < 0.64 ? vec3(0.52, 0.31, 0.06) : h < 0.76 ? vec3(0.10, 0.20, 0.13) : h < 0.88 ? vec3(0.30, 0.31, 0.33) : vec3(0.42, 0.16, 0.26); }`,
    vertex: [
      ['begin_vertex', `#self
        float who = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453);
        float up = max(position.y - 0.3, 0.0); transformed.x += (sin(uT * (0.7 + who * 0.6) + who * 40.0) * 0.022 + sin(uT * 0.23 + who * 90.0) * 0.02) * up; transformed.z += sin(uT * (0.5 + who * 0.4) + who * 70.0) * 0.018 * up;
        // Busy hands: whatever sticks out in front moves a little faster.
        transformed.y += smoothstep(-0.24, -0.34, position.z) * step(0.6, position.y) * sin(uT * (2.2 + who * 3.0) + who * 20.0) * 0.045;`],
      ['color_vertex', `#self
        { float who = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453), a = fract(who * 7.31), c = fract(who * 13.7), k = color.r;
          vec3 skin = mix(vec3(0.20, 0.10, 0.06), vec3(0.62, 0.40, 0.29), a), top = cloth(c), legs = mix(vec3(0.030, 0.035, 0.050), vec3(0.16, 0.15, 0.13), fract(who * 23.1));
          if (uTrade > 0.5) { top = position.y > 1.17 && position.y < 1.24 ? vec3(0.85, 0.85, 0.80) : c < 0.6 ? vec3(0.80, 0.24, 0.03) : vec3(0.62, 0.70, 0.06); legs = vec3(0.035, 0.05, 0.09); }
          vec3 hair = uTrade > 0.5 ? (a < 0.5 ? vec3(0.75, 0.72, 0.66) : vec3(0.78, 0.52, 0.04)) : a < 0.16 ? vec3(0.45, 0.05, 0.04) : a < 0.24 ? vec3(0.35, 0.22, 0.08) : vec3(0.018, 0.015, 0.014);
          vColor.rgb = (k < 0.12 ? skin : k < 0.27 ? hair : k < 0.42 ? top : k < 0.57 ? legs : k < 0.72 ? vec3(0.02) : cloth(fract(who * 31.7))) 
            // Lamps are baked one value a person, so the round of the body is painted in.
            * (0.40 + 0.42 * smoothstep(0.0, 1.1, position.y)) * (0.52 + 0.38 * normal.y + 0.30 * abs(normal.x)); }`],
    ],
  });
}

/** Collects people while a place is built. */
export class People {
  private readonly at = new Map<string, { stance: Stance; trade: Trade; list: Matrix4[] }>();
  add(p: V3, yaw: number, stance: Stance, trade: Trade, tall = 1): void { const key = `${trade}/${stance}/${Math.floor(p[0] / 260)}/${Math.floor(p[2] / 260)}`, g = this.at.get(key) ?? { stance, trade, list: [] }; g.list.push(pose(p[0], p[1], p[2], yaw, tall)); this.at.set(key, g); }
  build(into: Group, time: { value: number }): void {
    const shape = new Map<Stance, BufferGeometry>(), skins: Record<Trade, MeshStandardMaterial> = { market: material('market', time), dock: material('dock', time) };
    for (const { stance, trade, list } of this.at.values()) {
      let g = shape.get(stance); if (!g) { g = figure(stance); shape.set(stance, g); }
      const m = new InstancedMesh(g.clone(), skins[trade], list.length); list.forEach((x, i) => m.setMatrixAt(i, x)); m.computeBoundingSphere(); m.matrixAutoUpdate = false; m.receiveShadow = true; into.add(m);
    }
  }
}
