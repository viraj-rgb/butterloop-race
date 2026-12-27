import { HalfFloatType, LinearFilter, LinearMipmapLinearFilter, type PerspectiveCamera, PerspectiveCamera as Camera, Plane, type Scene, Vector3, Vector4, type WebGLRenderer, WebGLRenderTarget } from 'three';
import { MIRRORED_LAYER } from './environment.ts';
import { MIRROR_UNIFORMS } from './ground-material.ts';

/** Draws the scene upside down under the road, for wet ground to look up. Only scenery on MIRRORED_LAYER is drawn. */
export class WetMirror {
  private readonly target = new WebGLRenderTarget(16, 16, { type: HalfFloatType, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, generateMipmaps: true });
  private readonly eye = new Camera(); private readonly plane = new Plane(); private readonly clip = new Vector4(); private readonly q = new Vector4();
  private readonly look = new Vector3(); private readonly up = new Vector3();
  private scale = 0.35;

  constructor() { this.eye.layers.set(MIRRORED_LAYER); this.eye.matrixAutoUpdate = true; }

  setSize(width: number, height: number, scale: number): void { this.scale = scale; this.target.setSize(Math.max(16, Math.round(width * this.scale)), Math.max(16, Math.round(height * this.scale))); }

  /** `level` is the height of the water surface. */
  render(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, level: number): void {
    MIRROR_UNIFORMS.uMirrorLevel.value = level;
    const { eye, look, up } = this, e = camera.matrixWorld.elements;
    if (camera.position.y - level < 0.05) return;
    // Mirror the position, the view direction and the up vector in the plane.
    eye.position.set(camera.position.x, 2 * level - camera.position.y, camera.position.z);
    look.set(-e[8]!, e[9]!, -e[10]!).multiplyScalar(10).add(eye.position); up.set(e[4]!, -e[5]!, e[6]!).negate();
    eye.up.copy(up); eye.lookAt(look); eye.updateMatrixWorld(); eye.matrixWorldInverse.copy(eye.matrixWorld).invert();
    eye.projectionMatrix.copy(camera.projectionMatrix);
    MIRROR_UNIFORMS.uMirror.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(eye.projectionMatrix).multiply(eye.matrixWorldInverse);
    // Slide the near plane onto the water, so nothing below it shows (Lengyel's oblique frustum).
    this.plane.setFromNormalAndCoplanarPoint(up.set(0, 1, 0), look.set(0, level + 0.02, 0)).applyMatrix4(eye.matrixWorldInverse);
    const { clip, q } = this, p = eye.projectionMatrix.elements; clip.set(this.plane.normal.x, this.plane.normal.y, this.plane.normal.z, this.plane.constant);
    q.set((Math.sign(clip.x) + p[8]!) / p[0]!, (Math.sign(clip.y) + p[9]!) / p[5]!, -1, (1 + p[10]!) / p[14]!); clip.multiplyScalar(2 / clip.dot(q));
    p[2] = clip.x; p[6] = clip.y; p[10] = clip.z + 1; p[14] = clip.w; eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert();
    const before = renderer.getRenderTarget(), shadows = renderer.shadowMap.autoUpdate;
    MIRROR_UNIFORMS.uMirrorOn.value = 0; MIRROR_UNIFORMS.tMirror.value = null; // banks beside the road share the ground's shader and must not look up the picture they are drawn into
    renderer.shadowMap.autoUpdate = false; renderer.setRenderTarget(this.target); renderer.clear(); renderer.render(scene, eye);
    renderer.setRenderTarget(before); renderer.shadowMap.autoUpdate = shadows; MIRROR_UNIFORMS.tMirror.value = this.target.texture; MIRROR_UNIFORMS.uMirrorOn.value = 1;
  }
  off(): void { MIRROR_UNIFORMS.uMirrorOn.value = 0; }
  dispose(): void { this.off(); MIRROR_UNIFORMS.tMirror.value = null; this.target.dispose(); }
}
