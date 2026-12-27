import { DataTexture, Group, type MeshStandardMaterial, MeshStandardMaterial as Standard, type PerspectiveCamera, type Texture, Vector3, type WebGLRenderer } from 'three';
import type { Terrain } from '../core/terrain.ts';
import type { AssetLoader, MeshAsset } from './assets.ts';
import { barkMaterial, impostorMaterial, leafMaterial, scannedMaterial } from './foliage-material.ts';
import { Grass } from './grass.ts';
import { bakeImpostors, type ImpostorAtlas, type Member, type Subject } from './impostors.ts';
import type { Circle } from './layout.ts';
import { LodScatter } from './lod-scatter.ts';
import { type Grove, GROVES, plant, type Tree, TREES } from './planting.ts';
import type { QualityProfile } from './quality.ts';

export interface Bark { map: Texture; nr: Texture }
export interface VegetationAssets { trees: Map<string, MeshAsset>; props: Map<string, MeshAsset>; leaves: Texture; grass: Texture; smooth: Bark; rough: Bark }

export async function fetchPlants(loader: AssetLoader): Promise<VegetationAssets> {
  const [trees, props, smooth, rough, leaves, grass] = await Promise.all([loader.meshes('trees.glb'), loader.meshes('props.glb'), loader.surface('sakura_bark'), loader.surface('cedar_bark'), loader.texture('leaves.webp', { repeat: false, flipY: false }), loader.texture('grass.webp', { repeat: false })]);
  return { trees, props, leaves, grass, smooth, rough };
}

const ROUGH_BARK: ReadonlySet<string> = new Set(['cedar', 'cedarB', 'pine']);
/** Bamboo has no bark: its culms carry their own colour. */
const PLAIN = new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); PLAIN.needsUpdate = true;
/** A normal map without bumps: smooth stems then share the program of the rough ones. */
const SMOOTH = new DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1); SMOOTH.needsUpdate = true;

/** What stands in each far grove: tree, share of crimson to green, and how tall. Laid out on a turning spiral. */
const grove = (name: Grove, behind: number, list: readonly (readonly [Tree, number, number, number, number])[]): Subject => ({
  name, behind, members: list.map(([tree, scale, r, g, b], i): Member => { const a = i * 2.39996, d = 3.3 * Math.sqrt(i); return { tree, x: Math.cos(a) * d, z: Math.sin(a) * d, scale, turn: i * 1.7, tint: [r, g, b] }; }),
});
const SUBJECTS: readonly Subject[] = [
  ...TREES.map((name): Subject => ({ name, behind: name === 'sakura' ? 0x9a7078 : name.startsWith('maple') ? 0x7a3a14 : name === 'bamboo' ? 0x46551c : 0x232c12, members: [{ tree: name, x: 0, z: 0, scale: 1, turn: 0, tint: [1, 1, 1] }] })),
  grove('dark', 0x1c2612, [['cedar', 1.05, 1, 1, 1], ['cedar', 0.9, 0.9, 1, 0.9], ['cedarB', 1.2, 1, 1, 1], ['cedar', 1.12, 1.05, 1, 0.9], ['cedar', 0.84, 1, 1, 1], ['zelkova', 0.9, 0.9, 0.9, 0.8], ['cedar', 0.98, 0.92, 1, 1], ['cedarB', 1.25, 1, 1, 1], ['cedar', 0.94, 1, 1, 0.9], ['zelkova', 0.8, 1.3, 1, 0.7]]),
  grove('green', 0x2a3414, [['zelkova', 1.15, 0.95, 0.95, 0.9], ['zelkova', 1, 1.15, 1.02, 0.8], ['cedar', 0.8, 1, 1, 1], ['zelkova', 1.08, 0.85, 0.9, 0.9], ['pine', 1.1, 1, 1, 1], ['zelkova', 0.92, 1.35, 1.05, 0.7], ['cedarB', 1.1, 1, 1, 1], ['zelkova', 1.02, 1, 0.95, 0.9], ['mapleA', 1.2, 0.5, 1, 0.45]]),
  grove('autumn', 0x4a3414, [['zelkova', 1.1, 2.0, 1.15, 0.6], ['zelkova', 0.95, 1.1, 1, 0.8], ['mapleA', 1.25, 1, 0.62, 0.4], ['cedar', 0.78, 1, 1, 1], ['zelkova', 1.05, 1.8, 1.25, 0.55], ['mapleB', 1.4, 1, 0.95, 0.5], ['zelkova', 0.9, 1.5, 0.95, 0.6], ['cedarB', 1.05, 1, 1, 1], ['zelkova', 1, 0.95, 0.95, 0.85]]),
  grove('flame', 0x5e2a10, [['mapleA', 1.35, 0.9, 0.36, 0.25], ['zelkova', 1.0, 2.1, 0.9, 0.5], ['mapleA', 1.2, 1, 0.62, 0.35], ['mapleB', 1.5, 1.05, 0.9, 0.5], ['cedar', 0.76, 1, 1, 1], ['mapleA', 1.3, 0.85, 0.3, 0.22], ['zelkova', 0.95, 1.3, 1, 0.7], ['mapleA', 1.15, 1.05, 1.05, 0.5], ['mapleB', 1.45, 0.95, 0.5, 0.3]]),
];

/** Forest, undergrowth, stones and grass. */
export class Vegetation {
  readonly group = new Group();
  private readonly scatters: LodScatter[] = [];
  private grass: Grass | null = null;
  private atlas: ImpostorAtlas | null = null;
  private readonly last = new Vector3(1e9, 0, 0); private readonly lastDir = new Vector3(); private readonly dir = new Vector3();
  private turn = 0;
  private readonly renderer: WebGLRenderer; private readonly terrain: Terrain; private readonly keepOut: readonly Circle[]; private readonly assets: VegetationAssets;

  constructor(renderer: WebGLRenderer, terrain: Terrain, keepOut: readonly Circle[], assets: VegetationAssets) {
    this.renderer = renderer; this.terrain = terrain; this.keepOut = keepOut; this.assets = assets;
  }

  build(q: QualityProfile): void {
    for (const s of this.scatters) s.dispose();
    this.scatters.length = 0; this.grass?.dispose(); this.grass = null;
    const { trees, props, leaves, grass, smooth, rough } = this.assets, a2c = q.msaa > 0, bark = (name: string): Bark => (ROUGH_BARK.has(name) ? rough : smooth);
    this.atlas ??= bakeImpostors(this.renderer, SUBJECTS, trees, leaves, (name) => (name === 'bamboo' ? PLAIN : bark(name).map));
    const atlas = this.atlas, p = plant(this.terrain, this.keepOut, q.foliage), add = (s: LodScatter) => { this.scatters.push(s); this.group.add(s.group); };
    const depthLeaf = new Standard({ map: leaves, alphaTest: 0.42 }), depthBark = new Standard(), farShadow = new Standard({ map: atlas.albedo, alphaTest: 0.4 });

    const far = (name: string, from: number) => ({ to: from, parts: [{ geometry: atlas.card.get(name)!, material: (f: number, t: number, bl: number) => impostorMaterial(atlas.albedo, atlas.normals, { from: f, to: t / q.lod, blend: bl }, a2c) }] });

    for (const name of TREES) {
      if (p.trees[name].length === 0) continue;
      const g = (part: string) => trees.get(`${name}_${part}`)!.geometry, b = bark(name), low = name === 'bush', sway = name.startsWith('cedar') || name === 'pine' ? 0.45 : low ? 0.12 : 1;
      const level = (lod: 0 | 1, to: number) => ({ to, parts: [
        { geometry: g(`leaf${lod}`), material: (f: number, t: number, bl: number) => leafMaterial(leaves, { from: f, to: t, blend: bl }, a2c, sway) },
        ...(low ? [] : [{ geometry: g(`bark${lod}`), material: (f: number, t: number, bl: number) => (name === 'bamboo' ? barkMaterial(PLAIN, SMOOTH, { from: f, to: t, blend: bl }) : barkMaterial(b.map, b.nr, { from: f, to: t, blend: bl }, [1.5, 1.5, 1.5])) }]),
      ] });
      add(new LodScatter(p.trees[name], {
        levels: low ? [level(0, 20), level(1, 90)] : [level(0, 46), level(1, 150), far(name, 2600)],
        shadows: [{ from: 0, to: (low ? 36 : 95) * q.lod, parts: [{ geometry: g('leaf1'), material: depthLeaf }, ...(low ? [] : [{ geometry: g('bark1'), material: depthBark }])] }, ...(low ? [] : [{ from: 95 * q.lod, to: 420 * q.lod, parts: [{ geometry: atlas.card.get(name)!, material: farShadow }] }])],
        blend: low ? 3 : 7, bound: low ? 2 : 8, reflected: !low,
      }, q.lod));
    }
    for (const name of GROVES) if (p.groves[name].length > 0) add(new LodScatter(p.groves[name], { levels: [far(name, 2900)], blend: 7, bound: 16 }, Math.max(0.75, q.lod)));
    const scan = (names: string[], lists: Float32Array[], near: number, far: number, leafy: boolean, shadow: number) => names.forEach((n, i) => {
      const a = props.get(`${n}_0`), c = props.get(`${n}_1`); if (!a || !c || !lists[i]!.length) return;
      const mat = a.material as MeshStandardMaterial;
      add(new LodScatter(lists[i]!, {
        levels: [{ to: near, parts: [{ geometry: a.geometry, material: (f, t, bl) => scannedMaterial(mat, { from: f, to: t, blend: bl }, a2c, leafy) }] }, { to: far, parts: [{ geometry: c.geometry, material: (f, t, bl) => scannedMaterial(mat, { from: f, to: t, blend: bl }, a2c, leafy) }] }],
        shadows: [{ from: 0, to: shadow * q.lod, parts: [{ geometry: c.geometry, material: leafy ? new Standard({ map: mat.map, alphaTest: 0.4 }) : mat }] }], blend: 4, bound: 3,
      }, q.lod));
    });
    scan([0, 1, 2, 3].map((i) => `shrub_02_p${i}`), p.shrubs, 22, 120, true, 60);
    scan([0, 1, 2, 3].map((i) => `fern_02_p${i}`), p.ferns, 16, 80, true, 36);
    scan([0, 1, 2, 3, 4, 5].map((i) => `rock_moss_set_01_p${i}`), p.mossRocks, 26, 160, false, 60);
    scan(['rock_face_01', 'rock_face_02'], p.boulders, 40, 420, false, 160);
    scan(['namaqualand_cliff_02'], [p.cliffs], 70, 900, false, 260);
    if (q.grass > 0) { this.grass = new Grass(this.terrain, this.keepOut, grass, Math.min(1, q.grass), 30 + 22 * q.grass, a2c); this.group.add(this.grass.mesh); }
    this.last.set(1e9, 0, 0); this.turn = 0;
  }

  dispose(): void { for (const s of this.scatters) s.dispose(); this.scatters.length = 0; this.grass?.dispose(); this.atlas?.dispose(); this.atlas = null; }

  get stats(): Record<string, number> { return { species: this.scatters.length, trees: this.scatters.length }; }

  /** Refreshes a few species per frame; `all` does everything at once, for cuts and loading. */
  update(camera: PerspectiveCamera, all = false): boolean {
    camera.getWorldDirection(this.dir);
    this.grass?.update(camera.position.x, camera.position.z, all);
    if (all) { for (const s of this.scatters) s.refill(camera, this.dir); this.last.copy(camera.position); this.lastDir.copy(this.dir); this.turn = this.scatters.length; return true; }
    if (this.turn >= this.scatters.length) {
      if (camera.position.distanceTo(this.last) < 5 && this.dir.dot(this.lastDir) > 0.985) return false;
      this.turn = 0; this.last.copy(camera.position); this.lastDir.copy(this.dir);
    }
    const per = Math.max(3, Math.ceil(this.scatters.length / 6));
    for (let i = 0; i < per && this.turn < this.scatters.length; i++) this.scatters[this.turn++]!.refill(camera, this.dir);
    return false;
  }
}
