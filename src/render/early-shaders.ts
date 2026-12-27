import { BufferGeometry, type Camera, Float32BufferAttribute, InstancedMesh, type Material, Mesh, type Object3D, Points, type Scene, SkinnedMesh, type WebGLRenderer, type WebGLRenderTarget } from 'three';

/** True behind the loading screen, while a place is looked over so that everything in it has been drawn once. */
export const warming = { now: false };

type Drawn = Mesh | Points;
const isDrawn = (o: Object3D): o is Drawn => o instanceof Mesh || o instanceof Points;

/** What three looks at, besides the material, when it writes a shader: two things alike in this share one. */
function form(o: Drawn): string {
  const a = (o.geometry as BufferGeometry).attributes, colour = a.color as { itemSize: number } | undefined;
  return `${o instanceof InstancedMesh ? (o.instanceColor ? 'ic' : 'i') : ''}${o instanceof SkinnedMesh ? 's' : ''}${o instanceof Points ? 'p' : ''}${colour?.itemSize === 4 ? 'a' : ''}${a.normal ? 'n' : ''}${a.tangent ? 't' : ''}${a.uv ? 'u' : ''}`;
}

/** A scrap of a material, so that its shader can be sent before anything is made of it. */
export function swatch(material: Material): Mesh {
  if (!scrap) { scrap = new BufferGeometry(); for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2]] as const) scrap.setAttribute(name, new Float32BufferAttribute(new Float32Array(3 * size), size)); }
  return new Mesh(scrap, material);
}
let scrap: BufferGeometry | null = null;

/**
 * Sends shaders to the graphics driver while the rest of a place is still being built, so both work at once.
 * three goes through every object it is given, although hundreds share a material: this hands it one of each kind.
 */
export class EarlyShaders {
  private readonly seen = new Map<Material, Set<string>>();

  /** `target` only says which kind of picture is drawn into; `dress` may add to a material before it is built. */
  constructor(private readonly renderer: WebGLRenderer, private readonly scene: Scene, private readonly camera: Camera, private readonly target: WebGLRenderTarget, private readonly dress: (m: Material) => void = () => {}) {}

  /** One object of each kind that has not been sent yet. */
  private fresh(roots: readonly Object3D[]): Drawn[] {
    const out: Drawn[] = [];
    for (const root of roots) root.traverse((o) => {
      if (!isDrawn(o) || !o.material) return;
      const kind = form(o); let isNew = false;
      for (const m of [o.material].flat() as Material[]) {
        let forms = this.seen.get(m); if (!forms) { this.seen.set(m, forms = new Set()); this.dress(m); }
        if (!forms.has(kind)) { forms.add(kind); isNew = true; }
      }
      if (isNew) out.push(o);
    });
    return out;
  }

  /** Returns at once. The promise resolves when the shaders of these objects are ready. */
  send(...roots: readonly Object3D[]): Promise<unknown> {
    const list = this.fresh(roots); if (!list.length) return Promise.resolve();
    const before = this.renderer.getRenderTarget(), face = this.renderer.getActiveCubeFace(), stand = { traverse: (f: (o: Object3D) => void) => list.forEach(f), traverseVisible: () => {} } as unknown as Object3D;
    this.renderer.setRenderTarget(this.target);
    try { return this.renderer.compileAsync(stand, this.camera, this.scene); } finally { this.renderer.setRenderTarget(before, face); }
  }
}
