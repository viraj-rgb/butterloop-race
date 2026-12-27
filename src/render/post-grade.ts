import { CanvasTexture, LinearFilter, SRGBColorSpace, type Texture, Uniform, Vector2, Vector3, Vector4, type WebGLRenderer, type WebGLRenderTarget } from 'three';
import { BlendFunction, Effect, EffectAttribute } from 'postprocessing';
import { Eye, Glow, SunRays } from './post-light.ts';
import { ScreenPass } from './post-screen.ts';

export interface GradeOptions { /** Spreading highlights, in halvings of the picture. 0 leaves it out. */ readonly glow: number; readonly rays: boolean; /** Smears on the lens that catch lamps. */ readonly dirt: boolean; /** Exposure follows what is in view. */ readonly eye: boolean; readonly sharpen: number; /** Hot air behind exhausts bends the picture. */ readonly haze: boolean }

/** Finger marks, dust and dried drops, seen only where a bright lamp shines through them. */
function lensDirt(): CanvasTexture {
  const c = document.createElement('canvas'); c.width = 512; c.height = 288; const g = c.getContext('2d')!; let seed = 77; const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  g.fillStyle = '#000'; g.fillRect(0, 0, 512, 288); g.globalCompositeOperation = 'lighter';
  const spot = (x: number, y: number, size: number, a: number, rim: number) => { const f = g.createRadialGradient(x, y, 0, x, y, size); f.addColorStop(0, `rgba(255,255,255,${a * (1 - rim)})`); f.addColorStop(0.75, `rgba(255,255,255,${a})`); f.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = f; g.beginPath(); g.arc(x, y, size, 0, 7); g.fill(); };
  for (let i = 0; i < 26; i++) spot(r() * 512, r() * 288, 30 + r() * 70, 0.05 + r() * 0.05, 0.1);
  for (let i = 0; i < 150; i++) spot(r() * 512, r() * 288, 1.5 + r() * r() * 11, 0.06 + r() * 0.22, 0.6);
  g.lineCap = 'round'; for (let i = 0; i < 16; i++) { const x = r() * 512, y = r() * 288, a = r() * 6.3; g.strokeStyle = `rgba(255,255,255,${0.03 + r() * 0.05})`; g.lineWidth = 0.6 + r() * 9; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * 40, y + Math.sin(a) * 40, x + Math.cos(a + 0.5) * 90, y + Math.sin(a + 0.5) * 90); g.stroke(); }
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.minFilter = t.magFilter = LinearFilter; t.generateMipmaps = false; return t;
}

/**
 * From light to picture in one pass: glow, sun shafts, exposure, film curve, sharpening, grain.
 * The curve is straight through the middle greys and rolls off slowly at the top (after Uchimura), applied
 * partly per channel, so a lamp burns out to white, and partly to the brightest one, so paint keeps its hue.
 */
const FRAGMENT = (o: GradeOptions): string => /* glsl */ `
uniform float exposure, boost, time, fade, glowPower, dirtPower, rayPower; uniform vec3 rayColour; uniform vec2 px;
${o.haze ? 'uniform vec4 hot[2]; uniform vec2 shimmer;' : ''}
${o.glow ? 'uniform sampler2D tGlow;' : ''}${o.rays ? 'uniform sampler2D tRays;' : ''}${o.dirt ? 'uniform sampler2D tDirt;' : ''}
varying float vEye;
vec4 film(vec4 x) {
  const float M = 0.24, S0 = 0.38, C = 1.34, K = 1.0 / 0.62;
  vec4 toe = M * pow(x / M, vec4(C)), top = 1.0 - 0.62 * exp(-K * (x - S0));
  vec4 low = 1.0 - smoothstep(vec4(0.0), vec4(M), x), high = step(vec4(S0), x);
  return toe * low + x * (1.0 - low - high) + top * high;
}
vec3 squeeze(vec3 c) { return c / (1.0 + max(c.r, max(c.g, c.b))); }
void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec2 c = uv - 0.5; float r2 = dot(c, c), open = exposure * vEye * (1.0 - r2 * 0.34);
  vec3 here = inputColor.rgb;
  ${o.haze ? `for (int i = 0; i < 2; i++) {
    // Hot air rises off the pipes and shivers: xy is the place in the picture, z its size, w how hot.
    vec2 q = (uv - hot[i].xy) / vec2(hot[i].z * px.x / px.y, hot[i].z); float d = dot(q, q * vec2(1.0, 0.45));
    if (hot[i].w > 0.01 && d < 1.0) { vec2 w = vec2(sin(q.y * 17.0 - time * 29.0 + sin(q.x * 11.0 + time * 9.0) * 1.7), sin(q.x * 13.0 + time * 17.0 + q.y * 9.0) * 0.6); here = texture2D(inputBuffer, uv + w * hot[i].z * vec2(px.x / px.y, 1.0) * 0.022 * hot[i].w * (1.0 - d) * (1.0 - d)).rgb; }
  }
  // Over sun-baked ground the air near the horizon trembles: x is the horizon in the picture, y how much. Nothing nearer than 200 m moves.
  if (shimmer.y > 0.0) {
    float b = (uv.y - shimmer.x) / 0.05, band = exp(-b * b);
    if (band > 0.03 && readDepth(uv) > 0.9982) {
      vec2 w = vec2(sin(uv.y * 360.0 - time * 9.0 + sin(uv.x * 34.0 + time * 2.0) * 2.4), 0.55 * sin(uv.x * 170.0 + uv.y * 410.0 - time * 17.0)), at = uv + w * vec2(px.x / px.y, 1.0) * 0.00055 * band * shimmer.y;
      if (readDepth(at) > 0.9982) here = texture2D(inputBuffer, at).rgb;
    }
  }` : ''}
  vec3 col = here;
  // Slight lens fringing at the edges, stronger while boosting.
  float ca = (${o.dirt || o.rays ? '0.0006' : '0.0'} + 0.0036 * boost) * r2 * 4.0;
  if (ca * 0.5 > px.x * 0.35) { col.r = texture2D(inputBuffer, uv - c * ca).r; col.b = texture2D(inputBuffer, uv + c * ca).b; }
  // Detail is measured on squeezed light, so the edge of a lamp does not ring.
  vec3 near = squeeze(texture2D(inputBuffer, uv + vec2(px.x, 0.0)).rgb * open) + squeeze(texture2D(inputBuffer, uv - vec2(px.x, 0.0)).rgb * open) + squeeze(texture2D(inputBuffer, uv + vec2(0.0, px.y)).rgb * open) + squeeze(texture2D(inputBuffer, uv - vec2(0.0, px.y)).rgb * open);
  float crisp = clamp(dot(squeeze(here * open) * 4.0 - near, vec3(0.2126, 0.7152, 0.0722)) * ${o.sharpen.toFixed(3)}, -0.045, 0.045);
  ${o.glow ? `vec3 glow = texture2D(tGlow, uv).rgb; col += glow * glowPower;${o.dirt ? ' col += glow * texture2D(tDirt, uv).r * dirtPower;' : ''}` : ''}
  ${o.rays ? 'if (rayPower > 0.001) col += texture2D(tRays, uv).rgb * rayColour * rayPower;' : ''}
  col = max(col * open, 0.0);
  float top = max(col.r, max(col.g, col.b)); vec4 f = film(vec4(col, top));
  vec3 kept = col / max(top, 1e-4) * f.a, pic = mix(f.rgb, mix(kept, vec3(f.a), smoothstep(0.75, 1.0, f.a) * 0.6), 0.38);
  float l = dot(pic, vec3(0.2126, 0.7152, 0.0722));
  pic = mix(vec3(l), pic, 1.05);
  pic *= 1.0 + crisp / max(l, 0.06);
  float grain = fract(sin(dot(gl_FragCoord.xy + time * 61.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
  pic += grain * (0.0035 + 0.010 * sqrt(max(l, 0.0)) * (1.0 - l));
  outputColor = vec4(max(pic, 0.0) * fade, 1.0);
}`;

const VERTEX = (o: GradeOptions): string => (o.eye
  ? 'uniform sampler2D tEye; varying float vEye; void mainSupport(const in vec2 uv) { vec2 seen = texelFetch(tEye, ivec2(0), 0).rg; vEye = clamp(exp2((seen.y - seen.x) * 0.34), 0.72, 1.45); }'
  : 'varying float vEye; void mainSupport(const in vec2 uv) { vEye = 1.0; }');

export class GradeEffect extends Effect {
  private readonly screen = new ScreenPass(); private readonly glow: Glow | null; private readonly rays: SunRays | null; private readonly eye: Eye | null; private readonly dirt: CanvasTexture | null;
  private depth: Texture | null = null; private aspect = 1;
  /** Where the sun stands in the picture. */
  readonly sunAt = new Vector2();

  constructor(o: GradeOptions) {
    super('Grade', FRAGMENT(o), {
      attributes: EffectAttribute.CONVOLUTION | (o.rays ? EffectAttribute.DEPTH : EffectAttribute.NONE), blendFunction: BlendFunction.NORMAL, vertexShader: VERTEX(o),
      uniforms: new Map<string, Uniform>(Object.entries({ exposure: 1, boost: 0, time: 0, fade: 1, glowPower: 0.1, dirtPower: 0, rayPower: 0, rayColour: new Vector3(1, 1, 1), px: new Vector2(), hot: [new Vector4(), new Vector4()], shimmer: new Vector2(), tGlow: null, tRays: null, tDirt: null, tEye: null }).map(([k, v]) => [k, new Uniform(v as unknown)])),
    });
    this.glow = o.glow ? new Glow(this.screen, o.glow) : null; this.rays = o.rays ? new SunRays(this.screen) : null; this.eye = o.eye ? new Eye(this.screen) : null; this.dirt = o.dirt ? lensDirt() : null;
    this.set('tDirt', this.dirt);
  }
  set(name: string, value: unknown): void { this.uniforms.get(name)!.value = value; }
  get(name: string): unknown { return this.uniforms.get(name)!.value; }
  cut(): void { this.eye?.cut(); }
  override setDepthTexture(depth: Texture): void { this.depth = depth; }
  override setSize(w: number, h: number): void { this.aspect = w / Math.max(1, h); (this.get('px') as Vector2).set(1 / Math.max(1, w), 1 / Math.max(1, h)); this.glow?.setSize(w, h); this.rays?.setSize(w, h); }
  override update(renderer: WebGLRenderer, picture: WebGLRenderTarget, dt = 1 / 60): void {
    if (this.glow) { this.glow.render(renderer, picture); this.set('tGlow', this.glow.texture); }
    if (this.eye) { this.eye.render(renderer, picture, Math.min(dt, 0.2)); this.set('tEye', this.eye.texture); }
    if (this.rays && (this.get('rayPower') as number) > 0.001) { this.rays.render(renderer, picture, this.depth, this.sunAt, this.aspect); this.set('tRays', this.rays.texture); }
  }
  override dispose(): void { this.glow?.dispose(); this.rays?.dispose(); this.eye?.dispose(); this.dirt?.dispose(); this.screen.dispose(); super.dispose(); }
}
