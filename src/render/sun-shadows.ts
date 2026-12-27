import { type BufferGeometry, DirectionalLight, InstancedMesh, Mesh, type MeshStandardMaterial, type Object3D, type PerspectiveCamera, type Scene, SkinnedMesh, Vector3 } from 'three';
import { MIRRORED_LAYER, mood, REFLECTED_LAYER, SUN_COLOUR, SUN_DIRECTION } from './environment.ts';
import { SOFT_FROM, SUN_DEPTH } from './light-chunks.ts';

interface Cascade { light: DirectionalLight; half: number; ahead: number; /** Metres the focus may drift before the map is redrawn. 0 redraws every frame. */ slack: number; last: Vector3; dirty: boolean }

export interface ShadowQuality { sizes: readonly number[]; halves: readonly number[]; /** Edges near the car widen with the height of what casts them. */ soft: boolean }

const DEPTH = SUN_DEPTH / 2;

/** One sun split over nested shadow maps. The far maps hold still until the car has moved on. */
export class SunShadows {
  private cascades: Cascade[] = [];
  private readonly scene: Scene;
  private readonly right = new Vector3(); private readonly up = new Vector3();
  private readonly focus = new Vector3(); private readonly fwd = new Vector3();

  constructor(scene: Scene) {
    this.scene = scene; this.aim();
  }

  /** Reads the current mood. Call after every change of place. */
  aim(): void {
    this.right.crossVectors(new Vector3(0, 1, 0), SUN_DIRECTION).normalize(); this.up.crossVectors(SUN_DIRECTION, this.right).normalize();
    this.cascades.forEach((c, i) => { c.light.color.copy(SUN_COLOUR); c.light.intensity = i === 0 ? mood.sunPower : 0; });
    this.invalidate();
  }

  configure(q: ShadowQuality): void {
    for (const c of this.cascades) { this.scene.remove(c.light, c.light.target); c.light.shadow.dispose(); c.light.dispose(); }
    this.cascades = q.sizes.map((size, i) => {
      const half = q.halves[i]!, light = new DirectionalLight(SUN_COLOUR, i === 0 ? mood.sunPower : 0);
      light.castShadow = size > 0;
      const cam = light.shadow.camera;
      cam.left = -half; cam.right = half; cam.top = half; cam.bottom = -half; cam.near = 1; cam.far = SUN_DEPTH + 1;
      cam.updateProjectionMatrix();
      light.shadow.mapSize.set(size, size);
      const texel = size > 0 ? (half * 2) / size : 1;
      // The shader reads the size of a texel from the radius: see sunSoft.
      light.shadow.radius = i === 0 && q.soft ? SOFT_FROM + texel : 1;
      // Casters are drawn from behind, so little is needed: more would lift shadows off the tyres.
      light.shadow.bias = -(0.012 + texel * 0.9) / SUN_DEPTH;
      light.shadow.normalBias = texel * 1.1;
      light.shadow.autoUpdate = false;
      // Every view sees the same lights, or each one would need its own version of every shader.
      light.layers.enable(REFLECTED_LAYER); light.layers.enable(MIRRORED_LAYER);
      this.scene.add(light, light.target);
      return { light, half, ahead: half * 0.72, slack: i === 0 ? 0 : i === 1 ? half * 0.03 : half * 0.12, last: new Vector3(1e9, 0, 0), dirty: true };
    });
  }

  invalidate(): void { for (const c of this.cascades) c.dirty = true; }

  /**
   * Compiling a scene leaves out the shaders of the shadow maps. This lets one caster of each kind into the
   * next frame wherever it stands, so none is met for the first time on the road. Call the result after that frame.
   */
  warm(): () => void {
    const kinds = new Map<string, Mesh>();
    const visit = (o: Object3D): void => {
      if (!o.visible && !o.userData.casts) return;
      if (o instanceof Mesh && (o.castShadow || o.userData.casts)) {
        const solid = o.geometry as BufferGeometry, form = `${Object.keys(solid.attributes).sort().join()} ${o instanceof InstancedMesh} ${o instanceof SkinnedMesh} ${o.customDepthMaterial?.uuid ?? ''}`;
        for (const m of [o.material].flat() as MeshStandardMaterial[]) { const key = `${form} ${!!m.map} ${m.alphaTest > 0} ${m.alphaToCoverage} ${m.side} ${m.shadowSide}`; if (!kinds.has(key)) kinds.set(key, o); }
      }
      for (const child of o.children) visit(child);
    };
    visit(this.scene); this.invalidate();
    const before = [...kinds.values()].map((o) => ({ o, visible: o.visible, castShadow: o.castShadow, frustumCulled: o.frustumCulled, onBeforeShadow: o.onBeforeShadow }));
    for (const { o, onBeforeShadow } of before) {
      o.visible = o.castShadow = true; o.frustumCulled = false;
      // Casters share one depth material, and three only looks again for its shader when told to.
      o.onBeforeShadow = (...a) => { onBeforeShadow.apply(o, a); a[5].needsUpdate = true; };
    }
    return () => { for (const { o, ...was } of before) Object.assign(o, was); };
  }

  /** `subject` keeps the player's car inside the sharpest map. */
  update(camera: PerspectiveCamera, subject: Vector3): void {
    camera.getWorldDirection(this.fwd); this.fwd.y = 0; this.fwd.normalize();
    let heavy = false; const lazy = mood.rain || mood.snow || mood.fog ? 3 : 1; // under cloud the far shadows are faint
    for (const [i, c] of this.cascades.entries()) {
      if (!c.light.castShadow) continue;
      if (i === 0) this.focus.copy(subject).addScaledVector(this.fwd, c.ahead * 0.5);
      else this.focus.copy(camera.position).addScaledVector(this.fwd, c.ahead);
      if (!c.dirty && c.slack > 0 && this.focus.distanceTo(c.last) < c.slack * lazy) continue;
      // Never redraw two large maps in the same frame.
      if (i > 0 && heavy && !c.dirty) continue;
      if (i > 0) heavy = true;
      c.last.copy(this.focus); c.dirty = false;
      // Snap to whole texels so edges do not crawl.
      const texel = (c.half * 2) / c.light.shadow.mapSize.x;
      const a = Math.round(this.focus.dot(this.right) / texel) * texel, b = Math.round(this.focus.dot(this.up) / texel) * texel, d = this.focus.dot(SUN_DIRECTION);
      c.light.target.position.set(0, 0, 0).addScaledVector(this.right, a).addScaledVector(this.up, b).addScaledVector(SUN_DIRECTION, d);
      c.light.position.copy(c.light.target.position).addScaledVector(SUN_DIRECTION, DEPTH);
      c.light.updateMatrixWorld(); c.light.target.updateMatrixWorld();
      c.light.shadow.needsUpdate = true;
    }
  }
}
