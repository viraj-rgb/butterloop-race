import { type Group, InstancedMesh, type Material, Mesh, Sphere, type Vector3 } from 'three';
import { MIRRORED_LAYER } from '../environment.ts';
import type { KitMaterials } from '../kit.ts';
import type { Ridges } from './dragon-ridges.ts';

/** Metres at which a fitting is only a few pixels, per unit of the quality tier's drawing distance. A wet road blurs it away much sooner. */
const FITTINGS = 640, FIGURES = 520, MIRRORED = 110;

/** Leaves out small fittings and figures that stand too far away to be made out. Walls, roofs and lamps always stay. */
export class Reach {
  private readonly items: { readonly mesh: Mesh; readonly ball: Sphere; readonly far: number }[] = [];

  /** `root` must stand where it will stay. */
  constructor(root: Group, kit: KitMaterials) {
    const large = new Set<Material>([kit.wood, kit.plaster, kit.tile, kit.stone, kit.concrete, kit.glow]);
    root.traverse((o) => {
      if (!(o instanceof Mesh) || Array.isArray(o.material) || large.has(o.material as Material)) return;
      const figure = o instanceof InstancedMesh, from = figure ? o.boundingSphere : o.geometry.boundingSphere; if (!from) return;
      const fitting = o.material === kit.metal || o.material === kit.paint || o.material === kit.glass || /^dragon-(cloth|people)/.test((o.material as Material).customProgramCacheKey());
      if (fitting) this.items.push({ mesh: o, ball: new Sphere().copy(from).applyMatrix4(o.matrixWorld), far: figure ? FIGURES : FITTINGS });
    });
  }

  update(eye: Vector3, lod: number, ridges: Ridges): void {
    for (const { mesh, ball, far } of this.items) {
      const away = ball.distanceToPoint(eye); mesh.visible = away < far * lod && !ridges.hides(mesh);
      if (away < MIRRORED) mesh.layers.enable(MIRRORED_LAYER); else mesh.layers.disable(MIRRORED_LAYER);
    }
  }
}
