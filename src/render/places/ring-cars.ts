import { Color, Group, type Material, MeshStandardMaterial, type PerspectiveCamera, Vector3 } from 'three';
import type { MeshAsset } from '../assets.ts';
import { mood } from '../environment.ts';
import { LodScatter } from '../lod-scatter.ts';
import { patchMaterial } from '../shader-chunks.ts';

/** Light copies of the game's own cars, for garages, car parks and show stands. The nose points along +z. */
export const PARKED = ['hatch', 'coupe', 'rally', 'drift', 'sports', 'vintage'] as const;
export const RACERS = ['formula', 'fv10', 'fground'] as const;
export type StillCar = (typeof PARKED)[number] | (typeof RACERS)[number];
export const PAINTS = ['#c9ccce', '#d8d5cc', '#1a1c20', '#5d656d', '#8f979e', '#27406a', '#7c1f18', '#33523f', '#a9967a', '#2f3135', '#b7bcc0', '#16324f', '#c77f2a', '#5a2d3a'].map((c) => new Color(c));

export function carPaint(): Material {
  const night: Record<string, number> = (mood.lamps ?? 0) >= 0.4 ? { LAMPLIT: 1 } : {};
  return patchMaterial(new MeshStandardMaterial({ roughness: 1, metalness: 1, vertexColors: true }), {
    key: `ring-cars${'LAMPLIT' in night}`, defines: night, vertexPars: 'attribute vec4 aLook; varying vec4 vLook;', vertex: [['begin_vertex', '#self\n vLook = aLook;'],
      // The colour of an instance is its paint, not a tint over everything.
['color_vertex', 'vColor = vec4(color.rgb, 1.0);\n#ifdef USE_INSTANCING_COLOR\n vColor.rgb *= mix(vec3(1.0), instanceColor, aLook.x); vColor.rgb *= mix(vec3(1.0), vec3(0.75) - 0.5 * instanceColor, aLook.w);\n#endif']],
    fragmentPars: 'varying vec4 vLook;', fragment: [['roughnessmap_fragment', 'float roughnessFactor = clamp(vLook.y, 0.05, 1.0);'], ['metalnessmap_fragment', 'float metalnessFactor = clamp(vLook.z, 0.0, 1.0);']],
  });
}

/** Many still cars, simpler with distance. */
export class Fleet {
  readonly group = new Group();
  private readonly lists = new Map<StillCar, number[]>();
  private scatters: LodScatter[] = [];
  private readonly last = new Vector3(1e9, 0, 0); private readonly dir = new Vector3(); private readonly lastDir = new Vector3();
  add(kind: StillCar, x: number, y: number, z: number, yaw: number, paint: Color, scale = 1): void {
    const l = this.lists.get(kind) ?? []; if (!l.length) this.lists.set(kind, l); l.push(x, y, z, yaw, scale, paint.r, paint.g, paint.b);
  }
  build(models: Map<string, MeshAsset>, lod: number): void {
    for (const s of this.scatters) s.dispose();
    const paint = carPaint();
    this.scatters = [...this.lists].map(([kind, l]) => {
      const race = (RACERS as readonly string[]).includes(kind), g = [0, 1].map((level) => { const src = models.get(`${race ? 'open' : 'park'}_${kind}_${level}`)!.geometry.clone(); const look = src.getAttribute('_look'); if (look) { src.setAttribute('aLook', look); src.deleteAttribute('_look'); } return src; });
      const s = new LodScatter(Float32Array.from(l), { levels: [{ parts: [{ geometry: g[0]!, material: () => paint }], to: race ? 40 : 34 }, { parts: [{ geometry: g[1]!, material: () => paint }], to: 700 }], shadows: [{ parts: [{ geometry: g[1]!, material: paint }], from: 0, to: 130 }], blend: 0, bound: 4 }, lod);
      this.group.add(s.group); return s;
    });
    this.last.set(1e9, 0, 0);
  }
  update(camera: PerspectiveCamera, cut: boolean): void {
    camera.getWorldDirection(this.dir); if (!cut && this.last.distanceToSquared(camera.position) < 36 && this.dir.dot(this.lastDir) > 0.97) return;
    this.last.copy(camera.position); this.lastDir.copy(this.dir); for (const s of this.scatters) s.refill(camera, this.dir);
  }
}
