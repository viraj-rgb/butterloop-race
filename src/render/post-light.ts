import { type IUniform, type ShaderMaterial, type Texture, Vector2, Vector4, type WebGLRenderer, type WebGLRenderTarget } from 'three';
import { DITHER_GLSL, lightTarget, screenMaterial, ScreenPass, SOUND_GLSL } from './post-screen.ts';

/** Light that spreads inside a lens: a chain of ever smaller pictures, added back up. Tiny highlights bloom, broad ones only soften. */
export class Glow {
  private readonly down: WebGLRenderTarget[]; private readonly up: WebGLRenderTarget[];
  private readonly first: ShaderMaterial; private readonly shrink: ShaderMaterial; private readonly grow: ShaderMaterial;

  constructor(private readonly screen: ScreenPass, private readonly levels: number) {
    this.down = Array.from({ length: levels }, lightTarget); this.up = Array.from({ length: levels - 1 }, lightTarget);
    const uniforms = (): Record<string, IUniform> => ({ tPicture: { value: null }, texel: { value: new Vector2() } });
    // Weighting each tap by its brightness keeps a single hot pixel from flashing.
    this.first = screenMaterial(/* glsl */ `uniform sampler2D tPicture; uniform vec2 texel; ${SOUND_GLSL}
vec4 tap(vec2 o) { vec3 c = min(sound(texture2D(tPicture, vUv + o * texel).rgb), vec3(40.0)); float l = max(c.r, max(c.g, c.b)); return vec4(c * (0.03 + 0.97 * smoothstep(0.85, 3.2, l)), 1.0) / (1.0 + l); }
void main() { vec4 s = tap(vec2(-1.0, -1.0)) + tap(vec2(1.0, -1.0)) + tap(vec2(-1.0, 1.0)) + tap(vec2(1.0, 1.0)); gl_FragColor = vec4(s.rgb / max(s.a, 1e-4), 1.0); }`, uniforms());
    this.shrink = screenMaterial(/* glsl */ `uniform sampler2D tPicture; uniform vec2 texel;
vec3 tap(float x, float y) { return texture2D(tPicture, vUv + vec2(x, y) * texel).rgb; }
void main() {
  vec3 c = tap(0.0, 0.0) * 0.125 + (tap(-1.0, -1.0) + tap(1.0, -1.0) + tap(-1.0, 1.0) + tap(1.0, 1.0)) * 0.125;
  c += (tap(-2.0, 0.0) + tap(2.0, 0.0) + tap(0.0, -2.0) + tap(0.0, 2.0)) * 0.0625 + (tap(-2.0, -2.0) + tap(2.0, -2.0) + tap(-2.0, 2.0) + tap(2.0, 2.0)) * 0.03125;
  gl_FragColor = vec4(c, 1.0);
}`, uniforms());
    this.grow = screenMaterial(/* glsl */ `uniform sampler2D tPicture, tSharper; uniform vec2 texel; uniform float share;
vec3 tap(float x, float y) { return texture2D(tPicture, vUv + vec2(x, y) * texel).rgb; }
void main() {
  vec3 c = tap(0.0, 0.0) * 0.25 + (tap(-1.0, 0.0) + tap(1.0, 0.0) + tap(0.0, -1.0) + tap(0.0, 1.0)) * 0.125 + (tap(-1.0, -1.0) + tap(1.0, -1.0) + tap(-1.0, 1.0) + tap(1.0, 1.0)) * 0.0625;
  gl_FragColor = vec4(mix(texture2D(tSharper, vUv).rgb, c, share), 1.0);
}`, { ...uniforms(), tSharper: { value: null }, share: { value: 0.62 } });
  }
  get texture(): Texture { return this.up[0]!.texture; }

  setSize(w: number, h: number): void {
    this.down.forEach((t, i) => { const k = 2 << i; t.setSize(Math.max(1, Math.round(w / k)), Math.max(1, Math.round(h / k))); this.up[i]?.setSize(t.width, t.height); });
  }
  private pass(renderer: WebGLRenderer, m: ShaderMaterial, from: WebGLRenderTarget, to: WebGLRenderTarget): void { m.uniforms.tPicture!.value = from.texture; (m.uniforms.texel!.value as Vector2).set(1 / from.width, 1 / from.height); this.screen.draw(renderer, m, to); }
  render(renderer: WebGLRenderer, picture: WebGLRenderTarget): void {
    const { down, up, levels } = this; this.pass(renderer, this.first, picture, down[0]!);
    for (let i = 1; i < levels; i++) this.pass(renderer, this.shrink, down[i - 1]!, down[i]!);
    for (let i = levels - 2; i >= 0; i--) { this.grow.uniforms.tSharper!.value = down[i]!.texture; this.pass(renderer, this.grow, i === levels - 2 ? down[levels - 1]! : up[i + 1]!, up[i]!); }
  }
  dispose(): void { for (const t of [...this.down, ...this.up]) t.dispose(); for (const m of [this.first, this.shrink, this.grow]) m.dispose(); }
}

/**
 * An eye that adjusts. One pixel remembers how bright the picture was a moment ago (red) and over the last while (green);
 * the difference opens or closes the exposure a little, so a tunnel brightens and its mouth dazzles.
 */
export class Eye {
  private targets = [lightTarget(), lightTarget()] as [WebGLRenderTarget, WebGLRenderTarget]; private readonly material: ShaderMaterial; private fresh = true;
  constructor(private readonly screen: ScreenPass) {
    this.material = screenMaterial(/* glsl */ `uniform sampler2D tPicture, tBefore; uniform vec2 keep; ${SOUND_GLSL}
void main() {
  float sum = 0.0, all = 0.0;
  for (int j = 0; j < 6; j++) for (int i = 0; i < 9; i++) {
    vec2 p = vec2((float(i) + 0.5 + 0.25 * float(j - 2 * (j / 2))) / 9.25, (float(j) + 0.5) / 6.0), c = p - vec2(0.5, 0.45); float w = exp(-dot(c, c) * 3.0);
    float l = dot(sound(textureLod(tPicture, p, 0.0).rgb), vec3(0.2126, 0.7152, 0.0722)); sum += w * log2(clamp(l, 0.004, 6.0)); all += w;
  }
  vec2 before = texelFetch(tBefore, ivec2(0), 0).rg; gl_FragColor = vec4(mix(vec2(sum / all), before, keep), 0.0, 1.0);
}`, { tPicture: { value: null }, tBefore: { value: null }, keep: { value: new Vector2() } });
  }
  get texture(): Texture { return this.targets[0].texture; }
  cut(): void { this.fresh = true; }
  render(renderer: WebGLRenderer, picture: WebGLRenderTarget, dt: number): void {
    const [now, next] = this.targets, u = this.material.uniforms; u.tPicture!.value = picture.texture; u.tBefore!.value = now.texture;
    if (this.fresh) (u.keep!.value as Vector2).set(0, 0); else (u.keep!.value as Vector2).set(Math.exp(-dt / 0.45), Math.exp(-dt / 9)); this.fresh = false;
    this.screen.draw(renderer, this.material, next); this.targets = [next, now];
  }
  dispose(): void { for (const t of this.targets) t.dispose(); this.material.dispose(); }
}

const SPOKES = 9;
/** Shafts where the low sun is broken up by trees, hills and cars. Drawn small and smeared twice, so 81 looks cost 18. */
export class SunRays {
  private readonly a = lightTarget(); private readonly b = lightTarget(); private readonly mask: ShaderMaterial; private readonly smear: ShaderMaterial;
  constructor(private readonly screen: ScreenPass) {
    this.mask = screenMaterial(/* glsl */ `uniform sampler2D tPicture, tDepth; uniform vec4 sun; ${SOUND_GLSL}
void main() {
  float sky = step(0.99999, textureLod(tDepth, vUv, 0.0).r); vec2 d = (vUv - sun.xy) * vec2(sun.z, 1.0); float r2 = dot(d, d);
  gl_FragColor = vec4(min(sound(textureLod(tPicture, vUv, 0.0).rgb), vec3(9.0)) * sky * exp(-r2 * 5.0), 1.0);
}`, { tPicture: { value: null }, tDepth: { value: null }, sun: { value: new Vector4() } });
    this.smear = screenMaterial(/* glsl */ `uniform sampler2D tPicture; uniform vec4 sun; uniform float reach; ${DITHER_GLSL}
void main() {
  vec2 pace = (sun.xy - vUv) * reach / ${SPOKES}.0, at = vUv; vec3 c = vec3(0.0); float w = 1.0, all = 0.0;
  for (int i = 0; i < ${SPOKES}; i++) { vec2 q = clamp(at, vec2(0.002), vec2(0.998)); c += textureLod(tPicture, q, 0.0).rgb * w; all += w; w *= 0.93; at += pace; }
  gl_FragColor = vec4(c / all, 1.0);
}`, { tPicture: { value: null }, sun: { value: new Vector4() }, reach: { value: 1 } });
  }
  get texture(): Texture { return this.a.texture; }
  setSize(w: number, h: number): void { for (const t of [this.a, this.b]) t.setSize(Math.max(1, Math.round(w / 4)), Math.max(1, Math.round(h / 4))); }
  render(renderer: WebGLRenderer, picture: WebGLRenderTarget, depth: Texture | null, sun: Vector2, aspect: number): void {
    const { mask, smear } = this; mask.uniforms.tPicture!.value = picture.texture; mask.uniforms.tDepth!.value = depth;
    (mask.uniforms.sun!.value as Vector4).set(sun.x, sun.y, aspect, 0); (smear.uniforms.sun!.value as Vector4).set(sun.x, sun.y, aspect, 0);
    this.screen.draw(renderer, mask, this.a);
    this.streak(renderer, this.a, this.b, 0.86); this.streak(renderer, this.b, this.a, 0.86 / SPOKES);
  }
  private streak(renderer: WebGLRenderer, from: WebGLRenderTarget, to: WebGLRenderTarget, reach: number): void { const u = this.smear.uniforms; u.tPicture!.value = from.texture; u.reach!.value = reach; this.screen.draw(renderer, this.smear, to); }
  dispose(): void { this.a.dispose(); this.b.dispose(); this.mask.dispose(); this.smear.dispose(); }
}
