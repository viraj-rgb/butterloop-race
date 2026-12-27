import { ClampToEdgeWrapping, LinearFilter, LinearMipmapLinearFilter, Mesh, NoBlending, NoColorSpace, OrthographicCamera, PlaneGeometry, RepeatWrapping, Scene, ShaderMaterial, SRGBColorSpace, type Texture, WebGLArrayRenderTarget, type WebGLRenderer, WebGLRenderTarget } from 'three';
import { type Painted, PAINTS } from './ground-paint.ts';
import type { QualityProfile } from './quality.ts';

interface Scan { readonly map: Texture; readonly nr: Texture }
export interface GroundFiles { readonly grass: Scan; readonly rock: Scan; readonly leaves: Scan; readonly gravel: Scan; readonly asphalt: Scan }

const SIZE = 1024;

const VERTEX = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
/** Brushes stay for the whole visit: building one takes the driver up to a second, painting with it a few milliseconds. */
const brushes = new Map<Painted, ShaderMaterial>();
function brush(kind: Painted): ShaderMaterial {
  let m = brushes.get(kind);
  if (!m) brushes.set(kind, m = new ShaderMaterial({ blending: NoBlending, depthTest: false, depthWrite: false, uniforms: { tFrom: { value: null }, uOne: { value: 1 } }, vertexShader: VERTEX, fragmentShader: PAINTS[kind] }));
  return m;
}
/** Starts building a place's brushes, so the driver works while the files are on their way. Resolves when they are ready. */
export async function prepareGround(renderer: WebGLRenderer, dirt: boolean): Promise<void> {
  const scene = new Scene(), shape = new PlaneGeometry(2, 2), target = new WebGLRenderTarget(1, 1), before = renderer.getRenderTarget();
  for (const kind of ['copy', 'grain', dirt ? 'treads' : 'wear'] as const) scene.add(new Mesh(shape, brush(kind)));
  renderer.setRenderTarget(target); const built = renderer.compileAsync(scene, new OrthographicCamera(-1, 1, 1, -1, 0, 1)); renderer.setRenderTarget(before); await built; target.dispose();
}

/**
 * Every surface of a place's land and road in two stacks of pictures: colours, and slopes with roughness.
 * One shader may read sixteen pictures at most; a stack counts as one, which leaves room for shadows and mirrors.
 */
export class GroundTextures {
  readonly uniforms: { tLand: { value: Texture }; tLandN: { value: Texture } };
  private readonly colour: WebGLArrayRenderTarget; private readonly shape: WebGLArrayRenderTarget; private readonly renderer: WebGLRenderer;
  private static live: GroundTextures | null = null;

  constructor(renderer: WebGLRenderer, files: GroundFiles, dirt: boolean, quality: QualityProfile) {
    this.renderer = renderer;
    const scans = [files.grass, files.rock, files.leaves, files.gravel, ...(dirt ? [] : [files.asphalt])];
    const stack = (depth: number, srgb: boolean): WebGLArrayRenderTarget => {
      const t = new WebGLArrayRenderTarget(SIZE, SIZE, depth, { depthBuffer: false, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, wrapS: RepeatWrapping, wrapT: RepeatWrapping, colorSpace: srgb ? SRGBColorSpace : NoColorSpace, generateMipmaps: false });
      Object.assign(t.texture, { wrapR: ClampToEdgeWrapping }); t.texture.anisotropy = Math.min(quality.anisotropy, renderer.capabilities.getMaxAnisotropy()); return t;
    };
    this.colour = stack(scans.length, true); this.shape = stack(7, false);
    this.uniforms = { tLand: { value: this.colour.texture }, tLandN: { value: this.shape.texture } };
    this.fill(this.colour, scans.map((s) => s.map));
    // Slot 4 is the asphalt's own slopes; where there is none it only keeps the others in their places.
    this.fill(this.shape, [...scans.slice(0, 4).map((s) => s.nr), (dirt ? files.gravel : files.asphalt).nr, 'grain', dirt ? 'treads' : 'wear']);
    // The stacks hold everything now: the single pictures only take up room.
    for (const s of scans) { s.map.dispose(); s.nr.dispose(); }
    GroundTextures.live = this; setGroundQuality(quality);
  }
  static get now(): GroundTextures | null { return GroundTextures.live; }

  private fill(target: WebGLArrayRenderTarget, from: readonly (Texture | Painted)[]): void {
    const { renderer } = this, scene = new Scene(), eye = new OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new Mesh<PlaneGeometry, ShaderMaterial>(new PlaneGeometry(2, 2)), before = renderer.getRenderTarget();
    quad.frustumCulled = false; scene.add(quad);
    from.forEach((source, layer) => {
      quad.material = brush(typeof source === 'string' ? source : 'copy'); quad.material.uniforms.tFrom!.value = typeof source === 'string' ? null : source;
      target.texture.generateMipmaps = layer === from.length - 1; // once, when all are in place
      renderer.setRenderTarget(target, layer); renderer.render(scene, eye);
    });
    renderer.setRenderTarget(before); brushes.get('copy')!.uniforms.tFrom!.value = null; quad.geometry.dispose();
  }

  /** Changes the filtering without painting everything again. */
  sharpen(level: number): void {
    const { renderer } = this, gl = renderer.getContext() as WebGL2RenderingContext, ext = renderer.extensions.get('EXT_texture_filter_anisotropic') as EXT_texture_filter_anisotropic | null; if (!ext) return;
    for (const t of [this.colour.texture, this.shape.texture]) {
      const handle = (renderer.properties.get(t) as { __webglTexture?: WebGLTexture }).__webglTexture; if (!handle) continue;
      renderer.state.bindTexture(gl.TEXTURE_2D_ARRAY, handle as never); gl.texParameterf(gl.TEXTURE_2D_ARRAY, ext.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(level, renderer.capabilities.getMaxAnisotropy())); t.anisotropy = level;
    }
  }
  dispose(): void { this.colour.dispose(); this.shape.dispose(); if (GroundTextures.live === this) GroundTextures.live = null; }
}

/** 0 plain, 1 full detail, 2 everything. Read by the ground, the road and the barriers. */
export const FINE = { uFine: { value: 1 } };
export function setGroundQuality(quality: QualityProfile): void {
  FINE.uFine.value = quality.grass < 0.3 ? 0 : quality.grass < 0.8 ? 1 : 2;
  GroundTextures.now?.sharpen(quality.anisotropy);
}

/** Layers of the stacks, and ways to read them without a visible repeat. */
export const LAND_GLSL = /* glsl */ `
uniform highp sampler2DArray tLand, tLandN; uniform float uFine;
#define GRASS 0.0
#define ROCK 1.0
#define LEAVES 2.0
#define GRAVEL 3.0
#define ASPHALT 4.0
#define GRAIN 5.0
#define WEAR 6.0
#define TREADS 6.0
vec3 land(float k, vec2 uv) { return texture(tLand, vec3(uv, k)).rgb; }
vec3 landN(float k, vec2 uv) { return texture(tLandN, vec3(uv, k)).rgb; }
vec4 landX(float k, vec2 uv) { return texture(tLandN, vec3(uv, k)); }
/** Two shifted copies that trade places along the borders of a noise pattern: the eye finds nothing to count. */
struct Shift { vec2 a, b, dx, dy; float f; };
Shift shifted(vec2 uv, float cells) {
  Shift s; float l = vnoise(uv * cells + 17.0) * 8.0, i = floor(l), f = l - i;
  s.a = sin(vec2(3.0, 7.0) * i) * 3.0; s.b = sin(vec2(3.0, 7.0) * (i + 1.0)) * 3.0; s.dx = dFdx(uv); s.dy = dFdy(uv); s.f = smoothstep(0.36, 0.64, f); return s;
}
vec4 pick(highp sampler2DArray t, float k, vec2 uv, Shift s) { return mix(textureGrad(t, vec3(uv + s.a, k), s.dx, s.dy), textureGrad(t, vec3(uv + s.b, k), s.dx, s.dy), s.f); }
`;
