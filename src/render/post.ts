import { BufferAttribute, BufferGeometry, Camera, HalfFloatType, type Material, Mesh, type Object3D, type PerspectiveCamera, Scene, ShaderMaterial, type Vector2, Vector3, type Vector4, type WebGLRenderer, WebGLRenderTarget } from 'three';
import { EffectComposer, EffectPass, RenderPass, SMAAEffect, SMAAPreset } from 'postprocessing';
import { N8AOPostPass } from 'n8ao';
import { clamp01 } from '../core/math.ts';
import type { QualityProfile } from './quality.ts';
import { mood, moodPlace, SUN_COLOUR, SUN_DIRECTION } from './environment.ts';
import { MotionBlurEffect } from './post-blur.ts';
import { GradeEffect } from './post-grade.ts';

/** A place that gives off hot air: in the world, with how hot it is, 0 to 1. */
export interface Hot { readonly at: Vector3; heat: number }
export interface PictureState { hot?: readonly Hot[]; boost: number; time: number; exposure: number; fade: number }

/** The shader materials a pass and its helpers hold on to. */
function screenMaterials(from: unknown, into: Set<Material>, depth = 4): Set<Material> {
  if (from instanceof ShaderMaterial) into.add(from);
  else if (depth > 0 && from && typeof from === 'object' && !(from instanceof Scene || from instanceof Camera || ArrayBuffer.isView(from))) for (const v of Object.values(from)) screenMaterials(v, into, depth - 1);
  return into;
}

/** Everything between the drawn scene and the screen. */
export class PostChain {
  private readonly composer: EffectComposer;
  private readonly grade: GradeEffect;
  private readonly blur: MotionBlurEffect | null = null;
  private readonly ao: N8AOPostPass | null = null;
  private readonly sun = new Vector3();
  blurEnabled = true;

  constructor(renderer: WebGLRenderer, scene: Scene, camera: Camera, q: QualityProfile) {
    this.composer = new EffectComposer(renderer, { frameBufferType: HalfFloatType, multisampling: q.msaa });
    this.composer.addPass(new RenderPass(scene, camera));
    if (q.ao) {
      const ao = this.ao = new N8AOPostPass(scene, camera, 1, 1);
      ao.autoDetectTransparency = false; // it would draw the whole scene twice more for the sake of glass and smoke
      ao.configuration.aoRadius = 1.35; ao.configuration.distanceFalloff = 0.55; ao.configuration.intensity = 2.5;
      ao.configuration.halfRes = true; ao.configuration.depthAwareUpsampling = true; ao.configuration.gammaCorrection = false;
      ao.setQualityMode(q.msaa > 0 && q.pixelRatio >= 2 ? 'Medium' : 'Performance');
      this.composer.addPass(ao);
    }
    if (q.motionBlur) { this.blur = new MotionBlurEffect(); this.composer.addPass(new EffectPass(camera, this.blur)); }
    this.grade = new GradeEffect({ glow: q.bloom ? (q.msaa === 0 ? 5 : 6) : 0, rays: q.godRays, dirt: q.godRays, eye: true, sharpen: 0.12, haze: q.godRays });
    this.composer.addPass(new EffectPass(camera, this.grade));
    if (q.msaa === 0) this.composer.addPass(new EffectPass(camera, new SMAAEffect({ preset: SMAAPreset.LOW })));
  }

  /** Has the driver build the shaders of the finished picture. Call it early: it returns at once. */
  prepare(renderer: WebGLRenderer): void {
    const shape = new BufferGeometry(), scene = new Scene(), eye = new Camera(), half = new WebGLRenderTarget(1, 1, { type: HalfFloatType }), before = renderer.getRenderTarget(), passes = this.composer.passes;
    shape.setAttribute('position', new BufferAttribute(new Float32Array(9), 3)); shape.setAttribute('uv', new BufferAttribute(new Float32Array(6), 2));
    for (const [i, pass] of passes.entries()) {
      // Only the last pass draws to the screen itself, which has another colour format.
      const last = i === passes.length - 1, own = last ? pass.fullscreenMaterial : null, list = [...screenMaterials(pass, new Set())].map((m) => ({ m, screen: m === own }));
      for (const screen of [false, true]) {
        const some = list.filter((x) => x.screen === screen).map((x) => new Mesh(shape, x.m)); if (!some.length) continue;
        renderer.setRenderTarget(screen ? null : half); renderer.compile({ traverse: (f: (o: Object3D) => void) => some.forEach(f), traverseVisible: () => {} } as unknown as Object3D, eye, scene);
      }
    }
    renderer.setRenderTarget(before); half.dispose();
  }

  setSize(w: number, h: number): void { this.composer.setSize(w, h, false); }
  cut(): void { this.blur?.cut(); this.grade.cut(); }

  render(dt: number, camera: PerspectiveCamera, subject: Vector3, view: PictureState): void {
    // Hold a 1/90 s shutter whatever the frame rate, and none after a long gap.
    this.blur?.track(camera, subject, this.blurEnabled && dt < 0.09 ? Math.min(1.3, 0.011 / Math.max(dt, 0.002)) : 0);
    this.sun.copy(camera.position).addScaledVector(SUN_DIRECTION, 1000).project(camera);
    const g = this.grade, off = Math.max(Math.abs(this.sun.x), Math.abs(this.sun.y));
    g.sunAt.set(this.sun.x * 0.5 + 0.5, this.sun.y * 0.5 + 0.5);
    g.set('rayPower', this.sun.z < 1 && mood.rays ? 0.30 * Math.max(0, 1 - Math.max(0, off - 0.8) / 0.9) : 0); (g.get('rayColour') as Vector3).set(SUN_COLOUR.r, 0.35 + 0.65 * SUN_COLOUR.g, 0.35 + 0.65 * SUN_COLOUR.b);
    g.set('glowPower', 0.11 + 0.05 * mood.night); g.set('dirtPower', 0.16 * Math.max(mood.night, mood.wet * 0.7));
    g.set('boost', view.boost); g.set('time', view.time % 10); g.set('exposure', view.exposure); g.set('fade', view.fade);
    this.shimmer(camera); this.heat(camera, view.hot ?? []); this.composer.render(dt);
  }
  /** Heat over the desert, on the tiers that can show it: when it is dry and the sun is up. */
  private shimmer(camera: PerspectiveCamera): void {
    const out = this.grade.get('shimmer') as Vector2, on = this.ao !== null && moodPlace === 'mesa' && mood.wet < 0.1 && !mood.snow && !mood.fog ? clamp01(1 - mood.night * 3) : 0; if (on === 0) { out.set(0, 0); return; }
    // The horizon lies where a level look ahead meets the picture.
    const v = camera.getWorldDirection(this.sun); v.y = -0.012 * Math.hypot(v.x, v.z); v.multiplyScalar(1000).add(camera.position).project(camera); out.set(v.y * 0.5 + 0.5, on);
  }
  private heat(camera: PerspectiveCamera, hot: readonly Hot[]): void {
    const out = this.grade.get('hot') as Vector4[];
    out.forEach((o, i) => {
      const h = hot[i]; if (!h || h.heat < 0.02) { o.w = 0; return; }
      const v = this.sun.copy(h.at).applyMatrix4(camera.matrixWorldInverse), far = -v.z; if (far < 1.2 || far > 45) { o.w = 0; return; }
      v.applyMatrix4(camera.projectionMatrix); o.set(v.x * 0.5 + 0.5, v.y * 0.5 + 0.5, (0.42 / far) * camera.projectionMatrix.elements[5]! * 0.5, h.heat * clamp01((45 - far) / 20));
    });
  }
  dispose(): void { this.ao?.depthMipAtlas?.dispose(); this.composer.dispose(); }
}
