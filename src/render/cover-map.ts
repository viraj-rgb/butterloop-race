import { HalfFloatType, type Group, LinearFilter, Mesh, NoBlending, type Object3D, OrthographicCamera, RedFormat, Scene, ShaderMaterial, type WebGLRenderer, WebGLRenderTarget, Color } from 'three';
import type { Terrain } from '../core/terrain.ts';
import { MOOD_UNIFORMS } from './environment.ts';

const LONGEST = 2048, TOP = 600, NOTHING = -999;

/** Reads the height of whatever stands above a point. 1 under open sky, 0 below a roof, a bridge or inside a hill. */
export const COVER_GLSL = /* glsl */ `
#ifndef COVER_FN
#define COVER_FN
uniform sampler2D uCover; uniform vec4 uCoverAt;
float openSky(vec3 p) {
  vec2 q = (p.xz - uCoverAt.xy) * uCoverAt.zw, e = step(vec2(0.0), q) * step(q, vec2(1.0));
  return 1.0 - e.x * e.y * smoothstep(0.7, 1.7, textureLod(uCover, q, 0.0).r - p.y);
}
#endif
`;

/** One picture of the place from straight above, holding heights. Rain and snow stop at whatever it shows. */
export class CoverMap {
  private readonly target: WebGLRenderTarget;

  constructor(renderer: WebGLRenderer, terrain: Terrain, roots: readonly Group[]) {
    const { x0, x1, z0, z1 } = terrain.bounds, w = x1 - x0, h = z1 - z0, k = LONGEST / Math.max(w, h);
    this.target = new WebGLRenderTarget(Math.round(w * k), Math.round(h * k), { type: HalfFloatType, format: RedFormat, minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false });
    const scene = new Scene(), eye = new OrthographicCamera(x0, x1, -z0, -z1, 1, TOP * 2), homes: [Object3D, Object3D | null][] = [];
    scene.matrixWorldAutoUpdate = false; eye.position.set(0, TOP, 0); eye.up.set(0, 0, -1); eye.lookAt(0, 0, 0); eye.updateMatrixWorld();
    const material = new ShaderMaterial({ blending: NoBlending, side: 2,
      vertexShader: 'varying float vY; void main() { vec4 w = vec4(position, 1.0);\n#ifdef USE_INSTANCING\n w = instanceMatrix * w;\n#endif\n w = modelMatrix * w; vY = w.y; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: 'varying float vY; void main() { gl_FragColor = vec4(vY, 0.0, 0.0, 1.0); }' });
    scene.overrideMaterial = material;
    for (const g of roots) { homes.push([g, g.parent]); scene.add(g); }
    const before = renderer.getRenderTarget(), clear = renderer.getClearColor(new Color()), alpha = renderer.getClearAlpha(), hidden: Object3D[] = [];
    // Glow and decals have no body; only solid things keep the rain off.
    scene.traverse((o) => { if (o instanceof Mesh && o.visible && !Array.isArray(o.material) && (o.material.transparent || o.material instanceof ShaderMaterial)) { o.visible = false; hidden.push(o); } });
    renderer.setClearColor(new Color().setRGB(NOTHING, 0, 0), 1); renderer.setRenderTarget(this.target); renderer.clear(); renderer.render(scene, eye);
    renderer.setRenderTarget(before); renderer.setClearColor(clear, alpha);
    for (const o of hidden) o.visible = true;
    for (const [g, home] of homes) home?.add(g);
    material.dispose();
    MOOD_UNIFORMS.uCover.value = this.target.texture; MOOD_UNIFORMS.uCoverAt.value.set(x0, z1, 1 / w, -1 / h);
  }
  dispose(): void { if (MOOD_UNIFORMS.uCover.value === this.target.texture) { MOOD_UNIFORMS.uCover.value = null; MOOD_UNIFORMS.uCoverAt.value.set(0, 0, 0, 0); } this.target.dispose(); }
}
