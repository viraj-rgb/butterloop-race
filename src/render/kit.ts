import { type BufferGeometry, Color, Group, type Material, Mesh, MeshBasicMaterial, MeshStandardMaterial, type Texture } from 'three';
import { mood } from './environment.ts';
import { MeshBuilder } from './mesh-builder.ts';
import { patchMaterial } from './shader-chunks.ts';

/** Building materials. Texture brightness is normalised so vertex colour decides the hue. */
export type Stuff = 'wood' | 'plaster' | 'tile' | 'stone' | 'concrete' | 'paint' | 'metal' | 'glow' | 'glass';
export interface ScanSet { map: Texture; nr: Texture }

export function scanMaterial(scan: ScanSet, opts: { scale: number; mean: number; metal?: number; rough?: [number, number]; bump?: number; double?: boolean }): MeshStandardMaterial {
  const { scale, mean, metal = 0, rough = [0, 1], bump = 0.8 } = opts;
  const mat = new MeshStandardMaterial({ map: scan.map, vertexColors: true, metalness: metal, roughness: 1 });
  if (opts.double) mat.side = 2;
  return patchMaterial(mat, {
    key: 'scan-kit', uniforms: { tNr: { value: scan.nr }, kit: { value: [scale, 1 / mean, rough[0], rough[1], bump] } },
    vertexPars: 'uniform float kit[5];', vertex: [['uv_vertex', '#self\n vMapUv *= kit[0];']],
    fragmentPars: 'uniform sampler2D tNr; uniform float kit[5]; vec3 kitNr;',
    fragment: [
      ['map_fragment', 'vec3 tx = texture2D(map, vMapUv).rgb; kitNr = texture2D(tNr, vMapUv).rgb; tx = mix(vec3(dot(tx, vec3(0.2126, 0.7152, 0.0722))), tx, 0.3); diffuseColor.rgb *= tx * kit[1];'],
      ['roughnessmap_fragment', 'float roughnessFactor = mix(kit[2], kit[3], kitNr.z);'],
      ['normal_fragment_maps', `{ vec3 p = -vViewPosition, dp1 = dFdx(p), dp2 = dFdy(p); vec2 du1 = dFdx(vMapUv), du2 = dFdy(vMapUv);
        vec3 a = cross(dp2, normal), b = cross(normal, dp1), T = a * du1.x + b * du2.x, B = a * du1.y + b * du2.y; float inv = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-12));
        vec2 k = (kitNr.xy * 2.0 - 1.0) * kit[4]; normal = normalize(normal + (T * k.x + B * k.y) * inv); }`],
    ],
  });
}

export type KitMaterials = Record<Stuff, Material>;

export function kitMaterials(s: { wood: ScanSet; plaster: ScanSet; tile: ScanSet; stone: ScanSet; concrete: ScanSet }): KitMaterials {
  return {
    wood: scanMaterial(s.wood, { scale: 0.45, mean: 0.07, rough: [0.45, 1] }), plaster: scanMaterial(s.plaster, { scale: 0.35, mean: 0.25, bump: 0.6 }),
    tile: scanMaterial(s.tile, { scale: 0.42, mean: 0.108, rough: [0.25, 0.9], bump: 1.1 }), stone: scanMaterial(s.stone, { scale: 0.4, mean: 0.07, bump: 1 }),
    concrete: scanMaterial(s.concrete, { scale: 0.3, mean: 0.083, bump: 0.7 }),
    paint: new MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0 }), metal: new MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.85 }),
    glass: new MeshStandardMaterial({ vertexColors: true, roughness: 0.06, metalness: 0.4 }),
    glow: new MeshBasicMaterial({ vertexColors: true, color: new Color().setScalar(mood.glow ?? 1) }),
  };
}

/** One bucket of geometry per material, so a whole village becomes a handful of draw calls. */
export class Kit {
  private readonly parts = new Map<Stuff, MeshBuilder>();
  get(stuff: Stuff): MeshBuilder { let b = this.parts.get(stuff); if (!b) { b = new MeshBuilder(); this.parts.set(stuff, b); } return b; }
  /** Runs `fn` with every bucket using the given placement. */
  at(m: MeshBuilder['matrix'], fn: () => void): void {
    for (const s of STUFF) this.get(s).matrix = m;
    fn();
    for (const s of STUFF) this.get(s).matrix = new (m.constructor as typeof import('three').Matrix4)();
  }
  build(mats: KitMaterials, opts: { shadow?: boolean } = {}): Group {
    const group = new Group();
    for (const [stuff, b] of this.parts) {
      if (b.empty) continue;
      group.add(place(b.build(), mats[stuff], stuff !== 'glow' && (opts.shadow ?? true), stuff !== 'glow'));
    }
    return group;
  }
}
const STUFF: readonly Stuff[] = ['wood', 'plaster', 'tile', 'stone', 'concrete', 'paint', 'metal', 'glow', 'glass'];

export function place(g: BufferGeometry, m: Material, cast = true, receive = true): Mesh {
  const mesh = new Mesh(g, m); mesh.castShadow = cast; mesh.receiveShadow = receive; mesh.matrixAutoUpdate = false; return mesh;
}

/** Fixed palette. */
export const INK = { vermilion: '#b3260f', vermilionDark: '#7c1a0c', timber: '#4a2f1e', timberDark: '#241712', plaster: '#e9dfcb', slate: '#4b535c', slateBlue: '#3d4d5c', stone: '#8d897f', stoneDark: '#5e5b55', concrete: '#a9a69d', gold: '#d79a34', paper: '#ffcf8a', steel: '#9aa1a8', dark: '#1a1b1e', white: '#ece9e2' } as const;
