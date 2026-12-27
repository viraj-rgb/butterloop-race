import { type BufferGeometry, Group, type Material, type MeshStandardMaterial, MeshStandardMaterial as Standard, type PerspectiveCamera, Vector3 } from 'three';
import type { Terrain } from '../../core/terrain.ts';
import type { MeshAsset } from '../assets.ts';
import { scannedMaterial } from '../foliage-material.ts';
import { LodScatter } from '../lod-scatter.ts';
import type { QualityProfile } from '../quality.ts';
import type { Box } from './docks-plan.ts';
import { ocotillo, pear, saguaro, snag, tuft, yucca } from './mesa-flora.ts';
import { planPlants, type Species } from './mesa-plan.ts';

/** Desert planting: scanned quiver trees, bushes and boulders, plus cacti, dry tufts and tumbleweeds built here. */

/** Plain vertex-coloured plants fade in and out with the same dither as the scanned ones. */
function builtMaterial(two = false): (f: number, t: number, bl: number) => Material {
  return (f, t, bl) => { const m = scannedMaterial(new Standard({ roughness: 0.9 }), { from: f, to: t, blend: bl }, false, false); m.vertexColors = true; if (two) m.side = 2; return m; };
}

export class Desert {
  readonly group = new Group();
  private readonly scatters: LodScatter[] = [];
  private readonly last = new Vector3(1e9, 0, 0); private readonly lastDir = new Vector3(); private readonly dir = new Vector3(); private turn = 0;
  private readonly terrain: Terrain; private readonly parts: Map<string, MeshAsset>; private readonly keep: readonly Box[];

  constructor(terrain: Terrain, parts: Map<string, MeshAsset>, keep: readonly Box[]) { this.terrain = terrain; this.parts = parts; this.keep = keep; }

  build(q: QualityProfile): void {
    for (const s of this.scatters) s.dispose();
    this.scatters.length = 0;
    const { lists, bank } = planPlants(this.terrain, this.keep, 0.25 + 0.75 * q.foliage), a2c = q.msaa > 0;
    const add = (s: LodScatter) => { this.scatters.push(s); this.group.add(s.group); };
    const scan = (sp: Species, names: string[], near: number, far: number, shadow: number, bound: number) => {
      const list = lists[sp]; if (!list.length) return;
      const level = (lod: 0 | 1, to: number) => ({ to, parts: names.map((n) => { const a = this.parts.get(`${n}_${lod}`)!, mat = a.material as MeshStandardMaterial, leafy = mat.alphaTest > 0 || mat.transparent || !!mat.alphaMap; return { geometry: a.geometry, material: (f: number, t: number, bl: number) => scannedMaterial(mat, { from: f, to: t, blend: bl }, a2c, leafy) }; }) });
      const shadowParts = names.map((n) => { const a = this.parts.get(`${n}_1`)!, mat = a.material as MeshStandardMaterial; return { geometry: a.geometry, material: mat.map ? new Standard({ map: mat.map, alphaTest: 0.4 }) : mat as Material }; });
      add(new LodScatter(list, { levels: [level(0, near), level(1, far)], shadows: [{ from: 0, to: shadow * q.lod, parts: shadowParts }], blend: 5, bound, reflected: false }, q.lod));
    };
    scan('quiver1', ['quiver_tree_01_p0', 'quiver_tree_01_p1'], 50, 520, 110, 6);
    scan('quiver2', ['quiver_tree_02'], 50, 520, 110, 5);
    scan('boulder2', ['namaqualand_boulder_02'], 45, 600, 90, 5);
    scan('boulder5', ['namaqualand_boulder_05'], 45, 600, 90, 5);
    scan('bush1', ['wild_rooibos_bush_p0', 'wild_rooibos_bush_p1', 'wild_rooibos_bush_p2'], 22, 150, 26, 3);
    scan('bush2', ['wild_rooibos_bush_p3', 'wild_rooibos_bush_p4', 'wild_rooibos_bush_p5'], 22, 150, 26, 3);
    /** Built plants: a full model up close, a plain one far off; shadows from the plain one. */
    const grown = (sp: Species, make: (plain: boolean) => BufferGeometry, near: number, far: number, shadow: number, bound: number, two = false) => {
      const list = lists[sp]; if (!list.length) return; const full = make(false), plain = make(true);
      add(new LodScatter(list, { levels: [{ to: near, parts: [{ geometry: full, material: builtMaterial(two), receive: true }] }, { to: far, parts: [{ geometry: plain, material: builtMaterial(two) }] }], shadows: [{ from: 0, to: shadow * q.lod, parts: [{ geometry: plain, material: new Standard({ side: two ? 2 : 0 }) }] }], blend: 6, bound, reflected: false }, q.lod));
    };
    (['saguaroA', 'saguaroB', 'saguaroC'] as const).forEach((sp, i) => grown(sp, (plain) => saguaro(i, plain), 60, 900, 150, 6));
    grown('ocotillo', ocotillo, 45, 420, 90, 4, true); grown('pear', pear, 34, 190, 40, 2); grown('yucca', yucca, 50, 620, 110, 5, true); grown('snag', snag, 55, 520, 110, 5);
    const grass = tuft(5), straw = (list: Float32Array, to: number) => { if (list.length) add(new LodScatter(list, { levels: [{ to, parts: [{ geometry: grass, material: builtMaterial(true), receive: true }] }], blend: 8, bound: 1, reflected: false }, q.lod)); };
    straw(lists.tuft, 48); straw(bank.tuft, 60);
    const stone = this.parts.get('namaqualand_boulder_05_1')!; if (bank.stone.length) add(new LodScatter(bank.stone, { levels: [{ to: 70, parts: [{ geometry: stone.geometry, material: (f, t, bl) => scannedMaterial(stone.material as MeshStandardMaterial, { from: f, to: t, blend: bl }, a2c, false) }] }], blend: 6, bound: 1, reflected: false }, q.lod));
    this.last.set(1e9, 0, 0); this.turn = 0;
  }

  /** Refreshes a few species per frame; `all` does everything at once, for cuts and loading. */
  update(camera: PerspectiveCamera, all = false): void {
    camera.getWorldDirection(this.dir);
    if (all) { for (const s of this.scatters) s.refill(camera, this.dir); this.last.copy(camera.position); this.lastDir.copy(this.dir); this.turn = this.scatters.length; return; }
    if (this.turn >= this.scatters.length) {
      if (camera.position.distanceTo(this.last) < 5 && this.dir.dot(this.lastDir) > 0.985) return;
      this.turn = 0; this.last.copy(camera.position); this.lastDir.copy(this.dir);
    }
    for (let i = 0; i < 3 && this.turn < this.scatters.length; i++) this.scatters[this.turn++]!.refill(camera, this.dir);
  }

  dispose(): void { for (const s of this.scatters) s.dispose(); this.scatters.length = 0; }
}
