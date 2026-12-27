import { BufferAttribute, BufferGeometry, Camera, HalfFloatType, LinearFilter, Mesh, NoBlending, Scene, ShaderMaterial, type IUniform, type WebGLRenderer, WebGLRenderTarget } from 'three';

/** Small helpers shared by the picture's own passes: one triangle over the screen, and the targets they draw into. */

const VERTEX = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }';

export class ScreenPass {
  private readonly scene = new Scene(); private readonly camera = new Camera(); private readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  constructor() {
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2));
    this.mesh = new Mesh(g); this.mesh.frustumCulled = false; this.scene.add(this.mesh); this.scene.matrixWorldAutoUpdate = false;
  }
  draw(renderer: WebGLRenderer, material: ShaderMaterial, target: WebGLRenderTarget): void { this.mesh.material = material; renderer.setRenderTarget(target); renderer.render(this.scene, this.camera); }
  dispose(): void { this.mesh.geometry.dispose(); }
}

export const screenMaterial = (fragmentShader: string, uniforms: Record<string, IUniform>, defines: Record<string, string | number> = {}): ShaderMaterial =>
  new ShaderMaterial({ vertexShader: VERTEX, fragmentShader: `varying vec2 vUv;\n${fragmentShader}`, uniforms, defines, depthTest: false, depthWrite: false, blending: NoBlending, toneMapped: false, fog: false });

export const lightTarget = (): WebGLRenderTarget => new WebGLRenderTarget(1, 1, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false });

/** Drops pixels that are not a number. Bits, not isnan(): Direct3D's compiler assumes there are none and removes that test. */
export const SOUND_GLSL = /* glsl */ `
vec3 sound(vec3 c) { uvec3 b = floatBitsToUint(c) & 0x7f800000u; return any(equal(b, uvec3(0x7f800000u))) ? vec3(0.0) : max(c, vec3(0.0)); }`;
/** Per-pixel dither that looks even to the eye. */
export const DITHER_GLSL = /* glsl */ `
float dither(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }`;
